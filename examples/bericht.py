"""Starte hier und folge den Aufrufen in textregeln.py."""

from textregeln import hat_genug_woerter


saetze = [
    "Guten Morgen",
    "Wo steht der Zug?",
    "Es  wird  hell.",
]

angenommen = []
for satz in saetze:
    if hat_genug_woerter(satz):
        angenommen.append(satz)

print(angenommen)
