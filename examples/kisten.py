def volle_kisten(stueck, groesse):
    if stueck % groesse == 0:
        return stueck // groesse
    return 0


def packung_waehlen(stueck, maximum=6):
    for plaetze in range(2, maximum + 1):
        anzahl = volle_kisten(stueck, plaetze)
        if anzahl:
            return anzahl
    return stueck


lieferung = int(input("Wie viele Stücke? "))
grenze = int(input("Maximale Kistengröße? "))
kisten = packung_waehlen(lieferung, grenze)
print(f"Benötigte Kisten: {kisten}")
