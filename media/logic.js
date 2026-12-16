/* Match original syntax with recorded events. This module cannot execute a program. */
(function(root){
    "use strict";
    const {frame}=root.PLVModel;
    const sensitive=text=>/(?:password|passwort|passphrase|passcode|secret|(?:^|[^a-z])(?:pin|pwd)(?![a-z])|kennwort|token)/i.test(text);
    const atScope=(e,k)=>{
        const local=frame(e);
        const outer=e.stack.find(f=>f.name==="<module>" && f.file===e.file)??e.globals.find(f=>f.file===e.file);
        for(const row of [local,outer]){
            if(row?.vars && Object.hasOwn(row.vars,k)){return row.vars[k];}
            if(row?.cut){break;}
        }
    };
    const exact=v=>!!v && typeof v.value==="string" && !v.value.endsWith("…") && !v.value.startsWith("<int ");
    // Only complete built-in values have an unambiguous representation. Do
    // not inspect user objects or compare a shortened label with a real value.
    function scalar(v){
        if(!exact(v)){return;}
        if(["int","bool","str","NoneType"].includes(v.type)){return v.type;}
        if(v.type==="float" && Number.isFinite(Number(v.value))){return v.type;}
    }
    // Decode the escapes produced by repr(str). No Python or JS expression
    // from a recording or a comparison field is ever executed.
    function plainText(label){
        const simple={n:"\n",r:"\r",t:"\t","'":"'","\"":"\"","\\":"\\"};
        return label.slice(1,-1).replace(/\\(x[\da-f]{2}|u[\da-f]{4}|U[\da-f]{8}|[nrt'"\\])/g,
            (_,c)=>simple[c]??String.fromCodePoint(parseInt(c.slice(1),16)));
    }
    function comparison(type,raw){
        if(typeof raw!=="string" || raw.length>400){return;}
        const s=raw.trim();
        if(type==="str"){return v=>plainText(v.value)===raw;}
        if(type==="int" && /^[+-]?\d{1,310}$/.test(s)){
            // String normalization keeps arbitrary-size Python integers exact.
            const canonical=BigInt(s).toString();
            return v=>v.value===canonical;
        }
        if(type==="float" && /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(s)){
            const x=Number(s.replace(",","."));
            if(Number.isFinite(x)){return v=>Number(v.value)===x;}
        }
        if(type==="bool" && (s==="True" || s==="False")){return v=>v.value===s;}
        if(type==="NoneType" && s==="None"){return ()=>true;}
    }
    const indexed=(e,v,t)=>{
        const obj=v?.ref && e.heap[v.ref];
        return obj && t.includes(obj.type) && !obj.opaque && !obj.cut && obj.items.every(([k])=>k?.type==="index")?obj.items:undefined;
    };
    const pushed=(map,key,index)=>{
        let list=map.get(key);
        if(!list){map.set(key,list=[]);}
        list.push(index);
    };
    const check=e=>e.kind==="branch" || e.kind==="iteration" && !e.info.target || e.kind==="loop_end" && e.info.reason==="false";
    const yes=e=>e.kind==="iteration" || e.info.taken===true;
    const after=(list,min)=>{
        let lo=0, hi=list.length;
        while(lo<hi){const m=(lo+hi)>>1;if(list[m]<=min){lo=m+1;}else{hi=m;}}
        return lo;
    };
    const sequence=["list","tuple"], numbers=["float","int"];
    const discardable=new Set(["strip","lstrip","rstrip","lower","upper","replace","split","join","startswith","endswith","find","count","copy","keys","values","items"]);
    const inplace=new Set(["append","extend","insert","sort","reverse","remove","add","discard"]);
    const plainMethod=(e,site)=>{
        const v=atScope(e,site.var);
        if(v?.type==="str" && exact(v)){return ["strip","lower","upper","split","isdigit","isalpha","isalnum","isspace","isnumeric","isdecimal","islower","isupper"].includes(site.method);}
        return (v?.type==="list" && indexed(e,v,["list"]) && ["reverse","sort","clear","copy","pop"].includes(site.method));
    };
    // Mark an observation independently from its wording. Text and suggestions
    // are selected only at render time, including after a language change.
    class Review {
        constructor(trace){
            this.trace=trace;
            this.steps=trace.steps;
            this.bySite=new Map();
            this.byCall=new Map();
            this.calls=new Map();
            this.inputs=[];
            this.questions=new Map();
            this.functions=[];
            this.found=new Map();
            this.complete=trace.done?.reason==="ok";
            this.limited=false;
            for(const [file,source] of trace.sources){
                this.bySite.set(file,new Map());
                if(source.logic?.limited || !source.logic && this.complete){this.limited=true;}
            }
            this.steps.forEach((s,at)=>{
                const f=frame(s);
                if(s.kind==="input"){this.inputs.push(at);}
                // Compiler warnings can write to stderr before the first Python
                // frame exists. This does not imply a missing call or value.
                if(s.info.omitted){this.limited=true;return;}
                if(!f){
                    if(s.kind!=="error" && s.kind!=="output"){this.limited=true;}
                    return;
                }
                if(s.kind==="call"){this.calls.set(f.id,at);}
                if(!this.bySite.has(s.file)){return;}
                pushed(this.bySite.get(s.file),s.line,at);
                if(!this.byCall.has(f.id)){this.byCall.set(f.id,new Map());}
                pushed(this.byCall.get(f.id),s.line,at);
                if(s.kind==="assign" && s.info.names?.length===1 && s.info.names[0]===s.info.expr){
                    const input=this.inputOrigin(at);
                    if(input!==undefined){this.questions.set(at,input);}
                }
            });
        }
        // Evidence searches stay within one invocation, even during recursion.
        indices(file,line){return this.bySite.get(file)?.get(line)??[];}
        related(at,line,predicate,back=false){
            const id=frame(this.steps[at])?.id;
            const list=this.byCall.get(id)?.get(line)??[];
            const edge=after(list,back?at-1:at);
            for(let i=back?edge-1:edge;i>=0 && i<list.length;i+=back?-1:1){
                const event=this.steps[list[i]];
                if(predicate(event,list[i])){return list[i];}
            }
        }
        inputOrigin(at){
            const e=this.steps[at];
            if(!Number.isInteger(e.info.start)){return;}
            // Real built-ins are recognized by identity in the recorder. A user
            // function named input is never sufficient evidence by itself.
            for(let i=at-1;i>=e.info.start && i>=at-64;i--){
                const s=this.steps[i];
                if(frame(s)?.id!==frame(e)?.id){continue;}
                if(s.kind==="result" && s.info.builtin?.name==="input" && this.steps[i-1]?.kind==="answer" &&
                        this.steps[i-2]?.kind==="input"){return i-2;}
            }
        }
        add(rule,at,weight,data={},chain=[],basis="run"){
            const s=this.steps[at];
            if(!s || !s.file || !s.line){return;}
            const key=JSON.stringify([s.file,s.line,rule]);
            const old=this.found.get(key);
            if(old && old.weight>=weight){return;}
            const links=[];
            for(const [n,role,staticLine] of chain){
                const evidence=Number.isInteger(n) && this.steps[n];
                if(evidence?.line || staticLine){
                    links.push({at:evidence?n:undefined,role,file:evidence?.file||s.file,line:evidence?.line||staticLine});
                }
            }
            this.found.set(key,{rule,at,weight,data,links,basis,file:s.file,line:s.line});
        }
        inputSite(site,at){
            const e=this.steps[at], f=frame(e);
            if(e.kind!=="assign" || e.info.expr!==site.var || !this.questions.has(at)){return;}
            const input=this.questions.get(at);
            if(this.steps[input].line!==site.question){return;}
            // Ignore exports of imported modules and incomplete invocations.
            const main=f.name==="<module>";
            if(main && e.file!==this.trace.sources.keys().next().value){return;}
            const call=this.calls.get(f.id);
            const end=main?this.steps.findLastIndex(s=>s.kind==="return" && frame(s)?.id===f.id):this.trace.callBounds.get(call);
            if(!(end>at) || this.steps[end].kind!=="return"){return;}
            const guard=site.guard && this.related(at,site.guard,s=>s.kind==="branch",true);
            const retry=site.fn && f.name===site.fn && this.steps[call]?.line===site.definition && guard>call &&
                !this.steps[call].info.indirect && Object.hasOwn(f.mapping,site.param);
            const data={var:site.var,fn:main?"":f.name,sensitive:sensitive(site.var+" "+this.steps[input].info.prompt),param:site.param};
            if(retry && !data.sensitive){
                // No input text goes into the hint. The links show how the new
                // answer stops at the assignment, without another call.
                data.result=!!site.result;
                const initial=frame(this.steps[call]).vars[site.param]?.type;
                const current=f.vars[site.var]?.type;
                data.textForNumber=numbers.includes(initial) && current==="str";
                this.add("retry",at,100,data,[[guard,"tested"],[at,"new-answer"],[end,"ends"]]);
            }else{
                this.add("answer",at,data.sensitive?69:75,data,[[input,"asked"],[at,"saved"],[end,"ends"]]);
            }
        }
        menu(site,at){
            const s=this.steps[at], f=frame(s);
            if(s.kind!=="branch" || s.info.taken){return;}
            const entry=this.answersByFrame.get(f.id)?.get(site.var);
            if(entry===undefined || entry>=at){return;}
            let last=at;
            for(const line of site.checks.slice(1)){
                last=this.related(last,line,x=>x.kind==="branch");
                if(last===undefined || this.steps[last].info.taken){return;}
            }
            const end=this.steps[last+1];
            if(end?.kind==="return" && frame(end)?.id===f.id){
                if(this.found.has(JSON.stringify([s.file,s.line,"mixed"]))){return;}
                this.add("no-choice",at,93,{var:site.var},[[entry,"saved"],[last,"no-match"],[last+1,"ends"]]);
            }
        }
        membership(site,at){
            const e=this.steps[at];
            if(e.kind!=="branch"){return;}
            const a=atScope(e,site.source), b=atScope(e,site.other);
            if(!a?.ref || !b?.ref || a.ref===b.ref || !indexed(e,a,sequence) || !indexed(e,b,sequence)){return;}
            const second=site.taken===e.info.taken?this.related(at,site.second,
                s=>s.kind==="exception" && s.info.error==="ValueError" || s.kind==="result") : undefined;
            const failed=this.steps[second]?.kind==="exception";
            const data={...site,failed};
            const chain=[[at,"tested"],[second,failed?"not-found":"searched",site.second]];
            this.add("membership",at,failed?99:55,data,chain,failed?"run":"code");
        }
        // Look up direct callers only. A function used as a callback, an async
        // suspension, or a handled exception does not prove a missing return.
        functionSite(file,site){
            const calls=this.indices(file,site.first).filter(at=>{
                const s=this.steps[at];return s.kind==="call" && frame(s)?.name===site.fn;
            });
            const defined=this.indices(file,site.line).find(at=>{
                const s=this.steps[at];return s.kind==="define" && s.info.name===site.fn;
            });
            if(defined!==undefined || calls.length){
                this.functions.push({file,name:site.fn,line:site.line,calls,defined});
            }
            const defaults=new Map();
            for(const call of calls){
                const s=this.steps[call], f=frame(s);
                const end=this.trace.callBounds.get(call), exit=this.steps[end];
                if(exit?.kind!=="return" || s.info.indirect){continue;}
                for(const key of s.info.defaults??[]){
                    const v=atScope(s,key), prev=defaults.get(key);
                    if(!v?.ref || !["list","dict","set"].includes(v.type)){continue;}
                    const obj=s.heap[v.ref], final=exit.heap[v.ref];
                    if(!obj || obj.opaque || obj.cut){continue;}
                    if(prev && v.ref===prev.ref && obj.items.length && prev.after===JSON.stringify(obj.items)){
                        this.add("mutable-default",call,84,{var:key,fn:site.fn},[[prev.call,"earlier"],[prev.end,"changed"],[call,"again"]]);
                    }
                    if(final && !final.cut && frame(exit)?.vars[key]?.ref===v.ref &&
                            JSON.stringify(obj.items)!==JSON.stringify(final.items)){
                        defaults.set(key,{call,end,ref:v.ref,after:JSON.stringify(final.items)});
                    }
                }
                if(exit.value?.type!=="NoneType" || exit.info.expr || site.returns===null || exit.info.indirect){continue;}
                const result=this.steps[end+1], use=this.steps[end+2], caller=s.stack.at(-2);
                if(!caller || result?.kind!=="result" || frame(result)?.id!==caller.id || frame(use)?.id!==caller.id){continue;}
                const assigned=use.kind==="assign" && use.info.fromStep===end+1;
                const tested=check(use) && use.info.expr===result.info.expr;
                if(!assigned && !tested){continue;}
                const printed=!site.returns && this.printsByFrame.get(f.id);
                if(!site.returns && printed===undefined){continue;}
                this.add(site.returns?"missing-return":"print-return",end,89,{fn:site.fn,assigned, var:assigned?use.info.expr:""},
                    [[call,"called"],[printed,"printed"],[end,"ends-none"],[end+2,assigned?"saved":"tested"]]);
            }
        }

        condition(site,at){
            const s=this.steps[at], yesNow=yes(s), v=site.var?atScope(s,site.var):undefined;
            if(!check(s)){return;}
            const pair=[[at,"tested"],[undefined,"branch",site.second]];
            const last=this.steps[at-1];
            switch(site.rule){
            case "shadow":
                if(v?.type===site.domain && exact(v)){this.add("shadow",at,80,site,pair,"code");}
                break;
            case "opposites":
                if(v?.type===site.domain && exact(v) && yesNow===(site.op==="or")){
                    this.add("opposites",at,94,site,[[at,yesNow?"true":"false"]],"code");
                }
                break;
            case "literal-condition":
                if(yesNow===(site.op==="or")){
                    this.add("literal-condition",at,92,site,[[at,yesNow?"true":"false"]],"code");
                }
                break;
            case "separate":{
                if(!yesNow || !v || !exact(v) || !["int","str"].includes(v.type)){break;}
                const second=this.related(at,site.second,x=>x.kind==="branch");
                const two=this.steps[second];
                if(two && !two.info.taken && atScope(two,site.var)?.value===v.value){
                    const alt=this.related(second,site.alternative,x=>x.kind==="line");
                    if(alt!==undefined){this.add("separate",at,78,site,[[at,"true"],[second,"false"],[alt,"fallback"]]);}
                }
                break;
            }
            case "callable-test":
                if(yesNow && v?.type==="function" && exact(v)){
                    this.add("no-call",at,87,{...site,condition:true},[[at,"tested"]]);
                }
                break;
            case "method-test":
                if(yesNow && plainMethod(s,site)){
                    this.add("no-call",at,87,{...site,condition:true},[[at,"tested"]]);
                }
                break;
            case "find":
                if(last?.info.method?.owner==="str" && last.info.method.name==="find" && ["0","-1"].includes(last.value?.value)){
                    this.add("find",at,88,{zero:last.value.value==="0"},[[at-1,"position"],[at,yesNow?"true":"false"]]);
                }
                break;
            case "text-test":
                if(last?.info.builtin?.name==="input" && /^(?:'|")(?:0|false|nein|no)(?:'|")$/i.test(last.value?.value)){
                    this.add("text-bool",at,83,{},[[at-1,"read"],[at,"true"]]);
                }
                break;
            }
        }
        loop(site,at){
            const e=this.steps[at], p=e.info.progress, f=frame(e);
            const v=site.var && atScope(e,site.var);
            const currentLoop=f.loops.find(l=>l.line===site.loop);
            const key=site.var;
            if(site.rule==="early-return" || site.rule==="early-break"){
                if(e.kind!==(site.rule==="early-return"?"return":"break") || currentLoop?.count!==1){return;}
                const start=this.related(at,site.loop,x=>x.kind==="loop_start",true);
                const open=this.steps[start];
                if(!open){return;}
                const total=currentLoop.total??indexed(open,open.value,sequence)?.length;
                if(total>1){
                    this.add(site.rule,at,73,{total},[[start,"loop"],[at,site.rule==="early-break"?"break":"ends"]]);
                }
            }else if(site.rule==="mutating-loop" && e.kind==="loop_start" && v?.type==="list" && v.ref===e.value?.ref){
                const first=indexed(e,v,["list"]);
                if(!first){return;}
                const changed=this.related(at,site.second,x=>(x.kind==="delete" && site.method==="del") ||
                    (x.kind==="result" && x.info.method?.name===site.method && x.info.method?.owner==="list" &&
                     x.info.method.receiver===site.receiver));
                if(changed===undefined){return;}
                const last=this.related(at,e.line,x=>x.kind==="loop_end" || x.kind==="loop_start");
                if(last!==undefined && changed>last){return;}
                const action=this.steps[changed], value=atScope(action,key);
                if(value?.ref!==v.ref || site.receiver && atScope(action,site.receiver)?.ref!==v.ref){return;}
                const now=indexed(action,v,["list"]), before=indexed(this.steps[changed-1],v,["list"]);
                if(now && before && now.length!==before.length){
                    this.add("mutating-loop",changed,88,{...site,before:before.length,after:now.length},
                        [[at,"loop"],[changed,"changed"]]);
                }
            }else if(site.rule==="loop-target" && e.kind==="iteration" && p?.range){
                const next=this.related(at,e.line,x=>["iteration","loop_end","loop_start"].includes(x.kind));
                const edit=this.related(at,site.second,x=>x.kind==="assign" && x.info.expr===key);
                const following=this.steps[next], changed=this.steps[edit];
                if(edit<next && following?.kind==="iteration" && exact(atScope(changed,key)) &&
                        atScope(changed,key).value!==following.info.progress.current){
                    this.add("loop-target",edit,71,site,[[edit,"changed"],[next,"next-iteration"]]);
                }
            }else if(site.rule==="short-range" && e.kind==="loop_end" && p?.range && e.info.reason==="exhausted"){
                const n=indexed(e,v,sequence)?.length;
                if(n>0 && p.range[0]===0 && p.range[1]===n-1 && p.range[2]===1){
                    this.add("short-range",at,50,{...site,n},[[at,"exhausted"]]);
                }
            }else if(site.rule==="while-still" && e.kind==="iteration" && p?.count===3 && v?.type==="int" && exact(v)){
                const a=this.related(at,e.line,x=>x.kind==="iteration",true);
                const b=a!==undefined?this.related(a,e.line,x=>x.kind==="iteration",true):undefined;
                if(b!==undefined && [a,b].every(i=>atScope(this.steps[i],key)?.value===v.value)){
                    const last=this.related(at,e.line,x=>x.kind==="loop_end");
                    if(last===undefined && !this.complete && ["memory_limit","timeout"].includes(this.trace.done?.reason)){
                        this.add("while-still",at,95,site,[[b,"first-check"],[at,"same"]]);
                    }
                }
            }else if(site.rule==="reset-loop" && e.kind==="assign" && currentLoop?.count===2 && e.info.expr===key){
                const earlier=this.related(at,site.second,x=>x.kind==="assign" && x.info.expr===key || x.kind==="result" &&
                    x.info.method?.receiver===key,true);
                const first=this.related(at,site.loop,x=>x.kind==="loop_start",true);
                if(!(earlier>first)){return;}
                const before=atScope(this.steps[earlier],key);
                if((exact(v) && exact(before) && v.value!==before.value) ||
                        (indexed(this.steps[earlier],before,["list"])?.length && indexed(e,v,["list"])?.length===0)){
                    this.add("reset-loop",at,81,site,[[earlier,"changed"],[at,"reset"]]);
                }
            }else if(site.rule==="plus-assign" && e.kind==="assign" && currentLoop?.count===2 && e.info.expr===key){
                const prev=this.related(at,e.line,x=>x.kind==="assign" && x.info.expr===key,true);
                if(prev!==undefined && exact(v) && atScope(this.steps[prev],key)?.value===v.value){
                    this.add("plus-assign",at,88,site,[[prev,"saved"],[at,"same"]]);
                }
            }
        }
        inspect(site,at){
            const s=this.steps[at], i=s.info;
            const key=site.var;
            if(site.span && (i.span?.[0]!==site.span[0] || i.span[1]!==site.span[1])){return;}
            switch(site.rule){
            case "answer":this.inputSite(site,at);break;
            case "unused-test":{
                if(s.kind!=="result" || s.value?.type!=="bool"){break;}
                const prev=this.steps[at-1], inner=frame(prev);
                if(prev?.kind!=="return" || inner?.name!==site.fn || inner.file!==s.file ||
                        this.steps[this.calls.get(inner.id)]?.line!==site.definition ||
                        prev.stack.at(-2)?.id!==frame(s).id || prev.value?.type!=="bool"){break;}
                this.add("unused-test",at,87,{fn:site.fn,result:s.value.value},
                    [[at-1,s.value.value==="True"?"true":"false"],[at,"unused"]]);
                break;
            }
            case "match-none":{
                if(s.kind!=="match_none" || i.subject!==site.var){break;}
                const entry=this.answersByFrame.get(frame(s).id)?.get(site.var);
                const end=this.steps[at+1];
                if(entry<at && end?.kind==="return" && frame(end)?.id===frame(s).id){
                    this.add("match-none",at,93,{var:site.var,mixed:site.integer && i.subjectValue?.type==="str"},
                        [[entry,"saved"],[at,"no-match"],[at+1,"ends"]]);
                }
                break;
            }
            case "recursive":{
                if(s.kind!=="result"){break;}
                const prev=this.steps[at-1], exit=this.steps[at+1];
                if(prev?.kind!=="return" || exit?.kind!=="return" || !prev.value ||
                    ["…","NoneType"].includes(prev.value.type) || exit.value?.type!=="NoneType" || exit.info.expr){break;}
                const inner=frame(prev), outer=frame(s);
                if(inner?.name!==site.fn || outer.name!==site.fn || inner.file!==s.file ||
                        frame(exit)?.id!==outer.id || prev.stack.at(-2)?.id!==outer.id ||
                        ![inner,outer].every(f=>this.steps[this.calls.get(f.id)]?.line===site.definition)){break;}
                this.add("recursive",at,91,site,[[at-1,"inner-return"],[at,"unused"],[at+1,"ends-none"]]);
                break;
            }
            case "finally-return":{
                if(s.kind!=="return_expr" || this.steps[at+1]?.kind!=="return" ||
                        this.steps[at+1].info.expressionEnd!==at){break;}
                const before=this.related(at,site.first,x=>x.kind==="return_expr",true);
                if(before!==undefined){this.add("finally-return",at,91,site,[[before,"first-return"],[at,"final-return"]]);}
                break;
            }
            case "no-choice":this.menu(site,at);break;
            case "membership":this.membership(site,at);break;
            case "shadow":case "opposites":case "literal-condition":case "callable-test":case "method-test":
            case "find":case "text-test":case "separate":this.condition(site,at);break;
            case "early-return":case "early-break":case "mutating-loop":case "loop-target":case "short-range":
            case "reset-loop":case "while-still":case "plus-assign":this.loop(site,at);break;
            case "no-call":case "method-no-call":{
                const val=atScope(s,key);
                if(s.kind==="line" && (site.method?plainMethod(s,site):val?.type==="function" && exact(val))){
                    this.add("no-call",at,87,site,[[at,"read"]]);
                }
                break;
            }
            case "unused-compare":
                if(s.kind==="compare" && i.op==="Eq" && i.operands?.[0]?.expr===key && i.operands.every(exact) && s.value?.type==="bool"){
                    this.add("unused-compare",at,89,site,[[at,"compared"]]);
                }
                break;
            case "unused-math":
                if(s.kind==="calc" && i.op===site.op && i.operands?.[0]?.expr===key &&
                        i.operands.every(v=>exact(v) && numbers.includes(v.type))){
                    this.add("unused-math",at,84,site,[[at,"calculated"]]);
                }
                break;
            case "unused-builtin":
                if(s.kind==="result" && i.builtin?.name===site.fn){this.add("discarded",at,72,site,[[at,"unused"]]);}
                break;
            case "unused-method":
                if(s.kind==="result" && i.method?.discarded && discardable.has(i.method.name) && site.method===i.method.name){
                    this.add("discarded",at,78,{...site,receiver:i.method.receiver},[[at,"unused"]]);
                }
                break;
            case "overwrite":
                if(s.kind==="assign" && i.expr===key){
                    const second=this.related(at,site.second,x=>x.kind==="assign" && x.info.expr===key);
                    if(second!==undefined){
                        this.add("overwrite",at,82,{...site,input:this.questions.has(at)},[[at,"saved"],[second,"overwritten"]]);
                    }
                }
                break;
            case "duplicate-key":
                if(s.kind==="assign" && i.expr===key && i.rhsKind==="Dict"){
                    this.add("duplicate-key",at,86,site,[[at,"saved"]],"code");
                }
                break;
            case "shared":
                if(s.kind==="assign" && i.expr===key){
                    const items=indexed(s,atScope(s,key),["list"]);
                    if(items?.length>1 && items[0][1].ref && ["list","dict","set"].includes(items[0][1].type) &&
                            items.every(([,v])=>v.ref===items[0][1].ref)){
                        this.add("shared",at,85,{var:key,n:items.length},[[at,"saved"]]);
                    }
                }
                break;
            case "silent":
                if(s.kind==="handled"){this.add("silent",at,58,site,[[at,"caught"],[undefined,"ignored",site.second]]);}
                break;
            case "dead":
                if(s.kind===site.op || site.op==="raise" && s.kind==="exception"){
                    this.add("dead",at,91,site,[[at,"exits"],[undefined,"unreachable",site.second]],"code");
                }
                break;
            }
        }

        dynamic(s,at){
            const i=s.info;
            if(check(s) && !yes(s)){
                const op=this.steps[at-1];
                if(op?.kind==="result" && op.info.expr===i.expr && op.value?.type==="NoneType" &&
                        inplace.has(op.info.method?.name)){
                    this.add("tested-none",at,90,{method:op.info.method.name},[[at-1,"changed"],[at,"false"]]);
                }
            }
            if(s.kind==="result" && i.builtin?.name==="zip" && i.builtin.args.length>=2){
                const args=i.builtin.args;
                if(args.every(a=>!a.keyword && sequence.includes(a.type) && /^[\p{L}_][\p{L}\p{N}_]*$/u.test(a.expr))){
                    const counts=args.map(a=>indexed(s,atScope(s,a.expr),sequence)?.length);
                    if(counts.every(Number.isSafeInteger) && Math.min(...counts)!==Math.max(...counts)){
                        const next=this.steps[at+1];
                        let end;
                        if(next?.kind==="result" && ["list","tuple"].includes(next.info.builtin?.name) &&
                                next.info.builtin.args[0]?.fromStep===at &&
                                indexed(next,next.value,sequence)?.length===Math.min(...counts)){
                            end=at+1;
                        }else if(next?.kind==="loop_start" && next.info.fromStep===at){
                            const stop=this.related(at+1,next.line,x=>x.kind==="loop_start" || x.kind==="loop_end");
                            if(this.steps[stop]?.info.reason==="exhausted" && this.steps[stop].info.progress?.count===Math.min(...counts)){
                                end=stop;
                            }
                        }
                        if(end!==undefined){
                            this.add("zip-short",at,64,{counts},[[at,"combined"],[end,"exhausted"]]);
                        }
                    }
                }
            }
            if(s.kind==="assign" && i.names?.length===1 && i.expr===i.names[0] && Number.isInteger(i.fromStep)){
                const op=this.steps[i.fromStep], method=op?.info.method;
                const print=Number.isInteger(op?.info.printStart);
                if(op?.value?.type==="NoneType" && (print || inplace.has(method?.name))){
                    this.add(print?"stored-print":"stored-none",at,92,
                        {var:i.expr,method:method?.name,receiver:method?.receiver},
                        [[i.fromStep,print?"printed":"changed"],[at,"saved-none"]]);
                }
            }
            if(s.kind==="compare" && i.operands?.length===2 && i.operands.every(exact)){
                const [a,b]=i.operands, eq=["Eq","NotEq"].includes(i.op);
                const left=a.value, right=b.value;
                if(eq && ((numbers.includes(a.type) && b.type==="str") || (a.type==="str" && numbers.includes(b.type)))){
                    this.add("mixed",at,92,{op:i.op},[[at,"compared"]]);
                }else if(eq && a.type==="float" && b.type==="float" && left!==right){
                    const x=Number(left),y=Number(right), delta=Math.abs(x-y);
                    if(Number.isFinite(delta) && delta>0 && delta<1e-12*Math.max(Math.abs(x),Math.abs(y))){
                        this.add("precision",at,78,{left,right},[[at,"compared"]]);
                    }
                }else if(["Lt","Gt","LtE","GtE"].includes(i.op) && a.type==="str" && b.type==="str" &&
                        /^'\d{1,15}'$/.test(left) && /^'\d{1,15}'$/.test(right)){
                    const x=Number(left.slice(1,-1)),y=Number(right.slice(1,-1));
                    const numeric={Lt:x<y,Gt:x>y,LtE:x<=y,GtE:x>=y}[i.op];
                    if(s.value?.type==="bool" && (s.value.value==="True")!==numeric){
                        this.add("digit-text",at,75,{},[[at,"compared"]]);
                    }
                }else if(["Is","IsNot"].includes(i.op) && ["str","int","float","bytes"].includes(a.type) &&
                         a.type===b.type && left===right){
                    this.add("identity",at,70,{},[[at,"compared"]]);
                }
            }
            if(s.kind==="loop_end" && i.reason==="exhausted" && i.progress?.count===0 && i.progress.range){
                const [start,stop,stride]=i.progress.range;
                if(start!==stop && (start<stop)!==(stride>0)){
                    this.add("empty-range",at,87,{start,stop,stride},[[at,"no-rounds"]]);
                }
            }
            if(s.kind==="result" && i.builtin?.name==="bool" && i.builtin.args[0]?.type==="str" &&
                    /^'(?:0|false|nein|no)'$/i.test(i.builtin.args[0].value)){
                this.add("text-bool",at,83,{},[[at,"true"]]);
            }
        }
        run(){
            this.answersByFrame=new Map();
            this.printsByFrame=new Map();
            for(let at=0;at<this.steps.length;at++){
                const s=this.steps[at], f=frame(s);
                if(!f || s.info.omitted){continue;}
                if(this.questions.has(at)){
                    if(!this.answersByFrame.has(f.id)){this.answersByFrame.set(f.id,new Map());}
                    this.answersByFrame.get(f.id).set(s.info.expr,at);
                }else if(s.kind==="assign" || s.kind==="delete"){
                    for(const k of s.info.names??[]){this.answersByFrame.get(f.id)?.delete(k);}
                }
                if(s.kind==="result" && Number.isInteger(s.info.printStart)){this.printsByFrame.set(f.id,at);}
                this.dynamic(s,at);
            }
            for(const [file,source] of this.trace.sources){
                const sites=source.logic?.sites;
                if(!Array.isArray(sites)){continue;}
                for(const site of sites){
                    if(!site || !Number.isSafeInteger(site.line) || site.line<1){continue;}
                    if(site.rule==="function"){this.functionSite(file,site);continue;}
                    for(const at of this.indices(file,site.line)){this.inspect(site,at);}
                }
            }
            const sorted=[...this.found.values()].sort((a,b)=>b.weight-a.weight || a.at-b.at);
            // Prefer a concrete symptom over two messages about the same event.
            const kept=[], seen=new Set(), overwritten=new Set(sorted.filter(x=>x.rule==="overwrite").map(x=>x.at));
            const recursive=new Set();
            for(const row of sorted){
                if(row.rule==="recursive"){
                    for(const f of this.steps[row.at].stack){if(f.file===row.file && f.name===row.data.fn){recursive.add(f.id);}}
                }else if(row.rule==="retry"){
                    recursive.add(frame(this.steps[row.at]).id);
                }
            }
            for(const row of sorted){
                if(row.rule==="missing-return" && recursive.has(frame(this.steps[row.at])?.id)){continue;}
                if(seen.has(row.at) || row.rule==="answer" && overwritten.has(row.at)){continue;}
                seen.add(row.at);
                kept.push(row);
            }
            const lists=[], values=[];
            const main=this.trace.sources.keys().next().value;
            const last=this.steps.findLastIndex(s=>s.file===main && s.kind==="return" && frame(s)?.name==="<module>");
            if(this.complete && last>=0){
                const end=this.steps[last];
                const privateNames=new Set();
                for(const [at,input] of this.questions){
                    const step=this.steps[at];
                    if(frame(step)?.id===frame(end)?.id && sensitive(this.steps[input].info.prompt)){
                        privateNames.add(step.info.expr);
                    }
                }
                for(const [name,v] of Object.entries(frame(end).vars)){
                    if(sensitive(name) || privateNames.has(name) || name.length>=180){continue;}
                    const items=indexed(end,v,["list"]);
                    if(items){
                        const comparable=items.every(([,value])=>scalar(value));
                        lists.push({name,n:items.length,at:last,comparable,type:comparable?scalar(items[0]?.[1]):undefined});
                    }else if(scalar(v)){values.push({name,type:v.type,at:last});}
                }
            }
            return {findings:kept.slice(0,40),more:Math.max(0,kept.length-40),functions:this.functions,lists,values,
                inputs:this.inputs,complete:this.complete,limited:this.limited};
        }
    }

    function review(trace){return new Review(trace).run();}

    // Test only what was explicitly expected. Never parse an expression, guess
    // an output or run the source a second time. No expectation leaves this tab.
    function verify(trace,result,spec){
        let places=[],met=false,valid=true,count,partial=!result.complete;
        const whole=n=>Number.isSafeInteger(n) && n>=0 && n<=1000000;
        if(spec.kind==="contains" || spec.kind==="value"){
            const list=spec.kind==="contains";
            const target=list?result.lists[spec.list]:result.values[spec.variable];
            const matches=comparison(spec.type,spec.expected);
            if(!target || !matches || list && (!target.comparable || !["in","out"].includes(spec.op))){return {valid:false};}
            const end=trace.steps[target.at], v=frame(end)?.vars[target.name];
            if(list){
                const items=indexed(end,v,["list"]);
                if(!items || !items.every(([,item])=>scalar(item))){return {valid:false};}
                const hits=items.filter(([,item])=>item.type===spec.type && matches(item)).length;
                return {valid:true,met:partial?null:(hits>0)===(spec.op==="in"),hits,places:[target.at]};
            }
            if(!scalar(v)){return {valid:false};}
            const write=trace.steps.findLastIndex(s=>s.kind==="assign" && s.info.expr===target.name &&
                frame(s)?.id===frame(end).id && frame(s).vars[target.name]?.type===v.type &&
                frame(s).vars[target.name].value===v.value);
            return {valid:true,met:partial?null:v.type===spec.type && matches(v),
                observed:v.value,type:v.type,places:write>=0?[write,target.at]:[target.at]};
        }
        if(["calls","inputs","length"].includes(spec.kind)){
            const fn=result.functions[spec.fn];
            const list=result.lists[spec.list];
            if(!whole(spec.n) || !["min","eq","max"].includes(spec.op) || spec.kind==="calls" && !fn ||
                    spec.kind==="length" && !list){return {valid:false};}
            places=spec.kind==="inputs"?result.inputs:spec.kind==="length"?[list.at]:fn.calls;
            count=spec.kind==="length"?list.n:places.length;
            met=spec.op==="min"?count>=spec.n:spec.op==="max"?count<=spec.n:count===spec.n;
            if(spec.kind==="calls" && result.limited){partial=true;}
        }else if(spec.kind==="line"){
            const src=trace.sources.get(spec.file);
            if(!src || !whole(spec.line) || spec.line<1 || spec.line>src.source.split(/\r\n|\r|\n/).length){return {valid:false};}
            const at=trace.steps.findIndex(s=>s.kind==="line" && s.file===spec.file && s.line===spec.line);
            if(at>=0){places=[at];met=true;}
        }else if(spec.kind==="output"){
            if(typeof spec.text!=="string" || !spec.text.trim() || spec.text.length>200){return {valid:false};}
            const skip=new Set();
            for(const at of result.inputs){
                const start=trace.steps[at].info.promptStart;
                if(Number.isInteger(start) && start>=0){for(let i=start;i<at;i++){skip.add(i);}}
            }
            let tail="";
            for(const [i,text,channel] of trace.logs){
                if(trace.steps[i].kind==="output" && trace.steps[i].info.omitted){partial=true;break;}
                if(channel!=="stdout" || skip.has(i)){continue;}
                if(typeof trace.steps[i].info.text!=="string"){partial=true;break;}
                const chunk=tail+text;
                if(chunk.includes(spec.text)){met=true;places.push(i);break;}
                tail=chunk.slice(-Math.max(1,spec.text.length-1));
            }
        }else{valid=false;}
        return {valid,met:partial?null:met,count,places};
    }

    root.PLVLogic={review,verify,sensitive};
    if(typeof module!=="undefined" && module.exports){module.exports=root.PLVLogic;}
})(globalThis);
