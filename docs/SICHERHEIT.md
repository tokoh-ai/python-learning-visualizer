# Sicherheit, Datenschutz und Abhängigkeiten

## Was beim Start passiert

**Die Ausführung ist keine Sicherheits-Sandbox.** Der gewählte Python-Interpreter führt die geöffnete Datei mit den Rechten des Benutzers aus. Das Programm und seine importierten Module können Dateien lesen oder schreiben, Netzwerkverbindungen öffnen und Unterprozesse erzeugen. Das gilt auch für Import-Hooks und installierte Python-Umgebungen. Verwende vertrauenswürdige Projekte und Interpreter. Bereits erfolgte externe Aktionen bleiben beim Zurückblättern oder Abbrechen wirksam.

Restricted Mode deaktiviert die Erweiterung über das Manifest. Der Startbefehl und der Neustart prüfen zusätzlich `workspace.isTrusted`. Das Aktivieren des CodeLens-Providers beim Öffnen einer Python-Datei registriert ausschließlich Bedienelemente. Ein Python-Prozess entsteht erst durch einen ausdrücklich ausgelösten Visualisierungsbefehl. Die Erweiterung läuft in dem Workspace-Extension-Host, in dem das Projekt liegt. Für die gewünschte rein lokale Ausführung öffne einen lokalen Ordner im Desktop-VS-Code. Eine vom Benutzer gewählte Remote-SSH- oder Container-Sitzung verlagert den Workspace-Host entsprechend.

## Datenwege

Die Erweiterung enthält keine Telemetrie, Analytik, KI-Integration, Webfonts, Netzwerkclients oder Laufzeit-Downloads. Code, Eingaben, Konsolentexte und Snapshots laufen durch lokale Prozess-Pipes und das Webview-Messaging von VS Code. Bei der optionalen Interpreterwahl wird die bereits installierte Microsoft-Python-Erweiterung über ihre API angesprochen.

Die Aufzeichnung bleibt im Arbeitsspeicher. Beim Schließen der Registerkarte werden Verlauf, Quellbeobachter und Kindprozess freigegeben. Die Webview speichert über VS Code ausschließlich Darstellungspräferenzen wie Schrittweite und Schriftgröße. Trace-Daten werden weder ins Projekt noch in eine Verlaufsdatei geschrieben. Die Erweiterung erzeugt keine temporäre Programmdatei. `-B` unterbindet das Schreiben neuer Python-Bytecode-Caches durch den Interpreter. Betriebssystem-Swap, Crashdumps, VS Code selbst, fremde Erweiterungen sowie Aktionen des ausgeführten Programms liegen außerhalb dieser Zusagen.

**Verwende nur erfundene Testdaten.** Ein erkanntes Passwortfeld erhält einen Hinweis. Auch dort können Eingaben in den aufgezeichneten Variablen, der Eingabehistorie oder Ausgaben sichtbar sein. Prüfe deinen Bildschirm vor dem Teilen. Die Logikprüfung wertet vorhandenen Quelltext und Ereignisse aus. Sie sendet deine Erwartungen an keinen Dienst, startet keine zusätzlichen Testläufe und schreibt keine Änderungen an deinem Code.

### Welche Dateien liegen auf meinem Rechner?

