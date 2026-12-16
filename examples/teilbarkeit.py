def ist_teilbar(zahl, teiler):
    return zahl % teiler == 0


def prüfe(werte):
    treffer = []
    for zahl in werte:
        if ist_teilbar(zahl, 3):
            treffer.append(zahl)
    return treffer


zahlen = [9, 8, 6]
auswahl = prüfe(zahlen)
print(auswahl)
