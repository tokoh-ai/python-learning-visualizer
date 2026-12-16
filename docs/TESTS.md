# Prüfbericht

## Version 2.1.0 am 16. Dezember 2026

Die Laufzeit- und Installationstests in diesem Abschnitt beziehen sich auf die ursprüngliche Fassung von 2.1.0. Die GitHub-Fassung enthält denselben Programmcode. Neu sind das Lizenzdokument, die README mit Abbildung, die Veröffentlichungshinweise und Anpassungen am Packskript. Diese Fassung wurde separat auf Dateiinhalte und Paketkonsistenz geprüft.

**Vergleich mit 2.0.0.** Bei 31 Programmen mit CPython 3.12.14 stimmen die Reihenfolge, die Ereignisart, die Zeile, die erfassten Werttypen und skalaren Wertdarstellungen, die Ausgabetexte, die Fehlerarten und der Abschlussstatus überein. Jede Aufzeichnung ist über die Einzelansicht bis zum letzten Ereignis erreichbar. Dieser Vergleich prüft keine vollständige Gleichheit aller internen Objektkennungen.

| Beispiel | Lernschritte 2.0.0 | Lernschritte 2.1.0 | Einzelereignisse je Version |
| --- | ---: | ---: | ---: |
| Wortzahl mit zwei eigenen Funktionen und Entscheidung | 11 | 11 | 34 |
| Textspalten auswerten | 29 | 29 | 100 |
| Verkettete Methoden | 4 | 4 | 17 |
| Ein Generator liefert 20 Werte an `sum` | 67 | 6 | 118 |
| Rekursive Aufrufe | 25 | 25 | 115 |
| Alle 31 Programme | 375 | 314 | 1.556 |

Der Unterschied von 61 Lernschritten entfällt vollständig auf das Generatorbeispiel. Bei 30 Programmen blieb die Schrittzahl gleich. Das ist keine allgemeine Verkürzungsquote.

**Belastung und Navigation.** `tests/scale.js` verwendet den kompilierten Prozessstarter und das Wiedergabemodell mit den Standardeinstellungen der Erweiterung. Die folgenden synthetischen Programme liefen unter Linux mit CPython 3.12.14 vollständig durch. Geprüft wurden Ausgabe, Zuordnung der Einzelereignisse, Sprünge und je nach Aufgabe frühere Werte, Aufrufpaare oder Durchläufe. Die Zeilenzahl zählt physische Quellzeilen einschließlich Leerzeilen zwischen Funktionen.

| Programm | Zeilen | Ereignisse | Lernschritte |
| --- | ---: | ---: | ---: |
| 5.000 ausgeführte Erhöhungen von `x` | 5.002 | 15.010 | 5.004 |
| 3.000 verschiedene Variablennamen | 3.001 | 9.007 | 3.003 |
| 500 Funktionen mit `len(text.strip().split())` | 2.502 | 9.010 | 2.504 |
| 650 Runden mit je zwei verschachtelten Aufrufen | 11 | 16.919 | 23 |
| 5.000 Schleifendurchläufe | 4 | 35.015 | 11 |
| Sechs Projektdateien mit 320 berechneten Einzelbeträgen | 2.577 | 13.022 | 3.471 |
| 10.000 ausgeführte Erhöhungen von `x` | 10.002 | 30.010 | 10.004 |

Ein früher Lauf des letzten Beispiels erreichte das Zeitbudget. Nach der Indizierung der Zeilen großer Codeobjekte und einer Änderung beim Vorbereiten der Hauptdatei schloss der Wiederholungslauf in 17,44 Sekunden ab. In der installierten Erweiterung unter CPython 3.15.1 gelang der Sprung zu Zeile 9.621, zurück zu 200 und weiter zu 7.201 und 10.001. Endausgabe war `10000`. Rechnerlast, Datentypen, Anzahl der Ereignisse und Objektgrößen beeinflussen die Laufzeit. Eine allgemeine Zusage für beliebigen Code dieser Länge lässt sich daraus nicht ableiten.

