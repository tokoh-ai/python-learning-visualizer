# Wenn der Code läuft und trotzdem etwas fehlt

Python meldet einen Fehler, wenn eine Anweisung nicht ausgeführt werden kann. Eine vergessene Prüfung kann dagegen völlig gültiger Python-Code sein. **Logik prüfen** hilft dir, den Unterschied zwischen deinem Ziel und einem konkreten Lauf zu finden.

## Probiere es mit einer zweiten Antwort

Öffne das [Quiz](../examples/quiz.py) oder speichere den folgenden Code als `quiz.py`. Die Lücke ist für diese Übung absichtlich eingebaut.

```python
def pruefe(antwort):
    if antwort == 12:
        print("Richtig!")
    else:
        print("Versuche es noch einmal.")
        neue_antwort = int(input("Was ist 3 mal 4? "))


start = int(input("Was ist 3 mal 4? "))
pruefe(start)
```

1. **Sage zuerst voraus, was passieren soll.** Bei der ersten Eingabe `10` möchtest du einen zweiten Versuch. Nach `12` erwartest du die Ausgabe `Richtig!`.
2. **Starte die Visualisierung.** Gib `10` und danach `12` ein. Das Programm endet ohne Fehlermeldung. Die richtige zweite Antwort wurde zwar eingelesen, die Bestätigung fehlt.
3. **Öffne oben „Logik prüfen“.** Du siehst den Weg von der Bedingung über die neue Eingabe bis zum Ende von `pruefe()`. Jede Zeile mit einem Pfeil bringt dich zum damaligen Zustand. Die neue Variable `neue_antwort` enthält `12`. Die Bedingung oben hat nur die erste Antwort geprüft.
4. **Wähle „Aufrufe prüfen“.** Die Erwartung „mindestens 2“ ist für dieses Beispiel vorbereitet. Klicke auf **Mit dem Lauf vergleichen**. Die Funktion ist einmal gestartet, die Frage wurde zweimal gestellt. Das sind zwei verschiedene Dinge.
5. **Vergleiche die [Lösung mit Schleife](../examples/quiz_loesung.py).** Sie prüft jede gültige Zahl in einem eigenen Aufruf. Probiere auch `10`, `5` und `12`. Du solltest drei Aufrufe sehen und die Liste `versuche` sollte am Ende drei Einträge haben.

### Warum reicht eine weitere Eingabe nicht aus?

`input()` wartet auf Text. `int()` wandelt passenden Text in eine ganze Zahl um. Das `=` speichert diese Zahl. Keine dieser drei Anweisungen springt automatisch zurück zur Bedingung. Dafür brauchst du einen weiteren Aufruf oder eine Schleife, die den Prüfteil erneut erreicht.

Eine mögliche Zeile direkt unter der zweiten Eingabe im `else`-Zweig ist `pruefe(neue_antwort)`. Die Funktion ruft sich dann selbst auf. Das heißt **Rekursion**. Bei vielen falschen Antworten warten immer mehr offene Aufrufe auf das Ende des jeweils nächsten. Eine Schleife ist für beliebig viele Versuche meist leichter nachzuvollziehen.

## Was bedeutet ein Hinweis?

- **Im Lauf beobachtet** verbindet konkrete Ereignisse. Eine Eingabe wurde zum Beispiel gespeichert und die Funktion endete anschließend, ohne den Namen erneut zu lesen.
- **Im Code gefunden** beschreibt einen Zusammenhang, den du auch mit anderen Werten prüfen solltest. Zum Beispiel schließt eine Bedingung einen Wert in Liste A aus. Die nächste Zeile sucht ihn in Liste B. Ein Wert kann in beiden Listen fehlen. Eine mit **Im Code** bezeichnete Zeile hat an dieser Stelle keinen belegten Sprung im Lauf.
- **Mögliche Zeile** ist ein Vorschlag. Die Erweiterung ändert keine Dateien. Überlege zuerst, ob der Vorschlag zu deiner Aufgabe passt.
- **Kein passender Hinweis** lässt die Frage offen, ob dein Programm fachlich richtig ist. Gerade bei Formeln, Preisen und Spielregeln kennst du die gewünschte Antwort am besten.

