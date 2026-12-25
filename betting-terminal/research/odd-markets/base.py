import re
from collections import Counter, defaultdict
from edge import lab
from edge.pricing import unit_fee
H = 1
SKIP = Counter()
def ok(r, h=H):
    q = r["q"][h]
    return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1000001
def mid(r, h=H): return sum(r["q"][h]) / 2
def suf(r): return r["ticker"].split("-")[-1][3:]
SIDE = defaultdict(lambda: defaultdict(list))
for r in lab.board("nba-side"):
    if r["kind"] in ("PTSLEADER", "OT", "RACE", "WINMARGIN"): SIDE[r["kind"]][r["id"]].append(r)
GAME, SPR = defaultdict(dict), defaultdict(dict)
for r in lab.board("nba"):
    if r["kind"] == "GAME": GAME[r["id"]][r["home"]] = r
    if r["kind"] == "SPREAD": SPR[r["id"]][r["home"], r["strike"]] = r
def favorite(g, h=H):                    # True = home team, from the win price at that moment
    x = GAME.get(g, {})
    for s in (True, False):
        if s in x and x[s]["q"][h] and 0 < x[s]["q"][h][0]:
            m = mid(x[s], h)
            return None if abs(m - .5) < 1e-9 else (s if m > .5 else not s)
FAV = {g: favorite(g) for g in SIDE["OT"]}
def B(r, side="yes", h=H):
    if not ok(r, h): SKIP[r["kind"]] += 1; return None
    c = lab.buy(r["q"][h], side)
    return c and lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], t=r["ticker"], q=r["q"][h], side=side)
def bets(rows, side="yes", h=H): return [b for b in (B(r, side, h) for r in rows) if b]
def rows(kind): return [r for v in SIDE[kind].values() for r in v]
LEAD = rows("PTSLEADER")                 # players who tie for most points each get paid a share, so `won` can be .5 or .33
