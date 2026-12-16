/* Record real programs including counterexamples to every family of hints.
   Fixtures are invented for this suite and never included in the VSIX. */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const {spawnSync}=require("node:child_process");
const {Trace,frame}=require("../media/model");
const {review,verify}=require("../media/logic");
const {describe,role}=require("../media/logic-language");
const root=path.resolve(__dirname,"..");
const python=process.env.PLV_PYTHON||"python3";
function record(t,code,answers=[],options={}){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"plv checks "));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    for(const [name,text] of Object.entries({...options.files,"start.py":code})){
        fs.writeFileSync(path.join(dir,name),text,"utf8");
    }
    const config={token:"local",maxItems:24,maxSnapshotBytes:24576,compactTrace:true,...options.limits};
    const messages=[config,...answers.map((value,i)=>({token:config.token,id:i+1,value:String(value)}))];
    function run(args,input){
        const p=spawnSync(python,args,{cwd:dir,input,encoding:"utf8",timeout:12000,maxBuffer:40*1024*1024});
        if(p.error){throw p.error;}
        return p;
    }
    const native=run(["-B","start.py"],answers.map(a=>String(a)+"\n").join(""));
    const p=run(["-I","-B","-u",path.join(root,"python/runner.py"),path.join(dir,"start.py"),dir],
        messages.map(m=>JSON.stringify(m)+"\n").join(""));
    assert.equal(p.status,0,p.stderr);
    const trace=new Trace();trace.mode="learn";
    const records=p.stdout.trimEnd().split("\n").map(line=>JSON.parse(line));
    for(const e of records){trace.add(e);}
    assert.equal(native.status,options.error?1:0,native.stderr);
    assert.equal(trace.done?.reason,options.error?"error":"ok",JSON.stringify(trace.done));
    if(options.error){assert.equal(trace.done.error,options.error);assert.ok(native.stderr.includes(options.error));}
    assert.equal(trace.logs.filter(([,text,ch])=>ch==="stdout").map(([,text])=>text).join(""),native.stdout);
    const before=JSON.stringify([trace.steps,trace.lessons,trace.at]);
    const r=review(trace);
    assert.equal(JSON.stringify([trace.steps,trace.lessons,trace.at]),before);
    for(const item of r.findings){
        assert.ok(item.links.length && trace.steps[item.at]?.line===item.line);
        assert.ok(["code","run"].includes(item.basis));
        for(const link of item.links){
            assert.ok(link.line>0 && link.line<=trace.sources.get(link.file).source.split("\n").length);
            if(link.at!==undefined){assert.equal(trace.steps[link.at].line,link.line);}
        }
        for(const lang of ["de","en"]){
            const result=describe(item,lang);
            for(const v of [result.title,result.fact,result.tip,...item.links.map(link=>role(link.role,lang))]){
                assert.ok(typeof v==="string" && v.length && !/undefined|\[object Object\]/.test(v),JSON.stringify(item));
            }
        }
    }
    if(!options.allowLimit){assert.equal(r.limited,false);}
    return {trace,r,records,ids:r.findings.map(x=>x.rule),stdout:native.stdout};
}

