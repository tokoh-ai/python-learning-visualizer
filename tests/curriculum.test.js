/* Run each task in two clean project folders. Check the actual recorder, Python, and learner-facing model. */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const {spawnSync}=require("node:child_process");
const root=process.env.PLV_TEST_ROOT || path.resolve(__dirname,"..");
const python=process.env.PLV_PYTHON || "python3";
const {Trace,frame}=require(path.join(root,"media/model"));
const lesson=require(path.join(root,"media/lesson"));
require(path.join(root,"media/story"));
const learnerPath=require(path.join(root,"media/path"));
const logic=require(path.join(root,"media/logic"));
const logicText=require(path.join(root,"media/logic-language"));
const cases=[
    {name:"Klein · Eingabe, Konvertierung, Preis",answers:["3"],output:"Anzahl? 7.50\n",events:["input","answer","assign"],code:`n=int(input("Anzahl? "))
preis=n*2.5
print(f"{preis:.2f}")`},
    {name:"Klein · Vergleiche, Rest und Kurzschluss",output:"passt\n",events:["branch"],code:`n=9
if 0 < n <= 10 and n % 3 == 0:
    print("passt")`},
    {name:"Klein · Auswahl in einer Zeile",output:"kalt\n",events:["choice"],code:`grad=-2
name="warm" if grad>0 else "kalt"
print(name)`,verify(c){
        const e=c.one("choice");
        assert.deepEqual([e.info.test,e.info.selected,e.info.skipped],["grad>0",'"kalt"','"warm"']);
    }},
    {name:"Klein · Textausschnitt und Umkehrung",output:"mu\n",events:["access"],code:`wort="Datum"
print(wort[-2:][::-1])`},
    {name:"Klein · Unterwegs abbrechen",output:"1 3 5\n",events:["break","continue","loop_end"],code:`werte=[]
for n in range(1,11):
    if n==7: break
    if n%2==0: continue
    werte.append(n)
print(*werte)`},
    {name:"Klein · Echte Fehlermeldung",reason:"error",error:"KeyError",output:"vorher\n",events:["exception","error"],code:`print("vorher")
preise={"Brot":3}
print(preise["Tee"])`},
    {name:"Klein · Listen, Alias, Mutation",output:"[2, 4] [2]\n",events:["assign","result"],code:`alt=[2]
zweite=alt
kopie=alt[:]
zweite.append(4)
print(alt,kopie)`},
    {name:"Mittel · Nummer und Wort je Runde",output:"1 rot\n2 blau\n",events:["iteration"],code:`for nr,wort in enumerate(["rot","blau"],1):
    print(nr,wort)`,verify(c){
        const shown=c.stories("iteration");
        assert.deepEqual(shown.map(s=>s.route.map(r=>[r.label,r.text])),[[["nr","1"],["wort","'rot'"]],[["nr","2"],["wort","'blau'"]]]);
    }},
    {name:"Mittel · Wörter auswählen und umwandeln",output:"['BLAU', 'GELB']\n",events:["collection"],code:`farben=["rot","blau","gelb"]
lang=[w.upper() for w in farben if len(w)>3]
print(lang)`,verify(c){
        const s=c.stories("assign").find(item=>item?.collectionPlan);
        assert.ok(s.route.some(row=>row.text==="len(w)>3"));
        assert.ok(s.route.some(row=>row.text==="w.upper()"));
        assert.match(s.summary,/2/);
        assert.deepEqual(s.examples.map(x=>[x.item,x.check,x.outcome]),[["w = 'rot'","3 > 3","ausgelassen"],["w = 'blau'","4 > 3","behalten"]]);
    }},
    {name:"Mittel · Wörterbuch, Menge und Sortierschlüssel",output:"[(1, 1), (2, 4), (3, 9)]\n",events:["collection","call"],code:`nums=[2,2,1,3]
eindeutig={n for n in nums}
quadrate={n:n*n for n in eindeutig}
print(sorted(quadrate.items(),key=lambda paar:paar[0]))`},
    {name:"Mittel · Argumentarten, Closure und nonlocal",output:"15 19\n",events:["call","return"],code:`def zaehler(start, /):
    stand=start
    def add(*werte, faktor=1, **optionen):
        nonlocal stand
        stand+=sum(werte)*faktor+optionen.get("extra",0)
        return stand
    return add
weiter=zaehler(2)
print(weiter(2,4,faktor=2,extra=1),weiter(4))`},
    {name:"Mittel · finally, while und Fehlerbehandlung",output:"[4, 'leer', 'weiter', 2]\n",events:["handled","iteration"],code:`result=[]
zahlen=[2,0,1]
while zahlen:
    try:
        zahl=zahlen.pop()
        result.append(4//zahl)
    except ZeroDivisionError:
        result.append("leer")
    finally:
        if zahl==0: result.append("weiter")
print(result)`},
    {name:"Mittel · Muster mit Zusatzbedingung",output:"3\n",events:["match_case"],code:`wert={"anzahl":3}
match wert:
    case {"anzahl": n} if n < 0: print("negativ")
    case {"anzahl": n} if n > 0: print(n)
    case _: print("leer")
match wert:
    case {"anzahl": n} if n==0: print("null")`,verify(c){
        const e=c.one("match_case");
        assert.equal(e.info.guard,"n > 0");
        assert.equal(frame(e).vars.n.value,"3");
        assert.ok(c.steps.some(e=>e.kind==="match_none"));
    }},
    {name:"Mittel · Generator, yield from und frühes Ende",output:"0 [2, 4]\n",events:["resume","yield"],code:`def gerade(n):
    for k in range(n):
        if k%2==0: yield k
def quelle():
    yield from gerade(5)
g=quelle()
print(next(g),list(g))`},
    {name:"Fortgeschritten · Dekorator, Vererbung und Property",output:"10 1\n",events:["class","class_end","call"],code:`from functools import wraps
def messe(fn):
    @wraps(fn)
    def aufruf(*args,**kwargs):
        aufruf.anzahl+=1
        return fn(*args,**kwargs)
    aufruf.anzahl=0
    return aufruf
class Basis:
    def __init__(self,n): self.n=n
    @property
    def preis(self): return self.n
class Paar(Basis):
    @messe
    def gesamt(self): return super().preis*2
p=Paar(5)
print(p.gesamt(),Paar.gesamt.anzahl)`},
    {name:"Fortgeschritten · Iteratorprotokoll und eigener Kontextmanager",output:"auf\n[1, 2]\nzu\n",events:["call","handled"],code:`class Reihe:
    def __enter__(self):
        print("auf")
        return iter([1,2])
    def __exit__(self,typ,wert,spur): print("zu")
with Reihe() as it:
    print(list(it))
    try: next(it)
    except StopIteration: pass`},
    {name:"Fortgeschritten · Aufgaben im Wechsel und Rückkehr nach await",output:"[4, 6]\n",events:["await_pause","await_result","resume"],code:`import asyncio
async def doppelt(n):
    await asyncio.sleep(0)
    return 2*n
async def main():
    zahlen=await asyncio.gather(doppelt(2),doppelt(3))
    print(zahlen)
asyncio.run(main())`,verify(c){
        assert.ok(c.steps.filter(e=>frame(e)?.name==="doppelt" && e.kind==="await_pause").length>=2);
        assert.ok(c.steps.filter(e=>e.kind==="await_pause").every(e=>!e.value));
        assert.ok(c.steps.every(e=>e.kind!=="exception"));
        const s=c.stories("assign").find(s=>s?.awaited);
        assert.ok(s.route.some(row=>row.text==="[4, 6]"));
    }},
    {name:"Fortgeschritten · Asynchroner Generator und async for",output:"[0, 1, 2]\n",events:["iteration","loop_end","await_pause","yield"],code:`import asyncio
async def eingang():
    for n in range(3):
        await asyncio.sleep(0)
        yield n
async def lese():
    alles=[]
    async for n in eingang():
        alles.append(n)
    return alles
print(asyncio.run(lese()))`,verify(c){
        const yields=c.steps.filter(e=>e.kind==="yield" && frame(e)?.name==="eingang");
        assert.deepEqual(yields.map(e=>e.value.value),["0","1","2"]);
        assert.equal(c.steps.filter(e=>e.kind==="iteration" && frame(e)?.name==="lese").length,3);
        assert.ok(c.steps.every(e=>e.kind!=="exception"));
    }},
    {name:"Groß · Paketplanung mit Graph, Zyklen und Memoisierung",output:"['kern', 'bus', 'bild', 'app']\nZyklus: a\n",events:["handled","return","call","import"],files:{"plan.py":`from dataclasses import dataclass,field
@dataclass
class Planung:
    kanten: dict
    fertig: set = field(default_factory=set)
    pfad: list = field(default_factory=list)
    folge: list = field(default_factory=list)

    def besuchen(self,name):
        if name in self.fertig:
            return
        if name in self.pfad:
            raise ValueError(f"Zyklus: {name}")
        self.pfad.append(name)
        try:
            for braucht in self.kanten.get(name,()):
                self.besuchen(braucht)
        finally:
            self.pfad.pop()
        self.fertig.add(name)
        self.folge.append(name)

    def ordnen(self,ziele):
        for ziel in ziele:
            self.besuchen(ziel)
        return self.folge[:]
`},code:`from plan import Planung
projekt={"app":["bus","bild"],"bus":["kern"],"bild":["kern"]}
print(Planung(projekt).ordnen(["app","bild"]))
try:
    Planung({"a":["b"],"b":["a"]}).ordnen(["a"])
except ValueError as fehler:
    print(fehler)`,verify(c){
        assert.ok(c.steps.some(e=>e.stack.filter(f=>f.name==="besuchen").length>=3));
        assert.ok(c.steps.some(e=>path.basename(e.file)==="plan.py" && e.kind==="return"));
    }},
    {name:"Groß · CSV-Dateien lesen, validieren und Bericht schreiben",output:"A=7;B=2\n1 Fehler\n",events:["match_case","handled","loop_end"],artifact:["bericht.txt","A=7;B=2"],files:{"daten.csv":"gruppe,menge\nA,4\nB,2\nA,3\nC,?\n","auswertung.py":`import csv
from collections import Counter
from dataclasses import dataclass
@dataclass(frozen=True)
class Posten:
    gruppe: str
    anzahl: int

def lese(pfad):
    with open(pfad, encoding="utf-8", newline="") as stream:
        for nr, zeile in enumerate(csv.DictReader(stream),2):
            try:
                yield Posten(zeile["gruppe"],int(zeile["menge"]))
            except ValueError:
                yield ("ungueltig",nr)

def sammle(posten):
    summen=Counter()
    fehler=[]
    for eintrag in posten:
        match eintrag:
            case Posten(gruppe,n) if n>=0:
                summen[gruppe]+=n
            case ("ungueltig", nr):
                fehler.append(nr)
    return summen,fehler
`},code:`from pathlib import Path
from auswertung import lese,sammle
summen,fehler=sammle(lese("daten.csv"))
text=";".join(f"{name}={summen[name]}" for name in sorted(summen))
Path("bericht.txt").write_text(text,encoding="utf-8")
print(text)
print(len(fehler),"Fehler")`},
    {name:"Groß · Asynchrone Warteschlange mit mehreren Verbrauchern",output:"[(0, 0), (1, 1), (2, 4), (3, 9), (4, 16), (5, 25)]\n",events:["await_pause","await_result","match_case","resume"],files:{"dienst.py":`import asyncio
async def quelle(n,kanal,anzahl):
    for i in range(n):
        await kanal.put(("auftrag",i))
    for _ in range(anzahl):
        await kanal.put(("fertig",None))

async def arbeite(kanal):
    werte=[]
    while True:
        nachricht=await kanal.get()
        try:
            match nachricht:
                case ("auftrag", n):
                    await asyncio.sleep(0)
                    werte.append((n,n*n))
                case ("fertig",_):
                    return werte
        finally:
            kanal.task_done()
`},code:`import asyncio
from dienst import quelle,arbeite
async def main():
    kanal=asyncio.Queue(maxsize=2)
    async with asyncio.TaskGroup() as gruppe:
        gruppe.create_task(quelle(6,kanal,2))
        aufgaben=[gruppe.create_task(arbeite(kanal)) for _ in range(2)]
    await kanal.join()
    paare=sorted(paar for job in aufgaben for paar in job.result())
    return paare
print(asyncio.run(main()))`,verify(c){
        const ids=new Set(c.steps.filter(e=>frame(e)?.name==="arbeite").map(e=>frame(e).id));
        assert.equal(ids.size,2);
    }},
    {name:"Groß · Dynamische Programmierung mit rekursiver Referenz",output:"58 58\n",events:["iteration","branch","return"],code:`from functools import cache
def iterativ(betrag,muenzen):
    wege=[0]*(betrag+1)
    wege[0]=1
    for muenze in muenzen:
        for wert in range(muenze,betrag+1):
            wege[wert]+=wege[wert-muenze]
    return wege[betrag]

def rekursiv(betrag,muenzen):
    @cache
    def wege(rest,i):
        if rest==0: return 1
        if rest<0 or i==len(muenzen): return 0
        return wege(rest-muenzen[i],i)+wege(rest,i+1)
    return wege(betrag,0)
muenzen=(1,2,5,10)
a=iterativ(24,muenzen)
b=rekursiv(24,muenzen)
assert a==b
print(a,b)`}
];

