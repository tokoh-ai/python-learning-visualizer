const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const {Recording}=require("../out/process");
const runner=path.resolve(__dirname,"../python/runner.py");
function execute(t,code,limits={},onPacket){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"PLV ä ' "));
    const file=path.join(dir,"lesson ; example.py");
    fs.writeFileSync(file,code);
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    return new Promise(resolve=>{
        const events=[];
        const r=new Recording(process.env.PLV_PYTHON||"python3",runner,file,dir,{maxSeconds:5,maxSnapshotBytes:8192,maxItems:8,...limits},event=>{
            events.push(event);onPacket?.(event,r);
            if(event.type==="done"){resolve(events);}
        });
    });
}
test("timeout interrupts blocked native calls",async t=>{
    const rows=await execute(t,'import time\ntime.sleep(10)',{maxSeconds:1});
    assert.equal(rows.at(-1).reason,"timeout");
});
test("cancel while input is pending leaves one terminal event",async t=>{
    const rows=await execute(t,'input("text")',{},(e,r)=>{if(e.type==="input"){r.stop();r.stop();}});
    assert.equal(rows.at(-1).reason,"cancelled");assert.equal(rows.filter(x=>x.type==="done").length,1);
});
test("time waiting for input is excluded and mismatched or duplicate replies are ignored",async t=>{
    // Include interpreter startup on busy hosts. The answer still arrives
    // after the entire execution budget would have elapsed without pausing.
    const rows=await execute(t,'print(input("text"))',{maxSeconds:3},(e,r)=>{
        if(e.type==="input"){
            assert.equal(r.answer(e.id+1,"invalid"),false);
            assert.equal(r.answer(e.id,"first\nsecond"),false);
            setTimeout(()=>{assert.equal(r.answer(e.id,"<b>Δ</b>"),true);assert.equal(r.answer(e.id,"duplicate"),false);},3300);
        }
    });
    assert.equal(rows.at(-1).reason,"ok");
    assert.ok(rows.some(x=>x.info?.text==="<b>Δ</b>"));
    assert.ok(rows.every(x=>!("token" in x)));
});
test("unhandled native process exit reports the exit code",async t=>{
    const rows=await execute(t,"import os\nos._exit(7)");
    assert.equal(rows.at(-1).reason,"crash");assert.equal(rows.at(-1).message,"7");
});
test("cancelling the recording stops a spawned child in the same process group",async t=>{
    let target;
    const source=[
        "import subprocess, sys, time",
        "worker = \"import time; time.sleep(0.8); open('worker-finished','w').close()\"",
        "child = subprocess.Popen([sys.executable, '-c', worker])",
        "print('ready')",
        "time.sleep(10)"
    ].join("\n");
    const rows=await execute(t,source,{},(event,r)=>{
        if(event.type==="source"){target=path.join(path.dirname(event.file),"worker-finished");}
        if(event.info?.text==="ready"){r.stop();}
    });
    assert.equal(rows.at(-1).reason,"cancelled");
    await new Promise(resolve=>setTimeout(resolve,1100));
    assert.equal(fs.existsSync(target),false);
});
