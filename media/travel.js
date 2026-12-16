/* How a real project call fits into the surrounding code.
   Code is treated as text. No expression is executed to produce these views. */
(function(root){
    "use strict";
    const {frame}=root.PLVModel;
    function column(text,bytes){
        if(!Number.isInteger(bytes) || bytes<0){return;}
        let offset=0;
        for(const ch of text){
            if(!bytes){return offset;}
            const n=ch.codePointAt(0);
            bytes-=n<128?1:n<2048?2:n<65536?3:4;
            if(bytes<0){return;}
            offset+=ch.length;
        }
        if(!bytes){return offset;}
    }
    function snippet(lines,span){
        if(!Array.isArray(span) || span.length!==4 || !span.every(Number.isInteger)){return;}
        const [first,a,last,b]=span;
        if(first<=0 || last<first || last>lines.length){return;}
        const left=column(lines[first-1],a), right=column(lines[last-1],b);
        if(left===undefined || right===undefined || first===last && left>=right){return;}
        const head=lines[first-1], tail=lines[last-1];
        const prefix=head.slice(0,left).trimStart(), suffix=tail.slice(right).trimEnd();
        const active=first===last?head.slice(left,right):head.slice(left).trimEnd()+" … "+tail.slice(0,right).trimStart();
        // Keep the active expression visible even on generated or very long lines.
        return {before:prefix.length>68?"…"+prefix.slice(-64):prefix,
            active:active.length>132?active.slice(0,98)+"…"+active.slice(-30):active,
            after:suffix.length>68?suffix.slice(0,64)+"…":suffix,line:first,last};
    }
    function describe(trace,at,lang){
        const e=trace.steps[at], f=frame(e), caller=e?.stack.at(-2);
        if(!f || f.name==="<module>" || !["call","return"].includes(e.kind)){return;}
        const w=(de,en)=>lang==="de"?de:en, entering=e.kind==="call";
        const entry=entering?e:trace.steps[trace.callBounds.get(at)];
        const same=caller && entry?.stack.at(-2)?.id===caller.id && !e.info.indirect && !entry.info.indirect;
        const site=same?entry.info.invocation:undefined, activation=entry?.info.activation;
        const name=(f.name==="<lambda>"?w("die Lambda-Funktion","the lambda function"):f.name+"()");
        const target=site?.target?.length>46?site.target.slice(0,43)+"…":site?.target;
        const use=!entering && site?trace.returnUse(at):undefined;
        const code=site?snippet(trace.sourceLines(caller.file),site.at):undefined;
        let why;
        if(activation==="generator"){
            why=entering?w("Erst jetzt wird ein Wert angefordert. Deshalb beginnt der Generator hier zu arbeiten.",
                "An item is being requested now. This is when the generator starts running."):
                w("Dieser Generator ist fertig. Er liefert keine weiteren Einträge.","This generator is finished. It will yield no more items.");
        }else if(activation==="coroutine"){
            why=entering?w("Jetzt startet die asynchrone Aufgabe. Der frühere Aufruf hat sie vorbereitet.",
                "The asynchronous task starts now. The earlier call prepared it."):
                w("Die asynchrone Aufgabe ist fertig. Ihr Ergebnis steht jetzt bereit.","The asynchronous task is finished and its result is ready.");
        }else if(!site){
            if(e.info.indirect || entry?.info.indirect){
                why=w("Zwischen den sichtbaren Funktionen läuft Code außerhalb des Projekts.",
                    "Code outside the project runs between the visible functions.");
            }else if(f.name==="__init__"){
                why=entering?w("__init__ richtet ein Objekt ein und erhält es als ersten Parameter.",
                    "__init__ sets up an object and receives it as its first parameter."):
                    w("__init__ ist fertig. Bei einer Objekterzeugung ist der Wert des gesamten Aufrufs das Objekt.",
                    "__init__ is finished. For an object construction, the whole call yields the object.");
            }else if(entering && caller){
                why=w("Während Zeile "+caller.line+" läuft, startet "+name+". Die genaue Aufrufstelle ist nicht eindeutig.",
                    "While line "+caller.line+" is running, "+name+" starts. The exact call site is unclear.");
            }
        }else if(site.role==="callback"){
            why=entering?w(target+" braucht für diesen Eintrag einen Vergleichswert. Darum ruft Python "+name+" auf.",
                target+" needs a comparison key for this item. That is why Python calls "+name+"."):
                w(target+" verwendet diese Rückgabe als Vergleichswert für den Eintrag.",
                    target+" uses this return value as the comparison key for the item.");
        }else if(entering && site.recursive){
            why=w(name+" ruft sich selbst mit eigenen lokalen Werten auf. Der bisherige Aufruf wartet hier.",
                name+" calls itself with its own local values. The previous call waits here.");
        }else if(!entering && !use){
            why=w("Hier endet dieser Aufruf. Wie das Ergebnis weiterverwendet wird, ist noch nicht belegt.",
                "This call ends here. How the result is used has not yet been observed.");
        }else{
            const pair=(a,b,c,d)=>entering?w(a,b):w(c,d);
            switch(site.role){
                case "if":case "while":case "assert":{
                    why=pair("Für die "+site.role+"-Prüfung braucht Python zuerst das Ergebnis von "+name+".",
                        "The "+site.role+" test needs the result of "+name+" first.",
                        "Python setzt den Wert in die "+site.role+"-Bedingung ein.",
                        "Python uses this value in the "+site.role+" condition.");
                    const next=trace.steps[use?.next];
                    if(!entering && next?.kind==="branch"){
                        const negation=next.info.negated===site.expr?w("not kehrt den Wahrheitswert um. ","not reverses the truth value. "):"";
                        const block=next.info.suite==="elif"?"elif":"if";
                        why=negation+(next.info.taken?
                            w("Die Bedingung ist erfüllt. Python führt den "+block+"-Block aus.","The condition passes. Python runs the "+block+" block."):
                            next.info.alternative==="else"?w("Die Bedingung ist falsch. Python führt den else-Block aus.","The condition is false. Python runs the else block."):
                            next.info.alternative==="elif"?w("Die Bedingung ist falsch. Python prüft jetzt elif.","The condition is false. Python now checks elif."):
                            w("Die Bedingung ist falsch. Python überspringt den "+block+"-Block.","The condition is false. Python skips the "+block+" block."));
                    }else if(!entering && next?.kind==="iteration" && !next.info.target){
                        why=w("Die while-Bedingung ist erfüllt. Die nächste Runde beginnt.","The while condition passes. The next iteration starts.");
                    }else if(!entering && next?.kind==="loop_end" && next.info.reason==="false"){
                        why=w("Die while-Bedingung ist falsch. Die Schleife endet.","The while condition is false. The loop ends.");
                    }
                    break;
                }
                case "argument":why=pair("Bevor "+target+" starten kann, muss "+name+" einen Wert dafür liefern.",
                    "Before "+target+" can run, "+name+" must supply an argument.",
                    "Dieser Wert ist eine Eingabe für "+target+".","This value is an argument to "+target+".");break;
                case "method":why=pair("Python braucht zuerst den Wert, auf dem es ."+target+"() aufrufen soll.",
                    "Python needs the value on which to call ."+target+"() first.",
                    "Auf diesem Wert sucht Python nun die Methode ."+target+"().","Python now looks up ."+target+"() on this value.");break;
                case "assign":why=pair("Um den Wert für "+target+" zu bestimmen, führt Python zuerst "+name+" aus.",
                    "Python calls "+name+" to work out the value for "+target+".",
                    "Dieses Ergebnis fließt in den Wert für "+target+" ein.","This result contributes to the value for "+target+".");break;
                case "return":{
                    const outer=caller.name+"()";
                    why=pair(outer+" braucht für die Rückgabe zuerst das Ergebnis von "+name+".",
                        outer+" needs the result of "+name+" to form its own return value.",
                        outer+" gibt den Wert an den eigenen Aufrufer weiter.",outer+" passes the value back to its own caller.");
                    if(!entering && trace.steps[use?.next]?.info.expr!==site.expr){
                        why=w(outer+" verwendet das Ergebnis für die eigene Rückgabe.",outer+" uses this result in its own return value.");
                    }
                    const cmp=site.comparison;
                    if(cmp && entering){
                        why=w("Für den Vergleich mit "+cmp.other+" ruft "+outer+" jetzt "+name+" auf.",
                            outer+" calls "+name+" to get a value to compare with "+cmp.other+".");
                    }else if(cmp && use?.next>use?.result){
                        for(let j=use.result+1;j<use.next;j++){
                            const s=trace.steps[j],data=s.info;
                            if(frame(s)?.id!==caller.id || s.kind!=="compare" || data.expr!==cmp.expr ||
                                data.operands?.[cmp.slot]?.expr!==site.expr || data.operands[1-cmp.slot]?.expr!==cmp.other){continue;}
                            const label=v=>v.value!==undefined && v.value.length<=22 && v.value!=="…" ? v.value : v.expr;
                            const left=label(data.operands[cmp.slot]),right=label(data.operands[1-cmp.slot]);
                            const text=right===cmp.other?right:cmp.other+" ("+right+")";
                            why=w(outer+" vergleicht jetzt "+left+" mit "+text+".",outer+" now compares "+left+" with "+text+".");
                            break;
                        }
                    }
                    break;
                }
                case "for":why=pair("Die Schleife braucht zuerst eine Quelle für die Werte von "+target+".",
                    "The loop needs a source of values for "+target+" first.",
                    "Mit diesem Ergebnis bereitet Python die Schleife für "+target+" vor.","Python uses this result to set up the loop for "+target+".");break;
                case "calculation":why=pair("Die Rechnung wartet auf den Wert von "+name+".","The calculation waits for the value from "+name+".",
                    "Mit diesem Wert geht die Rechnung weiter.","The calculation continues with this value.");break;
                case "statement":why=pair("Diese Zeile ruft "+name+" auf. Danach geht es an dieser Stelle weiter.",
                    "This line calls "+name+". Execution will continue here afterwards.",
                    "Die Zeile verwendet den Rückgabewert nicht weiter.","This line discards the return value.");break;
                case "index":case "position":why=site.role==="index"?
                    w("Python braucht diesen Wert, um daraus etwas auszulesen.","Python needs this value to look something up in it."):
                    w("Dieses Ergebnis hilft zu bestimmen, welcher Eintrag gemeint ist.","This result helps determine which item to use.");break;
                case "format":why=w("Das Ergebnis wird für eine Stelle im Text gebraucht.","This result is needed to fill a place in the text.");break;
                case "filter":case "choice":why=w("Mit diesem Aufruf prüft Python, welchen Wert es übernehmen soll.",
                    "Python uses this call to decide which value to keep.");break;
                case "collection":why=w("Das Ergebnis wird beim Zusammenstellen der Einträge gebraucht.","The result is needed to build the collection.");break;
                case "match":why=w("Python braucht das Ergebnis, um nach einem passenden Fall zu suchen.","Python needs the result to look for a matching case.");break;
                case "callable":why=w("Dieser Aufruf soll die Funktion für den nächsten Aufruf liefern.","This call should provide the function for the next call.");break;
                case "with":why=w("Python bereitet mit dem Ergebnis den with-Block vor.","Python uses the result to prepare the with block.");break;
                case "yield":why=w("Das Ergebnis wird für den nächsten Wert des Generators gebraucht.","The result is needed for the generator’s next value.");break;
                default:why=pair("Hier startet "+name+". Die markierte Stelle wartet auf die Rückgabe.","This is where "+name+" starts. The highlighted expression waits for a return value.",
                    "Python setzt an der markierten Stelle fort.","Python continues at the highlighted expression.");
            }
        }
        return {code,why,site,use,entering,activation};
    }
    root.PLVTravel={column,snippet,describe};
    if(typeof module!=="undefined" && module.exports){module.exports=root.PLVTravel;}
})(globalThis);
