/* Optional performance and navigation checks, with the production transport.
 * Run after npm run build. No results or example files are kept on disk. */
"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {Recording}=require("../out/process"),{Trace,frame}=require("../media/model");
require("../media/lesson");require("../media/story");
const guide=require("../media/path"),travel=require("../media/travel");
const python=process.env.PLV_PYTHON||"python3";
const runner=path.resolve(__dirname,"../python/runner.py");
const settings=require("../package.json").contributes.configuration.properties;
const limits=Object.fromEntries(["maxSeconds","maxItems","maxSnapshotBytes"].map(
    k=>[k,settings["pythonLearningVisualizer."+k].default]));
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
const examples={
    project:n=>{
        // A synthetic rule catalogue split between four modules and a
        // shared parser. Include early exits and both conditional outcomes.
        const files={"eingang.py":"def spalten(zeile):\n    name, zahl = zeile.split(';')\n    return name.strip(), zahl.strip()\n"};
        let code="",answer=0;
        const answers=[];
        for(let i=0;i<4;i++){
            files["gruppe"+i+".py"]="from eingang import spalten\n\n";
            code+="import gruppe"+i+"\n";
        }
        code+="gesamt = 0\n";
        for(let i=0;i<n;i++){
            const group="gruppe"+(i%4),factor=i%5+1,threshold=5+i%23;
            files[group+".py"]+="def regel_"+i+"(zeile, faktor="+factor+"):\n"+
                "    name, zahl = spalten(zeile)\n"+
                "    if not zahl.isdecimal():\n        return 0\n"+
                "    betrag = int(zahl) * faktor\n"+
                "    return betrag + len(name.split()) if betrag >= "+threshold+" else betrag\n\n";
            const units=i%9===0?null:i%37;
            const label=i%2?"Nord West":"Süd";
            code+="gesamt += "+group+".regel_"+i+"(' "+label+" ; "+(units??"fehlt")+" ')\n";
            const unitAmount=(units??0)*factor;
            const amount=unitAmount+(unitAmount>=threshold?(i%2?2:1):0);
            answers.push(amount);answer+=amount;
        }
        code+="print(gesamt)\n";
        return {code,files,answer,check(t,filename){
            assert.equal(t.sources.size,6);
            const calls=t.calls.filter(n=>frame(t.steps[n]).name.startsWith("regel_"));
            const parsers=t.calls.filter(n=>frame(t.steps[n]).name==="spalten");
            assert.equal(calls.length,n);assert.equal(parsers.length,n);
            for(let i=0;i<n;i++){
                const outer=calls[i],inner=parsers[i],back=t.callBounds.get(outer);
                assert.equal(frame(t.steps[outer]).name,"regel_"+i);
                assert.equal(t.steps[outer].file.split(/[\\/]/).pop(),"gruppe"+(i%4)+".py");
                assert.equal(travel.describe(t,outer,"de").code.line,i+6);
                assert.equal(travel.describe(t,inner,"de").code.active,"spalten(zeile)");
                assert.equal(t.steps[inner].stack.at(-2).id,frame(t.steps[outer]).id);
                assert.ok(outer<inner && t.callBounds.get(inner)<back);
                assert.equal(t.steps[back].value.value,String(answers[i]));
                assert.ok(t.visits(filename,i+6).some(k=>t.steps[k].kind==="assign"));
            }
        }};
    },
    lines:n=>({
        code:"x = 0\n"+"x += 1\n".repeat(n)+"print(x)\n",answer:n,
        check(t,filename){
            for(const line of [n,21,Math.floor(n/2)+1,2,n+1]){
                const hits=t.visits(filename,line);
                assert.equal(hits.length,1);
                t.seek(hits[0]);
                assert.equal(t.current.kind,"assign");
                assert.equal(frame(t.current).vars.x.value,String(line-1));
                assert.equal(guide.binding(t,t.at,"de").old,String(line-2));
            }
        }
    }),
    names:n=>({
        code:range(n,i=>"wert_"+i+" = "+i+"\n")+"print(wert_"+(n-1)+")\n",answer:n-1,
        check(t,filename){
            for(const line of [n,2,Math.floor(n/2)]){
                const [index]=t.visits(filename,line);
                t.seek(index);
                const name="wert_"+(line-1);
                assert.equal(frame(t.current).vars[name].value,String(line-1));
                assert.equal(guide.binding(t,t.at,"de").name,name);
            }
        }
    }),
    functions:n=>({
        code:range(n,i=>"def f"+i+"(text):\n    n = len(text.strip().split())\n    return n >= 2\n\n")+
             "anzahl=0\n"+range(n,i=>"anzahl += f"+i+"('rot grün blau')\n")+"print(anzahl)\n",
        answer:n,
        check(t,filename){
            assert.equal(t.calls.length,n);
            for(const k of [n-1,0,Math.floor(n/2)]){
                const from=t.calls[k],end=t.callBounds.get(from);
                assert.equal(t.callBounds.get(end),from);
                assert.equal(frame(t.steps[from]).name,"f"+k);
                assert.equal(travel.describe(t,from,"de").code.active,"f"+k+"('rot grün blau')");
                const [at]=t.visits(filename,4*k+2);
                const rows=guide.compute(t,at,"de");
                assert.deepEqual(rows.map(r=>r.step.info.method?.name??r.step.info.builtin?.name),["strip","split","len"]);
                assert.equal(rows.at(-1).output,"3");
            }
        }
    }),
    nested:n=>({
        code:"def first(t):\n    return t.strip().split()[0]\n\ndef check(line):\n    return first(line) == 'rot'\n\nx = 0\nfor nr in range("+n+"):\n    if check('rot blau'):\n        x+=1\nprint(x)\n",
        answer:n,
        check(t,filename){
            assert.equal(t.calls.length,2*n);
            assert.equal(t.visits(filename,10).length,n);
            for(const k of [n-1,0,Math.floor(n/2)]){
                const [outer,inner]=t.calls.slice(k*2,k*2+2);
                assert.ok(t.callBounds.get(inner)<t.callBounds.get(outer));
                assert.equal(travel.describe(t,inner,"de").code.active,"first(line)");
                assert.equal(t.steps[t.callBounds.get(outer)].value.value,"True");
            }
        }
    }),
    loop:n=>({
        code:"total=0\nfor n in range("+n+"):\n    total += n % 3\nprint(total)\n",
        answer:Math.floor(n/3)*3+Number(n%3===2),
        check(t,filename){
            const hits=t.visits(filename,3);
            assert.equal(hits.length,n);
            for(const k of [n-1,0,Math.floor(n/2)]){
                const round=t.roundAt(hits[k]);
                if(round){assert.equal(round.round,k+1);}
                else{assert.ok(t.lessons.includes(hits[k]));}
                assert.equal(frame(t.steps[hits[k]]).vars.n.value,String(k));
            }
        }
    })
};
async function run(kind,n){
    const sample=examples[kind](n);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"plv-scale-"));
    const file=path.join(dir,"main.py"),t=new Trace();
    t.mode="learn";
    try{
        fs.writeFileSync(file,sample.code);
        for(const [name,source] of Object.entries(sample.files||{})){
            fs.writeFileSync(path.join(dir,name),source);
        }
        const start=performance.now();
        await new Promise(resolve=>{
            new Recording(python,runner,file,dir,limits,event=>{
                t.add(event);
                if(event.type==="done"){resolve();}
            });
        });
        const seconds=((performance.now()-start)/1000).toFixed(2);
        const lines=[sample.code,...Object.values(sample.files||{})].reduce((total,source)=>total+source.split("\n").length-1,0);
        console.log(kind,n,"·",lines,"lines ·",t.steps.length,
            "events ·",t.lessonCount,"guided stops ·",seconds+"s ·",t.done.reason);
        assert.equal(t.done.reason,"ok",JSON.stringify(t.done));
        assert.equal(t.logs.filter(r=>r[2]==="stdout").map(r=>r[1]).join(""),sample.answer+"\n");
        assert.ok(!t.steps.some(s=>s.info.omitted));
        let end=-1;
        for(let i=0;i<t.lessonCount;i++){
            const to=t.lessonStep(i);
            assert.deepEqual(t.substeps(to),{start:end+1,end:to});
            end=to;
        }
        assert.equal(end,t.steps.length-1);
        // CPython may resolve /var to /private/var on macOS.
        sample.check(t,t.steps[0].file);
    }finally{
        fs.rmSync(dir,{recursive:true,force:true});
    }
}
async function main(){
    const args=process.argv.slice(2);
    for(const spec of args.length?args:["lines.5000","names.3000","functions.500","nested.650","loop.5000","project.320","lines.10000"]){
        const [kind,size]=spec.split(".");
        assert.ok(Object.hasOwn(examples,kind) && Number.isSafeInteger(+size) && +size>=30 && +size<=20000);
        await run(kind,Number(size));
    }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