const cases=[];
function check(name,code,wanted=[],answers=[],options={}){
    cases.push({name,code,wanted:typeof wanted==="string"?[wanted]:wanted,answers,options});
}
const retry="def prüfen(n):\n    if n > 0:\n        print(n)\n    else:\n        neu = int(input('Zahl? '))\n";
check("new answer at the end of a branch",retry+"prüfen(0)","retry",[8]);
check("same parameter replaced inside a terminal branch",retry.replace("neu =","n =")+"prüfen(0)","retry",[8]);
check("retry actually consumes the answer",retry+"        prüfen(neu)\nprüfen(0)",[],[8]);
check("a second failed choice is also retried",retry+"        prüfen(neu)\nprüfen(0)",[],[-2,7]);
check("branch with a potential gap was not taken",retry+"prüfen(8)");
check("loop instead of recursive retry","def pick():\n while True:\n  n=int(input())\n  if n>0: return n\nprint(pick())",[],[-1,0,9]);
check("returned input",retry+"        return neu\nprint(prüfen(0))",[],[8]);
check("value forwarded to a different function",retry+"        print(neu)\nprüfen(0)",[],[8]);
check("unused answer in a function","def read():\n name=input()\n token=input()\n return name\nprint(read())","answer",["Demo","fictional"]);
check("answer read via a closure","def outer():\n wort=input()\n def inner():return wort\n return inner()\nprint(outer())",[],["A"]);
check("answer used via locals","def collect():\n x=input()\n return locals()\nprint(collect())",[],["B"]);
check("standalone input as intentional pause","input('Ready?')",[],[""]);
check("explicit discard","_=input()",[],["ignored"]);
check("user function named input","def input():return 7\nx=input()");
check("unused input at module level","wort=input()","answer",["Test"]);
check("input followed by immediate overwrite","a=input()\na=input()\nprint(a)","overwrite",["A","B"]);
check("assignment overwrites a constant","punkte=8\npunkte=0\nprint(punkte)","overwrite");
check("read before updating","punkte=8\npunkte=punkte+1\nprint(punkte)");
check("unmatched input","wahl=int(input())\nif wahl==1: print('A')\nelif wahl==2: print('B')","no-choice",[4]);
check("a later menu option is reached","wahl=int(input())\nif wahl==1: print('A')\nelif wahl==2: print('B')",[],[2]);
check("fallback branch","wahl=int(input())\nif wahl==1: print('A')\nelse: print('B')",[],[7]);
check("later action common to all paths","wahl=int(input())\nif wahl==1: print('A')\nprint('Ende')",[],[3]);
check("ordinary conditional without input","n=4\nif n==1:print(n)");
check("match with unhandled input","n=int(input())\nmatch n:\n case 1: print('one')\n case 2: print('two')","match-none",[3]);
check("match with a present choice","n=int(input())\nmatch n:\n case 1: print('one')\n case 2: print('two')",[],[1]);
check("match with wildcard","n=input()\nmatch n:\n case 'a':print(1)\n case _:print('other')",[],["b"]);
check("match followed by further action","n=input()\nmatch n:\n case 'a':print(1)\nprint('ok')",[],["b"]);
check("unmatched constant is not an input","n=2\nmatch n:\n case 1:print(1)");
check("returned boolean is discarded","def positiv(n):return n>0\npositiv(-3)\nprint('weiter')","unused-test");
check("paired predicate discarded","def passt(n):\n if n==0:return False\n return True\npasst(7)","unused-test");
check("predicate used for decision","def positiv(n):return n>0\nif positiv(-3):print('weiter')");
check("stored predicate","def positiv(n):return n>0\nok=positiv(-3)");
check("user function with effects","def positiv(n):\n print(n)\n return n>0\npositiv(1)");
check("an arbitrary numeric return is not a predicate","def preis(n):return n+1\npreis(3)");
check("an inner predicate is used","def positiv(n):return n>0\nprint(positiv(3))");
check("retry suggestion accounts for return needed by caller",retry.replace("print(n)","return True")+"ok=prüfen(0)","retry",[3]);
check("when the new name is also the function name, never suggest calling a number",retry.replace("neu =","prüfen =")+"prüfen(0)","answer",[3]);
check("wrong collection, observed error","a=[2,4]\nb=[1,3]\nx=8\nif x not in a:\n b.index(x)","membership",[],{error:"ValueError"});
check("wrong collection, possible error","a=[2,4]\nb=[1,3]\nx=3\nif x not in a:\n b.remove(x)","membership");
check("wrong collection via else","a=[2]\nb=[1]\nx=3\nif x in a:\n pass\nelse:\n b.index(x)","membership",[],{error:"ValueError"});
check("tested the actual list","a=[2]\nb=[1]\nx=1\nif x in b:\n b.index(x)");
check("both parameters name the same list","a=[2]\nb=a\nx=2\nif x not in a:\n b.index(x)");
check("inner membership guard","a=[1]\nb=[4]\nx=3\nif x not in a:\n if x in b:b.remove(x)");

