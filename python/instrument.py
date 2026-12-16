"""Insert identity probes in expression value positions and markers in real suites."""
import ast
import builtins
import hashlib
import importlib.abc
import importlib.machinery
import io
import keyword
import os
from pathlib import Path
import sys
import sysconfig
import tokenize
import warnings
from logic import analyse


class Instrument(ast.NodeTransformer):
    def __init__(self, source, recorder):
        # Match Python's physical lines. str.splitlines would split inside
        # strings containing a form feed or a Unicode paragraph separator.
        self.lines = source.replace("\r\n","\n").replace("\r","\n").split("\n")
        self.recorder = recorder
        self.loops = []
        self.parents = {}

    def label(self, node):
        if not hasattr(node, "lineno"):
            return ""
        # AST columns count UTF-8 bytes.
        first, last = node.lineno - 1, node.end_lineno - 1
        start = self.lines[first].encode()[node.col_offset:]
        if first == last:
            return self.lines[first].encode()[node.col_offset:node.end_col_offset].decode()[:160]
        return (start.decode().strip() + " … " + self.lines[last].encode()[:node.end_col_offset].decode().strip())[:160]

    def probe(self, node, kind, data, value=None):
        index = len(self.recorder.sites)
        if kind in {"calc", "compare", "access", "result", "format_text"}:
            # UTF-8 byte columns disambiguate identical expressions on one line.
            data["span"] = [node.col_offset, node.end_col_offset]
            if node.lineno != node.end_lineno:
                data["endLine"] = node.end_lineno
        self.recorder.sites.append({"kind": kind, "line": node.lineno, **data})
        args = [ast.Constant(index)]
        if value is not None:
            args.append(value)
        call = ast.Call(ast.Name(self.recorder.helper, ast.Load()), args, [])
        return ast.copy_location(call, node)

    def marker(self, node, kind, data):
        return ast.copy_location(ast.Expr(self.probe(node, kind, data)), node)

    def observe(self, node):
        # A BoolOp or chained comparison must remain in its original jump context.
        # Wrapping it could call a user's __bool__ twice.
        if isinstance(node, (ast.BoolOp, ast.IfExp)) or isinstance(node, ast.Compare) and len(node.ops) > 1:
            return self.visit(node)
        if isinstance(node, ast.JoinedStr):
            return self.probe(node, "format_text", {"expr":self.label(node)}, self.visit(node))
        if isinstance(node, (ast.Name, ast.Constant, ast.Attribute)):
            return self.probe(node, "value", {"expr": self.label(node), "sourceKind":type(node).__name__}, self.visit(node))
        return self.visit(node)

    def paired(self, node, kind, op, operands):
        group = (node.lineno, node.col_offset, node.end_lineno, node.end_col_offset, kind)
        wrapped = []
        for slot, operand in enumerate(operands):
            data = {"expr": self.label(operand), "sourceKind": type(operand).__name__, "group": group, "slot": slot, "forExpr":self.label(node)}
            if slot == 1 and kind == "calc":
                data["operation"] = type(op).__name__
            if self.signed_number(operand):
                data["sourceKind"] = "SignedNumber"
                child = operand
            else:
                child = self.visit(operand)
            if hasattr(operand, "plv_expr_site"):
                data["childSite"] = operand.plv_expr_site
            wrapped.append(self.probe(operand, "value", data, child))
        if kind == "calc":
            node.left, node.right = wrapped
        else:
            node.left, node.comparators = wrapped[0], wrapped[1:]
        data = {"expr": self.label(node), "op": type(op).__name__, "group": group}
        if hasattr(node,"plv_filter"):
            data["filterSite"] = node.plv_filter
        if isinstance(op, ast.Add):
            node.plv_expr_site = len(self.recorder.sites)
            data.update(exprSite=node.plv_expr_site, insideExpression=getattr(node, "plv_inside", False))
        return self.probe(node, kind, data, node)

    def visit_Subscript(self, node):
        if not isinstance(node.ctx, ast.Load):
            return self.generic_visit(node)
        data = {"expr": self.label(node)}
        base = self.observe(node.value)
        if isinstance(node.slice, ast.Slice):
            site = len(self.recorder.sites)
            data.update(sliceSite=site, insideExpression=getattr(node, "plv_inside", False))
            node.value = self.probe(node.value, "slice_base", {"site":site}, base)
            for part in ("lower", "upper", "step"):
                bound = getattr(node.slice, part)
                if bound is not None:
                    bound.plv_bound = {"part":part, "access":data["expr"]}
            key = self.visit(node.slice)
            node.slice = self.probe(key, "slice_key", {"site":site}, key)
        elif not isinstance(node.slice, (ast.Tuple, ast.Starred)):
            site = len(self.recorder.sites)
            data.update(indexSite=site)
            simple = isinstance(node.slice, (ast.Name, ast.Constant)) or self.signed_number(node.slice)
            node.value = self.probe(node.value, "index_base", {"site":site, "simple":simple,
                                   "base":self.label(node.value)}, base)
            key = self.observe(node.slice)
            node.slice = self.probe(node.slice, "index_key", {"site":site, "key":self.label(node.slice)}, key)
        else:
            node.value = base
            node.slice = self.observe(node.slice)
        node.plv_expr_site = len(self.recorder.sites)
        data["exprSite"] = node.plv_expr_site
        return self.probe(node, "access", data, node)

    def visit_Return(self, node):
        begin = self.marker(node, "return_begin", {})
        if node.value is None:
            return [begin, node]
        rhs = node.value
        node.value = self.probe(rhs, "return_expr", {"expr":self.label(rhs)}, self.observe(rhs))
        return [begin, node]

    def visit_IfExp(self, node):
        test = node.test
        expr = self.label(test)
        yes, no = self.label(node.body), self.label(node.orelse)
        key = len(self.recorder.sites)
        begin = self.probe(test, "if_begin", {"test":key})
        context = self.condition(test)
        def choice(truth, selected, skipped):
            return self.probe(test, "choice", {**context, "choiceSite":key, "expr":expr, "test":expr,
                              "selected":selected, "skipped":skipped, "taken":truth}, ast.Constant(truth))
        # Python tests the original condition once, in its original truth context.
        checked = ast.copy_location(ast.IfExp(begin, ast.Constant(False), self.observe(test)), test)
        node.test = ast.copy_location(ast.IfExp(checked, choice(True,yes,no), choice(False,no,yes)), test)
        node.body, node.orelse = self.observe(node.body), self.observe(node.orelse)
        return node

    def visit_Match(self, node):
        subject = self.label(node.subject)
        site = len(self.recorder.sites)
        node.subject = self.probe(node.subject,"match_subject",{"site":site},self.observe(node.subject))
        for case in node.cases:
            pattern = case.pattern
            names = [name for part in ast.walk(pattern)
                     for name in (getattr(part,"name",None),getattr(part,"rest",None)) if isinstance(name,str)]
            data = {"site":site,"subject":subject, "pattern":self.label(pattern), "names":list(dict.fromkeys(names))}
            if case.guard:
                data["guard"] = self.label(case.guard)
                case.guard = self.observe(case.guard)
            case.body = [self.marker(pattern, "match_case", data), *self.suite(case.body)]
        # A final wildcard can record a genuine fall-through. Adding a statement
        # after match instead would revisit the header even after a successful case.
        def irrefutable(pattern):
            if isinstance(pattern,ast.MatchAs):
                return pattern.pattern is None or irrefutable(pattern.pattern)
            return isinstance(pattern,ast.MatchOr) and any(irrefutable(p) for p in pattern.patterns)
        last = node.cases[-1]
        if last.guard is not None or not irrefutable(last.pattern):
            fallback = ast.copy_location(ast.MatchAs(pattern=None,name=None),node.subject)
            marker = self.marker(node,"match_end",{"site":site,"subject":subject})
            node.cases.append(ast.match_case(pattern=fallback,guard=None,body=[marker]))
        return node

    def visit_Await(self, node):
        expr = self.label(node.value)
        node.value = self.visit(node.value)
        return self.probe(node, "await_result", {"expr":self.label(node), "awaitable":expr,
                          "summarized":getattr(node,"plv_summarized",False)}, node)

    def visit_Yield(self, node):
        if node.value is not None:
            node.value = self.observe(node.value)
        # An async generator wraps its yielded value for the interpreter. Keep the
        # original only until the immediately following yield trace event.
        value = node.value if node.value is not None else ast.Constant(None)
        node.value = self.probe(node, "yield_value", {}, value)
        return node

    def visit_BinOp(self, node):
        if isinstance(node.op, ast.Add):
            node.left.plv_inside = node.right.plv_inside = True
        return self.paired(node, "calc", node.op, [node.left, node.right])

    def visit_Compare(self, node):
        if len(node.ops) == 1:
            return self.paired(node, "compare", node.ops[0], [node.left, *node.comparators])
        def part(item, index):
            observed = self.observe(item)
            if not hasattr(node, "plv_chain"):
                return observed
            return self.probe(item, "chain_value", {"chain":node.plv_chain, "first":index==0,
                               "expr":self.label(item)}, observed)
        node.left = part(node.left,0)
        node.comparators = [part(item,index+1) for index,item in enumerate(node.comparators)]
        return node

    def visit_BoolOp(self, node):
        # Mark entry to each operand before it runs, preserving its truth context.
        # Use the conditional expression's identical, unreachable alternative only
        # through a marker that always returns None (false).
        result = []
        group = (node.lineno, node.col_offset, node.end_lineno, node.end_col_offset)
        for i, item in enumerate(node.values):
            enter = self.probe(item, "operand", {"expr": self.label(item), "boolean":group, "operator": type(node.op).__name__, "part": i+1, "total": len(node.values)})
            wrapper = ast.IfExp(enter, ast.Constant(None), self.observe(item))
            result.append(ast.copy_location(wrapper, item))
        node.values = result
        return node

    @staticmethod
    def signed_number(node):
        return (isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd))
                and isinstance(node.operand, ast.Constant) and type(node.operand.value) in (int, float, complex))

    def visit_UnaryOp(self, node):
        if self.signed_number(node):
            data = {"expr":self.label(node), "sourceKind":"SignedNumber"}
            if hasattr(node, "plv_bound"):
                data["bound"] = node.plv_bound
            return self.probe(node, "value", data, node)
        node.operand = self.observe(node.operand)
        # Leave 'not' transparent to Python's conditional-jump optimizer.
        if isinstance(node.op, ast.Not):
            return node
        return self.probe(node, "calc", {"expr": self.label(node)}, node)

    def visit_Expr(self, node):
        if isinstance(node.value, ast.Call):
            node.value.plv_discarded = True
        return self.generic_visit(node)

    def call_context(self, node):
        """What needs the value? Use original syntax, never a guess at intent."""
        where = {"expr":self.label(node), "at":[node.lineno,node.col_offset,node.end_lineno,node.end_col_offset]}
        child = node
        while child in self.parents:
            parent, field = self.parents[child]
            if child is node and isinstance(parent,ast.Compare) and len(parent.ops)==1:
                # Only claim a direct comparison. The other side may itself
                # make calls or raise, so do not read it to build the hint.
                other = parent.comparators[0] if field=="left" else parent.left
                if isinstance(other,(ast.Name,ast.Constant)) and len(self.label(other))<=36:
                    where["comparison"] = {"other":self.label(other), "slot":0 if field=="left" else 1,
                                           "expr":self.label(parent)}
            if isinstance(parent, ast.Call):
                if field == "func" and isinstance(child,ast.Attribute):
                    where.update(role="method", target=child.attr)
                elif field != "func":
                    where.update(role="argument", target=self.label(parent.func))
                else:
                    where.update(role="callable")
                break
            if isinstance(parent, (ast.If,ast.While,ast.IfExp,ast.Assert)) and field == "test":
                where.update(role="while" if isinstance(parent,ast.While) else
                             "assert" if isinstance(parent,ast.Assert) else
                             "choice" if isinstance(parent,ast.IfExp) else "if")
                break
            if isinstance(parent,(ast.For,ast.AsyncFor,ast.comprehension)) and field == "iter":
                where.update(role="for", target=self.label(parent.target))
                break
            if isinstance(parent,ast.comprehension) and field == "ifs":
                where.update(role="filter")
                break
            if isinstance(parent,(ast.Subscript,ast.Slice)):
                where.update(role="index" if field=="value" else "position")
                break
            if isinstance(parent,(ast.Assign,ast.AnnAssign,ast.NamedExpr,ast.AugAssign)) and field=="value":
                target = parent.targets[0] if isinstance(parent,ast.Assign) else parent.target
                where.update(role="assign", target=self.label(target))
                break
            role = {ast.Return:"return", ast.Yield:"yield", ast.Lambda:"return", ast.Expr:"statement",
                    ast.FormattedValue:"format", ast.BinOp:"calculation", ast.List:"collection",
                    ast.Tuple:"collection", ast.Dict:"collection", ast.Set:"collection",
                    ast.ListComp:"collection", ast.SetComp:"collection", ast.DictComp:"collection",
                    ast.GeneratorExp:"collection", ast.Match:"match", ast.withitem:"with"}.get(type(parent))
            if role:
                where.update(role=role)
                break
            if isinstance(parent,ast.stmt):
                break
            child = parent
        return where

    def visit_Call(self, node):
        site = len(self.recorder.sites)
        key = (node.lineno, node.col_offset, node.end_lineno, node.end_col_offset)
        expanded = any(isinstance(a, ast.Starred) for a in node.args) or any(kw.arg is None for kw in node.keywords)
        self.recorder.call_sites[self.filename, key] = (
            site, self.call_context(node), [self.label(a) for a in node.args],
            [(kw.arg, self.label(kw.value)) for kw in node.keywords], expanded)
        result = self.probe(node, "result", {"expr":self.label(node), "site":site,
                            "summarized":getattr(node,"plv_summarized",False)}, node)
        node.plv_site = site
        name = node.func.id if isinstance(node.func, ast.Name) else getattr(node.func, "attr", "")
        method = isinstance(node.func, ast.Attribute) and name in self.recorder.method_names
        base = node.func.value if method else None
        receiver = self.label(base) if method else None
        tracked = (name in self.recorder.builtin_calls or method) and len(node.args)+len(node.keywords)<=4 and not expanded
        node.func = self.visit(node.func)
        # Observe the actual callable once. Looking up obj.method again could
        # run a property a second time, or pick a newly rebound name.
        node.func = self.probe(node.func, "callee", {"site":site, "name":name if tracked else "",
                               "receiver":receiver, "origin":getattr(base,"plv_site",None),
                               "discarded":getattr(node,"plv_discarded",False)}, node.func)
        def argument(arg, keyword=None):
            expr = self.label(arg)
            stream = None
            if (tracked and isinstance(arg,ast.GeneratorExp) and len(arg.generators)==1 and
                    not arg.generators[0].is_async and not arg.generators[0].ifs and
                    not any(isinstance(c,(ast.Await,ast.NamedExpr)) for c in ast.walk(arg))):
                generator = arg.generators[0]
                stream = {"target":self.label(generator.target), "source":self.label(generator.iter),
                          "element":self.label(arg.elt)}
            observed = self.observe(arg)
            if not tracked:
                return observed
            return self.probe(arg, "argument", {"site":site, "expr":expr, "keyword":keyword, "stream":stream,
                              "origin":getattr(arg, "plv_site", None)}, observed)
        node.args = [argument(arg) for arg in node.args]
        for kw in node.keywords:
            kw.value = argument(kw.value, kw.arg)
        return result


    def condition(self, test):
        data, chains = {}, []
        # Leave Python's short-circuit jumps and single evaluation of the middle
        # operands intact. A later operand proves the previous comparison passed.
        for part, item in enumerate(test.values if isinstance(test, ast.BoolOp) else [test]):
            if isinstance(item,ast.Compare) and 1 < len(item.ops) <= 8:
                item.plv_chain = (item.lineno,item.col_offset,item.end_lineno,item.end_col_offset)
                chains.append({"key":item.plv_chain,"part":part,"ops":[type(op).__name__ for op in item.ops]})
        if chains:
            data["chains"] = chains
        if isinstance(test, ast.BoolOp):
            data.update(boolean=(test.lineno, test.col_offset, test.end_lineno, test.end_col_offset),
                        operator=type(test.op).__name__, parts=[self.label(v) for v in test.values])
        if isinstance(test, ast.UnaryOp) and isinstance(test.op, ast.Not):
            data["negated"] = self.label(test.operand)
        return data

    def visit_If(self, node):
        test = node.test
        test_id = len(self.recorder.sites)
        begin = self.marker(node, "if_begin", {"test":test_id})
        alternative = "after"
        if node.orelse:
            alt = node.orelse[0]
            alternative = "elif" if isinstance(alt, ast.If) and self.lines[alt.lineno-1].lstrip().startswith("elif ") else "else"
        data = {"expr": self.label(test), "test":test_id, "alternative":alternative,
                "suite":"elif" if self.lines[node.lineno-1].lstrip().startswith("elif ") else "if"}
        data.update(self.condition(test))
        def bounds(suite):
            return [suite[0].lineno, suite[-1].end_lineno] if suite else []
        yes, no = bounds(node.body), bounds(node.orelse)
        if yes[0] == node.lineno:
            data["inline"] = True
        node.test = self.observe(test)
        node.body, node.orelse = self.suite(node.body), self.suite(node.orelse)
        node.body.insert(0, self.marker(node, "branch", {**data, "taken": True, "skip": no}))
        node.orelse.insert(0, self.marker(node, "branch", {**data, "taken": False, "skip": yes}))
        return [begin, node]

    def loop(self, node, is_for):
        key = node.lineno
        data = {"loop": key, "expr": self.label(node.iter if is_for else node.test), "target": self.label(node.target) if is_for else ""}
        if is_for:
            data["simple"] = node.target.id if isinstance(node.target, ast.Name) else ""
            if isinstance(node.target,(ast.Tuple,ast.List)):
                data["bindings"] = list(dict.fromkeys(n.id for n in ast.walk(node.target)
                                         if isinstance(n,ast.Name) and isinstance(n.ctx,ast.Store)))
            if isinstance(node,ast.AsyncFor):
                data["asynchronous"] = True
            node.iter.plv_summarized = True
            iterable = self.visit(node.iter)
            node.iter = self.probe(node.iter, "loop_start", {**data,"origin":getattr(node.iter,"plv_site",None)}, iterable)
            node.target = self.visit(node.target)
        else:
            test = node.test
            data.update(self.condition(test))
            begin = self.probe(test, "while_check", {"loop":key})
            # The marker always returns None. Keep the original test in jump context
            # so user-defined __bool__ is called only by Python's own loop test.
            node.test = ast.copy_location(ast.IfExp(begin, ast.Constant(False), self.observe(test)), test)
        self.loops.append(key)
        node.body = self.suite(node.body)
        self.loops.pop()
        node.orelse = self.suite(node.orelse)
        node.body.insert(0, self.marker(node, "iteration", data))
        node.orelse.insert(0, self.marker(node, "loop_end", {**data, "reason": "exhausted" if is_for else "false"}))
        prefix = [] if is_for else [self.marker(node, "loop_start", data)]
        return [*prefix, node, self.marker(node, "loop_exit", data)]

    def suite(self, nodes):
        result = []
        for item in nodes:
            transformed = self.visit(item)
            result.extend(transformed if isinstance(transformed, list) else [transformed])
        return result

    def visit_For(self, node): return self.loop(node, True)
    visit_AsyncFor = visit_For
    def visit_While(self, node): return self.loop(node, False)

    def jump(self, node):
        if self.loops:
            return [self.marker(node, type(node).__name__.lower(), {"loop": self.loops[-1]}), node]
        return node

    visit_Break = jump
    visit_Continue = jump

    def visit_ClassDef(self, node):
        self.recorder.classes.add((self.filename, node.name, node.lineno))
        return self.generic_visit(node)

    def visit_FunctionDef(self, node):
        # Leave annotations, decorators and defaults as written (including future annotations).
        statements = node.body[1:] if ast.get_docstring(node) is not None else node.body
        first = statements[0] if statements else None
        opening = {}
        if isinstance(first, (ast.If, ast.While)):
            opening = {"action":type(first).__name__, "expression":self.label(first.test)}
        elif isinstance(first, ast.For):
            opening = {"action":"For", "expression":self.label(first.iter), "target":self.label(first.target)}
        elif isinstance(first, ast.Return) and first.value is not None:
            opening = {"action":"Return", "expression":self.label(first.value)}
        outer, self.loops = self.loops, []
        node.body = self.suite(node.body)
        self.loops = outer
        parameters = [arg.arg for arg in (*node.args.posonlyargs, *node.args.args, *node.args.kwonlyargs)]
        if node.args.vararg:
            parameters.append("*" + node.args.vararg.arg)
        if node.args.kwarg:
            parameters.append("**" + node.args.kwarg.arg)
        return [node, self.marker(node, "define", {"name":node.name, "parameters":parameters,
                            "asynchronous":isinstance(node,ast.AsyncFunctionDef), **opening})]

    visit_AsyncFunctionDef = visit_FunctionDef
    def imported(self, node):
        if isinstance(node, ast.ImportFrom) and node.module == "__future__":
            return node
        data = {"expr":self.label(node)}
        if getattr(node,"is_lazy",False):
            data["lazy"] = True
        return [node, self.marker(node, "import", data)]

    visit_Import = imported
    visit_ImportFrom = imported

    def visit_TryStar(self, node):
        for handler in node.handlers:
            handler.plv_group_part = True
        return self.generic_visit(node)

    def visit_ExceptHandler(self, node):
        label = self.label(node.type) if node.type else ""
        self.generic_visit(node)
        node.body.insert(0, self.marker(node, "handled", {"expr":label,"groupPart":getattr(node,"plv_group_part",False), "enclosing":self.loops.copy()}))
        return node

    def assignment(self, node, targets, kind="assign", **origin):
        names = [item.id for target in targets for item in ast.walk(target)
                 if isinstance(item, ast.Name) and isinstance(item.ctx, (ast.Store, ast.Del))]
        labels = [self.label(t) for t in targets]
        data = {"names":names, "expr":", ".join(labels), **origin}
        if kind != "assign":
            return [node, self.marker(node, kind, data)]
        statement = len(self.recorder.sites)
        begin = self.marker(node, "statement_begin", {"statement":statement})
        return [begin, node, self.marker(node, kind, {**data, "statement":statement})]

    def assign_value(self, node, targets):
        rhs = node.value
        data = {"rhs":self.label(rhs), "rhsKind":type(rhs).__name__}
        if isinstance(node, ast.AugAssign):
            data["op"] = type(node.op).__name__
        rhs.plv_summarized = not isinstance(node, ast.AugAssign)
        rhs.plv_inside = isinstance(node, (ast.Assign, ast.AnnAssign)) and len(targets)==1 and isinstance(targets[0], ast.Name)
        if rhs.plv_inside and isinstance(rhs,(ast.ListComp,ast.SetComp,ast.DictComp)):
            if len(rhs.generators)==1:
                gen = rhs.generators[0]
                if isinstance(gen.target,ast.Name) and len(gen.ifs)==1 and isinstance(gen.ifs[0],ast.Compare) and len(gen.ifs[0].ops)==1:
                    rhs.plv_filter = gen.ifs[0].plv_filter = len(self.recorder.sites)
            # The collection card includes these operations. Keep their events for
            # substeps without turning every len()/conversion into a navigation stop.
            children = [rhs]
            while children:
                child = children.pop()
                if isinstance(child,(ast.Lambda,ast.GeneratorExp)):
                    continue
                if isinstance(child,ast.Call):
                    child.plv_summarized = True
                children.extend(ast.iter_child_nodes(child))
        node.value = self.observe(rhs)
        if isinstance(node, ast.AugAssign) and isinstance(node.target, ast.Name):
            node.value = self.probe(rhs, "augment_rhs", {}, node.value)
        if rhs.plv_summarized:
            data["origin"] = getattr(rhs,"plv_site",None)
        if isinstance(rhs, (ast.List, ast.Dict, ast.Tuple, ast.Set, ast.ListComp, ast.DictComp, ast.SetComp)):
            collection = {"expr":data["rhs"]}
            if isinstance(rhs,(ast.ListComp,ast.SetComp,ast.DictComp)):
                if hasattr(rhs,"plv_filter"):
                    collection["filterSite"] = rhs.plv_filter
                collection["plan"] = [{"target":self.label(g.target), "source":self.label(g.iter),
                                      "filters":[self.label(f) for f in g.ifs], "async":bool(g.is_async)}
                                      for g in rhs.generators]
                if isinstance(rhs,ast.DictComp):
                    if rhs.value is None:
                        collection.update(element="**"+self.label(rhs.key), unpack="mapping")
                    else:
                        collection["element"] = self.label(rhs.key)+" : "+self.label(rhs.value)
                else:
                    collection["element"] = self.label(rhs.elt)
                    if isinstance(rhs.elt,ast.Starred):
                        collection["unpack"] = "items"
            node.value = self.probe(rhs, "collection", collection, node.value)
        # Evaluate assignment targets in Python's original order.
        targets = [self.visit(target) for target in targets]
        if isinstance(node, ast.Assign):
            node.targets = targets
        else:
            node.target = targets[0]
        return self.assignment(node, targets, **data)

    def visit_Assign(self, node):
        return self.assign_value(node, node.targets)

    def visit_AugAssign(self, node):
        return self.assign_value(node, [node.target])

    def visit_Delete(self, node):
        self.generic_visit(node)
        return self.assignment(node, node.targets, "delete")

    def visit_AnnAssign(self, node):
        if node.value is not None:
            return self.assign_value(node, [node.target])
        return node

    def visit_Assert(self, node):
        # Retain Python's assert statement, including the lazy message and
        # conditional jump. Calls inside it still need source positions.
        return self.generic_visit(node)


