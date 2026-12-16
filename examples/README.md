# Python selbst nachverfolgen

Entpacke den Ordner und öffne ihn in VS Code. Öffne eine der genannten Python-Dateien. Klicke oben rechts auf **Ausführung visualisieren**. Die Aufgaben verwenden nur Python. Probiere sie mit erfundenen Testdaten aus.

## 1 · Wie wird aus einem Satz eine Zahl?

Öffne **woerter.py**. Schätze zuerst, wie viele Wörter die Nachricht hat. Drücke **Weiter**, bis du `return len(text.split())` erreichst. Zeige auf die beiden Rechnungen. Was bekommt `len` von `split`?

Ändere `split()` zu `split(" ")`, speichere und starte neu. Die zwei Leerzeichen im Satz sind Absicht. Suche in der Liste nach `''`. Warum wird die Liste jetzt um einen Eintrag länger?

## 2 · Warum geht es jetzt in eine andere Datei?

Starte **bericht.py** und lass **textregeln.py** im gleichen Ordner. Welche zwei Sätze landen in der Ausgabe? Verfolge oben die Namen der Funktionen. Bei `zaehle` erhältst du eine Zahl, bei `hat_genug_woerter` eine Antwort auf eine Frage. Finde den ersten Zeitpunkt, zu dem diese Antwort `True` ist.

Ändere den Aufruf in `hat_genug_woerter(satz, minimum=4)`. Sage vor dem Start voraus, welcher Satz jetzt noch übrig bleibt.

## 3 · Wie prüfe ich eine lange Wiederholung?

Öffne **summen.py**. Wähle in der Übersicht zu `sum` den 4. Wert und danach den 17. Wert. Welche Eingabe führt zu `0`, welche zu `3`? Vergleiche die aufgeklappten Rechnungen. Die vier Textzeilen kommen jeweils fünfmal vor, die Summe ist `30`.

## Weitere Aufgaben

| Datei | Worauf du achten kannst |
| --- | --- |
| `messwerte.py` | Wo wird aus Text eine Zahl? Warum ist die Summe trotz leerer und ungültiger Felder `25`? |
| `teilbarkeit.py` | Weshalb kommt die `8` im Ergebnis nicht vor? Folge dem Rest der Division bis zum `if`. |
| `kisten.py` | Gib erst `9` und dann `10` ein. Bei welcher Größe endet die Suche? |
| `referenzen.py` | Warum sieht man die Birne über zwei verschiedene Namen? |
| `rekursion.py` | Wie viele Aufrufe warten, wenn `n` den Wert `1` hat? Gehe die Rückgaben bis `24` durch. |
| `quiz.py` | Die Lücke ist Absicht. Gib zuerst `10` und dann `12` ein. Öffne **Logik prüfen** und suche nach der zweiten Antwort. |
| `quiz_loesung.py` | Vergleiche dieselben Eingaben. Was hält die Schleife jetzt an? |

Die Beispiele lesen und schreiben keine eigenen Dateien und brauchen keine Netzwerkverbindung. Wie bei jedem lokalen Python-Programm solltest du den Code vor dem Start prüfen.
