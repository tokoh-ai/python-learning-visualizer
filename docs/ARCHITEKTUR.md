# Entwurf und Architektur

## Welche Fragen die Oberfläche beantworten soll

Die Runestone-Dokumentation beschreibt kontrollierte Einzelschritte und die Entstehung beziehungsweise Veränderung von Variablen. Die öffentlich einsehbare CodeLens-Integration verbindet den eingebetteten Visualizer unter anderem mit Sprungtasten und einem Schieberegler. Das dort eingebundene Python-Tutor-Bundle enthält getrennte Stack-Frames, Heap-Objekte und Rückgabewerte. Die Lernenden können damit einen konkreten Zustand und Verweise auf Daten gut untersuchen. [Runestone-Dokumentation](https://raw.githubusercontent.com/RunestoneInteractive/overview/master/_sources/Visualizers/codelens.rst) · [CodeLens-Integration](https://github.com/RunestoneInteractive/RunestoneComponents/blob/master/runestone/codelens/js/codelens.js) · [eingebetteter Python-Tutor-Code](https://github.com/RunestoneInteractive/RunestoneComponents/blob/master/runestone/codelens/js/pytutor-embed.bundle.js)

| Didaktische Schwierigkeit beim Lernen aus Zustandsbildern | Konsequenz für diesen Visualizer |
| --- | --- |
| Zwischen zwei Zeilen verschwindet häufig die eigentliche Rechnung. Ein boolesches Ergebnis allein erklärt den gewählten Pfad kaum. | Einzeln erfasste Operanden und Ergebnisse bilden am ausgewählten Zweig eine nachlesbare Herleitung. |
| Beim Wechsel zwischen Frames muss man selbst zuordnen, welcher Name beim Aufrufer zu welchem Parameter gehört. | Zwei verbundene Felder zeigen Ausdruck und empfangenen Wert. Bei der Rückgabe wird die Aufrufstelle wieder sichtbar. |
| Viele gleichzeitig sichtbare Objekte erhöhen die Sucharbeit bei einer einfachen Kontrollflussfrage. | Der Ablauf rückt die aktuelle Rechnung oder Schleife in den Vordergrund. Verweise auf die aktuell betroffene Liste stehen direkt an der Zeile. Alle anderen Objekte liegen unter Werkzeuge. |
| Wiederholte Zeilen in verschachtelten Schleifen sehen einander ähnlich. | Durchlaufnummer, aktuell gebundener Wert, bekannter Restbereich und beobachteter Austrittsgrund stehen beieinander. |
| Lange Aufzeichnungen erfordern bei ausschließlicher Einzelschrittnavigation viel Vor- und Zurückblättern. | Suchergebnisse, Funktionsbeziehungen, Variablenänderungen und selbst gesetzte Marken führen direkt zum Ereignis. |
| Eine bloße Farbcodierung verlangt, sich die Bedeutung jeder Farbe zu merken. | Piktogramme, beschriftete Verbindungen, Text und Zustandsvergleiche ergänzen die Farben. |

### Erneuter Vergleich der Beispielansichten für 2.1

Auf der [Startseite von Python Tutor](https://pythontutor.com/) sind im rekursiven Listenbeispiel mehrere Aufrufe derselben Funktion gleichzeitig zu sehen. Getrennte lokale Bereiche, die Hervorhebung des aktiven Aufrufs und die Unterscheidung zwischen zuletzt ausgeführter und nächster Zeile erleichtern die Orientierung. Beim Wechsel der Funktion muss man aus diesen Zuständen selbst zusammensetzen, welche noch offene Rechnung das Ergebnis braucht. Deshalb zeigt diese Erweiterung die markierte Aufrufstelle mit dem wartenden Ausdruck und setzt dort bei der Rückgabe den beobachteten Wert ein.

Im [Listenbeispiel von Runestone CodeLens](https://runestone.academy/ns/books/published/overview/Visualizers/codelens.html) lassen sich über die Pfeile Namen und nummerierte Listeneinträge einander zuordnen. In einem schmalen Fenster lagen im Test Teile der Darstellung außerhalb des gleichzeitig sichtbaren Ausschnitts. Der Visualizer zeigt deshalb eine kurze Liste direkt am erzeugenden Aufruf und markiert die Verbindung zum nächsten Aufruf. Der vollständige sichtbare Objektzustand bleibt unter **Werkzeuge** zugänglich.

Der Vergleich bezieht sich auf die betrachteten öffentlichen Beispiele. Er ist keine Studie mit Lernenden. Die technische Umsetzung ist eigenständig. Der Quelltext der Lernenden wird an keinen der beiden Dienste übermittelt.

Für die Überarbeitung wurde der veröffentlichte Runestone-Visualizer mit einem Listenbeispiel lokal im Browser bedient. Nach `suits = chinese` führten zwei Pfeile zu einem gemeinsamen Listenobjekt. Nach `suits.pop()` änderte sich der Inhalt am Pfeilziel. Diese Beziehung zeigt der eigene Visualizer bereits bei der Zuweisung im Lernschritt. Die Einzelschritte ergänzen, welchen Namen Python zuvor gelesen hat. [Veröffentlichtes Listenbeispiel](https://www.composingprograms.com/pages/24-mutable-data.html)

## Komponenten

| Datei | Aufgabe |
| --- | --- |
| `src/extension.ts` | VS-Code-Befehl, Trust, Interpreter, Panel, Quellenüberwachung und Nachrichtenbündel |
| `src/process.ts` | Kindprozess, Zeitbudget, Stream-Framing, Antwortzuordnung und Aufräumen |
| `python/runner.py` | Prozessstart, tatsächliche Ausführung, Frames, Rückgaben, Eingabe und Ausgabe |
| `python/instrument.py` | Projektbegrenzter Import-Loader, AST-Sonden, Syntaxpositionen und Tokens |
| `python/snapshot.py` | Begrenzter Objektgraph, Typen, Aliase und Zyklen |
| `python/logic.py` | Lesezugriff auf den ursprünglichen Syntaxbaum und Zuordnung möglicher Zusammenhänge zu Codezeilen |
| `media/logic.js` | Abgleich mit den beobachteten Ereignissen sowie Vergleich mit eigenen Erwartungen |
| `media/logic-view.js`, `media/logic-language.js`, `media/logic.css` | Darstellung, Sprungziele und zweisprachige Erklärung der Logikhinweise |
| `media/model.js` | Historischer Cursor, Ereignisindizes und Vergleich der sichtbaren Objektinhalte |
| `media/travel.js` | Zusammenhang zwischen Aufruf, wartendem Ausdruck und beobachteter Rückgabe |
| `media/source.js` | Sichtbare Quelltextabschnitte, Hervorhebungen und Wechsel zwischen Dateien |
| `media/lesson.js` | Lokale Erklärungen aus Ereignisart, tatsächlichen Operanden, gebundenen Werten sowie den aktiven Aufrufen und Schleifen |
| `media/story.js` | Erklärungen zu eingebauten Funktionen und Methoden, Indizes, Textausschnitten und Sammlungen |
| `media/path.js` | Geordnete Rechenwege, ausgewertete Bedingungen, Bindungen und Beispiele aus Schleifengruppen |
| `media/app.js`, `language.js`, `index.html`, `style.css` | Lokale zweisprachige Webview, Grafiken und Bedienung |
| `scripts/package.py` | Reproduzierbare VSIX- und Quellarchive mit fester Dateiauswahl |

Die Integration verwendet `registerCommand`, `registerCodeLensProvider`, `createWebviewPanel`, `asWebviewUri` und `postMessage`. Die optionale Python-Erweiterung wird über ihre öffentliche Umgebungs-API nach dem aktiven Interpreter der Datei gefragt. Ein explizit konfigurierter Executable-Pfad hat Vorrang. [Webviews](https://code.visualstudio.com/api/extension-guides/webview) · [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust) · [Microsoft-Python-API](https://github.com/microsoft/vscode-python/blob/main/src/client/api/types.ts)

## Logikprüfung

Der Loader stellt die ursprünglichen Syntaxinformationen der Quelldatei vor der Instrumentierung zusammen. Er untersucht höchstens 40.000 Knoten und begrenzt die Zusatzinformationen auf 240 mögliche Stellen und rund 48 KiB pro Datei. Bei einem zu großen Quellpaket können die optionalen Informationen entfallen. Es werden für diese Prüfung keine weiteren Sonden in das Programm eingefügt.

Nach Abschluss indiziert die Webview die beobachteten Schritte nach Datei, Zeile und Aufruf. Sie unterscheidet rekursive Aufrufe derselben Funktion über die Aufrufkennung. Regeln verbinden Beobachtungen mit diesen Stellen. Wo der Ablauf eine Aussage nicht belegt, kann ein Hinweis ausdrücklich auf einer Beziehung im Code beruhen. Ein nicht beobachteter Schritt bekommt kein Sprungziel in der Wiedergabe. Die Anzeige bündelt Wiederholungen und zeigt bis zu 40 Hinweise. Ein Fehler der Zusatzanalyse darf die Wiedergabe nicht verhindern.

Eigene Erwartungen greifen nur auf diese Aufzeichnung zu. Die Eingaben werden als Vergleichsdaten behandelt. Weder der Quelltext noch eingetippte Ausdrücke werden dafür ausgeführt. Die Prüfung von Ganzzahlen vermeidet Rundung durch JavaScript-Zahlen. Für einzelne Listeneinträge sind nur vollständig abgebildete Listen mit unterstützten einfachen Werten zulässig.

## Was die Aufzeichnung belegen kann

**Direkt beobachtet** sind Werte beim Eintritt in eine Funktion, konkrete Rückgaben, Zwischenergebnisse an instrumentierten Ausdruckspositionen, betretene Zweige, ausgeführte Zuweisungen und Python-Textausgabe. `sys.settrace` liefert die Ereignisse für Aufruf, Zeile, Ausnahme und Rückkehr. Das Opcode an der Rückkehrposition unterscheidet normale Rückgabe, Generator-Unterbrechung und Entrollen bei einer Ausnahme. Laufzeitunterschiede bei der Generatorposition in CPython 3.12 und 3.13 werden berücksichtigt.

**Zuverlässig hergeleitet** sind beispielsweise der ausgelassene Gegenblock einer beobachteten Entscheidung, die verbleibende Anzahl eines eingebauten `range` sowie die Zuordnung einfacher Aufrufausdrücke zu gebundenen Parametern. Für Letztere werden die Codeposition des Aufrufers, der AST-Aufruf und die Identität des tatsächlich aufgerufenen Funktionscodes geprüft. Bei Mehrdeutigkeit bleiben die übergebenen Werte im Frame sichtbar, die Quellausdruck-Zuordnung entfällt.

**Offen** bleiben insbesondere die internen Schritte von Built-ins, nativen Erweiterungen, dynamischem Code und nicht instrumentierten Bibliotheken. Eine einzelne Zeilensonde verrät weder sämtliche Zwischenwerte noch die Restlänge eines Generators. Die Oberfläche zeigt dafür nur die vorhandenen Beobachtungen.

Der Loader liest die Quelldatei mit ihrer Python-Codierung ein und prüft zunächst den Originaltext mit dem Compiler. Danach fügt er im Speicher Sonden in ausgewählte AST-Positionen ein. Eine Wertsonde empfängt das bereits berechnete Objekt und gibt dasselbe Objekt zurück. Bei `a % b == c` erhält jede Operation die zugehörigen Operandbeobachtungen ihres eigenen Aufrufs. `if`-Marker stehen im tatsächlich betretenden Zweig. Logische Operanden behalten ihren Auswertungskontext. Verkettete Vergleiche werden als Ganzes besonders vorsichtig behandelt, damit Python selbst die Wahrheitsprüfung und Kurzschlussauswertung steuert.

Der Instrumentierer lässt Funktionsannotationen und Docstrings intakt. Datenstrukturgrenzen und sichere Typinspektion sind im Snapshot-Modul gekapselt. Bei wiederholtem Import nach einer tatsächlichen Dateiänderung beendet ein Inhaltsvergleich die Aufzeichnung, bevor unterschiedliche Textfassungen unter demselben Pfad vermischt werden.

`sys.monitoring` wäre ab Python 3.12 für eine spätere Optimierung interessant, liefert jedoch ebenfalls keinen allgemeinen Zugriff auf den Operandstack. `dis` wird eng begrenzt für Rückkehrarten und Codepositionen verwendet. `inspect.getmembers` und allgemeine Attributabfragen würden bei unbekannten Objekten Properties auslösen können. Auf eine eigene Auswertung von Python-Ausdrücken oder einen nachgebauten Python-Interpreter verzichtet die Architektur.

## Protokoll und historische Zustände

Der Extension Host startet ein Executable mit getrennten Argumenten. Zu Beginn übergibt er die Grenzen und ein zufälliges Sitzungstoken über eine Pipe. Der Rekorder reserviert eigene Deskriptoren für die Protokollkanäle. Je Zeile wird genau ein UTF-8-JSON-Datensatz übertragen.

| Richtung | Nachrichten |
| --- | --- |
| Rekorder → Host | `source` mit eingefrorenem Text und Tokens, `step` mit Frame- und Objektzustand, `input` mit Anforderungs-ID, `done` mit Abschlussgrund |
| Host → Rekorder | Konfiguration, anschließend ausschließlich passende Antworten mit Token, ID und Text |
| Host → Webview | `reset` mit Laufkennung, geordnete `batch`-Nachrichten und `stale` bei geändertem Quelltext |
| Webview → Host | Bereitschaft, Eingabe, Neustart, Abbruch, Schließen |

Ein Ereignis enthält Ort, Art, Zusatzdaten, den damals aktiven Stack, relevante Modul-Globals und den begrenzten Objektgraphen. Der Werttransport serialisiert beim Ereignis. Eine spätere Mutation kann frühere Ereignisse nicht mehr verändern. Konsolentexte werden als eigene Ereignisse gespeichert. Die Webview sammelt Ausgaben bis zum gewählten Index und verwaltet Auswahl und Abspielgeschwindigkeit lokal. Cursorbewegungen senden keinen Ausführungsauftrag.

Während einer Eingabe hält der Host das aktive Zeitbudget an und akzeptiert genau eine passende Antwort. Jeder Neustart bekommt eine neue Laufkennung. Verspätete Nachrichten eines alten Laufs werden verworfen. Größere Mengen von Ereignissen gelangen in Batches zur Webview. Auf Abbruch, Timeout oder regulären Abschluss wird der gestartete Prozessbaum soweit Betriebssystem und Berechtigungen dies ermöglichen beendet.


## Geführte Wiedergabe

Der Rekorder markiert den Beginn einer Zuweisung und verknüpft ihren Abschluss mit dem Startindex im selben Aufruf. So kann die Webview eine einzelne Rechnung anzeigen, ohne Beobachtungen benachbarter Anweisungen oder anderer Funktionsaufrufe zu vermischen. Die Lernansicht indiziert semantische Ereignisse im vorhandenen Verlauf. Rechen- und Leseereignisse bleiben in den Detaildaten erhalten. Eine beendete Teilaufzeichnung behält auch ihren letzten beobachteten Zustand.

Eine Live-Eingabe hat eine eigene Anforderungs-ID. Der Eingabebereich ist vom Abspielcursor und von der aufklappbaren Konsole unabhängig. Der Host meldet neu anstehende Fragen auch bei verdeckter Registerkarte. Bevor ein Hinweis die Registerkarte öffnet, prüft er, ob genau diese Frage in genau diesem Lauf noch offen ist. Lernhinweise, Beispielauswahl und Schleifensprünge verwenden ausschließlich den lokalen Trace.


## Gruppierung und Fehlerstellen

In 1.9.0 trennen zwei Indizes die Darstellung von der Aufzeichnung. Der erste enthält die Lernschritte innerhalb einer Runde, der zweite die größere Übersicht mit zusammengefassten Runden. Für den normalen Lernweg beginnen die Einzelschritte unmittelbar hinter dem vorherigen Halt. Die Erklärung darf frühere Beobachtungen des zugehörigen Ausdrucks einbeziehen. So zeigt eine Zuweisung den zurückgegebenen Wert, ohne die Funktionsausführung beim Öffnen ihrer Details zu wiederholen.

Der Rekorder markiert den Beginn der Frageausgabe von `input`. Eine direkte Antwort wird mit einer zugehörigen erfolgreichen Zuweisung verbunden, wenn der aufgezeichnete Eingangswert erkennbar ist. Eine fehlgeschlagene Umwandlung behält die Antwort als eigenen Halt. Eine fortlaufend weitergereichte Ausnahme kann über das erste zugehörige Ereignis identifiziert werden. Eine neue Ausnahme, ein ausgeführter Fehlerbehandler oder weiterer aufgenommener Projektcode unterbricht diese Folge.

Alle Ereignisse behalten ihre Reihenfolge und ihren historischen Index. Unveränderte Felder für Aufrufstapel, globale Namen oder Objektinhalt referenzieren bei der Übertragung das unmittelbar vorherige Ereignis. Die Webview rekonstruiert jeden Zustand und kann identische Daten im Speicher teilen. Beim Eintritt in einen neuen Durchlauf kann die Webview den vorangegangenen als abgeschlossen erkennen. Sie bündelt zusammenhängende mittlere Durchläufe direkt im Navigationsindex. Eingaben, Ausnahmen und Unterbrechungen durch einen Generator bleiben außerhalb solcher Gruppen. Eine Sammelkarte hat denselben Ereignisbereich wie ihre Einzelansicht. Die Auswahl der Ansichten löst keine weitere Python-Ausführung aus.

Für Syntaxfehler nutzt die Ansicht Datei, Zeile und verfügbare Zeichenposition des Parsers. Laufzeitpositionen stammen aus dem Codeobjekt und dem Traceback, die Bytepositionen werden für Unicode-Quelltext umgerechnet. Typspezifische Hinweise verwenden bekannte eingebaute Fehlertypen. Bei eigenen Ausnahmen bleiben Fehlername, Meldung und beobachtbarer Kontext sichtbar.


## Verschachtelte Aufrufe und lange Programme

Der Parser merkt sich für jeden Aufruf seine Position und seinen umgebenden Ausdruck. Der Rekorder ordnet die Bytecodeposition des Aufrufers der tatsächlich ausgewerteten Funktion oder gebundenen Methode zu. Damit bleiben auch zwei gleiche Aufrufe in einer Zeile unterscheidbar. Ein passender Eintritt bekommt den Zweck des Aufrufs und, soweit eindeutig, die Zuordnung zu den Parametern. Beim Verlassen vergleicht das Wiedergabemodell Datei, Aufrufkennung und die Position des tatsächlichen Ergebnisses. Ein späterer Schritt in einer anderen Runde genügt dafür nicht.

Eine Rechnung verknüpft direkt übergebene Zwischenergebnisse über ihre Ereignisnummer. Weder ein gleicher Wert noch ein gleicher Variablenname genügt, um eine Verbindung zu behaupten. Die Positionsangaben beziehen sich auf UTF-8-Bytes des Python-Quelltexts. Die Darstellung übersetzt sie für die markierten Zeichenbereiche im Browser. Bei mehreren Hundert Zeilen entstehen die Textzeilen abschnittsweise um die aktuelle Position. Der Navigationsindex bezieht sich weiterhin auf die komplette Aufzeichnung.

Bei großen Codeobjekten indiziert der Rekorder die Zeilennummern einmal. Die Übertragung übernimmt unveränderte Bereiche des Aufrufstapels aus dem unmittelbar vorigen Ereignis und sendet zum Beispiel nur die neue Zeile und geänderte Variablen. Eine geänderte Reihenfolge der Namen löst eine vollständige Ersetzung des Variablenbereichs aus. Für den Zustandsvergleich genügt eine gekürzte Objektansicht allein nicht als Beleg für eine Änderung.

Eine zusätzliche Zusammenfassung gilt für einfache Generatorausdrücke mit einem Durchlauf über eine Quelle, ohne Filter, innerhalb eines erkannten verbrauchenden Aufrufs. Die Karte entsteht erst nach einem beobachteten Ende und mindestens drei gelieferten Werten. Unbekannte Ereignisse, weitere Projektaufrufe und Unterbrechungen verhindern diese Zusammenfassung. Die Erklärungen lesen die Einzelwerte aus der Aufzeichnung. Sie fordern keine zusätzlichen Werte beim Generator an.

## Erklärungen zu einzelnen Zeilen

Aufeinanderfolgende Vergleiche bleiben in Pythons eigenem Sprungkontext. Die Beobachtung eines weiteren Operanden belegt, dass die vorherige Prüfung den nächsten Vergleich zugelassen hat. Der gewählte Zweig liefert die abschließende Entscheidung. Weder Vergleiche noch eigene Wahrheitsprüfungen werden für die Anzeige erneut ausgeführt. Bei Methoden prüft der Rekorder den Typ der tatsächlich gebundenen eingebauten Methode und ihres Empfängers. Die Darstellung rechnet keine Python-Ausdrücke in JavaScript nach.

Bei direkten Aufrufen prüft der Rekorder die Identität der tatsächlich ausgewerteten Funktion. Er beobachtet die ohnehin ausgewerteten Argumente und verknüpft Rückgabewerte über Ereignisindizes mit ihrem Empfänger. Der Lernschritt einer Zuweisung kann so Eingabe, Umwandlung und Variable gemeinsam zeigen. Alle Regeln arbeiten lokal. Bekannte Standardfunktionen erhalten zusätzliche Erläuterungen. Bei gleichen Namen mit anderer Bedeutung bleibt der tatsächliche Aufruf maßgeblich. Eine allgemeine Aussage über die fachliche Absicht eines Programms lässt sich aus einem einzelnen Lauf nicht ableiten.
