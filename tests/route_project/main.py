"""Compare a connection, an unreachable destination and an invalid source row."""
from contextlib import contextmanager
from pathlib import Path
from netz import lade, minute
from suche import route


@contextmanager
def protokoll(pfad):
    with pfad.open("w", encoding="utf-8") as datei:
        yield lambda text: print(text, file=datei)


def beschreibe(ergebnis):
    if ergebnis is None:
        return "keine Verbindung"
    weg, zeit = ergebnis
    h, m = divmod(zeit, 60)
    return " > ".join(weg) + f" um {h:02d}:{m:02d}"


def main():
    daten = """[
        ["Hafen","Markt","08:00",10], ["Hafen","Park","08:02",20],
        ["Markt","Park","08:12",4], ["Markt","Hafen","08:18",3],
        ["Park","Bad","08:19",7], ["Markt","Bad","08:11",30],
        ["Park","Hafen","08:15",2], ["Hafen","Bad","25:10",5]
    ]"""
    netz, fehler = lade(daten)
    pfad = Path("fahrten.txt")
    with protokoll(pfad) as schreibe:
        for von, nach in [("Hafen", "Bad"), ("Bad", "Hafen")]:
            schreibe(beschreibe(route(netz, von, nach, minute("07:55"))))
        schreibe(f"Fehler in Zeile {fehler[0][0]}")
    print(pfad.read_text(encoding="utf-8"), end="")


if __name__ == "__main__":
    main()
