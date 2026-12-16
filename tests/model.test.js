const test = require("node:test");
const assert = require("node:assert/strict");
const {Trace,changes} = require("../media/model");
function step(kind, val, line=1){
    return {type:"step",kind,line,file:"a.py",info:{},heap:{},globals:[],stack:[{id:1,file:"a.py",name:"<module>",vars:{x:{type:"int",value:String(val)}}}]};
}
test("history replays existing events including historical output",()=>{
    const trace=new Trace(), original=step("line",1);
    trace.add(original);trace.add({...step("output",2),info:{text:"Hello",channel:"stdout"}});trace.add(step("return",2));
    trace.seek(2);trace.move(-1);assert.equal(trace.at,1);
    trace.move(-1);assert.equal(trace.current,original);
    assert.deepEqual(trace.logs.filter(([i])=>i<=trace.at),[]);
    assert.equal(changes(original,trace.steps[1])[0].prev.value,"1");
});
test("line and overview modes visit their own granularity",()=>{
    const t=new Trace();
    ["module","line","calc","branch","line","return"].forEach((k,i)=>t.add(step(k,i,i+1)));
    t.mode="line";t.move(1);t.move(1);assert.equal(t.at,4);t.move(-1);assert.equal(t.at,1);
    t.mode="overview";t.move(1);assert.equal(t.at,3);t.move(-1);assert.equal(t.at,0);
    t.seek(100);assert.equal(t.at,5);
});
test("cycles and mutations compare by recorded contents",()=>{
    const a=step("line",1);
    a.stack[0].vars.x={type:"list",ref:"a"};
    a.heap.a={type:"list",items:[[null,a.stack[0].vars.x]]};
    const b=structuredClone(a);b.heap.a.items.push([null,{type:"int",value:"1"}]);
    assert.ok(changes(a,b)[0].mutation);
    assert.deepEqual(changes(a,a),[]);
    b.cut=true;assert.deepEqual(changes(a,b),[]);
});
test("input remains pending across historical navigation and clears once answered",()=>{
    const t=new Trace();t.add(step("line",1));t.add(step("line",2));t.add({type:"input",id:2,prompt:"?"});
    t.seek(0);assert.equal(t.input.id,2);t.add({...step("answer",2),value:{value:"'text'"}});t.seek(1);assert.equal(t.input,null);
});
test("a shorter snapshot is not a mutation, but a change in the shared part is",()=>{
    const a=step("line",1);
    a.stack[0].vars.x={type:"list",ref:"L"};
    a.heap.L={type:"list",items:[[null,{type:"int",value:"1"}],[null,{type:"int",value:"2"}]]};
    const b=structuredClone(a);b.heap.L.items.pop();b.heap.L.cut=true;
    assert.deepEqual(changes(a,b),[]);
    assert.deepEqual(changes(b,a),[]);
    b.heap.L.items[0][1].value="3";
    assert.ok(changes(a,b)[0].mutation);
    b.heap.L.items[0][1]={type:"…",value:"…"};
    assert.deepEqual(changes(a,b),[]);
    b.heap.L.cut=false;
    assert.ok(changes(a,b)[0].mutation);
});