**Lerninhalte.** Die zusätzlichen Prüfungen betreffen unter anderem Textaufteilung mit und ohne Trennzeichen, leere Einträge, benannte Argumente, verschachtelte Umwandlungen, Methodenketten, Generatoren, Listenfilter, mehrere gleiche Aufrufe auf einer Zeile, Zeichen mit mehreren UTF-8-Bytes und mehrzeilige Aufrufe. Kontrollfälle decken eigene Funktionen mit bekannten Namen, Fehler, nicht ausgeführte Ausdrücke und Seiteneffekte ab. Eine Testaufgabe mit zwei Dateien prüft die tatsächliche Folge `False`, `True`, `True`. Der Verlauf soll weder aufgerufene Methoden ein zweites Mal ausführen noch die Absicht des Autors erraten.

**Projekt über sechs Dateien.** Ein erzeugter Katalog mit 320 Regeln verteilt sich auf vier Module, ein Hauptprogramm und eine gemeinsame Funktion zum Aufteilen der Textspalten. Für jeden einzelnen Betrag prüft der Test die beiden zugehörigen Aufrufe, die Datei, die Position im Hauptprogramm, die Rücksprungreihenfolge und den Wert. Frühe Rückgaben, Standardparameter und beide Wege der einzeiligen Entscheidung kommen vor.

**Prüfumfang unter Linux x86-64.** Die Suite enthält je Interpreter 43 Python- und 302 JavaScript-Tests. Unter CPython 3.11.14, 3.12.14, 3.13.5 und 3.14.0 sind je zwei Python-Tests und ein JavaScript-Test für 3.15 ausgenommen. Unter 3.15.0 und 3.15.1 laufen alle 345 Tests. Die Prüfung zur Eingabewartezeit verwendet ein Ausführungsbudget von drei Sekunden und wartet mit der Antwort 3,3 Sekunden. In einem ersten Durchgang unter hoher Last hatte eine Sekunde bereits für den Prozessstart nicht ausgereicht.

**Bedienung.** Die Browserprüfung enthält 52 Szenarien mit echten Aufzeichnungen. Dazu gehören die drei Darstellungen, Maus und Tastatur, Unicode, schmale Fenster, die Unterscheidung gleich geschriebener Aufrufe, Sprünge in und aus einer zweiten Datei, die 84. Generatorausgabe, Fehlerkarten für `split` und die Prüfung innerhalb eines bedingten Ausdrucks. Die zugehörigen Testskripte sind `tests/webview.py`, `tests/connections_ui.py` und `tests/logic_ui.py`.

**Installationsprüfung.** Das lokale Paket wurde über die VS-Code-CLI im separaten, englischsprachigen Profil von VS Code 1.100.3 von 2.0.0 auf 2.1.0 aktualisiert. Der installierte Visualizer startete mit CPython 3.15.1 auf Deutsch neben der Codezeile. Die Tests prüften zwei Eingaben, die Logikansicht, Verlauf, Sprach- und Layoutwechsel, Abbruch, Neustart sowie die Beispiele `woerter.py`, `bericht.py` und `summen.py`. Die Tests liefen auf Linux. Für macOS und Windows steht ein eigener Test auf dem Betriebssystem aus.

**Werkzeuge.** Die folgenden Befehle setzen den entpackten Quellcode, die Build-Abhängigkeiten und für den letzten Vergleich eine lokale, vertrauenswürdige Kopie der Vorgängerversion voraus.

```sh
npm run build
node tests/scale.js
python3 tests/compare.py ../python-learning-visualizer-2.0.0
```

Mit `node tests/scale.js functions.500` kannst du auch nur die 500 Funktionen prüfen. Wie bei einem normalen Lauf gilt das aktive Zeitbudget. Der Test macht ein Überschreiten sichtbar.

## Version 2.0.0 am 14. Dezember 2026

**Logikprüfung.** `tests/logic.test.js` enthält 198 Tests. Davon prüfen 172 kleine Programme jeweils eine erwartete Kombination von Hinweisen oder ausdrücklich deren Ausbleiben. Weitere Prüfungen befassen sich mit den sieben Arten eigener Erwartungen, den Sprungzielen, den Grenzen der Aufzeichnung und den beiden [Quizprogrammen](LOGIK.md). Die Tests starten für die Programmbeispiele auch einen regulären Python-Prozess zum Vergleich. Sie prüfen Standardausgabe und Abschlussstatus, bei erwarteten Fehlern außerdem die Fehlerart.