def token_spans(source):
    spans = {}
    kinds = {tokenize.STRING:"str", tokenize.NUMBER:"number", tokenize.COMMENT:"comment", tokenize.OP:"op"}
    for name in ("FSTRING_START", "FSTRING_MIDDLE", "FSTRING_END"):
        if hasattr(tokenize, name):
            kinds[getattr(tokenize, name)] = "str"
    try:
        for t in tokenize.generate_tokens(io.StringIO(source).readline):
            kind = kinds.get(t.type)
            if t.type == tokenize.NAME:
                kind = "kw" if keyword.iskeyword(t.string) else "builtin" if t.string in builtins.__dict__ else None
            if kind:
                for line in range(t.start[0], t.end[0]+1):
                    spans.setdefault(line, []).append([t.start[1] if line == t.start[0] else 0,
                        t.end[1] if line == t.end[0] else None, kind])
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass
    return spans


class Loader(importlib.machinery.SourceFileLoader):
    def __init__(self, name, path, recorder):
        super().__init__(name, path)
        self.recorder = recorder

    def get_code(self, fullname):
        path = self.path
        with open(path, "rb") as stream:
            raw = stream.read(524289)
        if len(raw) > 524288:
            self.recorder.stop("source_limit")
        encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
        source = raw.decode(encoding)
        r = self.recorder
        digest = hashlib.sha256(raw).digest()
        if path in r.files and r.files[path] != digest:
            r.stop("source_changed")
        first = path not in r.files
        tree = None
        try:
            # Validate unmodified code first (including invalid future imports etc.).
            compile(source, path, "exec", dont_inherit=True)
            # The original compilation above has already issued any syntax warnings.
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", SyntaxWarning)
                tree = ast.parse(source, path)
        finally:
            if first:
                # Syntax errors still need the original source. Optional hints
                # must never prevent an otherwise valid recording from starting.
                message = {"type":"source", "file":path, "source":source, "tokens":token_spans(source)}
                if tree is not None:
                    try:
                        message["logic"] = analyse(tree)
                    except Exception:
                        message["logic"] = {"sites":[], "limited":True}
                r.send(message)
                r.files[path] = digest
        transform = Instrument(source, r)
        transform.filename = path
        # Attach syntax help to original lines. Ambiguous one-line suites share a
        # location, so leave those to the observed expression/statement probes.
        statements = {}
        for node in ast.walk(tree):
            for field, part in ast.iter_fields(node):
                for child in (part if isinstance(part,list) else (part,)):
                    if isinstance(child, (ast.expr,ast.keyword,ast.comprehension,ast.withitem)):
                        transform.parents[child] = (node,field)
            if isinstance(node, ast.stmt):
                statements.setdefault(node.lineno, []).append(node)
        for line, nodes in statements.items():
            n = nodes[0]
            if len(nodes) == 1 and isinstance(n,(ast.With, ast.AsyncWith, ast.Try, ast.TryStar,
                                                ast.Match, ast.Assert, ast.Raise, ast.Pass)):
                expr = (n.items[0].context_expr if isinstance(n,(ast.With,ast.AsyncWith)) else
                        n.test if isinstance(n,ast.Assert) else n.subject if isinstance(n,ast.Match) else None)
                r.line_help[path,line] = {"syntax":type(n).__name__, "expr":transform.label(expr) if expr else ""}
        tree = transform.visit(tree)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", SyntaxWarning)
            return compile(ast.fix_missing_locations(tree), path, "exec", dont_inherit=True)


class ProjectFinder(importlib.abc.MetaPathFinder):
    def __init__(self, root, recorder):
        self.root, self.recorder = Path(root).resolve(), recorder
        self.excluded = {Path(p).resolve() for p in sysconfig.get_paths().values() if p}
        self.excluded.update(Path(p).resolve() for p in (sys.prefix, sys.base_prefix) if p)
        self.excluded = {p for p in self.excluded if p != self.root and p != Path(p.anchor)}

    def find_spec(self, fullname, path, target=None):
        spec = importlib.machinery.PathFinder.find_spec(fullname, path)
        if spec and type(spec.loader) is importlib.machinery.SourceFileLoader:
            source = Path(spec.origin).resolve()
            if source.is_relative_to(self.root) and not any(source.is_relative_to(p) for p in self.excluded) and not {'site-packages','dist-packages'} & set(source.parts):
                spec.loader = Loader(fullname, spec.origin, self.recorder)
                return spec
        return None