VS Code entpackt bei der Installation das VSIX in seinen eigenen Erweiterungsordner. In einer normalen lokalen Desktopinstallation liegt dieser unter macOS und Linux meist in `~/.vscode/extensions/`, unter Windows in `%USERPROFILE%\.vscode\extensions\`. Portable oder angepasste Installationen können einen anderen Ort verwenden. Eine von dir heruntergeladene VSIX-Datei bleibt an ihrem Downloadort, bis du sie löschst.

Die Erweiterung legt beim Visualisieren keine eigene Verlaufsdatei, Datenbank oder Kopie deiner Python-Dateien auf der Festplatte an. Eingaben, Zwischenwerte, Suchtext und Sprungmarken bleiben Teil der laufenden Sitzung. Auch die neuen Lernhinweise werden im Speicher berechnet. Bei einer Auswahl von Sprache oder Ansicht speichert VS Code die Auswahl als Benutzereinstellung. Falls die Einstellungsdatei nicht beschrieben werden kann, merkt sich die Erweiterung die Darstellungswahl und den zugehörigen bisherigen Einstellungswert im VS-Code-Profilspeicher. VS Code verwaltet die Auswahl der übrigen Darstellungsoptionen und gegebenenfalls seine eigenen Protokolle oder Caches. Dein Python-Code und die von ihm geladenen Bibliotheken haben weiterhin ihre üblichen Dateirechte.

## Schutzmaßnahmen

- **Prozessstart.** `spawn` erhält Executable, Argumentliste und Arbeitsverzeichnis separat, mit abgeschalteter Shell. Leerzeichen und Sonderzeichen in Pfaden bleiben gewöhnliche Argumentbestandteile. Die Einstellung `pythonLearningVisualizer.interpreter` gibt ein ausführbares Programm vor und kann auf Projektebene gesetzt werden. Prüfe deshalb auch Arbeitsbereichseinstellungen, bevor du einem fremden Projekt vertraust. Der gestartete Prozess erbt die Prozessumgebung. Darin können vertrauliche Werte stehen.
- **Protokoll.** Eine reservierte Pipe ist vom gewöhnlichen stdout des Programms getrennt. Nachrichten werden begrenzt, als JSON gelesen und einem Lauf zugeordnet. Unerwartete Nachrichtentypen, fehlende Sitzungstokens oder unvollständiges Framing können den Lauf kontrolliert beenden. Native Standardausgabe kann keine reguläre Protokollmeldung vortäuschen. Ein absichtlich manipulierendes Programm im selben Interpreter kann dessen Speicher und Deskriptoren erreichen. Das Token ist eine Maßnahme gegen Kanalverwechslungen.
- **Eingabe.** Eine Antwort benötigt die passende offene Anforderungs-ID. Leerzeichen, Anführungszeichen und Markup bleiben Stringinhalt. Zulässig sind einzelne Zeilen bis 16.000 UTF-16-Codeeinheiten. Die Erweiterung evaluiert Eingaben nicht. Das Python-Programm bestimmt selbst, was es mit dem zurückgegebenen String macht.
- **Webview.** Skripte und ein lokales Stylesheet kommen aus dem freigegebenen Medienordner. Die CSP verwendet `default-src 'none'`, Nonces für Skripte, `connect-src 'none'`, `base-uri 'none'` und `form-action 'none'`. Quelltext und Objektwerte gelangen über DOM-Texte in die Oberfläche. Die Nachrichten aus der Webview haben feste Aktionen. Sie können weder einen beliebigen Dateipfad noch ein Programm zum Ausführen angeben.
- **Wertinspektion.** Nur exakte eingebaute Typen nutzen eingebaute Darstellungen. Instanzen werden über ihr tatsächliches Attribut-Dictionary gelesen, sofern ein passender eingebauter Dictionary-Deskriptor vorliegt. Klassennamensraum und Typ-Metadaten werden über fest bekannte eingebaute Deskriptoren gelesen. Benutzerdefinierte `repr`, Properties, benutzerdefinierte Deskriptoren und allgemeine `getattr`-Abfragen gehören nicht zum Snapshot-Pfad. Ein im eigentlichen Programm geschriebenes `print(obj)` führt selbstverständlich dessen reguläre Python-Methoden aus.
- **Grenzen.** Der Host setzt die aktive Laufzeit auch bei blockiertem Python durch. Der Rekorder begrenzt Darstellungsbudget, Containerbreite und Verschachtelung. Die Ereignisanzahl löst keinen Abbruch aus. Für Quelltext gelten 512 KiB pro Datei, für die gesamte Datenübertragung etwa 48 MiB. Der Host hat zusätzlich ein 50-MiB-Limit sowie eine 4-MiB-Grenze pro Nachrichtenzeile. Darstellungstiefe und Stackansicht sind auf vier Objektkanten beziehungsweise 40 Frames begrenzt. Gekürzte Informationen werden kenntlich gemacht.
- **Beenden.** Unter Unix erhält der Lauf eine eigene Prozessgruppe. Unter Windows verwendet der Host `taskkill /T /F` und einen direkten Kill als Rückfall. Ein absichtlich abgekoppelter Unterprozess, fremde Berechtigungen oder ein Betriebssystemfehler können das Aufräumen begrenzen. Größenlimits für Snapshots sind keine Speicherquote für beliebigen Python-Code.

## Abhängigkeiten und Prüfung

Die installierte VSIX enthält den kompilierten Extension Host, die Webview, den Rekorder, Beispiele und Dokumentation. Es gibt keine mitgelieferten npm-Laufzeitpakete und keine pip-Abhängigkeiten für den Rekorder. VS Code, seine mitgelieferte Node-/Electron-Laufzeit und eine vorhandene CPython-Installation bilden die Laufzeitplattform.

| Nur für die Entwicklung | Exakte Version | Verwendungszweck |
| --- | --- | --- |
| typescript | 5.9.3 | Offizieller TypeScript-Compiler |
| @types/vscode | 1.95.0 | API-Typen zur Mindestversion von VS Code |
| @types/node | 22.15.30 | Typprüfung für Prozess-, Pfad-, Stream- und Kryptografie-APIs |
| undici-types | 6.21.0 | Transitive Typdeklarationen von @types/node |
| playwright | 1.62.0 | Optionale UI-Prüfung mit vorhandenem Chromium oder dem Test-VS-Code |
| greenlet, pyee, typing_extensions | 3.5.5, 13.0.1, 4.16.0 | Python-Abhängigkeiten des optionalen UI-Testwerkzeugs |

Die Node-Versionen und Integritätswerte stehen in `package-lock.json`. Die optionale Python-Testumgebung hat eine eigene Versionsliste in `tests/requirements-ui.txt`. Das Packskript verwendet die Standardbibliothek und erstellt das VSIX-Format direkt. Die ursprüngliche Installation von 2.1.0 wurde mit der offiziellen VS-Code-CLI verifiziert. Für die GitHub-Fassung wurden Dokumentation, Lizenz und Verpackung angepasst. Die Prüfung dieses Pakets erfolgte statisch.

Am 16. Dezember 2026 meldete `npm audit --json` für die vier installierten Entwicklungspakete null bekannte Schwachstellen. Für die vier optionalen Python-Testpakete enthielten die versionsbezogenen Metadaten von [PyPI](https://pypi.org/) keine gemeldeten Schwachstellen. Das sind Momentaufnahmen der veröffentlichten Meldungen. Ein unabhängiges Sicherheitsaudit des Erweiterungscodes steht aus.

Die Markierungen für Aufrufe, der Zeilenindex und die Zwischenwerte entstehen lokal. Die Erweiterung führt Ausdrücke für Erklärungen nicht ein zweites Mal aus und lädt dafür keine Daten nach. Die Beispielaufgaben enthalten eigene Testdaten. Die drei Archive entstehen aus einer festen Dateiliste. Der in VS Code geöffnete Projektordner, das Profil und aktuelle Aufzeichnungen gehören nicht dazu.