Die 43 Arten von Hinweisen umfassen unter anderem eine ungenutzte neue Eingabe, einen nicht verwendeten Wahrheitswert, unpassende Menüauswahlen mit `if` und `match`, versteckte Zweige, zu frühe Rückgaben, veränderte Listen und fehlende Ergebnisse. Gegenbeispiele sind beabsichtigte Abbrüche, ein tatsächlich verwendeter Rückgabewert, eigene Funktionen mit bekannten Namen und das absichtliche Bearbeiten benachbarter Paare. Ein eigener Test stellt sicher, dass eine Warnung vor dem Start des Hauptprogramms eine vollständige Aufzeichnung nicht als unvollständig erscheinen lässt.

**Vergleich mit 1.9.0.** Bei 19 Programmen unter CPython 3.12.14 stimmen die 1.000 geprüften Einzelereignisse in den unten beschriebenen Merkmalen überein. Beide Versionen zeigen insgesamt 182 Lernschritte. Zum Wiederholen eignet sich `python3 tests/compare.py PFAD_ZUM_QUELLORDNER_1.9.0`.

**Prüfumfang unter Linux x86-64.** Je Interpreter umfasst die Suite 41 Python- und 274 JavaScript-Tests. Unter CPython 3.11.14, 3.12.14, 3.13.5 und 3.14.0 bestanden jeweils 312 Tests. Jeweils drei Fälle mit 3.15-spezifischen Anforderungen wurden ausgelassen. Unter CPython 3.15.0 und 3.15.1 bestanden jeweils alle 315 Tests. Das ergibt 1.878 bestandene Prüfungen über die sechs Interpreter einschließlich Wiederholungen.

**Oberfläche.** 33 Szenarien in Chromium prüfen unter anderem die Navigation zu einer ungenutzten Eingabe, die vorgeschlagene Zahl der Aufrufe, einen zusätzlichen früheren Aufruf, den Vergleich aller sieben Erwartungsarten, das Zurücksetzen nach einem Neustart, Sprachwechsel, schmale Fenster und die Anzeige beim Abbruch. Auch bei einer Fenstergröße von 355 × 420 Pixeln wird das Ergebnis des Listenvergleichs nach dem Absenden sichtbar.

**Installation.** Im separaten englischsprachigen Testprofil von VS Code 1.100.3 unter Linux wurde die VSIX von 1.9.0 auf 2.0.0 aktualisiert. `tests/workbench.py` prüft die deutsche Voreinstellung, zwei Eingaben und eine bewusst falsche Erwartung an den Endwert. Im zusätzlichen Durchlauf mit `quiz.py` führt der Hinweis zu Zeile 7. Nach den Eingaben 10 und 12 meldet der Vergleich einen Aufruf anstelle der erwarteten zwei. Mit `quiz_loesung.py` sind es zwei Aufrufe. Die Liste `versuche` enthält die 12 genau einmal.

Die Tests belegen das beobachtete Verhalten der untersuchten Programme. Sie messen weder die Vollständigkeit aller denkbaren Logikfehler noch den Lernerfolg bei Einsteigern.

## Version 1.9.0 am 14. Dezember 2026

**Direkter Vergleich mit 1.8.1.** Für 19 feste Beispiele unter CPython 3.12.14 wurden die alten und die neuen Lernschritte gezählt. Der Vergleich prüft außerdem für jedes Einzelereignis Art, Zeilennummer, Werttyp, dargestellten Einzelwert, Ausgabetext und Fehlerart sowie den Abschlussstatus des Laufs. Alle 1.000 Einzelereignisse stimmen in diesen Merkmalen überein. Das ist ein Ergebnis für diese Beispiele und keine allgemeine Garantie für beliebigen Code.

