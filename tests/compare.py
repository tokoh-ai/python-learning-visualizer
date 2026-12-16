"""Optional comparison of guided stops and raw observations between trusted builds."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
cases={
'preis':('''anzahl = int(input("Wie viele Hefte? "))
preis = 3
rabatt = 2
betrag = anzahl * preis - rabatt
print("Summe:", betrag, "€")''',["4"]),
'prim':('''def teilbar(zahl, durch):
    return zahl % durch == 0

def prim(zahl):
    if zahl < 2:
        return False
    for teiler in range(2, zahl):
        if teilbar(zahl, teiler):
            return False
    return True

for n in range(2,8):
    if prim(n):
        print(n)''',[]),
'summe':('''werte = [2, 4, 3, 0, 5, 6]
summe = 0
for wert in werte:
    if wert == 0:
        continue
    summe += wert
print(summe)''',[]),
'bedingung':('''alter = 12
karte = True
if 6 <= alter < 18 and karte:
    print("Eintritt frei")
else:
    print("Ticket kaufen")''',[]),
'while':('''n = 3
while n > 0:
    print(n)
    n -= 1
print("Los!")''',[]),
'fehler':('''def teilen(a, b):
    return a / b

def kosten(anzahl):
    return teilen(10, anzahl)

print(kosten(0))''',[]),
'index':('''obst = ["Apfel", "Birne", "Kiwi"]
ganz = obst[1]
obst[1] = "Mango"
print(obst, ganz)
print(obst[3])''',[]),
'ifnur':('''punkte = 82
bonus = True
if punkte >= 90:
    print("Sehr gut")
elif punkte >= 75 and bonus:
    print("Gut")
else:
    print("Weiter üben")''',[]),
'try':('''try:
    n=int(input("Zahl? "))
except ValueError:
    n=0
print(n)''',["x"]),
'woerter':('''satz="  SONNE und MOND  "
worte = satz.strip().lower().split()
print("-".join(worte))
lang = len(worte) > 2
if len(worte) >= 2:
    print(worte[-1])''',[]),
'preis2':('''preise = [2.4, 3, 5.2]
betrag = round(sum(preise) * 1.19, 2)
print(betrag)''',[]),
'whileplus':('''n = 7
while n > 0:
    n -= 1
print(n)''',[]),
'filter':('''namen = ["Ida", "Kai", "Lena"]
lang = [name for name in namen if len(name) > 3]
print(lang)''',[]),
'bool':('''def pruefe(a):
    return a % 3 == 0
zahl = 9
if pruefe(zahl):
    print("passt")''',[]),
'leereListe':('''v = []
print(len(v))
if not v:
    v.append("x")
v.append("y")
print(v.pop())''',[]),
'nurprint':('''print("Hallo")''',[]),
'eingabe':('''x = int(input("Start: "))
y = int(input("Ende: "))
for i in range(x, y, 2):
    print(i)''',['2','7']),
'runde':('''gesamt = 0
for n in range(1,11):
    gesamt = gesamt + n
print(gesamt)''',[]),
'kurz':('''anzahl = 0
if anzahl > 0 and 10 / anzahl > 2:
    print("ok")
else:
    print("ausgelassen")''',[]),
'wortzahl':((ROOT/"examples/woerter.py").read_text(encoding="utf-8"),[]),
'messwerte':((ROOT/"examples/messwerte.py").read_text(encoding="utf-8"),[]),
'teile':('''text="rot  blau gelb"
anzahl=len(text.split())
print(anzahl,len(text.split(" ")))''',[]),
'kette':('''s="  Nord;SUED  "
print(len(s.strip().lower().replace("ue","ü").split(";")))''',[]),
'generator':('''texte=["a b c","y z","a","b c d"]*5
total=sum(len(s.split()) for s in texte)
print(total)''',[]),
'lazy':('''s="4 6 8 10"
print(sum(map(int,s.split())))''',[]),
'mehrzeilig':('''def silben(wort):
    return len(wort.split("-"))
print(silben(
    "Was-ser"
))''',[]),
'rekursiv':('''def produkt(n):
    if n<2: return 1
    return n*produkt(n-1)
print(produkt(7))''',[]),
'zweimal':('''def ende(wort): return wort[-1]
text="Öl"
print(ende(text),ende(text))''',[]),
'sortieren':('''def anzahl(s):
    return len(s.split())
print(sorted(["ab cd","x","a b c"],key=anzahl))''',[]),
'ungebunden':('''class Abstand:
    def messen(self,wert,grenze=10):
        return abs(grenze-wert)
a=Abstand()
print(a.messen(int("8")))''',[]),
'abbruch':('''def erste(werte):
    for wert in werte:
        if wert>0: return wert
    return 0
print(erste([-3,0,9,5]))''',[]),
}

MODEL = """
const fs=require('node:fs');
const {Trace}=require('./media/model');
const trace=new Trace();
for(const e of JSON.parse(fs.readFileSync(0,'utf8')))trace.add(e);
let seen=0;
for(let n=0;n<trace.lessonCount;n++){
    const step=trace.lessonStep(n), range=trace.substeps(step);
    if(range.start>seen || range.end!==step)throw Error('Missing substep');
    seen=step+1;
}
if(seen!==trace.steps.length)throw Error('Incomplete replay');
console.log(trace.lessonCount);
"""


def execute(build, root, source, answers):
    file = root / "Lektion.py"
    file.write_text(source, encoding="utf-8")
    config = dict(token="compare", compactTrace=True, deltaFrames=True, maxItems=24, maxSnapshotBytes=8192)
    replies = [dict(token="compare", id=n+1, value=text) for n, text in enumerate(answers)]
    process = subprocess.run([sys.executable, "-I", "-B", "-u", str(build / "python/runner.py"), str(file), str(root)],
        input="".join(json.dumps(packet)+"\n" for packet in [config, *replies]), text=True,
        check=True, capture_output=True, timeout=15)
    records = [json.loads(line) for line in process.stdout.splitlines()]
    steps = [e for e in records if e["type"]=="step"]
    observed = [(e["kind"],e["line"],e.get("value",{}).get("type"),e.get("value",{}).get("value"),
                 e["info"].get("text"),e["info"].get("error")) for e in steps]
    stops = subprocess.run(["node","-e",MODEL], cwd=build, input=json.dumps(records),
        text=True, capture_output=True, check=True, timeout=10)
    return observed, records[-1]["reason"], int(stops.stdout)


def compare(previous):
    totals = [0,0,0]
    print("Beispiel | Einzelereignisse | bisherige Lernschritte | neue Lernschritte")
    for title, (source,answers) in cases.items():
        with tempfile.TemporaryDirectory() as temp:
            before, status, old = execute(previous, Path(temp), source, answers)
            after, now, new = execute(ROOT, Path(temp), source, answers)
        if before!=after or status!=now or new>old:
            raise AssertionError((title,status,now,old,new))
        counts=[len(before),old,new]
        print(title,*counts,sep=" | ")
        totals = [a+b for a,b in zip(totals,counts)]
    print("Gesamt",*totals,sep=" | ")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path, help="Local trusted source directory of an earlier extension version")
    compare(parser.parse_args().previous.resolve())
