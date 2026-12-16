"""Read the untouched syntax tree. No source evaluation or user-object access.

Each candidate gives the webview just enough structure to check actual events.
A candidate is *not* a diagnosis. Missing evidence should normally suppress it.
"""
import ast
import json

FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
SCOPES = (*FUNCTIONS, ast.ClassDef, ast.Lambda)
LOOPS = (ast.For, ast.While, ast.AsyncFor)
EXIT = (ast.Return, ast.Raise, ast.Break, ast.Continue)
LIMITED = {"sites": [], "limited": True}
MISSING = object()


def name(node):
    return node.id if isinstance(node, ast.Name) else None


def target(stmt):
    if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1:
        return name(stmt.targets[0])
    if isinstance(stmt, ast.AnnAssign) and stmt.value is not None:
        return name(stmt.target)
    return None


def constant(node):
    """Only simple literal values. Never call eval or expand containers."""
    if isinstance(node, ast.Constant):
        v = node.value
        if type(v) is str and len(v) <= 64 or type(v) in (bool, type(None)) or type(v) is int and v.bit_length() <= 50:
            return v
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)) and isinstance(node.operand, ast.Constant):
        v = node.operand.value
        if type(v) is int and v.bit_length() <= 50:
            return -v if isinstance(node.op, ast.USub) else v
    return MISSING


def comparison(test):
    if not isinstance(test, ast.Compare) or len(test.ops) != 1:
        return None
    left, right = test.left, test.comparators[0]
    op = type(test.ops[0]).__name__
    if not name(left) and name(right):
        left, right = right, left
        op = {"Lt": "Gt", "Gt": "Lt", "LtE": "GtE", "GtE": "LtE"}.get(op, op)
    value = constant(right)
    if name(left) and op in {"Eq","NotEq","Lt","Gt","LtE","GtE"} and type(value) in (int, str):
        return name(left), op, value
    return None


def covers(first, second):
    """Does passing the second test imply passing the first? Real-number bounds, not integer gaps."""
    if not first or not second or first[0] != second[0] or type(first[2]) is not type(second[2]):
        return False
    _, a, x = first
    _, b, y = second
    if first == second:
        return True
    if b == "Eq":
        return {"Eq":y == x, "NotEq":y != x, "Lt":y < x, "Gt":y > x,
                "LtE":y <= x, "GtE":y >= x}[a]
    if a in ("Lt", "LtE") and b in ("Lt", "LtE"):
        return x > y or x == y and (a == "LtE" or b == "Lt")
    if a in ("Gt", "GtE") and b in ("Gt", "GtE"):
        return x < y or x == y and (a == "GtE" or b == "Gt")
    return False


def inverse(test):
    return test[0], {"Eq":"NotEq","NotEq":"Eq","Lt":"GtE","Gt":"LtE","LtE":"Gt","GtE":"Lt"}[test[1]], test[2]


def input_call(value):
    # Confirmation of the real input() and conversions happens in the trace.
    for _ in range(6):
        if not isinstance(value, ast.Call):
            break
        if name(value.func) == "input":
            return value
        if name(value.func) in ("int","float","str","bool") and value.args:
            value = value.args[0]
        elif isinstance(value.func, ast.Attribute) and value.func.attr in ("strip","lower","upper","lstrip","rstrip"):
            value = value.func.value
        else:
            break
    return None


def plain_statements(block):
    """Descend into branches, never into nested loops, definitions or comprehensions."""
    for stmt in block:
        yield stmt
        if isinstance(stmt, ast.If):
            yield from plain_statements(stmt.body)
            yield from plain_statements(stmt.orelse)