| Beispiel | Lernschritte in 1.8.1 | Lernschritte in 1.9.0 | Einzelereignisse |
| --- | ---: | ---: | ---: |
| Zwei Eingaben und eine Schleife mit Schrittweite 2 | 18 | 14 | 46 |
| Rechnung mit Eingabe, Preis und Rabatt | 10 | 8 | 35 |
| Fehler in zwei verschachtelten Funktionen | 12 | 6 | 22 |
| Alle 19 Beispiele zusammen | 201 | 182 | 1.000 |

Zum Nachvollziehen kann im entpackten Quellpaket `python3 tests/compare.py PFAD_ZUM_QUELLORDNER_1.8.1` mit einem vertrauenswürdigen lokalen Vergleichsstand ausgeführt werden. Der Vergleich verwendet beide Rekorder und beide Navigationsmodelle.

**Programmverhalten.** Die Prüfungen umfassen 40 Python-Tests und 76 JavaScript-Tests einschließlich 30 Lernprogrammen. Die 3.15-spezifischen Fälle werden auf älteren Interpretern ausgelassen. Geprüft werden unter anderem die einmalige Auswertung von Vergleichen mit eigenem Python-Verhalten, nicht ausgeführte Zweige, echte Rückgaben nach `finally`, die 26 Methodennamen in beiden Sprachen und die vollständige Zuordnung der Einzelereignisse zum Lernweg.

**Bedienung.** 23 Szenarien in Chromium verwenden echte Aufzeichnungen. Dazu gehören die Darstellung in drei Ansichten, Tastatursteuerung, ein Wechsel aus der Schleifenübersicht in eine Runde und ihre Einzelschritte, 500 Durchläufe, eine nach und nach eintreffende Eingabe, wiederholte Ausdrücke mit Umlauten, Positionsleisten sowie der Sprung von der Rückgabe zur Bedingung in einem schmalen Editor. Die Prüffälle ersetzen keine Nutzungsstudie mit Lernenden.

**Installierte Erweiterung.** Ein separates Profil von VS Code 1.100.3 mit englischer Oberfläche und CPython 3.15.1 prüft die deutschen Voreinstellungen, zwei Eingaben, Suche, Sprachwechsel, gespeicherte Ansichten und den Neustart. Im Beispiel `teilbarkeit.py` führt der Weg von der markierten Rechnung in Zeile 2 zur Entscheidung in Zeile 8. Das Programm gibt am Ende `[9, 6]` aus.

Die Testumgebung läuft unter Linux x86-64. Getestete Python-Versionen sind 3.11.14, 3.12.14, 3.13.5, 3.14.0, 3.15.0 und 3.15.1. Bei einer verschiebbaren 3.14-Installation erzeugte der verlinkte Programmstarter eine fehlerhafte virtuelle Umgebung. Der Test erstellt die Umgebung über den tatsächlichen Interpreterpfad und startet sie weiterhin über ihren ausgewählten Pfad. Für eine beim Python-Start fehlende Standardbibliothek gibt es einen eigenen Hinweis.

## Version 1.8.1 mit Python 3.15

Unter Linux wurden die 35 Rekordertests und alle 30 Lernprogramme jeweils mit CPython 3.15.0 und 3.15.1 ausgeführt. Zu den neuen Prüffällen gehören ein verzögerter Import, das Entpacken mehrerer Elemente innerhalb eines Sammlungs­ausdrucks und Schlüssel-Wert-Paare in einem unveränderlichen Wörterbuch (`frozendict`). Ein Testmodul gibt beim Laden Text aus. Der Vergleich mit dem normalen Interpreter prüft, dass die Speicheransicht das Modul weder vorzeitig noch mehrfach lädt.

Die Tests vergleichen Standardausgabe und Fehlerausgabe des Rekorders getrennt mit Python. Dazu gehört eine Syntaxwarnung, die Python ab Version 3.14 für `continue` in einem `finally`-Block ausgibt. Die Oberfläche erläutert auch die kürzere 3.15-Fehlermeldung zu null mit negativem Exponenten.

Für den Installationstest wurde CPython 3.15.1 im VS-Code-Testprofil gewählt. Das Testprogramm verwendet die neue Schreibweise `[*teil for teil in gruppen]` und prüft die Interpreterversion. Die Bedienprobe umfasst Start, Eingabe, Rücksprung und Neustart.