check("or with constant","x=0\nif x==1 or 2: print('ok')","literal-condition");
check("and with empty text","x='x'\nif x=='x' and '': print(x)","literal-condition");
check("valid disjunction","x=4\nif x==4 or x==5: print(x)");
check("or with two exclusions","x=4\nif x!=4 or x!=5: print(x)","opposites");
check("and with two equalities","x=3\nif x==3 and x==4: print(x)","opposites");
check("excluding two values correctly","x=4\nif x!=4 and x!=5: print(x)");
check("impossible interval","x=2\nif 7<x<1: print(x)","opposites");
check("possible interval","x=2\nif 1<=x<=5: print(x)");
check("two strict disjoint ranges","x=2\nif x>=5 and x<5: print(x)","opposites");
check("inclusive border is reachable","x=2\nif x>=2 and x<=2: print(x)");
check("all integers covered","x=2\nif x<4 or x>=4: print(x)","opposites");
check("integer missing in disjunction","x=4\nif x<4 or x>4: print(x)");
check("two different variables","x=1\ny=2\nif x==1 and y==2: print(x)");
check("equal literal branches","x='m'\nif x=='m': print(1)\nelif x=='m':print(2)","shadow");
check("overlapping lower bounds","x=96\nif x>=60: print(1)\nelif x>=90:print(2)","shadow");
check("ordered bounds","x=70\nif x>=90:print(1)\nelif x>=60:print(2)");
check("strict and inclusive border","x=70\nif x>70:print(1)\nelif x>=70:print(2)");
check("else attached to second decision","n=1\nif n==1:\n print('A')\nif n==2:\n print('B')\nelse:\n print('C')","separate");
check("one decision with several branches","n=1\nif n==1:\n print('A')\nelif n==2:\n print('B')\nelse:\n print('C')");
check("callable without call","def ready():return False\nif ready:print(1)","no-call");
check("used callable","def ready():return False\nif ready():print(1)");
check("function as callback","def twice(x):return x*2\nprint(list(map(twice,[1,2])))");
check("bare function name","def go():print(1)\ngo","no-call");
check("missing method parentheses","s='abc'\nif s.isdigit:print(s)","no-call");
check("bare method","s='abc'\ns.strip","no-call");
check("called method","s='abc'\nif s.isdigit():print(s)");
check("find at position zero","s='abc'\nif s.find('ab'):print(1)","find");
check("find failure","s='abc'\nif s.find('z'):print(1)","find");
check("explicit find check","s='abc'\nif s.find('a')!=-1:print(1)");
check("normal membership","s='abc'\nif 'a' in s:print(1)");
check("non-empty text converts to true","w=bool('False')","text-bool");
check("false-looking answer","if input():print(1)","text-bool",["nein"]);
check("empty text","w=bool('')");
check("answer as number","a=input()\nprint(a==2)","mixed",["2"]);
check("converted answer as number","a=int(input())\nprint(a==2)",[],["2"]);
check("digit sequences compared lexically","a='10'\nb='2'\nprint(a<b)","digit-text");
check("lexical order agrees with numeric order","a='1'\nb='2'\nprint(a<b)");
check("intentional text comparison","a='A'\nprint(a<'B')");
check("float accuracy","print(0.1+0.2==0.3)","precision");
check("clearly different floats","print(0.1==0.2)");
check("identity of same-valued text","a='some'\nb=''.join(['so','me'])\nprint(a is b)","identity");
check("identity with None","a=None\nprint(a is None)");
check("overloaded comparisons are not treated as primitive","class X:\n def __eq__(self,v):return True\nx=X()\nif x==1 and x==2: print('ok')");