Die Zahl an **Logik prüfen** zählt Hinweise, keine Python-Fehler. Bei mehreren Hinweisen wechselst du mit den Pfeiltasten im Fenster. Mit **Esc** schließt du die Prüfung. Wiederholungen derselben Auffälligkeit an derselben Stelle sind zusammengefasst.

## Sieben eigene Prüfungen

Lege deine Erwartung unter **Logik prüfen → Eigene Erwartung** fest. Du kannst dieselbe Aufzeichnung mehrfach prüfen. Erst ein neuer Programmstart führt deinen Code erneut aus.

| Deine Frage | Auswahl | Was verglichen wird |
| --- | --- | --- |
| Wurde die Funktion erneut aufgerufen? | Aufrufe einer Funktion | Wie oft der aufgezeichnete Python-Code dieser Funktion gestartet ist. Eine Fortsetzung nach `yield` zählt nicht als neuer Start. |
| Hat das Programm noch einmal gefragt? | Anzahl der Eingaben | Alle beobachteten `input()`-Fragen im gesamten Lauf, auch in anderen Funktionen. |
| Hat meine Rechnung das gewünschte Ergebnis? | Wert einer Variablen am Ende | Typ und Endwert einer einfachen Variablen im Hauptprogramm. Wenn die passende Zuweisung zu sehen ist, führt ein Link zu ihr. |
| Ist der richtige Gegenstand im Korb? | Eintrag in einer Liste am Ende | Ob ein bestimmter Eintrag enthalten ist oder fehlen soll. Du siehst auch, wie oft dieser Typ und Wert vorkommt. |
| Enthält die Ergebnisliste so viele Einträge wie geplant? | Länge einer Liste am Ende | Die Zahl der Einträge in einer vollständig sichtbaren Liste am Ende des Hauptprogramms. |
| Wurde mein Zweig erreicht? | Bestimmte Zeile erreicht | Ob Python den Beginn der gewählten Zeile gemeldet hat. Wähle möglichst eine eigene Zeile **im** Zweig. |
| Kam eine Bestätigung? | Text in der Ausgabe | Ob der eingegebene Text in der aufgezeichneten Standardausgabe vorkommt. Die Großschreibung zählt. Die Frage und das Echo von `input()` bleiben außen vor. |

Bei einer Anzahl kannst du zwischen **genau**, **mindestens** und **höchstens** wählen. Eine Erwartung von null ist ebenfalls erlaubt. Wenn der Lauf abbricht, zeigt **Ergebnis offen**, dass sich aus dem beobachteten Teil kein vollständiger Vergleich ableiten lässt.

### Die Länge stimmt und trotzdem ist der falsche Artikel im Korb

```python
lager = [1, 2, 3]
korb = []
gewuenscht = 2
korb.append(lager.pop())
```

Du erwartest einen Artikel, nämlich Nummer 2. Die Prüfung **Länge einer Liste am Ende** ergibt für `korb` tatsächlich einen Eintrag. Wähle nun **Eintrag in einer Liste am Ende**, dann `korb`, **enthalten**, **Ganzzahl** und `2`. Du erhältst null Treffer. Denn `pop()` ohne Positionsangabe hat die letzte Nummer genommen, also `3`. Die Länge allein hätte diese Verwechslung nicht aufgedeckt.

Wenn die Nummer in `lager` vorkommt, kannst du sie mit `lager.remove(gewuenscht)` entfernen und mit `korb.append(gewuenscht)` hinzufügen. Teste anschließend beide Listen. Überlege auch, wie das Programm bei einer unbekannten Nummer antworten soll.

**Typ und Wert** müssen bei diesen Prüfungen zusammenpassen. Wähle für den Text `"2"` den Typ **Text** und tippe `2` ohne Anführungszeichen. Die ganze Zahl `2` und die Kommazahl `2.0` zählen getrennt. Das ist eine strengere Frage als `2 == 2.0` in Python. Bei Kommazahlen gilt der genaue gespeicherte Wert. Wenn du auf Cent runden willst, prüfe den Wert nach dem gewünschten Rundungsschritt.

