/* End-to-end evidence checks for calls, conversions and navigation. */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {Trace,frame}=require("../media/model");
require("../media/lesson");require("../media/story");
const pathGuide=require("../media/path"),travel=require("../media/travel");
const python=process.env.PLV_PYTHON||"python3";
const runner=path.resolve(__dirname,"../python/runner.py");
function sample(t,code,options={}){
    const dir=options.dir||fs.mkdtempSync(path.join(os.tmpdir(),"PLV Pfad ü "));
    if(!options.dir){t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));}
    const file=path.join(dir,"main.py");
    fs.writeFileSync(file,code);
    for(const [name,source] of Object.entries(options.files||{})){fs.writeFileSync(path.join(dir,name),source);}
    const config={token:"local",maxItems:24,maxSnapshotBytes:98304,compactTrace:true,deltaFrames:true,...options.config};
    const messages=[config,...(options.answers||[]).map((value,n)=>({token:config.token,value,id:n+1}))];
    const output=execFileSync(python,["-I","-B","-u",runner,file,dir],{
        input:messages.map(m=>JSON.stringify(m)+"\n").join(""),maxBuffer:24*1024*1024,timeout:30000
    });
    const trace=new Trace();trace.mode="learn";
    const packets=output.toString().trimEnd().split("\n").map(line=>JSON.parse(line));
    for(const event of packets){trace.add(event);}
    assert.equal(trace.done.reason,options.reason||"ok",JSON.stringify(trace.done));
    if(!options.reason && !options.answers && !options.files){
        const native=execFileSync(python,["-I","-B",file],{encoding:"utf8",timeout:15000});
        const stdout=trace.logs.filter(row=>row[2]==="stdout").map(row=>row[1]).join("");
        assert.equal(stdout,native);
    }
    const {steps}=trace;
    let last=-1;
    for(let n=0;n<trace.lessonCount;n++){
        const at=trace.lessonStep(n);
        assert.deepEqual(trace.substeps(at),{start:last+1,end:at});
        last=at;
        for(const lang of ["de","en"]){
            const s=PLVStory.describe(steps,at,lang);
            const trip=travel.describe(trace,at,lang);
            const values=pathGuide.compute(trace,at,lang);
            for(const row of values){
                assert.ok(row.label && typeof row.output==="string");
                assert.doesNotMatch([row.brief,row.input,row.output,row.note].join(" "),/undefined|\[object Object\]/);
            }
            if(trip?.site){assert.ok(trip.why);assert.doesNotMatch(trip.why,/undefined|\[object Object\]/);}
            if(s?.summary){assert.doesNotMatch(s.summary,/undefined|\[object Object\]/);}
        }
    }
    assert.equal(last,steps.length-1);
    const at=(kind,name)=>steps.findIndex(s=>s.kind===kind && (!name||s.info.expr===name));
    return {trace,steps,packets,dir,at,rows:(index,lang="de")=>pathGuide.compute(trace,index,lang),trip:index=>travel.describe(trace,index,"de")};
}
const callNames=rows=>rows.map(r=>r.step?.info.method?.name??r.step?.info.builtin?.name);
const sources=r=>r.fragments.filter(s=>s?.source).map(s=>s.source);

test("len(text.split()) is one guided stop with two linked, explained results", t=>{
    const {trace,steps,rows,at}=sample(t,`text="rot  blau gelb"
anzahl=len(text.split())
print(anzahl)`);
    assert.deepEqual(trace.lessons.map(i=>steps[i].kind),["module","assign","assign","output","return"]);
    const r=rows(at("assign","anzahl"));
    assert.deepEqual(callNames(r),["split","len"]);
    assert.deepEqual(r.map(x=>x.output),["['rot', 'blau', 'gelb']","3"]);
    assert.deepEqual(r[0].cells.items,["'rot'","'blau'","'gelb'"]);
    assert.match(r[0].brief,/teilt.*Mehrere Leerzeichen.*Trennstelle/);
    assert.match(r[1].brief,/zählt.*Teile/);assert.match(r[1].input,/rot.*blau.*gelb/);
    assert.equal(sources(r[1])[0],r[0].step);
    const english=rows(at("assign","anzahl"),"en");
    assert.match(english[0].brief,/splits.*whitespace/);assert.match(english[1].brief,/counts/);
});

