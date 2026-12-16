import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "python" / "runner.py"
DEFAULTS = dict(token="test-key", maxItems=24, maxSnapshotBytes=98304)


class RunnerTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="Projekt ä & ")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def run_code(self, code, inputs=(), **limits):
        file = self.root / "Mein 'Programm'.py"
        file.write_text(textwrap.dedent(code), encoding="utf-8")
        packets = [{**DEFAULTS, **limits}, *(dict(token="test-key", id=i+1, value=v) for i,v in enumerate(inputs))]
        p = subprocess.run([sys.executable,"-I","-B","-u",str(RUNNER),str(file),str(self.root)],
            cwd=self.root, input="".join(json.dumps(x)+"\n" for x in packets),capture_output=True,text=True,timeout=12)
        self.assertEqual(p.returncode,0,p.stderr)
        self.rows = [json.loads(s) for s in p.stdout.splitlines()]
        self.assertTrue(all(x.pop("token")=="test-key" for x in self.rows))
        self.steps = [x for x in self.rows if x["type"]=="step"]
        self.reason = self.rows[-1]["reason"]
        self.native = p.stderr
        writes = [x["info"] for x in self.events("output")]
        self.output = "".join(w["text"] for w in writes if w["channel"]=="stdout")
        self.error_output = "".join(w["text"] for w in writes if w["channel"]=="stderr")
        return file

    def events(self, kind):
        return [s for s in self.steps if s["kind"]==kind]

    def equivalent(self, code, inputs=()):
        file = self.run_code(code, inputs)
        self.assertEqual(self.reason,"ok",self.rows[-1])
        p = subprocess.run([sys.executable,"-B",str(file)],cwd=self.root,input="".join(x+"\n" for x in inputs),capture_output=True,text=True,timeout=5)
        self.assertEqual(p.returncode,0,p.stderr)
        self.assertEqual(self.output,p.stdout)
        self.assertEqual(self.error_output,p.stderr)

    def test_assignment_deletion(self):
        self.equivalent("a = 1\na = 2\ndel a\nprint('ok')")
        vals=[e["stack"][-1]["vars"].get("a",{}).get("value") for e in self.events("line")]
        self.assertEqual(vals,[None,"1","2",None])

    def test_examples_nested_calls_and_two_source_files(self):
        examples = ROOT / "examples"
        (self.root/"textregeln.py").write_bytes((examples/"textregeln.py").read_bytes())
        cases = {
            "woerter.py":"Satz angenommen\n",
            "messwerte.py":"25\n",
            "summen.py":"30\n",
            "bericht.py":"['Wo steht der Zug?', 'Es  wird  hell.']\n",
            "teilbarkeit.py":"[9, 6]\n",
            "referenzen.py":"['Apfel', 'Birne']\n",
        }
        for name,expected in cases.items():
            with self.subTest(name=name):
                self.equivalent((examples/name).read_text(encoding="utf-8"))
                self.assertEqual(self.output,expected)
                if name=="bericht.py":
                    self.assertEqual(len([s for s in self.rows if s["type"]=="source"]),2)
                    self.assertEqual([s["value"]["value"] for s in self.events("return")
                        if s["stack"][-1]["name"]=="hat_genug_woerter"],["False","True","True"])

    def test_large_code_positions_include_waiting_caller_and_error_location(self):
        source = "def words(s):\n    return len(s.split())\n" + "n = 0\n"*170
        self.run_code(source+"n=words('a b c')\nprint(n)\nfail=3/0\n")
        self.assertEqual(self.reason,"error")
        self.assertEqual(self.output,"3\n")
        self.assertEqual([s["line"] for s in self.events("assign")],list(range(3,174)))
        self.assertEqual(self.events("call")[-1]["stack"][-2]["line"],173)
        self.assertEqual(self.events("call")[-1]["info"]["invocation"]["at"][0],173)
        self.assertEqual(self.events("error")[0]["line"],175)
        if self.events("error")[0]["info"].get("column") is not None:
            self.assertEqual(self.events("error")[0]["info"]["column"],5)

    def test_observed_reads_and_truth_checks_are_single_evaluation(self):
        self.equivalent("""
            class Probe:
                def __getitem__(self, k):
                    print("read", k)
                    return k + 1
                def __bool__(self):
                    print("test")
                    return False
            p = Probe()
            while p and p:
                print("unexpected")
            def read():
                return p[2]
            n = read()
            print(n)
        """)
        self.assertEqual(self.output, "test\nread 2\n3\n")
        self.assertEqual(self.events("access")[0]["value"]["value"],"3")
        self.assertTrue(any(e["info"]["expr"]=="p[2]" for e in self.events("return_expr")))
        self.assertIn("start",self.events("loop_end")[0]["info"])

    def test_error_positions_and_original_text_for_both_failure_stages(self):
        self.run_code("if True\n    pass")
        problem=self.events("error")[0]["info"]
        self.assertEqual(problem["diagnosis"],"SyntaxError")
        self.assertIn("expected",problem["message"])
        self.assertEqual(problem["unit"],"characters")
        self.run_code("größe=[1]\nprint(größe[4])")
        problem=self.events("error")[0]["info"]
        self.assertEqual(problem["diagnosis"],"IndexError")
        self.assertEqual(problem["line"],2)
        self.assertEqual(problem["unit"],"utf8")
        self.assertEqual(self.events("exception")[0]["info"]["column"],problem["column"])
        self.run_code("class IndexError(Exception): pass\nraise IndexError('my error')")
        self.assertNotIn("diagnosis",self.events("error")[0]["info"])

    def test_no_step_cap_and_lossless_reuse(self):
        code = "x=0\nfor n in range(750):\n x=x+1\nprint(x)"
        self.run_code(code,maxSteps=0)
        self.assertEqual(self.reason,"ok")
        self.assertGreater(len(self.steps),3000)
        original=self.steps
        self.run_code(code,maxSteps=0,compactTrace=True)
        self.assertEqual(self.reason,"ok")
        previous={}
        reused=0
        for row in self.steps:
            for field in row.pop("reuse",[]):
                row[field]=previous[field]
                reused+=1
            previous=row
        self.assertGreater(reused,len(self.steps))
        self.assertEqual(self.steps,original)

    def test_arithmetic(self):
        self.equivalent("n=9\nprint(n+3,n-3,n*3,n/2,n//2,n%2,n**2)")
        self.assertEqual([e["value"]["value"] for e in self.events("calc")],["12","6","27","4.5","4","1","81"])
        self.assertEqual(self.events("calc")[0]["info"]["operands"][0]["value"],"9")

    def test_nested_calculation_matches_its_operands(self):
        self.equivalent("n=9\nprint((n % 3) == (3 - 3))")
        self.assertEqual([v["value"] for v in self.events("compare")[0]["info"]["operands"]],["0","0"])

    def test_branches_and_short_circuit(self):
        self.equivalent("""
        x = 4
        if x < 3 and print("unexpected"):
            pass
        elif x == 4:
            if not False:
                print("yes")
        """)
        events=self.events("branch")
        self.assertEqual([x["info"]["taken"] for x in events],[False,True,True])
        self.assertEqual(events[0]["info"]["short"],['print("unexpected")'])
        self.assertEqual(events[0]["info"]["skip"],[4,4])

    def test_custom_truth_and_chained_comparisons(self):
        self.equivalent("""
        class Flag:
            def __init__(self, value): self.value = value
            def __bool__(self):
                print("truth",self.value)
                return self.value
            def __lt__(self, other): return self
        a, b = Flag(False), Flag(True)
        if (a and b) or not (b and a): print("selected")
        if a < b < a: pass
        if (a < b < a) or (a if b else a): pass
        x = (a and b) or a
        print(bool(x))
        """)

    def test_loops_and_empty_range(self):
        self.equivalent("""
        for i in range(2, 2): print("never")
        for i in range(2, 7):
            if i == 3: continue
            if i == 5: break
            print(i)
        else: print("never")
        n=2
        while n:
            n -= 1
        """)
        self.assertEqual([s["info"]["reason"] for s in self.events("loop_end")],["exhausted","break","false"])
        counts=[s["info"]["progress"]["count"] for s in self.events("iteration")]
        self.assertEqual(counts,[1,2,3,4,1,2])
        self.assertEqual(self.events("loop_end")[0]["info"]["progress"]["total"],0)
        self.assertEqual(len(self.events("continue")),1)

    def test_nested_loops_reset(self):
        self.equivalent("for j in range(2):\n for i in range(2):\n  print(j,i)")
        self.assertEqual([s["info"]["progress"]["count"] for s in self.events("iteration") if s["line"]==2],[1,2,1,2])

    def test_finally_overrides_break(self):
        self.equivalent("for n in range(2):\n try: break\n finally: continue\nprint(n)")
        self.assertEqual(self.events("loop_end")[0]["info"]["reason"],"exhausted")

    def test_builtin_capture_does_not_repeat_user_operations(self):
        self.equivalent("""
            class Probe:
                def __index__(self):
                    print("index")
                    return 2
                def __int__(self):
                    print("int")
                    return 9
                def __len__(self):
                    print("length")
                    return 4
                def __repr__(self):
                    raise AssertionError("unexpected repr")
            p=Probe()
            print(list(range(p)),int(p),len(p))
        """)
        self.assertEqual(self.output,"index\nint\nlength\n[0, 1] 9 4\n")
        self.run_code("def swap():\n global int\n int=lambda x:100\n return '07'\na=int(swap())\nb=int(4)")
        calls=[e for e in self.events("result") if e["info"].get("builtin",{}).get("name")=="int"]
        self.assertEqual([e["value"]["value"] for e in calls],["7"])

    def test_packing_order_communication(self):
        self.equivalent((ROOT/"examples/kisten.py").read_text(),["9","10"])
        calls=[s["stack"][-1] for s in self.events("call") if s["stack"][-1]["name"]=="volle_kisten"]
        self.assertEqual([f["vars"]["groesse"]["value"] for f in calls],["2","3"])
        self.assertEqual(calls[-1]["mapping"]["groesse"],"plaetze")
        self.assertEqual([s["value"]["value"] for s in self.events("calc") if s["info"]["op"]=="Mod"],["1","0"])
        ret=next(s for s in self.events("return") if s["stack"][-1]["name"]=="packung_waehlen")
        self.assertEqual(ret["value"]["value"],"3")
        self.assertEqual(ret["stack"][-1]["loops"][0]["count"],2)
        self.assertEqual(len([s for s in self.rows if s["type"]=="input"]),2)
        self.assertEqual(self.output,"Wie viele Stücke? Maximale Kistengröße? Benötigte Kisten: 3\n")

    def test_recursion(self):
        self.equivalent((ROOT/"examples/rekursion.py").read_text())
        self.assertEqual(max(len(s["stack"]) for s in self.steps),5)
        self.assertEqual(len({s["stack"][-1]["id"] for s in self.events("call")}),4)

    def test_snapshots_alias_and_cycle(self):
        self.equivalent("a=[]\nb=a\na.append(a)\na.append(2)\nprint(len(b))")
        before,after=self.events("line")[-2:]
        ref=before["stack"][-1]["vars"]["a"]["ref"]
        self.assertEqual(after["stack"][-1]["vars"]["b"]["ref"],ref)
        self.assertEqual(before["heap"][ref]["items"][0][1]["ref"],ref)
        self.assertEqual(len(before["heap"][ref]["items"]),1)
        self.assertEqual(len(after["heap"][ref]["items"]),2)

    def test_containers_and_objects(self):
        self.equivalent("class Box: pass\nb=Box()\nb.x={'words':(['a'], {2})}\nprint(b.x['words'][0])")
        kinds={n["type"] for n in self.steps[-1]["heap"].values()}
        self.assertTrue({"list","dict","tuple","set","Box"} <= kinds)

    @unittest.skipUnless(sys.version_info >= (3,15), "requires Python 3.15")
    def test_unpacking_comprehensions_and_frozendict(self):
        self.equivalent("""
            rows = [(1, 2), (2, 3)]
            items = [*row for row in rows]
            unique = {*row for row in rows}
            groups = [{"x": 1}, {"x": 2, "y": 3}]
            merged = {**group for group in groups}
            fixed = frozendict(merged)
            print(items, sorted(unique), dict(fixed))
        """)
        plans = [e["info"] for e in self.events("collection") if "unpack" in e["info"]]
        self.assertEqual([(i["unpack"],i["element"],i["count"]) for i in plans],
                         [("items","*row",4),("items","*row",3),("mapping","**group",2)])
        frozen = next(obj for obj in self.steps[-1]["heap"].values() if obj["type"]=="frozendict")
        self.assertEqual([(k["value"],v["value"]) for k,v in frozen["items"]],[("'x'","2"),("'y'","3")])

    @unittest.skipUnless(sys.version_info >= (3,15), "requires Python 3.15")
    def test_lazy_import_preserves_first_use(self):
        (self.root/"palette.py").write_text("print('geladen')\nfarbe='blau'\n", encoding="utf-8")
        self.equivalent("""
            import sys
            lazy import palette
            print("vorher", "palette" in sys.modules)
            print(palette.farbe)
            print(palette.farbe)
            lazy import nicht_vorhandenes_modul
        """)
        self.assertEqual(self.output,"vorher False\ngeladen\nblau\nblau\n")
        self.assertEqual(len([s for s in self.events("import") if s["info"].get("lazy")]),2)

    def test_snapshot_does_not_invoke_user_hooks(self):
        self.equivalent("""
        class Meta(type):
            def __hash__(cls): raise AssertionError("metaclass hash")
        class Box(metaclass=Meta):
            def __repr__(self): raise AssertionError("repr")
            def __getattribute__(self, key): raise AssertionError("attribute")
            @property
            def secret(self): raise AssertionError("property")
        box=Box()
        items=[box]
        print("done")
        """)

    def test_file_side_effect_occurs_once(self):
        code="""
        def write_value():
            with open("effect", "a") as out: out.write("x")
            return 4
        if write_value() % 2 == 0: print("even")
        """
        file=self.run_code(code)
        effect=self.root/"effect"
        self.assertEqual(effect.read_text(),"x")
        effect.write_text("")
        p=subprocess.run([sys.executable,str(file)],cwd=self.root,capture_output=True,text=True,check=True)
        self.assertEqual(effect.read_text(),"x")
        self.assertEqual(p.stdout,self.output)

    def test_multifile_import_and_hidden_library(self):
        (self.root/"helper.py").write_text("import json\nbase=2\ndef double(x): return json.loads(str(base*x))\n")
        self.equivalent("from helper import double\nprint(double(5))")
        files=[Path(s["file"]).name for s in self.rows if s["type"]=="source"]
        self.assertEqual(files,["Mein 'Programm'.py","helper.py"])
        ret=next(s for s in self.events("return") if s["stack"][-1]["name"]=="double")
        self.assertEqual(ret["globals"][0]["vars"]["base"]["value"],"2")

    def test_input_literals_and_unicode(self):
        self.equivalent("print(input('Name? '))",["<b>λ</b> $() ' \\"])
        self.assertEqual(len(self.events("input")),1)

    def test_caught_and_uncaught_exception(self):
        self.run_code("try: 1/0\nexcept ZeroDivisionError: print('caught')\nraise ValueError('bad')")
        self.assertEqual(self.reason,"error")
        self.assertEqual(self.output,"caught\n")
        self.assertEqual(self.events("error")[0]["info"]["error"],"ValueError")
        self.assertEqual(self.events("error")[0]["line"],3)
        self.assertEqual(len(self.events("exception")),2)

    def test_syntax_error(self):
        self.run_code("if True\n  pass")
        self.assertEqual(self.reason,"error")
        self.assertEqual(self.events("error")[0]["line"],1)

    def test_old_step_setting_cannot_end_a_run(self):
        self.run_code("s=0\nfor n in range(250):\n s+=n\nprint(s)",maxSteps=14)
        self.assertEqual(self.reason,"ok")
        self.assertGreater(len(self.steps),800)
        self.assertEqual(self.output,"31125\n")

    def test_size_limits(self):
        self.run_code("values=list(range(10000))\nother=['x'*1000]*400\npass",maxItems=3,maxSnapshotBytes=4096)
        self.assertEqual(self.reason,"ok")
        self.assertTrue(all(len(json.dumps(s).encode())<=4096 for s in self.steps))
        items=next(n for n in self.steps[-1]["heap"].values() if n["type"]=="list")
        self.assertTrue(items["cut"])
        self.assertEqual(len(items["items"]),3)

    def test_optional_hints_yield_to_source_near_transport_limits(self):
        # A separate process keeps the recorder's private imports isolated.
        probe = """
import io, json, runpy, sys
Recorder = runpy.run_path(sys.argv[1])['Recorder']
for used, size in [(48*1024*1024-500, 60), (0, 4*1024*1024-200)]:
    sink = io.BytesIO()
    recorder = Recorder(sink, None, {"token":"test"})
    recorder.total = used
    recorder.send(dict(type="source",source="a"*size,logic={"sites":["x"*850]}))
    message = json.loads(sink.getvalue())
    assert "logic" not in message and len(message["source"]) == size
    assert recorder.total == used + len(sink.getvalue())
print("ok")
"""
        output = subprocess.run([sys.executable,"-I","-B","-c",probe,str(RUNNER)],
                                cwd=self.root, capture_output=True, text=True, timeout=12, check=True)
        self.assertEqual(output.stdout.strip(), "ok")

    def test_generator_slicing_comprehension(self):
        self.equivalent("def f():\n yield 3\n yield 5\nprint([str(n)+'x' for n in f()][::-1])")
        self.assertEqual(len(self.events("yield")),2)

    def test_annotations_and_docstrings(self):
        self.equivalent('from __future__ import annotations\ndef fn(x: list[int]) -> 2+3:\n "hello"\n return x\nprint(fn.__doc__,fn.__annotations__)')

    def test_class_namespace_inspection(self):
        self.equivalent("class Lesson:\n topic='Python'\n @property\n def score(self): raise AssertionError('property')\nx=Lesson()\nprint(Lesson.topic)")
        self.assertEqual(len(self.events("class")),1)
        end = self.steps[-1]
        ref = end["stack"][-1]["vars"]["Lesson"]["ref"]
        self.assertTrue(any(v.get("value")=="'Python'" for _,v in end["heap"][ref]["items"]))

    def test_exit_handlers_are_included(self):
        self.equivalent("import atexit\natexit.register(print, 'finished')\nprint('start')")
        self.assertEqual(self.output,"start\nfinished\n")

    def test_slices_preserve_evaluation_order_and_custom_indexing(self):
        self.equivalent("""
            class Bound:
                def __index__(self):
                    print("index")
                    return 1
            class Box:
                def __getitem__(self, selection):
                    print(selection)
                    return 9
            items = [0, 1, 2]
            def bound():
                items.insert(0, 3)
                return -2
            print(items[bound():])
            print("ABC"[Bound():], Box()[1:4])
            print("Birne"[::-2], "Birne"[-100:2], "Birne"[1:1])
        """)
        accesses = {e["info"]["expr"]:e["info"] for e in self.events("access")}
        self.assertNotIn("slice", accesses['"ABC"[Bound():]'])
        self.assertNotIn("slice", accesses["Box()[1:4]"])
        self.assertIsNone(accesses["items[bound():]"]["slice"]["length"])
        reverse = accesses['"Birne"[::-2]']["slice"]
        self.assertEqual(reverse["cells"], [[4, "'e'"], [2, "'r'"], [0, "'B'"]])
        self.assertEqual(accesses['"Birne"[-100:2]']["slice"]["first"], 0)
        self.assertEqual(accesses['"Birne"[1:1]']["slice"]["count"], 0)

    def test_requested_exit_is_distinguished_from_a_runtime_failure(self):
        for code, reason in [("None","ok"), ("False","ok"), ("0","ok"), ("True","exit"), ("1","exit"), ("'stop'","exit")]:
            with self.subTest(code=code):
                self.run_code("import sys\nsys.exit("+code+")")
                self.assertEqual(self.reason, reason)
                self.assertTrue(self.events("exit_request"))
                self.assertFalse(self.events("exception"))
        self.equivalent("try:\n raise SystemExit(2)\nexcept SystemExit:\n print('weiter')")
        self.assertTrue(self.events("handled"))

    def test_custom_class_namespace_not_inspected(self):
        self.equivalent("""
        class Namespace(dict):
            def items(self): raise AssertionError("namespace inspected")
        class Meta(type):
            @classmethod
            def __prepare__(cls, name, bases): return Namespace()
        class Example(metaclass=Meta):
            x = 1
        print(Example.x)
        """)

    def test_reload_changed_source_stops_before_mixing_versions(self):
        (self.root/"helper.py").write_text("value=1")
        self.run_code("import helper, importlib\nopen('helper.py','w').write('value=2')\nimportlib.reload(helper)")
        self.assertEqual(self.reason,"source_changed")

    def test_native_stdout_cannot_be_a_packet(self):
        self.run_code('import os\nos.write(1,b\'{"type":"done"}\\n\')\nprint("normal")')
        self.assertEqual(self.reason,"ok")
        self.assertEqual(self.output,"normal\n")
        self.assertIn('{"type":"done"}',self.native)

    def test_chains_do_not_repeat_comparisons_bool_or_side_effects(self):
        self.equivalent("""
            class Check:
                def __init__(self, value):
                    self.value = value
                def __bool__(self):
                    print("truth", self.value)
                    return self.value
            class Item:
                def __init__(self, n):
                    self.n = n
                def __lt__(self, other):
                    print("compare", self.n, other.n)
                    return Check(self.n < other.n)
            def item(n):
                print("create", n)
                return Item(n)
            if item(1) < item(3) < item(5) and item(8) < item(1) < item(100):
                raise AssertionError()
            i=2
            while 0 < i < 5 and i:
                i-=1
            print(i)
        """)
        parts = self.events("branch")[0]["info"]["comparisons"]
        self.assertEqual([len(c["values"]) for c in parts],[3,2])
        self.assertNotIn("create 100",self.output)

    def test_receiver_and_bound_method_executed_once_and_custom_objects_not_relabelled(self):
        self.equivalent("""
            class Custom:
                @property
                def lower(self):
                    print("read once")
                    return lambda: "custom"
                def split(self):
                    return "split called"
            class Subclass(str):
                pass
            def text():
                print("source")
                return " Hi A "
            print(text().strip().lower().split())
            print(Custom().lower(), Custom().split(), Subclass("X").lower())
            s = [3]
            s.append(2)
            result=s.sort()
            print(s, result)
        """)
        marked = [e["info"]["method"]["name"] for e in self.events("result") if "method" in e["info"]]
        self.assertEqual(marked,["strip","lower","split","append","sort"])

    def test_index_metadata_skips_custom_keys_and_changing_list_lengths(self):
        self.equivalent("""
            class Index:
                def __index__(self):
                    print("read index")
                    return -1
            class Container:
                def __getitem__(self, item):
                    print(type(item).__name__)
                    return 77
            values = [5,6,-1]
            print(values[values.pop()], values[Index()], Container()[0])
            print(values[-1], {"id": 3}["id"], (1,2)[0])
            print(Container()[1:3, 5], Container()[*values])
        """)
        reads={e["info"]["expr"]:e["info"].get("index") for e in self.events("access")}
        self.assertNotIn("length",reads["values[values.pop()]"])
        self.assertIsNone(reads["values[Index()]"])
        self.assertIsNone(reads["Container()[0]"])
        self.assertEqual(reads["values[-1]"]["position"],1)
        self.assertEqual(self.output.count("read index"),1)

    def test_real_return_is_distinct_from_an_abandoned_return_and_implicit_none(self):
        self.equivalent("""
            def recover(n):
                try:
                    return 10/n
                except ZeroDivisionError:
                    return n+3
            def implicit(n):
                try:
                    return 1/n
                except ZeroDivisionError:
                    pass
            def empty():
                return
            print(recover(0),recover(2),implicit(0),empty())
        """)
        sites=[e["info"].get("expr") for e in self.events("return") if len(e["stack"])>1]
        self.assertEqual(sites,["n+3","10/n",None,None])

    def test_spans_use_bytes_and_bookkeeping_is_not_an_extra_protocol_step(self):
        self.equivalent('größe=3\npreis=größe*3 + größe*3\nprint("€",preis)')
        events=self.events("calc")
        source="preis=größe*3 + größe*3".encode("utf-8")
        self.assertEqual([source[slice(*s["info"]["span"])].decode("utf-8") for s in events],
                         ["größe*3","größe*3","größe*3 + größe*3"])
        self.assertNotEqual(events[0]["info"]["span"],events[1]["info"]["span"])
        self.assertFalse(any(s["kind"] in {"index_base","chain_value","return_begin","augment_rhs"} for s in self.steps))