class Review:
    def __init__(self):
        self.parents = {}
        self.scope = {}
        self.location = {}
        self.uses = {}
        self.escapes = {}
        self.last_read = {}
        self.line_count = {}
        self.dynamic = set()
        self.returns = {}
        self.predicates = {}
        self.sites = []
        self.remaining = 48 * 1024
        self.limited = False

    def add(self, node, rule, **fields):
        if self.limited:
            return
        if any(isinstance(v, str) and len(v) > 160 for v in fields.values()):
            return
        site = {"rule":rule, "line":node.lineno, **fields}
        if isinstance(node,ast.Expr) and rule in {"unused-compare","unused-builtin","unused-method","unused-math","recursive","unused-test"}:
            expr = node.value
            site["line"] = expr.lineno
            if expr.lineno == expr.end_lineno:
                site["span"] = [expr.col_offset, expr.end_col_offset]
            elif self.line_count.get(expr.lineno, 0) > 1:
                return
        size = len(json.dumps(site, ensure_ascii=True)) + 1
        if len(self.sites) >= 240 or size > self.remaining:
            self.limited = True
        else:
            self.remaining -= size
            self.sites.append(site)

    def index(self, tree):
        todo = [(tree, tree)]
        while todo:
            child, owner = todo.pop()
            if isinstance(child, (ast.operator, ast.unaryop, ast.cmpop, ast.boolop, ast.expr_context)):
                continue
            if len(self.scope) >= 40000:
                return False
            self.scope[child] = owner
            if isinstance(child, ast.Name) and isinstance(child.ctx, (ast.Load, ast.Del)):
                self.uses.setdefault(owner, set()).add(child.id)
                self.last_read[owner, child.id] = max(child.lineno, self.last_read.get((owner,child.id),0))
            if isinstance(child, ast.AugAssign) and name(child.target):
                self.uses.setdefault(owner, set()).add(child.target.id)
            if isinstance(child, (ast.Global, ast.Nonlocal)):
                self.uses.setdefault(owner, set()).update(child.names)
                self.escapes.setdefault(owner, set()).update(child.names)
            if isinstance(child, ast.Call) and name(child.func) in {"locals","vars","eval","exec","globals"}:
                self.dynamic.add(owner)
            if isinstance(child, ast.Return):
                self.returns.setdefault(owner, []).append(child)
            for attr, value in ast.iter_fields(child):
                subowner = child if isinstance(child, SCOPES) and attr == "body" else owner
                items = value if isinstance(value, list) else [value]
                for n, node in enumerate(items):
                    if isinstance(node, ast.AST):
                        self.parents[node] = child
                        if isinstance(node, ast.stmt):
                            self.location[node] = (items, n)
                            self.line_count[node.lineno] = self.line_count.get(node.lineno,0)+1
                        todo.append((node, subowner))
        # A load in a nested function may read a closure variable. Be conservative.
        for child in reversed(self.scope):
            if isinstance(child, SCOPES):
                parent = self.scope[child]
                self.uses.setdefault(parent, set()).update(self.uses.get(child, ()))
                self.escapes.setdefault(parent, set()).update(self.uses.get(child, ()))
                if child in self.dynamic:
                    self.dynamic.add(parent)
                # Only small checks with no explicit action besides returning a
                # value qualify. Calling a function for an effect is legitimate.
                if (isinstance(child, ast.FunctionDef) and not child.decorator_list and child in self.returns
                        and all(isinstance(n, (ast.If,ast.Return)) for n in child.body)
                        and all(not isinstance(n, (ast.Call,ast.NamedExpr,ast.Yield,ast.YieldFrom))
                                and (not isinstance(n,ast.stmt) or isinstance(n,(ast.If,ast.Return)))
                                for s in child.body for n in ast.walk(s))):
                    self.predicates[child.name] = child.lineno
        return True

    def following(self, stmt):
        group, n = self.location[stmt]
        return group[n+1] if n+1 < len(group) else None

    def assignment(self, node, key):
        owner, rhs = self.scope[node], node.value
        following = self.following(node)
        if key.startswith("_") or owner in self.dynamic or not isinstance(owner, (ast.Module, *FUNCTIONS)):
            return
        question = input_call(rhs)
        if question and key not in self.escapes.get(owner, ()):
            fields = {"var":key, "question":question.lineno}
            # Give a concrete retry example only for the simple, terminal branch
            # of a one-parameter function that actually tests this parameter.
            parent = self.parents[node]
            if (isinstance(owner, ast.FunctionDef) and isinstance(parent, ast.If) and
                    parent is owner.body[-1] and following is None and not owner.decorator_list):
                args = owner.args
                params = args.posonlyargs + args.args
                if (len(params) == 1 and owner.name not in (key,params[0].arg) and
                        not (args.vararg or args.kwonlyargs or args.kwarg) and
                        any(name(v) == params[0].arg for v in ast.walk(parent.test))):
                    fields.update(guard=parent.lineno, param=params[0].arg, fn=owner.name, definition=owner.lineno)
                    if any(r.value is not None and constant(r.value) is not None for r in self.returns.get(owner,())):
                        fields["result"] = True
            # The old parameter may have been read in the guard, but a new
            # assignment at the very end cannot flow back into that guard.
            if "guard" in fields or key not in self.uses.get(owner, ()):
                self.add(node, "answer", **fields)
        if target(following) == key and (question or constant(rhs) is not MISSING):
            # Two explicit writes without an intervening read; do not infer
            # anything about the effects of arbitrary calls on the right.
            later = following.value
            if constant(later) is not MISSING or (input_call(later) and not any(name(v)==key for v in ast.walk(later))):
                self.add(node, "overwrite", var=key, second=following.lineno)
        if isinstance(rhs, ast.BinOp) and isinstance(rhs.op, ast.Mult):
            seq = rhs.left if isinstance(rhs.left, ast.List) else rhs.right
            if isinstance(seq, ast.List) and len(seq.elts)==1:
                self.add(node, "shared", var=key)
        if isinstance(rhs, ast.Dict):
            seen = {}
            for k in rhs.keys:
                val = constant(k)
                if val is MISSING:
                    continue
                if val in seen:
                    self.add(node, "duplicate-key", var=key, first=seen[val], second=k.lineno)
                    break
                seen[val] = k.lineno

    def condition(self, node):
        test = node.test
        single = comparison(test)
        if isinstance(node, ast.If):
            parent = self.parents[node]
            is_child = isinstance(parent, ast.If) and parent.orelse == [node]
            if single and not is_child:
                # A menu-like fall-through is relevant only after a real input,
                # with no fallback and no further action in this scope.
                chain, last = [], node
                for _ in range(32):
                    cond = comparison(last.test)
                    if not cond or cond[0]!=single[0] or cond[1]!="Eq":
                        break
                    chain.append(last.lineno)
                    if not last.orelse:
                        if self.following(node) is None and self.parents[node] is self.scope[node]:
                            self.add(node, "no-choice", var=single[0], checks=chain)
                        break
                    if len(last.orelse)!=1 or not isinstance(last.orelse[0],ast.If):
                        break
                    last = last.orelse[0]
            if single and len(node.orelse)==1 and isinstance(node.orelse[0],ast.If):
                alt = node.orelse[0]
                if covers(single, comparison(alt.test)):
                    self.add(node, "shadow", var=single[0], second=alt.lineno, domain=type(single[2]).__name__)
            after = self.following(node)
            if single and not node.orelse and isinstance(after,ast.If) and after.orelse:
                other = comparison(after.test)
                if (other and single[0] == other[0] and single[1] == other[1] == "Eq" and single[2] != other[2]
                        and all(isinstance(s, ast.Expr) for s in node.body)):
                    self.add(node,"separate",var=single[0],second=after.lineno,alternative=after.orelse[0].lineno)
            if isinstance(test,ast.Compare) and len(test.ops)==1 and isinstance(test.ops[0],(ast.NotIn,ast.In)):
                item, collection = name(test.left), name(test.comparators[0])
                yes = isinstance(test.ops[0],ast.NotIn)
                suite = node.body if yes else node.orelse
                if item and collection and suite:
                    stmt = suite[0]
                    call = stmt.value if isinstance(stmt,(ast.Expr,ast.Assign,ast.AnnAssign,ast.Return)) else None
                    if (isinstance(call,ast.Call) and isinstance(call.func,ast.Attribute)
                            and call.func.attr in {"index","remove"} and len(call.args)==1 and name(call.args[0])==item):
                        other = name(call.func.value)
                        if other and other!=collection:
                            self.add(node,"membership",var=item,source=collection,other=other,
                                     method=call.func.attr,second=call.lineno,taken=yes)
        if name(test):
            self.add(node,"callable-test",var=test.id)
        if isinstance(test, ast.Attribute) and name(test.value):
            self.add(node,"method-test",var=name(test.value),method=test.attr)
        if isinstance(test, ast.BoolOp) and len(test.values)>=2:
            a, b = test.values[:2]
            first, second = comparison(a), comparison(b)
            union = isinstance(test.op, ast.Or)
            if first and first[1] in ("Eq","NotEq") and constant(b) is not MISSING:
                v = constant(b)
                if type(v) in (str,int) and bool(v)==union:
                    self.add(node,"literal-condition",var=first[0],op="or" if union else "and",value=repr(v),relation=first[1])
            elif first and second and (covers(first, inverse(second)) if union else covers(inverse(first), second)):
                self.add(node,"opposites",var=first[0],op="or" if union else "and",domain=type(first[2]).__name__)
        if isinstance(test, ast.Compare) and len(test.ops)==2 and name(test.comparators[0]):
            left = comparison(ast.Compare(test.left, [test.ops[0]], [test.comparators[0]]))
            right = comparison(ast.Compare(test.comparators[0], [test.ops[1]], [test.comparators[1]]))
            if left and right and covers(inverse(left),right):
                self.add(node,"opposites",var=left[0],op="chain",domain=type(left[2]).__name__)
        if isinstance(test,ast.Call) and isinstance(test.func,ast.Attribute) and test.func.attr=="find":
            self.add(node,"find",call=test.lineno)
        if isinstance(test,ast.Call) and name(test.func)=="input":
            self.add(node,"text-test",call=test.lineno)

    def loop(self, node):
        first = node.body[0]
        if isinstance(node, ast.For):
            key, seq = name(node.target), name(node.iter)
            if key and seq:
                for stmt in plain_statements(node.body):
                    method = stmt.value if isinstance(stmt, ast.Expr) else None
                    if (isinstance(method, ast.Call) and isinstance(method.func,ast.Attribute)
                            and name(method.func.value) and method.func.attr in ("remove","pop","clear","append","extend","insert")):
                        self.add(node, "mutating-loop", var=seq, second=stmt.lineno, method=method.func.attr,
                                 receiver=name(method.func.value))
                    if (isinstance(stmt,ast.Delete) and len(stmt.targets)==1 and
                            isinstance(stmt.targets[0],ast.Subscript) and name(stmt.targets[0].value)==seq):
                        self.add(node,"mutating-loop",var=seq,second=stmt.lineno,method="del")
                        break
            if key and isinstance(node.body[-1],ast.AugAssign) and name(node.body[-1].target)==key:
                self.add(node,"loop-target",var=key,second=node.body[-1].lineno)
            if key and isinstance(node.iter, ast.Call) and name(node.iter.func)=="range" and len(node.iter.args)==1:
                arg=node.iter.args[0]
                if (isinstance(arg,ast.BinOp) and isinstance(arg.op,ast.Sub) and constant(arg.right)==1
                        and isinstance(arg.left,ast.Call) and name(arg.left.func)=="len" and len(arg.left.args)==1):
                    seq=name(arg.left.args[0])
                    # Ignore adjacent pair idioms (a[i], a[i+1]) and arbitrary indexing.
                    accesses=[v.slice for s in node.body for v in ast.walk(s) if isinstance(v,ast.Subscript) and name(v.value)==seq]
                    if seq and accesses and all(name(v)==key for v in accesses):
                        self.add(node,"short-range",var=seq,index=key)
            last=node.body[-1]
            if isinstance(last,ast.Return):
                self.add(last,"early-return",loop=node.lineno)
            elif (isinstance(last, ast.If) and isinstance(last.body[-1],ast.Return) and last.orelse and
                  isinstance(last.orelse[-1], ast.Return)):
                # A paired decision returns on both paths. A single conditional
                # return is often an intentional search and is left alone.
                for side in (last.orelse[-1],last.body[-1]):
                    self.add(side,"early-return",loop=node.lineno)
            elif isinstance(last,ast.Break):
                self.add(last,"early-break",loop=node.lineno)
        if isinstance(node,ast.While):
            test=comparison(node.test)
            if test and type(test[2]) is int:
                self.add(node,"while-still",var=test[0])
        key=target(first)
        if key and (constant(first.value)==0 or isinstance(first.value,ast.List) and not first.value.elts):
            if self.last_read.get((self.scope[node],key),0)>node.end_lineno and self.following(node):
                for stmt in plain_statements(node.body[1:]):
                    call = stmt.value if isinstance(stmt,ast.Expr) else None
                    if ((isinstance(stmt,ast.AugAssign) and name(stmt.target)==key) or
                        (isinstance(call,ast.Call) and isinstance(call.func,ast.Attribute)
                            and name(call.func.value)==key and call.func.attr in ("append","extend")) or
                        (target(stmt)==key and isinstance(stmt.value,ast.BinOp) and name(stmt.value.left)==key)):
                        self.add(first,"reset-loop",var=key,loop=node.lineno,second=stmt.lineno)
                        break
        for stmt in plain_statements(node.body):
            if (target(stmt) and isinstance(stmt.value,ast.UnaryOp) and isinstance(stmt.value.op,ast.UAdd)
                    and type(constant(stmt.value)) is int):
                self.add(stmt,"plus-assign",var=target(stmt),loop=node.lineno)

    def inspect(self, node):
        if isinstance(node, FUNCTIONS):
            returns = self.returns.get(node,[])
            optional = any(r.value is None or constant(r.value) is None for r in returns)
            self.add(node,"function",fn=node.name,returns=None if optional else bool(returns),
                     first=min([node.lineno]+[d.lineno for d in node.decorator_list]))
        elif (isinstance(node, ast.Match) and name(node.subject) and
              self.following(node) is None and self.parents[node] is self.scope[node]):
            patterns = [c.pattern for c in node.cases]
            integer_only = all(isinstance(p,ast.MatchValue) and type(constant(p.value)) is int for p in patterns)
            self.add(node,"match-none",var=node.subject.id,integer=integer_only)
        elif isinstance(node, ast.Expr):
            val = node.value
            if isinstance(val,ast.Compare) and len(val.ops)==1 and isinstance(val.ops[0],ast.Eq) and name(val.left):
                self.add(node,"unused-compare",var=name(val.left))
            elif isinstance(val,ast.BinOp) and name(val.left) and isinstance(val.op,(ast.Add,ast.Sub,ast.Mult,ast.Div)):
                self.add(node,"unused-math",var=name(val.left),op=type(val.op).__name__)
            elif name(val) and self.line_count[node.lineno]==1:
                self.add(node,"no-call",var=val.id)
            elif isinstance(val,ast.Attribute) and name(val.value) and self.line_count[node.lineno]==1:
                self.add(node,"method-no-call",var=name(val.value),method=val.attr)
            elif isinstance(val,ast.Call):
                owner=self.scope[node]
                if isinstance(owner,ast.FunctionDef) and name(val.func)==owner.name and self.following(node) is None:
                    self.add(node,"recursive",fn=owner.name,definition=owner.lineno)
                elif name(val.func) in self.predicates:
                    self.add(node,"unused-test",fn=val.func.id,definition=self.predicates[val.func.id])
                elif name(val.func) in ("sorted","len","abs","round","sum","min","max","list","tuple","set"):
                    self.add(node,"unused-builtin",fn=val.func.id)
                elif isinstance(val.func,ast.Attribute):
                    self.add(node,"unused-method",method=val.func.attr)
        elif isinstance(node, (ast.Assign,ast.AnnAssign)) and target(node):
            self.assignment(node,target(node))
        elif isinstance(node, ast.ExceptHandler) and len(node.body)==1 and isinstance(node.body[0],ast.Pass):
            caught=node.type.elts if isinstance(node.type,ast.Tuple) else [node.type]
            if not all(name(exc) in {"StopIteration","StopAsyncIteration","GeneratorExit"} for exc in caught):
                self.add(node,"silent",second=node.body[0].lineno)
        elif isinstance(node,(ast.Try,ast.TryStar)) and node.finalbody:
            # Only direct return statements with an observed value are candidates.
            second = node.finalbody[-1]
            if isinstance(second,ast.Return) and second.value is not None:
                for possible in plain_statements(node.body):
                    if isinstance(possible,ast.Return) and possible.value is not None:
                        self.add(second.value, "finally-return", first=possible.value.lineno, second=second.value.lineno)
        if isinstance(node,(ast.If,ast.While)):
            self.condition(node)
        if isinstance(node, LOOPS):
            self.loop(node)
        if isinstance(node, EXIT):
            nxt = self.following(node)
            if nxt and node.end_lineno<nxt.lineno:
                self.add(node,"dead",second=nxt.lineno,op=type(node).__name__.lower())

    def review(self, tree):
        if not self.index(tree):
            return LIMITED
        for node in sorted(self.location, key=lambda n:n.lineno):
            self.inspect(node)
            if self.limited:
                break
        for node in self.scope:
            if isinstance(node,ast.ExceptHandler):
                self.inspect(node)
        return {"sites":self.sites,"limited":self.limited}


def analyse(tree):
    return Review().review(tree)
