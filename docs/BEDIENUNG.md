# Bedienung

## Einen Lauf starten

Der Startbefehl verwendet die aktive gespeicherte Python-Datei beziehungsweise die Datei aus dem Editor-Kontextmenü. Die Erweiterung öffnet eine eigene Registerkarte. Für eine Ansicht neben dem Editor stelle `pythonLearningVisualizer.panel` auf `beside`. Bei ungespeicherten Änderungen kannst du die Datei selbst speichern und dann **Neu starten** wählen. Das Arbeitsverzeichnis des Programms ist der zugehörige Workspace-Ordner, bei einer einzelnen Datei ihr Verzeichnis. Eigene Module im Projekt werden beim Import mit aufgezeichnet.

## In drei Minuten durch dein eigenes Programm

1. Starte die Visualisierung. Neben der hervorgehobenen Zeile zeigt die Grafik, wie ihre Werte zusammenhängen. Bei einer Entscheidung hat der gewählte Weg ein Häkchen. Über die Zeilennummer am Weg kannst du zur nächsten beobachteten Stelle springen. **Schritt erklären** öffnet den ausführlichen Lernschritt. Mit **Weiter** siehst du die nächste beobachtete Aktion. **Zurück** zeigt den früheren Zustand.
2. Erscheint **Python wartet auf deine Eingabe**, beantworte die Frage im farbig umrandeten Feld direkt bei den Abspieltasten. **Eingabe senden** oder Enter setzt Python fort. Die Angabe **bisher** zählt nur die schon verfügbaren Schritte. Nach einer Antwort kann das Programm eine weitere Frage stellen oder viele zusätzliche Schritte aufzeichnen. Währenddessen kannst du den bisherigen Ablauf ansehen. Bist du am vorläufigen Ende, führt **Zur Eingabe** direkt ins Feld. Auch bei eingeklappter Konsole bleibt es sichtbar. Ist die Visualisierung verdeckt, erhältst du bei einer neuen Frage einen Hinweis von VS Code.
3. Bei einer Rechnung oder Entscheidung öffne **Schritt erklären → Einzelschritte ansehen**. Gehe mit den Pfeiltasten durch die tatsächlich gelesenen Werte. **Zurück zum Lernschritt** bringt dich zur Zusammenfassung. Bei verschachtelten Schleifen stehen die Durchläufe und ihre Werte von außen nach innen beieinander. **Zum nächsten Durchlauf** und **Zum Schleifenaustritt** springen innerhalb desselben Funktionsaufrufs zu bereits aufgezeichneten Ereignissen. Der Austritt kann auch eine Rückgabe oder ein abgefangener Fehler sein.

**Erste Schritte** öffnet diese Orientierung direkt in der Erweiterung. Enthält deine Aufzeichnung eine Entscheidung, kannst du von dort direkt zu einem echten Beispiel aus deinem Lauf springen. **Werkzeuge → Variablen und Objekte** beantwortet „Welche Werte haben meine Variablen hier?“. **Werkzeuge → Suche und Verlauf** beantwortet „Wann hat sich ein Wert geändert?“.

Bei `preis = 4` siehst du, wie die Variable angelegt wird. Bei `preis = preis + 2` kannst du verfolgen, wann Python den bisherigen Wert 4 liest, 2 addiert und das Ergebnis 6 unter demselben Namen ablegt. Bei einer Funktionsdefinition erklärt die Ansicht, welche Zeilen zur Funktion gehören. Am tatsächlichen Aufruf zeigt **Was macht dieser Aufruf?** die beobachteten Aktionen mit Zeilennummern und Sprungzielen.

## Wenn das Programm anders reagiert als erwartet

Warte, bis das Programm endet. Öffne **Logik prüfen**. Falls das Programm noch auf eine Eingabe wartet, beantworte zuerst die Frage. Der Knopf zeigt die Zahl der gefundenen Hinweise. Ein Hinweis stellt die beteiligten Schritte zusammen. Folge einem Pfeil zur betreffenden Stelle, um dir dort die Werte anzusehen. Du kannst jederzeit wieder zur Prüfung zurückkehren.

