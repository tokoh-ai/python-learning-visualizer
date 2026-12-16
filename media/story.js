/* Each statement links to values from this execution. Explanations have no interpreter access. */
(function(root){
    "use strict";
    const {frame,value}=root.PLVModel;
    const readable=(v,e,lang)=>root.PLVLesson.readable(v,e,lang);
    const word=(lang,de,en)=>lang==="de"?de:en;
    function sourceStep(steps,at,index){
        if(!Number.isInteger(index) || index<0 || index>=at){return;}
        const s=steps[index];
        return s.kind==="result" && frame(s)?.id===frame(steps[at])?.id ? s : undefined;
    }
    function rangeStory(bounds,args,target,lang){
        const w=(de,en)=>word(lang,de,en);
        const [start,stop,stride]=bounds;
        const numeric=/^-?\d+$/;
        const valid=bounds.every(n=>numeric.test(n));
        const forward=valid && BigInt(stride)>0n;
        const empty=valid && (forward?BigInt(start)>=BigInt(stop):BigInt(start)<=BigInt(stop));
        const stepText=valid ? (forward?w("um "+stride+" weiter","up by "+stride):w("um "+stride.slice(1)+" zurück","down by "+stride.slice(1))) : stride;
        const summary=empty ? w("Dieser Bereich ist leer. Vom Start "+start+" aus liegt mit dieser Schrittweite kein Wert vor der Grenze "+stop+".",
                "This range is empty. Starting at "+start+", this step cannot reach a value before the boundary "+stop+".") :
            w("Der Zahlenbereich beginnt bei "+start+". Es geht jeweils "+stepText+". Die Grenze "+stop+" gehört nicht dazu.",
                "The range starts at "+start+" and moves "+stepText+" each time. The boundary "+stop+" is excluded.");
        const roles=[w("Start","Start"),w("Stoppgrenze","Stop boundary"),w("Schrittweite","Step size")];
        const positions=args ? (args.length===1?[null,0,null]:[0,1,args.length===3?2:null]) : null;
        const route=bounds.map((n,k)=>{
            const index=positions?.[k];
            const origin=!positions?"":index===null?w("Standardwert","default"):w("aus dem Code","in the code");
            const expr=index!=null?args[index].expr:undefined;
            return {label:roles[k],text:expr && expr!==n?expr+" → "+n:n,note:origin};
        });
        return {title:target?w("Welche Zahlen bekommt "+target+"?","Which numbers does "+target+" get?"):w("Einen Zahlenbereich bilden","Build a range of numbers"),summary,route};
    }
    function builtinStory(steps,at,result,lang){
        const w=(de,en)=>word(lang,de,en), call=result.info.builtin, name=call.name;
        let args=call.args;
        if(name==="enumerate"){
            const positional=args.filter(a=>!a.keyword);
            args=[args.find(a=>a.keyword==="iterable")??positional[0],args.find(a=>a.keyword==="start")??positional[1]].filter(Boolean);
        }
        if(name==="round"){
            const positional=args.filter(a=>!a.keyword);
            args=["number","ndigits"].map((key,index)=>args.find(a=>a.keyword===key)??positional[index]).filter(Boolean);
        }
        if(name==="range"){return rangeStory(call.bounds,args,null,lang);}
        const first=args[0], raw=first?.value??first?.expr, output=readable(result.value,result,lang);
        const route=[];
        if(first){
            const from=sourceStep(steps,at,first.fromStep);
            const label=from?.info.builtin?.name==="input"?w("Eingabetext","Input text"):w("Ausgangswert","Starting value");
            const val=first.value!==undefined && first.expr!==first.value && !from ? first.expr+" → "+raw : raw;
            route.push({label,text:val});
        }
        let summary,brief,details=[];
        const titles={
            int:["In eine ganze Zahl umwandeln","Convert to an integer"],float:["In eine Gleitkommazahl umwandeln","Convert to a floating-point number"],
            str:["Text erzeugen","Create text"],bool:["Den Wahrheitswert bestimmen","Find the truth value"],len:["Die Länge ermitteln","Find the length"],
            abs:["Den Betrag bestimmen","Find the absolute value"],round:["Einen Wert runden","Round a value"],sum:["Werte zusammenzählen","Add values"],
            enumerate:["Einträge nummerieren","Number the items"],sorted:["Eine sortierte Liste bilden","Make a sorted list"],
            list:["Eine Liste bilden","Build a list"],tuple:["Ein Tupel bilden","Build a tuple"],set:["Eine Menge bilden","Build a set"],
            min:["Das Minimum ermitteln","Find the minimum"],max:["Das Maximum ermitteln","Find the maximum"],input:["Eine Eingabe lesen","Read input"],
            zip:["Einträge paarweise zuordnen","Group corresponding items"],any:["Ist mindestens ein Wert wahr?","Is any value true?"],
            all:["Sind alle Werte wahr?","Are all values true?"],next:["Den nächsten Wert abrufen","Read the next item"],
            dict:["Ein Wörterbuch anlegen","Build a dictionary"],frozenset:["Eine unveränderliche Menge bilden","Build an immutable set"],
            reversed:["Rückwärts lesen","Read in reverse"],iter:["Nacheinander abrufen","Prepare to iterate"],
            filter:["Passende Einträge auswählen","Select matching items"],map:["Einträge umwandeln","Transform items"],
            divmod:["Teilen und Rest bestimmen","Divide and find the remainder"],isinstance:["Den Typ prüfen","Check the type"],
            type:["Den Typ bestimmen","Find the type"],pow:["Eine Potenz berechnen","Raise to a power"],
            chr:["Von der Zahl zum Zeichen","Turn a number into a character"],ord:["Vom Zeichen zur Zahl","Turn a character into a number"],
            hex:["Im Sechzehnersystem schreiben","Write in hexadecimal"],bin:["Im Zweiersystem schreiben","Write in binary"],
            oct:["Im Achtersystem schreiben","Write in octal"],callable:["Ist ein Aufruf möglich?","Can it be called?"],
            ascii:["Als ASCII-Text darstellen","Show as ASCII text"],repr:["Eine Textdarstellung erzeugen","Get a representation"]
        };
        switch(name){
            case "int": {
                const base=args[1];
                if(first?.type==="str" || first?.type==="bytes"){
                    brief=w("int liest die Ziffern als ganze Zahl.","int reads the digits as an integer.");
                    summary=w("int liest "+raw+" als ganze Zahl. Das ergibt "+output+".","int reads "+raw+" as an integer. The result is "+output+".");
                    details.push(base?w("Die angegebene Basis ist "+(base.value??base.expr)+".","The supplied base is "+(base.value??base.expr)+"."):
                        w("Ohne Angabe einer Basis verwendet int das Zehnersystem (Basis 10).","With no base supplied, int uses decimal (base 10)."));
                    if(base?.value==="0"){details.push(w("Bei Basis 0 kann ein Präfix wie 0x die Zahlenschreibweise bestimmen.","With base 0 a prefix such as 0x can select the number system."));}
                }else if(first?.type==="float"){
                    summary=w("int lässt bei "+raw+" die Nachkommastellen weg. So entsteht "+output+".","int truncates "+raw+" toward zero, giving "+output+".");
                }else{summary=first?w("int liefert aus "+raw+" die ganze Zahl "+output+".","int converts "+raw+" to the integer "+output+"."):w("Ohne Argument liefert int() die ganze Zahl 0.","With no argument, int() returns the integer 0.");}
                break;
            }
            case "len": {
                const source=sourceStep(steps,at,first.fromStep);
                const parts=["split","rsplit","splitlines","partition","rpartition"].includes(source?.info.method?.name);
                const count=parts?w("len zählt die Teile, die "+source.info.method.name+" geliefert hat.","len counts the pieces returned by "+source.info.method.name+"."):
                    first.type==="str"?w("len zählt die Zeichen im Text, auch Leerzeichen.","len counts characters in the text, including spaces."):
                    first.type==="list"?w("len ermittelt, wie viele Einträge die Liste hat.","len counts the items in the list."):
                    first.type==="dict"?w("len zählt die Schlüssel des Wörterbuchs.","len counts the dictionary keys."):
                    first.type==="bytes"?w("len zählt die Bytes.","len counts the bytes."):
                    first.type==="range"?w("len zählt die Zahlen im Bereich.","len counts the numbers in the range."):
                    w("len gibt die Anzahl der Einträge an.","len gives the number of items.");
                brief=count;
                summary=count+w(" Das ergibt "+output+"."," The result is "+output+".");
                if(first.type==="str"){details.push(w("Genau genommen zählt Python Unicode-Codepunkte. Ein sichtbares Zeichen kann aus mehreren bestehen.",
                    "Python counts Unicode code points. A single visible character can contain several."));}
                if(parts){details.push(w("Hier liegt bereits eine Sammlung vor. Ein leerer Text darin zählt als eigener Eintrag.",
                    "The input is now a collection. An empty string in it counts as one item."));}
                break;
            }
            case "bool": {
                summary=w("bool prüft den Wahrheitswert. Das Ergebnis ist "+output+".","bool tests the truth value. The result is "+output+".");
                if(first?.type==="str"){
                    summary=w("Bei Text fragt bool nur, ob er Zeichen enthält. "+raw+" ergibt deshalb "+output+".",
                        "For a string, bool only tests whether it contains characters. That makes "+raw+" evaluate to "+output+".");
                    details.push(w("Auch 'False' und '0' sind nicht leer und ergeben True. Nur leerer Text ergibt False.",
                        "Even 'False' and '0' are nonempty strings and give True. Only the empty string gives False."));
                }
                break;
            }
            case "float": summary=w("float liefert hier die Gleitkommazahl "+output+".","float gives the floating-point number "+output+".");break;
            case "str": summary=w("str liefert den Text "+output+".","str produces the text "+output+".");break;
            case "abs": summary=w("abs bestimmt den Betrag von "+raw+". Das Ergebnis ist "+output+".","abs finds the absolute value of "+raw+", giving "+output+".");break;
            case "round": {
                summary=w("round rundet "+raw+". Das ergibt "+output+".","round rounds "+raw+", giving "+output+".");
                const digits=args[1];
                if(digits?.type==="int" && /^-?\d+$/.test(digits.value)){
                    const n=digits.value;
                    details.push(n==="0"?w("Bei ndigits=0 rundet Python auf ganze Einheiten.","With ndigits=0 Python rounds to whole units."):
                        n.startsWith("-")?w("Mit "+n+" rundet Python links vom Komma, etwa bei −1 auf Zehner.",
                            "With "+n+" Python rounds to the left of the decimal point, for example to tens for −1."):
                        w("Die zweite Angabe legt die Anzahl der Nachkommastellen fest. Hier sind es "+n+".",
                            "The second argument sets the number of decimal places. Here it is "+n+"."));
                }
                if(["int","float"].includes(first?.type)){
                    details.push(w("Bei genau gleichem Abstand wählt Python die gerade Endziffer. Viele Kommazahlen lassen sich im Computer nur näherungsweise speichern.",
                        "Python breaks exact ties by choosing the even last digit. Many decimal fractions are stored approximately."));
                }
                break;
            }
            case "sum": brief=w("sum addiert die Werte der Reihe nach.","sum adds up the values.");
                summary=w("sum addiert die Werte aus "+first.expr+". Das ergibt "+output+".","sum adds the values from "+first.expr+", giving "+output+".");
                details.push(args[1]?w("Die Summe beginnt bei "+(args[1].value??args[1].expr)+".","The sum starts at "+(args[1].value??args[1].expr)+"."):w("Ohne Startwert beginnt die Summe bei 0.","With no starting value supplied the sum starts at 0."));break;
            case "enumerate": {
                const start=args.find(a=>a.keyword==="start")??args.filter(a=>!a.keyword)[1];
                summary=w("enumerate verbindet jeden Eintrag beim Durchlaufen mit einer Nummer. "+(start?"Die erste Nummer ergibt sich aus "+start.expr+".":"Ohne Startwert ist die erste Nummer 0."),
                    "enumerate pairs each item with a number as it is visited. "+(start?"The first number comes from "+start.expr+".":"With no start value, the first number is 0."));break;
            }
            case "sorted": {
                summary=w("sorted ordnet die Einträge und liefert sie in einer neuen Liste.","sorted orders the items and returns them in a new list.");
                const key=args.find(a=>a.keyword==="key"),reverse=args.find(a=>a.keyword==="reverse");
                if(key && key.type!=="NoneType"){details.push(w("Für den Vergleich zählt der Wert, den "+key.expr+" für einen Eintrag liefert.",
                    "The comparison uses the value that "+key.expr+" returns for each item."));}
                if(reverse?.type==="bool" && reverse.value==="True"){details.push(w("reverse=True kehrt die Sortierrichtung um.","reverse=True reverses the sort order."));}
                break;
            }
            case "zip": {
                summary=w("Beim Durchlaufen nimmt zip aus jeder Folge den nächsten Eintrag und gibt sie zusammen als Tupel aus.",
                    "On each iteration, zip takes the next item from each input and yields them together as a tuple.");
                const strict=args.find(a=>a.keyword==="strict");
                if(!strict || strict.type==="bool" && strict.value==="False"){
                    details.push(w("zip endet hier, sobald eine Folge erschöpft ist.","Here zip ends when any input runs out."));
                }else if(strict.type==="bool" && strict.value==="True"){
                    details.push(w("Mit strict=True meldet Python beim Durchlaufen unterschiedlich lange Folgen.",
                        "With strict=True, inputs of different lengths raise an error during iteration."));
                }
                break;
            }
            case "any":
                summary=w("any prüft die Werte bis zum ersten wahren Wert. Bei einer leeren Folge ergibt sich False.",
                    "any checks the items up to the first true value. An empty input gives False.");break;
            case "all":
                summary=w("all prüft die Werte bis zum ersten falschen Wert. Bei einer leeren Folge ergibt sich True.",
                    "all checks the items up to the first false value. An empty input gives True.");break;
            case "next":
                summary=w("next fordert bei "+first.expr+" den nächsten Eintrag an. Hier kommt "+output+".",
                    "next asks "+first.expr+" for its next item. This call returns "+output+".");
                if(args[1]){details.push(w("Ist die Folge erschöpft, liefert next den Ersatzwert "+(args[1].value??args[1].expr)+".",
                    "If the input is exhausted, next returns the fallback "+(args[1].value??args[1].expr)+"."));}
                break;
            case "min":case "max": {
                brief=name==="min"?w("min wählt den kleinsten Eintrag.","min picks the smallest item."):
                    w("max wählt den größten Eintrag.","max picks the largest item.");
                const key=args.find(a=>a.keyword==="key" && a.type!=="NoneType"), fallback=args.find(a=>a.keyword==="default");
                if(key){brief=w(name+" vergleicht die Ergebnisse von "+key.expr+" und liefert den passenden Originaleintrag.",
                    name+" compares results of "+key.expr+" and returns the matching original item.");}
                if(fallback){details.push(w("Bei einer leeren Folge liefert "+name+" den Ersatzwert "+(fallback.value??fallback.expr)+".",
                    "For an empty input, "+name+" returns the default "+(fallback.value??fallback.expr)+"."));}
                summary=brief+w(" Hier kommt "+output+" zurück."," This call returns "+output+".");break;
            }
            case "dict":summary=w("dict legt ein Wörterbuch an. Zu jedem Schlüssel gehört ein Wert.","dict builds a dictionary that associates each key with a value.");break;
            case "list":summary=first?w("list sammelt die Einträge der Reihe nach in einer neuen Liste.","list collects the items in order in a new list."):w("list() erzeugt eine leere Liste.","list() makes an empty list.");break;
            case "tuple":summary=w("tuple sammelt Einträge in fester Reihenfolge. Die Plätze lassen sich danach nicht neu belegen.",
                "tuple collects items in order. Its positions cannot be reassigned afterwards.");break;
            case "set":case "frozenset":
                brief=w(name+" nimmt gleiche Werte nur einmal auf.",name+" keeps equal values only once.");
                summary=brief+w(" Die Reihenfolge ist nicht festgelegt."," The order is unspecified.");
                if(name==="frozenset"){details.push(w("Die Menge kann anschließend nicht verändert werden.","This set cannot be changed afterwards."));}
                break;
            case "map":{
                const multiple=args.filter(a=>!a.keyword).length>2;
                brief=multiple?w("map übergibt "+first.expr+" je einen Wert aus jeder Folge.","map passes one item from each input to "+first.expr+"."):
                    first.function==="int"?w("map wendet int beim Abrufen auf jeden Eintrag an.","map applies int to each item as it is requested."):
                    w("map wendet "+first.expr+" beim Abrufen auf jeden Eintrag an.","map applies "+first.expr+" to each item as it is requested.");
                summary=brief;
                details.push(w("Die Ergebnisse entstehen erst beim Durchlaufen, zum Beispiel mit list oder sum.",
                    "Results are produced on demand, for example when list or sum reads them."));
                if(first.function==="int"){details.push(w("int macht aus einer passenden Ziffernfolge eine ganze Zahl.",
                    "int converts a valid string of digits into an integer."));}
                if(multiple){details.push(args.find(a=>a.keyword==="strict")?.value==="True"?
                    w("Bei unterschiedlich langen Folgen meldet Python beim Durchlaufen einen Fehler.","Unequal input lengths raise an error during iteration."):
                    w("Ohne strenge Längenprüfung endet map mit der kürzesten Folge.","Without strict length checking, map stops at the shortest input."));}
                break;
            }
            case "filter":summary=first.type==="NoneType"?w("filter reicht beim Durchlaufen nur Werte weiter, die als wahr gelten.","filter yields only truthy values as it runs."):
                w("filter behält beim Durchlaufen die Einträge, für die "+first.expr+" ein wahres Ergebnis liefert.","filter yields items for which "+first.expr+" returns a truthy value.");break;
            case "reversed":summary=w("reversed stellt die Einträge zum Lesen von hinten nach vorn bereit.","reversed prepares the items for reading from last to first.");break;
            case "iter":summary=args.length===2?w("Beim Abrufen ruft Python "+first.expr+" auf, bis der vereinbarte Stoppwert kommt.","Python calls "+first.expr+" for each item until it returns the stop value."):
                w("iter stellt die Einträge für schrittweises Lesen mit next bereit.","iter prepares items for reading one at a time with next.");break;
            case "divmod":summary=w("divmod liefert zwei Werte. Zuerst kommt das Ergebnis von //, dann der Rest von %.",
                "divmod returns two values. The first is the result of // and the second is the remainder from %.");break;
            case "isinstance":summary=w("isinstance prüft, ob der Wert zum angegebenen Typ oder einem seiner Untertypen gehört.",
                "isinstance checks for the given type or one of its subtypes.");break;
            case "type":summary=args.length===1?w("type liefert den Typ des Werts.","type returns the type of the value."):
                w("type erstellt aus Name, Basisklassen und Eigenschaften eine Klasse.","type creates a class from its name, bases and attributes.");break;
            case "pow":summary=args.length===3 && (args.find(a=>a.keyword==="mod")??args[2]).type!=="NoneType"?
                w("pow berechnet die Potenz mit einem Teiler für den Rest.","pow computes the power modulo the supplied divisor."):
                w("pow berechnet eine Potenz wie der Operator **.","pow computes a power like the ** operator.");break;
            case "ord":summary=first.type==="str"?w("ord liefert die Unicode-Nummer eines Zeichens.","ord returns the Unicode number of a character."):
                w("ord liefert den Zahlenwert eines Bytes.","ord returns the number of a byte.");break;
            case "chr":summary=w("chr liefert das Zeichen zu einer Unicode-Nummer.","chr returns the character for a Unicode number.");break;
            case "hex":case "bin":case "oct":{
                const base={hex:16,bin:2,oct:8}[name];
                summary=w(name+" schreibt die Zahl als Text zur Basis "+base+".",name+" writes the number as text in base "+base+".");break;
            }
            case "callable":summary=w("callable prüft, ob der Wert aufrufbar ist. Ob die Argumente passen, bleibt offen.",
                "callable checks if a value can be called. It does not check the arguments.");break;
            case "ascii":case "repr":summary=name==="repr"?w("repr stellt einen Wert als Text dar. So werden etwa Anführungszeichen sichtbar.",
                "repr gives a text representation that can show things like quotation marks."):w("ascii schreibt Zeichen außerhalb des ASCII-Bereichs als Escape-Sequenzen.",
                "ascii writes characters outside ASCII as escape sequences.");break;
            case "input": summary=w("input() liefert deine Antwort "+output+" als Text.","input() returns your answer "+output+" as text.");break;
            default:summary=w("Python bildet aus den übergebenen Werten "+output+".","Python builds "+output+" from the supplied values.");
        }
        const title=w(...titles[name]);
        for(const a of args.slice(1)){if(!["int","sum","round"].includes(name) && a.keyword!=="strict" && a.expr!==a.value){details.push((a.keyword||a.expr)+" → "+(a.value??a.type));}}
        route.push({label:name+"()",text:name==="enumerate"?w("Nummer und Eintrag je Durchlauf","Number and item on each iteration"):output});
        return {title,summary,brief,route,details};
    }
    function sliceStory(event,lang,binding){
        const w=(de,en)=>word(lang,de,en), meta=event.info.slice;
        const [start,stop,stride]=meta.bounds, reverse=stride?.startsWith("-");
        const text=meta.kind==="str", result=readable(event.value,event,lang);
        const unit=text?w("Zeichen","character"):w("Element","item");
        let from;
        if(start===null){
            from=reverse?w("Lies vom Ende","Read from the end"):w("Lies vom Anfang","Read from the beginning");
        }else if(start.startsWith("-") && meta.length!==null && BigInt(start)>=-BigInt(meta.length)){
            from=w("Beginne beim "+start.slice(1)+". "+unit+" von hinten","Count back "+start.slice(1)+" "+(text?(start==="-1"?"character":"characters"):(start==="-1"?"item":"items"))+" from the end to find the start");
        }else if(start.startsWith("-") && meta.length===null){
            from=w("Der Startwert "+start+" zählt vom Ende her","The start "+start+" counts back from the end");
        }else if(meta.length!==null && meta.count && meta.first!==null && BigInt(start)!==BigInt(meta.first)){
            from=w("Die Startangabe "+start+" führt hier zu Index "+meta.first,"The starting bound "+start+" gives index "+meta.first+" here");
        }else{
            from=w("Beginne bei Index "+start,"Start at index "+start);
        }
        let summary=from+". ";
        if(stop===null){
            summary+=reverse?w("Lies rückwärts bis zum Anfang.","Read backwards to the beginning."):w("Lies bis zum Ende.","Read to the end.");
        }else{
            summary+=stop==="-1" ? w("Die Grenze -1 steht für das letzte "+unit+". Es gehört nicht zum Ausschnitt.","The boundary -1 means the last "+unit+". It is excluded.") :
                w("Die Grenze "+stop+" bleibt ausgeschlossen.","Stop before the boundary "+stop+".");
        }
        if(stride!==null && stride!=="1" && !(stride==="-1" && stop===null)){
            summary+=w(" Gehe jeweils "+stride.replace("-","")+" "+(reverse?"zurück.":"weiter.")," Move "+stride.replace("-","")+" at a time "+(reverse?"backwards.":"forwards."));
        }
        if(!meta.count){summary=w("Die Grenzen ergeben in dieser Richtung einen leeren Ausschnitt.","These bounds select an empty slice in this direction.");}
        const route=[{label:w("Ausschnitt","Slice"),text:event.info.expr},{label:w("Gelesen","Selected"),text:result}];
        if(binding){route.push({label:w("Gespeichert in","Stored in"),text:binding});}
        return {title:text?w("Ein Stück Text lesen","Read part of the text"):w("Einen Ausschnitt lesen","Read a slice"),summary,route,slice:meta};
    }
    function joinStory(steps,at,lang,binding){
        const w=(de,en)=>word(lang,de,en), root=steps[at], parts=[];
        const stack=root.info.operands.map(op=>({op,parent:at})).reverse();
        while(stack.length){
            const {op,parent}=stack.pop();
            const j=op.childStep;
            const child=Number.isInteger(j) && j>=0 && j<parent && frame(steps[j])?.id===frame(root)?.id ? steps[j] : null;
            if(PLVModel.textJoin(child)){
                for(let k=child.info.operands.length-1;k>=0;k--){stack.push({op:child.info.operands[k],parent:j});}
            }else{
                parts.push({expr:op.expr,value:value(op),slice:child?.info.slice,note:child?.info.slice?sliceStory(child,lang).summary:undefined});
            }
        }
        return {title:w("Textstücke zusammensetzen","Join pieces of text"),
            summary:w("Das Pluszeichen hängt diese Textstücke in der gezeigten Reihenfolge aneinander. Leerzeichen bleiben dabei erhalten.",
                "The plus sign joins these pieces in the order shown, keeping their spaces."),
            route:[],parts,result:readable(root.value,root,lang),binding};
    }
    function indexStory(event,lang,binding){
        const w=(de,en)=>word(lang,de,en), m=event.info.index, out=readable(event.value,event,lang);
        const route=[], details=[];
        const key=m.key===m.value ? m.value : m.key+" → "+m.value;
        let title, summary;
        if(m.type==="dict"){
            title=w("Über einen Schlüssel nachschlagen","Look up a key");
            summary=w("Python sucht in "+m.base+" den Schlüssel "+m.value+" und findet den Wert "+out+".",
                "Python looks up the key "+m.value+" in "+m.base+" and finds "+out+".");
            route.push({label:w("Schlüssel","Key"),text:key});
            details.push(w("Bei einem Wörterbuch bestimmt der Schlüssel, welchen Wert du erhältst. Eine Zahl kann selbst ein Schlüssel sein.",
                "A dictionary uses the key to select a value. A number can itself be a key."));
        }else{
            const pos=m.position, negative=m.value.startsWith("-");
            title=w("Einen Eintrag auswählen","Select an item");
            route.push({label:"Index",text:key});
            summary=w("Python liest "+event.info.expr+" und erhält "+out+".","Python reads "+event.info.expr+" and gets "+out+".");
            if(Number.isInteger(pos)){
                const piece=m.type==="str"?w("Zeichen","character"):w("Eintrag","item");
                summary=negative?w(m.value+" zählt von hinten. Bei einer Länge von "+m.length+" ist das Index "+pos+" von vorn.",
                    m.value+" counts from the end. With a length of "+m.length+" that is index "+pos+" from the start."):
                    w("Python beginnt bei 0. Index "+pos+" wählt deshalb "+(m.type==="str"?"das ":"den ")+(pos+1)+". "+piece+" aus "+m.base+".",
                        "Python starts at 0. Index "+pos+" selects "+piece+" number "+(pos+1)+" in "+m.base+".");
                if(negative){route.push({label:w("Von vorn","From the start"),text:m.length+" − "+m.value.slice(1)+" = "+pos});}
                details.push(w("Der erste Eintrag hat den Index 0, der letzte den Index "+(m.length-1)+". Mit −1 erreichst du den letzten direkt.",
                    "The first item has index 0 and the last index "+(m.length-1)+". Use −1 to reach the last one directly."));
            }
        }
        route.push({label:event.info.expr,text:out});
        if(binding){route.push({label:w("Gespeichert in","Stored in"),text:binding});}
        return {title,summary,route,details,index:m};
    }

    // The recorder checks the identity of the bound method and the exact built-in
    // receiver type before attaching this metadata. A method name alone is not evidence.
    function methodStory(result,lang,binding){
        const w=(de,en)=>word(lang,de,en), m=result.info.method, arg=n=>m.args[n]?.value??m.args[n]?.expr;
        const first=arg(0), out=readable(result.value,result,lang);
        const titles={
            strip:["Beide Ränder säubern","Trim both ends"],lstrip:["Den Anfang säubern","Trim the start"],rstrip:["Das Ende säubern","Trim the end"],
            lower:["In Kleinbuchstaben umwandeln","Convert to lowercase"],upper:["In Großbuchstaben umwandeln","Convert to uppercase"],
            split:["Text aufteilen","Split text"],join:["Texte verbinden","Join strings"],replace:["Text ersetzen","Replace text"],
            startswith:["Den Anfang prüfen","Check the start"],endswith:["Das Ende prüfen","Check the end"],find:["Text suchen","Find text"],
            count:["Treffer zählen","Count matches"],get:["Einen Wert nachschlagen","Look up a value"],keys:["Die Schlüssel ansehen","View the keys"],
            values:["Die Werte ansehen","View the values"],items:["Schlüssel und Werte verbinden","View key-value pairs"],
            append:["Einen Eintrag anhängen","Append one item"],extend:["Mehrere Einträge anhängen","Extend the list"],
            insert:["Einen Eintrag einfügen","Insert an item"],sort:["Die Liste sortieren","Sort the list"],
            reverse:["Die Reihenfolge umkehren","Reverse the order"],remove:["Den ersten Treffer entfernen","Remove the first match"],
            pop:["Entfernen und zurückgeben","Remove and return"],copy:["Eine Kopie anlegen","Make a copy"],
            add:["Einen Wert aufnehmen","Add an element"],discard:["Einen Wert entfernen","Discard an element"],
            rsplit:["Von rechts aufteilen","Split from the right"],splitlines:["In Zeilen aufteilen","Split into lines"],
            partition:["Am ersten Treffer teilen","Split at the first match"],rpartition:["Am letzten Treffer teilen","Split at the last match"],
            removeprefix:["Anfang entfernen","Remove the prefix"],removesuffix:["Ende entfernen","Remove the suffix"],
            capitalize:["Anfang großschreiben","Capitalize the start"],title:["Wortanfänge großschreiben","Apply title case"],
            swapcase:["Groß und klein tauschen","Swap letter case"],casefold:["Texte vergleichbar machen","Fold letter case"],
            zfill:["Mit Nullen auffüllen","Pad with zeros"],rfind:["Letzten Treffer suchen","Find the last match"],
            index:["Position ermitteln","Find the index"],rindex:["Letzte Position ermitteln","Find the last index"],
            issubset:["Teilmenge prüfen","Check for a subset"],issuperset:["Obermenge prüfen","Check for a superset"],
            isdisjoint:["Gibt es keine gemeinsamen Werte?","Are these sets disjoint?"],
            union:["Mengen vereinigen","Find the union"],intersection:["Gemeinsame Werte finden","Find the intersection"],
            difference:["Übrige Werte finden","Find the difference"],symmetric_difference:["Einseitige Werte finden","Find the symmetric difference"]
        };
        const tests={
            isdigit:["alle Zeichen Ziffern sind, auch etwa ²","all characters are digits, including forms like ²"],
            isdecimal:["alle Zeichen Dezimalziffern sind","all characters are decimal digits"],
            isnumeric:["alle Zeichen einen Zahlenwert haben, auch etwa ½","all characters have numeric values, including forms like ½"],
            isalpha:["der Text nur Buchstaben enthält","the text contains only letters"],
            isalnum:["der Text nur Buchstaben und Zahlzeichen enthält","the text contains only letters and numeric characters"],
            isspace:["der Text nur Leerraum wie Leerzeichen oder Tabulatoren enthält","the text contains only whitespace such as spaces or tabs"],
            islower:["alle Buchstaben mit Groß- und Kleinschreibung klein sind","all cased letters are lowercase"],
            isupper:["alle Buchstaben mit Groß- und Kleinschreibung groß sind","all cased letters are uppercase"],
            isidentifier:["der Text die Form eines Python-Namens hat","the text has the form of a Python identifier"]
        };
        const name=m.name, title=tests[name]?w("Text prüfen","Test the text"):w(...titles[name]), fallback=arg(1)??"None", text=m.text??m.receiver;
        let summary,brief,details=[];
        switch(name){
            case "strip":case "lstrip":case "rstrip":{
                const side=name==="strip"?w("am Anfang und Ende","at both ends"):name==="lstrip"?w("am Anfang","at the start"):w("am Ende","at the end");
                const which=!m.args.length || m.args[0].type==="NoneType"?w("Leerzeichen, Tabulatoren und andere Leerraumzeichen","whitespace, including spaces and tabs"):
                    w("alle Zeichen aus "+first,"any characters in "+first);
                brief=!m.args.length || m.args[0].type==="NoneType"?w(name+" entfernt Leerraum "+side+".",name+" removes whitespace "+side+"."):
                    w(name+" entfernt "+side+" "+which+".",name+" removes "+which+" "+side+".");
                summary=w(name+" entfernt "+side+" "+which+". Die Mitte bleibt unverändert.",
                    name+" removes "+which+" "+side+". The middle stays unchanged.");break;
            }
            case "lower":case "upper": summary=w(name+" liefert einen Text in "+(name==="lower"?"Kleinbuchstaben":"Großbuchstaben")+". Der ursprüngliche Text bleibt erhalten.",
                name+" returns a "+(name==="lower"?"lowercase":"uppercase")+" string and leaves the original unchanged.");break;
            case "split":case "rsplit":{
                const pos=m.args.filter(a=>!a.keyword), sep=m.args.find(a=>a.keyword==="sep")??pos[0], limit=m.args.find(a=>a.keyword==="maxsplit")??pos[1];
                const space=!sep || sep.type==="NoneType", right=name==="rsplit", token=sep?.value??sep?.expr;
                const bounded=limit?.type==="int" && /^\d+$/.test(limit.value);
                if(bounded && limit.value==="0"){
                    brief=space?w(name+" entfernt nur "+(right?"abschließenden":"führenden")+" Leerraum.",
                        name+" removes only "+(right?"trailing":"leading")+" whitespace."):
                        w("Bei maxsplit=0 bleibt der Text in einem Stück.","With maxsplit=0 the text stays in one piece.");
                    summary=brief;
                    if(space){details.push(w("Besteht der Text nur aus Leerraum oder ist er leer, entsteht eine leere Liste.",
                        "Empty or whitespace-only text produces an empty list."));}
                    break;
                }
                const where=space?w("zum Beispiel an Leerzeichen","at whitespace such as spaces"):w("an "+token,"at "+token);
                const how=bounded?w(" höchstens "+limit.value+"-mal von "+(right?"rechts":"links"),
                    " at most "+limit.value+" time(s) from the "+(right?"right":"left")):"";
                brief=w(name+" teilt den Text"+how+" "+where+".",name+" splits the text"+how+" "+where+".");
                if(space && (!limit || limit.type==="int" && /^-\d+$/.test(limit.value)) && m.text?.includes("  ")){
                    brief=w(name+" teilt den Text. Mehrere Leerzeichen bilden zusammen eine Trennstelle.",
                        name+" splits the text. Consecutive whitespace forms one separator.");
                }
                summary=brief+w(" Die Teile bilden eine Liste."," The pieces form a list.");
                if(space){
                    details.push(w("Leerzeichen, Tabulatoren und Zeilenumbrüche können trennen. Am Anfang und Ende entstehen dadurch keine leeren Einträge.",
                        "Spaces, tabs and line breaks can separate parts. Leading and trailing whitespace do not produce empty items."));
                }else{
                    const empty=result.heap[result.value?.ref]?.items.some(([,v])=>v?.type==="str" && v.value==="''");
                    details.push(w("Direkt aufeinanderfolgende Trennzeichen und Trennzeichen am Rand können leere Einträge erzeugen.",
                        "Adjacent separators and separators at the edges can produce empty items."));
                    if(empty){brief+=w(" Auch '' ist ein Teil."," Even '' is one piece.");}
                }
                break;
            }
            case "splitlines":{
                const keep=m.args[0];
                summary=w("splitlines macht aus den Zeilen des Textes eine Liste.","splitlines builds a list of the lines in this text.");
                if(!keep || keep.value==="False"){details.push(w("Die Zeichen für den Zeilenwechsel entfallen.","Line endings are removed."));}
                else if(keep.value==="True"){details.push(w("keepends=True behält die Zeilenenden bei.","keepends=True preserves line endings."));}
                break;
            }
            case "partition":case "rpartition":{
                const side=name==="partition"?w("ersten","first"):w("letzten","last");
                summary=w(name+" gibt drei Texte zurück. Sie enthalten den Teil davor, den "+side+" Treffer von "+first+" und den Teil danach.",
                    name+" returns three strings. They contain the part before, the "+side+" match of "+first+" and the part after it.");
                details.push(name==="partition"?w("Fehlt das Trennzeichen, steht der ganze Text an erster Stelle. Die anderen Texte sind leer.",
                    "With no match, the whole string comes first, followed by two empty strings."):
                    w("Fehlt das Trennzeichen, steht der ganze Text an letzter Stelle. Die anderen Texte sind leer.",
                    "With no match, two empty strings precede the whole string."));break;
            }
            case "removeprefix":case "removesuffix":{
                const side=name==="removeprefix"?w("am Anfang","at the start"):w("am Ende","at the end");
                summary=w(name+" entfernt "+first+" einmal, falls es genau "+side+" steht.",name+" removes "+first+" once if it occurs "+side+".");break;
            }
            case "capitalize":summary=w("capitalize setzt das erste Zeichen in Titelschreibweise und schreibt den Rest klein.","capitalize titlecases the first character and lowercases the rest.");break;
            case "title":summary=w("title schreibt Wortanfänge groß und die restlichen Buchstaben klein.","title capitalizes the start of each word and lowercases the rest.");break;
            case "casefold":summary=w("casefold bereitet Vergleiche ohne Groß- und Kleinschreibung vor. Aus ß wird dabei ss.","casefold prepares for case-insensitive comparison. For example, ß becomes ss.");break;
            case "swapcase":summary=w("swapcase tauscht Groß- und Kleinbuchstaben.","swapcase swaps uppercase and lowercase letters.");break;
            case "zfill":summary=w("zfill füllt links mit Nullen bis zur Breite "+first+" auf. Ein Vorzeichen bleibt vorne.","zfill adds zeros on the left up to width "+first+" and keeps a sign in front.");break;
            case "join":summary=w("join setzt "+text+" zwischen die Texte aus "+first+".",
                "join inserts "+text+" between the strings from "+first+".");break;
            case "replace":summary=w("replace ersetzt "+first+" durch "+arg(1)+" und liefert den neuen Text.","replace substitutes "+arg(1)+" for "+first+" and returns the new string.");break;
            case "startswith":case "endswith":summary=w(name+" prüft, ob der betrachtete Text "+(name==="startswith"?"mit "+first+" beginnt.":"mit "+first+" endet."),
                name+" checks whether the selected text "+(name==="startswith"?"starts":"ends")+" with "+first+".");break;
            case "find":case "rfind":case "index":case "rindex":{
                const last=name.startsWith("r"), optional=name.endsWith("find");
                brief=w(name+" sucht die Position des "+(last?"letzten":"ersten")+" Treffers für "+first+".",
                    name+" looks for the position of the "+(last?"last":"first")+" match for "+first+".");
                summary=brief+w(" Die erste Position ist 0."," The first position is 0.");
                if(optional && out==="-1"){brief=w("−1 bedeutet, dass "+first+" hier nicht vorkommt.","−1 means "+first+" was not found here.");}
                details.push(optional?w("−1 bedeutet, dass es keinen Treffer gab.","−1 means there was no match."):
                    w("Ohne Treffer würde Python einen ValueError melden.","With no match, Python would raise a ValueError."));break;
            }
            case "count":summary=w("count zählt, wie oft "+first+" im betrachteten Bereich vorkommt.",
                "count counts occurrences of "+first+" in the selected range.");break;
            case "get":summary=w("get sucht den Schlüssel "+first+". Fehlt er, liefert get "+fallback+". Das Wörterbuch bleibt dabei unverändert.",
                "get looks up "+first+". If the key is missing, it returns "+fallback+". The dictionary stays unchanged.");break;
            case "keys":case "values":case "items":summary=w(name+" zeigt die "+({keys:"Schlüssel",values:"Werte",items:"Paare aus Schlüssel und Wert"})[name]+" des Wörterbuchs. Änderungen am Wörterbuch sind in dieser Ansicht sichtbar.",
                name+" returns a live view of the dictionary’s "+({keys:"keys",values:"values",items:"key-value pairs"})[name]+".");break;
            case "append":summary=w("append hängt "+first+" als einen einzigen Eintrag an "+m.receiver+" an.",
                "append adds "+first+" as one item at the end of "+m.receiver+".");break;
            case "extend":summary=w("extend hängt die Einträge aus "+first+" einzeln an die Liste an.","extend appends each item from "+first+" to the list.");break;
            case "insert":summary=w("insert fügt "+arg(1)+" an der mit "+first+" angegebenen Stelle ein.","insert adds "+arg(1)+" at the position specified by "+first+".");break;
            case "sort":summary=w("sort ordnet die vorhandene Liste direkt. sorted erzeugt eine neue Liste.","sort rearranges this list in place. sorted creates a new list.");break;
            case "reverse":summary=w("reverse kehrt die Reihenfolge direkt in dieser Liste um.","reverse reverses this list in place.");break;
            case "remove":summary=w("remove entfernt das erste Element, das gleich "+first+" ist.","remove deletes the first item equal to "+first+".");break;
            case "pop":summary=m.owner==="dict"?w("pop entfernt den Schlüssel "+first+" und liefert seinen Wert."+(m.args[1]?" Fehlt der Schlüssel, kommt "+fallback+" zurück.":""),
                "pop removes the key "+first+" and returns its value."+(m.args[1]?" A missing key returns "+fallback+".":"")):
                w("pop entfernt "+(m.args.length?"den Eintrag am Index "+first:"den letzten Eintrag")+" und gibt ihn zurück.",
                    "pop removes and returns "+(m.args.length?"the item at index "+first:"the last item")+".");break;
            case "copy":summary=w("copy legt ein neues äußeres Objekt an. Darin enthaltene Objekte bleiben dieselben.","copy creates a new outer object. The objects inside it are shared.");break;
            case "add":summary=w("add nimmt "+first+" in die Menge auf. Ein vorhandener Wert erscheint nur einmal.","add includes "+first+" in the set. An existing element appears only once.");break;
            case "discard":summary=w("discard entfernt "+first+", falls der Wert in der Menge vorkommt.","discard removes "+first+" if it is in the set.");break;
            case "union":summary=w("union sammelt alle Werte aus den beteiligten Mengen einmal.","union collects all distinct values from the inputs.");break;
            case "intersection":summary=w("intersection behält Werte, die in allen beteiligten Mengen vorkommen.","intersection keeps the values common to all inputs.");break;
            case "difference":summary=w("difference behält die Werte der ersten Menge, die in keiner weiteren vorkommen.","difference keeps the original values absent from the other inputs.");break;
            case "symmetric_difference":summary=w("symmetric_difference behält die Werte, die in genau einer der beiden Mengen vorkommen.","symmetric_difference keeps values present in exactly one of the two sets.");break;
            case "issubset":summary=w("issubset prüft, ob alle Werte dieser Menge auch in "+first+" vorkommen.","issubset checks whether all values in this set also occur in "+first+".");break;
            case "issuperset":summary=w("issuperset prüft, ob diese Menge alle Werte aus "+first+" enthält.","issuperset checks whether this set contains every value in "+first+".");break;
            case "isdisjoint":summary=w("isdisjoint liefert True, wenn die Mengen keinen gemeinsamen Wert haben.","isdisjoint returns True when the inputs have no values in common.");break;
            default:
                summary=w(name+" prüft, ob "+tests[name][0]+".",name+" checks whether "+tests[name][1]+".");
                details.push(w("Ein leerer Text ergibt False.","Empty text gives False."));
                if(["islower","isupper"].includes(name)){details.push(w("Mindestens ein Zeichen muss Groß- und Kleinschreibung kennen.",
                    "There must be at least one cased letter."));}
                if(name==="isidentifier"){details.push(w("Schlüsselwörter wie if können diese Form haben und trotzdem reserviert sein.",
                    "Keywords like if can have this form and still be reserved."));}
        }
        const mutating=["append","extend","insert","sort","reverse","remove","add","discard"].includes(name);
        if(mutating){summary+=w(" Der Aufruf selbst liefert None."," The call itself returns None.");}
        if(m.discarded && m.owner==="str"){summary+=w(" Das Ergebnis wird hier nicht gespeichert."," This result is discarded.");}
        const route=[{label:w("Ausgangswert","Starting value"),text},{label:"."+name+"()",text:out}];
        if(binding){
            route.push({label:w("Gespeichert in","Stored in"),text:binding});
            if(mutating){summary+=w(" Darum steht in "+binding+" jetzt None."," This is why "+binding+" is now None.");}
        }
        return {title,summary,brief,details,route,method:m,mutating};
    }

    function describe(steps,at,lang){
        const e=steps[at],i=e.info,w=(de,en)=>word(lang,de,en);
        if(i.omitted){return;}
        const bindings=names=>(names||[]).filter(k=>Object.hasOwn(frame(e)?.vars||{},k))
            .map(k=>({label:k,text:readable(frame(e).vars[k],e,lang)}));
        if(e.kind==="choice"){
            return {title:w("Welchen Wert wählt Python?","Which value does Python choose?"),
                summary:w("Die Prüfung "+i.test+" ist "+(i.taken?"wahr":"falsch")+". Python wertet jetzt "+i.selected+" aus.",
                    "The test "+i.test+" is "+(i.taken?"true":"false")+". Python now evaluates "+i.selected+"."),
                route:[{label:w("Prüfung","Test"),text:i.test+" → "+(i.taken?"True":"False")},
                    {label:w("Gewählt","Selected"),text:i.selected},{label:w("Ausgelassen","Skipped"),text:i.skipped}]};
        }
        if(e.kind==="match_case" || e.kind==="match_none"){
            const subject=i.subjectValue && i.subject!==value(i.subjectValue)?i.subject+" → "+value(i.subjectValue):i.subject;
            const route=[{label:w("Geprüft","Checked"),text:subject}];
            if(e.kind==="match_none"){
                return {title:w("Kein Fall gewählt","No case selected"),route,
                    summary:w("Kein Muster zusammen mit seiner möglichen Zusatzbedingung passt. Python geht hinter match weiter.",
                        "No pattern with its optional guard matched. Execution continues after match.")};
            }
            route.push({label:w("Passendes Muster","Matching pattern"),text:i.pattern});
            if(i.guard){route.push({label:w("Zusatzbedingung erfüllt","Guard passed"),text:i.guard});}
            route.push(...bindings(i.names));
            return {title:w("Dieser Fall passt","This case matches"),route,
                summary:w("Python führt die Zeilen dieses Falls aus. Spätere Fälle werden übersprungen.",
                    "Python runs the statements in this case. Later cases are skipped.")};
        }
        if(e.kind==="iteration" && i.bindings?.length){
            return {title:w("Die Werte dieser Runde","Values in this iteration"), route:bindings(i.bindings),
                summary:w("In Runde "+i.progress.count+" verteilt Python den nächsten Eintrag auf "+i.target+".",
                    "In iteration "+i.progress.count+", Python unpacks the next item into "+i.target+".")};
        }
        if(e.kind==="await_result"){
            return {title:w("Das Ergebnis liegt vor","The result is ready"),awaited:true,
                summary:root.PLVLesson.explain(steps,at,lang),
                route:[{label:w("Gewartet auf","Awaited"),text:i.awaitable},{label:w("Ergebnis","Result"),text:readable(e.value,e,lang)}]};
        }
        if(i.slice){return sliceStory(e,lang);}
        if(e.kind==="access" && i.index){return indexStory(e,lang);}
        if(PLVModel.textJoin(e)){return joinStory(steps,at,lang);}
        if(e.kind==="value" && i.sourceKind==="SignedNumber"){
            const role={lower:w("Start","start"),upper:w("Stoppgrenze","stop boundary"),step:w("Schrittweite","step size")};
            const output=value(e.value);
            return {title:w("Zahl mit Vorzeichen","Signed number"),route:[],
                summary:i.bound?w("In "+i.bound.access+" ist "+output+" die Angabe für "+role[i.bound.part]+".",
                    "In "+i.bound.access+", "+output+" is the "+role[i.bound.part]+"."):
                    w("Python liest "+i.expr+" als Zahl mit dem Wert "+output+".","Python reads "+i.expr+" as the number "+output+"."),
                details:[w("Das Vorzeichen vor der Zahl gehört zu diesem Ausdruck.","The sign in front of the number is part of this expression.")]};
        }
        if(e.kind==="line" && i.syntax){
            const explanations={
                With:["Einen with-Block ausführen","Run a with block","Der with-Block verwendet "+i.expr+". Beim Verlassen des Blocks ruft Python die zugehörige Abschlussmethode auf.","The with block uses "+i.expr+". Python calls its exit method when leaving the block."],
                AsyncWith:["Einen asynchronen with-Block ausführen","Run an async with block","Python kann beim Eintritt in diesen Block und beim Aufräumen auf "+i.expr+" warten.","Python can wait when entering this block and when cleaning up "+i.expr+"."],
                Try:["Code mit Fehlerbehandlung","Run protected code","Python versucht die eingerückten Anweisungen. Was bei einem Fehler oder beim Verlassen passiert, legen die folgenden Blöcke fest.","Python tries the indented statements. The following clauses specify what happens on an error or on exit."],
                TryStar:["Eine Gruppe von Fehlern behandeln","Handle a group of exceptions","Die except*-Blöcke können passende Teile einer Fehlergruppe einzeln behandeln.","Each except* clause can handle a matching part of an exception group."],
                Assert:["Eine Annahme prüfen","Check an assumption","Python prüft "+i.expr+". Ist das Ergebnis falsch, löst assert einen AssertionError aus.","Python checks "+i.expr+". If it is false, assert raises AssertionError."],
                Match:["Ein passendes Muster suchen","Look for a matching pattern","Python vergleicht den Wert von "+i.expr+" mit den case-Mustern. Der erste passende Fall mit erfüllter Zusatzbedingung läuft.","Python checks "+i.expr+" against the case patterns. It runs the first matching case whose guard, if present, passes."],
                Raise:["Eine Ausnahme auslösen","Raise an exception","Mit raise löst das Programm eine Ausnahme aus oder gibt die laufende Ausnahme erneut weiter.","raise starts an exception or re-raises the current one."],
                Pass:["Diese Stelle überspringen","Do nothing here","pass ist ein Platzhalter. Diese Anweisung ändert keinen Wert.","pass is a placeholder. This statement changes no values."]
            };
            const text=Object.hasOwn(explanations,i.syntax)?explanations[i.syntax]:null;
            if(text){return {title:w(text[0],text[1]),summary:w(text[2],text[3]),route:[]};}
        }
        const result=e.kind==="result"?e:sourceStep(steps,at,i.fromStep);
        if(e.kind==="loop_start" && i.progress?.range){
            const args=result?.info.builtin?.name==="range"?result.info.builtin.args:null;
            return rangeStory(i.progress.range.map(String),args,i.target,lang);
        }
        if(!["assign","loop_start","result"].includes(e.kind)){return;}
        const binding=e.kind==="assign" && !i.op && i.names?.length===1 && i.expr===i.names[0] ? i.names[0] : null;
        if(result?.info.deferred && !result.info.builtin){
            const forms={coroutine:w("Coroutine","coroutine"),generator:w("Generator","generator"),async_generator:w("asynchroner Generator","async generator")};
            const coroutine=result.info.deferred==="coroutine";
            const route=[{label:w("Aufruf","Call"),text:result.info.expr},{label:w("Geliefert","Returned"),text:forms[result.info.deferred]}];
            if(binding){route.push({label:w("Gespeichert in","Stored in"),text:binding});}
            return {title:coroutine?w("Asynchrone Arbeit erhalten","Receive asynchronous work"):w("Eine Quelle für Werte erhalten","Receive a source of values"),
                summary:coroutine?w("Der Aufruf liefert eine Coroutine. await oder eine eingeplante Aufgabe kann sie ausführen.",
                    "The call returns a coroutine. It can run when awaited or scheduled as a task."):
                    w("Der Aufruf liefert einen Generator. Der nächste Wert entsteht beim Abrufen.","The call returns a generator. Its next value is produced on demand."),route};
        }
        if(result?.info.method){return methodStory(result,lang,binding);}
        if(result?.info.builtin){
            const story=builtinStory(steps,e.kind==="result"?at:i.fromStep,result,lang);
            if(binding){
                story.route.push({label:w("Unter diesem Namen merken","Store under this name"),text:binding});
                story.summary+=w(" Diesen Wert bekommt "+binding+"."," This value goes into "+binding+".");
            }
            return story;
        }
        if(binding && result){
            const text=readable(result.value,result,lang);
            return {title:w("Ein Ergebnis in "+binding+" speichern","Store a result in "+binding),
                summary:w("Der Aufruf "+result.info.expr+" liefert "+text+". Python legt diesen Wert unter dem Namen "+binding+" ab.",
                    "The call "+result.info.expr+" returns "+text+". Python stores this value under the name "+binding+"."),
                route:[{label:w("Aufruf","Call"),text:result.info.expr},{label:w("Rückgabe","Return value"),text},{label:w("Variable","Variable"),text:binding}]};
        }
        if(e.kind==="assign" && binding){
            const evidence=root.PLVLesson.evidenceFor(steps,at);
            const final=evidence.at(-1);
            if(final?.kind==="await_result" && final.info.expr===i.rhs){
                return {title:w("Das Ergebnis in "+binding+" speichern","Store the result in "+binding),awaited:true,
                    summary:w("Der erwartete Vorgang ist fertig. "+binding+" erhält sein Ergebnis.","The awaited work has finished. Its result goes into "+binding+"."),
                    route:[{label:w("Gewartet auf","Awaited"),text:final.info.awaitable},{label:binding,text:readable(final.value,final,lang)}]};
            }
            if(final?.kind==="collection" && final.info.plan && final.info.expr===i.rhs){
                const route=[];
                for(const generator of final.info.plan){
                    route.push({label:w("Je ein Wert aus ","Each item from ")+generator.source,text:generator.target});
                    for(const filter of generator.filters){route.push({label:w("Nur wenn","Keep if"),text:filter});}
                }
                const entryLabel=final.info.unpack==="mapping"?w("Schlüssel und Werte übernehmen","Include key-value pairs"):
                    final.info.unpack==="items"?w("Elemente einzeln übernehmen","Include each item"):w("Eintrag bilden","Build entry");
                route.push({label:entryLabel,text:final.info.element},{label:binding,text:readable(final.value,final,lang)});
                const examples=[];
                if(Number.isInteger(final.info.filterSite)){
                    const target=final.info.plan[0].target,owner=frame(e)?.id,seen=new Set();
                    const operators={Lt:"<",LtE:"<=",Gt:">",GtE:">=",Eq:"==",NotEq:"!=",In:"in",NotIn:"not in",Is:"is",IsNot:"is not"};
                    for(let n=i.start;n<at && examples.length<2;n++){
                        const step=steps[n],scope=frame(step);
                        if(step.kind!=="compare" || step.info.filterSite!==final.info.filterSite || step.value?.type!=="bool" ||
                            !scope || (scope.id!==owner && step.stack.at(-2)?.id!==owner) || !Object.hasOwn(scope.vars,target)){continue;}
                        const [left,right]=step.info.operands||[],op=operators[step.info.op];
                        if(!op || left?.value===undefined || right?.value===undefined || seen.has(step.value.value)){continue;}
                        seen.add(step.value.value);
                        examples.push({item:target+" = "+readable(scope.vars[target],step,lang),check:left.value+" "+op+" "+right.value,
                            outcome:step.value.value==="True"?w("behalten","kept"):w("ausgelassen","skipped")});
                    }
                }
                return {title:w("Einträge für "+binding+" sammeln","Collect entries for "+binding),collectionPlan:true,examples,
                    summary:w("Python sammelt die Ergebnisse in "+binding+". Die fertige Sammlung enthält "+final.info.count+" "+(final.info.count===1?"Eintrag.":"Einträge."),
                        "Python collects the results in "+binding+". The finished collection contains "+final.info.count+(final.info.count===1?" entry.":" entries.")),route};
            }
            if(final?.info.expr===i.rhs && final?.info.slice){return sliceStory(final,lang,binding);}
            if(final?.info.expr===i.rhs && final?.info.index){return indexStory(final,lang,binding);}
            if(final?.info.expr===i.rhs && PLVModel.textJoin(final)){return joinStory(steps,steps.lastIndexOf(final,at),lang,binding);}
            if(final?.kind==="format_text" && final.info.expr===i.rhs){
                return {title:w("Text für "+binding+" zusammensetzen","Build text for "+binding),
                    summary:root.PLVLesson.explain(steps,steps.lastIndexOf(final,at),lang),
                    route:[{label:w("Textvorlage","Template"),text:i.rhs},{label:binding,text:readable(final.value,final,lang)}]};
            }
            if(final && ["calc","compare","access"].includes(final.kind) && final.info.expr===i.rhs){
                const resultText=readable(final.value,final,lang);
                const route=(final.info.operands||[]).map(v=>({label:v.expr,text:value(v)}));
                route.push({label:final.info.expr,text:resultText},{label:w("Variable","Variable"),text:binding});
                return {title:w("Den Wert für "+binding+" bestimmen","Find the value for "+binding),route};
            }
        }
    }
    root.PLVStory={describe};
})(globalThis);
