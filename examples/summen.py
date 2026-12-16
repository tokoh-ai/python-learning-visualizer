"""Wähle in der Übersicht einzelne Werte und vergleiche die Textzeilen."""

zeilen = ["rot grün blau", "gelb", "hell dunkel", ""] * 5
gesamt = sum(len(s.split()) for s in zeilen)
print(gesamt)