## Weitere Denkfehler zum Ausprobieren

Die Beispiele zeigen, auf welche Unterschiede du beim Testen achten kannst. Eine Regel greift nur, wenn passende Informationen über die jeweilige Stelle vorliegen.

### Eingaben und Entscheidungen

| Situation | Was passiert? | Sinnvolle Gegenprobe |
| --- | --- | --- |
| `n = input()` und `n == 3` | Eine Texteingabe und eine Zahl sind verschieden. | Gib `3` ein und vergleiche mit `"3"`. |
| `match n` mit `case 1` und `case 2` | Die Texteingabe `"1"` passt zu keiner dieser Zahlen. | Vergleiche mit `case "1"` und teste einen unbekannten Wert. |
| Mehrere `if`- oder `elif`-Optionen für eine Eingabe | Keine Bedingung trifft zu und der Programmteil endet. | Probiere einen erlaubten Ausstieg und eine unbekannte Option. Brauchen sie unterschiedliche Antworten? |
| `n not in a` und anschließend `b.index(n)` | Ein Wert kann in beiden Listen fehlen. | Nimm `a = [1]` und `b = [2]`. Probiere `1`, `2` und `3`. |
| `bool("False")` | Jeder nicht leere Text gilt als wahr. | Vergleiche `""`, `"0"` und `"nein"`. |
| `"10" < "2"` | Python vergleicht Zeichen von links nach rechts. | Vergleiche danach `10 < 2`. |
| `if n == 1 or 2:` | Schon die alleinstehende `2` genügt als wahrer Teil. | Teste `n = 9` mit `if n in (1, 2):`. |
| `if n != 1 or n != 2:` | Mindestens einer der Vergleiche ist für ganze Zahlen immer wahr. | Vergleiche die Antworten für `1`, `2`, `9` mit `n not in (1, 2)`. |
| `if 7 < n < 1:` | Keine ganze Zahl ist gleichzeitig größer als 7 und kleiner als 1. | Sollen die Grenzen vertauscht sein? |
| `if n >= 60:` vor `elif n >= 90:` | Der erste Treffer nimmt dem zweiten alle passenden Werte weg. | Teste 59, 60, 89 und 90. |
| Zwei getrennte `if` mit einem `else` am zweiten | Auch wenn das erste `if` zutraf, kann das zweite sein `else` ausführen. | Prüfe, ob `elif` zu deinem Ziel passt. |
| `if text.find("a"):` | Die Position `0` gilt als falsch. „Nicht gefunden“ ergibt `-1` und gilt als wahr. | Teste `"abc"` und `"xyz"` mit `"a" in text`. |
| `if bereit:` bei einer Funktion | Python prüft das Funktionsobjekt. Der Funktionskörper läuft dabei nicht. | Rufe die Funktion mit den passenden Argumenten auf. |
| `0.1 + 0.2 == 0.3` | Die beiden Kommazahlen liegen dicht beieinander. | Überlege, wie groß eine erlaubte Abweichung sein darf. |
| Gleiche Werte mit `is` prüfen | `is` vergleicht die Identität eines Objekts. | Vergleiche zwei getrennt erzeugte Texte mit `==`. |

### Funktionen und Schleifen