check("unused comparison","x=5\nx==8","unused-compare");
check("stored comparison","x=5\nresult=x==8");
check("standalone calculation","n=4\nn+1","unused-math");
check("stored calculation","n=4\nn+=1");
check("immutable string discarded","text='  Hi '\ntext.strip()","discarded");
check("string stored","text='  Hi '\ntext=text.strip()");
check("sorted discarded","xs=[2,1]\nsorted(xs)","discarded");
check("sort called for effect","xs=[2,1]\nxs.sort()");
check("list sort assigned","xs=[2,1]\nxs=xs.sort()","stored-none");
check("list append assigned","a=[]\nx=a.append(4)","stored-none");
check("list pop assigned","a=[1]\nx=a.pop()");
check("custom sort with a value","class Box:\n def sort(self):return 42\nx=Box().sort()");
check("stored stdout","message=print('ok')","stored-print");
check("function prints but omits a return","def plus(n):print(n+1)\nx=plus(2)","print-return");
check("print for effect","def plus(n):print(n+1)\nplus(2)");
check("one conditional path does not return","def pick(x):\n if x>0:return True\nr=pick(-1)","missing-return");
check("None in condition","def pick(x):\n if x>0:return True\nif pick(0):print('x')","missing-return");
check("intentional None return","def pick(x):\n if x>0:return True\n return None\nr=pick(0)");
check("branch actually returned","def pick(x):\n if x>0:return True\nr=pick(1)");
check("shared mutable list default","def put(v,a=[]):\n a.append(v)\n return a\nput(1)\nput(2)","mutable-default");
check("shared mutable dict default","def put(v,d={}):\n d[v]=v\n return d\nput(1)\nput(2)","mutable-default");
check("only one use of a default","def put(v,a=[]):\n a.append(v)\n return a\nput(1)");
check("explicit argument bypasses default","def put(v,a=[]):\n a.append(v)\n return a\nput(1)\nput(2,[])");
check("fresh list on every call","def put(v,a=None):\n if a is None:a=[]\n a.append(v)\n return a\nput(1)\nput(2)");
check("early return in loop","def add(xs):\n a=0\n for x in xs:\n  a+=x\n  return a\nprint(add([1,2,3]))","early-return");
check("both search paths return","def has(xs):\n for x in xs:\n  if x==3:return True\n  else:return False\nprint(has([1,3]))","early-return");
check("conditional search success","def has(xs):\n for x in xs:\n  if x==3:return True\n return False\nprint(has([3,5]))");
check("conditional search failure","def has(xs):\n for x in xs:\n  if x==3:return True\n return False\nprint(has([1,5]))");
check("break after one iteration","for i in range(5):\n print(i)\n break","early-break");
check("conditional break","for i in range(5):\n if i==0:break");
check("empty range wrong positive direction","for i in range(7,1):print(i)","empty-range");
check("empty range wrong negative direction","for i in range(1,7,-2):print(i)","empty-range");
check("correct negative direction","for i in range(7,1,-1):print(i)");
check("equal limits","for i in range(1,1):print(i)");
check("manual change to range variable","for i in range(3):\n print(i)\n i+=2","loop-target");
check("use a step instead","for i in range(0,6,2):print(i)");
check("changing the collection in place","xs=[1,2,3]\nfor x in xs:\n xs.remove(x)","mutating-loop");
check("delete during iteration","xs=[1,2,3]\nfor x in xs:\n del xs[0]","mutating-loop");
check("iterating a copy","xs=[1,2,3]\nfor x in xs.copy():xs.remove(x)");
check("removing from another list","xs=[1,2,3]\nys=xs.copy()\nfor x in xs:ys.remove(x)");
check("last index excluded","xs=[3,4,5]\nfor i in range(len(xs)-1):print(xs[i])","short-range");
check("adjacent pairs","xs=[3,4,5]\nfor i in range(len(xs)-1):print(xs[i]+xs[i+1])");
check("reset sum every iteration","for n in range(1,5):\n s=0\n s+=n\nprint(s)","reset-loop");
check("start before the loop","s=0\nfor n in range(1,5):\n s+=n\nprint(s)");
check("reset list every iteration","for n in range(1,5):\n xs=[]\n xs.append(n)\nprint(xs)","reset-loop");
check("unary plus mistaken for increment","a=0\nfor i in range(3):\n a=+1\nprint(a)","plus-assign");
check("unreachable statement","def f():\n return 2\n print('x')\nf()","dead");
check("else path remains reachable","def f(n):\n if n:return 2\n print('x')\nf(False)");
check("dead code after continue","for n in range(3):\n continue\n print(n)","dead");
check("caught exception silently ignored","try:\n a=int('no')\nexcept ValueError:\n pass","silent");
check("catch was never used","try:\n a=int('1')\nexcept ValueError:\n pass");
check("handled exception explained","try:\n a=int('no')\nexcept ValueError:\n print('Try again')");
check("same dictionary key","d={'rot':1,'rot':2}","duplicate-key");
check("different dictionary keys","d={'rot':1,'blau':2}");
check("identical rows","rows=[[]]*3\nrows[0].append(4)","shared");
check("independent rows","rows=[[] for _ in range(3)]\nrows[0].append(4)");
check("immutable repetition","xs=[0]*3");
check("empty list repetition","xs=[[]]*0");
check("real syntax error only","if True\n print(42)",[],[],{error:"SyntaxError"});
check("input conversion error came first","n=int(input())",[],["x"],{error:"ValueError"});
check("no duplicate arithmetic check after division failure","x=1\nx/0",[],[],{error:"ZeroDivisionError"});

