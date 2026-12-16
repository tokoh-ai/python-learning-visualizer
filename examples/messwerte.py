"""Von einer Textzeile zur Summe. Leere und ungültige Spalten bleiben außen vor."""


def als_zahl(feld):
    text = feld.strip()
    if text.isdecimal():
        return int(text)
    return 0


def auswerten(zeile):
    werte = [als_zahl(feld) for feld in zeile.split(";")]
    return sum(werte)


daten = " 12; 8;; fehlt; 5 "
print(auswerten(daten))