## Version 1.8.0 am 11. Dezember 2026

30 Lernprogramme wurden einzeln mit dem normalen Python-Interpreter und mit dem Rekorder ausgeführt. Beide Läufe erhielten eigene Arbeitsordner, denselben Quelltext und dieselben Eingaben. Verglichen wurden die erwartete Ausgabe, das Programmende und bei den beiden schreibenden Aufgaben auch der Dateiinhalt. Anschließend wurde für jeden geführten Schritt die deutsche und englische Erklärung aufgebaut. Ausgewählte Aufgaben prüfen zusätzlich konkrete Werte, den gewählten Zweig, die Parameterzuordnung und den Sprung zum richtigen Aufruf.

| Aufgaben | Schwerpunkte |
| --- | --- |
| 7 kurze Programme | Eingabe, Zahlen und Text, Vergleiche, Kurzschluss, Auswahl in einer Zeile, Slicing, Schleifensprünge, gemeinsam genutzte Listen und Fehler |
| 10 mittlere Programme | Nummer und Wert in einer Schleife, Listen-, Mengen- und Wörterbuchausdrücke, Parameterarten, Closure, Fehlerbehandlung, Mustervergleich, Generatoren und ungültige Syntax |
| 8 fortgeschrittene Programme | Dekoratoren, Vererbung und Properties, Kontextmanager, gleichzeitige asynchrone Aufgaben, asynchrone Generatoren, Fehlergruppen, Subprozessausgabe und eigene Wahrheitsprüfung |
| 5 größere Programme | Abhängigkeiten mit Zyklen auflösen, CSV-Dateien auswerten, eine asynchrone Warteschlange verarbeiten, Münzwechsel iterativ und rekursiv lösen und einen Fahrplan über drei Python-Dateien auswerten |

**Was beim Weiterklicken sichtbar wurde.** Beim Filtern dreier Wörter hielt Version 1.7.0 achtmal an. Version 1.8.0 zeigt fünf Lernschritte. Beide Aufzeichnungen enthalten 33 Ereignisse und ergeben dieselbe Liste. Beim Entpacken eines Paars zeigt die Schleifenkarte jetzt beide Namen mit ihren Werten. Bei einer pausierten Coroutine führen Vor- und Rücksprung zum selben Aufruf, auch wenn zwischenzeitlich eine zweite Aufgabe dieselbe Funktion ausführt.

**Größenordnung.** Der Fahrplaner liest und prüft Verbindungen, sucht mit einer Prioritätswarteschlange eine Route und schreibt das Ergebnis. Seine 110 Quellzeilen ergaben unter CPython 3.12.14 in diesem Lauf 1.200 Ereignisse und 200 Lernschritte. Die längste Aufzeichnung stammt vom Münzwechsel mit 5.143 Ereignissen und 704 Lernschritten. Der Sprung zur Rückgabe hilft, zunächst das Ergebnis eines Aufrufs anzusehen und anschließend seine Berechnung zu verfolgen.

**Prüfumgebung.** Die 30 Aufgaben und die 33 Rekordertests wurden mit CPython 3.12.14 und 3.13.5 unter Linux geprüft. Die 30 Aufgaben gehören zu den insgesamt 64 Node-Tests. Der Browsertest bedient die produktive Oberfläche von der einfachen Auswahl über Filter und Mustervergleich bis zur Rekursion und zum Aufgabenwechsel. Der Installationstest startet die VSIX in einem frischen VS-Code-Profil und prüft unter anderem die Eingabe, den Aufrufsprung, die Sprache und die Ansichten.

Die Programme und ihre Sollwerte liegen im Quellpaket unter `tests/curriculum.test.js`, der Fahrplaner unter `tests/route_project/`. Mit `node --test tests/curriculum.test.js` lässt sich diese Aufgabenreihe separat wiederholen. Die Bedienproben simulieren das Vorgehen eines Lernenden. Wie selbstständig echte Einsteiger neue Aufgaben damit lösen, wurde nicht gemessen.