check("mixed comparison explains choice mismatch once","a=input()\nif a==1: print('yes')","mixed",["1"]);
check("no warning for an unexecuted comparison on the same line","x=3\nif x==1: x==2");
check("no warning for unexecuted reference","def f():print(1)\nif False: f");
check("three-part or","n=0\nif n==1 or 2 or 3:print('ok')","literal-condition");
check("repeated matrix row","a=[[0]*2]*3\na[0][1]=5\nprint(a)","shared");
check("immutable tuple shared intentionally","a=[(1,2)]*4");
check("alias mutates the list in use","xs=[1,2,3]\nys=xs\nfor x in xs:\n ys.remove(x)","mutating-loop");
check("separate repeated totals stay independent","for i in [3,6,9]:\n n=0\n n+=i\n print(n)\nprint('done')");
check("nested return is not propagated","def f(n):\n if n<=0:return True\n else:f(n-1)\nr=f(2)\nprint(r)","recursive");
check("nested return propagated by caller","def f(n):\n if n<=0:return True\n return f(n-1)\nr=f(2)\nprint(r)");
check("recursive output only","def f(n):\n if n>0:\n  print(n)\n  f(n-1)\nf(2)");
check("return in finally replaces the first","def f():\n try:return 1\n finally:return 2\nprint(f())","finally-return");
check("ordinary cleanup in finally","def f():\n try:return 1\n finally:print('done')\nprint(f())");
check("mutation method as a condition","l=[]\nif l.append(1):print('x')","tested-none");
check("change and test separately","l=[]\nl.append(1)\nif l:print('x')");
check("iterator control exceptions","try:next(iter([]))\nexcept (StopIteration, GeneratorExit):pass");
check("zip materialized short","a=[1,2]\nb=['a']\nprint(list(zip(a,b)))","zip-short");
check("zip loop short","a=[1,2]\nb=['a']\nfor i,j in zip(a,b):print(i,j)","zip-short");
check("zip loop full","a=[1,2]\nb=['a','b']\nfor i,j in zip(a,b):print(i,j)");
check("zip pairs intentionally shortened","a=[1,2]\nb=['a']\nprint(list(zip(a,b,strict=False)))");
check("zip stopped early by condition","a=[1,2]\nb=['a']\nfor i,j in zip(a,b):\n if i==1:break");
check("zip not consumed","a=[1,2]\nb=['a']\nz=zip(a,b)");
check("zip strict length failure","a=[1,2]\nb=['a']\nprint(list(zip(a,b,strict=True)))",[],[],{error:"ValueError"});
check("global value read outside function","def save(n):\n global x\n if n<1:\n  x=int(input())\nsave(0)\nprint(x)",[],[3]);
check("intentional pair access through i+1","a=['x','y']\nfor i in range(len(a)-1):\n print(a[i],a[i+1])");

for(const entry of cases){
    test("logic · "+entry.name,t=>{
        const {ids}=record(t,entry.code,entry.answers,entry.options);
        assert.deepEqual(ids,entry.wanted,entry.name+": "+JSON.stringify(ids));
    });
}