test("split defaults, delimiters, empty entries, right splits and maxsplit=0 are distinct",t=>{
    const {rows,at}=sample(t,`s="  a  b c  "
a=len(s.split())
b=len(s.split(" "))
c=len(s.rsplit(maxsplit=1))
d=len(s.split(None,0))
e=len(s.rsplit(sep=None,maxsplit=0))
f=len("".split())
g=len("".split(","))
h=len("A;B;C".split(maxsplit=1,sep=";"))
i=len(s)
j=len({"a":1,"b":2})
print(a,b,c,d,e,f,g,h,i,j)`);
    const r=name=>rows(at("assign",name));
    assert.deepEqual("abcdefghij".split("").map(k=>r(k).at(-1).output),["3","8","2","1","1","0","1","2","10","2"]);
    assert.ok(r("b")[0].cells.items.includes("''"));assert.match(r("b")[0].brief,/''/);
    assert.match(r("c")[0].brief,/1-mal von rechts/);
    assert.match(r("d")[0].brief,/führenden/);assert.match(r("e")[0].brief,/abschließenden/);
    assert.match(r("h")[0].brief,/1-mal.*';'/);
    assert.match(r("i")[0].brief,/Zeichen/);assert.match(r("j")[0].brief,/Schlüssel/);
});

test("method receivers, two equal sibling calls and keyword values link only to their own sources",t=>{
    const {at,rows}=sample(t,`s="  ROT blau  "
n=len(s.strip().lower().split())
k=max(len(s.split()),len(s.split()))
z=round(ndigits=int("1"),number=float("3.456"))
print(n,k,z)`);
    const first=rows(at("assign","n"));
    assert.deepEqual(callNames(first),["strip","lower","split","len"]);
    for(let i=1;i<4;i++){assert.deepEqual(sources(first[i]),[first[i-1].step]);}
    const siblings=rows(at("assign","k"));
    assert.deepEqual(callNames(siblings),["split","len","split","len","max"]);
    assert.equal(sources(siblings[1])[0],siblings[0].step);assert.equal(sources(siblings[3])[0],siblings[2].step);
    assert.notEqual(siblings[2].step,siblings[0].step);
    assert.deepEqual(sources(siblings[4]),[siblings[1].step,siblings[3].step]);
    const rounding=rows(at("assign","z"));
    assert.deepEqual(callNames(rounding),["int","float","round"]);
    assert.match(rounding[2].input,/ndigits=1, number=3.456/);assert.equal(rounding[2].output,"3.5");
});