Hattest du eine bestimmte Ausgabe erwartet? Wähle **Eigene Erwartung → Text in der Ausgabe**, trage zum Beispiel `Richtig!` ein und wähle **Mit dem Lauf vergleichen**. Ebenso kannst du die Anzahl der Fragen oder Funktionsaufrufe, den Endwert einer Variablen, einen Listeneintrag, die Listenlänge und das Erreichen einer Zeile prüfen. Die Antworten gelten jeweils für diesen einen Lauf. Für eine andere Testeingabe wähle **Neu starten**.

Das [Beispiel mit zwei Antworten](LOGIK.md) zeigt den Unterschied zwischen einer erneuten Eingabe und einer erneuten Prüfung. Dort findest du auch weitere Übungsfälle.

## Ein Aufruf im anderen

```python
text = "rot  grün blau"
anzahl = len(text.split())
print(anzahl)
```

Lies die zweite Zeile von innen nach außen. Im Lernschritt stehen die beiden Rechnungen untereinander.

| Was passiert? | Ergebnis |
| --- | --- |
| `text.split()` trennt die Wörter. Die beiden Leerzeichen hinter `rot` gelten hier zusammen als Trennung. | `['rot', 'grün', 'blau']` |
| `len` bekommt diese Liste und zählt ihre Einträge. | `3` |
| Das Gleichheitszeichen weist der Variablen `anzahl` den Wert zu. | `anzahl = 3` |

Wechsle nun zu `text.split(" ")`. Zwischen den beiden Leerzeichen ist ein leeres Stück `''`. Es ist im Ergebnis hervorgehoben und zählt als eigener Eintrag. Deshalb kommt jetzt `4` heraus. Mit der Maus oder der Tabulatortaste kannst du jeder Rechnung den passenden Teil der Codezeile zuordnen. Öffne die Rechnung mit einem Klick oder mit Enter. Bei längeren Ketten stehen die übrigen Rechnungen unter **Weitere Zwischenergebnisse**.

### Warum springt Python in eine andere Funktion?

Öffne [woerter.py](../examples/woerter.py). Die Leerzeichen im Beispiel sind Absicht. Gehe mit **Weiter** bis zum `if`.

1. Das `if` braucht eine Antwort von `lang_genug(nachricht)`. Die markierte Stelle wartet. `satz` erhält den Text aus `nachricht`. Weil der Aufruf keine zweite Angabe enthält, gilt der Standardwert `minimum = 3`.
2. Für den Vergleich in `lang_genug` muss Python zuerst `wortzahl(satz)` berechnen. Oben siehst du beide offenen Aufrufe. Die aktive Funktion steht am Ende.
3. `wortzahl` zerlegt den Satz und zählt die vier Wörter. Auf der Rückgabekarte steht direkt beim Aufruf die `4`. Die nächste Prüfung lautet also `4 >= 3`.
4. `lang_genug` liefert `True` an das `if` zurück. **Danach geprüft** bringt dich zur Entscheidung. Ändere die Nachricht in `"Hallo Welt"`, speichere und starte neu. Wo unterscheidet sich der zweite Lauf?

## Woher kommt dieser Wert?

Bei `anzahl = 4`, `preis = 3` und `rabatt = 2` entsteht `betrag = anzahl * preis - rabatt` in zwei Rechnungen.

| Was Python gerade tut | Werte aus dem Programm | Ergebnis |
| --- | --- | --- |
| Anzahl mit dem Preis multiplizieren | `4 * 3` | `12` |
| Rabatt vom Zwischenergebnis abziehen | `12 - 2` | `10` |
| Den Wert speichern | `betrag` | `10` |

Die nummerierten Zeilen gehören zusammen. Zeige mit der Maus auf eine Rechnung oder wechsle mit Tab zu ihr. Bei einer eindeutig erfassten Stelle auf einer Codezeile wird genau dieser Teil im Quellcode hervorgehoben. Über das Klappsymbol oder mit Enter siehst du den ursprünglichen Ausdruck und passende Hinweise. Sehr lange Rechnungen zeigen zuerst den Anfang und das Ende. Über **Weitere Zwischenergebnisse** erreichst du die übrigen Teile.

Bei `namen[-2]` zählt Python vom Ende her. Bei vier Namen ist das derselbe Eintrag wie `namen[2]`. Die Positionsleiste markiert den gewählten Eintrag. Bei `preise["Milch"]` sucht Python im Wörterbuch nach dem Schlüssel `"Milch"`.

