const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const { Trace, frame } = require("../media/model");
const lesson = require("../media/lesson");
const runner = path.resolve(__dirname,"../python/runner.py");

function record(t, source, answers=[],expectedReason="ok") {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"PLV learning "));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,"lesson.py");
    fs.writeFileSync(file,source);
    const config={token:"local-test",maxItems:16,maxSnapshotBytes:8192};
    const messages=[config,...answers.map((value,i)=>({token:config.token,id:i+1,value}))];
    const output=execFileSync(process.env.PLV_PYTHON||"python3",["-I","-B","-u",runner,file,dir],{
        input:messages.map(m=>JSON.stringify(m)+"\n").join(""),maxBuffer:32*1024*1024
    });
    const trace=new Trace();trace.mode="learn";
    const events=output.toString().trimEnd().split("\n").map(line=>JSON.parse(line));
    for (const e of events){trace.add(e);}
    assert.equal(trace.done.reason,expectedReason);
    return {trace,events};
}

test("unrelated nested loops explain actual rounds, values, function scopes and early return", t=>{
    const {trace}=record(t,[
        "def first_match(groups, threshold):",
        "    for group in groups:",
        "        for score in group:",
        "            if score >= threshold:",
        "                return score",
        "    return None",
        "answer = first_match([[1], [4, 8]], 4)"
    ].join("\n"));
    const at=trace.steps.findIndex(e=>e.kind==="iteration" && e.info.target==="score" && e.value.value==="4");
    trace.seek(at);
    assert.ok(trace.lessons.includes(at));
    assert.match(lesson.explain(trace.steps,at,"de"),/zum 1\. Mal.*score = 4/);
    const context=lesson.loopContext(trace.current,"en");
    assert.match(context,/line 2 \(iteration 2.*line 3 \(iteration 1, score = 4/);
    const targets=trace.loopTargets(frame(trace.current).loops.at(-1));
    assert.equal(targets.next,undefined);
    assert.equal(trace.steps[targets.end].kind,"return");
    assert.match(lesson.explain(trace.steps,targets.end,"de"),/gibt 4 zurück.*Zeile 7.*Schleifen/);
    const decision=trace.steps.findIndex(e=>e.kind==="branch" && e.info.taken);
    assert.match(lesson.explain(trace.steps,decision,"en"),/Is 4 greater than or equal to 4\? Yes/);
});
test("local assignment explanations use only evidence from that statement (including repeat visits)", t=>{
    const {trace}=record(t,"amount=1\nwhile amount < 8:\n    amount=amount*2\n");
    const assignments=trace.steps.flatMap((e,i)=>e.kind==="assign" && e.line===3?[i]:[]);
    assert.equal(assignments.length,3);
    const values=assignments.map(i=>lesson.evidenceFor(trace.steps,i).find(e=>e.kind==="calc").value.value);
    assert.deepEqual(values,["2","4","8"]);
    assert.match(lesson.explain(trace.steps,assignments[2],"de"),/hatte den Wert 4.*Wert 8/);
    const start=trace.steps.findIndex(e=>e.kind==="iteration");
    trace.seek(start);
    const targets=trace.loopTargets(frame(trace.current).loops[0]);
    assert.equal(trace.steps[targets.next].info.progress.count,2);
    assert.equal(trace.steps[targets.end].info.reason,"false");
});
test("caught exceptions end only loops abandoned before the handler",t=>{
    const {trace}=record(t,"for x in [1,2]:\n try:\n  for y in [0]:\n   a=x/y\n except ZeroDivisionError:\n  print(x)\n");
    const at=trace.steps.findIndex(e=>e.kind==="iteration" && e.info.target==="y");
    trace.seek(at);
    const caught=trace.steps[trace.loopTargets(frame(trace.current).loops.at(-1)).end];
    assert.equal(caught.kind,"handled");
    assert.deepEqual(frame(caught).loops.map(loop=>loop.target),["x"]);
});
test("guided counts match the slider and each input remains independently actionable while browsing",t=>{
    const code=fs.readFileSync(path.resolve(__dirname,"../examples/kisten.py"),"utf8");
    const {trace,events}=record(t,code,["101","60"]);
    const live=new Trace();live.mode="learn";
    const prompts=[];
    for(const e of events){
        live.add(e);
        if(e.type==="input"){
            live.seek(0);
            assert.equal(live.input.id,e.id);
            prompts.push({id:e.id,steps:live.steps.length,lessons:live.lessonCount});
            live.seek(live.lessonStep(live.lessonCount-1));
            assert.equal(live.current.kind,"input");
        }
    }
    assert.deepEqual(prompts.map(p=>p.id),[1,2]);
    assert.ok(prompts[1].steps>prompts[0].steps);
    assert.ok(trace.steps.length>=1000);
    assert.ok(trace.lessonCount<trace.steps.length/2);
    for(let i=1;i<trace.lessonCount;i++){
        trace.move(1);assert.equal(trace.at,trace.lessonStep(i));
    }
    for(let i=trace.lessonCount-2;i>=0;i--){
        trace.move(-1);assert.equal(trace.lessonOrdinal(),i);
    }
    assert.equal(trace.input,null);
    t.diagnostic("packing order: "+trace.lessonCount+" learning steps from "+trace.steps.length+" raw events");
});

test("substeps show reads, creation, index access and a shared object's identity",t=>{
    const {trace}=record(t,"b=[4]\na=b\nc=a[0]\na.append(5)\na=[6]\n");
    const find=n=>trace.steps.findIndex(e=>e.kind==="assign" && e.line===n);
    assert.match(lesson.explain(trace.steps,find(1),"de"),/Variable b mit dem Wert \[4\] an/);
    assert.match(lesson.explain(trace.steps,find(2),"de"),/Beide Namen/);
    assert.ok(lesson.evidenceFor(trace.steps,find(3)).some(e=>e.kind==="access" && e.value.value==="4"));
    const {start,end}=trace.substeps(find(2));
    assert.equal(end,find(2));
    assert.ok(trace.steps.slice(start,end).some(s=>s.info.expr==="b"));
    const shared=frame(trace.steps[end]).vars.b.ref;
    assert.deepEqual(global.PLVModel.incoming(trace.steps[end],shared).map(x=>x.name).sort(),["a","b"]);
    assert.notEqual(frame(trace.steps[find(5)]).vars.a.ref,shared);
});
test("a call's own steps and direct boolean use remain distinct in nested calls",t=>{
    const {trace}=record(t,"def big(n):\n return n>1\nif big(3):\n print('yes')\n");
    const call=trace.calls[0];
    const inside=trace.callSteps.get(frame(trace.steps[call]).id);
    assert.ok(inside.every(i=>frame(trace.steps[i]).name==="big"));
    trace.seek(inside.at(-1));
    assert.equal(trace.current.kind,"return");
    assert.equal(trace.steps[trace.conditionUsingReturn()].info.expr,"big(3)");
});
test("both interface languages cover all marked controls and error guidance",()=>{
    require("../media/language");
    const html=fs.readFileSync(path.resolve(__dirname,"../media/index.html"),"utf8");
    const keys=Array.from(html.matchAll(/data-(?:i|tip|aria)="([^"]+)"/g),m=>m[1]);
    const app=fs.readFileSync(path.resolve(__dirname,"../media/app.js"),"utf8");
    keys.push(...Array.from(app.matchAll(/\bt\("([^"]+)"\)/g),m=>m[1]));
    for(const k of keys){assert.ok(global.PLVWords[k]?.every(s=>typeof s==="string" && s.length>0),k);}
    const langs=["package.nls.de.json","package.nls.json"].map(file=>JSON.parse(fs.readFileSync(path.resolve(__dirname,"..",file))));
    assert.deepEqual(Object.keys(langs[0]).sort(),Object.keys(langs[1]).sort());
    assert.match(lesson.errorHelp({diagnosis:"SyntaxError",message:"expected ':'"},"de").why,/Doppelpunkt/);
    assert.match(lesson.errorHelp({diagnosis:"NameError",message:"name 'preis' is not defined"},"de").why,/preis/);
    assert.match(lesson.errorHelp({diagnosis:"IndexError"},"en").check,/0, 1 and 2/);
    assert.match(lesson.errorHelp({error:"UserError"},"de").why,/UserError/);
});

test("every event is reachable in folded rounds, including nested loops and output",t=>{
    const {trace}=record(t,"for x in range(8):\n for y in range(4):\n  print(x+y)\n");
    assert.ok(trace.groups.size>0);
    const covered=new Set();
    for(let n=0;n<trace.lessonCount;n++){
        const end=trace.lessonStep(n), bounds=trace.substeps(end);
        for(let i=bounds.start;i<=end;i++){covered.add(i);}
    }
    assert.equal(covered.size,trace.steps.length);
    assert.ok(trace.logs.length===64);
    const {trace:inputTrace}=record(t,"for x in range(5):\n if x==2:\n  name=input('name')",["Ada"]);
    assert.ok(!inputTrace.groups.size);
    const answer=inputTrace.steps.findIndex(e=>e.kind==="answer");
    const saved=inputTrace.lessonEndingAtOrAfter(answer);
    assert.ok(answer>=0 && !inputTrace.lessons.includes(answer));
    assert.equal(inputTrace.steps[saved].kind,"assign");
    assert.ok(inputTrace.substeps(saved).start<=answer);
    assert.equal(frame(inputTrace.steps[saved]).vars.name.value,"'Ada'");
});

test("live grouping on both sides of input preserves every raw step and its order",t=>{
    const code="total=0\nfor n in range(120):\n total+=n\n if n==60:\n  name=input('Name?')\nprint(total)";
    const {events}=record(t,code,["Test"]);
    const live=new Trace();
    let pending;
    const raw=events.filter(e=>e.type==="step");
    for(const e of events){
        live.add(e);
        if(e.type==="input"){
            pending=live.at=live.steps.length-1;
            assert.equal(live.current.kind,"input");
            assert.ok(live.groups.size>0);
            assert.ok(live.lessonCount<20);
            assert.ok(live.lessons.includes(pending));
        }
    }
    assert.equal(live.groups.size,2);
    assert.ok(live.lessonCount<30);
    assert.deepEqual(live.steps,raw);
    for(let i=0;i<raw.length;i++){
        const end=live.lessonEndingAtOrAfter(i), span=live.substeps(end);
        assert.ok(span.start<=i && i<=end);
    }
    assert.ok([...live.groups.values()].every(g=>g.end<pending || g.start>pending));
    t.diagnostic(live.lessonCount+" learning steps, "+raw.length+" raw events");
});

require("../media/story");
test("range distinguishes written arguments from defaults, direction and an empty interval",t=>{
    const {trace}=record(t,[
        "stride=-2",
        "for n in range(3): pass",
        "for n in range(2,7): pass",
        "for n in range(7,1,stride): pass",
        "for n in range(3,1): pass",
        "known=range(3)",
        "for n in known: pass"
    ].join("\n"));
    const stories=trace.steps.flatMap((e,i)=>e.kind==="loop_start"?[PLVStory.describe(trace.steps,i,"de")]:[]);
    assert.deepEqual(stories[0].route.map(v=>[v.text,v.note]),[["0","Standardwert"],["3","aus dem Code"],["1","Standardwert"]]);
    assert.deepEqual(stories[1].route.map(v=>v.note),["aus dem Code","aus dem Code","Standardwert"]);
    assert.match(stories[2].summary,/um 2 zurück/);
    assert.deepEqual(stories[2].route.at(-1),{label:"Schrittweite",text:"stride → -2",note:"aus dem Code"});
    assert.match(stories[3].summary,/leer/);
    assert.ok(stories[4].route.every(row=>!row.note));
});
test("input, conversion and binding are one chain and generic calls retain their actual result",t=>{
    const {trace}=record(t,"amount=int(input('quantity?'))\nbase=int('ff',base=16)\nsize=len([amount,base])\ndef own(n,k=4):\n return n*k\nanswer=own(size)\n",["008"]);
    const assignments=trace.steps.flatMap((e,i)=>e.kind==="assign"?[PLVStory.describe(trace.steps,i,"de")]:[]);
    assert.deepEqual(assignments[0].route.map(v=>[v.label,v.text]),[["Eingabetext","'008'"],["int()","8"],["Unter diesem Namen merken","amount"]]);
    assert.match(assignments[0].details[0],/Basis 10/);
    assert.match(assignments[1].summary,/255/);
    assert.match(assignments[1].details[0],/16/);
    assert.match(assignments[2].summary,/wie viele/);
    assert.deepEqual(assignments[3].route.map(r=>r.text),["own(size)","8","answer"]);
    assert.deepEqual(trace.steps[trace.calls[0]].info.defaults,["k"]);
});
test("shadowed names and unpacked arguments never acquire guessed defaults or conversions",t=>{
    const {trace}=record(t,"def int(x): return x\ndef range(n): return [n]\nx=int('07')\nfor n in range(5): pass\nfrom builtins import range as sequence\nfor n in sequence(*(1,4)): pass\n");
    assert.ok(trace.steps.every(e=>!e.info.builtin));
    const at=trace.steps.findIndex(e=>e.kind==="assign" && e.info.expr==="x");
    assert.match(PLVStory.describe(trace.steps,at,"de").summary,/'07'/);
    assert.ok(trace.steps.filter(e=>e.kind==="loop_start" && e.info.progress.range).every(e=>e.info.fromStep!==undefined));
});
test("observed ordinary statements and formatted text receive code-specific guidance",t=>{
    const {trace}=record(t,"from contextlib import nullcontext\nwith nullcontext(5) as n:\n assert n>0\n text=f'Wert {n}'\nmatch n:\n case 5:\n  pass\n");
    const present=trace.lessons.map(i=>PLVStory.describe(trace.steps,i,"en")).filter(Boolean);
    assert.ok(present.some(s=>s.summary?.includes("nullcontext(5)")));
    assert.ok(present.some(s=>s.summary?.includes("n>0")));
    assert.ok(present.some(s=>s.summary?.includes("case patterns")));
    assert.ok(present.some(s=>s.route?.some(r=>r.text==="'Wert 5'")));
});

test("round identifies its input by parameter even when keyword order changes",t=>{
    const {trace}=record(t,"a=round(ndigits=1,number=3.141)\nb=round(3.141,1)\nc=round(number=3.141)");
    const stories=trace.steps.flatMap((e,i)=>e.kind==="assign"?[PLVStory.describe(trace.steps,i,"de")]:[]);
    assert.deepEqual(stories.map(s=>s.route[0].text),["3.141","3.141","3.141"]);
    assert.deepEqual(stories.map(s=>s.route[1].text),["3.1","3.1","3"]);
});
test("a missing file is named in both the explanation and Python diagnostic",t=>{
    const {trace}=record(t,"open('farben.csv')",[],"error");
    const failure=trace.steps.find(s=>s.kind==="error").info;
    assert.equal(failure.error,"FileNotFoundError");
    assert.match(failure.message,/farben\.csv/);assert.match(failure.message,/Errno/);
    for(const lang of ["de","en"]){assert.match(lesson.errorHelp(failure,lang).why,/farben\.csv/);}
});

test("guided text operations preserve order, sign, spaces, repeated slices and optional details",t=>{
    const {trace}=record(t,"s='Post karte'\nlast=s[-5:]\nprint(s[:4]+s[-5:]+s[:4])\nback=s[::-2]\nempty=s[5:2]\ncombined=s[:4]+'!'\n");
    const guided=trace.lessons.map(i=>[trace.steps[i],PLVStory.describe(trace.steps,i,"de")]);
    const find=name=>guided.find(([e])=>e.kind==="assign" && e.info.expr===name)[1];
    const last=find("last");
    assert.match(last.summary,/5\. Zeichen von hinten/);
    assert.deepEqual(last.route.map(i=>i.text),["s[-5:]","'karte'","last"]);
    assert.deepEqual(last.slice.cells[0],[5,"'k'"]);
    const sign=trace.steps.find(e=>e.info.sourceKind==="SignedNumber" && e.info.bound?.access==="s[-5:]");
    assert.equal(sign.info.expr,"-5");assert.equal(sign.value.value,"-5");
    assert.ok(!trace.steps.some(e=>e.line===2 && e.kind==="value" && e.info.expr==="5"));
    const pieces=guided.find(([e,s])=>e.line===3 && s?.parts)[1];
    assert.deepEqual(pieces.parts.map(p=>[p.expr,p.value]),[["s[:4]","'Post'"],["s[-5:]","'karte'"],["s[:4]","'Post'"]]);
    assert.match(pieces.parts[1].note,/5\. Zeichen von hinten/);
    assert.equal(pieces.result,"'PostkartePost'");
    assert.deepEqual(guided.filter(([e])=>e.line===3).map(([e])=>e.kind),["calc","output"]);
    assert.equal(find("back").slice.cells[1][0],7);
    assert.match(find("empty").summary,/leer/);
    assert.equal(find("combined").binding,"combined");
});

test("successive output writes form a single stop without hiding line breaks or later input",t=>{
    const {trace}=record(t,"print('a', 'b', sep=' / ', end='!')\nprint()\nname=input('Name? ')\nprint(name)",["X"]);
    const writes=trace.lessons.filter(i=>trace.steps[i].kind==="output");
    assert.deepEqual(writes.map(i=>trace.outputText(i)),["a / b!","\n","X\n"]);
    assert.deepEqual(trace.logs.filter(([i])=>trace.steps[i].line===1).map(row=>row[1]),["a"," / ","b","!"]);
    const {start,end}=trace.substeps(writes[0]);
    assert.equal(trace.steps.slice(start,end+1).filter(e=>e.kind==="output").length,4);
    assert.deepEqual(trace.steps.map(e=>e.kind).filter(k=>["input","answer"].includes(k)),["input","answer"]);
    const pending=trace.lessons.find(i=>trace.steps[i].kind==="input");
    assert.equal(trace.steps[pending].info.prompt,"Name? ");
    assert.equal(trace.logs.map(row=>row[1]).join(""),"a / b!\nName? X\nX\n");
});

test("error guidance names the missing parameter, wrong counts, and invalid slice step",t=>{
    for(const [code,de,en] of [
        ["def scale(value, factor): return value*factor\nscale(3)",/scale.*factor/,/scale.*factor/],
        ["a,b=[1]",/2 Werte.*1/,/2 values.*1/],
        ["a,*b,c=[1]",/mindestens 2.*1/,/at least 2.*1/],
        ["a,b=[1,2,3]",/2 Werte.*mehr/,/2 values.*more/],
        ["x='abc'[::0]",/Schrittweite.*0/,/step is zero/],
        ["x=0**-2",/negativen Zahl potenzieren/,/negative power/],
        ["x=next(iter([]))",/kein weiterer Wert/,/no further value/]
    ]){
        const {trace}=record(t,code,[],"error");
        const info=trace.steps.find(e=>e.kind==="error").info;
        assert.match(lesson.errorHelp(info,"de").why,de);
        assert.match(lesson.errorHelp(info,"en").why,en);
    }
});

test("3.15 explains deferred imports, unpacking and the entries in an immutable dictionary",t=>{
    const version=execFileSync(process.env.PLV_PYTHON||"python3",["-I","-c","import sys; print(sys.version_info.minor)"],{encoding:"utf8"});
    if(Number(version)<15){t.skip("requires Python 3.15");return;}
    const {trace}=record(t,[
        "lazy import fractions",
        "rows=[[1],[2,3]]",
        "nums=[*row for row in rows]",
        "maps=[{'a':1},{'b':2}]",
        "merged={**m for m in maps}",
        "fixed=frozendict(merged)"
    ].join("\n"));
    const at=trace.steps.findIndex(e=>e.kind==="import");
    assert.match(lesson.explain(trace.steps,at,"de"),/ersten Verwenden/);
    assert.match(lesson.explain(trace.steps,at,"en"),/first used/);
    for(const [binding,label,expr] of [["nums","Elemente einzeln übernehmen","*row"],["merged","Schlüssel und Werte übernehmen","**m"]]){
        const position=trace.steps.findIndex(e=>e.kind==="assign" && e.info.expr===binding);
        const story=PLVStory.describe(trace.steps,position,"de");
        assert.ok(story.route.some(row=>row.label===label && row.text===expr));
    }
    const last=trace.steps.at(-1);
    assert.equal(lesson.readable(frame(last).vars.fixed,last,"de"),"frozendict({'a': 1, 'b': 2})");
});

const pathGuide=require("../media/path");
const guidedKinds=trace=>trace.lessons.map(i=>trace.steps[i].kind);
const locate=(trace,kind,expr)=>trace.steps.findIndex(s=>s.kind===kind && (expr===undefined || s.info.expr===expr));
function verifyRoute(trace){
    let after=0;
    for(let n=0;n<trace.lessonCount;n++){
        const end=trace.lessonStep(n), range=trace.substeps(end);
        assert.equal(range.start,after,"no repeated or missing execution inside a learning step");
        assert.ok(range.start<=end);
        assert.equal(range.end,end);
        for(let i=range.start;i<=range.end;i++){assert.equal(trace.lessonEndingAtOrAfter(i),end);}
        after=end+1;
    }
    assert.equal(after,trace.steps.length);
}

test("questions stay interactive and a successful conversion keeps the exact input and output in one step",t=>{
    const {trace,events}=record(t,"amount=int(input('How many? '))\nprice=3\nrebate=2\ntotal=amount * price - rebate\nprint('Sum:', total, 'EUR')",["004"]);
    assert.deepEqual(guidedKinds(trace),["module","input","assign","assign","assign","assign","output","return"]);
    const live=new Trace();
    for(const e of events){
        live.add(e);
        if(e.type==="input"){
            assert.equal(live.input.id,1);
            assert.equal(live.steps[live.lessons.at(-1)].kind,"input");
            assert.equal(live.logs.at(-1)[1],"How many? ");
        }
    }
    const answer=locate(trace,"answer"), stored=locate(trace,"assign","amount");
    assert.equal(trace.lessonEndingAtOrAfter(answer),stored);
    assert.deepEqual(PLVStory.describe(trace.steps,stored,"de").route.map(r=>r.text),["'004'","4","amount"]);
    const at=locate(trace,"assign","total");
    const rows=pathGuide.compute(trace,at,"de");
    assert.deepEqual(rows.map(x=>[x.input,x.output]),[["4 × 3","12"],["12 − 2","10"]]);
    assert.equal(rows[0].values,"amount = 4 · price = 3");
    assert.deepEqual(pathGuide.binding(trace,at,"de"),{name:"total",created:true,old:undefined,value:"10"});
    assert.equal(trace.logs.map(r=>r[1]).join(""),"How many? 004\nSum: 10 EUR\n");
    verifyRoute(trace);
    const two=record(t,"x = int(input('From? '))\ny = int(input('To? '))\nfor i in range(x,y,2):\n print(i)",["2","7"]).trace;
    assert.equal(two.lessonCount,14);
    assert.deepEqual(guidedKinds(two).slice(1,5),["input","assign","input","assign"]);
    verifyRoute(two);
});

test("input failure and code between an answer and its use are never mistaken for a conversion",t=>{
    const {trace}=record(t,"try:\n a=int(input('A: '))\nexcept ValueError:\n a=0\nprint(a)",["no"]);
    assert.deepEqual(guidedKinds(trace).filter(k=>["input","answer","exception","handled"].includes(k)),["input","answer","exception","handled"]);
    assert.ok(!guidedKinds(trace).includes("error"));
    const custom=record(t,"def int(s):\n print('echo')\n return s\nx=int(input('A: '))",["003"]).trace;
    assert.deepEqual(guidedKinds(custom).slice(2,7),["input","answer","call","output","return"]);
    assert.equal(custom.steps[locate(custom,"assign","x")].stack[0].vars.x.value,"'003'");
    verifyRoute(trace);verifyRoute(custom);
});

test("one propagated failure has one guided stop and retains the original stack, operands and every unwind",t=>{
    const {trace}=record(t,"def div(a,b):\n return a / b\n\ndef cost(items):\n return div(10, items)\n\nprint(cost(0))",[],"error");
    assert.deepEqual(guidedKinds(trace),["module","define","define","call","call","error"]);
    const at=trace.lessons.at(-1), origin=trace.steps[trace.steps[at].info.failureStep];
    assert.equal(origin.line,2);
    assert.deepEqual(origin.stack.map(f=>f.name),["<module>","cost","div"]);
    assert.deepEqual(origin.info.attempt.operands.map(v=>v.value),["10","0"]);
    assert.equal(trace.steps.filter(e=>e.kind==="unwind").length,3);
    verifyRoute(trace);
    const chain=record(t,"try:\n 1/0\nexcept ZeroDivisionError:\n print('handling')\n raise KeyError('second')",[],"error").trace;
    assert.deepEqual(guidedKinds(chain).filter(k=>["exception","handled","output","error"].includes(k)),["exception","handled","output","error"]);
    verifyRoute(chain);
});

test("a return tells its own calculation, the later if uses its result and a new substep starts after the call",t=>{
    const {trace}=record(t,"def divisible(a, b):\n return a % b == 0\nif divisible(9,3):\n print('yes')");
    const at=trace.steps.findIndex(e=>e.kind==="return" && frame(e).name==="divisible");
    trace.seek(at);
    const condition=trace.conditionUsingReturn();
    assert.equal(trace.steps[condition].kind,"branch");
    assert.deepEqual(pathGuide.compute(trace,at,"en").map(r=>[r.input,r.output]),[["9 % 3","0"],["0 == 0","True"]]);
    assert.deepEqual(pathGuide.compute(trace,condition,"de").map(r=>r.output),["True"]);
    assert.equal(trace.substeps(condition).start,at+1);
    verifyRoute(trace);
    const f=record(t,"def number(x):\n try:\n  return x+1\n finally:\n  print(x*3)\ny=number(4)").trace;
    assert.deepEqual(pathGuide.compute(f,locate(f,"return"),"en").map(r=>r.output),["5"]);
    verifyRoute(f);
});

test("short circuits, comparison chains, negation and repeated while checks use captured Python outcomes",t=>{
    const {trace}=record(t,"age=12\ncard=True\nif 6<=age<18 and card: pass\nif 18<=age<24 and 1/0: pass\nif not []: pass\nif age or 1/0: pass\nwhile age>10: age-=1");
    const branch=trace.steps.flatMap((e,n)=>e.kind==="branch"?[n]:[]);
    const rows=n=>pathGuide.compute(trace,n,"de").map(r=>[r.input,r.output]);
    assert.deepEqual(rows(branch[0]),[["6 <= 12","True"],["12 < 18","True"],["card","True"]]);
    assert.deepEqual(rows(branch[1]),[["18 <= 12","False"]]);
    assert.deepEqual(trace.steps[branch[1]].info.short,["1/0"]);
    assert.deepEqual(rows(branch[2]),[["not False","True"]]);
    assert.deepEqual(rows(branch[3]),[["age","True"]]);
    assert.deepEqual(rows(locate(trace,"iteration")),[["12 > 10","True"]]);
    assert.deepEqual(rows(locate(trace,"loop_end")),[["10 > 10","False"]]);
    const decrement=trace.steps.findIndex(e=>e.kind==="assign" && e.info.op==="Sub");
    assert.deepEqual(rows(decrement),[["12 − 1","11"]]);
    assert.equal(pathGuide.binding(trace,decrement,"en").old,"12");
    verifyRoute(trace);
});

test("a loop overview shows the exceptional continue and visits only useful steps within one round",t=>{
    const {trace}=record(t,"values=[2,4,3,0,5,6]\ntotal=0\nfor value in values:\n if value==0: continue\n total+=value\nprint(total)");
    const group=[...trace.groups.values()][0], summary=pathGuide.rounds(trace,group,"de");
    assert.equal(summary.skipped,1);
    assert.deepEqual(summary.roles.map(r=>[r.yes,r.no]),[[1,3]]);
    assert.equal(summary.diff[0].prev.value,"2");
    assert.equal(summary.diff[0].next.value,"14");
    const special=summary.entries.find(row=>row.jumped);
    assert.equal(special.count,4);
    assert.equal(special.variable,"value = 0");
    assert.match(special.values[0],/9$/);
    const route=trace.roundRoute(group,special.n);
    assert.deepEqual(route.stops.map(at=>trace.steps[at].kind),["iteration","branch","continue"]);
    assert.equal(route.returnTo,group.end);
    verifyRoute(trace);
});

test("methods on real builtins explain the result without labeling custom lookalikes",t=>{
    const {trace}=record(t,"s='  RED Blue  '\nwords=s.strip().lower().split()\ntext='-'.join(words)\nmissing={}.get('key', 7)\nitems=[3,1]\nresult=items.sort()\nprint(len(words))");
    const at=locate(trace,"assign","words"), rows=pathGuide.compute(trace,at,"de");
    assert.deepEqual(rows.map(r=>r.output),["'RED Blue'","'red blue'","['red', 'blue']"]);
    assert.match(rows[1].note,/Kleinbuchstaben/);
    const story=key=>PLVStory.describe(trace.steps,locate(trace,"assign",key),"de");
    assert.match(story("text").summary,/zwischen/);
    assert.match(story("missing").summary,/7/);
    assert.match(story("result").summary,/None/);
    const printed=trace.lessons.find(n=>trace.steps[n].kind==="output");
    assert.deepEqual(pathGuide.compute(trace,printed,"en").map(r=>r.output),["2"]);
    assert.ok(!trace.lessons.some(n=>trace.steps[n].info.builtin?.name==="len"));
    verifyRoute(trace);
    const other=record(t,"class Word(str):\n def lower(self): return 'different'\nw=Word('A').lower()\nprint(w)").trace;
    assert.ok(other.steps.every(e=>!e.info.method));
});

test("negative indices, string indices and dictionary keys are different, invalid bounds use the real length",t=>{
    const {trace}=record(t,"words=['a','b','c']\nlast=words[-1]\nfirst='xyz'[0]\nlookup={1:'one'}[1]\nprint(words[3])",[],"error");
    const story=key=>PLVStory.describe(trace.steps,locate(trace,"assign",key),"de");
    assert.equal(story("last").index.position,2);
    assert.match(story("first").summary,/1\. Zeichen/);
    assert.match(story("lookup").summary,/Schlüssel/);
    const origin=trace.steps[trace.steps.at(-1).info.failureStep];
    assert.match(lesson.errorHelp(origin.info,"de").check,/0 bis 2/);
    assert.match(lesson.errorHelp(origin.info,"en").check,/0 to 2/);
    verifyRoute(trace);
});

test("zip(strict=False), bool of nonempty text and nested arithmetic avoid misleading simplifications",t=>{
    const {trace}=record(t,"z=zip([1],[2,3],strict=False)\nb=bool('False')\na=round(sum([2,4,6])*1.5, 1)\nx=(-2)**2");
    const explain=key=>PLVStory.describe(trace.steps,locate(trace,"assign",key),"de");
    assert.doesNotMatch(explain("z").details.join(" "),/strict=True/);
    assert.match(explain("b").summary,/True/);
    assert.deepEqual(pathGuide.compute(trace,locate(trace,"assign","a"),"en").map(r=>r.output),["12","18.0","18.0"]);
    assert.equal(pathGuide.compute(trace,locate(trace,"assign","x"),"de")[0].input,"(-2) ** 2");
    verifyRoute(trace);
});

test("each while predicate and its return travel with the round they determine, including the final test",t=>{
    const {trace}=record(t,"def more(n):\n return n>0\nn=5\nwhile more(n):\n n-=1\nprint(n)");
    const group=[...trace.groups.values()][0];
    assert.deepEqual(group.rounds.map(i=>trace.steps[i].info.progress.count),[2,3,4]);
    const args=trace.lessons.map(i=>trace.steps[i]).filter(s=>s.kind==="call").map(s=>frame(s).vars.n.value);
    assert.deepEqual(args,["5","1","0"]);
    for(let n=0;n<3;n++){
        const route=trace.roundRoute(group,n);
        assert.deepEqual(route.stops.map(at=>trace.steps[at].kind),["call","return","iteration","assign"]);
        trace.seek(route.stops[1]);
        assert.equal(trace.conditionUsingReturn(),route.stops[2]);
    }
    const final=trace.lessons.find(i=>trace.steps[i].kind==="return" && trace.steps[i].value.value==="False");
    trace.seek(final);
    assert.equal(trace.steps[trace.conditionUsingReturn()].kind,"loop_end");
    verifyRoute(trace);
});

test("each of the 26 supported methods explains its real receiver in both languages",t=>{
    const {trace}=record(t,[
        "s=' Hi there '",
        "s.strip(); s.lstrip(); s.rstrip(); s.split(); '-'.join(['A','B'])",
        "s.lower(); s.upper(); s.replace('Hi','Bye'); s.startswith('H'); s.endswith('!'); s.find('Hi'); s.count('e')",
        "d={'k':1}; d.get('missing',0); d.keys(); d.values(); d.items()",
        "a=[2,3]; a.append(4); a.extend([2]); a.insert(0,5); a.sort(); a.reverse(); a.remove(3); a.pop(); a.copy()",
        "v={1}; v.add(2); v.discard(1)"
    ].join("\n"));
    const names=new Set();
    for(let n=0;n<trace.steps.length;n++){
        const s=trace.steps[n];
        if(!s.info.method){continue;}
        names.add(s.info.method.name);
        for(const lang of ["de","en"]){
            const desc=PLVStory.describe(trace.steps,n,lang);
            assert.ok(desc.title && desc.summary);
            assert.doesNotMatch(JSON.stringify(desc),/undefined|\[object Object\]/);
        }
    }
    assert.deepEqual(names,new Set([
        "strip","lstrip","rstrip","split","join","lower","upper","replace","startswith","endswith","find","count",
        "get","keys","values","items","append","extend","insert","sort","reverse","remove","pop","copy","add","discard"
    ]));
    verifyRoute(trace);
});
