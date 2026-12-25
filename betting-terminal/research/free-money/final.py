"""Packages of Kalshi bets where at least one leg must pay $1, bought for under $1 fees included.
One bet = the cheapest such package per ladder (or game) at each snapshot. `won` is capped at $1, the guaranteed part."""
import json, sys
from collections import defaultdict
from statistics import median
from edge import lab
H = lab.HOURS

def leg(r, h, side):
    q = r["q"].get(h)
    if not q or q[1] - q[0] > .1001: return None
    c = lab.buy(q, side)
    return None if c is None else (c, r, side)

def rungs(rows, h, side):
    return sorted(((r["strike"], x) for r in rows if (x := leg(r, h, side))), key=lambda t: t[0])

def two(yes, no, need):
    """cheapest YES a + NO b over pairs with need(a, b) true"""
    best = None
    for a, x in yes:
        for b, y in no:
            if need(a, b) and x[1] is not y[1] and (best is None or x[0] + y[0] < best[0]): best = (x[0] + y[0], [x, y])
    return best

def tail(rows, up):
    """lookup: cheapest leg with strike >= k (up) or <= k"""
    def f(k):
        v = [x for s, x in rows if (s >= k if up else s <= k)]
        return min(v, key=lambda x: x[0]) if v else None
    memo = {}
    def g(k):
        if k not in memo: memo[k] = f(k)
        return memo[k]
    return g

def three(A, B, C, key):
    best = None
    for a, x in A:
        for b, y in B:
            z = C(key(a, b))
            if z and (best is None or x[0] + y[0] + z[0] < best[0]): best = (x[0] + y[0] + z[0], [x, y, z])
    return best

def low(*xs):
    xs = [x for x in xs if x]
    return min(xs, key=lambda x: x[0]) if xs else None

def scan(lg):
    G = defaultdict(lambda: defaultdict(list)); P = defaultdict(lambda: defaultdict(list))
    for r in lab.board(lg):
        if r["kind"] in ("PTS", "REB", "AST", "3PT", "PRA"): P[r["id"], r["home"], r["name"]][r["kind"]].append(r)
        else: G[r["id"]][r["kind"], r["home"]].append(r)
    found = defaultdict(list)                       # theory -> every checked (group, h, cost, legs)
    def put(t, grp, h, b):
        if b: found[t].append((grp, h, b[0], b[1]))
    for gid, m in G.items():
        for h in H:
            Y = {k: rungs(v, h, "yes") for k, v in m.items() if k[0] != "GAME"}; N = {k: rungs(v, h, "no") for k, v in m.items() if k[0] != "GAME"}
            gy = {k: next((x for r in m.get(("GAME", k), []) if (x := leg(r, h, "yes"))), None) for k in (True, False)}
            gn = {k: next((x for r in m.get(("GAME", k), []) if (x := leg(r, h, "no"))), None) for k in (True, False)}
            y = lambda *k: Y.get(k, []); n = lambda *k: N.get(k, [])
            if gy[True] and gy[False]: put("1", gid, h, (gy[True][0] + gy[False][0], [gy[True], gy[False]]))
            up = lambda a, b: b > a
            put("2", gid, h, two(y("TOTAL", None), n("TOTAL", None), up))
            for s in (True, False):
                put("3s", (gid, s), h, two(y("SPREAD", s), n("SPREAD", s), up))
                put("3t", (gid, s), h, two(y("TEAMTOTAL", s), n("TEAMTOTAL", s), up))
                if gy[s] and n("SPREAD", s):
                    z = min((x for _, x in n("SPREAD", s)), key=lambda x: x[0]); put("4", (gid, s), h, (gy[s][0] + z[0], [gy[s], z]))
            a, b = n("SPREAD", True), n("SPREAD", False)
            if a and b:
                x, z = min((q for _, q in a), key=lambda q: q[0]), min((q for _, q in b), key=lambda q: q[0]); put("5", gid, h, (x[0] + z[0], [x, z]))
            th, ta = ("TEAMTOTAL", True), ("TEAMTOTAL", False)
            put("6", gid, h, low(three(y(*th), y(*ta), tail(n("TOTAL", None), True), lambda a, b: a + b - .5),
                                 three(n(*th), n(*ta), tail(y("TOTAL", None), False), lambda a, b: a + b + .5)))
            for s in (True, False):
                me, op, sp = ("TEAMTOTAL", s), ("TEAMTOTAL", not s), ("SPREAD", s)
                put("7", (gid, s), h, low(three(n(*me), y(*sp), tail(y(*op), False), lambda a, k: a - k + .5),
                                          three(y(*me), n(*sp), tail(n(*op), True), lambda a, k: a - k - .5)))
    for key, m in P.items():
        for h in H:
            Y = {k: rungs(v, h, "yes") for k, v in m.items()}; N = {k: rungs(v, h, "no") for k, v in m.items()}
            for k in m: put("3p", key + (k,), h, two(Y[k], N[k], lambda a, b: b > a))
            tt = G[key[0]].get(("TEAMTOTAL", key[1]), [])
            put("8", key, h, low(*[two(Y.get("PRA", []), N.get(k, []), lambda a, b: b >= a) for k in ("PTS", "REB", "AST")],
                                 two(Y.get("PTS", []), N.get("3PT", []), lambda a, b: a < 3 * (b + .5)),
                                 two(rungs(tt, h, "yes"), N.get("PTS", []), lambda a, b: b >= a)))
    return found

ALL = {lg: scan(lg) for lg in ("nba", "cfb")}

def mk(f, h, legs, c):
    r = legs[0][1]
    return lab.bet(r["day"], r["id"], c, min(1, sum(x[1]["won"] if x[2] == "yes" else 1 - x[1]["won"] for x in legs)), h=h, legs=legs)

NAMES = [("1", "Both teams to win for under $1 together"), ("2", "Over a low total plus under a higher one for under $1"),
         ("3s", "Same team, two spreads, for under $1"), ("3p", "Same player, two numbers, for under $1"), ("4", "Team wins cheaper than the same team winning by 2+"),
         ("5", "Fade both spreads in one game for under $1"), ("6", "Two team totals against the game total for under $1"),
         ("3t", "Same team total, two numbers, for under $1"), ("7", "Team totals against the spread for under $1"), ("8", "Player's points against his threes, combined stats or team total")]
OUT = []
for t, name in NAMES:                                # both sports together, split by day at the NBA board's cutoff
    rows = [r for lg in ("nba", "cfb") for r in ALL[lg].get(t, [])]
    bets = [mk(t, h, legs, c) for _, h, c, legs in rows if c < 1 - 1e-9]
    OUT.append(dict(name=name, **{k: v for k, v in lab.score(bets).items() if k != "cut"}))
    if "-v" in sys.argv:
        for lg in ("nba", "cfb"):
            v = ALL[lg].get(t)
            if v: print(lg, name, "checked", len(v), "under $1:", sum(r[2] < 1 - 1e-9 for r in v), "typical cheapest", round(median(r[2] for r in v), 4), "lowest ever", round(min(r[2] for r in v), 4))
print(json.dumps(OUT))
