# Sicherheit beim Lernen mit Python

## Bevor du ein Projekt startest

- Prüfe den Python-Code, seine Importe und die Projekteinstellungen. Der Visualizer startet den ausgewählten Interpreter mit den Rechten deines Benutzerkontos.
- Kontrolliere besonders `pythonLearningVisualizer.interpreter`. Ein Projekt kann diesen Pfad vorgeben. Ein unbekanntes Programm an dieser Stelle kann bereits beim Start Schaden verursachen.
- Verwende erfundene Eingaben. Auch eine als sensibel erkannte Antwort kann im Verlauf, in Variablen oder in der Ausgabe erscheinen.
- **Zurück** zeigt einen früheren Zustand. Bereits geänderte Dateien, versandte Daten oder andere Wirkungen des Programms bleiben bestehen.

Die [Sicherheitsdokumentation](docs/SICHERHEIT.md) beschreibt die lokalen Datenwege, die Grenzen des Prozessstarts und die Abhängigkeiten. Hinweise zu getesteten Systemen stehen unter [Kompatibilität](docs/GRENZEN.md).

## Ein Sicherheitsproblem melden

Verwende auf GitHub **Security → Report a vulnerability**, falls die private Meldung im Repository aktiviert ist. Wenn diese Möglichkeit fehlt, bitte über ein neutrales Issue um einen vertraulichen Meldeweg. Veröffentliche dabei keine technischen Details zum Sicherheitsproblem.

Für eine vertrauliche Meldung helfen die betroffene Version, Betriebssystem, Python- und VS-Code-Version, ein minimales Beispiel mit erfundenen Daten sowie das erwartete und das beobachtete Verhalten. Entferne persönliche Pfade und Zugangsdaten. Schicke keine vollständigen Aufzeichnungen oder privaten Projekte.