test("a nested calculation is available inside an argument, a return, a test, a loop source and print",t=>{
    const {at,rows,trace,steps}=sample(t,`def twice(n):
    return int(str(n))*2
text='a b'
if len(text.split()) > 1:
    print(twice(len(text.split())))
for k in range(len(text.strip().split())):
    pass
print(len(text.split()))
twice(text.strip().count("a"))`);
    assert.deepEqual(callNames(rows(at("branch"))).slice(0,2),["split","len"]);
    const inner=trace.lessons.find(n=>steps[n].kind==="result" && steps[n].info.builtin?.name==="len");
    assert.ok(inner>=0);assert.deepEqual(callNames(rows(inner)),["split","len"]);
    assert.deepEqual(callNames(rows(at("return"))).slice(0,2),["str","int"]);
    assert.deepEqual(callNames(rows(at("loop_start"))),["strip","split","len","range"]);
    const output=trace.lessons.findLast(n=>steps[n].kind==="output");
    assert.deepEqual(callNames(rows(output)),["split","len"]);
    assert.deepEqual(callNames(rows(trace.calls.at(-1))),["strip","count"]);
});
test("comprehension examples count actual calls per site, respecting filters and short circuits",t=>{
    const {trace,at}=sample(t,`lines=['','a b','a b c','']
sizes=[len(line.split()) for line in lines if line.strip()]
empty=[len(line.split()) for line in lines if False]
print(sizes,empty)`);
    const rows=pathGuide.collectionCalls(trace,at("assign","sizes"),"de");
    assert.deepEqual(callNames(rows),["strip","split","len"]);
    assert.deepEqual(rows.map(row=>row.count),[4,2,2]);assert.equal(rows.at(-1).output,"2");
    assert.deepEqual(pathGuide.collectionCalls(trace,at("assign","empty"),"de"),[]);
});
test("lazy sources stay lazy, and names like int are never guessed inside map",t=>{
    const {at,rows}=sample(t,`total=sum(map(int,"1 2 3".split()))
def int(x):
    print("called", x)
    return 100
other=sum(map(int,"2 4".split()))
def values():
    print("once")
    yield 1
    raise RuntimeError("would exhaust generator")
enabled=any(map(bool,values()))
print(total,other,enabled)`);
    assert.deepEqual(callNames(rows(at("assign","total"))),["split","map","sum"]);
    const a=rows(at("assign","total"))[1],b=rows(at("assign","other"))[1];
    assert.match(a.brief,/beim Abrufen/);assert.ok(a.details.some(d=>d.includes("Ziffern")));
    assert.ok(!b.details.some(d=>d.includes("Ziffern")));
    assert.equal(rows(at("assign","other")).at(-1).output,"200");
});

test("repeated calls in a Unicode line, an alias and a multiline argument select the actual expression",t=>{
    const {trace,steps,trip}=sample(t,`def größe(wert):
    return len(wert)
alias = größe
ä = "🌿"
breite = len("🦉") + alias(ä) + alias(ä)
zahl = größe(
    "blau"
)
print(breite, zahl)`);
    const [a,b,c]=trace.calls.map(trip);
    assert.equal(a.code.active,"alias(ä)");assert.equal(b.code.active,"alias(ä)");
    assert.equal(a.code.before,'breite = len("🦉") + ');assert.equal(b.code.before,a.code.before+"alias(ä) + ");
    assert.equal(c.code.line,6);assert.equal(c.code.last,8);
    assert.equal(c.site.role,"assign");assert.equal(c.site.target,"zahl");
    for(const n of trace.calls){
        const back=trip(trace.callBounds.get(n));
        assert.deepEqual(back.code,trip(n).code);assert.equal(steps[back.use.result].info.expr,back.site.expr);
    }
    assert.equal(travel.column("🍀ü",4),2);
    assert.equal(travel.column("🍀ü",5),undefined);
    assert.equal(travel.snippet(["ä"],[1,0,1,1]),undefined);
});

test("jumps distinguish a nested argument, an outer parameter, an early return and a negated test",t=>{
    const {steps,trace,trip}=sample(t,`def passt(zahl,grenze=2):
    if zahl<grenze: return False
    return True
def anzahl(text):
    return len(text.split())
if not passt(anzahl("drei")):
    print("ok")`);
    const [a,b]=trace.calls;
    assert.equal(trip(a).site.role,"argument");assert.equal(trip(a).site.target,"passt");
    assert.equal(trip(trace.callBounds.get(a)).use.next,b);
    assert.match(trip(a).why,/passt.*anzahl/);
    const back=trace.callBounds.get(b);
    assert.deepEqual(steps[b].info.defaults,["grenze"]);
    assert.equal(frame(steps[b]).mapping.zahl,'anzahl("drei")');
    assert.equal(trip(b).site.role,"if");
    trace.seek(back);
    assert.equal(steps[trace.conditionUsingReturn()].info.taken,true);
    assert.match(trip(back).why,/not.*if-Block/);
    assert.equal(steps[back].value.value,"False");
});

