# Python Learning Visualizer

Verfolge in **Visual Studio Code**, wie dein Python-Programm zu einem Ergebnis kommt. Die aktive Zeile steht neben der Erklärung. Du siehst, welche Werte in eine Rechnung eingehen, wo eine Funktion aufgerufen wurde und welcher Zweig als Nächstes läuft.

**Version 2.1.0** · VS Code Desktop ab 1.95 · CPython 3.11–3.15 · Deutsch und Englisch

[**VSIX herunterladen**](download/python-learning-visualizer-2.1.0.vsix?raw=true) · [Installation](#installation) · [Lernbeispiele](examples/README.md) · [Bedienung](docs/BEDIENUNG.md) · [Lizenz](LICENSE.md) <!-- github-only -->

![Der Visualizer zeigt in Zeile 5 die vier Wörter aus text.split(), das Ergebnis von len und die Rückgabe an Zeile 9.](docs/visualizer.png)

*Im Beispiel wartet `lang_genug()` in Zeile 9 auf eine Zahl. Die Karte zeigt, wie `wortzahl()` sie berechnet und wohin die `4` zurückgeht.*

## Installation

1. Installiere VS Code Desktop und einen passenden CPython-Interpreter. Für die fertige Erweiterung brauchst du weder Node.js noch ein zusätzliches Python-Paket.
2. Lade die Datei `python-learning-visualizer-2.1.0.vsix` aus dem Ordner `download` dieses GitHub-Projekts herunter. Falls GitHub die Dateiansicht öffnet, wähle **Download raw file**.
3. Öffne in VS Code die Befehlspalette mit **⌘ ⇧ P** auf dem Mac oder **Strg + Umschalt + P** unter Windows und Linux.
4. Suche nach **VSIX** und wähle **Erweiterungen: Aus VSIX installieren…** bzw. **Extensions: Install from VSIX…**. Wähle die heruntergeladene Datei aus. Die Herausgeberkennung lautet `local-learning-tools`.

Bei einem Update kannst du die neue VSIX direkt installieren. Schließe eine bereits offene Visualisierung und starte sie anschließend erneut.

> [!IMPORTANT]
> Die Erweiterung führt Python mit deinen Benutzerrechten aus. Öffne nur vertrauenswürdige Projekte und prüfe den eingestellten Interpreter. Dein Programm und seine Importe können Dateien verändern und Netzwerkverbindungen öffnen. Gib nur Testdaten ein, denn Antworten können in der Aufzeichnung sichtbar bleiben.

## Dein erster Lauf

Speichere diesen Code als `woerter.py`. Die beiden Leerzeichen nach „Heute“ sind Absicht.

```python
text = "Heute  scheint die Sonne"
anzahl = len(text.split())
print(anzahl)
```

Klicke rechts oben im Editor auf **Ausführung visualisieren**. Gehe mit **Weiter** zur zweiten Zeile. Bewege die Maus über eine Rechnung oder wähle sie mit der Tabulatortaste. Die zugehörige Stelle im Code leuchtet auf.

| Ausdruck | Was passiert? | Ergebnis |
| --- | --- | --- |
| `text.split()` | Python trennt die Wörter. Aufeinanderfolgende Leerzeichen bilden zusammen eine Trennstelle. | `['Heute', 'scheint', 'die', 'Sonne']` |
| `len(…)` | Python zählt die Einträge dieser Liste. | `4` |
| `anzahl = …` | Der Name `anzahl` erhält die berechnete Zahl. | `anzahl = 4` |

**Warum kann daraus eine 5 werden?** Ersetze `split()` durch `split(" ")`, speichere und starte neu. Jetzt trennt jedes einzelne Leerzeichen. Zwischen den ersten beiden entsteht ein leerer Eintrag `''`, den `len` mitzählt.

## Was möchtest du verstehen?

| Frage | Probiere es aus |
| --- | --- |
| Warum springt Python in diese Funktion? | Öffne [Wortzahl und Entscheidung](examples/woerter.py). Folge oben der Aufrufkette und gehe zur Rückgabe. Du siehst, wie aus `4 >= 3` die Antwort `True` für das `if` wird. |
| Was passiert im 17. Durchlauf? | Wähle in [Summen](examples/summen.py) den 17. Wert. Öffne bei Bedarf nur die Einzelschritte für diesen Wert. |
| Warum hat sich auch die andere Variable geändert? | Im [Listenbeispiel](examples/referenzen.py) zeigen zwei Namen auf dieselbe Liste. Verfolge beide Verweise beim Anhängen eines Eintrags. |
| Warum wird die zweite Antwort ignoriert? | Gib im [Quiz](examples/quiz.py) erst `10` und dann `12` ein. Öffne **Logik prüfen** und vergleiche den Ablauf mit der [Lösung](examples/quiz_loesung.py). |
| Wie finde ich eine Zeile in einer anderen Datei wieder? | Starte [bericht.py](examples/bericht.py) mit [textregeln.py](examples/textregeln.py) im selben Ordner. Wähle **Zu Zeile** und suche nach dem zweiten Treffer in Zeile 5 der Hilfsdatei. |

### Durch die Aufzeichnung navigieren

- **Weiter und Zurück** bewegen dich durch die gespeicherten Zustände eines Laufs. Dabei führt die Erweiterung deinen Code nicht erneut aus. **Neu starten** führt ihn erneut aus.
- **Python wartet auf deine Eingabe** erscheint bei `input()`. Gib deine Antwort im Feld bei den Abspieltasten ein und drücke Enter. Erst danach kann Python den Rest des Laufs aufzeichnen.
- **Schritt erklären → Einzelschritte ansehen** öffnet die Details einer Rechnung. **Zurück zum Lernschritt** bringt dich zur Übersicht zurück.
- **Werkzeuge** enthält die Sprachwahl, die Suche, den Verlauf und weitere Ansichten. Anfangs ist die Sprache Deutsch und die Erklärung steht neben der Codezeile. Du kannst sie auch unter die Zeile setzen oder die geteilte Ansicht wählen.

## Datenschutz und Grenzen

Der Visualizer erzeugt Erklärungen mit festen Regeln und ohne KI-Dienst. Die Erweiterung enthält keine Telemetrie. Sie hält Aufzeichnungen während der Sitzung im Arbeitsspeicher. VS Code speichert Darstellungsoptionen wie Sprache und Ansicht. Bei einer Remote-Sitzung läuft der Python-Prozess dort, wo der VS-Code-Arbeitsbereich ausgeführt wird.

Die Logikprüfung kann Auffälligkeiten erklären. Ob ein Ergebnis die Aufgabe erfüllt, hängt von deiner Absicht ab. Mit **Eigene Erwartung** kannst du zum Beispiel einen Endwert oder einen Text in der Ausgabe prüfen. Große Objektgraphen, Laufzeit und Datenmenge begrenzen die Aufzeichnung. Für die aktive Ausführung gelten standardmäßig 30 Sekunden, Wartezeiten für Eingaben zählen dabei nicht mit.

[Datenschutz und Ausführungsrechte](docs/SICHERHEIT.md) · [Unterstützung und Grenzen](docs/GRENZEN.md) · [Sicherheitsprobleme melden](SECURITY.md)

## Häufige Fragen

<details>
<summary>VS Code findet Python nicht. Was kann ich tun?</summary>

Mit der Microsoft-Python-Erweiterung kannst du über **Python: Select Interpreter** eine Umgebung wählen. Alternativ trägst du den vollständigen Pfad zum Python-Programm unter `pythonLearningVisualizer.interpreter` ein. Diese Einstellung hat Vorrang. Verwende keine zusätzlichen Startparameter. Ohne explizite Auswahl und ohne Microsoft-Python-Erweiterung nutzt der Visualizer `python3` bzw. unter Windows `python` aus dem Suchpfad.

</details>

<details>
<summary>Wo finde ich die Beispiele und weitere Erklärungen?</summary>

Im [Übungsordner](examples/README.md) stehen die Aufgaben und Python-Dateien. Für eine lokale Kopie kannst du auf GitHub **Code → Download ZIP** wählen, das Archiv entpacken und den Ordner `examples` in VS Code öffnen. Die [Bedienungsanleitung](docs/BEDIENUNG.md) erklärt Tastatursteuerung und Einstellungen. [Logik prüfen](docs/LOGIK.md) zeigt typische Denkfehler und die Grenzen der Hinweise.

</details>

## Aus dem Quellcode bauen

Du benötigst Node.js ab Version 22, npm und CPython 3.11–3.15. Die Build-Befehle erwarten `python3` im Suchpfad. Führe sie im Verzeichnis mit `package.json` aus.

```sh
npm ci --ignore-scripts
npm test
npm run package
```

`npm run package` baut die Erweiterung und legt eine VSIX, ein Quellarchiv und ein Beispielarchiv im Projektordner ab. Die [Architektur](docs/ARCHITEKTUR.md) erklärt das Zusammenspiel von VS Code, Python und Webview. Der [Prüfbericht](docs/TESTS.md) nennt die tatsächlich getesteten Umgebungen und die Befehle für weitere Prüfungen.

## Lizenz

Der Quellcode ist öffentlich einsehbar. Du darfst den Visualizer zum privaten Lernen und im nichtkommerziellen Unterricht verwenden, verändern und unter den [Lizenzbedingungen](LICENSE.md) kostenlos weitergeben. Kennzeichne Änderungen und lege die Lizenz bei.

Verkauf, betriebliche Nutzung einschließlich interner Schulungen, bezahlte Kurse, Werbung und andere kommerzielle Nutzungen erfordern eine gesonderte Erlaubnis. Das gilt auch für veränderte Fassungen. Die übliche Vergütung von Lehrkräften im erlaubten Unterricht ist zulässig. Die Lizenz schränkt die geschäftliche Nutzung ein und ist damit keine Open-Source-Lizenz im Sinne der Open Source Initiative.