test("expectations · failing and corrected quiz, comparing does not execute or move",t=>{
    for(const [name,n] of [["quiz.py",1],["quiz_loesung.py",2]]){
        const code=fs.readFileSync(path.join(root,"examples",name),"utf8");
        const {trace,r,ids}=record(t,code,[10,12]);
        const before=JSON.stringify({steps:trace.steps,at:trace.at});
        const is=(spec,verdict)=>assert.equal(verify(trace,r,spec).met,verdict);
        assert.deepEqual(ids,n===1?["retry"]:[]);
        assert.equal(r.functions[0].name,"pruefe");
        is({kind:"calls",fn:0,op:"eq",n:2},n===2);
        is({kind:"calls",fn:0,op:"min",n:2},n===2);
        is({kind:"calls",fn:0,op:"max",n:1},n===1);
        is({kind:"inputs",op:"eq",n:2},true);
        is({kind:"output",text:"Richtig!"},n===2);
        is({kind:"output",text:"Was ist 3 mal 4?"},false);
        is({kind:"output",text:"12"},false);
        is({kind:"line",file:r.functions[0].file,line:4},n===2);
        if(n===2){
            assert.equal(r.lists[0].name,"versuche");
            is({kind:"length",list:0,op:"eq",n:2},true);
            is({kind:"length",list:0,op:"max",n:1},false);
        }
        assert.equal(JSON.stringify({steps:trace.steps,at:trace.at}),before);
    }
});
test("logic · contextual advice for retries and digit choices",t=>{
    const fn=retry.replace("print(n)","return True")+"ok=prüfen(0)";
    const {r}=record(t,fn,[3]);
    assert.equal(describe(r.findings[0],"de").example,"return prüfen(neu)");
    const raw=record(t,fn.replace("int(input('Zahl? '))","input('Zahl? ')"),[3]).r.findings[0];
    assert.equal(raw.rule,"retry");
    assert.equal(describe(raw,"de").example,undefined);
    assert.match(describe(raw,"de").tip,/Text/);
    const menu=record(t,"n=input()\nmatch n:\n case 1: print('A')\n case 2: print('B')",[1]).r.findings[0];
    assert.equal(menu.rule,"match-none");
    assert.equal(menu.data.mixed,true);
    assert.match(describe(menu,"de").fact,/ganzen Zahlen/);
});
test("expectations · lists before and after the retry",t=>{
    const code="erledigt=[]\ndef rechne(k):\n if k==9:\n  erledigt.append(k)\n else:\n  erneut=int(input())\n";
    for(const fix of [false,true]){
        const {trace,r}=record(t,code+(fix?"  rechne(erneut)\n":"")+"rechne(2)",[9]);
        assert.equal(r.lists[0].name,"erledigt");
        assert.equal(verify(trace,r,{kind:"length",list:0,op:"eq",n:1}).met,fix);
        assert.equal(verify(trace,r,{kind:"calls",fn:0,op:"eq",n:2}).met,fix);
        if(!fix){assert.equal(describe(r.findings[0],"de").example,"rechne(erneut)");}
    }
});
test("expectations · equal names in two files stay separate",t=>{
    const {trace,r}=record(t,"import modul\ndef f():return 2\nprint(f(),modul.f(),modul.f())",[],
        {files:{"modul.py":"def f():return 3\n"}});
    assert.equal(r.functions.length,2);
    for(const [fn,item] of r.functions.entries()){
        const n=path.basename(item.file)==="modul.py"?2:1;
        assert.equal(verify(trace,r,{kind:"calls",fn,op:"eq",n}).met,true);
        assert.equal(verify(trace,r,{kind:"line",file:item.file,line:1}).met,true);
    }
});
test("expectations · uncalled function, zero inputs and a never-reached line",t=>{
    const {trace,r}=record(t,"def later():\n print('x')\nprint('done')");
    assert.equal(verify(trace,r,{kind:"calls",fn:0,op:"eq",n:0}).met,true);
    assert.equal(verify(trace,r,{kind:"inputs",op:"eq",n:0}).met,true);
    assert.equal(verify(trace,r,{kind:"line",line:2,file:r.functions[0].file}).met,false);
});
test("expectations · one generator creation may resume several times",t=>{
    const {trace,r}=record(t,"def seq():\n yield 4\n yield 8\nprint(list(seq()))");
    assert.equal(verify(trace,r,{kind:"calls",fn:0,op:"eq",n:1}).met,true);
});
test("expectations · ignore echoes and prompts, match regular output across writes",t=>{
    const {trace,r}=record(t,"wort=input('Stern? ')\nprint('Mond',end='')\nprint('licht')",["Himmel"]);
    for(const [text,yes] of [["Mondlicht",true],["ondli",true],["Stern",false],["Himmel",false],["mond",false]]){
        assert.equal(verify(trace,r,{kind:"output",text}).met,yes);
    }
});
test("expectations · no conclusive judgment after an error",t=>{
    const {trace,r}=record(t,"def f():return 1\nf()\nprint(0)\n1/0",[],{error:"ZeroDivisionError"});
    assert.equal(verify(trace,r,{kind:"calls",fn:0,op:"eq",n:1}).met,null);
    assert.equal(verify(trace,r,{kind:"output",text:"0"}).met,null);
});
test("expectations · a compiler warning before the first frame does not hide a successful call",t=>{
    const {trace,r}=record(t,"def f(): return 1\nn=1\nif n is 1:print(f())");
    const warning=trace.steps.find(s=>s.kind==="output" && s.info.channel==="stderr");
    assert.ok(warning && !frame(warning));
    assert.equal(verify(trace,r,{kind:"calls",fn:0,n:1,op:"eq"}).met,true);
    assert.equal(verify(trace,r,{kind:"output",text:"SyntaxWarning"}).met,false);
});
test("expectations · an omitted output packet cannot settle a missing output",t=>{
    const {records}=record(t,"print('Hallo')");
    const trace=new Trace();
    for(const entry of records){
        trace.add(entry.kind==="output"?{...entry,info:{omitted:true}}:entry);
    }
    const r=review(trace);
    assert.equal(r.limited,true);
    assert.equal(verify(trace,r,{kind:"output",text:"Hallo"}).met,null);
});
test("expectations · omitted or truncated lists have no factual length",t=>{
    const {trace,r}=record(t,"xs=list(range(35))");
    assert.deepEqual(r.lists,[]);
    assert.equal(verify(trace,r,{kind:"length",list:0,op:"eq",n:24}).valid,false);
});
test("expectations · invalid entries cannot become a positive result",t=>{
    const {trace,r}=record(t,"x=7");
    for(const item of [{kind:"output",text:" "},{kind:"output",text:"x".repeat(201)},
        {kind:"calls",fn:123,op:"eq",n:0},{kind:"inputs",op:"eq",n:-1},{kind:"inputs",op:"min",n:NaN},
        {kind:"line",file:"missing",line:3},{kind:"line",line:0,file:trace.steps[0].file},{kind:"unknown"}]){
        assert.equal(verify(trace,r,item).valid,false);
    }
});
test("logic · reusing a sensitive input value in a hint is forbidden",t=>{
    const secret="invented-sample-only";
    const {r}=record(t,"antwort=input('Passwort? ')\nprint('fertig')",[secret]);
    assert.ok(r.findings[0].data.sensitive);
    const words=describe(r.findings[0],"de");
    assert.match(words.tip,/Testdaten/);
    assert.ok(!JSON.stringify([r,words]).includes(secret));
});
test("logic · a normal iterator termination is not an ignored failure",t=>{
    const {ids}=record(t,"try:\n next(iter([]))\nexcept StopIteration:\n pass");
    assert.deepEqual(ids,[]);
});
test("logic · project names do not collide with the implementation",t=>{
    const {stdout,r}=record(t,"import logic\nprint(logic.answer())",[],{files:{"logic.py":"def answer():return 4"}});
    assert.equal(stdout,"4\n");assert.equal(r.functions.length,1);
});
test("logic · guard against repeated dynamic evaluations",t=>{
    const {stdout,ids}=record(t,"class Meter:\n def __bool__(self):\n  print('once')\n  return False\nx=Meter()\nif x:print(1)");
    assert.equal(stdout,"once\n");assert.deepEqual(ids,[]);
});
test("logic · no alert for a deliberate steady loop, qualified alert on an interrupted prefix",t=>{
    const {records,ids}=record(t,"n=0\nj=0\nwhile n<2:\n j+=1\n if j==5:break");
    assert.deepEqual(ids,[]);
    for(const reason of ["timeout","memory_limit","cancelled"]){
        const trace=new Trace();
        for(const e of records){
            trace.add(e);
            if(e.kind==="iteration" && e.info.progress.count===4){break;}
        }
        trace.add({type:"done",reason});
        const r=review(trace);
        assert.deepEqual(r.findings.map(x=>x.rule),reason==="cancelled"?[]:["while-still"]);
        assert.equal(verify(trace,r,{kind:"inputs",n:0,op:"eq"}).met,null);
    }
});
test("logic · a repeated issue appears once across many loop iterations",t=>{
    const {ids}=record(t,"n=0\nfor i in range(150):\n n+1\nprint(n)");
    assert.deepEqual(ids,["unused-math"]);
});
test("logic · large syntax input still runs if hints reach their budget",t=>{
    const {trace,r}=record(t,"if False:\n"+"    text.lower()\n".repeat(300)+"print(42)",[],{allowLimit:true});
    assert.equal(r.limited,true);
    assert.ok(trace.sources.values().next().value.logic.sites.length<=240);
    assert.equal(r.findings.length,0);
});