test("recursive calls with one source line keep separate starts, results and parents",t=>{
    const {steps,trace,trip}=sample(t,`def f(n):
    if n==0: return 1
    return n*f(n-1)
print(f(5))`);
    assert.equal(trace.calls.length,6);
    assert.equal(new Set(trace.calls.map(i=>frame(steps[i]).id)).size,6);
    for(const [j,n] of trace.calls.entries()){
        const end=trace.callBounds.get(n);
        assert.equal(trace.callBounds.get(end),n);
        assert.equal(trip(n).site.recursive, j?true:undefined);
        if(j){assert.match(trip(n).why,/selbst/);}
        assert.equal(steps[end].value.value,["120","24","6","2","1","1"][j]);
        assert.equal(frame(steps[trip(end).use.result]).id,steps[n].stack.at(-2).id);
    }
});
test("a bound method, classmethod, staticmethod and a property are evaluated only once",t=>{
    const {steps,trace,trip}=sample(t,`count=0
class A:
    def go(self, x, scale=2): return x*scale
    @classmethod
    def from_text(cls, t): return int(t)
    @staticmethod
    def double(x): return x*2
    @property
    def operation(self):
        global count
        count+=1
        return self.go
a=A()
print(a.operation(4),a.go(x=3),A.from_text("5"),a.double(8),count)`);
    const calls=name=>trace.calls.filter(n=>frame(steps[n]).name===name);
    assert.equal(calls("operation").length,1);assert.equal(trip(calls("operation")[0]).site,undefined);
    const [first,second]=calls("go");
    assert.equal(trip(first).site.expr,"a.operation(4)");
    assert.deepEqual(frame(steps[first]).mapping,{x:"4"});assert.deepEqual(steps[first].info.defaults,["scale"]);
    assert.deepEqual(frame(steps[second]).mapping,{x:"3"});
    assert.deepEqual(frame(steps[calls("from_text")[0]]).mapping,{t:'"5"'});
    assert.deepEqual(frame(steps[calls("double")[0]]).mapping,{x:"8"});
});
test("cross-file keyword calls and star expansion keep the caller and do not invent missing defaults",t=>{
    const {trace,steps,trip}=sample(t,`from helper import clean
print(clean(name=' Grün '))
args=[' Grün ']
print(clean(*args))`,{files:{"helper.py":`def clean(name,suffix='!'):
    return name.strip()+suffix
`}});
    const [a,b]=trace.calls.filter(n=>frame(steps[n]).name==="clean");
    assert.equal(path.basename(steps[a].file),"helper.py");
    assert.equal(trip(a).code.active,"clean(name=' Grün ')");
    assert.equal(trip(b).code.active,"clean(*args)");
    assert.deepEqual(frame(steps[a]).mapping,{name:"' Grün '"});
    assert.equal(steps[b].info.defaults,undefined);assert.deepEqual(frame(steps[b]).mapping,{});
    assert.equal(steps[trip(trace.callBounds.get(a)).use.next].kind,"output");
});
test("key functions are callbacks and never supply the whole sorted() result",t=>{
    const {trace,steps,trip}=sample(t,`def key(t):
    return len(t.split())
print(sorted(["a b","a","a b c"],key=key))`);
    assert.equal(trace.calls.length,3);
    for(const n of trace.calls){
        assert.equal(trip(n).site.role,"callback");assert.equal(trip(n).site.target,"sorted");
        assert.match(trip(n).why,/Vergleichswert/);
        assert.deepEqual(frame(steps[n]).mapping,{});
        assert.equal(trip(trace.callBounds.get(n)).use,undefined);
    }
});
test("a deferred generator is separate from the next() calls that resume it",t=>{
    const {trace,steps,trip}=sample(t,`def values():
    yield 1
    return 8
it=values()
print(next(it),next(it,"end"))`);
    const n=trace.calls.find(i=>frame(steps[i]).name==="values");
    assert.equal(trip(n).activation,"generator");assert.equal(trip(n).code,undefined);
    assert.equal(trip(trace.callBounds.get(n)).use,undefined);
});
test("custom lookalikes, failed operands and skipped expressions do not get builtin explanations",t=>{
    const {trace,steps,rows,at}=sample(t,`class Name:
    def split(self): return ['a']
def len(x): return 9
x=len(Name().split())
if False and len(Name().split()):
    print("bad")
try: y=int("a".strip())
except ValueError: print(x)`);
    assert.equal(trace.calls.filter(n=>frame(steps[n]).name==="split").length,1);
    assert.ok(!steps.some(s=>s.info.method?.name==="split" || s.info.builtin?.name==="len"));
    assert.deepEqual(rows(at("branch")).map(row=>row.input),["False"]);
    assert.ok(!rows(at("branch")).some(row=>row.fragments));
    assert.ok(!steps.some(s=>s.info.builtin?.name==="int"));
});
test("a generator of many repeated checks has one line index with accessible, exact round stops",t=>{
    const {trace,steps}=sample(t,`n=0
for i in range(90):
    n+=i
print(n)`);
    const file=steps[0].file;
    const hits=trace.visits(file,3);assert.equal(hits.length,90);
    for(const i of [1,8,65,88]){
        const route=trace.roundAt(hits[i]);
        assert.equal(route.round,i+1);assert.ok(route.stops.includes(hits[i]));
        assert.equal(frame(steps[hits[i]]).vars.n.value,String(i*(i+1)/2));
    }
    assert.deepEqual(trace.visits(file,5),[]);
});
test("delta transport is lossless for recursion, assignments, mutations, suspension and multiple scopes",t=>{
    const code=`def rec(n,x):
    if n==0: return x
    x.append(n)
    return rec(n-1,x)
def generator():
    for i in range(5): yield i
out=[]
for k in generator():
    out.append(k)
v=rec(2,out)
del out
print(v)`;
    const raw=sample(t,code,{config:{compactTrace:false}});
    const compact=sample(t,code,{dir:raw.dir});
    const canonical=rows=>rows.map(({stack,globals,heap,...other})=>{
        const ids=new Map();
        // Raw and restored envelopes may place the stack field in a
        // different position. Start from known roots before numbering refs.
        return JSON.parse(JSON.stringify({stack,globals,heap,...other}).replace(/0x[0-9a-f]{6,}/g,id=>{
            if(!ids.has(id)){ids.set(id,ids.size+1);}
            return "ref"+ids.get(id);
        }));
    });
    const restore=rows=>rows.map(({reuse,...e})=>e);
    assert.deepEqual(canonical(restore(compact.steps)),canonical(raw.steps));
    assert.deepEqual(compact.trace.lessons,raw.trace.lessons);
    assert.ok(compact.packets.some(p=>p.frames?.some(f=>f?.changed)));
    assert.ok(compact.packets.some(p=>p.frames?.some(f=>f===null)));
    assert.ok(JSON.stringify(compact.packets).length<JSON.stringify(raw.packets).length*.78);
});
test("new names remain visible when a module contains far more variables than fit",t=>{
    const {trace,steps,at}=sample(t,Array.from({length:110},(_,i)=>"const_"+i+" = "+i).join("\n")+
        "\nlate=len('a b c'.split())\nprint(late)",{config:{maxItems:3}});
    const n=at("assign","late");
    assert.equal(frame(steps[n]).cut,true);
    assert.equal(frame(steps[n]).vars.late.value,"3");
    assert.equal(pathGuide.binding(trace,n,"de").value,"3");
    for(const e of steps){assert.ok(Object.keys(frame(e).vars).length<=3);}
});