Im [Teilbarkeitsbeispiel](../examples/teilbarkeit.py) prüft `ist_teilbar(9, 3)`, ob beim Teilen ein Rest bleibt. Der Rest ist `0`, also ist `0 == 0` wahr. Mit **Danach geprüft** springst du von `return` zum `if` in Zeile 8. Dort sorgt das zurückgegebene `True` dafür, dass Zeile 9 die Zahl `9` zur Liste hinzufügt. Gehe mit **Weiter** bis zur Prüfung der Zahl `8`. Welcher Rest bleibt jetzt und warum fehlt die `8` am Ende in der Liste?

Bei mehreren Methoden wie `satz.strip().lower().split()` siehst du die Zwischenergebnisse in Reihenfolge. `strip()` entfernt Leerraum an den Rändern, `lower()` liefert den Text in Kleinbuchstaben und `split()` zerlegt ihn an Leerraum. Achte auch auf Methoden wie `liste.sort()`. Sie sortiert die Liste direkt und gibt `None` zurück. Die Zeile `neu = liste.sort()` weist deshalb `neu` den Wert `None` zu.

Öffne **Schritt erklären** unter der Grafik. Lies die Karte zur markierten Zeile von oben nach unten. Der erste Satz erklärt ihre Wirkung. Die Felder darunter verbinden die Werte mit ihren Rollen. Gib etwa bei `anzahl = int(input("Menge? "))` den Text `008` ein. Die Karte zeigt den Eingabetext, die daraus entstandene ganze Zahl 8 und die Variable `anzahl`. **Warum kommt dieser Wert heraus?** erklärt bei dieser Umwandlung die verwendete Zahlenbasis.

Bei einem direkten `range(2, 8, 2)` stammen Start, Stoppgrenze und Schrittweite aus dem Code. Die Schleifenvariable bekommt 2, 4 und 6. Bei `range(8)` verwendet Python die Standardwerte 0 für den Start und 1 für den Schritt. Bei `range(6, 0, -2)` erhält die Variable 6, 4 und 2. Die 0 gehört nicht mehr zum Bereich. Eine bereits gespeicherte Zahlenfolge zeigt ihre wirksamen Werte. Eine Kennzeichnung als Standardwert erscheint, wenn sich der ursprüngliche Aufruf zuordnen lässt.

Auch bei eigenen Funktionen führt der Weg vom Aufruf über den Rückgabewert zur Zielvariablen. Bei eindeutig zugeordneten Parametern siehst du, ob beim Aufruf ein Wert eingesetzt wurde oder der Standardwert der Funktion gilt. Für Rechenschritte, Namen und einzelne Durchläufe stehen die bisherigen Detailansichten zur Verfügung.

## Weshalb so viele Schritte entstehen

Eine Codezeile kann mehrere Dinge tun. Bei `summe = summe + preis` liest Python zwei Werte, addiert sie und speichert das Ergebnis. Im normalen Ablauf erscheint die Zuweisung als ein Lernschritt. **Einzelschritte ansehen** öffnet die dazugehörigen Details. Ab der vierten Runde bündelt die Ansicht bereits während der Ausführung aufeinanderfolgende mittlere Durchläufe. Der erste und der gerade laufende Durchlauf bleiben einzeln. Eine Eingabe oder ein Fehler trennt die Gruppen. Wähle auf der Sammelkarte einen Durchlauf, um ihn einzeln zu lesen. Offene Eingaben und Fehler bleiben auffindbar. Die Zeitleiste zählt immer die gerade gewählte Darstellung.

## Einen Fehler nachvollziehen

Bei verschachtelten Aufrufen lohnt es sich, die markierte Stelle von innen nach außen zu lesen.

| Code | Was hier fehlt oder anders läuft |
| --- | --- |
| `len(text.split)` | Ohne `()` erhält `len` die Methode selbst. Erst `text.split()` liefert die Liste. |
| `len(liste.split())` | Ist `liste` bereits eine Python-Liste, kannst du mit `len(liste)` ihre Einträge zählen. |
| `len(text.split(""))` | Ein leerer Text ist kein Trennzeichen. `text.split()` liefert Wörter, `list(text)` einzelne Zeichen. |
| `len(liste.sort())` | `sort()` verändert die vorhandene Liste und liefert `None`. Lies die Länge nach dem Sortieren mit `len(liste)`. |

