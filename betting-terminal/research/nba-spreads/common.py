import sys
from edge import lab
C = 110 / 210
# five games list a spread that points the opposite way from the moneyline: dropped. One has no spread.
G = [g for g in lab.games() if g["spread"] is not None and not (g["spread"] > 1.5 and g["p"] > .53) and not (g["spread"] < -1.5 and g["p"] < .47)]
BY = {}
hist = {}
SIDES = []          # one row per team per game, with that team's spread and its earlier spread results this season
for g in sorted(G, key=lambda x: x["start"]):
    m = {}
    for s, o, k in (("home", "away", 1), ("away", "home", -1)):
        h = hist.setdefault((g["season"], g[s]), [])
        m[s] = dict(g=g, id=g["id"], day=g["day"], home=s == "home", line=k * g["spread"], margin=k * g["margin"], ats=list(h), last=g[s + "_last"], po=g["playoffs"], neutral=g["neutral"])
    m["home"]["opp"], m["away"]["opp"] = m["away"], m["home"]
    for s in m:
        SIDES.append(m[s]); r = m[s]["margin"] + m[s]["line"]
        hist[(g["season"], g[s])].append((r > 0) - (r < 0))
def ats(rule):
    """-110 bet on every team-side that fits. Pushes dropped; if both sides of a game fit, no bet."""
    fit = [r for r in SIDES if rule(r)]
    ids = {}
    for r in fit: ids[r["id"]] = ids.get(r["id"], 0) + 1
    return [lab.bet(r["day"], r["id"], C, r["margin"] + r["line"] > 0) for r in fit if ids[r["id"]] == 1 and r["margin"] + r["line"] != 0]
def four(r, v): return len(r["ats"]) >= 4 and all(x == v for x in r["ats"][-4:])
B = lab.board("nba")
def ok(q): return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .10 + 1e-9
MID = {(b["id"], b["home"]): sum(b["q"][1]) / 2 for b in B if b["kind"] == "GAME" and ok(b["q"][1])}
def ladder(rule, side="yes"):
    out = []
    for b in B:
        if b["kind"] == "SPREAD" and ok(b["q"][1]) and (b["id"], b["home"]) in MID and rule(b, MID[b["id"], b["home"]]):
            c = lab.buy(b["q"][1], side)
            if c: out.append(lab.bet(b["day"], b["id"], c, b["won"] if side == "yes" else 1 - b["won"]))
    return out
LISTED = [
 ("Every underdog against the spread", ats(lambda r: r["line"] > 0), "seasons"),
 ("Home underdogs", ats(lambda r: r["line"] > 0 and r["home"]), "seasons"),
 ("Underdogs getting 10 or more points", ats(lambda r: r["line"] >= 10), "seasons"),
 ("Small favorites, laying 1 to 3 points", ats(lambda r: -3 <= r["line"] <= -1), "seasons"),
 ("Road favorites", ats(lambda r: r["line"] < 0 and not r["home"]), "seasons"),
 ("Bet against home favorites of 10 or more", ats(lambda r: r["line"] >= 10 and not r["home"]), "seasons"),
 ("Playoff underdogs", ats(lambda r: r["line"] > 0 and r["po"]), "seasons"),
 ("Bet against teams that covered four straight", ats(lambda r: four(r["opp"], 1)), "seasons"),
 ("Back teams that failed to cover four straight", ats(lambda r: four(r, -1)), "seasons"),
 ("Kalshi underdogs to win by 6 or more", ladder(lambda b, m: m < .5 and b["strike"] == 5.5), "kalshi"),
]