## Frühere Prüfungen

Die folgenden Prüfungen wurden am 10. Dezember 2026 unter Debian 13 auf x86-64 ausgeführt. Verwendet wurden Node.js 24.22.3, npm 11.19.1 und TypeScript 5.9.3. Für die Oberflächentests kamen Chromium 156.0.8078.79 sowie ein separates Profil von VS Code 1.100.3 zum Einsatz.

| Prüfung | Beobachtetes Ergebnis |
| --- | --- |
| TypeScript-Build im Strict-Modus | Erfolgreich, keine Compilerfehler |
| Python-Rekorder mit CPython 3.12.14 | 31 Tests bestanden |
| Derselbe Rekorder mit CPython 3.13.5 | 31 Tests bestanden |
| Node-Testlauf für Host, Prozess und Abspielmodell | 26 Tests bestanden |
| Produktions-Webview mit einem real aufgezeichneten Lauf | Browserprüfung bestanden |
| Installiertes VSIX in der offiziellen Linux-Desktopversion von VS Code | Installation, Start aus dem Editor und Bedientest bestanden |
| npm-Abhängigkeitsprüfung und Advisory-Abfrage | Ergebnisse in der [Sicherheitsdokumentation](SICHERHEIT.md) |

## Was die Tests nachweisen

**Python.** Die Suite prüft Zuweisung und Löschung, arithmetische Operatoren, Operanden verschachtelter Rechnungen, Wahrheitsprüfung mit benutzerdefiniertem `__bool__`, Kurzschluss, verschachtelte Zweige, for/while, leere Ranges, verschachtelte Schleifen, `break`, `continue` und einen durch `finally` überstimmten Sprung. Hinzu kommen Rekursion, Generatoren, Slicing, Comprehensions, Klassen, Aliase, Zyklen, eigene Module, globale Werte importierter Module, Syntaxfehler, behandelte und unbehandelte Ausnahmen, Eingabe, Unicode, Ausgabe und Größenlimits.

Das Kistenbeispiel prüft zwei Eingaben, die Übergabe der Kistengröße und die Rückgabe nach zwei Schleifendurchläufen. Historische Listen-Snapshots behalten ihre frühere Länge. Mehrere Tests führen dieselbe Datei zusätzlich direkt mit Python aus und vergleichen stdout. Ein gezielt beobachteter Funktionsaufruf hängt bei beiden Ausführungswegen genau ein Zeichen an eine Datei an. Ein separater Test prüft Ausgaben eines regulären Exit-Handlers.

**Sichere Inspektion und Protokoll.** Testobjekte besitzen unter anderem eine fehlschlagende `__repr__`, benutzerdefinierten Attributzugriff, eine Property oder einen eigenen Klassennamensraum. Die Aufnahme bleibt dabei ausführbar. Native Ausgabe, die wie eine Protokollzeile aussieht, landet in der Prozessdiagnose. Veraltete, doppelte und mehrzeilige Eingabeantworten werden abgewiesen. Ein Projektpfad enthält Leerzeichen, Sonderzeichen und Nicht-ASCII-Zeichen.

**Host und Abbruch.** Die Tests prüfen blockierende native Wartezeit, aktive Zeit ohne Eingabewartezeit, Abbruch beim Eingabedialog, unerwarteten Prozessabgang und das Beenden eines mitgestarteten Kindprozesses in derselben Gruppe. Ein separater Host-Test hält die Microsoft-API an ihrer Außengrenze durch eine Testimplementierung fest und startet den gelieferten Pfad als **echte virtuelle Umgebung**. Die Skriptausgabe von `sys.prefix` bestätigt die Wahl. Tests für Workspace Trust, ungespeicherte Dateien und das Veralten der Quellfassung verwenden eine isolierte VS-Code-API-Testumgebung.

**Webview.** Der Browser erhält einen echten Trace mit geteilter Liste und einer als Markup aussehenden Ausgabe. Texte bleiben Text. Beide Variablen verweisen auf dasselbe Objekt. Nach einer Mutation zeigt der Vergleich `list [3] → list [3, 5]`. Weitere Assertions prüfen Variablenverlauf, Marken, historische Konsole, Tastatur, verstellbare Teilung, den Änderungshinweis, die Breiten 390/640/1.100 Pixel und die Sichtbarkeit in drei VS-Code-Themeklassen. Der Test interceptiert ausschließlich lokale Testressourcen. Er prüft die angeforderten URLs und JavaScript-Fehler.