Wenn ein innerer Aufruf scheitert, fehlt der Wert für den nächsten Aufruf. In der Fehlerkarte siehst du die Stelle des Fehlers und die zuvor beobachteten Werte. Die Karte erfindet kein Ergebnis für die Rechnung, die Python abgebrochen hat.

Wird zum Beispiel bei `return a / b` durch null geteilt, kannst du die gelesenen Werte und den Weg zur Funktion sehen. Bei einem erkannten Teiler `b` erscheint als mögliche Prüfung `if b != 0:`. Wie dein Programm mit null umgehen soll, hängt von der Aufgabe ab. Die Erweiterung ändert deinen Code nicht. Wähle **Einzelschritte ansehen**, um auch die Weitergabe des Fehlers durch die Funktionen zu verfolgen.

Bei einem abgebrochenen Programm führt **Fehler in Zeile …** zur Fehlerkarte. Bei einem Syntaxfehler kann sie der einzige Schritt sein, weil Python die Datei zunächst vollständig lesen muss. Die Unterstreichung zeigt, wo Python den Fehler meldet. Bei einer fehlenden Klammer kann die Ursache in einer früheren Zeile liegen. Unter **Das kannst du prüfen** steht ein konkreter Hinweis. **Pythons Meldung** zeigt den Originaltext. Bei einem Laufzeitfehler kannst du zu den Variablen am Fehlerort zurückspringen, wenn dieser Zeitpunkt aufgezeichnet wurde. Korrigiere deine Datei im Editor, speichere sie und klicke auf **Neu starten**. Eine Ausnahme in einem `try`-Block kann dein Python-Programm selbst behandeln.

## Deinen Platz im Programm finden

Du siehst die zum Schritt gehörende Datei. In **Neben der Codezeile** zeigt ein Pfeil zur Erklärung rechts. Die umliegenden Codezeilen bleiben beieinander. Ein Klick auf die Zeilennummer an der Erklärung bringt dich nach dem Scrollen zur aktiven Zeile zurück. **Unter der Codezeile** fügt die Erklärung in den Code ein. **Geteilte Ansicht** öffnet den festen Erklärbereich. Der Wechsel behält die Position im Lauf bei. **▶** markiert die aktuelle Position, **◦** die nächste aufgezeichnete Quellzeile derselben Datei. Der Code scrollt beim Wechsel mit. **✓** und **×** kennzeichnen Entscheidungen. Durchgestrichene Zeilen gehören zum übersprungenen Zweig der gerade betrachteten Entscheidung. Bei einem Modulwechsel wechselt auch die Anzeige zur archivierten Fassung dieser Datei.

Am Code zeigt der **Aufrufpfad** die offenen Funktionen. Wähle einen Namen, um zum Beginn genau dieses Aufrufs zu springen. Auch mehrere Aufrufe derselben Funktion haben jeweils eigene Parameter und lokale Variablen. In der geteilten Ansicht kannst du über die Namen beim Erklärbereich einen lokalen Bereich auswählen. Unten zeigt die Zeitleiste die Position in der gesamten Aufzeichnung. Farbstriche markieren unter anderem Aufrufe, Rückgaben und Entscheidungen. Dieselben Ereignisse sind als Text unter **Sprungmarken** erreichbar.

Bei langen Dateien öffnet **Zu Zeile** die Suche nach einer Zeilennummer. Alternativ klickst du im Quellcode auf eine Nummer oder drückst `g`, während der Quellcode den Tastaturfokus hat. Bei mehreren Dateien kannst du die aufgezeichnete Datei auswählen. Gib die Zeile ein und drücke Enter. Gibt es mehrere Treffer, kannst du eine Nummer eingeben oder mit den Pfeilen durch die Treffer blättern. **Esc** schließt die Suche. Eine Zeile kann mehrere Lernschritte haben. Eine Leerzeile, ein übersprungener Zweig oder die Fortsetzung eines mehrzeiligen Ausdrucks hat unter Umständen keinen eigenen Schritt.

