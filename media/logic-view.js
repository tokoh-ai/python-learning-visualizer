/* An optional, read-only view over one recording. All navigation is local. */
(function(root){
    "use strict";
    const {basename,frame}=root.PLVModel;
    function install({$,add,button,icon,pause,say,t,lineLabel,jump}){
        const dialog=$("logicDialog"), trigger=$("logicButton"), text=root.PLVLogicText;
        let trace,lang,report,stale,selected=0,mode="hints";
        const direct=new Map(), grouped=new Map(), lines=new Map();
        const openStep=at=>{
            if(!Number.isInteger(at) || !trace.steps[at]){return;}
            dialog.close();jump(at);
        };
        function field(parent,id,title){
            const label=add(parent,"label","logicField");
            add(label,"span","",title);
            label.htmlFor=id;
            return label;
        }
        function choice(parent,id,title,options,initial){
            const node=add(field(parent,id,title),"select");
            node.id=id;
            for(const [key,caption] of options){add(node,"option","",caption).value=key;}
            if(initial!==undefined){node.value=initial;}
            return node;
        }
        function input(parent,id,title,type){
            const el=add(field(parent,id,title),"input");
            el.id=id;el.type=type;el.autocomplete="off";el.spellcheck=false;
            return el;
        }
        const amount=(parent,id,title,n,min=0)=>{
            const el=input(parent,id,title,"number");
            el.min=min;el.max=1000000;el.step=1;el.required=true;el.value=n;
            return el;
        };
        function prepareExpectation(row){
            const fn=row?.rule==="retry"?report.functions.findIndex(x=>x.file===row.file && x.name===row.data.fn &&
                x.calls.some(i=>frame(trace.steps[i]).id===frame(trace.steps[row.at]).id)):-1;
            // Count all entries up to this particular unused answer. The first
            // invocation from another test must not satisfy a missing retry.
            const minimum=fn<0?1:report.functions[fn].calls.filter(i=>i<row.at).length+1;
            expectation(fn,minimum);
        }
        function expectation(preferred,minimum){
            const box=$("expectation");box.replaceChildren();
            const kinds=[];
            if(report.functions.length){kinds.push(["calls",say("Aufrufe einer Funktion","Function calls")]);}
            kinds.push(["inputs",say("Anzahl der Eingaben","Number of input requests")]);
            if(report.values.length){kinds.push(["value",say("Wert einer Variablen am Ende","Final value of a variable")]);}
            if(report.lists.some(v=>v.comparable)){kinds.push(["contains",say("Eintrag in einer Liste am Ende","Item in a list at the end")]);}
            if(report.lists.length){kinds.push(["length",say("Länge einer Liste am Ende","List length at the end")]);}
            kinds.push(["line",say("Bestimmte Zeile erreicht","Reached a line")],["output",say("Text in der Ausgabe","Text in output")] );
            const form=add(box,"form","expectForm");
            const kind=choice(form,"expectKind",say("Was möchtest du prüfen?","What do you want to check?"),kinds);
            const fields=add(form,"div","expectFields");
            const submit=add(form,"button","primary expectSubmit",say("Mit dem Lauf vergleichen","Compare with the run"));
            submit.type="submit";
            const result=add(box,"div","expectResult");result.id="expectResult";result.hidden=true;
            result.setAttribute("role","status");
            const clear=()=>{result.hidden=true;result.replaceChildren();};
            const reveal=()=>{
                // In a short editor the new verdict may start below the fold.
                // Scroll only the dialog, leaving the code and keyboard focus in place.
                const panel=$("logicContent"), bounds=panel.getBoundingClientRect();
                const shown=result.getBoundingClientRect();
                const top=shown.top-bounds.top-10, bottom=shown.bottom-bounds.bottom+10;
                if(top<0 || bottom>0){panel.scrollTop+=Math.min(top,Math.max(0,bottom));}
            };
            function expectedValue(target){
                const pair=add(fields,"div","expectPair");
                const type=choice(pair,"expectType",say("Erwarteter Typ","Expected type"),[
                    ["int",say("Ganzzahl","Integer")+" · int"],["str",say("Text","Text")+" · str"],
                    ["float",say("Kommazahl","Decimal")+" · float"],["bool",say("Wahrheitswert","Boolean")+" · bool"],
                    ["NoneType","None"]]);
                const edit=()=>{
                    if(pair.lastElementChild!==type.parentElement){pair.lastElementChild.remove();}
                    const title=say("Erwarteter Wert","Expected value");
                    if(type.value==="bool" || type.value==="NoneType"){
                        const vals=type.value==="bool"?["True","False"]:["None"];
                        choice(pair,"expectValue",title,vals.map(v=>[v,v]));
                    }else{
                        const el=input(pair,"expectValue",title,"text");
                        el.maxLength=400;el.required=type.value!=="str";
                        el.placeholder=type.value==="str"?say("ohne Anführungszeichen","without quotes"):type.value==="int"?"2":"3.14";
                    }
                    clear();
                };
                target.onchange=()=>{
                    const row=kind.value==="contains"?report.lists[target.value]:report.values[target.value];
                    type.value=row.type||"int";edit();
                };
                type.onchange=edit;target.onchange();
                add(fields,"p","logicSub",say("Typ und Wert müssen passen. Die Zahl 2 und der Text „2“ zählen getrennt. Das gilt auch für True und 1, obwohl True == 1 gilt.",
                    "Both type and value must match. The integer 2 and text “2” are separate, as are True and 1, even though True == 1."));
            }
            function options(){
                fields.replaceChildren();clear();
                if(kind.value==="calls"){
                    choice(fields,"expectFn",say("Funktion","Function"),
                        report.functions.map((fn,i)=>[i,fn.name+"() · "+basename(fn.file)+" · "+lineLabel(fn.line)]),
                        preferred>=0?preferred:0);
                }else if(kind.value==="length" || kind.value==="contains"){
                    const list=choice(fields,"expectList",say("Liste im Hauptprogramm","List in the main program"),
                        report.lists.flatMap((v,i)=>kind.value==="length" || v.comparable?[[i,v.name]]:[]));
                    if(kind.value==="contains"){
                        choice(fields,"expectOp",say("Die Liste soll den Wert","The list should"),[
                            ["in",say("enthalten","contain the value")],["out",say("nicht enthalten","not contain the value")]]);
                        expectedValue(list);return;
                    }
                }else if(kind.value==="value"){
                    const variable=choice(fields,"expectVariable",say("Variable im Hauptprogramm","Variable in the main program"),
                        report.values.map((v,i)=>[i,v.name]));
                    expectedValue(variable);return;
                }
                if(["calls","inputs","length"].includes(kind.value)){
                    const pair=add(fields,"div","expectPair");
                    const matching=kind.value==="calls" && preferred>=0;
                    choice(pair,"expectOp",say("Ich erwarte","I expect"),[
                        ["eq",say("genau","exactly")],["min",say("mindestens","at least")],["max",say("höchstens","at most")]],matching?"min":"eq");
                    const unit={calls:say("Aufrufe","Calls"),inputs:say("Fragen mit input()","Calls to input()"),length:say("Einträge","Items")};
                    amount(pair,"expectN",unit[kind.value],matching?minimum:1);
                    if(kind.value==="calls"){
                        add(fields,"p","logicSub",say("Die Zahl umfasst alle Aufrufe dieser Funktion im Lauf. Klicke auf einen Aufruf, um seine Argumente anzusehen.",
                            "This counts every call to the function in the recording. Select a call to inspect its arguments."));
                        $("expectFn").onchange=()=>{
                            const retry=Number($("expectFn").value)===preferred;
                            $("expectN").value=retry?minimum:1;
                            $("expectOp").value=retry?"min":"eq";
                            clear();
                        };
                    }
                }else if(kind.value==="line"){
                    choice(fields,"expectFile",say("Datei","File"),Array.from(trace.sources.keys(),file=>[file,basename(file)]));
                    amount(fields,"expectLine",t("line"),trace.current?.line||1,1);
                    add(fields,"p","logicSub",say("Geprüft wird, ob Python den Beginn der Zeile gemeldet hat. In einer Zeile können mehrere Anweisungen stehen.",
                        "This checks whether Python reported reaching the line. A line may contain multiple statements."));
                }else{
                    const query=input(fields,"expectText",say("Dieser Text soll vorkommen","I expect this text"),"text");
                    query.maxLength=200;query.required=true;
                    add(fields,"p","logicSub",say("Groß- und Kleinschreibung zählen. Fragen von input() und die Eingabe selbst werden ausgelassen.",
                        "Case matters. The check excludes input() prompts and the input echo."));
                }
            }
            kind.onchange=options;form.oninput=clear;options();
            form.onsubmit=event=>{
                event.preventDefault();
                const spec={kind:kind.value,fn:Number($("expectFn")?.value),list:Number($("expectList")?.value),
                    variable:Number($("expectVariable")?.value),type:$("expectType")?.value,expected:$("expectValue")?.value,
                    n:$("expectN")?.valueAsNumber,op:$("expectOp")?.value,line:$("expectLine")?.valueAsNumber,
                    file:$("expectFile")?.value,text:$("expectText")?.value};
                const verdict=root.PLVLogic.verify(trace,report,spec);
                result.replaceChildren();result.hidden=false;
                const unknown=verdict.met===null;
                result.className="expectResult "+(!verdict.valid || unknown?"incomplete":verdict.met?"matches":"different");
                if(!verdict.valid){
                    add(result,"p","",spec.type?say("Prüfe den Wert und den ausgewählten Typ. Für eine ganze Zahl gib zum Beispiel 2 ein.",
                        "Check the value and selected type. For example, enter 2 for an integer."):
                        say("Prüfe deine Angabe. Wähle eine Zeile in der Datei oder gib einen Suchtext ein.",
                        "Check your entry. Choose a line in the file or enter text to look for."));
                    reveal();return;
                }
                const conclusion=unknown?say("Ergebnis offen","Inconclusive"):
                    verdict.met?say("Deine Erwartung trifft zu","Your expectation matches"):
                    say("Der Lauf weicht von deiner Erwartung ab","The run differs from your expectation");
                add(result,"h4","",conclusion);
                if(verdict.count!==undefined){
                    const values=add(result,"div","expectValues");
                    const wanted=add(values,"div");
                    add(wanted,"span","",say("Erwartet","Expected"));
                    add(wanted,"strong","",$("expectOp").selectedOptions[0].textContent+" "+spec.n);
                    icon(add(values,"span","arrow"),"next");
                    const seen=add(values,"div");
                    add(seen,"span","",unknown?say("Bisher gesehen","Observed so far"):say("Beobachtet","Observed"));
                    add(seen,"strong","",String(verdict.count));
                }
                const places=verdict.places;
                if(unknown){
                    add(result,"p","",say("Der Lauf oder die Aufzeichnung ist unvollständig. Eine abschließende Aussage wäre unsicher.",
                        "The run or recording is incomplete. A final judgment would be unreliable."));
                }else if(spec.kind==="contains"){
                    add(result,"p","",say("Treffer mit diesem Typ und Wert in ","Matches for this type and value in ")+
                        report.lists[spec.list].name+" · "+verdict.hits);
                }else if(spec.kind==="value"){
                    const actual=add(result,"p","logicActual",say("Am Ende steht in ","Final value of ")+report.values[spec.variable].name+" · ");
                    add(actual,"code","",verdict.observed);
                    add(actual,"span","muted"," ("+verdict.type+")");
                }else if(spec.kind==="output"){
                    add(result,"p","",verdict.met?say("Der Text kommt in der Ausgabe vor.","The text appears in the output."):
                        say("Der Text fehlt in der aufgezeichneten Ausgabe.","The text was not found in the recorded output."));
                }else if(spec.kind==="line"){
                    add(result,"p","",lineLabel(spec.line)+(verdict.met?say(" wurde erreicht."," was reached."):say(" wurde in diesem Lauf nicht gemeldet."," was not reported during this run.")));
                }
                if(places.length){
                    const links=add(result,"div","expectLinks");
                    const visible=places.length>4?[0,1,places.length-1]:places.map((_,i)=>i);
                    for(const n of visible){
                        if(n>1 && places.length>4){add(links,"span","muted","…");}
                        const prefix=spec.kind==="calls"?say("Aufruf ","Call ")+(n+1):spec.kind==="inputs"?say("Frage ","Prompt ")+(n+1):
                            spec.kind==="value" && n!==places.length-1?say("Zur Zuweisung","To the assignment"):
                            ["contains","value","length"].includes(spec.kind)?say("Programmende","Program end"):lineLabel(trace.steps[places[n]].line);
                        button(links,prefix+" →",()=>openStep(places[n]),"logicLink");
                    }
                }else if(spec.kind==="calls" && report.functions[spec.fn]?.defined!==undefined){
                    button(result,say("Zur Definition","Go to definition")+" →",()=>openStep(report.functions[spec.fn].defined),"logicLink");
                }
                reveal();
            };
        }
        function route(parent,row){
            const list=add(parent,"ol","logicPath");
            let previous;
            for(const link of row.links){
                const jumpable=link.at!==undefined, entry=add(list,"li",jumpable?"":"notRun");
                const item=jumpable?button(entry,"",()=>openStep(link.at),"logicPathItem"):add(entry,"div","logicPathItem");
                const loc=link.file!==row.file?basename(link.file)+" · ":"";
                add(item,"span","logicLine",loc+lineLabel(link.line));
                const words=add(item,"div","logicPathWords");
                let title=text.role(link.role,lang);
                if(link.role==="tested" && trace.steps[link.at]?.kind==="branch"){
                    title=trace.steps[link.at].info.taken?say("Bedingung erfüllt","Condition met"):
                        say("Bedingung nicht erfüllt","Condition not met");
                }
                if(link.role==="ends"){
                    const f=frame(trace.steps[link.at]);
                    title=f && f.name!=="<module>"?f.name+"()"+say(" endet"," ends"):say("Hauptprogramm endet","Main program ends");
                }
                add(words,"strong","",title);
                if(!lines.has(link.file)){
                    lines.set(link.file,trace.sources.get(link.file)?.source.split(/\r\n|\n|\r/)||[]);
                }
                const original=lines.get(link.file)[link.line-1]?.trim();
                if(!row.data.sensitive && original && previous!==original && !["ends","ends-none"].includes(link.role)){
                    add(words,"code","",original.length<=122?original:original.slice(0,120)+"…");
                }
                previous=original;
                if(jumpable){
                    icon(add(item,"span","logicGo"),"next");
                    item.title=say("Diesen Schritt anzeigen","Show this step");
                }else{add(item,"small","muted",say("Im Code","Source"));}
            }
        }
        function showHint(){
            const card=$("logicFinding"), count=report.findings.length;
            card.replaceChildren();
            $("logicBasis").parentElement.hidden=!count;
            if(!count){
                add(card,"h3","",report.complete?say("Kein passender Hinweis gefunden","No matching hint found"):
                    say("Kein Hinweis für diesen Teil des Laufs","No hint for this part of the run"));
                add(card,"p","",say("Die Prüfung kennt einige häufige Muster. Ob das Ergebnis zu deiner Aufgabe passt, kannst du mit einer eigenen Erwartung testen.",
                    "The check knows some common patterns. Test your own expectation to see whether the result fits your task."));
                button(card,say("Eigene Erwartung prüfen","Check your expectation"),()=>switchTo("expect"),"logicLink");
                return;
            }
            const row=report.findings[selected], words=text.describe(row,lang);
            $("logicPaging").hidden=count<2;
            $("logicIndex").textContent=(selected+1)+" / "+count;
            $("logicPrev").disabled=selected===0;
            $("logicNext").disabled=selected>=count-1;
            $("logicFile").textContent=basename(row.file);
            $("logicBasis").className=row.basis;
            $("logicBasis").textContent=row.basis==="code"?say("Im Code gefunden","Found in the code"):say("Im Lauf beobachtet","Observed in this run");
            add(card,"h3","",words.title);add(card,"p","logicFact",words.fact);
            route(card,row);
            const tip=add(card,"div","logicTip");
            add(tip,"strong","",say("Was war dein Ziel?","What was your goal?"));
            add(tip,"p","",words.tip);
            if(words.example){
                const box=add(tip,"div","logicExample");
                add(box,"small","",say("Mögliche Zeile","Possible line"));
                add(box,"code","",words.example);
            }
            const actions=add(card,"div","logicActions");
            button(actions,say("Zu Zeile ","Go to line ")+row.line,()=>openStep(row.at),"primary");
            if(row.rule==="retry"){
                button(actions,say("Aufrufe prüfen","Check calls"),()=>{
                    prepareExpectation(row);switchTo("expect");
                },"logicLink");
            }
        }

        function switchTo(which){
            mode=which;
            const hints=which==="hints";
            $("logicHints").setAttribute("aria-pressed",String(hints));
            $("logicExpect").setAttribute("aria-pressed",String(!hints));
            $("logicInsights").hidden=!hints;
            $("logicCheck").hidden=hints;
            if(hints){showHint();}
            else if(!$("expectation").firstElementChild){
                prepareExpectation(report.findings[selected]);
            }
            $("logicContent").scrollTop=0;
        }
        function open(which,index){
            if(!report){return;}
            pause();
            if(Number.isInteger(index)){selected=index;}
            switchTo(which);
            dialog.showModal();
            $(which==="expect"?"logicExpect":"logicHints").focus({preventScroll:true});
        }
        function browse(step){
            selected=Math.max(0,Math.min(report.findings.length-1,selected+step));
            showHint();$("logicContent").scrollTop=0;
            if(document.activeElement===document.body || dialog.querySelector("#logicPaging button:disabled:focus")){
                $(step>0?"logicPrev":"logicNext").focus();
            }
        }
        trigger.onclick=()=>open("hints");
        $("logicClose").onclick=()=>dialog.close();
        $("logicHints").onclick=()=>switchTo("hints");
        $("logicExpect").onclick=()=>switchTo("expect");
        $("logicNext").onclick=()=>browse(1);
        $("logicPrev").onclick=()=>browse(-1);
        dialog.addEventListener("keydown",ev=>{
            if(mode!=="hints" || ev.ctrlKey || ev.metaKey || ev.altKey){return;}
            if(["ArrowLeft","ArrowRight"].includes(ev.key) && report?.findings.length>1){
                ev.preventDefault();browse(ev.key==="ArrowLeft"?-1:1);
            }
        });
        function update(next,locale,changed){
            const refresh=next!==trace || lang!==locale || stale!==changed;
            if(next!==trace){
                if(dialog.open){dialog.close();}
                trace=next;selected=0;report=undefined;direct.clear();grouped.clear();lines.clear();
                $("expectation").replaceChildren();$("logicFinding").replaceChildren();
                $("logicCount").hidden=true;$("logicCount").textContent="";
            }
            if(lang!==locale){$("expectation").replaceChildren();}
            lang=locale;stale=changed;
            trigger.disabled=!trace.done || !trace.steps.length || !trace.sources.size;
            trigger.title=trigger.disabled?say("Nach dem Lauf verfügbar","Available after the run"):
                say("Hinweise ansehen oder eine eigene Erwartung prüfen","Review hints or test an expectation");
            if(trigger.disabled || !refresh && report){return;}
            if(!report){
                try{report=root.PLVLogic.review(trace);}
                catch{
                    // Optional analysis must not make the rest of the replay unusable.
                    report={findings:[],complete:false,limited:true,functions:[],inputs:[],lists:[],values:[],more:0};
                }
                report.findings.forEach((finding,index)=>{
                    direct.set(finding.at,index);
                    const end=trace.lessonEndingAtOrAfter(finding.at), step=trace.steps[end];
                    if(!grouped.has(end) && step?.line===finding.line && step?.file===finding.file){grouped.set(end,index);}
                });
            }
            const n=report.findings.length;
            $("logicCount").hidden=n===0;
            $("logicCount").textContent=n+(report.more?"+":"");
            $("logicTotal").textContent=n?" · "+n:"";
            const notices=[];
            if(stale){notices.push(t("stale"));}
            if(!report.complete){notices.push(say("Der Lauf ist unvollständig. Die Hinweise gelten für den aufgezeichneten Teil.",
                "This run is incomplete. Hints cover only the recorded part."));}
            if(report.limited){notices.push(say("Ein Teil des Codes oder der Werte konnte nicht geprüft werden.",
                "Some code or values could not be checked."));}
            if(report.more){notices.push(say("Gezeigt werden die ersten 40 Hinweise.","Showing the first 40 hints."));}
            $("logicNotice").hidden=!notices.length;$("logicNotice").textContent=notices.join(" ");
            if(dialog.open){switchTo(mode);}
        }
        function decorate(parent,guided){
            if(!report?.findings.length){return;}
            const last=trace.at===trace.steps.length-1 && trace.done?.reason==="ok";
            const at=direct.get(trace.at)??(guided?grouped.get(trace.at):undefined)??(last?0:undefined);
            if(at===undefined){return;}
            const row=report.findings[at];
            const desc=text.describe(row,lang);
            const el=button(parent,"",()=>open("hints",at),"logicCue");
            icon(add(el,"span"),"logic");
            add(el,"span","",desc.title);
            icon(add(el,"span"),"next");
            el.title=t("logic")+" · "+lineLabel(row.line);
            el.setAttribute("aria-haspopup","dialog");
            const before=parent.querySelector(":scope > .pictureDetails");
            if(before){before.before(el);}
        }
        return {update,decorate};
    }
    root.PLVLogicView={install};
})(globalThis);