test("additional text, set, search and built-in operations have specific bilingual descriptions",t=>{
    const methods={
        rsplit:'s.rsplit(",",1)',splitlines:"s.splitlines(True)",partition:'s.partition(",")',rpartition:'s.rpartition(",")',
        removeprefix:'s.removeprefix("a")',removesuffix:'s.removesuffix("c")',capitalize:"s.capitalize()",title:"s.title()",
        swapcase:"s.swapcase()",casefold:"s.casefold()",isdigit:"s.isdigit()",isdecimal:"s.isdecimal()",isnumeric:"s.isnumeric()",
        isalpha:"s.isalpha()",isalnum:"s.isalnum()",isspace:"s.isspace()",islower:"s.islower()",isupper:"s.isupper()",
        isidentifier:"s.isidentifier()",zfill:"s.zfill(9)",index:"[2,3].index(3)",rfind:'s.rfind("x")',rindex:'s.rindex("a")',
        issubset:"a.issubset(b)",issuperset:"a.issuperset(b)",isdisjoint:"a.isdisjoint(b)",union:"a.union(b)",
        intersection:"a.intersection(b)",difference:"a.difference(b)",symmetric_difference:"a.symmetric_difference(b)"
    };
    const builtins={
        map:"list(map(int,['2']))",filter:"list(filter(None,[0,1]))",reversed:"list(reversed(s))",iter:"next(iter(s))",
        divmod:"divmod(7,3)",isinstance:"isinstance(4,int)",type:"type(2)",pow:"pow(3,4,5)",chr:"chr(97)",ord:"ord('ä')",
        hex:"hex(255)",bin:"bin(9)",oct:"oct(8)",callable:"callable(len)",ascii:"ascii('ß')",repr:"repr('ß')",
        dict:"dict(a=3)",frozenset:"frozenset(a)"
    };
    const code=["s='a,b,c'","a={1,2}","b={2,3}",...Object.values({...methods,...builtins}).map(expr=>"result="+expr),"print('done')"].join("\n");
    const {steps}=sample(t,code);
    const named=new Set();
    for(const [at,e] of steps.entries()){
        const call=e.info.method||e.info.builtin;
        if(!call){continue;}
        named.add(call.name);
        for(const lang of ["de","en"]){
            const s=PLVStory.describe(steps,at,lang);
            assert.ok(s.title && s.summary,call.name);
            assert.ok(!s.summary.includes("undefined"));assert.ok(s.route.length);
        }
    }
    for(const name of Object.keys({...methods,...builtins})){assert.ok(named.has(name),name);}
    t.diagnostic(Object.keys(methods).length+" methods and "+Object.keys(builtins).length+" builtins");
});
test("short circuit, argument rebinding and failed calls do not replay tests or claim a result",t=>{
    const {steps,trace,trip}=sample(t,`seen=[]
class Flag:
    def __bool__(self):
        seen.append("checked")
        return False
def first(x): return x
def update():
    global first
    first=lambda x: x*2
    return 3
if Flag() and first(10):
    print("wrong")
print(first(update()),first(4),seen)
def fail(): raise ValueError("stop")
try: fail()
except ValueError: pass`);
    assert.equal(trace.calls.filter(at=>frame(steps[at]).name==="__bool__").length,1);
    const n=trace.calls.find(i=>frame(steps[i]).name==="first");
    assert.equal(trip(n).code.active,"first(update())");
    assert.equal(frame(steps[n]).mapping.x,"update()");
    const failed=trace.calls.find(i=>frame(steps[i]).name==="fail");
    assert.equal(steps[trace.callBounds.get(failed)].kind,"unwind");
    assert.equal(trace.returnUse(trace.callBounds.get(failed)),undefined);
});
test("each of the distinct consumers gets a reason in both languages",t=>{
    const {trace,steps,trip}=sample(t,`def give(x): return x
def use(): return give(42)
a=give(2)
b=give(3)*2
c=len(give("word"))
d=give(" text ").strip()
if give(True): pass
while give(False): pass
for v in give([1]): pass
result=[give(i) for i in [1,2] if give(i)]
p=give([1,2])[0]
q=[4,5][give(1)]
assert give(True)
msg=f"value {give(4)}"
a=give(1) if give(True) else 0
give("discard")
print(use())`);
    const calls=trace.calls.filter(n=>frame(steps[n]).name==="give");
    const roles=new Set(calls.map(n=>trip(n).site?.role));
    for(const role of ["assign","calculation","argument","method","if","while","for","collection","filter","index",
        "position","assert","format","choice","statement","return"]){assert.ok(roles.has(role),role);}
    for(const n of calls){
        assert.ok(trip(n).code,frame(steps[n]).name);
        const back=trip(trace.callBounds.get(n));assert.ok(back.use,JSON.stringify(back));
        assert.ok(trip(n).why && travel.describe(trace,n,"en").why);
    }
});