| Bedienung | Wirkung |
| --- | --- |
| Anfang / Ende | Zum ersten oder letzten bisher verfügbaren Zustand springen |
| Links / Rechts | Im gewählten Modus zurück oder vorwärts gehen |
| Wiedergabeknopf / Leertaste | Abspielen oder pausieren |
| Geschwindigkeitswahl | 0,5×, 1×, 2× oder 4× einstellen |
| Zeitleiste ziehen | Einen Lernschritt wählen, in den anderen Ansichten ein einzelnes Ereignis |
| Neu starten | Python neu ausführen, frische Eingaben ermöglichen |
| Abbrechen | Lauf beenden und vorhandene Schritte weiter ansehen |
| Schließen | Lauf beenden und diese Aufzeichnung freigeben |

Die Navigationstasten gelten in der Webview. Ein Eingabefeld behält seine eigenen Pfeiltasten und die Leertaste. Auf fokussierten Schaltflächen dient die Leertaste zum Auslösen der Schaltfläche. Während der Aufnahme kann die Gesamtzahl noch wachsen. Der Prozentwert erscheint nach ihrem Ende.

## Welche Schritte möchtest du sehen?

- **Lernschritte** ist die Startansicht für Anfänger. Sie bündelt die Auswertung einer Rechnung mit der Zuweisung oder Entscheidung. Beim Weitergehen siehst du unter anderem Definitionen, Aufrufe, Schleifendurchläufe, Rückgaben, veränderte Objektinhalte und Ein-/Ausgaben. Zähler und Zeitregler beziehen sich hier auf Lernschritte. Über **Werkzeuge → Schrittweite** gelangst du jederzeit zu den einzelnen Ereignissen.

- **Zeilen** führt zu den nächsten aufgezeichneten Zeilenereignissen, einschließlich eigener aufgerufener Funktionen. Eingabeanforderungen und Programmfehler sind ebenfalls Haltepunkte. Eine erreichte Zeile zeigt ihren Zustand vor der Ausführung.
- **Details** macht auch gelesene Operanden, ausgeführte Zuweisungen, Berechnungen, Rückgaben und die tatsächliche Entscheidung einzeln erreichbar. Im Lernschritt einer Entscheidung öffnet **Einzelschritte ansehen** ihre Auswertung. Bei einem direkten `and` oder `or` in einem `if` werden zuverlässig übersprungene Operanden bezeichnet.
- **Übersicht** konzentriert die Navigation auf Aufrufe, Rückgaben, Schleifengrenzen, Entscheidungen und Ein-/Ausgabe. Die Funktionsübersicht gruppiert alle bisher aufgezeichneten Aufrufe nach Aufrufer und Ziel. Jede Beziehung führt zu ihren konkreten Schritten. Der Kontrollfluss zeigt die letzten Wegpunkte bis zum Cursor.

In Zeilen, Details und Übersicht bleibt der Zeitregler auf einzelne Ereignisse genau. Während **Zeilen** oder **Übersicht** aktiv ist, lassen Vor und Zurück die dazwischenliegenden Details aus.

## Schleifen und Rückgaben lesen

Eine Schleifenübersicht zeigt beispielhafte Durchläufe und, soweit beobachtet, den Wert vor und nach jeder ausgewählten Runde. Bei `summe · 9 → 9` blieb die Summe gleich. Steht dort `continue`, hat Python den Rest dieser Runde übersprungen. Klicke auf eine Zeile der Übersicht oder wähle bei längeren Gruppen einen Durchlauf aus. **Weiter** bleibt bei den Lernschritten dieser Runde. Mit **Schritt erklären** kannst du noch genauer nachsehen. Verlasse zuerst die Einzelschritte und dann die Runde, um zur Übersicht zurückzukehren.

Bei `while n > 0` siehst du die tatsächliche Prüfung vor dem nächsten Durchlauf. Bei `and` reicht ein falscher Teil, bei `or` ein wahrer Teil für die Entscheidung. Der Hinweis **Übersprungen** bedeutet, dass Python diesen Teil gar nicht geprüft hat. Bei `6 <= alter < 18` kann der zweite Vergleich nur folgen, wenn der erste zutrifft.

