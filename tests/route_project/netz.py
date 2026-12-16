"""Small immutable connections and a validated timetable built from JSON."""
from dataclasses import dataclass
from datetime import timedelta
import json
import re


@dataclass(frozen=True, slots=True)
class Fahrt:
    ziel: str
    start: int
    dauer: int

    @property
    def ankunft(self):
        return self.start + self.dauer


def minute(text):
    if not re.fullmatch(r"[0-2]\d:[0-5]\d", text):
        raise ValueError(f"Uhrzeit: {text}")
    stunde, minuten = map(int, text.split(":"))
    if stunde > 23:
        raise ValueError(f"Uhrzeit: {text}")
    return int(timedelta(hours=stunde, minutes=minuten).total_seconds() // 60)


def lade(text):
    netz = {}
    fehler = []
    for nummer, zeile in enumerate(json.loads(text), 1):
        try:
            match zeile:
                case [str(von), str(nach), str(zeit), int(dauer)] if dauer > 0:
                    fahrt = Fahrt(nach, minute(zeit), dauer)
                    netz.setdefault(von, []).append(fahrt)
                case _:
                    raise ValueError("unpassende Verbindung")
        except ValueError as exc:
            fehler.append((nummer, str(exc)))
    for fahrten in netz.values():
        fahrten.sort(key=lambda f: f.start)
    return netz, fehler