| Situation | Was passiert? | Sinnvolle Gegenprobe |
| --- | --- | --- |
| Eine Funktion druckt nur das Ergebnis | Der Aufrufer erhält `None`. | Vergleiche `print(zahl)` mit `return zahl`. |
| `ist_gueltig(n)` steht als eigene Zeile da | Eine einfache Prüfung liefert `False`, doch die nächste Zeile läuft trotzdem. | Soll sich der Ablauf ändern? Verwende das Ergebnis in einer Bedingung. |
| Nur ein Zweig hat `return` mit Wert | Der andere Weg kann am Funktionsende `None` liefern. | Teste auch einen Wert außerhalb der Bedingung. |
| Ein innerer Aufruf wird allein hingeschrieben | Sein Wert kann bei der Rückkehr verloren gehen. | Folge der Rückgabe bis zum allerersten Aufruf. |
| `return` in `finally` | Die zweite Rückgabe kann die vorbereitete erste ersetzen. | Prüfe, ob das Aufräumen auch ohne zweite Rückgabe funktioniert. |
| `def sammle(x, werte=[]):` | Eine veränderte Standardliste kann beim nächsten Aufruf wieder da sein. | Rufe die Funktion zweimal ohne eigene Liste auf. |
| `return False` schon beim ersten Fehlschlag | Spätere Treffer können unerreichbar sein. | Platziere den einzigen Treffer an Position zwei. |
| `range(6, 1)` | Mit der voreingestellten Schrittweite `1` gibt es keine Runde. | Vergleiche mit `range(6, 1, -1)`. |
| `range(len(xs)-1)` | Als letzter Index fehlt `len(xs)-1`. | Nutzt du Paare aus `xs[i]` und `xs[i+1]`? Dann kann das gewollt sein. |
| `i += 2` am Ende von `for i in range(...)` | Die nächste Runde belegt `i` erneut. | Nimm die Schrittweite direkt in `range` auf. |
| `summe = 0` am Anfang jeder Runde | Der bisherige Zwischenstand geht verloren. | Probiere die Initialisierung vor der Schleife aus. |
| `n =+ 1` | `n` erhält wieder den Wert `+1`. | Vergleiche mit `n += 1`. |
| `while` mit gleichbleibendem Zähler | Die Aufzeichnung kann an der Zeit- oder Speichergrenze enden. | Wird der Zähler auch auf einem Weg mit `continue` verändert? |
| Anweisung direkt unter `return` im selben Block | Der Aufruf endet vorher. | Soll die Anweisung vor das `return` oder in einen anderen Block? |
| Eine Liste wird beim Durchlaufen kürzer | Nachrückende Elemente können übersprungen werden. | Vergleiche eine Schleife über `xs` mit einer über `xs.copy()`. |
| Zwei Folgen mit ungleichen Längen in `zip` | Die kürzere Folge begrenzt die Zahl der Paare. | Probiere bewusst unterschiedliche Längen und `strict=True` aus. |

### Werte, Listen und Fehler

| Situation | Was passiert? | Sinnvolle Gegenprobe |
| --- | --- | --- |
| `punkte == 5` als eigene Anweisung | Das Ergebnis des Vergleichs wird verworfen. | Prüfe, ob du mit `=` einen Wert zuweisen wolltest. |
| `n + 1` als eigene Anweisung | Der neue Wert wird nicht gespeichert. | Beobachte `n` vor und nach `n += 1`. |
| `text.strip()` ohne Zuweisung | Die Methode liefert einen neuen Text. | Gib vorher und danach `repr(text)` aus. |
| `xs = xs.sort()` | Die Liste wird sortiert und `xs` anschließend an `None` gebunden. | Vergleiche `xs.sort()` mit `neu = sorted(xs)`. |
| `if xs.append(n):` | Das Anhängen gelingt. Die Bedingung erhält `None`. | Trenne Änderung und anschließende Prüfung. |
| `zeilen = [[0] * 2] * 3` | Drei Stellen verweisen auf dieselbe innere Liste. | Ändere `zeilen[0][1]` und beobachte alle drei Stellen. |
| `{"a": 1, "a": 2}` | Der zweite Eintrag ersetzt den ersten. | Wie viele Schlüssel enthält das Ergebnis? |
| `except ValueError: pass` | Eine ungültige Zahl kann ohne Rückmeldung übergangen werden. | Gib absichtlich Text ein. Was soll als Nächstes passieren? |

## Was offen bleibt

Die Regeln verwenden den gelesenen Quellcode und die Aufzeichnung. Sie können weder deine Aufgabenstellung kennen noch jeden ungetesteten Pfad untersuchen. Für eine andere Eingabe musst du den Lauf selbst neu starten. Die Erweiterung erzeugt keine weiteren Versuche im Hintergrund. Benutze für Eingaben nur erfundene Daten. Weitere Einzelheiten findest du unter [Grenzen](GRENZEN.md) und [Sicherheit](SICHERHEIT.md).