Bei einer `for`-Schleife erhält der Rekorder das tatsächlich erzeugte Iterationsobjekt. Ein eingebautes `range` lässt sich mit seiner bekannten Länge als Zahlenreihe darstellen. **✓** steht für frühere Werte, **▶** für den aktuellen. Bei langen Bereichen wandert ein Ausschnitt mit. Für andere Iteratoren bleibt die Restzahl offen. Einen Generator zu Lernzwecken zu verbrauchen würde sein Verhalten verändern.

Die Schleifenkarte enthält den aktuellen Wert sowie Sprungziele zu den letzten Durchläufen. Ausgaben und die Rückgabe des betrachteten Aufrufs erscheinen beim betreffenden Durchlauf, sofern sie bis zur gewählten Position beobachtet wurden. Ein Endereignis unterscheidet erschöpfte Iteration, falsche while-Bedingung oder tatsächlich erfolgten Austritt über `break`. Eine Rückgabe zeigt noch aktive Schleifen im zurückkehrenden Frame.

Bei einem direkten Aufruf wie `verdopple(preis)` verbindet ein Pfeil den Ausdruck des Aufrufers mit dem empfangenen Parameter. Die Rückgabekarte zeigt den Wert und die Zeile, die ihn erhält. Wird dieser Rückgabewert in einer beobachteten Bedingung direkt geprüft oder verglichen, führt ein Sprungziel zur Entscheidung.

### Viele ähnliche Aufrufe auf einmal

```python
zeilen = ["rot grün blau", "gelb", "hell dunkel"]
gesamt = sum(len(s.split()) for s in zeilen)
print(gesamt)
```

Der Ausdruck in `sum` liefert nacheinander `3`, `1` und `2`. Die Übersicht zeigt diese Werte und die Summe `6`. Wähle die `1`. Du siehst `s = 'gelb'` und wie sich daraus ein einziges Wort ergibt. Bei vielen Ergebnissen erreichst du über die Nummer jedes einzelne. **Einzelschritte für diesen Wert** öffnet die Aufzeichnung an genau dieser Stelle. Diese kompakte Darstellung ist für einfache Generatorausdrücke vorgesehen, die im selben Aufruf vollständig ausgewertet wurden. Eine eigene Funktion, eine Frage oder eine Ausnahme kann einen eigenen Halt erfordern.

## Variablen, Objekte und Verlauf

- **Werkzeuge → Variablen und Objekte** zeigt jeden aktiven Funktionsaufruf und seine Variablen. Ein Pfeil führt zum Objekt. Treffen mehrere Pfeile zusammen, siehst du, welche Namen oder Einträge dasselbe Objekt erreichen. Klicke auf eine Objektnummer, um seine aufgezeichneten Einträge anzusehen.
- **Variablenverlauf** zeigt die sichtbaren Änderungen eines gewählten Namens im jeweiligen Aufruf bis zum Cursor. Die einzelnen Einträge sind Sprungziele. Auch die Veränderung einer gemeinsam verwendeten Liste kann hier sichtbar werden.
- **Zustände vergleichen** fixiert den aktuellen Schritt als A. Navigiere zu einem anderen Schritt B und lies alte und neue Werte nebeneinander. Gekürzte Gültigkeitsbereiche werden beim Änderungsvergleich ausgelassen.
- **Suche** durchsucht Ereignistitel, Funktionen, Zeilen, Ausdrücke, Ausgaben sowie sichtbare Namen und Werte des aktiven Frames. Bei leerem Suchfeld wählst du zwischen automatisch erkannten Ereignissen, Funktionsaufrufen und der gesamten Zeitleiste. Mit **Schritt merken** setzt du eine eigene Sprungmarke.
- **Programmausgabe** wächst mit dem historischen Cursor. Die Eingabezeile bleibt separat erreichbar, solange der echte Prozess auf eine Antwort wartet. Ein leerer Eintrag ist gültig. Eingaben erscheinen als erkennbare Python-Stringwerte im Verlauf. Historische Navigation fragt sie kein zweites Mal ab.

## Darstellung und Limits

Bei `for nr, wort in enumerate(woerter, 1)` zeigt die Karte die Nummer und das Wort für die aktuelle Runde. Bei einem Listenfilter kannst du die Karte von der Quelle über die Bedingung bis zum fertigen Eintrag lesen. Bei `match` siehst du das gewählte Muster und die dabei belegten Namen. Passt kein Fall, zeigt ein eigener Schritt, wo die Suche endet.

