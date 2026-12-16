/* Local explanations. Each rule reads the selected snapshot and its recorded context. */
(function (root) {
    "use strict";
    const { frame, value, basename, changes, baseline } = root.PLVModel;

    function evidenceFor(steps, at) {
        const e = steps[at];
        if (!["assign","branch","iteration","loop_end","return","return_expr"].includes(e?.kind) || !Number.isInteger(e.info.start)) { return []; }
        return steps.slice(e.info.start, e.info.expressionEnd??at).filter(s => frame(s)?.id === frame(e)?.id &&
            (["calc","compare","result","access","collection","format_text","await_result"].includes(s.kind) ||
            s.kind === "value" && ["Name","Attribute"].includes(s.info.sourceKind)));
    }

    function readable(v, event, lang) {
        if (!v) { return "…"; }
        const obj=event.heap[v.ref];
        if (!obj) {
            if(v.type==="bool"){return v.value+" ("+(lang==="de" ? (v.value==="True"?"ja":"nein") : (v.value==="True"?"yes":"no"))+")";}
            return value(v);
        }
        const mapping=obj.type==="dict" || obj.frozenMapping;
        const values=obj.items.slice(0,4).map(([k,x])=>mapping?value(k)+": "+value(x):value(x));
        if(obj.cut || obj.items.length>4){values.push("…");}
        if(obj.type==="list"){return "["+values.join(", ")+"]";}
        if(obj.type==="tuple"){return "("+values.join(", ")+(values.length===1?",":"")+")";}
        if(["set","frozenset"].includes(obj.type)){
            const items=values.length?"{"+values.join(", ")+"}":"set()";
            return obj.type==="set"?items:"frozenset("+items+")";
        }
        if(obj.type==="dict"){return "{"+values.join(", ")+"}";}
        if(obj.frozenMapping){return "frozendict({"+values.join(", ")+"})";}
        return obj.type;
    }

    function explain(steps, at, lang) {
        const e = steps[at], i = e.info, f = frame(e), caller = e.stack.at(-2);
        const words = (de,en) => lang === "de" ? de : en;
        const scope = row => !row || row.name === "<module>" ? words("Hauptprogramm","main program") : row.name+"()";
        const v = readable(e.value,e,lang), result = e.value ? v : words("einen Wert","a value");
        const line = words("Zeile ","line ") + e.line;
        if (i.omitted) { return words("Für diesen Schritt wurde nur der Ort aufgezeichnet.","Only the location was recorded for this step."); }
        switch (e.kind) {
            case "define": {
                if(i.generator){return words("Ein Aufruf von "+i.name+" liefert einen Generator. Beim Anfordern des nächsten Werts läuft sein Code bis zum nächsten yield oder bis zum Ende.",
                    "Calling "+i.name+" returns a generator. Asking for an item runs its code up to the next yield or the end.");}
                if(i.asynchronous){return words("Python merkt sich "+i.name+". Ein Aufruf bereitet die Ausführung vor. Der Funktionskörper läuft, wenn die asynchrone Arbeit gestartet oder ein Wert angefordert wird.",
                    "Python defines "+i.name+". Calling it prepares the work. The body runs when the asynchronous work is started or a value is requested.");}
                const params=(i.parameters||[]).join(", ");
                let opening="";
                if(i.action==="Return"){opening=words(" Beim Aufruf liefert sie das Ergebnis von "+i.expression+" zurück."," When called, it returns the result of "+i.expression+".");}
                if(i.action==="If" || i.action==="While"){opening=words(" Im Funktionscode steht zuerst die Prüfung „"+i.expression+"“."," Its body starts by checking “"+i.expression+"”.");}
                if(i.action==="For"){opening=words(" Im Funktionscode durchläuft "+i.target+" die Werte aus "+i.expression+"."," Its body loops over "+i.expression+" using "+i.target+".");}
                return words("Python legt die Funktion "+i.name+" an. Die eingerückten Zeilen gehören zu ihr und laufen erst bei einem Aufruf."+
                    (params?" Die Werte für "+params+" bekommt sie beim Aufruf.":""),
                    "Python defines "+i.name+". Its indented lines run when it is called."+
                    (params?" The call supplies values for "+params+".":""))+opening;
            }
            case "import":
                if(i.lazy){return words("Mit „"+i.expr+"“ bereitet Python den Import vor. Beim ersten Verwenden des Namens löst Python ihn auf.",
                    "With “"+i.expr+"”, Python prepares the import. Python resolves the name when it is first used.");}
                return words("Python hat „"+i.expr+"“ ausgeführt. Die importierten Namen stehen jetzt für die folgenden Zeilen bereit.",
                "Python completed “"+i.expr+"”. The imported names are now available to the following lines.");
            case "handled":
                if(i.groupPart){return words("Dieser except*-Block behandelt den Teil der Fehlergruppe, der zu "+i.expr+" passt. Übrige Fehler können an andere Blöcke weitergehen.",
                    "This except* block handles the part of the exception group matching "+i.expr+". Other errors can continue to other handlers.");}
                return words("Python hat einen passenden except-Block gefunden. Es bearbeitet den Fehler jetzt in diesem Block.",
                "Python found a matching except block. It now handles the error in that block.");
            case "module": return words("Python beginnt, "+basename(e.file)+" von oben zu lesen.","Python starts reading "+basename(e.file)+" from the top.");
            case "assign": {
                const bindings = (i.names || []).filter(k => Object.hasOwn(f?.vars || {}, k));
                if (bindings.length) {
                    if(bindings.length===1 && f){
                        const key=bindings[0], before=baseline(steps,at), previous=before?.stack.find(row=>row.id===f.id);
                        const isNew=previous && !previous.cut && !before.cut && !Object.hasOwn(previous.vars,key);
                        const binding=f.vars[key];
                        if(i.rhsKind==="Name" && i.rhs && !i.op){
                            const read=evidenceFor(steps,at).findLast(s=>s.kind==="value" && s.info.expr===i.rhs);
                            if(read && binding.ref && i.rhs!==key && read.value?.ref===binding.ref){
                                return words("Python liest "+i.rhs+" und "+(isNew?"legt die Variable "+key+" an":"bindet "+key+" an das gelesene Objekt")+
                                    ". Beide Namen führen zum selben Objekt. Änderst du seinen Inhalt, siehst du die Änderung über beide Namen.",
                                    "Python reads "+i.rhs+(isNew?" and creates the name ":" and reassigns ")+key+". Both names now refer to the same object.");
                            }
                            if(read && !binding.ref && i.rhs!==key){
                                return words("Python liest "+readable(read.value,read,lang)+ " aus "+i.rhs+" und weist diesen Wert "+key+" zu. Eine spätere Zuweisung an "+i.rhs+" lässt "+key+" unverändert.",
                                    "Python reads "+readable(read.value,read,lang)+" from "+i.rhs+" and assigns that value to "+key+". Reassigning "+i.rhs+" later leaves "+key+" unchanged.");
                            }
                        }
                        if(isNew){
                            return words("Python legt die Variable "+key+" mit dem Wert "+readable(binding,e,lang)+" an.",
                                "Python creates the name "+key+" and assigns it "+readable(binding,e,lang)+".");
                        }
                        const old=Object.hasOwn(previous?.vars||{},key)?previous.vars[key]:undefined;
                        if(old?.value!==undefined && f.vars[key].value!==undefined && old.value!==f.vars[key].value){
                            return words(key+" hatte den Wert "+old.value+". Jetzt hat "+key+" den Wert "+f.vars[key].value+".",
                                key+" was "+old.value+". Now "+key+" is "+f.vars[key].value+".");
                        }
                    }
                    const assignments = bindings.map(k => k + " = " + readable(f.vars[k],e,lang)).join(", ");
                    return words("Nach dieser Zeile gilt "+assignments+".","After this line, "+assignments+".");
                }
                return words("Python trägt den Wert von "+(i.rhs||"der rechten Seite")+" bei "+i.expr+" ein.","Python assigned a value to "+i.expr+".");
            }
            case "delete": return words("Python hat "+i.expr+" mit del entfernt.","Python removed "+i.expr+" with del.");
            case "call": {
                const args=(f?.args||[]).filter(k=>Object.hasOwn(f.vars,k)).map(k=>k+" = "+readable(f.vars[k],e,lang));
                const parameters=args.length && args.length<=3 ? words(" Beim Start gilt "," It starts with ")+args.slice(0,4).join(", ")+(args.length>4?", …":"")+".":"";
                if (!caller || i.indirect) { return words("Python beginnt den Aufruf von ","Python starts the call to ")+scope(f)+"."+parameters; }
                return words("Hier beginnt "+scope(f)+". Der Aufruf steht in Zeile "+caller.line+" ("+scope(caller)+").",
                    "Here "+scope(f)+" begins. It was called from "+scope(caller)+" on line "+caller.line+".")+parameters;
            }
            case "branch": {
                if (typeof i.taken !== "boolean") { break; }
                const evidence = evidenceFor(steps,at);
                const cmp = evidence.at(-1);
                const [left,right] = cmp?.info.operands || [];
                const mod = evidence.findLast(s => s.kind === "calc" && s.info.op === "Mod" && s.info.expr === left?.expr);
                const [a,b] = mod?.info.operands || [];
                if (cmp?.kind === "compare" && cmp.info.expr === i.expr && cmp.info.op === "Eq" &&
                    right?.type === "int" && right.value === "0" && a?.type === "int" && b?.type === "int" &&
                    mod.value?.value === left?.value) {
                    return words("Lässt sich "+a.value+" ohne Rest durch "+b.value+" teilen? "+(i.taken?"Ja":"Nein")+
                        ", der Rest ist "+mod.value.value+".","Is "+a.value+" divisible by "+b.value+"? "+(i.taken?"Yes":"No")+
                        ", the remainder is "+mod.value.value+".");
                }
                const descriptions = {Eq:["gleich","equal to"],NotEq:["ungleich","different from"],Gt:["größer als","greater than"],
                    Lt:["kleiner als","less than"],GtE:["größer oder gleich","greater than or equal to"],LtE:["kleiner oder gleich","less than or equal to"]};
                const relation=cmp?.kind==="compare" && cmp.info.expr===i.expr && descriptions[cmp.info.op];
                if(relation && left?.value!==undefined && right?.value!==undefined && cmp.value?.type==="bool"){
                    return words("Ist "+left.value+" "+relation[0]+" "+right.value+"? "+(i.taken?"Ja.":"Nein."),
                        "Is "+left.value+" "+relation[1]+" "+right.value+"? "+(i.taken?"Yes.":"No."));
                }
                if (i.taken) { return words("Die Prüfung „"+i.expr+"“ ergibt Ja. Python führt die zugehörigen Zeilen aus.",
                    "The check “"+i.expr+"” passes. Python runs its block."); }
                const next = i.alternative === "elif" ? words("Als Nächstes prüft Python die nächste Bedingung.","Python checks the next condition.") :
                    i.alternative === "else" ? words("Python nimmt den else-Zweig.","Python takes the else branch.") :
                    words("Python geht hinter dem Block weiter.","Python continues past the block.");
                return words("Die Prüfung „"+i.expr+"“ ergibt Nein. ","The check “"+i.expr+"” is false. ")+next;
            }
            case "loop_start":
                return i.progress?.total === 0 ? words("Der Bereich ist leer. Es gibt keinen Wert für einen Durchlauf.","The range is empty. There is no value for an iteration.") :
                    i.target ? words("Python beginnt die Schleife. In jedem Durchlauf bekommt "+i.target+" den nächsten Wert aus "+i.expr+".",
                        "Python starts the loop. Each time through, "+i.target+" takes the next value from "+i.expr+".") :
                    words("Python prüft vor jedem Durchlauf „"+i.expr+"“.","Before each iteration Python checks “"+i.expr+"”.");
            case "iteration": {
                const n=i.progress?.count;
                const current = i.target && e.value ? words(" Jetzt gilt "," Now ")+i.target+" = "+v+"." : "";
                return words("Der Schleifenblock läuft"+(n?" zum "+n+". Mal":"")+".",
                    "Python enters the loop body"+(n?" for iteration "+n:"")+".")+current;
            }
            case "loop_end":
                if (i.reason === "break") { return words("break hat diese Schleife vorzeitig beendet.","break ended this loop early."); }
                if (i.reason === "false") { return words("Die Bedingung „"+i.expr+"“ ist falsch. Diese Schleife ist zu Ende.","The condition “"+i.expr+"” is false. This loop is finished."); }
                return words("Es gibt keinen weiteren Wert aus "+i.expr+". Diese Schleife ist zu Ende.",
                    "There are no more values from "+i.expr+". This loop is finished.");
            case "return":
                if (f?.name === "<module>") { return words("Python hat das Ende von "+basename(e.file)+" erreicht.","Python reached the end of "+basename(e.file)+"."); }
                return words(scope(f)+" endet und gibt "+result+" zurück.",scope(f)+" finishes and returns "+result+".")+
                    (caller && !i.indirect ? words(" Den Wert erhält die Aufrufstelle in Zeile "," The value goes back to the call on line ")+caller.line+" ("+scope(caller)+").":"")+
                    (f?.loops?.length ? words(" Damit enden auch die Schleifen, die in diesem Aufruf noch liefen."," This also ends any loops still running in this call."):"");
            case "break": return words("Python erreicht break und soll die innerste Schleife verlassen.","Python reaches break and is asked to leave the innermost loop.");
            case "continue": return words("Python erreicht continue und soll mit der nächsten Schleifenprüfung weitermachen.","Python reaches continue and is asked to go to the next loop check.");
            case "input": return words("Hier hat Python nach einer Eingabe gefragt. Die Frage gehört zu diesem aufgezeichneten Schritt.",
                "Here Python asked for input. This is the question at this point in the recording.");
            case "answer": return words("Python hat die Antwort "+result+" als Text erhalten.","Python received the answer "+result+" as text.");
            case "output": return words("Python hat Text in die Programmausgabe geschrieben.","Python wrote text to the program output.");
            case "result": {
                const modified = changes(steps[at-1],e).filter(d => d.mutation).map(d => d.key);
                if (modified.length) {return words("Nach "+i.expr+" hat sich der Inhalt bei "+modified.join(", ")+" geändert.",
                    "After "+i.expr+" the contents visible through "+modified.join(", ")+" changed.");}
                return words("Der Aufruf "+i.expr+" liefert "+result+".","The call "+i.expr+" gives "+result+".");
            }
            case "format_text": return words("Python hat die Ausdrücke in den geschweiften Klammern formatiert und in den Text eingesetzt. Heraus kommt "+v+".",
                "Python formats the expressions in braces and inserts them into the text, producing "+v+".");
            case "collection": return words("Python hat "+i.expr+" ausgewertet. Das Ergebnis ist "+v+".","Python evaluated "+i.expr+". The resulting collection is "+v+".");
            case "access": return words("Python liest "+i.expr+". Dieser Zugriff liefert "+v+".","Python reads "+i.expr+". This lookup gives "+v+".");
            case "return_expr": return words("Der Ausdruck "+i.expr+" ergibt "+v+". Das ist der Wert an dieser return-Anweisung.","The expression "+i.expr+" yields "+v+". This is the value at this return statement.");
            case "value":
                if(i.sourceKind==="Name"){return words("Python liest den aktuellen Wert von "+i.expr+" und erhält "+v+".","Python reads the current value of "+i.expr+" and gets "+v+".");}
                if(i.forExpr && i.sourceKind==="Constant"){return words("Für "+i.forExpr+" setzt Python "+(i.slot===0?"links":"rechts")+" den Wert "+v+" ein.",
                    "For "+i.forExpr+", Python uses "+v+" on the "+(i.slot===0?"left":"right")+".");}
                if(i.sourceKind==="Constant"){return words("Der Wert "+v+" steht direkt im Code.","The value "+v+" is written directly in the code.");}
                return words("Python wertet "+i.expr+" aus und erhält "+v+".","Python evaluates "+i.expr+" and gets "+v+".");
            case "compare": case "calc": {
                const [a,b]=i.operands||[];
                const verbs={Add:["addiert","adds"],Sub:["subtrahiert","subtracts"],Mult:["multipliziert","multiplies"],Div:["teilt","divides"],
                    FloorDiv:["teilt und rundet ab","divides and rounds down"],Mod:["berechnet den Rest beim Teilen","finds the remainder"]};
                if(a && b && ["int","float"].includes(a.type) && ["int","float"].includes(b.type) && Object.hasOwn(verbs,i.op)){
                    return words("Python "+verbs[i.op][0]+". Bei "+i.expr+" setzt es "+a.value+" für "+a.expr+" und "+b.value+" für "+b.expr+" ein. Das ergibt "+v+".",
                        "Python "+verbs[i.op][1]+". In "+i.expr+", "+a.expr+" has value "+a.value+" and "+b.expr+" has value "+b.value+". The result is "+v+".");
                }
                return words("Python erhält für "+i.expr+" den Wert "+result+".","Python gets "+result+" for "+i.expr+".");
            }
            case "exception": return words("Hier trat "+i.error+" auf. Im weiteren Ablauf siehst du, ob dein Programm den Fehler abfängt.",
                "Python encountered "+i.error+". The next steps show whether the program catches it.");
            case "error": return words("Python konnte wegen "+i.error+" nicht weiterlaufen.","Python could not continue because of "+i.error+".");
            case "exit_request": return words("Das Programm fordert sein Ende an. Fängt ein except-Block SystemExit ab, kann der Code weiterlaufen.","The program asks to exit. If an except block catches SystemExit, execution can continue.");
            case "iterator_end": return words("Hier kommt kein weiterer Wert. Python hat die Folge bis zum Ende gelesen.","There is no next value here. Python has finished reading this sequence.");
            case "generator_close": return words("GeneratorExit fordert diesen Aufruf zum Beenden auf. Aufräumcode kann noch laufen.","GeneratorExit asks this call to close. Cleanup code can still run.");
            case "generator_end": return words("Dieser Aufruf endet hier. Er liefert keinen weiteren Wert.","This call ends here without yielding another value.");
            case "await_pause": return words(scope(f)+" wartet hier. In der Zwischenzeit kann eine andere Aufgabe weiterlaufen.",scope(f)+" waits here. Another task can run in the meantime.");
            case "await_ready": return words("Der erwartete Vorgang ist bereit. Python kann an dieser Stelle fortfahren.","The awaited operation is ready. Python can continue here.");
            case "await_result": return words("Das Warten auf "+i.awaitable+" ist abgeschlossen. Jetzt liegt "+v+" vor.","The wait for "+i.awaitable+" has finished. The result is "+v+".");
            case "unwind": return words("Python verlässt diesen Bereich ohne reguläre Rückgabe, weil eine Ausnahme weitergegeben wird.","Python leaves this scope without a normal return because an exception is propagating.");
            case "class": return words("Python beginnt die Definition der Klasse "+(f?.name||"")+".","Python begins defining the class "+(f?.name||"")+".");
            case "class_end": return words("Python hat den Klassenrumpf durchlaufen.","Python finished executing the class body.");
            case "yield": return words("Dieser Aufruf liefert "+result+" und pausiert an dieser Stelle.","This call yields "+result+" and pauses here.");
            case "resume": return words("Python setzt den zuvor pausierten Aufruf fort.","Python continues the previously paused call.");
            case "operand": return words("Python erreicht als Nächstes den Teil „"+i.expr+"“ der Prüfung.","Python reaches the next part of the check, “"+i.expr+"”.");
        }
        return words("Python erreicht "+line+" in "+basename(e.file)+".","Python reaches "+line+" in "+basename(e.file)+".");
    }

    function loopContext(event, lang) {
        const loops = event.stack.flatMap(row => (row.loops || []).map(loop => ({row,loop})));
        if (loops.length < 2) { return ""; }
        return loops.map(({row,loop}) => {
            const place = (row.name === "<module>" ? basename(row.file) : row.name+"()") + " · " +
                (lang === "de" ? "Zeile " : "line ") + loop.line;
            const binding = loop.target && loop.current!==undefined ? ", "+loop.target+" = "+loop.current : "";
            const round = loop.count ? (lang === "de" ? "Durchlauf " : "iteration ")+loop.count :
                (lang === "de" ? "vor dem ersten Durchlauf" : "before the first iteration");
            return place + " ("+round+binding+")";
        }).join(" → ");
    }

    function errorHelp(info,lang){
        const msg=info.message||"", de=lang==="de";
        const pair=(why,check,reason,verify)=>({why:de?why:reason,check:de?check:verify});
        switch(info.diagnosis){
            case "SyntaxError":
                if(msg.includes("expected ':'")){return pair("Python erwartet einen Doppelpunkt, bevor der eingerückte Block beginnt.","Prüfe das Ende der markierten Kopfzeile. Zum Beispiel endet if bereit: mit einem Doppelpunkt.","Python expects a colon before the indented block.","Check the end of the marked header. For example, if ready: ends with a colon.");}
                if(/never closed|does not match|unmatched/.test(msg)){return pair("Die Klammern passen beim Lesen des Codes nicht zusammen.","Suche von der markierten Stelle aus die öffnende und die passende schließende Klammer. Prüfe auch die Zeilen davor.","Python could not match the brackets while reading the code.","Find the opening bracket and its matching closing bracket. Check the preceding lines too.");}
                if(msg.includes("unterminated")){return pair("Python hat das Ende eines Textes in Anführungszeichen nicht gefunden.","Prüfe, wo der Text beginnt und wo das passende schließende Anführungszeichen stehen soll.","Python could not find the end of a quoted string.","Check where the string begins and where its closing quote belongs.");}
                return pair("Python konnte diese Schreibweise nicht als gültige Anweisung lesen.","Prüfe die markierte Stelle und die Zeile davor auf fehlende Zeichen oder unvollständige Ausdrücke.","Python could not read this as a valid statement.","Check the marked location and the preceding line for missing punctuation or incomplete expressions.");
            case "TabError": case "IndentationError":
                return pair(msg.includes("expected an indented block")?"Nach der Kopfzeile erwartet Python mindestens eine eingerückte Anweisung.":"Python konnte die Einrückung keinem passenden Block zuordnen.","Vergleiche den Zeilenanfang mit dem zugehörigen if, for, def oder anderen Block. Rücke zusammengehörige Zeilen gleich weit mit Leerzeichen ein.","Python could not match the indentation to a block.","Compare the indentation with the opening statement. Use consistent spaces and indent the body one level deeper.");
            case "NameError": case "UnboundLocalError": {
                const name=msg.match(/(?:name|variable) '([^']+)'/)?.[1];
                const who=name?"„"+name+"“":de?"diesen Namen":"this name";
                return pair("Python sucht "+who+", findet hier aber noch keinen Wert dafür.","Prüfe die Schreibweise und gehe zurück zur Zuweisung. Wurde sie auf diesem Weg und in dieser Funktion schon ausgeführt?",
                    "Python cannot find a value for "+(name||"this name")+" here.","Check the spelling and the assignment. Did this execution path reach it in the right scope?");
            }
            case "IndexError": {
                const m=info.index, n=m?.length;
                if(Number.isInteger(n) && n>=0){
                    return pair("Python hat für "+m.base+" den ungültigen Index "+m.value+" erhalten.",
                        n ? m.base+" hat "+n+" "+(n===1?"Eintrag":"Einträge")+". Von vorn zählen die Indizes von 0 bis "+(n-1)+", von hinten von −1 bis −"+n+".":
                        m.base+" ist leer. Prüfe vor dem Zugriff, ob es überhaupt einen Eintrag gibt.",
                        "Python received the invalid index "+m.value+" for "+m.base+".",
                        n ? m.base+" has "+n+" "+(n===1?"item":"items")+". Forward indices run from 0 to "+(n-1)+" and negative indices from −1 to −"+n+".":
                        m.base+" is empty. Check that it contains an item before looking one up.");
                }
                return pair("Beim Zugriff auf eine Position ist Python auf einen ungültigen Index gestoßen.","Lies Index und Inhalt vor dem Zugriff ab. Bei drei Listeneinträgen sind die Positionen von vorne 0, 1 und 2. Eine leere Liste hat keine gültige Position.","Python encountered an invalid position during an indexed operation.","Check the index and contents before the lookup. Three items have forward indices 0, 1 and 2. An empty list has no valid index.");
            }
            case "KeyError":
                return pair("Python meldet einen fehlenden Schlüssel"+(msg?" („"+msg+"“).":"."),"Vergleiche den gesuchten Schlüssel mit den vorhandenen Einträgen. Die Zahl 1 und der Text '1' sind verschiedene Schlüssel.","Python reports a missing key"+(msg?" (“"+msg+"”).":"."),"Compare the requested key with the available entries. The number 1 and the string '1' are different keys.");
            case "ZeroDivisionError":
                if(msg.includes("cannot be raised to a negative power") || msg==="zero to a negative power"){
                    return pair("Python soll 0 mit einer negativen Zahl potenzieren. Dafür müsste es durch 0 teilen.",
                        "Prüfe die Basis und den Exponenten der Potenz. Zum Beispiel bedeutet x ** -1 dasselbe wie 1 / x.",
                        "Python is raising zero to a negative power. This would require division by zero.",
                        "Check the base and the exponent. For example, x ** -1 means 1 / x.");
                }
                return pair("Bei einer Division oder Restrechnung ist der Teiler null.","Prüfe den Wert rechts von /, // oder %. Gehe zurück zu der Zeile, die den Teiler festgelegt hat.","A division or remainder operation has a zero divisor.","Check the value on the right of /, // or %. Look back at the line that supplied it.");
            case "TypeError": {
                const length=msg.match(/^object of type '([^']+)' has no len\(\)$/)?.[1];
                if(["builtin_function_or_method","method","function"].includes(length)){
                    return pair("len hat die Funktion selbst bekommen. Zum Zählen braucht len einen Wert mit einer Länge.",
                        "Fehlen beim inneren Aufruf die Klammern? Bei len(text.split()) liefert split() zuerst die Liste, die len dann zählt.",
                        "len received the function itself. It needs a value with a length to count.",
                        "Is the inner call missing parentheses? In len(text.split()), split() first returns the list for len to count.");
                }
                if(length==="NoneType"){
                    return pair("Bei len ist None angekommen. Dieser Wert hat keine Länge.",
                        "Gehe zum inneren Aufruf zurück. Gibt er etwas zurück? append() und sort() ändern zum Beispiel die Liste und liefern None. Zähle danach mit len(liste).",
                        "len received None, which has no length.",
                        "Revisit the inner call. Does it return something? For example, append() and sort() change the list and return None. Use len(items) afterwards.");
                }
                if(["map","filter","generator","zip","enumerate"].includes(length)){
                    return pair("len bekommt hier einen Iterator. Er liefert Werte nacheinander und hat hier keine abfragbare Länge.",
                        "Möchtest du die Werte einer endlichen Folge behalten? Dann kannst du sie einmal mit list(...) sammeln und diese Liste zählen. Das verbraucht den Iterator.",
                        "len received an iterator. It supplies items one by one and has no length available here.",
                        "To keep the items of a finite sequence, collect them once with list(...) and count the list. This consumes the iterator.");
                }
                if(["int","float","complex"].includes(length)){
                    return pair("len bekommt eine Zahl. Eine Zahl hat keine Länge wie ein Text oder eine Liste.",
                        "Willst du die Zeichen zählen? len(str(123)) ergibt 3. Ein Minuszeichen zählt als eigenes Zeichen.",
                        "len received a number. Numbers have no length like a string or list does.",
                        "To count characters, len(str(123)) returns 3. A minus sign counts as a separate character.");
                }
                if(/^int\(\) argument must be .*not 'list'$/.test(msg)){
                    return pair("int hat eine ganze Liste bekommen. Es kann deren Einträge nicht auf einmal umwandeln.",
                        "Brauchst du nur einen Eintrag oder alle? Sind alle Teile Zahlentexte, wandelt [int(teil) for teil in teile] jeden einzeln um.",
                        "int received an entire list. It cannot convert the items in one call.",
                        "Do you need one item or all of them? For a list of integer strings, [int(part) for part in parts] converts each separately.");
                }
                const join=msg.match(/^sequence item (\d+): expected str instance, (.+) found$/);
                if(join){
                    return pair("Beim Verbinden fehlt an Position "+join[1]+" ein Text. Dort steht ein Wert vom Typ "+join[2]+".",
                        "Die erste Position ist 0. Soll aus jedem Eintrag Text werden? Zum Beispiel ergibt ', '.join(map(str, [2, 5])) den Text '2, 5'.",
                        "Joining the items needs text at index "+join[1]+", but that item has type "+join[2]+".",
                        "The first index is 0. To turn each item into text, for example, ', '.join(map(str, [2, 5])) gives '2, 5'.");
                }
                const missing=msg.match(/^(.+?)\(\) missing 1 required (?:positional|keyword-only) argument: '([^']+)'$/);
                if(missing){return pair("Beim Aufruf von "+missing[1]+" fehlt der Wert für "+missing[2]+".",
                    "Vergleiche den Aufruf mit dem Funktionskopf. Welcher Wert soll für "+missing[2]+" eingesetzt werden?",
                    "The call to "+missing[1]+" is missing a value for "+missing[2]+".","Compare the call with the function definition. Which value should go into "+missing[2]+"?");}
                return pair("Python kann die Operation mit den übergebenen Werten oder Argumenten so nicht ausführen.","Vergleiche die Werte und ihre Typen in der betroffenen Zeile. Bei einem Aufruf prüfe auch Anzahl und Namen der Argumente. input() liefert Text.","Python cannot perform this operation with the supplied values or arguments.","Compare the values and their types on this line. For a call, also check argument names and count. input() returns text.");
            }
            case "ValueError": {
                if(msg==="empty separator"){
                    return pair("Ein leerer Text '' kann hier nicht als Trennzeichen dienen.",
                        "Für Wörter kannst du text.split() ohne Angabe verwenden. Für einzelne Zeichen liefert list(text) eine Liste. Bei partition brauchst du ein konkretes Trennzeichen.",
                        "An empty string '' cannot be used as a separator here.",
                        "For words use text.split() with no argument. For individual characters use list(text). The partition method needs a nonempty separator.");
                }
                if(msg==="slice step cannot be zero"){return pair("Die Schrittweite des Ausschnitts ist 0.","Prüfe die Zahl nach dem zweiten Doppelpunkt. Mit 1 geht es vorwärts, mit -1 rückwärts.",
                    "The slice step is zero.","Check the number after the second colon. Use 1 to move forwards or -1 to move backwards.");}
                const few=msg.match(/^not enough values to unpack \(expected (at least )?(\d+), got (\d+)\)$/);
                if(few){return pair("Python soll "+(few[1]?"mindestens ":"")+few[2]+" Werte verteilen. Hier sind es "+few[3]+".",
                    "Vergleiche die Ziele links mit den tatsächlich gelieferten Werten.","Python needs "+(few[1]?"at least ":"")+few[2]+" values to unpack. It received "+few[3]+".","Compare the targets on the left with the values supplied.");}
                const many=msg.match(/^too many values to unpack \(expected (\d+)(?:, got (\d+))?\)$/);
                if(many){return pair("Python erwartet "+many[1]+" Werte zum Verteilen. Es wurden mehr geliefert.","Prüfe, wie viele Ziele und wie viele Werte zusammengehören.",
                    "Python expects "+many[1]+" values to unpack and received more.","Check the number of targets and values.");}
                if(msg==="range() arg 3 must not be zero"){return pair("Die Schrittweite von range ist 0. So käme die Zahlenfolge nie vom Startwert weg.","Prüfe das dritte Argument. Eine positive Zahl zählt aufwärts, eine negative abwärts.","The step of range is zero, so the sequence cannot move away from its starting value.","Check the third argument. A positive step counts up and a negative step counts down.");}
                return msg.includes("invalid literal for int()")?pair("Python sollte Text in eine ganze Zahl umwandeln. Der Text passt nicht zum erwarteten Zahlenformat.","Prüfe die Eingabe, die bei int() ankommt. Zum Beispiel funktioniert int('3'), bei int('drei') entsteht dieser Fehler.","Python tried to convert text into an integer. The text does not fit the expected format.","Check what reaches int(). For example int('3') works, whereas int('three') raises this error."):
                    pair("Python meldet, dass ein übergebener Wert für diesen Schritt ungeeignet ist.","Prüfe die Originalmeldung und die Werte vor der betroffenen Zeile. Welchen Wertebereich oder welches Format erwartet sie?","Python reports that a supplied value is unsuitable for this step.","Read the original message and check the values before this line. Which range or format does it expect?");
            }
            case "AttributeError":
                if(info.missingMethod){
                    const list=info.missingMethod.owner==="list", method=info.missingMethod.name;
                    return pair("Links vom Punkt steht schon "+(list?"eine Liste":"ein Tupel")+". "+method+"() gibt es für Text.",
                        "Willst du die Einträge zählen? Dafür reicht len("+(list?"liste":"tupel")+"). Wenn du einen Text darin aufteilen möchtest, wähle zuerst den passenden Eintrag.",
                        "The value before the dot is already a "+(list?"list":"tuple")+". "+method+"() works on text.",
                        "To count items, use len(items). To split a string inside the collection, choose the relevant item first.");
                }
                return pair("Beim Zugriff auf einen Namen an einem Objekt meldet Python einen Fehler.","Prüfe das Objekt links vom Punkt und die Schreibweise rechts davon. Hat das Objekt an dieser Stelle den erwarteten Typ?","Python reports a problem accessing an attribute on an object.","Check the object before the dot and the spelling after it. Is this object the type you expected?");
            case "StopIteration":
                return pair("StopIteration signalisiert, dass kein weiterer Wert kommt.","Prüfe beim Lesen mit next(), was nach dem letzten Wert passieren soll.",
                    "StopIteration signals that no further value is available.","When using next(), check what should happen after the last value.");
            case "FileNotFoundError":
                return pair(info.filename?"Python findet den angegebenen Pfad "+info.filename+" nicht.":"Python findet die angeforderte Datei nicht.",
                    "Prüfe die Schreibweise und bei einem relativen Pfad das Arbeitsverzeichnis.",
                    info.filename?"Python cannot find the specified path "+info.filename+".":"Python cannot find the requested file.",
                    "Check the spelling and, for a relative path, the working directory.");
            case "ModuleNotFoundError":
                return pair("Python findet das angeforderte Modul nicht.","Vergleiche den Modulnamen mit deinem Projekt und prüfe die gewählte Python-Umgebung.",
                    "Python cannot find the requested module.","Compare the module name with your project and check the selected Python environment.");
            case "RecursionError":
                return pair("Die Verschachtelung der Aufrufe hat Pythons Grenze erreicht.","Verfolge zwei aufeinanderfolgende Aufrufe. Ändert sich der Wert so, dass die Abbruchbedingung irgendwann erfüllt ist?","The calls reached Python’s nesting limit.","Follow two successive calls. Do the arguments move toward a stopping condition?");
            case "AssertionError":
                return pair("Das Programm meldet eine fehlgeschlagene Überprüfung.","Lies die Bedingung hinter assert und vergleiche die erwarteten mit den tatsächlichen Werten.","The program reports a failed check.","Read the condition after assert and compare expected and actual values.");
            default:return pair("Python meldet an dieser Stelle "+info.error+".","Lies die ursprüngliche Meldung. Gehe einen Schritt zurück und prüfe, welche Werte in die Zeile gelangt sind.","Python reports "+info.error+" here.","Read the original message. Step back to see which values reached the line.");
        }
    }

    root.PLVLesson={explain,evidenceFor,loopContext,readable,errorHelp};
    if (typeof module !== "undefined" && module.exports) { module.exports=root.PLVLesson; }
})(globalThis);
