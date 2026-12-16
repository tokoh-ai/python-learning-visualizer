/* Keep observations separate from possible intentions. No recorded answer is interpolated. */
(function(root){
    "use strict";
    const labels={
        tested:["Bedingung geprüft","Tested the condition"],"new-answer":["Neue Antwort gespeichert","Stored the new answer"],
        ends:["Ausführung endet hier","Execution ends here"],asked:["Eingabe abgefragt","Asked for input"],
        saved:["Wert gespeichert","Stored the value"],"no-match":["Kein Treffer","No match"],
        "not-found":["Suche fehlgeschlagen","Search failed"],searched:["Suche in anderer Liste","Search in a different sequence"],
        earlier:["Früherer Aufruf","Earlier call"],changed:["Inhalt geändert","Changed the contents"],
        again:["Nächster Aufruf","Next call"],called:["Funktion gestartet","Entered the function"],
        printed:["Text ausgegeben","Printed text"],"ends-none":["Rückgabe ist None","Returns None"],
        branch:["Spätere Bedingung","Later condition"],true:["Ergebnis ist True","Result is True"],
        false:["Ergebnis ist False","Result is False"],fallback:["Anderer Zweig beginnt","Alternative starts"],
        position:["Position bestimmt","Found the position"],read:["Wert gelesen","Read a value"],
        loop:["Schleife gestartet","Entered the loop"],break:["Schleife verlassen","Left the loop"],
        "next-iteration":["Nächster Durchlauf","Next iteration"],exhausted:["Schleife beendet","Loop finished"],
        "first-check":["Erste Prüfung","First test"],same:["Gleicher Wert","Same value"],
        reset:["Wert zurückgesetzt","Reset the value"],compared:["Werte verglichen","Compared values"],
        calculated:["Ergebnis berechnet","Calculated result"],unused:["Ergebnis ungenutzt","Unused result"],
        overwritten:["Wert ersetzt","Replaced the value"],caught:["Fehler abgefangen","Caught an error"],
        ignored:["Keine weitere Aktion","No further action"],exits:["Block verlassen","Left this block"],
        unreachable:["Nicht erreichbar","Unreachable"],"saved-none":["None gespeichert","Stored None"],
        "no-rounds":["Kein Durchlauf","No iterations"],"inner-return":["Innerer Aufruf liefert Wert","Inner call returns a value"],
        "first-return":["Erste Rückgabe vorbereitet","First return prepared"],"final-return":["Tatsächliche Rückgabe","Actual return"],
        combined:["Folgen verbunden","Sequences combined"]
    };
    function describe(item,lang){
        const d=item.data, v=d.var, fn=d.fn+"()", m=d.method+"()";
        const w=(de,en)=>lang==="en"?en:de;
        const hint=(title,fact,tip,example)=>({title,fact,tip,example});
        switch(item.rule){
        case "retry":
            return hint(w("Die neue Antwort bleibt ungenutzt","The new answer is left unused"),
                w("Python speichert die Antwort in "+v+". Dann endet "+fn+", ohne die neue Eingabe zu prüfen.",
                    "Python stores the answer in "+v+". Then "+fn+" ends without checking the new input."),
                d.textForNumber?w("Die erste Prüfung bekam eine Zahl. Die neue Antwort ist Text. Soll sie dieselbe Prüfung durchlaufen? Wandle sie vorher in eine passende Zahl um und fange ungültige Eingaben ab. Für mehrere Versuche eignet sich eine while-Schleife.",
                    "The first check received a number. The new answer is text. Should it go through the same check? Convert it to a number first and handle invalid input. A while loop works well for repeated attempts."):
                d.result?w("Soll auch der nächste Versuch ein Ergebnis liefern? Mit return gibst du die Antwort des erneuten Aufrufs an die erste Aufrufstelle zurück. Für viele Versuche eignet sich eine while-Schleife.",
                    "Should the next attempt also give a result? Use return to send that result back to the original caller. A while loop works well for many attempts."):
                    w("Soll die neue Antwort wieder durch dieselbe Prüfung laufen? Du kannst sie unten im Zweig an die Funktion übergeben. Für viele Versuche eignet sich eine while-Schleife, damit sich die Aufrufe nicht stapeln.",
                    "Should the same check run again? Pass the new answer to the function at the end of this branch. For many attempts, a while loop avoids piling up calls."),
                d.textForNumber?undefined:(d.result?"return ":"")+d.fn+"("+v+")");
        case "unused-test":
            return hint(w("Das Prüfergebnis bleibt ungenutzt","The check result is not used"),
                w(fn+" liefert "+d.result+". Die aufrufende Zeile trifft damit keine Entscheidung und speichert das Ergebnis auch nicht.",
                    fn+" returns "+d.result+". The calling line neither acts on this result nor stores it."),
                w("Soll der nächste Schritt davon abhängen? Verwende den Aufruf als Bedingung hinter if. Du kannst das Ergebnis auch mit = speichern und später prüfen.",
                    "Should the next step depend on it? Use the call as an if condition or store the result with = to check it later."));
        case "match-none":
            return hint(w("Kein case passt zur Eingabe","No case matches the input"),
                d.mixed?w("In "+v+" steht ein Text. Alle case-Zweige vergleichen mit ganzen Zahlen. Deshalb läuft keiner davon.",
                    v+" contains text. All case branches match integers, so none of them runs."):
                    w("Kein case passt zum Wert in "+v+". Anschließend endet dieser Programmteil.",
                    "No case matches the value in "+v+". This part of the program then ends."),
                d.mixed?w("Soll die Eingabe Text bleiben? Setze die Ziffern in den case-Zweigen in Anführungszeichen. Für Zahlen kannst du die Eingabe mit int() umwandeln und ungültige Angaben abfangen.",
                    "Keeping the input as text? Quote the digits in the case patterns. For numbers, convert with int() and handle invalid input."):
                    w("War das ein geplanter Ausstieg? Ein letzter Zweig mit case _ kann alle übrigen Eingaben auffangen.",
                    "Was that an intended exit? A final case _ can handle any other input."));
        case "answer":
            return hint(d.sensitive?w("Die Eingabe wird hier nicht geprüft","This input is not checked here"):
                w("Die Antwort bleibt ungenutzt","The answer is not used"),
                w("Die Eingabe landet in "+v+". "+(d.fn?fn:"Das Hauptprogramm")+" liest diesen Namen danach nicht mehr.",
                    "The answer goes into "+v+". "+(d.fn?fn:"The main program")+" does not read that name again."),
                d.sensitive?w("Soll diese Antwort den Zugang bestimmen? Das Abfragen allein prüft keine Berechtigung. Verwende hier nur erfundene Testdaten.",
                    "Should this answer control access? Asking for a value alone does not check permission. Use made-up test data here."):
                    w("Was soll von der Antwort abhängen? Prüfe, wo du sie vergleichen, weitergeben oder mit return zurückgeben möchtest.",
                    "What should depend on this answer? Decide where to compare it, pass it on or return it."));
        case "membership":
            return hint(w("Die Suche nutzt eine andere Liste","The search uses a different sequence"),
                d.failed?w("Die Prüfung schließt "+v+" in "+d.source+" aus. In "+d.other+" fehlt der Wert ebenfalls. Deshalb scheitert "+m+" mit ValueError.",
                    "The check rules out "+v+" in "+d.source+". It is missing from "+d.other+" too, so "+m+" raises ValueError."):
                    w("Wenn ein Wert in "+d.source+" fehlt, kann er auch in "+d.other+" fehlen. Dann würde "+m+" mit ValueError abbrechen.",
                    "A value missing from "+d.source+" might also be absent from "+d.other+". Then "+m+" would raise ValueError."),
                w("Teste einen Wert, den keine der beiden Listen enthält. Soll die Suche nur bei einem Treffer beginnen? Prüfe die Liste, in der du suchst.",
                    "Try a value that neither sequence contains. Should the search only run on a match? Check the sequence you search."),
                "if "+v+" in "+d.other+":");
        case "no-choice":
            return hint(w("Für diese Auswahl folgt keine Aktion","No action follows this choice"),
                w("Für "+v+" traf keine der geprüften Bedingungen zu. Danach endete dieser Programmteil.",
                    "None of the tested conditions matched "+v+". This part of the program then ended."),
                w("Ist das ein gewünschter Ausstieg? Für weitere gültige Optionen kannst du elif nutzen. Ein else kann auf eine unbekannte Eingabe reagieren.",
                    "Is this an intended exit? Use elif for other valid choices. An else branch can handle unknown input."));
        case "overwrite":
            return hint(w("Der erste Wert wird ersetzt","The first value gets replaced"),
                w("Zwei Zeilen schreiben nacheinander in "+v+". Die zweite liest den ersten Wert vorher nicht.",
                    "Two lines assign to "+v+" in succession. The second does not read the previous value."),
                w("Brauchst du beide Werte? Gib ihnen verschiedene Namen oder verwende den ersten vor der zweiten Zuweisung.",
                    "Do you need both values? Give them different names or use the first before the second assignment."));
        case "no-call":{
            const label=d.method?v+"."+d.method:v;
            return hint(w("Die Klammern für den Aufruf fehlen möglicherweise","Did you mean to call this function?"),
                d.condition?w("Python prüft "+label+" selbst. Dieses Funktionsobjekt gilt als wahr. Der Code darin läuft hier nicht.",
                    "Python tests "+label+" itself. This function object is truthy. Its code does not run here."):
                    w("In dieser Zeile steht "+label+" allein. So wird die Funktion nur nachgeschlagen und ihr Code läuft nicht.",
                    "On this line "+label+" stands alone. Python looks it up without running its code."),
                w("Wenn du das Ergebnis brauchst, ergänze die Aufrufklammern und die nötigen Argumente.",
                    "If you need the result, add parentheses and any required arguments."));
        }
        case "unused-compare":
            return hint(w("Der Vergleich ändert keinen Wert","A comparison changes no value"),
                w("== vergleicht zwei Werte. Python berechnet die Antwort und verwirft sie. "+v+" bleibt unverändert.",
                    "== compares two values. Python discards the answer. "+v+" stays unchanged."),
                w("Soll "+v+" einen neuen Wert erhalten? Dafür dient ein einzelnes =. Für eine Entscheidung gehört der Vergleich in eine Bedingung.",
                    "Want to give "+v+" a new value? Use a single =. For a decision, use the comparison in a condition."));
        case "unused-math":{
            const op={Add:"+",Sub:"-",Mult:"*",Div:"/"}[d.op];
            return hint(w("Das Rechenergebnis geht verloren","The calculation result is lost"),
                w("Die Rechnung liefert einen Wert. "+v+" behält aber den alten Wert.",
                    "The calculation produces a result. "+v+" keeps its previous value."),
                w("Soll sich "+v+" ändern? Speichere das Ergebnis mit = oder nutze "+op+"=.",
                    "Should "+v+" change? Assign the result with = or use "+op+"=."));
        }
        case "discarded":
            return hint(w("Das Ergebnis wird nicht übernommen","The result is discarded"),
                w((d.fn?fn:m)+" liefert ein Ergebnis, das diese Zeile weder speichert noch weitergibt.",
                    (d.fn?fn:m)+" produces a result that this line neither stores nor passes on."),
                d.method && ["strip","upper","lower","lstrip","rstrip","replace"].includes(d.method)?
                    w("Text bleibt in Python unverändert. Speichere den neuen Text mit =, wenn du ihn danach verwenden möchtest.",
                        "Python strings cannot be changed in place. Assign the new string with = if you need it later."):
                    w("Möchtest du das Ergebnis sehen oder weiterverwenden? Du kannst es ausgeben, speichern oder zurückgeben.",
                        "Do you want to see or use the result? Print it, save it or return it."));
        case "stored-none":
            return hint(w("In "+v+" landet None",v+" receives None"),
                w(m+" arbeitet direkt am vorhandenen Objekt und liefert None zurück. Die Zuweisung speichert dieses None in "+v+".",
                    m+" works on the existing object and returns None. The assignment stores that None in "+v+"."),
                w("Willst du das geänderte Objekt behalten? Führe die Methode ohne Zuweisung aus und verwende danach den ursprünglichen Namen.",
                    "Want to keep the changed object? Call the method without an assignment and keep using the original name."));
        case "tested-none":
            return hint(w("Die Änderung ergibt kein Ja oder Nein","The change does not return a yes or no"),
                w(m+" arbeitet direkt am Objekt. Als Ergebnis kommt None zurück. Die Bedingung gilt deshalb als falsch.",
                    m+" works on the object itself. It returns None, so the condition is false."),
                w("Führe die Änderung in einer eigenen Zeile aus. Prüfe anschließend die Eigenschaft, auf die es dir ankommt.",
                    "Make the change on its own line. Then test the property that matters to you."));
        case "zip-short":
            return hint(w("zip endet mit der kürzesten Folge","zip stops at the shortest sequence"),
                w("Die Längen sind "+d.counts.join(", ")+". Hier entstehen "+Math.min(...d.counts)+" Gruppen. Für die übrigen Einträge fehlt ein Gegenstück.",
                    "The lengths are "+d.counts.join(", ")+". This produces "+Math.min(...d.counts)+" groups. Remaining items lack a partner."),
                w("Soll jeder Eintrag ein Gegenstück haben? Vergleiche die Längen. Mit strict=True meldet zip beim vollständigen Durchlaufen ungleiche Längen als Fehler.",
                    "Does every item need a partner? Check the lengths. With strict=True, consuming the whole zip reports mismatched lengths as an error."));
        case "recursive":
            return hint(w("Der innere Aufruf liefert einen Wert, der äußere None","The inner call returns a value, the outer one returns None"),
                w(fn+" ruft sich selbst auf. Das innere Ergebnis kommt an, wird aber verworfen. Der äußere Aufruf endet hier mit None.",
                    fn+" calls itself. The inner result arrives but is ignored. The outer call ends here with None."),
                w("Soll das Ergebnis bis zum ersten Aufruf zurückkommen? Überlege, ob du vor dem erneuten Aufruf return brauchst oder mit dem Ergebnis weiterrechnen möchtest.",
                    "Should the result reach the first caller? Consider returning the recursive call or using its value in a further calculation."));
        case "finally-return":
            return hint(w("Das zweite return ersetzt das erste","The second return replaces the first"),
                w("Vor dem Verlassen der Funktion läuft finally. Sein return bestimmt hier den Wert, der wirklich zurückkommt.",
                    "The finally block runs before leaving the function. Its return sets the value that reaches the caller."),
                w("Soll die erste Rückgabe erhalten bleiben? Nutze finally für das Aufräumen und prüfe, ob das zweite return nötig ist.",
                    "Should the first result be kept? Use finally for cleanup and check whether it needs its own return."));
        case "stored-print":
            return hint(w("Ausgabe und Ergebnis sind verschieden","Printed text and return value differ"),
                w("print() zeigt etwas an und liefert None zurück. Genau dieses None steht jetzt in "+v+".",
                    "print() shows text and returns None. It is that None which goes into "+v+"."),
                w("Speichere zuerst den gewünschten Wert und gib ihn in einer weiteren Zeile mit print aus.",
                    "Store the value first and print it on a separate line."));
        case "missing-return":case "print-return":{
            const prints=item.rule==="print-return";
            return hint(prints?w("Die Ausgabe kommt nicht als Wert zurück","Printed output is not returned"):
                w("Dieser Weg endet ohne Ergebnis","This path has no return value"),
                w((prints?fn+" gibt Text aus. ":fn+" hat auf einem anderen Weg ein return mit Wert. ")+
                    (d.assigned?"Hier erhält "+v+" den Wert None.":"Hier erhält die Bedingung None. Das gilt als falsch."),
                    (prints?fn+" prints text. ":fn+" has another path with a value to return. ")+
                    (d.assigned?"Here "+v+" receives None.":"Here the condition receives None, which is false in a test.")),
                w("Soll hier ein Wert ankommen? Lege mit return fest, was die Funktion auf diesem Weg zurückgibt. Auch None kann beabsichtigt sein.",
                    "Should the caller get a value? Use return to specify what this path returns. None may also be intentional."));
        }
        case "mutable-default":
            return hint(w("Zwei Aufrufe teilen sich einen Startwert","Two calls share a default"),
                w("Der erste Aufruf änderte "+v+". Beim späteren Aufruf von "+fn+" ist derselbe Inhalt noch da.",
                    "An earlier call changed "+v+". The later call to "+fn+" still sees that content."),
                w("Python erstellt den Standardwert beim Definieren der Funktion. Für einen frischen Start kannst du None als Standard wählen und das Objekt im Funktionskörper neu anlegen.",
                    "Python creates the default when the function is defined. For a fresh start, use None as the default and create the object inside the function."));

        case "literal-condition":case "opposites":{
            const union=d.op==="or", answer=union?"True":"False";
            const literal=item.rule==="literal-condition";
            return hint(w("Diese Prüfung ergibt immer "+answer,"This test always gives "+answer),
                literal?w("Nach "+d.op+" steht "+d.value+" allein. Wenn Python diesen Teil erreicht, gilt er als "+(union?"wahr.":"falsch."),
                    "After "+d.op+", "+d.value+" stands on its own. If Python reaches this part it is "+(union?"true.":"false.")):
                    w("Für den beobachteten Typ von "+v+" "+(union?"ist mindestens ein Teil immer wahr.":"können beide Teile nie gleichzeitig wahr sein."),
                    "For the observed type of "+v+(union?", at least one test always passes.":", the two tests cannot both pass.")),
                literal?w("Soll auch der zweite Wert mit "+v+" verglichen werden? Schreibe den zweiten Vergleich vollständig aus.",
                        "Should the second value also be compared with "+v+"? Write out that comparison too."):
                    w("Probiere die beiden Grenzen und einen Wert dazwischen. Bei and müssen beide Prüfungen zutreffen, bei or reicht eine.",
                        "Try the two boundary values and a value between them. With and both tests must pass. With or one is enough."));
        }
        case "shadow":
            return hint(w("Der spätere Zweig kann nicht gewinnen","An earlier branch covers this case"),
                w("Bei diesem Datentyp erfüllt jeder passende Wert für die spätere Bedingung bereits die erste. Python nimmt den ersten Treffer.",
                    "For this type, every value that passes the later test already passes the first. Python takes the first match."),
                w("Soll die engere Bedingung zuerst gelten? Prüfe die Reihenfolge und ob sich die beiden Fälle unterscheiden.",
                    "Should the narrower test come first? Check the order and whether the two cases differ."));
        case "separate":
            return hint(w("Zwei getrennte if-Abfragen","Two independent if statements run"),
                w("Die erste Bedingung war wahr. Danach prüfte Python das nächste if mit demselben Wert und nahm dessen anderen Zweig.",
                    "The first test passed. Python then tested the next if with the same value and took its alternative."),
                w("Darf nur ein Fall laufen? Mit elif gehört die zweite Prüfung zur ersten Entscheidung. Das else gehört sonst nur zum zweiten if.",
                    "Should only one case run? With elif the second test belongs to the first decision. Otherwise else belongs only to the second if."));
        case "find":
            return hint(w("find() liefert eine Position","find() returns a position"),
                d.zero?w("Der Text wurde ganz am Anfang gefunden. Die Position 0 gilt in einer Bedingung als falsch.",
                    "The text was found at the start. Position 0 is false in a condition."):
                    w("Der Text wurde nicht gefunden. find() liefert dann −1. Diese Zahl gilt in einer Bedingung als wahr.",
                    "The text was missing. find() returns −1, which counts as true in a condition."),
                w("Wenn du nur wissen möchtest, ob der Text vorkommt, verwende in. Für eine Position vergleiche das Ergebnis mit −1.",
                    "For a presence test, use in. For a position, check the result against −1."));
        case "text-bool":
            return hint(w("Ein ausgefülltes Textfeld gilt als wahr","Non-empty text is true"),
                w("Python prüft hier, ob der Text leer ist. Auch „Nein“, „False“ und „0“ enthalten Zeichen und ergeben True.",
                    "Python checks if the text is empty. Even “no”, “False” and “0” contain characters and count as True."),
                w("Soll nur eine bestimmte Antwort gelten? Entferne Leerzeichen mit strip() und vergleiche den Text mit der erwarteten Antwort.",
                    "Do you require a particular answer? Trim spaces with strip() and compare with the expected text."));
        case "mixed":
            return hint(w("Text und Zahl werden verglichen","Text and a number are compared"),
                w("Ein Text und eine Zahl sind in Python verschieden. Auch der Text „3“ ist mit == nicht gleich der Zahl 3.",
                    "A string and a number are different in Python. Even the string “3” is unequal to the number 3."),
                w("Soll die Antwort eine Zahl sein? Wandle sie vor dem Vergleich mit int() oder float() um und fange ungültige Eingaben ab. Für Text vergleiche mit Text.",
                    "Should the answer be numeric? Convert it with int() or float() before comparing and handle invalid input. For text, compare with text."));
        case "digit-text":
            return hint(w("Die Ziffern werden wie Text sortiert","Digits are ordered as text"),
                w("Python vergleicht Zeichen von links nach rechts. Bei diesen Werten ergibt ein Zahlenvergleich die umgekehrte Antwort.",
                    "Python compares characters from left to right. Comparing these values as numbers gives the opposite answer."),
                w("Möchtest du Größen vergleichen? Verwende dafür Zahlen. Bei Kennnummern mit führenden Nullen kann Text richtig sein.",
                    "Comparing quantities? Use numbers. For identifiers with leading zeros, text may be appropriate."));
        case "identity":
            return hint(w("Geht es um Wert oder Identität?","Value or identity?"),
                w("Die dargestellten Werte sind gleich. is prüft, ob beide Seiten genau dasselbe Objekt sind.",
                    "The displayed values are equal. is tests whether both sides are the very same object."),
                w("Für gleiche Werte verwende ==, für unterschiedliche !=. Bei None ist is None üblich.",
                    "Use == for equal values and != for different values. For None, is None is usual."));
        case "precision":
            return hint(w("Die Zahlen liegen sehr dicht beieinander","The numbers are very close"),
                w(d.left+" und "+d.right+" sind nicht exakt gleich. Beim Rechnen mit Kommazahlen können winzige Rundungsunterschiede entstehen.",
                    d.left+" and "+d.right+" differ. Floating-point arithmetic can introduce tiny rounding differences."),
                w("Wie genau muss der Vergleich sein? Mit math.isclose() kannst du eine passende Toleranz angeben.",
                    "How precise should the comparison be? Use math.isclose() with a suitable tolerance."));
        case "empty-range":
            return hint(w("Die Schleife startet keinen Durchlauf","The loop runs zero times"),
                w("Der Startwert "+d.start+" liegt "+(d.stride>0?"über":"unter")+" der Grenze "+d.stop+". Die Schrittweite "+d.stride+" führt von der Grenze weg.",
                    "The step "+d.stride+" takes the start "+d.start+" away from the limit "+d.stop+"."),
                w("Soll in die andere Richtung gezählt werden? Prüfe das Vorzeichen der Schrittweite und die Reihenfolge von Start und Ende.",
                    "Did you mean to count the other way? Check the sign of the step and the order of the start and stop."));
        case "early-return":case "early-break":{
            const stop=item.rule==="early-break";
            return hint(w("Schon der erste Durchlauf entscheidet","The first iteration already decides"),
                w("Am Anfang gab es "+d.total+" Einträge. "+(stop?"break verlässt die Schleife":"return beendet die ganze Funktion")+" schon beim ersten.",
                    "There were "+d.total+" items at the start. "+(stop?"break exits the loop":"return exits the entire function")+" on the first one."),
                w("Soll die Suche weitergehen? Teste einen Treffer an zweiter Stelle. Ein endgültiges „nicht gefunden“ gehört meist hinter die Schleife.",
                    "Should the search continue? Try a match in second position. A final “not found” usually belongs after the loop."));
        }
        case "loop-target":
            return hint(w("Die nächste Runde setzt "+v+" neu","The next iteration replaces "+v),
                w("Du änderst "+v+" am Ende des Durchlaufs. Beim nächsten Durchlauf setzt for den nächsten Wert aus range ein.",
                    "You change "+v+" at the end of the iteration. The next iteration of for assigns the next value from range."),
                w("Willst du Werte überspringen? Die dritte Zahl in range(start, ende, schritt) steuert die Abstände.",
                    "Want to skip values? The third number in range(start, stop, step) controls the spacing."));
        case "mutating-loop":
            return hint(w("Die Liste ändert sich während der Schleife","The list changes during iteration"),
                w("Die Schleife geht durch "+v+". Dabei wechselt die Länge von "+d.before+" auf "+d.after+". "+
                    (d.before>d.after?"Nachrückende Einträge können übersprungen werden.":"Neue Einträge können ebenfalls an die Reihe kommen."),
                    "The loop is reading "+v+". Its length changes from "+d.before+" to "+d.after+". "+
                    (d.before>d.after?"Items that shift left may be skipped.":"New items may also be visited.")),
                w("Sollen nur die ursprünglichen Einträge geprüft werden? Du kannst über eine Kopie laufen oder die Treffer in einer neuen Liste sammeln.",
                    "Should only the original items be visited? Iterate over a copy or collect matches in a new list."));
        case "short-range":
            return hint(w("Die letzte Position fehlt in range","The last index is outside range"),
                w(v+" hat "+d.n+" Einträge. range stoppt vor "+(d.n-1)+". Genau das ist aber die letzte Position.",
                    v+" contains "+d.n+" items. range stops before "+(d.n-1)+", which is the final index."),
                w("Soll auch der letzte Eintrag vorkommen? Für alle Positionen genügt die Länge als obere Grenze.",
                    "Should the final item be included? Use the length as the upper limit to visit every index."),
                "range(len("+v+"))");
        case "while-still":
            return hint(w("Die Bedingung bleibt gleich","The condition stays the same"),
                w("Bei den ersten drei Prüfungen blieb "+v+" unverändert. Die Aufzeichnung wurde später durch eine Schutzgrenze beendet.",
                    "The value of "+v+" stayed the same for the first three tests. A resource limit later stopped recording."),
                w("Wie kann die Schleife enden? Prüfe, ob "+v+" auch auf einem Weg mit continue aktualisiert wird.",
                    "How can the loop end? Check whether "+v+" is updated on paths with continue too."));
        case "reset-loop":
            return hint(w("Jede Runde beginnt wieder von vorne","Each iteration starts over"),
                w("Die erste Runde ändert "+v+". Am Anfang der nächsten Runde wird der Wert zurückgesetzt.",
                    "The first iteration changes "+v+". The next one resets it at the start."),
                w("Möchtest du über alle Runden sammeln? Dann lege den Startwert vor der Schleife fest. Für getrennte Ergebnisse ist der Neustart sinnvoll.",
                    "Want a running total? Initialize it before the loop. A reset makes sense for separate results."));
        case "plus-assign":
            return hint(w("=+ und += wirken verschieden","=+ and += behave differently"),
                w("Hier weist = einen Wert mit einem Pluszeichen zu. "+v+" erhält wieder denselben Wert.",
                    "Here = assigns a value with a plus sign. "+v+" receives the same value again."),
                w("Willst du etwas zum bisherigen Wert addieren? Schreibe das Plus vor das Gleichheitszeichen, also +=.",
                    "Want to add to the previous value? Put the plus first, as in +=."));
        case "duplicate-key":
            return hint(w("Ein Schlüssel kommt doppelt vor","A key appears twice"),
                w("Im Wörterbuch "+v+" sind zwei Schlüssel für Python gleich. Für diesen Schlüssel bleibt der letzte Wert erhalten.",
                    "Two keys in "+v+" compare equal in Python. The last value for that key is kept."),
                w("Prüfe die Schreibweise. Sollen mehrere Werte zu einem Schlüssel gehören, kannst du sie in einer Liste sammeln.",
                    "Check the spelling. For several values under one key, you can collect them in a list."));
        case "shared":
            return hint(w("Mehrere Plätze zeigen auf dasselbe Objekt","Multiple entries share one object"),
                w("In "+v+" verweisen "+d.n+" Einträge auf dasselbe veränderliche Objekt. Eine Änderung darin ist dann an allen Stellen sichtbar.",
                    d.n+" entries in "+v+" reference the same mutable object. Changes inside it appear at every position."),
                w("Soll jeder Eintrag unabhängig sein? Erzeuge in jedem Schleifendurchlauf ein neues Objekt, etwa mit einem Listenausdruck.",
                    "Want independent entries? Create a new object for each iteration, for example in a list comprehension."));
        case "silent":
            return hint(w("Ein Fehler wurde still übergangen","An error was silently ignored"),
                w("Dieser except-Zweig wurde betreten. pass führt dort keine weitere Aktion aus.",
                    "Execution entered this except block. pass does nothing there."),
                w("Darf das Programm so weiterlaufen? Fange möglichst die erwartete Fehlerart ab und gib bei Bedarf einen Hinweis oder frage erneut.",
                    "Is it safe to continue here? Catch the expected error type and consider a message or retry."));
        case "dead":
            return hint(w("Die nächste Anweisung ist unerreichbar","The next statement is unreachable"),
                w("Nach "+d.op+" läuft die folgende Anweisung im selben Block nie. Sie steht in Zeile "+d.second+".",
                    "After "+d.op+" the next statement in the same block never runs. It is on line "+d.second+"."),
                w("Soll sie vorher passieren oder zu einem anderen Zweig gehören? Prüfe Reihenfolge und Einrückung.",
                    "Should it run earlier or in another branch? Check the order and indentation."));
        default:throw new Error("Unknown observation");
        }
    }
    const role=(key,lang)=>labels[key]?.[lang==="en"?1:0]??"";
    root.PLVLogicText={describe,role};
    if(typeof module!=="undefined" && module.exports){module.exports=root.PLVLogicText;}
})(globalThis);
