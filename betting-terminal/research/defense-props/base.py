import math
from collections import defaultdict
from edge import lab
H = 1
B = [r for r in lab.board("nba-side") if r["kind"] in ("STL", "BLK", "STOCK") and r["name"]]
def quote(r, h=H):
    q = r["q"].get(h)
    return q if q and 0 < q[0] < q[1] < 1 and round(q[1] - q[0], 4) <= .10 else None
def mid(r, h=H):
    q = quote(r, h)
    return (q[0] + q[1]) / 2 if q else None
def bet(r, side, h=H):
    c = lab.buy(quote(r, h), side)
    return None if c is None else lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], t=r["ticker"], side=side, r=r)
def bets(rows, side, h=H): return [b for b in (bet(r, side, h) for r in rows) if b]
who = lambda r: r["pid"] or r["name"]
P = {(p["id"], p["pid"]): p for p in lab.players() if p["season"] == lab.SEASON}
LAD = defaultdict(dict)                      # (game, player, stat) -> strike -> row
for r in B: LAD[r["id"], who(r), r["kind"]][r["strike"]] = r
MAIN = []                                    # strike nearest 50 cents, 1 hour before
for k, l in LAD.items():
    c = [r for r in l.values() if quote(r)]
    if c: MAIN.append(min(c, key=lambda r: (abs(mid(r) - .5), r["strike"])))
WIN = {}                                     # (game, is home) -> Kalshi's chance of that team, 1 hour before
for r in lab.board("nba"):
    if r["kind"] == "GAME" and quote(r): WIN[r["id"], r["home"]] = mid(r)
def winp(r):
    a, b = WIN.get((r["id"], r["home"])), WIN.get((r["id"], not r["home"]))
    return a if a is not None else None if b is None else 1 - b
# earlier results of each player at each strike
PAST = defaultdict(list)
for r in B:
    if r["won"] in (0, 1): PAST[who(r), r["kind"], r["strike"]].append((r["day"], r["won"]))
def rate(r, least=5):
    v = [w for d, w in PAST[who(r), r["kind"], r["strike"]] if d < r["day"]]
    return sum(v) / len(v) if len(v) >= least else None
def edge_bets(prob, side, gap, rows=B):
    o = []
    for r in rows:
        if not quote(r): continue
        p = prob(r)
        if p is None: continue
        ask = r["q"][H][1] if side == "yes" else 1 - r["q"][H][0]
        if (p if side == "yes" else 1 - p) - ask >= gap - 1e-9:
            b = bet(r, side)
            if b: o.append(b)
    return o
def pmf(gid, w, kind, top=8):
    """Chance of exactly 0,1,2.. from the ladder's middle prices; the strikes nobody lists follow a Poisson curve."""
    m = {int(s + .5): mid(r) for s, r in LAD.get((gid, w, kind), {}).items() if quote(r)}
    if 1 not in m: return None
    lam = -math.log(1 - m[1])
    if 2 in m:                                # mean matching the two best-known strikes
        lam = min((abs(1 - math.exp(-x) - m[1]) + abs(1 - math.exp(-x) * (1 + x) - m[2]), x) for x in [i / 100 for i in range(1, 500)])[1]
    tail = [1.0]; e = math.exp(-lam)
    for k in range(1, top + 1):
        t = 1 - sum(e * lam ** i / math.factorial(i) for i in range(k))
        tail.append(min(tail[-1], m.get(k, t)))
    return [tail[i] - tail[i + 1] for i in range(top)] + [tail[top]]
def apart(r):
    if r["kind"] != "STOCK": return None
    s, b = pmf(r["id"], who(r), "STL"), pmf(r["id"], who(r), "BLK")
    if not s or not b: return None
    k = int(r["strike"] + .5)
    return 1 - sum(x * y for i, x in enumerate(s) for j, y in enumerate(b) if i + j < k)
def fee_gap(side):
    o = []
    for r in B:
        f = apart(r) if quote(r) else None
        if f is None: continue
        b = bet(r, side)
        if b and b["cost"] < (f if side == "yes" else 1 - f): o.append(b)
    return o
S = {"STL": "steals", "BLK": "blocks", "STOCK": "steals+blocks"}
def listed():
    v = {}
    for k, n in S.items(): v["1 over " + n] = bets([r for r in MAIN if r["kind"] == k], "yes")
    for k, n in S.items(): v["2 under " + n] = bets([r for r in MAIN if r["kind"] == k], "no")
    long = [r for r in B if quote(r) and .03 <= r["q"][H][1] <= .15]
    v["3 long yes"], v["4 long no"] = bets(long, "yes"), bets(long, "no")
    v["5 one plus"] = bets([r for r in B if r["strike"] == .5 and quote(r) and .5 <= r["q"][H][1] <= .8], "yes")
    st = [(r, winp(r)) for r in MAIN if r["kind"] == "STL"]
    v["6a opp dog"] = bets([r for r, p in st if p is not None and p >= .8], "yes")
    v["6b opp fav"] = bets([r for r, p in st if p is not None and p <= .2], "yes")
    g = lambda r: (p := P.get((r["id"], r["pid"]))) and p["proj"]["AST"] >= p["proj"]["REB"]
    v["7 guards blk under"] = bets([r for r in MAIN if r["kind"] == "BLK" and g(r)], "no")
    v["8a rate over"], v["8b rate under"] = edge_bets(rate, "yes", .05), edge_bets(rate, "no", .05)
    v["9a buy stock"], v["9b sell stock"] = fee_gap("yes"), fee_gap("no")
    return v
