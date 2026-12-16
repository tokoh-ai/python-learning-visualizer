"""Optional offline UI checks. Feed the actual recorder output to the production webview."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright, expect
from logic_ui import logic_checks
from connections_ui import connections

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "media"
ORIGIN = "https://plv.test"


def sample(directory, code=None, answers=()):
    file = Path(directory) / "Lektion.py"
    file.write_text(code or 'shared = [3]\nalias = shared\nalias.append(5)\nprint("<b>literal</b>", shared)\n',encoding="utf-8")
    config = dict(token="test", compactTrace=True,deltaFrames=True,maxSteps=0, maxItems=24,maxSnapshotBytes=8192)
    result = subprocess.run([sys.executable,"-I","-B","-u",str(ROOT/"python/runner.py"),str(file),directory],
        input="".join(json.dumps(m)+"\n" for m in [config,*(dict(token="test",id=i+1,value=v) for i,v in enumerate(answers))]),capture_output=True,check=True,text=True)
    records = [json.loads(s) for s in result.stdout.splitlines()]
    assert records[-1]["type"]=="done"
    return records


def open_view(page, tab):
    if tab == "activity":
        page.locator("#backActivity").click()
    else:
        page.locator("#options").click()
        page.locator(f"[data-tab={tab}]").click()


def run(executable, screenshot=None):
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        records = sample(temp)
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        page = browser.new_page(viewport={"width":1100,"height":820})
        errors, requests = [], []
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request",lambda r: requests.append(r.url))
        def local(route):
            name = route.request.url.removeprefix(ORIGIN+"/")
            if name == "":
                html=(MEDIA/"index.html").read_text().replace("{{csp}}",ORIGIN).replace("{{nonce}}","test-nonce")
                import re
                html=re.sub(r"\{\{asset:([\w.-]+)\}\}",r"/\1",html)
                route.fulfill(content_type="text/html",body=html)
            elif name in {"app.js","story.js","lesson.js","model.js","language.js","path.js","style.css","icon.svg",
                          "logic.js","logic-language.js","logic-view.js","logic.css","travel.js","source.js"}:
                route.fulfill(path=MEDIA/name)
            else:
                route.abort()
        page.route("**/*",local)
        page.add_init_script("""window.preferences={lang:"en",mode:"detail",level:"beginner"};window.acquireVsCodeApi=()=>({getState:()=>window.preferences,
            setState:x=>window.preferences=x,postMessage:x=>window.lastAction=x});""")
        page.goto(ORIGIN)
        page.wait_for_function("window.lastAction?.action==='ready'")
        page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=1))
        page.evaluate("events=>postMessage({type:'batch',revision:1,events},'*')",records)
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        expect(page.locator("#tabs")).to_be_hidden()
        expect(page.locator("#layout")).to_have_value("code")
        picture=page.locator("#lineNote")
        expect(picture).to_contain_text("Lektion.py")
        page.locator("#next").click()
        expect(picture.locator(".objectTarget")).to_contain_text("3")
        page.locator("#next").click()
        expect(picture.locator(".referenceName")).to_have_count(2)
        picture.get_by_text("Schritt erklären",exact=True).click()
        expect(picture.locator(".pictureBody .lessonText")).to_contain_text("selben Objekt")
        page.locator("#next").click()
        expect(picture.locator(".valueTrack")).to_contain_text("[3, 5]")
        expect(picture.locator(".pictureBody")).to_be_hidden()
        page.locator("#layout").select_option("split")
        page.locator("#first").click()
        page.locator("#next").click()
        expect(page.locator(".lessonText")).to_contain_text("Variable shared mit dem Wert [3]")
        page.locator("#next").click()
        expect(page.locator(".focus .referenceName")).to_have_count(2)
        expect(page.locator(".focus .objectTarget .cell")).to_contain_text("3")
        anchor=page.locator("#counter").inner_text()
        page.locator(".inspectStep").click()
        expect(page.locator("#drillBar")).to_be_visible()
        expect(page.locator("#counter")).to_contain_text("Einzelschritt 1 /")
        page.locator("#last").click()
        page.locator("#next").click()
        expect(page.locator("#counter")).to_have_text(anchor)
        page.locator("#next").click()
        expect(page.locator(".focus")).to_contain_text("Inhalt geändert")
        expect(page.locator(".focus .objectTarget .cell").last).to_contain_text("5")
        page.locator("#last").click()
        expect(page.locator("#output")).to_contain_text("<b>literal</b> [3, 5]")
        expect(page.locator("#output b")).to_have_count(0)
        expect(page.locator("#code .str b")).to_have_count(0)
        open_view(page,"memory")
        refs=page.locator("#memory .binding .ref")
        expect(refs).to_have_count(2)
        assert refs.nth(0).inner_text()==refs.nth(1).inner_text()
        refs.first.click()
        expect(page.locator("#memory .object .cell").last).to_contain_text("5")
        open_view(page,"explore")
        page.locator("#explore .card").nth(1).locator("select").select_option(label="Hauptprogramm · shared")
        hist=page.locator("#explore .card").nth(1).locator(".eventLink")
        expect(hist).to_have_count(2)
        hist.first.click()
        page.get_by_role("button",name="Aktuellen Schritt als A setzen").click()
        page.locator("#last").click()
        expect(page.locator("#explore")).to_contain_text("list [3] → list [3, 5]")
        page.get_by_role("button",name="Schritt merken").click()
        expect(page.get_by_role("button",name="Marke entfernen")).to_be_visible()
        page.locator("#first").click()
        expect(page.locator("#output")).to_have_text("Bis hierhin keine Ausgabe.")
        open_view(page,"activity")
        page.locator("#split").focus()
        page.keyboard.press("ArrowRight")
        expect(page.locator("#split")).to_have_attribute("aria-valuenow","45")
        page.locator("#code").focus()
        page.keyboard.press("ArrowRight")
        expect(page.locator("#counter")).to_contain_text("Lernschritt 2 /")
        page.keyboard.press("ArrowLeft")
        expect(page.locator("#counter")).to_contain_text("Lernschritt 1 /")
        page.evaluate("postMessage({type:'stale',revision:1},'*')")
        expect(page.locator("#banner")).to_contain_text("frühere Fassung")
        page.locator("#options").click()
        page.locator("#size").select_option("17")
        page.locator("#options").click()
        for width in [1100,640,390]:
            page.set_viewport_size({"width":width,"height":800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
            expect(page.locator("#play")).to_be_in_viewport()
        for theme in ["vscode-dark","vscode-light","vscode-high-contrast"]:
            page.evaluate("theme=>document.body.className=theme",theme)
            expect(page.locator("#code")).to_be_visible()
        page.set_viewport_size({"width":1100,"height":820})
        for revision,code,why,marked in [(2,"if True\n    pass","Doppelpunkt","▏"),(3,"größe=[1]\nprint(größe[4])","ungültigen Index","größe[4]")]:
            page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=revision))
            page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=revision,events=sample(temp,code)))
            expect(page.locator("#status")).to_have_text("Angehalten")
            if revision==3:
                page.locator("#banner button").click()
                expect(page.locator(".focus")).to_contain_text("Vor dem Fehler gelesen")
            expect(page.locator(".focus .lessonText")).to_contain_text(why)
            expect(page.locator(".fault mark")).to_have_text(marked)
            expect(page.locator(".focus")).to_contain_text("Das kannst du prüfen")
        page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=4))
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=4,events=sample(temp,"s=0\nfor i in range(500):\n s=s+i\nprint(s)")))
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        for _ in range(10):
            if page.locator(".roundPicker").count():
                break
            page.locator("#next").click()
        expect(page.locator(".focus h3")).to_have_text("Durchläufe 2–499")
        page.locator("#layout").select_option("code")
        expect(picture.locator(".roundPicker")).to_be_visible()
        expect(page.locator(".codeRow.active .ln")).to_have_text("2")
        page.locator("#layout").select_option("split")
        page.locator(".roundPicker input").fill("200")
        page.get_by_role("button",name="Durchlauf öffnen").click()
        expect(page.locator("#drillBar")).to_be_visible()
        expect(page.locator("#activity")).to_contain_text("i = 199")
        page.locator("#exitDrill").click()
        expect(page.locator(".focus h3")).to_have_text("Durchläufe 2–499")
        page.locator("#last").click()
        expect(page.locator("#output")).to_contain_text("124750")
        page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=5))
        code="zahl=int(input('Menge? '))\nfor n in range(zahl, 12, 2):\n print(n)"
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=5,events=sample(temp,code,["008"])))
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        for _ in range(12):
            if page.locator(".storyRoute").count():
                break
            page.locator("#next").click()
        expect(page.locator(".focus .lessonText")).to_contain_text("int liest '008' als ganze Zahl")
        expect(page.locator(".storyRoute li")).to_have_count(3)
        expect(page.locator(".storyRoute li").last).to_contain_text("zahl")
        page.get_by_text("Warum kommt dieser Wert heraus?",exact=True).click()
        expect(page.get_by_text("Ohne Angabe einer Basis verwendet int das Zehnersystem (Basis 10).",exact=True)).to_be_visible()
        page.locator("#next").click()
        expect(page.locator(".focus h3").first).to_have_text("Welche Zahlen bekommt n?")
        expect(page.locator(".storyRoute li").last).to_contain_text("Schrittweite")
        expect(page.locator(".focus .loopStrip .cell")).to_have_text(["8","10"])
        page.locator("#layout").select_option("code")
        expect(picture.locator(".rangeRoles")).to_contain_text("Schrittweite")
        expect(picture.locator(".loopStrip .cell")).to_have_text(["8","10"])
        page.locator("#prev").click()
        expect(picture.locator(".pointValue")).to_have_text(["'008'","8","zahl"])
        page.locator("#options").click()
        page.locator("#size").select_option("15")
        page.locator("#options").click()
        scenario = "def passt(anzahl, groesse=3):\n    if anzahl % groesse == 0:\n        return True\n    return False\n\nstuecke = 9\nif passt(stuecke):\n    print('Alle Kisten sind voll.')\nelse:\n    print('Eine Kiste bleibt offen.')"
        page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=6))
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=6,events=sample(temp,scenario)))
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        def seek_picture(title):
            if page.locator("#first").is_enabled():
                page.locator("#first").click()
            for _ in range(24):
                if picture.locator(".pictureTitle").all_text_contents()==[title]:
                    return
                if page.locator("#next").is_disabled():
                    break
                page.locator("#next").click()
            raise AssertionError((title,page.locator("#counter").inner_text(),errors))
        seek_picture("Zur Funktion springen")
        expect(picture.locator(".parameterList")).to_contain_text("stuecke")
        expect(picture.locator(".parameterList")).to_contain_text("Standardwert")
        seek_picture("Welcher Weg wird ausgeführt?")
        expect(picture.locator(".pointValue")).to_have_text(["9 % 3 → 0","0 == 0","True · erfüllt"])
        expect(picture.locator(".operandNames")).to_have_text("anzahl = 9 · groesse = 3")
        expect(picture.locator(".takenPath")).to_contain_text("if-Block")
        expect(page.locator(".codeRow.active .ln")).to_have_text("2")
        expect(picture.locator(".takenPath .pathLink")).to_have_text("Zeile 3")
        page.evaluate("document.body.className='vscode-light'")
        if screenshot:
            page.screenshot(path=screenshot)
        for width in [390,640,1100]:
            page.set_viewport_size({"width":width,"height":820})
            expect(picture).to_be_in_viewport()
            expect(page.locator("#notePointer")).to_be_visible()
            # A larger explanation must never insert space between two source lines.
            def geometry():
                return page.evaluate("""() => {
                    const active=document.querySelector('.codeRow.active');
                    const line=active.getBoundingClientRect();
                    const next=active.nextElementSibling.getBoundingClientRect();
                    const note=document.querySelector('#lineNote').getBoundingClientRect();
                    const source=document.querySelector('#code').getBoundingClientRect();
                    return {gap:next.top-line.bottom, top:line.top, next:next.top,
                        rightOfCode:note.left>=source.right, overlapsLine:note.top<line.bottom && note.bottom>line.top}
                }""")
            before=geometry()
            assert abs(before["gap"])<1 and before["rightOfCode"] and before["overlapsLine"],before
            details=picture.locator(".pictureDetails")
            if not details.evaluate("el=>el.open"):
                details.locator(":scope > summary").click()
            expect(details).to_have_attribute("open","")
            after=geometry()
            assert abs(after["next"]-before["next"])<1 and abs(after["top"]-before["top"])<1,after
            details.locator(":scope > summary").click()
            expect(details).not_to_have_attribute("open","")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
        current=page.locator("#counter").inner_text()
        page.locator("#layout").select_option("below")
        expect(page.locator(".codeRow.active + #lineNote")).to_be_visible()
        expect(page.locator("#counter")).to_have_text(current)
        page.locator("#layout").select_option("split")
        expect(page.locator("#activity .lessonText")).to_contain_text("ohne Rest")
        expect(page.locator("#counter")).to_have_text(current)
        page.locator("#layout").select_option("code")
        if not picture.locator(".pictureDetails").evaluate("el=>el.open"):
            picture.get_by_text("Schritt erklären",exact=True).click()
        expect(picture.locator(".pictureDetails")).to_have_attribute("open","")
        picture.locator(".inspectStep").click()
        expect(page.locator("#drillBar")).to_be_visible()
        expect(picture).to_be_visible()
        expect(page.locator("#layout")).to_have_value("code")
        page.locator("#exitDrill").click()
        expect(page.locator("#counter")).to_have_text(current)
        seek_picture("Zurück zur Bedingung in Zeile 7")
        expect(picture.locator(".pointValue")).to_contain_text(["passt()","True","Zeile 7"])
        expect(picture.get_by_role("button",name="passt(stuecke) → True",exact=False)).to_be_visible()
        page.locator("#options").click()
        page.locator("#lang").select_option("en")
        page.locator("#options").click()
        expect(picture.locator(".pictureTitle")).to_have_text("Back to the condition on line 7")
        expect(picture.locator("summary").first).to_have_text("Explain this step")
        # A failed check must highlight the alternative, including a skipped operand.
        page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",name="Lektion.py",revision=7))
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=7,events=sample(temp,"x=0\nif x and 1/x:\n    pass\nelse:\n    print('leer')")))
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        seek_picture("Welcher Weg wird ausgeführt?")
        expect(picture.locator(".takenPath")).to_contain_text("else-Block")
        expect(picture.locator(".otherPath")).to_contain_text("if-Block")
        expect(picture.locator(".pictureNote")).to_contain_text("1/x")
        page.locator("#options").click()
        page.locator("#flow").check()
        expect(picture).to_contain_text("Kontrollfluss")
        for mode in ["detail","line","overview","learn"]:
            page.locator("#mode").select_option(mode)
            expect(page.locator("#layout")).to_be_visible()
            expect(page.locator("#layout")).to_have_value("code")
            expect(picture).to_be_visible()
            expect(page.locator(".inspector")).to_be_hidden()
            page.locator("#layout").select_option("split")
            expect(page.locator(".inspector")).to_be_visible()
            page.locator("#layout").select_option("code")
        page.locator("#options").click()
        open_view(page,"memory")
        expect(page.locator("#layout")).to_have_value("split")
        page.locator("#layout").select_option("code")
        expect(picture).to_be_visible()
        page.evaluate("postMessage({type:'preferences',revision:7,lang:'en',layout:'split'},'*')")
        expect(page.locator("html")).to_have_attribute("lang","en")
        expect(page.locator("#layout")).to_have_value("split")
        expect(page.locator(".inspector")).to_be_visible()
        page.evaluate("postMessage({type:'reset',revision:8,lang:'de',layout:'code',name:'Lektion.py'},'*')")
        expect(page.locator("html")).to_have_attribute("lang","de")
        expect(page.locator(".inspector")).to_be_hidden()
        expect(page.locator(".codePicture")).to_be_visible()
        # A first-time reader follows the ordinary Next button without opening a trace inspector.
        pieces = "wort='Postkarte'\nende=wort[-5:]\nprint(wort[:4]+ende, end='!')"
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=8,events=sample(temp,pieces)))
        expect(page.locator("#status")).to_have_text("Aufgezeichnet")
        for expected_line in ("1","2"):
            page.locator("#next").click()
            expect(page.locator(".codeRow.active .ln")).to_have_text(expected_line)
        expect(picture.locator(".pictureNote").first).to_contain_text("5. Zeichen von hinten")
        expect(picture.locator(".pointValue")).to_have_text(["wort[-5:]","'karte'","ende"])
        picture.get_by_text("Zeichen und Positionen",exact=True).click()
        expect(picture.locator(".loopStrip .cell").first).to_have_text("[4] 'k'")
        page.locator("#next").click()
        expect(picture.locator(".pieceValue")).to_have_text(["'Post'","'karte'"])
        expect(picture.locator(".joinedText")).to_contain_text("'Postkarte'")
        picture.locator(".pieceList summary").click()
        expect(picture.locator(".pieceList .hint").first).to_contain_text("Grenze 4")
        expect(picture.locator(".pieceList .cell").first).to_contain_text("[0] 'P'")
        page.locator("#next").click()
        expect(picture.locator(".pointValue")).to_have_text("Postkarte!")
        expect(page.locator("#output")).to_contain_text("Postkarte!")
        expect(page.locator("#drillBar")).to_be_hidden()
        def replay(revision, code, answers=(), error=False):
            page.evaluate("m=>postMessage(m,'*')",dict(type="reset",lang="de",layout="code",name="Lektion.py",revision=revision))
            page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=revision,events=sample(temp,code,answers)))
            expect(page.locator("#status")).to_have_text("Angehalten" if error else "Aufgezeichnet")
        replay(9,"orte=['Ulm','Bonn']\nlang=[s.upper() for s in orte if len(s)>3]\nfor nr,stadt in enumerate(lang,1):\n    ziel=stadt if nr==1 else 'Ende'\n    match ziel:\n        case str(name) if name=='BONN': print(name)")
        seek_picture("Einträge für lang sammeln")
        expect(picture.locator(".pointValue")).to_have_text(["s","len(s)>3","s.upper()","['BONN']"])
        picture.get_by_text("Was passiert mit den einzelnen Werten?",exact=True).click()
        expect(picture.locator(".route").first).to_contain_text("3 > 3")
        expect(picture.locator(".route").first).to_contain_text("ausgelassen")
        expect(picture.locator(".route").last).to_contain_text("behalten")
        seek_picture("Durchlauf 1")
        expect(picture.locator(".pointLabel").first).to_have_text("nr")
        expect(picture.locator(".pointValue")).to_have_text(["1","'BONN'"])
        page.locator("#next").click()
        expect(picture.locator(".pictureTitle")).to_have_text("Welchen Wert wählt Python?")
        expect(picture.locator(".pointValue")).to_have_text(["nr==1 → True","stadt","'Ende'"])
        seek_picture("Dieser Fall passt")
        expect(picture.locator(".pointValue")).to_have_text(["ziel → 'BONN'","str(name)","name=='BONN'","'BONN'"])
        replay(10,"def summe(n):\n    if n==0: return 0\n    return n+summe(n-1)\nprint(summe(4))")
        seek_picture("Zur Funktion springen")
        start=page.locator("#counter").inner_text()
        picture.get_by_role("button",name="Zur Rückgabe dieses Aufrufs",exact=False).click()
        expect(picture.locator(".pointValue")).to_have_text(["summe()","10","Zeile 4 · Hauptprogramm"])
        picture.get_by_role("button",name="Zum Beginn dieses Aufrufs",exact=False).click()
        expect(page.locator("#counter")).to_have_text(start)
        replay(11,"import asyncio\nasync def job(n):\n    await asyncio.sleep(0)\n    return 2*n\nasync def main():\n    werte=await asyncio.gather(job(2),job(3))\n    print(werte)\nasyncio.run(main())")
        seek_picture("Aufruf pausiert beim Warten")
        owner=picture.locator(".pointValue").first.inner_text()
        start=page.locator("#counter").inner_text()
        picture.get_by_role("button",name="Hier läuft derselbe Aufruf weiter",exact=False).click()
        expect(picture.locator(".pictureTitle")).to_have_text("Ausführung fortgesetzt")
        expect(picture.locator(".pointValue").first).to_have_text(owner)
        picture.get_by_role("button",name="Zur letzten Pause dieses Aufrufs",exact=False).click()
        expect(page.locator("#counter")).to_have_text(start)
        # New calculations stay local to their expression. UTF-8 byte columns
        # differ from DOM offsets, including when a repeated operand looks identical.
        replay(12,"größe=4\nbetrag=größe*3 + größe*3\nprint(betrag)")
        seek_picture("Wie entsteht betrag?")
        expect(picture.locator(".mathInput")).to_have_text(["4 × 3","4 × 3","12 + 12"])
        expect(picture.locator(".mathOutput")).to_have_text(["12","12","24"])
        expect(picture.locator(".resultBand")).to_contain_text("Neue Variable")
        for index, start_col in [(0,7),(1,17)]:
            row=picture.locator(".mathRow").nth(index)
            row.hover()
            match=page.evaluate("""() => {
                const r=[...CSS.highlights.get("plv-part")][0];
                const before=r.cloneRange();
                before.setStart(document.querySelector(".active .lineText"),0);
                before.setEnd(r.startContainer,r.startOffset);
                return [r.toString(),before.toString().length];
            }""")
            assert match==["größe*3",start_col],match
        picture.locator(".mathRow").first.focus()
        page.keyboard.press("Enter")
        expect(picture.locator(".mathSource").first).to_be_visible()
        for layout in ("below","split","code"):
            page.locator("#layout").select_option(layout)
            expect(page.locator(".mathOutput:visible")).to_have_text(["12","12","24"])
            expect(page.locator(".active .ln")).to_have_text("2")
        for width in (390,640,1200):
            page.set_viewport_size({"width":width,"height":800})
            assert picture.evaluate("e=>e.scrollWidth<=e.clientWidth")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#next").click()
        assert page.evaluate("!CSS.highlights.has('plv-part')")
        # The body of a one-line if may be skipped, never the active condition.
        replay(13,"wert=0\nif wert and 10/wert: print('x')\nelse: print('done')")
        seek_picture("Welcher Weg wird ausgeführt?")
        expect(page.locator(".active.skipped")).to_have_count(0)
        expect(picture.locator(".mathOutput")).to_have_text("False")
        expect(picture.locator(".pictureNote")).to_contain_text("10/wert")
        expect(picture.locator(".takenPath")).to_contain_text("else")
        # A single round has normal learning steps. Drilling further and leaving
        # twice restores both the iteration and the enclosing overview.
        replay(14,"werte = [2,4,3,0,5,6]\nsumme=0\nfor wert in werte:\n    if wert==0:\n        continue\n    summe+=wert\nprint(summe)")
        for _ in range(12):
            if picture.locator(".roundSample").count(): break
            page.locator("#next").click()
        expect(picture.locator(".roundRow")).to_have_count(4)
        expect(picture.locator(".roundRow").nth(2)).to_contain_text("9 → 9")
        expect(picture.locator(".roundRow").nth(2)).to_contain_text("continue")
        expect(picture.locator(".resultBand .oldValue")).to_have_text("2")
        expect(picture.locator(".resultBand .newValue")).to_have_text("14")
        anchor=page.locator("#counter").inner_text()
        for layout in ("split","code"):
            page.locator("#layout").select_option(layout)
            expect(page.locator("#position")).to_contain_text("Zeile 3")
            expect(page.locator(".active .ln")).to_have_text("3")
        picture.locator(".roundRow").nth(2).click()
        expect(page.locator("#drillPlace")).to_contain_text("Durchlauf 4")
        expect(page.locator("#counter")).to_have_text("Lernschritt 1 / 3")
        page.locator("#next").click()
        expect(picture.locator(".takenPath")).to_contain_text("if-Block")
        picture.locator(".pictureDetails > summary").click()
        picture.locator(".inspectStep").click()
        expect(page.locator("#counter")).to_contain_text("Einzelschritt")
        page.locator("#exitDrill").click()
        expect(page.locator("#counter")).to_have_text("Lernschritt 2 / 3")
        page.locator("#next").click()
        expect(picture).to_contain_text("continue")
        page.locator("#next").click()
        expect(page.locator("#counter")).to_have_text(anchor)
        expect(page.locator("#drillBar")).to_be_hidden()
        page.locator("#last").click()
        expect(page.locator("#output")).to_contain_text("20")
        replay(15,"def teilen(a,b):\n return a/b\n\ndef preis(n):\n return teilen(10,n)\n\nprint(preis(0))",error=True)
        page.locator("#last").click()
        expect(page.locator("#counter")).to_have_text("Lernschritt 6 / 6")
        expect(picture.locator(".faultPath")).to_contain_text("teilen() · Zeile 2")
        expect(picture.locator(".faultValues")).to_contain_text("b = 0")
        expect(picture.locator(".exampleCheck")).to_have_text("if b != 0:")
        picture.locator(".inspectStep").click()
        expect(page.locator("#drillBar")).to_be_visible()
        page.locator("#exitDrill").click()
        expect(page.locator("#counter")).to_have_text("Lernschritt 6 / 6")
        replay(16,"def teilbar(n):\n return n%3 == 0\nif teilbar(9): print('ja')")
        seek_picture("Zurück zur Bedingung in Zeile 3")
        expect(picture.locator(".mathInput")).to_have_text(["9 % 3","0 == 0"])
        expect(picture.locator(".mathOutput")).to_have_text(["0","True"])
        expect(page.locator(".codeRow.upcoming .ln")).to_have_text("3")
        picture.locator(".mathRow").first.click()
        expect(picture.locator(".mathInfo").first).to_contain_text("Rest")
        page.locator("#next").click()
        expect(picture.locator(".takenPath")).to_contain_text("if-Block")
        expect(picture.locator(".mathInput")).to_have_text("teilbar(9)")
        replay(17,"s='  <b>Hello</b> world  '\nwords=s.strip().lower().split()\nprint(words[-1])")
        seek_picture("Wie entsteht words?")
        expect(picture.locator(".mathOutput").last).to_contain_text("['<b>hello</b>', 'world']")
        expect(picture.locator("b")).to_have_count(0)
        page.locator("#next").click()
        expect(picture.locator(".mathInput")).to_have_text("words[-1]")
        # Sending a batch in several pieces must not strand the cursor on a
        # merged output or answer. Switching to details retains the raw text.
        packets=sample(temp,"menge=int(input('Wie viele? '))\nprint(menge)",["008"])
        prompt=next(n for n,v in enumerate(packets) if v.get("kind")=="input")
        answer=next(n for n,v in enumerate(packets) if v.get("kind")=="answer")
        page.evaluate("postMessage({type:'reset',lang:'de',layout:'code',name:'Lektion.py',revision:18},'*')")
        def feed(events):
            page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=18,events=events))
        feed(packets[:prompt])
        expect(page.locator("#counter")).to_contain_text("bisher 2")
        page.locator("#last").click()
        feed(packets[prompt:answer])
        expect(page.locator("#answerForm")).to_be_visible()
        expect(picture).to_contain_text("Python fragt")
        expect(page.locator("#counter")).to_contain_text("Lernschritt 2")
        feed(packets[answer:answer+1])
        expect(page.locator("#answerForm")).to_be_hidden()
        page.locator("#last").click()
        expect(picture).to_contain_text("Eingegebener Text")
        feed(packets[answer+1:])
        expect(page.locator("#counter")).to_have_text("Lernschritt 3 / 5")
        expect(picture.locator(".pointValue")).to_have_text(["'008'","8","menge"])
        expect(page.locator("#output")).to_contain_text("Wie viele? 008")
        page.evaluate("postMessage({type:'reset',lang:'de',layout:'code',name:'Lektion.py',revision:19},'*')")
        diagnostic="ModuleNotFoundError: No module named 'encodings'"
        page.evaluate("m=>postMessage(m,'*')",dict(type="batch",revision=19,events=[dict(type="done",reason="crash",diagnostic=diagnostic,message=diagnostic)]))
        expect(page.locator("#banner")).to_contain_text("Standardbibliothek")
        expect(page.locator("#banner pre")).to_be_hidden()
        page.locator("#banner summary").click()
        expect(page.locator("#banner pre")).to_have_text(diagnostic)
        replay(20,'namen = ["Lila", "Tom", "Alma", "Max"]\nwahl = namen[-2]\nnamen[1] = "Mia"\nprint(wahl)')
        seek_picture("Einen Eintrag auswählen")
        expect(picture.locator(".indexCell")).to_have_count(4)
        expect(picture.locator(".selectedIndex code")).to_have_text("'Alma'")
        expect(picture.locator(".selectedIndex span")).to_have_text("▶ 2")
        page.locator("#next").click()
        expect(picture.locator(".pointValue").first).to_contain_text("'Tom'")
        expect(picture.locator(".pointValue").last).to_contain_text("'Mia'")
        replay(21,"ok=True\nif ok: print('yes')\nprint('end')")
        seek_picture("Welcher Weg wird ausgeführt?")
        expect(picture.locator(".pathLink")).to_have_text("Zeile 2")
        picture.locator(".pathLink").click()
        expect(page.locator("#output")).to_have_text("yes")
        replay(22,"n=3\nresult=n*2+n*3+n*4+n*5\nprint(result)")
        seek_picture("Wie entsteht result?")
        expect(picture.locator(".mathOutput:visible")).to_have_count(3)
        picture.locator(".mathGap summary").first.click()
        expect(picture.locator(".mathOutput:visible")).to_have_count(7)
        expect(picture.locator(".mathOutput").last).to_have_text("42")
        # On a compact editor the return and the two operands should stay legible together.
        page.set_viewport_size({"width":910,"height":743})
        replay(23,(ROOT/"examples"/"teilbarkeit.py").read_text(encoding="utf-8"))
        seek_picture("Zurück zur Bedingung in Zeile 8")
        expect(picture.locator(".returnTrack .pointValue")).to_have_text(["ist_teilbar()","True (ja)","Zeile 8 · prüfe()"])
        expect(picture.locator(".mathOrigins")).to_have_text("zahl = 9 · teiler = 3")
        assert picture.locator(".returnTrack").evaluate("el=>el.scrollWidth <= el.clientWidth + 1")
        assert picture.locator(".returnTrack .pointValue").first.evaluate(
            "el=>el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1")
        picture.get_by_role("button",name="Danach geprüft",exact=False).click()
        expect(page.locator(".codeRow.active .ln")).to_have_text("8")
        expect(picture.locator(".takenPath")).to_contain_text("if-Block")
        page.locator("#last").click()
        expect(page.locator("#output")).to_have_text("[9, 6]")
        logic_checks(page,temp,sample)
        connections(page,temp,sample)
        assert not errors,errors
        assert all(u.startswith(ORIGIN+"/") for u in requests),requests
        browser.close()
        print("PASS · 52 UI scenarios covering replay, input, repeated calls, multi-file return, nested errors, generators, 2400 assignments, navigation, Unicode, keyboard, themes, layouts, logic and seven expectations")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium",default="chromium")
    parser.add_argument("--screenshot")
    args=parser.parse_args()
    run(args.chromium,args.screenshot)