const routeDemo=name=>fs.readFileSync(path.join(__dirname,"route_project",name),"utf8");
const report="Hafen > Markt > Park > Bad um 08:26\nkeine Verbindung\nFehler in Zeile 8\n";
cases.push(
    {name:"Groß · Fahrplanprojekt von JSON bis Protokolldatei",code:routeDemo("main.py"),
        files:{"netz.py":routeDemo("netz.py"),"suche.py":routeDemo("suche.py")},output:report,artifact:["fahrten.txt",report],
        events:["match_case","handled","yield","resume","iteration","branch"],verify(c){
            assert.equal(new Set(c.steps.filter(e=>e.file).map(e=>path.basename(e.file))).size,3);
            assert.ok(c.steps.some(e=>e.kind==="return" && frame(e)?.name==="route" && e.value?.value==="None"));
        }},
    {name:"Mittel · Gemeinsam durchlaufen und vorzeitig prüfen",output:"True False leer\n",events:["result"],code:`paare=zip([1,2],["a","b"])
gut=any(n==1 for n,w in paare)
beide=all(n<2 for n,w in paare)
ende=next(paare,"leer")
print(gut,beide,ende)`,verify(c){
            const s=c.stories("assign");
            assert.ok(s.some(x=>x.title.includes("paarweise")));
            assert.ok(s.some(x=>x.title.includes("mindestens ein Wert")));
            assert.ok(s.some(x=>x.details?.some(d=>d.includes("Ersatzwert"))));
        }},
    {name:"Mittel · Generator gezielt schließen",output:"1\naufgeräumt\n",events:["yield","generator_close"],code:`def zahlen():
    try:
        yield 1
        yield 2
    finally:
        print("aufgeräumt")
quelle=zahlen()
print(next(quelle))
quelle.close()
def kurz(): yield 2
for r in range(3):
    g=kurz()
    next(g)
    g.close()`,verify(c){
            assert.deepEqual(c.steps.filter(e=>e.kind==="yield").map(e=>e.value.value),["1","2","2","2"]);
            assert.equal(c.steps.filter(e=>e.kind==="call" && frame(e)?.name==="kurz").length,3);
            assert.ok(c.steps.every(e=>e.kind!=="exception"));
        }},
    {name:"Mittel · Ungültige Syntax vor dem Start",output:"",reason:"error",error:"SyntaxError",events:["error"],
        code:"if True\n    print('später')",verify(c){assert.equal(c.one("error").info.line,1);}},
    {name:"Fortgeschritten · Aufgabenfehler in einer ExceptionGroup",output:"Anzahl 1\n",events:["handled","exception"],code:`import asyncio
async def pruefe():
    await asyncio.sleep(0)
    raise ValueError("ungueltig")
async def main():
    try:
        async with asyncio.TaskGroup() as gruppe:
            gruppe.create_task(pruefe())
    except* ValueError as fehler:
        print("Anzahl",len(fehler.exceptions))
asyncio.run(main())`,verify(c){assert.equal(c.one("handled").info.groupPart,true);}},
    {name:"Fortgeschritten · Echter Fehler außerhalb von async for",output:"",reason:"error",error:"StopAsyncIteration",events:["exception","error"],
        code:`import asyncio
async def stopp(): raise StopAsyncIteration("Ende")
async def main(): await stopp()
asyncio.run(main())`},
    {name:"Fortgeschritten · Ausgabe eines getrennten Python-Prozesses",output:"Antwort 42\n",events:["result","assign","output"],
        code:`import subprocess,sys
wert=subprocess.check_output([sys.executable,"-c","print(6*7)"],text=True)
print("Antwort",wert.strip())`,verify(c){assert.ok(c.steps.every(e=>!e.file || path.basename(e.file)==="main.py"));}},
    {name:"Fortgeschritten · Eigene Wahrheitsprüfung und ein übersprungener Ausdruck",output:"1 ja\n",events:["choice","call"],code:`class Pruefung:
    def __init__(self): self.anzahl=0
    def __bool__(self):
        self.anzahl+=1
        return True
def unerreichbar(): raise AssertionError("falscher Zweig")
p=Pruefung()
text="ja" if (p or unerreichbar()) else unerreichbar()
print(p.anzahl,text)`,verify(c){assert.equal(c.steps.filter(e=>e.kind==="call" && frame(e)?.name==="__bool__").length,1);}}
);
function execute(directory,args,input){
    const p=spawnSync(python,args,{cwd:directory,input,encoding:"utf8",timeout:25000,maxBuffer:64*1024*1024});
    if(p.error){throw p.error;}
    return p;
}
for(const task of cases){
    test(task.name,t=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),"plv-course-"));
        t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
        for(const name of ["native","trace"]){
            const folder=path.join(dir,name);fs.mkdirSync(folder);
            for(const [file,source] of Object.entries({...task.files,"main.py":task.code})){
                fs.writeFileSync(path.join(folder,file),source);
            }
        }
        const answers=task.answers||[];
        const native=execute(path.join(dir,"native"),["-B","main.py"],answers.map(a=>a+"\n").join(""));
        assert.equal(native.status,task.error?1:0,native.stderr);
        assert.equal(native.stdout,task.output);
        const folder=path.join(dir,"trace");
        const config={token:"course",maxItems:18,maxSnapshotBytes:24576,compactTrace:true,deltaFrames:true};
        const messages=[config,...answers.map((value,i)=>({token:"course",id:i+1,value}))];
        const p=execute(folder,["-I","-B",path.join(root,"python/runner.py"),path.join(folder,"main.py"),folder],
            messages.map(m=>JSON.stringify(m)+"\n").join(""));
        assert.equal(p.status,0,p.stderr);
        const trace=new Trace();trace.mode="learn";
        for(const line of p.stdout.trimEnd().split("\n")){trace.add(JSON.parse(line));}
        assert.equal(trace.done?.reason,task.reason||"ok",JSON.stringify(trace.done));
        if(task.error){assert.equal(trace.done.error,task.error);assert.ok(native.stderr.includes(task.error));}
        const steps=trace.steps;
        const report=logic.review(trace);
        for(const hint of report.findings){
            for(const lang of ["de","en"]){
                assert.ok(logicText.describe(hint,lang).fact);
            }
            t.diagnostic("Logik · "+hint.rule+" · "+path.basename(hint.file)+" · "+hint.line);
        }
        assert.equal(steps.filter(e=>e.kind==="output" && e.info.channel==="stdout").map(e=>e.info.text).join(""),native.stdout);
        if(task.artifact){
            for(const name of ["native","trace"]){assert.equal(fs.readFileSync(path.join(dir,name,task.artifact[0]),"utf8"),task.artifact[1]);}
        }
        for(const k of task.events){assert.ok(steps.some(e=>e.kind===k),"missing "+k);}
        const storiesByKind=new Map();
        let last=-1;
        for(let nth=0;nth<trace.lessonCount;nth++){
            const at=trace.lessonStep(nth), e=steps[at];
            assert.equal(trace.lessonOrdinal(at),nth);
            assert.deepEqual(trace.substeps(at),{start:last+1,end:at});
            last=at;
            for(const lang of ["de","en"]){
                const story=globalThis.PLVStory.describe(steps,at,lang);
                for(const row of learnerPath.compute(trace,at,lang)){
                    for(const piece of [row.input,row.output,row.label,...(row.note?[row.note]:[])]){
                        assert.ok(typeof piece==="string" && !/\bundefined\b|\[object Object\]/.test(piece), String(piece));
                    }
                }
                if(trace.groups.has(at)){
                    const group=trace.groups.get(at), summary=learnerPath.rounds(trace,group,lang);
                    assert.ok(summary.entries.length>0);
                    for(const {n} of summary.entries){
                        const route=trace.roundRoute(group,n);
                        assert.ok(route.stops.includes(group.rounds[n]));
                        assert.equal(route.stops[0],route.start);
                        assert.equal(route.returnTo,at);
                    }
                }
                const explanation=story?.summary||lesson.explain(steps,at,lang);
                assert.ok(explanation.length>0 && !/\bundefined\b|\[object Object\]/.test(explanation),explanation);
                for(const row of story?.route||[]){
                    assert.equal(typeof row.label,"string");
                    assert.equal(typeof row.text,"string");
                    assert.ok(!/\bundefined\b|\[object Object\]/.test(row.text),row.text);
                }
                if(story && lang==="de"){
                    if(!storiesByKind.has(e.kind)){storiesByKind.set(e.kind,[]);}
                    storiesByKind.get(e.kind).push(story);
                }
            }
        }
        assert.equal(last,steps.length-1);
        task.verify?.({steps,one:kind=>steps.find(e=>e.kind===kind),stories:kind=>storiesByKind.get(kind)||[]});
        t.diagnostic(trace.sources.size+" Datei(en), "+steps.length+" Ereignisse, "+trace.lessonCount+" Lernschritte");
    });
}