Öffne bei einem einfachen Vergleich **Was passiert mit den einzelnen Werten?**. Dort siehst du bis zu zwei beobachtete Beispiele. Bei `len(wort) > 3` erscheint für `'rot'` die Prüfung `3 > 3`. Der Vergleich ist falsch und das Wort wird ausgelassen.

In einer längeren Funktion führt **Zur Rückgabe dieses Aufrufs** zu ihrem tatsächlich aufgezeichneten Ergebnis. Über **Zum Beginn dieses Aufrufs** kannst du ihre Rechnung anschließend im Einzelnen verfolgen. Bei Rekursion gehört das Sprungziel zur gewählten Aufruftiefe. An einer `await`-Pause führt **Hier läuft derselbe Aufruf weiter** zur Fortsetzung, sobald diese aufgezeichnet wurde.

Bei `wort[-3:]` beginnt der Ausschnitt beim dritten Zeichen von hinten und reicht bis zum Ende. Die Karte zeigt den gelesenen Text. Unter **Zeichen und Positionen** siehst du die zugehörigen Stellen im ursprünglichen Text. Bei einem Ausdruck wie `wort[:2] + wort[-3:]` stehen die Textstücke in der Reihenfolge, in der sie im Ergebnis auftauchen. Öffne ein Stück, um seine Grenzen nachzuvollziehen.

Ein `print()`-Aufruf kann mehrmals in die Ausgabe schreiben. Der Lernschritt zeigt zusammengehörige Ausgaben derselben Stelle gemeinsam. **Schritt erklären → Einzelschritte ansehen** macht auch ein Trennzeichen oder einen einzelnen Zeilenumbruch sichtbar.

**Werkzeuge** öffnet Sprache, Schriftgröße, Zielgruppe, Inline-Werte und Flussdiagramm. **Anfänger** zeigt Erklärungen zu den Ereignissen. **Fortgeschritten** verdichtet die Ansicht und zeigt im Speicher zusätzlich Objektkennungen. Das Flussdiagramm lässt sich unabhängig vom Modus einblenden. Farben folgen dem Editor-Theme. Die Trennlinie ist mit der Maus oder nach Tab-Fokus mit Links/Rechts verstellbar. In schmalen Spalten stehen Code und Visualisierung untereinander.

| VS-Code-Einstellung unter `pythonLearningVisualizer` | Voreinstellung |
| --- | --- |
| `interpreter` | Aktive Python-Umgebung, alternativ Plattformsuchpfad |
| `codeLens` | Aus, blendet bei Aktivierung den Startlink am Dateianfang ein |
| `panel` | `active`, alternativ `beside` |
| `layout` | `code` für **Neben der Codezeile** (Standard), `below` für **Unter der Codezeile**, `split` für **Geteilte Ansicht** |
| `language` | `de` für Deutsch. `en` für Englisch, `auto` folgt VS Code |
| `maxSeconds` | 30 Sekunden aktive Prozesslaufzeit |
| `maxSnapshotBytes` | 98.304 Byte je Ereignis |
| `maxItems` | 24 Einträge je Objekt oder Gültigkeitsbereich |

Ein früher gesetztes `maxSteps` hat ab Version 1.3.0 keine Wirkung. Die Zeit- und Größenbegrenzungen gelten weiterhin. Die Ansichtsauswahl oben und die Sprachwahl unter **Werkzeuge** gelten auch beim nächsten Öffnen. VS Code speichert die Auswahl als Benutzereinstellung. Ist die Einstellungsdatei vorübergehend nicht beschreibbar, merkt sich die Erweiterung die Auswahl im VS-Code-Profil. Eine explizite Einstellung des Arbeitsbereichs hat dort Vorrang. Die Ansichten **Variablen und Objekte** und **Suche und Verlauf** verwenden einen eigenen Bereich. Wähle oben **Neben der Codezeile** oder **Unter der Codezeile**, um zum Ablauf zurückzukehren. **Erste Schritte** zeigt die Version des geöffneten Visualizers. Beim Erreichen eines Limits bleiben die bis dahin aufgenommenen Zustände lesbar.
