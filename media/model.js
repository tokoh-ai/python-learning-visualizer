/* A cursor points to an immutable protocol event. Navigation has no host side effects. */
(function (root) {
    "use strict";
    const overview = new Set(["module","class","class_end","call","return","resume","yield","await_pause","await_result","unwind","branch","choice","match_case","loop_start","loop_end","input","exit_request","error","exception","output"]);
    const lessonEvents = new Set(["module","define","import","handled","class","class_end","assign","delete","branch","loop_start","iteration","loop_end",
        "call","return","resume","yield","await_pause","choice","match_case","match_none","generator_end","unwind","break","continue","input","answer","exit_request","exception","error"]);
    const frame = e => e?.stack?.at(-1);
    const simpleCalls = new Set(["int","float","str","bool","abs","round","sum","min","max","len","any","all","sorted","list","tuple","set",
        "dict","frozenset","map","filter","reversed","iter","divmod","isinstance","type","pow","chr","ord","hex","bin","oct","callable","ascii","repr",
        "range","enumerate","zip"]);
    const streamConsumers=new Set(["sum","min","max","sorted","list","tuple","set","frozenset","dict","all","any","join"]);
    const streamSteps=new Set(["line","operand","value","calc","compare","result","access","format_text","choice","resume","yield","collection"]);
    const value = v => v?.value ?? (v?.ref ? "↗ " + v.type : "…");
    const basename = file => (file || "").split(/[\\/]/).pop();
    function textJoin(e){
        return e?.kind==="calc" && e.info.op==="Add" && e.value?.type==="str" && typeof e.value.value==="string" &&
            e.info.operands?.length===2 && e.info.operands.every(v=>v.type==="str" && typeof v.value==="string");
    }
    // A snapshot can run out of space earlier than its predecessor. Compare
    // only shared evidence. Less detail on its own is never a mutation.
    function different(prev,next,before,after,seen) {
        if(prev?.type==="…" || next?.type==="…"){return false;}
        if(!prev || !next){return prev!==next;}
        if(prev.type!==next.type || prev.ref!==next.ref || prev.value!==next.value){return true;}
        if(!prev.ref || before===after || seen?.has(prev.ref)){return false;}
        const a=before?.[prev.ref],b=after?.[prev.ref];
        if(!a || !b || a.opaque || b.opaque){return false;}
        if(a.items.length<b.items.length && !a.cut || b.items.length<a.items.length && !b.cut){return true;}
        seen??=new Set();seen.add(prev.ref);
        for(let i=0;i<Math.min(a.items.length,b.items.length);i++){
            if(different(a.items[i][0],b.items[i][0],before,after,seen) ||
                different(a.items[i][1],b.items[i][1],before,after,seen)){return true;}
        }
        return false;
    }
    function changes(a,b) {
        const diff = [];
        const scopes = e => new Map([...(e?.globals || []).map(s => ["g:"+s.file,{...s,name:basename(s.file)}]),
            ...(e?.stack || []).map(f => [f.name === "<module>" ? "g:"+f.file : f.id, f])]);
        const before = scopes(a), after = scopes(b);
        for (const id of new Set([...before.keys(), ...after.keys()])) {
            const x = before.get(id), y = after.get(id);
            if (a?.cut || b?.cut || x?.cut || y?.cut) { continue; }
            for (const key of new Set([...Object.keys(x?.vars || {}), ...Object.keys(y?.vars || {})])) {
                const prev = Object.hasOwn(x?.vars || {},key) ? x.vars[key] : undefined;
                const next = Object.hasOwn(y?.vars || {},key) ? y.vars[key] : undefined;
                if (different(prev,next,a?.heap,b?.heap)) {
                    diff.push({id,scope:(y||x).name,key,prev,next,mutation:prev?.ref && prev.ref === next?.ref});
                }
            }
        }
        return diff;
    }
    function baseline(steps,at){
        const start=steps[at]?.info.start;
        return steps[Number.isInteger(start) && start>=0 && start<=at ? start-1 : at-1];
    }
    function incoming(e,ref){
        const links=[];
        for(const scope of [...e.stack,...e.globals]){
            for(const [name,v] of Object.entries(scope.vars)){
                if(v.ref===ref){links.push({name,scope});}
            }
        }
        for(const [owner,obj] of Object.entries(e.heap)){
            for(const [key,v] of obj.items){
                if(key?.ref===ref){links.push({owner,keyObject:true});}
                if(v.ref===ref){links.push({owner,key});}
            }
        }
        return links;
    }
    class Trace {
        constructor() {
            this.steps=[]; this.lessons=[]; this.landmarks=[];
            this.sources=new Map(); this.refIds=new Map();
            this.logs=[]; this.outputStarts=new Map();
            this.prints=new Map(); this.mergedStarts=new Map(); this.unfolded=new Set();
            this.calls=[]; this.callSteps=new Map();
            this.openCalls=new Map(); this.callBounds=new Map(); this.entries=new Map();
            this.lineCache=new Map();
            this.suspensions=new Map(); this.partners=new Map();
            this.groups=new Map(); this.openLoops=new Map(); this.lastBarrier=-1;
            this.at=0; this.done=null; this.input=null; this.mode="detail";
        }
        add(e) {
            if(e.type==="source"){this.sources.set(e.file,e);this.lineCache.delete(e.file);return;}
            if(e.type==="input"){this.input=e;return;}
            if(e.type==="done"){this.done=e;this.input=null;this.openLoops.clear();this.suspensions.clear();this.openCalls.clear();return;}
            if(e.type!=="step"){return;}
            const i=this.steps.length;
            if(e.frames){
                const previous=this.steps[i-1].stack;
                const stack=e.frames.map((patch,n)=>{
                    if(!patch){return previous[n];}
                    if(Object.hasOwn(patch,"id")){return patch;}
                    const {changed,...fields}=patch;
                    const row={...previous[n],...fields};
                    if(changed){row.vars={...row.vars,...changed};}
                    return row;
                });
                e={...e,stack};delete e.frames;
            }
            if(e.reuse){
                e={...e};
                for(const key of e.reuse){if(["stack","globals","heap"].includes(key)){e[key]=this.steps[i-1][key];}}
            }
            this.steps.push(e);
            for(const ref of Object.keys(e.heap)){if(!this.refIds.has(ref)){this.refIds.set(ref,this.refIds.size+1);}}
            this.groupRounds(e,i);
            const f=frame(e);
            if(f && e.kind==="call"){
                this.openCalls.set(f.id,i);this.entries.set(f.id,i);
            }else if(f && ["return","unwind","generator_end"].includes(e.kind) && this.openCalls.has(f.id)){
                const start=this.openCalls.get(f.id);
                this.callBounds.set(start,i);this.callBounds.set(i,start);
                this.openCalls.delete(f.id);
            }
            if(f && (e.kind==="yield" || e.kind==="await_pause")){
                this.suspensions.set(f.id,i);
            }else if(f && e.kind==="resume"){
                const pause=this.suspensions.get(f.id);
                if(pause!==undefined){
                    this.partners.set(pause,i);this.partners.set(i,pause);
                    this.suspensions.delete(f.id);
                }
            }
            const previous=this.steps[i-1];
            if(e.kind==="result" && previous?.kind==="return"){this.groupStream(e,i);}
            const output=e.kind==="output" && typeof e.info.text==="string";
            if(e.kind==="input" && Number.isInteger(e.info.promptStart) && e.info.promptStart<i &&
                (this.outputStarts.get(i-1)??i-1)===e.info.promptStart && previous?.kind==="output" &&
                previous.info.channel==="stdout" && frame(previous)?.id===f?.id){
                this.mergeLast(i,i-1);
            }
            if(output && f && previous?.kind==="output" && typeof previous.info.text==="string" &&
                previous.file===e.file && previous.line===e.line && frame(previous)?.id===f?.id &&
                previous.info.channel===e.info.channel){
                this.outputStarts.set(i,this.outputStarts.get(i-1)??i-1);
                this.mergeLast(i,i-1);
            }
            if(e.kind==="result" && Number.isInteger(e.info.printStart) && previous?.kind==="output" &&
                previous.info.channel==="stdout" && frame(previous)?.id===f?.id){
                const end=this.outputStarts.get(i-1)??i-1;
                if(end>=e.info.printStart){
                    const span={start:e.info.printStart,end};
                    this.prints.set(i-1,span);
                    this.mergeCalculations({kind:"output",info:span},i-1,f);
                }
            }
            if(f && Number.isInteger(e.info.start) && (["assign","branch","choice","iteration","loop_end","return"].includes(e.kind) ||
                e.kind==="result" && e.info.builtin && !e.info.summarized && simpleCalls.has(e.info.builtin.name))){
                this.mergeCalculations(e,i,f);
            }
            if(f && e.kind==="loop_start" && Number.isInteger(e.info.fromStep)){
                const start=this.steps[e.info.fromStep]?.info.start;
                if(Number.isInteger(start)){this.mergeCalculations({kind:"loop_start",info:{start}},i,f);}
            }
            const origin=e.info.failureStep, failed=this.steps[origin];
            const propagation=e.kind==="exception" && origin<i && failed?.kind==="exception" && failed.info.error===e.info.error;
            const unwinding=e.kind==="unwind" && previous?.kind==="exception" && Number.isInteger(previous.info.failureStep) &&
                frame(previous)?.id===f?.id;
            if(e.kind==="error" && failed?.kind==="exception" && failed.info.error===e.info.error &&
                failed.file===e.info.file && failed.line===e.line){
                this.mergeLast(i,origin);
            }
            if (!propagation && !unwinding && (i===0 || lessonEvents.has(e.kind) || e.info.syntax || output ||
                e.kind==="await_result" && !e.info.summarized ||
                (!e.info.insideExpression && (e.info.slice || textJoin(e))) ||
                e.kind==="result" && ((e.info.builtin && e.info.builtin.name!=="input" && !e.info.summarized) ||
                    e.info.method?.discarded || changes(previous,e).some(d=>d.mutation)))) {
                this.lessons.push(i);
                this.unfolded.add(i);
            }
            if(f && f.name!=="<module>" && this.lessons.at(-1)===i && e.kind!=="call"){
                if(!this.callSteps.has(f.id)){this.callSteps.set(f.id,[]);}
                this.callSteps.get(f.id).push(i);
            }
            if(e.kind==="answer"){this.input=null;}
            if(e.kind==="call"){this.calls.push(i);}
            if(overview.has(e.kind) && e.kind!=="output"){this.landmarks.push(i);}
            if(e.kind==="output"){this.logs.push([i,e.info.text??"…",e.info.channel]);}
            if(e.kind==="answer"){this.logs.push([i,(e.info.echo??e.value?.value??"…")+"\n","input"]);}
            if(e.kind==="error"){this.logs.push([i,(e.info.error||"Error")+" "+(e.info.message||"")+"\n","stderr"]);}
        }
        mergeLast(end,at){
            // Change the navigation index only. Logs and raw events retain their own positions.
            const offset=this.lessons.at(-1)===end?-2:-1;
            if(at===undefined || this.lessons.at(offset)!==at || this.groups.has(at)){return false;}
            this.lessons.splice(offset,1);
            this.unfolded.delete(at);
            const calls=this.callSteps.get(frame(this.steps[at])?.id);
            if(calls?.at(offset)===at){calls.splice(offset,1);}
            this.mergedStarts.set(end,this.mergedStarts.get(at)??at);
            this.mergedStarts.delete(at);
            return true;
        }
        mergeCalculations(e,at,owner){
            const i=e.info;
            if(!owner || i.start<0 || i.start>=at || i.expressionEnd!==undefined && i.expressionEnd!==at-1){return;}
            if(e.kind==="assign" && (i.names?.length!==1 || i.expr!==i.names[0] || !Object.hasOwn(owner.vars,i.expr))){return;}
            // Only fold a known value-producing call if the enclosing card can show
            // its recorded result. Calls into project code and mutations stay visible.
            const offset=this.lessons.at(-1)===at?-2:-1;
            while(this.lessons.at(offset)>=i.start){
                const n=this.lessons.at(offset), step=this.steps[n];
                if(frame(step)?.id!==owner.id || !step.value){break;}
                if(step.kind==="result" && simpleCalls.has(step.info.builtin?.name) &&
                    !changes(this.steps[n-1],step).some(d=>d.mutation)){
                    if(!this.mergeLast(at,n)){break;}
                    continue;
                }
                if(step.kind==="answer" && e.kind==="assign" && !i.op && i.names?.length===1 && i.expr===i.names[0]){
                    const input=this.steps[n+1], result=this.steps[i.fromStep], call=result?.info.builtin;
                    const direct=result===input || (["int","float","str","bool"].includes(call?.name) && call.args[0]?.fromStep===n+1);
                    if(input?.info.builtin?.name==="input" && direct && frame(input)?.id===owner.id &&
                        frame(result)?.id===owner.id && i.fromStep<at && result.value){this.mergeLast(at,n);}
                }
                break;
            }
        }
        groupStream(e,at){
            // Only a completed inline generator, fully consumed in a single
            // known operation. Never hide a user function, interaction, error,
            // mutation, intervening caller step or partially consumed stream.
            const call=e.info.builtin||e.info.method, plan=call?.args?.[0]?.stream;
            if(!plan || !streamConsumers.has(call.name)){return;}
            const end=at-1, start=this.callBounds.get(end), first=this.steps[start], id=frame(first)?.id;
            if(start===undefined || start<e.info.start || frame(first)?.name!=="<genexpr>" ||
                first.stack.at(-2)?.id!==frame(e)?.id){return;}
            const rounds=[],starts=[start];
            for(let j=start+1;j<end;j++){
                const step=this.steps[j], owner=frame(step);
                if(owner?.id!==id || !streamSteps.has(step.kind) || step.info.omitted || step.cut || owner.cut){return;}
                if(step.kind==="result"){
                    const m=step.info.method;
                    if(!simpleCalls.has(step.info.builtin?.name) &&
                        !(m && (m.owner==="str" || ["get","count","index","copy","keys","values","items"].includes(m.name)))){return;}
                    if(changes(this.steps[j-1],step).some(d=>d.mutation)){return;}
                }
                if(step.kind==="yield" && step.value){
                    rounds.push(j);starts.push(j+1);
                }
            }
            if(rounds.length<3){return;}
            starts.pop();
            while(this.lessons.at(-1)>=start){this.lessons.pop();}
            this.lessons.push(end);
            this.groups.set(end,{start,end,rounds,starts,line:first.line,stream:{...plan,consumer:call.name}});
        }
        groupRounds(e,at){
            if(["input","answer","exit_request","exception","error","yield","await_pause","resume"].includes(e.kind)){
                // Keep questions, failures and suspended execution outside summaries.
                this.lastBarrier=at;
            }
            const f=frame(e);
            if(!f){return;}
            const key=line=>f.id+":"+line;
            if(e.kind==="loop_start" && Number.isInteger(e.info.loop)){
                this.openLoops.set(key(e.info.loop),{previous:null,run:null});
            }else if(e.kind==="iteration" && e.info.progress){
                const loop=this.openLoops.get(key(e.info.loop));
                if(!loop){return;}
                const previous=loop.previous, priorStart=loop.begin;
                loop.previous=at;
                loop.begin=e.info.start>(previous??-1) && e.info.start<=at ? e.info.start : at;
                if(previous===null || e.info.progress.count<3 || this.lastBarrier>=priorStart){
                    loop.run=null;return;
                }
                // A new iteration establishes that its predecessor really finished.
                // Keep the first and current iteration open and fold consecutive middle rounds.
                const run=loop.run ??= {start:priorStart,end:previous,line:e.info.loop,rounds:[],starts:[]};
                run.rounds.push(previous);run.starts.push(priorStart);
                if(run.rounds.length<2){return;}
                // Calls inside the current while test already have stops. They are
                // part of the current iteration and must survive the preceding fold.
                const current=[];
                while(this.lessons.length && this.lessons.at(-1)>=loop.begin){current.push(this.lessons.pop());}
                while(this.lessons.length && this.lessons.at(-1)>=run.start){
                    this.groups.delete(this.lessons.pop());
                }
                run.end=loop.begin-1;
                this.lessons.push(run.end);
                while(current.length){this.lessons.push(current.pop());}
                this.groups.set(run.end,run);
            }else if(e.kind==="loop_end"){
                this.openLoops.delete(key(e.info.loop));
            }else if(e.kind==="generator_end" || e.kind==="unwind" || e.kind==="return"){
                for(const loop of f.loops||[]){this.openLoops.delete(key(loop.line));}
            }
            for(const line of e.info.leftLoops||[]){this.openLoops.delete(key(line));}
        }
        lessonEndingAtOrAfter(at){
            const n=this.lessonOrdinal(at), end=this.lessonStep(n);
            return end>=at ? end : this.lessonStep(n+1);
        }
        get lessonCount(){
            // Include the final snapshot even when a limit interrupted a calculation.
            const extra = this.done && this.steps.length && this.lessons.at(-1)!==this.steps.length-1;
            return this.lessons.length + (extra ? 1 : 0);
        }
        lessonStep(n){ return this.lessons[n] ?? this.steps.length-1; }
        lessonOrdinal(at=this.at){
            let lo=0, hi=this.lessonCount;
            while(lo<hi){
                const mid=Math.floor((lo+hi)/2);
                if(this.lessonStep(mid)<=at){lo=mid+1;}else{hi=mid;}
            }
            return Math.max(0,lo-1);
        }
        outputText(at=this.at){
            const start=this.outputStarts.get(at)??at;
            return this.steps.slice(start,at+1).map(event=>event.info.text??"…").join("");
        }
        loopTargets(loop){
            const owner=frame(this.current)?.id;
            const targets={};
            for(let at=this.at+1;at<this.steps.length;at++){
                const e=this.steps[at];
                if(frame(e)?.id!==owner){continue;}
                if(e.info.loop===loop.line){
                    if(e.kind==="loop_start"){break;}
                    if(e.kind==="iteration"){targets.next ??= at;}
                    if(e.kind==="loop_end"){targets.end=at;break;}
                }
                if(["return","unwind"].includes(e.kind) || e.info.leftLoops?.includes(loop.line)){targets.end=at;break;}
            }
            return targets;
        }
        substeps(end=this.at){
            const ordinal=this.lessonOrdinal(end);
            const previous=ordinal>0 ? this.lessonStep(ordinal-1)+1 : 0;
            // The context used to explain an expression may include earlier calls.
            // The replay, however, covers each raw event just once.
            return {start:Math.min(previous,end),end};
        }
        roundRoute(group,index){
            const anchor=group.rounds[index], start=group.starts[index];
            const end=(group.starts[index+1]??(group.end+1))-1;
            const stops=[];
            for(let at=start;at<=end;at++){if(this.unfolded.has(at)){stops.push(at);}}
            return {start:stops[0],end:stops.at(-1),firstRaw:start,stops,returnTo:group.end,stream:!!group.stream,
                round:group.stream?index+1:this.steps[anchor].info.progress.count};
        }
        sourceLines(file){
            if(!this.sources.has(file)){return [];}
            if(!this.lineCache.has(file)){this.lineCache.set(file,this.sources.get(file).source.split(/\r\n|\n|\r/));}
            return this.lineCache.get(file);
        }
        visits(file,line){
            // Index the actual stops as well as raw locations. One click
            // opens a folded iteration in learning mode, not its microsteps.
            if(this.visited?.file!==file || this.visited.size!==this.steps.length){
                const index=new Map();
                for(let at=0;at<this.steps.length;at++){
                    const e=this.steps[at];
                    if((e.file||e.info.file)!==file || !e.line || e.kind==="module" ||
                        e.kind==="return" && frame(e)?.name==="<module>"){continue;}
                    if(!index.has(e.line)){index.set(e.line,{stops:[],lines:[],other:[]});}
                    const row=index.get(e.line);
                    if(this.unfolded.has(at)){row.stops.push(at);}
                    else if(e.kind==="line"){row.lines.push(at);}
                    else{row.other.push(at);}
                }
                this.visited={file,size:this.steps.length,index};
            }
            const row=this.visited.index.get(line);
            if(!row){return [];}
            return row.stops.length?row.stops:row.lines.length?row.lines:row.other;
        }
        roundAt(at){
            if(!this.unfolded.has(at)){return;}
            const end=this.lessonEndingAtOrAfter(at), group=this.groups.get(end);
            if(!group || at<group.start || at>group.end){return;}
            const index=group.starts.findLastIndex(i=>i<=at);
            if(index<0){return;}
            const route=this.roundRoute(group,index);
            if(route.stops.includes(at)){return route;}
        }
        // A syntactic context by itself never proves a result reached its
        // destination. Require the exact result in the original caller frame.
        returnUse(at=this.at){
            const exit=this.steps[at], caller=exit?.stack.at(-2);
            if(!caller || exit.kind!=="return" || exit.info.indirect){return;}
            const entry=this.steps[this.callBounds.get(at)], site=entry?.info.invocation;
            if(!site?.at || site.role==="callback" || entry.stack.at(-2)?.id!==caller.id){return;}
            const [line,a,last,b]=site.at;
            let j=at+1;
            while(this.steps[j]?.kind==="line" && frame(this.steps[j])?.id===caller.id){j++;}
            const r=this.steps[j];
            if(r?.kind!=="result" || !r.value || frame(r)?.id!==caller.id || r.file!==caller.file ||
               r.line!==line || (r.info.endLine??r.line)!==last || r.info.span?.[0]!==a || r.info.span[1]!==b){return;}
            // Inside a folded loop the next visible lesson can be dozens of
            // rounds later. Follow this iteration's own stop in the raw index.
            let next=j;
            while(next<this.steps.length && !this.unfolded.has(next)){next++;}
            const e=this.steps[next];
            if(!e || next<j){return {result:j};}
            const start=e.kind==="output"?this.prints.get(next)?.start:e.kind==="call"?e.info.invocation?.start:e.info.start;
            const parent=e.kind==="call"?e.stack.at(-2):frame(e);
            if(parent?.id===caller.id && (e.info.fromStep===j || start<=j && (e.info.expressionEnd??next)>=j ||
                next===j)){return {result:j,next};}
            return {result:j};
        }
        conditionUsingReturn(){
            if(this.current?.info.indirect){return;}
            const caller=this.current?.stack.at(-2);
            if(!caller){return;}
            if(this.steps[this.callBounds.get(this.at)]?.info.invocation){
                const next=this.returnUse()?.next, e=this.steps[next];
                if(e && (e.kind==="branch" || e.kind==="iteration" && !e.info.target ||
                    e.kind==="loop_end" && e.info.reason==="false")){return next;}
                return;
            }
            // Link only a directly observed call whose exact expression is the test.
            let result, comparison;
            for(let at=this.at+1;at<this.steps.length;at++){
                const e=this.steps[at];
                if(frame(e)?.id!==caller.id){return;}
                if(e.kind==="result" && !result){result=e.info.expr;continue;}
                if(e.kind==="compare" && result && e.info.operands?.some(op=>op.expr===result)){comparison=e.info.expr;continue;}
                const check=e.kind==="branch" || e.kind==="iteration" && !e.info.target || e.kind==="loop_end" && e.info.reason==="false";
                if(check && result && e.info.expr===(comparison||result) && e.info.start<=this.at){return at;}
                if(!["line","value"].includes(e.kind)){return;}
            }
        }
        get current(){return this.steps[this.at];}
        seek(n){this.at=Math.max(0,Math.min(this.steps.length-1,Number(n)||0));}
        move(direction){
            if (this.mode==="learn") {
                const current=this.lessonOrdinal();
                const offset=direction<0 && this.lessonStep(current)<this.at ? 0 : direction;
                this.seek(this.lessonStep(Math.max(0,Math.min(this.lessonCount-1,current+offset))));
                return;
            }
            let i=this.at+direction;
            while(i>=0 && i<this.steps.length){
                const k=this.steps[i].kind;
                if(this.mode==="detail" || this.mode==="line" && ["line","input","error"].includes(k) ||
                    this.mode==="overview" && overview.has(k)){this.seek(i);return;}
                i+=direction;
            }
            this.seek(direction>0?this.steps.length-1:0);
        }
        nextLine(){
            for(let i=this.at+1;i<this.steps.length;i++){
                if(this.steps[i].kind==="line"){return this.steps[i];}
            }
        }
    }
    root.PLVModel={Trace,frame,value,basename,changes,different,baseline,incoming,textJoin};
    if(typeof module!=="undefined" && module.exports){module.exports=root.PLVModel;}
})(globalThis);