**Echter Editor.** Die offizielle VS-Code-CLI installiert das VSIX und führt `local-learning-tools.python-learning-visualizer@1.4.0` als installierte Erweiterung auf. Im Desktopfenster öffnet der Titelbutton die Webview für die geöffnete Testdatei. Der Test navigiert während der ersten ausstehenden Eingabe, beantwortet beide Fragen mit 9 und 10, findet beide Entscheidungen in der aufgerufenen Prüffunktion und prüft beim zweiten Treffer die Kette bis `True` sowie Zeile 2. Anschließend prüft er den Speicher, historische Navigation, Sprachwechsel, Zielgruppe, Inline-Werte, Kontrollfluss, Moduswechsel, Wiedergabe, Neustart, Abbruch und Schließen. Der VS-Code-Test lief mit vertrautem Testprojekt. Die Trust-Sperre wurde separat im Host-Test geprüft.

Im Verlauf der Prüfung wurde unter anderem ein Versionsunterschied beim Suspendieren von Generatoren in Python 3.13 korrigiert. Der entsprechende Test läuft mit beiden genannten Python-Versionen. Ein früher Versuch im Editor wurde durch eine VS-Code-Empfehlungsbenachrichtigung verdeckt. Das Testprogramm schließt diese Benachrichtigung im isolierten Profil vor dem Bedientest.

## Reproduktion

```sh
npm ci --ignore-scripts
npm test
python3 -m unittest discover -s tests -v
npm audit
npm run package
```

Der zweite Python-Befehl kann mit dem absoluten Pfad eines anderen Interpreters wiederholt werden. Die Host-Tests verwenden standardmäßig `python3`. `PLV_PYTHON` kann dafür auf den gewünschten Interpreter gesetzt werden.

Die optionalen UI-Tests benötigen die in `tests/requirements-ui.txt` festgehaltene Testumgebung. Für den Webview-Test genügt ein bereits installiertes Chromium.

```sh
python3 -m venv .venv-tests
.venv-tests/bin/python -m pip install -r tests/requirements-ui.txt
.venv-tests/bin/python tests/webview.py --chromium /usr/bin/chromium
```

Für den Editor-Test die VSIX-Datei in einem **separaten Testprofil** installieren und dieses Profil mit einem nur lokal erreichbaren CDP-Endpunkt starten. Ein englisches VS-Code-Fenster, die deutsche Voreinstellung des Visualizers und die im Testskript angegebene Beispieldatei aus dem Quellarchiv bilden den Ausgangszustand. Der Test verwendet nur dieses Testfenster. Er installiert keine Erweiterungen.

```sh
.venv-tests/bin/python tests/workbench.py http://127.0.0.1:19348
```

Die Ergebnisse geben Auskunft über die getesteten Programme, Versionen und Bedienpfade. Hardwaretests auf einem Apple-Silicon-Mac und einem Windows-System sowie eine vergleichende Lernstudie stehen aus.

## Lernführung in Version 1.4.0

Echte Programmläufe prüfen ein-, zwei- und dreistellig aufgerufene `range`-Funktionen, negative Schritte, leere Bereiche und einen später benutzten Bereich. Eingabetext, ganze Zahl, explizite Basis und die Zielvariable werden zusammenhängend geprüft. Weitere Fälle verwenden selbst definierte gleichnamige Funktionen, entpackte Argumente, `len`, Funktionsstandardwerte, f-Strings, `assert`, `with` und `match`. Ein Test vergleicht die Zahl der Aufrufe von `__index__`, `__int__` und `__len__` mit einem unveränderten Python-Lauf.