test("assert keeps the lazy message and a single truth test",t=>{
    const {steps,trace,trip}=sample(t,`seen=[]
def reason():
    seen.append("message")
    return "bad"
class Flag:
    def __init__(self,val): self.val=val
    def __bool__(self):
        seen.append("test")
        return self.val
def flag(value):
    return Flag(value)
assert flag(True), reason()
try:
    assert flag(False), reason()
except AssertionError: pass
print(seen)`);
    const calls=name=>trace.calls.filter(n=>frame(steps[n]).name===name);
    assert.equal(calls("reason").length,1);assert.equal(calls("__bool__").length,2);
    assert.ok(calls("flag").every(n=>trip(n).site.role==="assert"));
    assert.notEqual(trip(calls("reason")[0]).site.role,"assert");
});

test("completed inline generators show a compact example and preserve all yields and arithmetic",t=>{
    const {steps,trace,at}=sample(t,`lines=['a b c','eins','ab cd','y z']
total=sum(len(s.split()) for s in lines)
print(total)`);
    assert.equal(trace.lessonCount,6);
    const [group]=trace.groups.values();
    assert.equal(group.stream.consumer,"sum");
    assert.equal(group.stream.target,"s");
    assert.deepEqual(group.rounds.map(i=>steps[i].value.value),["3","1","2","2"]);
    const summary=pathGuide.rounds(trace,group,"de");
    assert.equal(summary.entries.length,4);
    for(const [j,n] of group.rounds.entries()){
        const rows=pathGuide.compute(trace,n,"de",group.starts[j]);
        assert.deepEqual(callNames(rows),["split","len"]);
        assert.equal(rows.at(-1).output,steps[n].value.value);
        const route=trace.roundAt(n);
        assert.equal(route.round,j+1);assert.ok(route.stops.includes(n));
    }
    assert.equal(frame(steps[at("assign","total")]).vars.total.value,"8");
});
test("no generator grouping hides a callback, walrus assignment, output, error, mutation or input",t=>{
    const {trace}=sample(t,`def own(v): return v*2
values=[1,2,3,4]
a=sum(own(v) for v in values)
b=sum((y:=v) for v in values)
c=list(print(v) for v in values)
d=list(input("?") for v in values)
e=list(values.pop() for _ in range(3))
try: f=sum(10/x for x in [2,3,4,0])
except ZeroDivisionError: print("error")
g=any(x==4 for x in [1,2,3,4,5])
h=sum(x for x in range(9) if x>2)
print(a,b,c,d,e,g,h)`,{answers:["a","b","c","d"]});
    assert.ok(![...trace.groups.values()].some(g=>g.stream));
    assert.equal(trace.lessons.filter(n=>trace.steps[n].kind==="input").length,4);
    assert.ok(trace.lessons.some(n=>trace.steps[n].kind==="exception"));
});