test("expectations · the correct length can hide a wrong item",t=>{
    const {trace,r}=record(t,"vorrat=[1,3]\nkorb=[5]\nnummer=3\nkorb.append(nummer)\nvorrat.remove(nummer)");
    const where=(name,expected,op="in")=>verify(trace,r,{kind:"contains",list:r.lists.findIndex(x=>x.name===name),
        type:"int",expected,op});
    assert.equal(where("korb","3").hits,1);
    assert.equal(where("korb","1").met,false);
    assert.equal(where("vorrat","3","out").met,true);
    assert.equal(where("vorrat","1","out").met,false);
    assert.equal(where("korb","3","bad").valid,false);
    assert.equal(verify(trace,r,{kind:"length",list:1,n:2,op:"eq"}).met,true);
});
test("expectations · distinguish types and count repeats, including an empty list",t=>{
    const {trace,r}=record(t,"a=[1,1.0,True,'1',None,1]\nb=[]");
    for(const [type,expected,hits] of [["int","+01",2],["float","1,0",1],["str","1",1],
            ["bool","True",1],["NoneType","None",1],["bool","False",0]]){
        const spec={kind:"contains",op:"in",list:0,type,expected};
        assert.equal(verify(trace,r,spec).hits,hits);
        assert.equal(verify(trace,r,{...spec,list:1,op:"out"}).met,true);
    }
});
test("expectations · final value and jump to a matching assignment",t=>{
    const {trace,r}=record(t,"a=8\nb=a-3\na='5'\nprint(b)\naktiv=True\nwort=''\nz=None");
    const is=(name,type,expected)=>verify(trace,r,{kind:"value",variable:r.values.findIndex(x=>x.name===name),type,expected});
    assert.equal(is("b","int","5").met,true);
    assert.equal(trace.steps[is("b","int","7").places[0]].line,2);
    assert.equal(is("a","str","5").met,true);
    assert.equal(is("a","int","5").met,false);
    assert.equal(is("b","int","abc").valid,false);
    assert.equal(is("aktiv","bool","True").met,true);
    assert.equal(is("aktiv","int","1").met,false);
    assert.equal(is("wort","str","").met,true);
    assert.equal(is("z","NoneType","None").met,true);
    assert.equal(is("missing","str","").valid,false);
});
test("expectations · raw quoted text, escaped characters, Unicode and literal markup",t=>{
    const strings=["Gäste 🎞️","a'b","'\"","\\n","\n","\t\r","x\\y","\u00a0","\u200c","\u{e0001}","<b>1</b>"," x ","x…"];
    const {trace,r}=record(t,"s="+JSON.stringify(strings));
    for(const expected of strings){
        assert.equal(verify(trace,r,{kind:"contains",op:"in",list:0,type:"str",expected}).hits,1,JSON.stringify([...expected].map(x=>x.codePointAt(0))));
    }
});
test("expectations · preserve integer precision and compare finite decimals",t=>{
    const {trace,r}=record(t,"a=9007199254740993\nb=0.1+0.2\nc=float('inf')\nd=float('nan')");
    assert.deepEqual(r.values.map(v=>v.name),["a","b"]);
    const matches=(variable,type,expected)=>verify(trace,r,{kind:"value",variable,type,expected});
    assert.equal(matches(0,"int","9007199254740993").met,true);
    assert.equal(matches(0,"int","9007199254740992").met,false);
    assert.equal(matches(1,"float","0,3").met,false);
    assert.equal(matches(1,"float","0.30000000000000004").met,true);
    for(const v of ["1e309","0.2 + 0.1","1+1","__import__('os')","Infinity","",null]){
        assert.equal(matches(1,"float",v).valid,false);
    }
});
test("expectations · don't offer misleading matches for cut or non-scalar contents",t=>{
    const {trace,r}=record(t,"a=['a'*203]\nb=[[]]\nc=1<<2000\nd='xyz'*100\ne=[None]");
    assert.deepEqual(r.values,[]);
    assert.deepEqual(r.lists.map(l=>l.comparable),[false,false,true]);
    for(const list of [0,1,4]){
        assert.equal(verify(trace,r,{kind:"contains",list,type:"str",expected:"",op:"out"}).valid,false);
    }
});
test("expectations · password names or prompts are not offered as value checks",t=>{
    const {r}=record(t,"code=input('Kennwort?')\npasswort=input()\nsecret=[]\nprint('ok')",["fake","demo"]);
    assert.deepEqual(r.values,[]);
    assert.deepEqual(r.lists,[]);
});
