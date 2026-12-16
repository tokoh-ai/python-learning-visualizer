"""Private newline-delimited protocol. Start with python -I -B -u runner.py FILE ROOT."""
import atexit
from array import array
import builtins
import dis
import inspect
import io
import json
import os
from pathlib import Path
import secrets
import sys
import types

# -I keeps the project away from the recorder's own imports.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from instrument import Loader, ProjectFinder
from snapshot import Snapshot, same, typename, readable_mapping
sys.path.pop(0)
# Keep recorder module names available to the learner's own project.
sys.modules.pop("snapshot")
sys.modules.pop("instrument")
sys.modules.pop("logic")

ABSENT = object()


class Recorder:
    def __init__(self, sink, control, config):
        self.sink, self.control, self.cfg = sink, control, config
        self.files, self.sites, self.call_sites, self.classes = {}, [], {}, set()
        self.frames, self.serial, self.steps, self.total = {}, 0, 0, 0
        self.helper = "_plv_" + secrets.token_hex(16)
        self.nonce = config["token"]
        self.positions = {}
        self.line_tables = {}
        self.async_for_offsets = {}
        self.builtin_calls = {name:vars(builtins)[name] for name in
                              ("range","int","float","str","bool","len","abs","round","sum","enumerate",
                               "list","tuple","set","sorted","min","max","input","zip","any","all","next","print",
                               "dict","frozenset","map","filter","reversed","iter","divmod","isinstance","type",
                               "pow","chr","ord","hex","bin","oct","callable","ascii","repr")}
        self.builtin_calls["input"] = self.ask
        self.method_names = {
            "strip": (str,), "lstrip": (str,), "rstrip": (str,), "split": (str,), "join": (str,),
            "lower": (str,), "upper": (str,), "replace": (str,), "startswith": (str,), "endswith": (str,),
            "find": (str,), "count": (str,list,tuple), "get": (dict,), "keys": (dict,), "values": (dict,),
            "items": (dict,), "append": (list,), "extend": (list,), "insert": (list,), "sort": (list,),
            "reverse": (list,), "remove": (list,), "pop": (list,dict), "copy": (list,dict,set),
            "add": (set,), "discard": (set,), "index": (str,list,tuple), "rfind": (str,), "rindex": (str,),
            "issubset": (set,frozenset), "issuperset": (set,frozenset), "isdisjoint": (set,frozenset),
            "union": (set,frozenset), "intersection": (set,frozenset), "difference": (set,frozenset),
            "symmetric_difference": (set,frozenset),
            **{name:(str,) for name in ("rsplit","splitlines","partition","rpartition","removeprefix","removesuffix",
                                        "capitalize","title","swapcase","casefold","isdigit","isdecimal","isnumeric",
                                        "isalpha","isalnum","isspace","islower","isupper","isidentifier","zfill")}
        }
        self.failure = None
        self.line_help = {}
        self.input_count = 0
        self.previous_fields = {}
        self.previous_stack = None

    def send(self, message):
        message["token"] = self.nonce
        data = (json.dumps(message, ensure_ascii=True, separators=(",",":")) + "\n").encode()
        # Optional syntax hints must not push an otherwise admissible source
        # packet over a transport limit. The webview flags missing metadata.
        if (message["type"]=="source" and "logic" in message and
                (len(data)>4*1024*1024 or self.total+len(data)>48*1024*1024)):
            del message["logic"]
            data = (json.dumps(message, ensure_ascii=True, separators=(",",":")) + "\n").encode()
        self.total += len(data)
        if self.total > 48 * 1024 * 1024 and message["type"] != "done":
            self.stop("memory_limit")
        if len(data) > 4 * 1024 * 1024 and message["type"] != "done":
            self.stop("source_limit")
        self.sink.write(data)
        self.sink.flush()

    def stop(self, reason):
        self.send({"type":"done","reason":reason})
        os._exit(0)  # A limit cannot be swallowed by a user except clause.

    def nearest(self, frame):
        while frame and frame.f_code.co_filename not in self.files:
            frame = frame.f_back
        return frame

    def state(self, frame):
        key = id(frame)
        if key not in self.frames:
            self.serial += 1
            self.frames[key] = {"id":self.serial, "loops":{}, "args": [], "mapping":{}, "operands":{}, "booleans":{}, "tests":{}}
        return self.frames[key]

    def line_number(self,frame):
        # Looking up f_lineno repeatedly outside a line event can rescan a
        # long CPython location table. Index large code objects once. The
        # array holds only line numbers, no user values or frame references.
        code = frame.f_code
        if len(code.co_code) >= 4096:
            key = id(code)
            if key not in self.line_tables:
                self.line_tables[key] = (code,array("I",(line or 0 for line,*_ in code.co_positions())))
            lines = self.line_tables[key][1]
            i = frame.f_lasti // 2
            if 0 <= i < len(lines) and lines[i]:
                return lines[i]
        return max(1,frame.f_lineno or 1)

    def code_positions(self, code):
        # Hashing the entire code object on every call is expensive for
        # generated modules. Retain the code so its identity cannot be reused.
        key = id(code)
        if key not in self.positions:
            self.positions[key] = (code, list(code.co_positions()))
        return self.positions[key][1]

    def arguments(self, frame):
        code = frame.f_code
        count = code.co_argcount + code.co_kwonlyargcount + bool(code.co_flags & 4) + bool(code.co_flags & 8)
        args = code.co_varnames[:count]
        state = self.state(frame)
        state["args"] = list(args)
        caller = frame.f_back
        if not caller or caller.f_code.co_filename not in self.files:
            return
        positions = self.code_positions(caller.f_code)
        idx = caller.f_lasti // 2
        if not 0 <= idx < len(positions):
            return
        l1, l2, c1, c2 = positions[idx]
        site = self.call_sites.get((caller.f_code.co_filename, (l1,c1,l2,c2)))
        if not site:
            return
        position, context, positional, keywords, expanded = site
        data = self.state(caller)
        candidate = data.get("entries",{}).pop(position,None)
        if not candidate or candidate[0] is not code:
            # A callback gets its own parameter values, not the arguments
            # supplied to sorted(), map(), etc. Do not equate the two calls.
            callback = data.get("callbacks",{}).get(position)
            if callback and callback[0] is code:
                return {**context, "role":"callback", "target":callback[1]}
            return
        _, start, bound = candidate
        if not expanded:
            state["mapping"] = dict(zip(args[bound:code.co_argcount], positional))
            fixed = code.co_argcount + code.co_kwonlyargcount
            named = args[code.co_posonlyargcount:fixed]
            state["mapping"].update((k,v) for k,v in keywords if k in named)
            state["defaults"] = [arg for arg in args[bound:fixed] if arg not in state["mapping"]]
        return {**context,"start":start, **({"recursive":True} if caller.f_code is code else {})}

    def error_position(self, code, offset, line):
        positions = self.code_positions(code)
        if 0 <= offset // 2 < len(positions):
            first, last, start, end = positions[offset // 2]
            if first == line and start is not None:
                return {"column":start, "endColumn":end if last == first else None, "unit":"utf8"}
        return {}

    def compact_stack(self, message, reuse):
        """Only transport changed fields. Compare snapshots, never user objects."""
        stack = message["stack"]
        previous, self.previous_stack = self.previous_stack, stack
        if previous is None:
            return
        patches = []
        for depth, current in enumerate(stack):
            if depth>=len(previous) or previous[depth]["id"]!=current["id"]:
                patches.append(current)
                continue
            old = previous[depth]
            patch = {key:v for key,v in current.items() if key!="vars" and v!=old[key]}
            # Dict equality ignores insertion order. A reordered binding list
            # must be replaced even when every individual value is the same.
            if list(current["vars"])!=list(old["vars"]):
                patch["vars"] = current["vars"]
            elif current["vars"]!=old["vars"]:
                patch["changed"] = {k:v for k,v in current["vars"].items() if v!=old["vars"][k]}
            patches.append(patch or None)
        if len(stack)==len(previous) and not any(patches):
            reuse.append("stack")
        else:
            message["frames"] = patches
        del message["stack"]

    def event(self, frame, kind, info=None, value=ABSENT, line=None):
        if kind not in ("exception","unwind","error"):
            self.failure = None
        self.steps += 1
        snap = Snapshot(self.cfg["maxItems"], self.cfg["maxSnapshotBytes"] // 2)
        # A long list in an unrelated caller must not crowd out the
        # intermediate result that this event is meant to explain.
        if value is not ABSENT:
            result = snap.value(value)
        stack, globals_seen = [], set()
        cursor = frame
        while cursor and len(stack) < 40:
            state = self.state(cursor)
            if cursor is frame and info and kind in ("assign","iteration","define"):
                names = info.get("names") or info.get("bindings") or [info.get("simple") or info.get("name")]
                fresh = [k for k in names if k and len(k)<=180]
                if fresh:
                    state["focus"] = list(dict.fromkeys(fresh+state.get("focus",[])))[:min(4,snap.limit)]
            variables, cut = snap.bindings(cursor.f_locals, self.helper,state.get("focus",()))
            row = {"id":state["id"], "name":cursor.f_code.co_name, "classBody":state.get("classBody", False), "file":cursor.f_code.co_filename,
                   "line":self.line_number(cursor), "vars":variables, "cut":cut, "args":state["args"], "mapping":state["mapping"],
                   "loops":[loop.copy() for loop in state["loops"].values()]}
            stack.append(row)
            cursor = self.nearest(cursor.f_back)
        stack.reverse()
        modules = {f["file"] for f in stack if f["name"] == "<module>"}
        cursor2 = frame
        scopes = []
        while cursor2 and len(globals_seen) < 40:
            file = cursor2.f_code.co_filename
            if file not in globals_seen and file not in modules:
                variables, cut = snap.bindings(cursor2.f_globals, self.helper)
                scopes.append({"file":file, "vars":variables, "cut":cut})
            globals_seen.add(file)
            cursor2 = self.nearest(cursor2.f_back)
        message = {"type":"step","kind":kind,"file":frame.f_code.co_filename if frame else "",
                   "line":line or (stack[-1]["line"] if stack else 0), "stack":stack, "globals":scopes,
                   "heap":snap.heap, "info":info or {}, "cut":cursor is not None}
        if value is not ABSENT:
            message["value"] = result
        if len(json.dumps(message, ensure_ascii=True)) + 100 > self.cfg["maxSnapshotBytes"]:
            # Never present a partially serialized object as a complete one.
            message.update(heap={}, globals=[], cut=True)
            for row in stack:
                row.update(vars={}, cut=True, loops=[], mapping={}, args=[])
            message["stack"] = stack[-3:]
            if len(json.dumps(message)) + 100 > self.cfg["maxSnapshotBytes"]:
                message.update(stack=[], info={"omitted": True})
                message.pop("value", None)
        if self.cfg.get("compactTrace"):
            reuse = []
            delta = self.cfg.get("deltaFrames")
            if delta:
                self.compact_stack(message,reuse)
            for key in (("globals","heap") if delta else ("stack","globals","heap")):
                # Include insertion order: it is visible in the variable and object views.
                encoded = json.dumps(message[key], separators=(",",":"))
                if encoded == self.previous_fields.get(key):
                    reuse.append(key)
                    del message[key]
                self.previous_fields[key] = encoded
            if reuse:
                message["reuse"] = reuse
        self.send(message)

    def trace(self, frame, event, arg):
        if frame.f_code.co_filename not in self.files:
            return None
        name = frame.f_code.co_name
        if event == "call":
            # CPython can close a suspended generator without a final trace event.
            # A fresh entry must not inherit state if Python reuses its frame address.
            code, offset = frame.f_code.co_code, frame.f_lasti
            if offset >= 0 and dis.opname[code[offset]] == "RESUME" and code[offset+1] == 0:
                self.frames.pop(id(frame),None)
            resumed = id(frame) in self.frames
            invocation = self.arguments(frame) if not resumed else None
            class_body = (frame.f_code.co_filename, name, frame.f_code.co_firstlineno) in self.classes
            self.state(frame)["classBody"] = class_body
            info = {"defaults":self.state(frame)["defaults"]} if self.state(frame).get("defaults") and not resumed else None
            if invocation:
                info = {**(info or {}),"invocation":invocation}
            if not resumed and name!="<module>" and not class_body:
                if frame.f_code.co_flags & (inspect.CO_GENERATOR | inspect.CO_ASYNC_GENERATOR):
                    info = {**(info or {}),"activation":"generator"}
                elif frame.f_code.co_flags & inspect.CO_COROUTINE:
                    info = {**(info or {}),"activation":"coroutine"}
            if frame.f_back and frame.f_back.f_code.co_filename not in self.files and self.nearest(frame.f_back):
                info = {**(info or {}), "indirect":True}
            self.event(frame, "resume" if resumed else "class" if class_body else "call" if name != "<module>" else "module", info)
        elif event == "line":
            self.state(frame).pop("interrupted_yield",None)
            self.event(frame, "line", self.line_help.get((frame.f_code.co_filename,self.line_number(frame))))
        elif event == "return":
            op = dis.opname[frame.f_code.co_code[frame.f_lasti]] if frame.f_lasti >= 0 else ""
            # Since 3.13 f_lasti can already point at the RESUME after a yield.
            if op == "RESUME" and frame.f_lasti >= 2:
                previous = dis.opname[frame.f_code.co_code[frame.f_lasti - 2]]
                if previous.startswith("YIELD"):
                    op = previous
            if op.startswith("YIELD"):
                state = self.state(frame)
                interruption = state.pop("interrupted_yield", None)
                if interruption and interruption[0] == frame.f_lasti:
                    self.event(frame, "generator_end" if interruption[1] else "unwind")
                    self.frames.pop(id(frame),None)
                elif "yielded" in state:
                    self.event(frame, "yield", value=state.pop("yielded"))
                elif frame.f_code.co_flags & (inspect.CO_COROUTINE | inspect.CO_ASYNC_GENERATOR):
                    self.event(frame, "await_pause")
                else:
                    self.event(frame, "yield", value=arg)
            else:
                returned = op.startswith("RETURN")
                indirect = frame.f_back and frame.f_back.f_code.co_filename not in self.files and self.nearest(frame.f_back)
                state = self.state(frame)
                metadata = {"indirect":True} if indirect else {}
                if returned and "returned" in state:
                    # The final return can follow a finally block. End the explanation
                    # at the expression that really produced the return value.
                    identity, start, end, expr = state["returned"]
                    if id(arg) == identity:
                        metadata.update(start=start, expressionEnd=end, expr=expr)
                self.event(frame, "class_end" if returned and state.get("classBody") else "return" if returned else "unwind",
                           metadata, value=arg if returned else ABSENT)
                self.frames.pop(id(frame), None)
        elif event == "exception":
            info = error_details(arg[1])
            info.update(self.error_position(frame.f_code, frame.f_lasti, frame.f_lineno))
            kind = "exception"
            suspended_body = frame.f_code.co_flags & (inspect.CO_GENERATOR | inspect.CO_COROUTINE | inspect.CO_ASYNC_GENERATOR)
            if suspended_body:
                self.state(frame)["interrupted_yield"] = (frame.f_lasti,arg[0] is GeneratorExit)
            if any(cls is SystemExit for cls in type.__dict__["__mro__"].__get__(type(arg[1]))):
                kind = "exit_request"
            elif arg[0] is GeneratorExit and suspended_body:
                kind = "generator_close"
            elif (arg[0] is StopIteration or arg[0] is StopAsyncIteration) and frame.f_lasti >= 0:
                code = frame.f_code
                opcode = dis.opname[code.co_code[frame.f_lasti]]
                if arg[0] is StopIteration and opcode in ("FOR_ITER", "SEND", "END_SEND", "YIELD_FROM"):
                    asynchronous = code.co_flags & (inspect.CO_COROUTINE | inspect.CO_ASYNC_GENERATOR)
                    kind = "await_ready" if asynchronous and opcode != "FOR_ITER" else "iterator_end"
                elif arg[0] is StopAsyncIteration:
                    # A different await may propagate this exception as a real failure.
                    if code not in self.async_for_offsets:
                        self.async_for_offsets[code] = [range(entry.start,entry.end) for entry in dis.Bytecode(code).exception_entries
                                                        if dis.opname[code.co_code[entry.target]] == "END_ASYNC_FOR"]
                    if any(frame.f_lasti in span for span in self.async_for_offsets[code]):
                        kind = "iterator_end"
            if kind == "exception":
                # Only a contiguous propagation of this exact exception may be folded.
                # Never retain the exception/traceback itself or send its address.
                if not self.failure or self.failure[0] != id(arg[1]):
                    self.failure = (id(arg[1]), self.steps)
                info["failureStep"] = self.failure[1]
                state = self.state(frame)
                index = state.pop("current_index", None)
                if index and arg[0] is IndexError:
                    info["index"] = index
                attempted = state.pop("attempted",None)
                if attempted and attempted[0]==self.steps and same(arg[0],ZeroDivisionError,TypeError):
                    operands = state["operands"].get(attempted[1],[])
                    if len(operands)==2 and all("value" in item for item in operands):
                        info["attempt"] = {"op":attempted[2], "operands":operands}
                state.pop("returned", None)
            self.event(frame, kind, info)
        return self.trace

    def probe(self, index, value=ABSENT):
        frame = sys._getframe(1)
        info = self.sites[index].copy()
        kind, line = info.pop("kind"), info.pop("line")
        state = self.state(frame)
        if kind == "match_subject":
            primitive = same(type(value),str,bytes,int,float,bool,type(None))
            state.setdefault("matches",{})[info["site"]] = Snapshot(1,300).value(value) if primitive else None
            return value
        if kind in ("match_case","match_end"):
            matches = state.get("matches",{})
            subject = matches.pop(info.pop("site"),ABSENT)
            if kind == "match_end":
                if subject is ABSENT:
                    return None
                kind = "match_none"
            if subject is not ABSENT and subject is not None:
                info["subjectValue"] = subject
        if kind == "define" and readable_mapping(frame.f_locals):
            function = frame.f_locals.get(info["name"])
            if type(function) is types.FunctionType and function.__code__.co_flags & inspect.CO_GENERATOR:
                info["generator"] = True
        if kind == "yield_value":
            if frame.f_code.co_flags & inspect.CO_ASYNC_GENERATOR:
                state["yielded"] = value
            return value
        if kind == "collection" and "plan" in info:
            info["count"] = len(value)  # Comprehension results are exact builtin containers.
        if kind == "index_base":
            cls = type(value)
            meta = None
            if same(cls, str, bytes, list, tuple, dict):
                meta = {"base":info["base"], "type":typename(cls)}
                if same(cls,str,bytes,tuple) or cls is list and info["simple"]:
                    meta["length"] = len(value)
                if same(cls,list,tuple):
                    meta["ref"] = hex(id(value))
                elif cls is str and len(value)<=9:
                    meta["chars"] = [repr(c) for c in value]
            state.setdefault("indices", {})[info["site"]] = meta
            return value
        if kind == "index_key":
            meta = state["indices"].get(info["site"])
            state.pop("current_index",None)
            if meta is not None and (type(value) is int or meta["type"]=="dict" and type(value) is str):
                meta.update(key=info["key"], value=Snapshot(1,500).value(value)["value"])
                if type(value) is int and "length" in meta:
                    length = meta["length"]
                    if -length <= value < length:
                        meta["position"] = value if value >= 0 else length + value
                    else:
                        state["current_index"] = meta
            return value
        if "indexSite" in info:
            meta = state["indices"].pop(info.pop("indexSite"), None)
            state.pop("current_index",None)
            if meta and "value" in meta:
                info["index"] = meta
        if kind == "slice_base":
            cls = type(value)
            known = same(cls, str, bytes, tuple, list)
            # A bound expression can resize a list before Python applies the slice.
            length = len(value) if same(cls, str, bytes, tuple) else None
            state.setdefault("slices", {})[info["site"]] = {"kind":typename(cls), "length":length} if known else None
            return value
        if kind == "slice_key":
            meta = state["slices"].get(info["site"])
            bounds = (value.start, value.stop, value.step)
            if meta is not None and all(n is None or type(n) is int and n.bit_length() <= 60 for n in bounds):
                # Decimal strings keep large indices exact in JavaScript.
                meta["bounds"] = [str(n) if n is not None else None for n in bounds]
                if meta["length"] is not None and value.step != 0:
                    positions = range(*value.indices(meta["length"]))
                    meta.update(first=positions.start if positions else None, count=len(positions))
            return value
        if "sliceSite" in info:
            meta = state["slices"].pop(info.pop("sliceSite"), None)
            if meta is not None and "bounds" in meta:
                meta["count"] = len(value)
                if type(value) is str and meta["count"]:
                    stride = int(meta["bounds"][2] or 1)
                    meta["cells"] = [[meta["first"]+j*stride, repr(char)] for j,char in enumerate(value[:8])]
                info["slice"] = meta
        site = info.pop("exprSite", None)
        if site is not None:
            state["expression"] = (site, self.steps)
        origin = info.pop("origin", None)
        recent = state.get("result")
        if origin is not None and recent and origin == recent[0]:
            info["fromStep"] = recent[1]
        if kind == "callee":
            calls = state.setdefault("builtins", {})
            site, name = info["site"], info["name"]
            state.get("entries",{}).pop(site,None)
            state.get("callbacks",{}).pop(site,None)
            if name in self.builtin_calls and value is self.builtin_calls[name]:
                calls[site] = {"name":name, "args":[], "start":self.steps}
            elif (name and info["receiver"] is not None and type(value) is types.BuiltinMethodType and
                  value.__name__ == name and same(type(value.__self__), *self.method_names[name])):
                receiver = value.__self__
                call = {"name":name, "args":[], "receiver":info["receiver"], "owner":typename(type(receiver)),
                        "start":self.steps}
                if "fromStep" in info:
                    call.update(receiverStep=info["fromStep"], start=recent[2])
                if type(receiver) is str:
                    call["text"] = Snapshot(1,500).value(receiver)["value"]
                if info["discarded"]:
                    call["discarded"] = True
                calls[site] = call
            else:
                calls.pop(site,None)
                bound = type(value) is types.MethodType
                fn = value.__func__ if bound else value
                if type(fn) is types.FunctionType:
                    state.setdefault("entries",{})[site] = (fn.__code__, self.steps, int(bound))
            return value
        if kind == "argument":
            call = state.get("builtins", {}).get(info["site"])
            if call is not None:
                arg = {"expr":info["expr"], "type":typename(type(value))}
                if info["stream"] and type(value) is types.GeneratorType:
                    arg["stream"] = info["stream"]
                if call["name"] in ("map","filter") and not call["args"] and value is self.builtin_calls.get(info["expr"],ABSENT):
                    arg["function"] = info["expr"]
                if same(type(value),str,bytes,int,float,bool,type(None)):
                    arg.update(Snapshot(1,500).value(value))
                if info["keyword"] is not None:
                    arg["keyword"] = info["keyword"]
                if "fromStep" in info:
                    arg["fromStep"] = info["fromStep"]
                if info["keyword"]=="key" and call["name"] in ("sorted","sort","max","min"):
                    fn = value.__func__ if type(value) is types.MethodType else value
                    if type(fn) is types.FunctionType:
                        state.setdefault("callbacks",{})[info["site"]] = (fn.__code__,call["name"])
                call["args"].append(arg)
            return value
        if kind == "result":
            site = info.pop("site")
            for cls, form in ((types.CoroutineType,"coroutine"), (types.AsyncGeneratorType,"async_generator"), (types.GeneratorType,"generator")):
                if type(value) is cls:
                    info["deferred"] = form
                    break
            state.get("entries",{}).pop(site,None)
            state.get("callbacks",{}).pop(site,None)
            call = state.get("builtins", {}).pop(site,None)
            start = call.pop("start") if call else self.steps
            state["result"] = (site,self.steps,start)
            if call is not None:
                if start<self.steps and call["name"]!="print":
                    info["start"] = start
                if call["name"]=="range":
                    call["bounds"] = [Snapshot(1,500).value(n)["value"] for n in (value.start,value.stop,value.step)]
                if call["name"]=="print":
                    info["printStart"] = start
                elif "receiver" in call:
                    info["method"] = call
                else:
                    info["builtin"] = call
            if call is None or not info["summarized"]:
                info.pop("summarized")
        if kind == "handled":
            enclosing = info.pop("enclosing")
            left = [line for line in state["loops"] if line not in enclosing]
            for line_left in left:
                del state["loops"][line_left]
            info["leftLoops"] = left
        if kind == "while_check":
            state.setdefault("checks", {})[info["loop"]] = self.steps
            return None
        if kind == "iteration" or kind == "loop_end" and info.get("reason") == "false":
            start = state.get("checks", {}).pop(info["loop"], None)
            if start is not None:
                info["start"] = start
        if kind == "statement_begin":
            state["statement"] = (info["statement"], self.steps)
            state.pop("augment",None)
            return None
        if kind == "augment_rhs":
            if same(type(value),int,float,str):
                state["augment"] = Snapshot(1,500).value(value)
            return value
        if kind == "assign":
            statement = state.pop("statement", None)
            if statement and statement[0] == info.pop("statement"):
                info["start"] = statement[1]
                if "op" in info and "augment" in state:
                    info["rhsValue"] = state.pop("augment")
        if kind == "return_begin":
            state.pop("returned", None)
            state["return_start"] = self.steps
            return None
        if kind == "return_expr":
            info["start"] = state.pop("return_start", self.steps)
            state["returned"] = (id(value),info["start"],self.steps,info["expr"])
        if kind == "if_begin":
            state["tests"][info["test"]] = self.steps
            return None
        if kind == "branch":
            info["start"] = state["tests"].pop(info.pop("test"), self.steps)
        if kind == "choice":
            info["start"] = state["tests"].pop(info.pop("choiceSite"), self.steps)
        group = info.pop("group", None)
        if kind == "value" and group is not None:
            if info["slot"] == 0:
                state["operands"][group] = []
            view = Snapshot(1, 500).value(value)
            operand = {"expr": info["expr"], **view}
            child_site = info.pop("childSite", None)
            previous = state.get("expression")
            if child_site is not None and previous and previous[0] == child_site:
                operand["childStep"] = previous[1]
            state["operands"].setdefault(group, []).append(operand)
            operation = info.pop("operation",None)
            if operation:
                state["attempted"] = (self.steps+1,group,operation)
        elif group is not None:
            info["operands"] = state["operands"].pop(group, [])
        if kind == "chain_value":
            chains = state.setdefault("chains", {})
            if info["first"]:
                chains[info["chain"]] = []
            item = {"expr":info["expr"]}
            if same(type(value),str,bytes,int,float,bool,type(None)):
                item.update(Snapshot(1,500).value(value))
            chains[info["chain"]].append(item)
            return value
        boolean = info.pop("boolean", None)
        if kind == "operand":
            state["booleans"][boolean] = info["part"]
        if kind != "operand" and boolean is not None:
            parts = info.pop("parts")
            last = state["booleans"].pop(boolean, None)
            if last and (kind in ("branch","choice","iteration") or kind=="loop_end" and info.get("reason")=="false"):
                info["short"] = parts[last:]
                info["checked"] = parts[:last]
        if "chains" in info:
            observed = []
            for entry in info.pop("chains"):
                values = state.get("chains",{}).pop(entry["key"],None)
                if values and entry["part"] < len(info.get("checked",[None])):
                    observed.append({"part":entry["part"], "ops":entry["ops"], "values":values})
            if observed:
                info["comparisons"] = observed
        if kind == "loop_exit":
            if info["loop"] not in state["loops"]:
                return None
            kind = "loop_end"
            info["reason"] = "break"
        if kind in {"loop_start","iteration","break","continue","loop_end"}:
            loops = self.state(frame)["loops"]
            key = info["loop"]
            if kind == "loop_start":
                loops[key] = {"line":key, "count":0, "target":info["target"]}
                if type(value) is range:
                    try:
                        length = len(value)
                    except OverflowError:
                        length = None
                    if length is not None:
                        # Display exactly representable JS integers as numbers.
                        loops[key]["total"] = length if length <= 2**53-1 else None
                    if all(abs(n) < 2**53 for n in (value.start,value.stop,value.step)):
                        loops[key]["range"] = [value.start,value.stop,value.step]
            loop = loops.get(key)
            if loop is not None:
                if kind == "iteration":
                    loop["count"] += 1
                    target = info.get("simple")
                    if readable_mapping(frame.f_locals) and target in frame.f_locals:
                        value = frame.f_locals[target]
                        loop["current"] = Snapshot(2, 300).value(value).get("value", "…")
                info["progress"] = loop.copy()
                if kind == "loop_end":
                    del loops[key]
        self.event(frame, kind, info, value, line)
        return None if value is ABSENT else value

    def ask(self, prompt=""):
        frame = self.nearest(sys._getframe(1))
        prompt = str(prompt)  # input() itself converts the supplied prompt.
        info = {"prompt":prompt[:1000]}
        if prompt:
            if type(sys.stdout) is Output and sys.stdout.recorder is self:
                info["promptStart"] = self.steps
            sys.stdout.write(prompt)
        self.input_count += 1
        self.event(frame, "input", info)
        self.send({"type":"input", "id":self.input_count, "prompt":prompt[:1000]})
        packet = self.control.readline(400000)
        if not packet:
            raise EOFError
        data = json.loads(packet)
        if data.get("token") != self.nonce or data.get("id") != self.input_count or type(data.get("value")) is not str:
            self.stop("protocol")
        answer = data["value"]
        self.event(frame, "answer", {"echo":answer[:200]+("…" if len(answer)>200 else "")}, value=answer)
        return answer


def safe_error(err):
    args = BaseException.__dict__["args"].__get__(err)
    if args and same(type(args[0]), str, int, float, bool):
        return Snapshot(1, 1000).value(args[0])["value"]
    return typename(type(err))


def error_details(err):
    cls = type(err)
    info = {"error":typename(cls), "message":safe_error(err)}
    known = (SyntaxError, IndentationError, TabError, NameError, UnboundLocalError, IndexError,
             KeyError, TypeError, ValueError, ZeroDivisionError, AttributeError, ModuleNotFoundError,
             FileNotFoundError, RecursionError, AssertionError, StopIteration)
    if same(cls, *known):
        info["diagnosis"] = typename(cls)
    args = BaseException.__dict__["args"].__get__(err)
    if args and type(args[0]) is str:
        info["message"] = args[0][:400]
    if cls is AttributeError:
        # An application class may also be called "list". Require the real
        # builtin receiver and keep only its type and the missing method.
        key = AttributeError.name.__get__(err)
        obj = AttributeError.obj.__get__(err)
        if type(key) is str and key in ("split","rsplit","splitlines") and same(type(obj),list,tuple):
            info["missingMethod"] = {"name":key,"owner":typename(type(obj))}
    if cls is FileNotFoundError:
        number = OSError.errno.__get__(err)
        reason = OSError.strerror.__get__(err)
        name = OSError.filename.__get__(err)
        if type(number) is int and type(reason) is str:
            info["message"] = f"[Errno {number}] {reason[:180]}"
            if same(type(name), str, bytes):
                label = Snapshot(1, 200).value(name)["value"]
                info["filename"] = label
                info["message"] += ": " + label
                other = OSError.filename2.__get__(err)
                if same(type(other), str, bytes):
                    info["message"] += " -> " + Snapshot(1, 200).value(other)["value"]
    return info


class Output(io.TextIOBase):
    def __init__(self, recorder, channel, underlying):
        self.recorder, self.channel, self.underlying = recorder, channel, underlying
    @property
    def encoding(self): return self.underlying.encoding
    @property
    def buffer(self): return self.underlying.buffer
    def fileno(self): return self.underlying.fileno()
    def writable(self): return True
    def write(self, text):
        if type(text) is not str:
            if not isinstance(text, str):
                raise TypeError("write() requires str")
            text = str.__str__(text)
        if text:
            frame = self.recorder.nearest(sys._getframe().f_back)
            chunk = min(1000, (self.recorder.cfg["maxSnapshotBytes"] - 700) // 12)
            for offset in range(0, len(text), chunk):
                self.recorder.event(frame, "output", {"channel":self.channel,"text":text[offset:offset+chunk]})
        return len(text)


def run():
    path, root = map(os.path.abspath, sys.argv[1:3])
    sink = os.fdopen(os.dup(1), "wb")
    control = os.fdopen(os.dup(0), "rb")
    # Keep arbitrary writes to the native standard handles out of the protocol.
    os.dup2(2, 1)
    with open(os.devnull, "rb") as empty:
        os.dup2(empty.fileno(), 0)
    config = json.loads(control.readline(8192))
    r = Recorder(sink, control, config)
    if sys.version_info < (3, 11) or sys.version_info >= (3, 16) or sys.implementation.name != "cpython":
        r.stop("version")
    setattr(builtins, r.helper, r.probe)
    builtins.input = r.builtin_calls["input"]
    sys.stdout = Output(r, "stdout", sys.stdout)
    sys.stderr = Output(r, "stderr", sys.stderr)
    sys.path.insert(0, os.path.dirname(path))
    sys.meta_path.insert(sys.meta_path.index(__import__("importlib").machinery.PathFinder), ProjectFinder(root, r))
    sys.argv[:] = [path]
    module = types.ModuleType("__main__")
    module.__file__ = path
    loader = module.__loader__ = Loader("__main__", path, r)
    sys.modules["__main__"] = module
    reason, detail = "ok", {}
    # Registered first so the learner's exit handlers run before the final packet.
    atexit.register(lambda: r.send({"type":"done", "reason":reason, **detail}))
    try:
        # Parsing and compiling our own probes does not execute learner
        # statements. Begin tracing immediately before running the module.
        main_code = loader.get_code("__main__")
        sys.settrace(r.trace)
        exec(main_code, module.__dict__)
    except SystemExit as exc:
        code = SystemExit.__dict__["code"].__get__(exc)
        integer = any(base is int for base in type.__dict__["__mro__"].__get__(type(code)))
        reason = "ok" if code is None or integer and int.__eq__(code, 0) else "exit"
        detail = {"error":"SystemExit", "message":Snapshot(2,300).value(code).get("value","…")}
    except BaseException as exc:
        reason = "error"
        detail = error_details(exc)
        if any(c is SyntaxError for c in type.__dict__["__mro__"].__get__(type(exc))):
            file = SyntaxError.__dict__["filename"].__get__(exc)
            line = SyntaxError.__dict__["lineno"].__get__(exc)
            detail.update(file=file if type(file) is str else "", line=line if type(line) is int else 0)
            start = SyntaxError.__dict__["offset"].__get__(exc)
            end = SyntaxError.__dict__["end_offset"].__get__(exc)
            last = SyntaxError.__dict__["end_lineno"].__get__(exc)
            if type(start) is int and start > 0:
                detail.update(column=start-1, endColumn=end-1 if type(end) is int and last == line and end > start else None, unit="characters")
        else:
            tb = BaseException.__dict__["__traceback__"].__get__(exc)
            while tb:
                if tb.tb_frame.f_code.co_filename in r.files:
                    detail.update(file=tb.tb_frame.f_code.co_filename, line=tb.tb_lineno)
                    for key in ("column","endColumn","unit"):
                        detail.pop(key, None)
                    detail.update(r.error_position(tb.tb_frame.f_code, tb.tb_lasti, tb.tb_lineno))
                tb = tb.tb_next
        if r.failure and r.failure[0] == id(exc):
            detail["failureStep"] = r.failure[1]
        r.event(None, "error", detail, line=detail.get("line"))
    finally:
        sys.settrace(None)


if __name__ == "__main__":
    run()