Der Browser bedient die Karten für die Eingabe `008` und eine Schleife mit Schrittweite 2. Eine Schleife mit 120 Wiederholungen und einer Frage in der Mitte zeigt 21 Lernschritte für 1.222 Einzelereignisse. Alle ursprünglichen Ereignisse bleiben erreichbar. Das installierte Paket wird zusätzlich in einem englischen VS-Code-Profil mit dem neutralen Kistenbeispiel geprüft.


## Ansicht direkt am Code in Version 1.5.0

Die Browserprüfung verwendet aufgezeichnete Python-Läufe. Sie prüft die Position der Grafik unmittelbar nach der markierten Zeile, zwei Namen für dieselbe Liste, den geänderten Listeninhalt und eine Eingabe mit anschließender Umwandlung. Weitere Fälle verfolgen Parameter und Standardwerte, die Restrechnung, beide Wege einer Bedingung, einen durch Kurzschluss ausgelassenen Ausdruck und einen Rückgabewert in der aufrufenden Bedingung. Die Prüfung kontrolliert die Position nach dem Wechsel zur geteilten Ansicht und nach der Rückkehr aus den Einzelschritten. Sie wechselt zwischen Deutsch und Englisch und prüft die Darstellung bei drei Fensterbreiten.

Im installierten VSIX öffnet die Editorprüfung eine Entscheidung in der neuen Codeansicht, prüft den gewählten Weg und wechselt für die ausführlichen Einzelschritte zur geteilten Ansicht. Die Prüfungen verwenden neutrale Beispielprogramme. Ob Lernende unbekannte Aufgaben dadurch selbstständig besser lösen, wurde in diesen Funktionstests nicht gemessen.


## Sprache und Startansicht in Version 1.5.1

Zwei zusätzliche Host-Tests prüfen die Voreinstellungen bei englischer VS-Code-Sprache, bewusst gewählte Alternativen sowie den Vorrang einer expliziten Projekteinstellung. Der Webview-Test prüft die Ansicht direkt am Code bei aktivem Flussdiagramm, in allen vier Schrittweiten, beim Öffnen von Einzelschritten und bei der Rückkehr aus der Variablenansicht. Der Editor-Test öffnet den Visualizer in einem frischen Testprofil, wechselt zu Englisch und geteilter Ansicht und öffnet ihn erneut. Nach der Rückwahl von Deutsch und Direkt am Code prüft er dieselben Einstellungen in einem weiteren neu geöffneten Visualizer.


## Freigabeprüfung für Version 1.6.0

Der Oberflächentest wechselt am selben Schritt zwischen den drei Ansichten. Bei 390, 640 und 1100 Pixeln Fensterbreite prüft er, ob die seitliche Karte rechts neben der markierten Zeile liegt und ob der Abstand zur nächsten Codezeile beim Aufklappen konstant bleibt. Die Unterzeilenansicht wird auf ihre tatsächliche Position zwischen den Codezeilen geprüft.

Zusätzliche Regressionstests decken eine abgelehnte Speicherung der Ansicht oder Sprache, die Wiederherstellung der Wahl beim erneuten Öffnen und den Vorrang einer Projekteinstellung ab. Für einen fehlenden Dateipfad und vertauschte benannte Argumente bei round werden die Erklärungen anhand echter Python-Aufzeichnungen geprüft.

## Textausschnitte und Lernschritte in Version 1.7.0

Der Browsertest folgt mit **Weiter** einem neuen Beispiel. Er prüft den negativen Startwert, den gelesenen Text, die aufklappbaren Zeichenpositionen, das Zusammensetzen zweier Textstücke und die Ausgabe samt Ausrufezeichen. Tests des Abspielmodells prüfen wiederholte Stücke, leere Ausschnitte, Schritte rückwärts sowie Ausgabe und Eingabe in derselben Aufzeichnung. Der Rekordertest vergleicht eigene Indexmethoden und eine Liste, die sich beim Bestimmen der Grenze ändert, mit der normalen Python-Ausführung.

Weitere Fälle prüfen normale und vorzeitige Programmenden, fehlende Argumente, unpassende Anzahlen beim Verteilen von Werten und eine Schrittweite von null. Die Tests simulieren das Durchklicken eines Lernenden. Eine unabhängige Erprobung mit einer Lerngruppe steht aus.