test("a comparison after a return names the other side and uses the values from that exact invocation",t=>{
    const {trace,steps,trip}=sample(t,`def count(t): return len(t.split())
def long_enough(s,minimum=3): return count(s)>=minimum
def short_enough(s,maximum): return maximum>=count(s)
def fixed(s): return count(s)==4
def wrap(s): return count(s)
print(long_enough('a b c d'),short_enough('e',2),fixed('f g'),wrap('h'))`);
    const calls=trace.calls.filter(n=>frame(steps[n]).name==="count");
    const back=calls.map(n=>trace.callBounds.get(n));
    assert.match(trip(calls[0]).why,/Vergleich mit minimum.*long_enough/);
    assert.match(trip(back[0]).why,/4 mit minimum \(3\)/);
    assert.match(trip(back[1]).why,/1 mit maximum \(2\)/);
    assert.match(travel.describe(trace,back[1],"en").why,/compares 1 with maximum \(2\)/);
    assert.match(trip(back[2]).why,/2 mit 4/);
    assert.match(trip(back[3]).why,/weiter/);
    const early=new Trace();
    for(const step of steps.slice(0,back[0]+1)){early.add(step);}
    assert.doesNotMatch(travel.describe(early,back[0],"de").why,/minimum \(3\)|vergleicht/);
});
test("a small snapshot with a long list still shows the current conversion, without a false list mutation",t=>{
    const {trace,steps}=sample(t,`data=['a b','a b c']*50
total=sum(len(s.split()) for s in data)
print(total)`,{config:{maxSnapshotBytes:8192}});
    const [group]=trace.groups.values();
    assert.equal(group.rounds.length,100);
    const n=group.rounds[83];
    assert.equal(steps[n].value.value,"3");
    assert.deepEqual(callNames(pathGuide.compute(trace,n,"de",group.starts[83])),["split","len"]);
    assert.equal(trace.lessonCount,6);
    for(let i=1;i<steps.length;i++){
        assert.ok(!PLVModel.changes(steps[i-1],steps[i]).some(d=>d.key==="data" && d.mutation));
    }
});

