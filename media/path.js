/* Small, ordered explanations built from the recorded execution only.
   An expression's value and the truth of a branch can be different in Python. */
(function(root){
    "use strict";
    const {frame,baseline,changes}=root.PLVModel;
    const {readable}=root.PLVLesson;
    const op={Add:"+",Sub:"−",Mult:"×",Div:"/",FloorDiv:"//",Mod:"%",Pow:"**",Eq:"==",NotEq:"!=",Lt:"<",LtE:"<=",Gt:">",GtE:">=",
        Is:"is",IsNot:"is not",In:"in",NotIn:"not in",MatMult:"@",BitAnd:"&",BitOr:"|",BitXor:"^",LShift:"<<",RShift:">>"};
    const titles={
        Add:["Addieren","Add"],Sub:["Subtrahieren","Subtract"],Mult:["Multiplizieren","Multiply"],Div:["Teilen","Divide"],
        FloorDiv:["Teilen und abrunden","Floor division"],Mod:["Rest beim Teilen","Remainder"],Pow:["Potenz berechnen","Raise to a power"],
        Eq:["Gleich?","Equal?"],NotEq:["Verschieden?","Unequal?"],Lt:["Kleiner?","Less than?"],Gt:["Größer?","Greater than?"],
        GtE:["Größer oder gleich?","Greater or equal?"],LtE:["Kleiner oder gleich?","Less or equal?"],Is:["Dasselbe Objekt?","Same object?"],
        IsNot:["Verschiedene Objekte?","Different objects?"],In:["Enthalten?","Contained?"],NotIn:["Nicht enthalten?","Absent?"]
    };
    const numeric=v=>["int","float"].includes(v?.type);
    const raw=v=>v.value!==undefined ? v.value : v.expr;
    function arithmetic(a,b,operator,answer,lang){
        const w=(de,en)=>lang==="de"?de:en, x=raw(a), y=raw(b);
        const symbol=op[operator], parents=[a,b].filter(v=>v.value!==undefined && v.expr!==v.value &&
            /^[\p{L}_][\p{L}\p{N}_]*$/u.test(v.expr) && !["True","False","None"].includes(v.expr));
        const values=[...new Set(parents.map(v=>v.expr+" = "+v.value))].join(" · ");
        const isNumber=numeric(a) && numeric(b);
        let label=titles[operator] && (isNumber || !["Add","Sub","Mult","Div","FloorDiv","Mod","Pow"].includes(operator)) ?
            w(...titles[operator]) : w("Auswerten","Evaluate");
        let note;
        if(operator==="Add" && a.type==="str" && b.type==="str"){
            label=w("Texte verbinden","Join strings");
            note=w("Bei Text setzt + die beiden Teile direkt hintereinander.","For strings, + places the pieces next to each other.");
        }else if(operator==="Mult" && (a.type==="str" || b.type==="str")){
            label=w("Text wiederholen","Repeat text");
        }else if(isNumber && operator==="Mod"){
            note=w("Das Zeichen % fragt nach dem Rest der Division. "+(answer==="0" && a.type==="int" && b.type==="int"?
                x+" ist ohne Rest durch "+y+" teilbar.":"Hier bleibt "+answer+" übrig."),
                "% gives the remainder of division. Here the remainder is "+answer+".");
        }else if(isNumber && operator==="FloorDiv"){
            note=w("// teilt und rundet das Ergebnis zur kleineren ganzen Zahl ab. So ergibt −3 // 2 den Wert −2.",
                "// divides and rounds down. For example, −3 // 2 gives −2.");
        }else if(operator==="Eq"){
            note=w("== vergleicht zwei Werte. Ein einzelnes = weist einer Variablen einen Wert zu.",
                "== compares two values. A single = assigns a value to a variable.");
        }else if(operator==="Is" || operator==="IsNot"){
            note=w("is prüft, ob beide Seiten auf dasselbe Objekt zeigen. == vergleicht die Werte.",
                "is checks whether the two sides refer to the same object. == compares their values.");
        }else if(isNumber && operator==="Pow"){
            note=w("** bedeutet „hoch“. Zum Beispiel ergibt 2 ** 3 dasselbe wie 2 × 2 × 2.",
                "** raises a number to a power. For example, 2 ** 3 is the same as 2 × 2 × 2.");
        }
        // Keep the sign attached to a value even where Python's precedence rules
        // would otherwise display a different calculation, e.g. (-2) ** 2.
        const term=v=>v.value?.startsWith("-") ? "("+v.value+")" : raw(v);
        return {label,input:term(a)+" "+symbol+" "+term(b),output:answer,values,note};
    }

    // Keep references to actual results. Identical spellings (or values)
    // do not establish that one operation supplied an input to another.
    function callRow(steps,n,lang){
        const s=steps[n], meta=s.info, call=meta.method||meta.builtin;
        const story=root.PLVStory.describe(steps,n,lang);
        if(!story || story.mutating){return;}
        const fragments=[];
        function put(source,fallback){
            const step=Number.isInteger(source) && source>=0 && source<n?steps[source]:null;
            if(step?.kind==="result" && step.value && frame(step)?.id===frame(s)?.id && !step.info.omitted){
                fragments.push({source:step, type:step.value.type, text:step.value.value??readable(step.value,step,lang)});
            }else{fragments.push(fallback);}
        }
        if(meta.method){
            put(call.receiverStep, call.text??call.receiver);
            fragments.push(".");
        }
        fragments.push(call.name+"(");
        call.args.forEach((a,j)=>{
            if(j){fragments.push(", ");}
            if(a.keyword){fragments.push(a.keyword+"=");}
            put(a.fromStep,a.value??a.expr);
        });
        fragments.push(")");
        const obj=s.heap[s.value.ref];
        const cells=obj && ["list","tuple"].includes(obj.type) && !obj.opaque?
            {items:obj.items.slice(0,4).map(([,v])=>root.PLVModel.value(v)),more:obj.items.length>4 || obj.cut,tuple:obj.type==="tuple"}:null;
        const input=fragments.map(x=>typeof x==="string"?x:x.text).join("");
        return {label:story.title,fragments,input,output:s.value.value??readable(s.value,s,lang),cells,
            note:story.summary,brief:story.brief || (story.summary?.length<=104?story.summary:story.title),details:story.details};
    }

    // A comprehension can evaluate a call thousands of times. Keep the
    // first actual example per source site, including filters that ran.
    function collectionCalls(trace,at,lang){
        const steps=trace.steps, e=steps[at], owner=frame(e), sites=new Map();
        if(!owner || !["ListComp","SetComp","DictComp"].includes(e.info.rhsKind)){return [];}
        for(let n=e.info.start;n<at;n++){
            const s=steps[n], f=frame(s), m=s.info;
            if(!f || s.kind!=="result" || !s.value || !(m.builtin || m.method) || !m.span || !m.summarized){continue;}
            // CPython 3.11 uses a separate comprehension frame.
            if(f.id!==owner.id && !(["<listcomp>","<dictcomp>","<setcomp>"].includes(f.name) && s.stack.at(-2)?.id===owner.id)){continue;}
            const key=[s.line,...m.span,m.endLine,m.builtin?.name??m.method?.name].join("/");
            if(sites.has(key)){sites.get(key).count++;continue;}
            const row=callRow(steps,n,lang);
            if(row){sites.set(key,{...row,step:s,expr:m.expr,count:1});}
        }
        return [...sites.values()];
    }

    function compute(trace,at,lang,streamStart){
        const steps=trace.steps,e=steps[at], i=e.info, entry=e.kind==="call", owner=entry?e.stack.at(-2):frame(e);
        const w=(de,en)=>lang==="de"?de:en, rows=[], isPrint=e.kind==="output";
        const printed=trace.prints.get(at);
        const result=e.kind==="result", loop=e.kind==="loop_start"?steps[i.fromStep]:null;
        const end=result?at+1:isPrint?printed?.end:(i.expressionEnd??at);
        let start=e.kind==="yield"?streamStart:entry?i.invocation?.start:isPrint?printed?.start:loop?(loop.info.start??i.fromStep):i.start;
        if(!owner || !["assign","return","iteration","loop_end","branch","choice","output","return_expr","loop_start","result","call","yield"].includes(e.kind) ||
            !Number.isInteger(start) || start<0 || start>end || end>at+(result?1:0) || i.omitted ||
            ["ListComp","DictComp","SetComp","GeneratorExp"].includes(i.rhsKind)){return rows;}
        if(isPrint || entry){
            // E.g. a text concatenation with its own illustrated learning step.
            for(let n=end-1;n>=start;n--){if(trace.unfolded.has(n)){start=n+1;break;}}
        }
        const decision=e.kind==="branch" || e.kind==="choice";
        const test=decision || e.kind==="iteration" && !i.target || e.kind==="loop_end" && i.reason==="false";
        const taken=decision?i.taken:e.kind==="iteration";
        const truth=t=>t?"True":"False";
        const conditional=test && (i.checked || i.comparisons);
        const checked=i.checked||[i.expr], reached=[];
        const conditionRows=(part)=>{
            const yes=part===checked.length-1 ? taken : i.operator==="And";
            const expr=checked[part], chain=i.comparisons?.find(c=>c.part===part);
            if(chain){
                const {ops,values}=chain;
                for(let j=0;j<values.length-1;j++){
                    const a=values[j], b=values[j+1];
                    const row=arithmetic(a,b,ops[j],truth(j<values.length-2 || yes),lang);
                    row.expr=a.expr+" "+op[ops[j]]+" "+b.expr;
                    if(j===0 && values.length>2){row.note=w("Den mittleren Wert verwendet Python gleich noch einmal, ohne ihn erneut zu berechnen.",
                        "Python reuses the middle value without evaluating it again.");}
                    if(j===values.length-2 && j+1<ops.length){
                        row.note=w("Schon dieser Vergleich ist falsch. Den Rest der Vergleichskette lässt Python aus.",
                            "This comparison is already false. Python skips the rest of the comparison chain.");
                        row.stopped=true;
                    }
                    rows.push(row);
                }
                return;
            }
            const last=rows.at(-1), seen=reached.at(-1);
            if(last?.expr===expr && last.output===truth(yes)){return;}
            const actual=seen?.info.expr===expr && seen.value?readable(seen.value,seen,lang):null;
            rows.push({label:w("Bedingung "+(part+1),"Condition "+(part+1)),input:expr,expr,output:truth(yes),
                values:actual && seen.value.type!=="bool"?w("Wert: ","Value: ")+actual:"",step:seen?.info.expr===expr?seen:undefined});
        };
        // The condition of an inline choice has its own card. Do not mix
        // its calls into the selected expression or drop earlier siblings.
        const separate=new Map();
        for(let n=end-1;n>=start;n--){
            const s=steps[n];
            if(!Number.isInteger(streamStart) && s.kind==="choice" && Number.isInteger(s.info.start) && s.info.start>=start &&
                s.info.start<=n && frame(s)?.id===owner.id){
                separate.set(s.info.start,n);
                n=s.info.start;
            }
        }
        let part=-1;
        for(let n=start;n<end;n++){
            if(separate.has(n)){n=separate.get(n);continue;}
            const s=steps[n], meta=s.info;
            if(frame(s)?.id!==owner.id || meta.omitted){continue;}
            if(conditional && s.kind==="operand" && meta.part===part+2 && meta.expr===checked[part+1] &&
                meta.operator===i.operator && meta.total===checked.length+(i.short?.length||0)){
                if(part>=0){conditionRows(part);}
                part++;
            }
            if(!s.value){continue;}
            reached.push(s);
            const out=readable(s.value,s,lang), expr=meta.expr;
            let row;
            if(["calc","compare"].includes(s.kind) && meta.operands?.length===2 && op[meta.op]){
                const [a,b]=meta.operands;
                row=arithmetic(a,b,meta.op,s.value.value??out,lang);
            }else if(s.kind==="result" && (meta.method || meta.builtin)){
                row=callRow(steps,n,lang);
            }else if(s.kind==="access" && meta.index){
                const story=root.PLVStory.describe(steps,n,lang);
                row={label:story.title,input:meta.index.base+"["+meta.index.value+"]",output:out,note:story.summary};
            }else if(s.kind==="result" && !meta.deferred && !Number.isInteger(meta.printStart)){
                row={label:w("Rückgabe","Return value"),input:expr,output:s.value.value??out};
            }else if(s.kind==="format_text"){
                row={label:w("Text einsetzen","Format text"),input:expr,output:out};
            }
            if(row){rows.push({...row,step:s,expr});}
        }
        if(conditional){
            conditionRows(Math.max(0,part));
        }else if(test && i.negated){
            const last=reached.at(-1), actual=last?.info.expr===i.negated?last.value:undefined;
            const observation=actual && actual.type!=="bool"?i.negated+" = "+readable(actual,last,lang):"";
            rows.push({label:w("Mit not umkehren","Negate with not"),input:"not "+truth(!taken),output:truth(taken),expr:i.expr,
                values:observation,note:w("not dreht das Ergebnis der Prüfung um. Leere Listen, leerer Text, 0 und None gelten bei einer Prüfung als falsch.",
                    "not reverses the test. Empty lists, empty strings, 0 and None count as false.")});
        }else if(test && (!rows.length || rows.at(-1)?.step?.kind==="result")){
            const last=reached.at(-1), v=last?.info.expr===i.expr?last.value:undefined;
            if(v && v.type!=="bool"){
                rows.push({label:w("Als Bedingung lesen","Test the value"),input:i.expr,output:truth(taken),
                    values:i.expr+" = "+readable(v,last,lang),note:w("Als Bedingung gelten etwa 0, None, leerer Text und leere Listen als falsch.",
                        "As conditions, 0, None, empty strings and empty lists count as false.")});
            }
        }
        if(e.kind==="assign" && i.op && i.rhsValue && op[i.op] && i.names?.length===1 && i.expr===i.names[0]){
            const before=baseline(steps,at)?.stack.find(f=>f.id===owner.id);
            const old=Object.hasOwn(before?.vars||{},i.expr)?before.vars[i.expr]:null;
            const now=Object.hasOwn(owner.vars,i.expr)?owner.vars[i.expr]:null;
            if(old?.value!==undefined && now?.value!==undefined && (numeric(old) && numeric(i.rhsValue) ||
                old.type==="str" && i.rhsValue.type==="str" && i.op==="Add")){
                const row=arithmetic({...old,expr:i.expr},{...i.rhsValue,expr:i.rhs},i.op,now.value,lang);
                const symbol=i.op==="Mult"?"*":i.op==="Sub"?"-":op[i.op];
                row.expr=i.expr+" "+symbol+"= "+i.rhs;
                row.note=w("Bei "+symbol+"= rechnet Python mit dem bisherigen Wert von "+i.expr+" und speichert das Ergebnis wieder unter diesem Namen.",
                    symbol+"= uses the previous value of "+i.expr+" and stores the result under the same name.");
                rows.push(row);
            }
        }
        return rows;
    }
    function binding(trace,at,lang){
        const e=trace.steps[at], i=e.info, f=frame(e), key=i.expr;
        if(e.kind!=="assign" || !f || i.names?.length!==1 || i.names[0]!==key || !Object.hasOwn(f.vars,key)){return;}
        const before=baseline(trace.steps,at), prev=before?.stack.find(row=>row.id===f.id);
        const known=prev && !before.cut && !prev.cut, has=known && Object.hasOwn(prev.vars,key);
        return {name:key,created:!!known && !has,old:has?readable(prev.vars[key],before,lang):undefined,
            value:readable(f.vars[key],e,lang)};
    }
    function rounds(trace,group,lang){
        const {steps}=trace, first=steps[group.rounds[0]], owner=frame(first);
        const before=steps[group.start-1], after=steps[group.end], target=first.info.target;
        if(group.stream){
            const indices=group.rounds.length<=5?group.rounds.map((_,n)=>n):[0,1,group.rounds.length-1];
            const entries=indices.map(n=>{
                const e=steps[group.rounds[n]];
                return {n,count:n+1,values:[readable(e.value,e,lang)]};
            });
            return {diff:[],roles:[],skipped:0,entries,before,after};
        }
        const id=owner.name==="<module>"?"g:"+owner.file:owner.id;
        const diff=changes(before,after).filter(d=>d.id===id && d.key!==target && d.next &&
            !first.info.bindings?.includes(d.key));
        const roles=new Map(), samples=new Set([0,group.rounds.length-1]);
        if(group.rounds.length<=4){group.rounds.forEach((_,n)=>samples.add(n));}
        let skipped=0, round=0;
        for(let index=group.start;index<=group.end;index++){
            if(index===group.starts[round+1]){round++;}
            const s=steps[index];
            if(frame(s)?.id!==owner.id){continue;}
            if(s.kind==="continue" && s.info.loop===group.line){skipped++;samples.add(round);}
            if(s.kind==="branch" && typeof s.info.taken==="boolean"){
                const key=s.line+" "+s.info.expr;
                if(!roles.has(key)){roles.set(key,{expr:s.info.expr,line:s.line,yes:0,no:0,rounds:[]});}
                const row=roles.get(key), field=s.info.taken?"yes":"no";
                if(!row[field]){row.rounds.push(round);}
                row[field]++;
            }
        }
        for(const row of roles.values()){
            if(row.yes && row.no){row.rounds.forEach(n=>samples.add(n));}
        }
        const entries=[...samples].slice(0,4).sort((a,b)=>a-b).map(n=>{
            const at=group.rounds[n], step=steps[at];
            const until=(group.starts[n+1]??(group.end+1))-1;
            const end=steps[until], state=end.stack.find(f=>f.id===owner.id), values=[];
            const current=frame(step);
            for(const d of diff.slice(0,2)){
                if(Object.hasOwn(state?.vars||{},d.key)){
                    const old=Object.hasOwn(current?.vars||{},d.key)?readable(current.vars[d.key],step,lang):undefined;
                    const now=readable(state.vars[d.key],end,lang);
                    values.push(d.key+(old===undefined?" = ":" · "+old+" → ")+now);
                }
            }
            let jumped=false, output="";
            for(let j=at;j<=until;j++){
                const s=steps[j];
                if(s.kind==="continue" && s.info.loop===group.line && frame(s)?.id===owner.id){jumped=true;}
                if(s.kind==="output" && output.length<80){output+=s.info.text??"";}
            }
            return {n,count:step.info.progress.count, variable:step.value?target+" = "+readable(step.value,step,lang):"",
                values,jumped,output:output.length>80?output.slice(0,79)+"…":output.trimEnd()};
        });
        return {diff,roles:[...roles.values()],skipped,entries,before,after};
    }
    root.PLVPath={compute,binding,rounds,op,collectionCalls};
    if(typeof module!=="undefined" && module.exports){module.exports=root.PLVPath;}
})(globalThis);