test("nested mistakes explain missing calls, wrong receivers, separators, lengths and item types in both languages",t=>{
    const cases=[
        ["len(['a','b'].split())",/schon eine Liste.*split/,/already a list/],
        ["len(('a','b').splitlines())",/Tupel.*splitlines/,/tuple/],
        ["len('eins zwei'.split)",/Funktion selbst.*Klammern/,/function itself.*parentheses/],
        ["len('wort'.split(''))",/Trennzeichen.*list\(text\)/,/separator.*individual characters/],
        ["len([3,5].sort())",/None.*sort\(\)/,/None.*sort\(\)/],
        ["int('3 4'.split())",/ganze Liste.*jeden einzeln/,/entire list.*separately/],
        ["','.join(['a',4])",/Position 1.*int.*map/,/index 1.*int.*map/],
        ["len(123)",/Zahl.*Zeichen/,/number.*characters/],
        ["len(filter(str,['m']))",/Iterator.*verbraucht/,/iterator.*consumes/],
    ];
    const code=cases.map(([line])=>"try:\n    "+line+"\nexcept Exception: pass\n").join("")+
        "class list: pass\ntry:\n    len(list().split())\nexcept AttributeError: pass";
    const {steps}=sample(t,code);
    const errors=steps.filter(s=>s.kind==="exception");
    assert.equal(errors.length,cases.length+1);
    cases.forEach(([code,de,en],n)=>{
        for(const [lang,regex] of [["de",de],["en",en]]){
            const help=PLVLesson.errorHelp(errors[n].info,lang);
            assert.match(help.why+" "+help.check,regex,code+" "+lang);
        }
    });
    assert.equal(errors.at(-1).info.missingMethod,undefined);
    assert.doesNotMatch(PLVLesson.errorHelp(errors.at(-1).info,"de").why,/schon eine Liste/);
});

test("inline choices explain nested conditions once and keep the selected branch separate",t=>{
    const {steps,trace,rows,at}=sample(t,`s=" 11 "
a=int(s.strip()) if s.strip().isdecimal() else 1/0
b="ok" if len(s.strip().split()) < 2 else "lang"
d=len(s.split()) + (12 if s.startswith("a") else len(s))
k=1 if not s.strip() or s.strip().isdigit() else 3
q=1 if s or s.split("") else 2
print(a,b,d,k,q)`);
    const choices=trace.lessons.filter(i=>steps[i].kind==="choice");
    assert.equal(choices.length,5);
    assert.deepEqual(callNames(rows(choices[0])),["strip","isdecimal"]);
    assert.deepEqual(callNames(rows(at("assign","a"))),["strip","int"]);
    assert.deepEqual(callNames(rows(choices[1])),["strip","split","len",undefined]);
    assert.deepEqual(rows(choices[1]).map(r=>r.output),["'11'","['11']","1","True"]);
    assert.deepEqual(callNames(rows(at("assign","d"))),["split","len","len",undefined]);
    assert.deepEqual(rows(choices[3]).map(r=>r.output),["'11'","False","'11'","True"]);
    assert.deepEqual(steps[choices[4]].info.short,['s.split("")']);
    assert.ok(!steps.some(s=>s.kind==="exception"));
});
