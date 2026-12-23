"""Ten sharp-bettor theories on NBA spreads and totals, plus three of ours. Prints the scores as JSON."""
import json, sys
from collections import defaultdict
from statistics import NormalDist, mean
from edge import lab
C = 0.5238                                     # -110
N = NormalDist()
G = lab.games(); BY = {g["id"]: g for g in G}
TP, MINS, ROWS = defaultdict(float), defaultdict(list), defaultdict(list)
for r in lab.players():
    k = (r["id"], r["home"]); TP[k] += r["3PT"]; MINS[k].append(r["MIN"]); ROWS[k].append(r)
OPP = {"home": "away", "away": "home", "over": "under", "under": "over"}

def build():
    H = defaultdict(list)                      # (season, team) -> games so far
    for g in G:
        g["h"] = {}
        for s in ("home", "away"):
            g["h"][s] = list(H[g["season"], g[s]])
        for s, sg in (("home", 1), ("away", -1)):
            k = (g["id"], s == "home"); mn = sorted(MINS.get(k, []))[-5:]
            H[g["season"], g[s]].append(dict(g=g, start=g["start"], opp=g[OPP[s]], m=g["margin"] * sg, threes=TP.get(k),
                top5=sum(mn) if len(mn) == 5 else None, pids={r["pid"] for r in ROWS.get(k, [])}))
    for (_, t), h in H.items():
        for a, b in zip(h, h[1:]):
            a["g"].setdefault("next", {})[t] = b
build()

def one(g, f):
    """The side f flags, only when it flags exactly one team."""
    a = [s for s in ("home", "away") if f(g, s)]
    return a[0] if len(a) == 1 else None
def flip(s): return OPP[s] if s else None
def last_meet(g, s):
    m = [x for x in g["h"][s] if x["opp"] == g[OPP[s]]]
    return m[-1] if m else None
def pts(g, s): return g["spread"] * (1 if s == "home" else -1)      # points this side gets

def t1(g): return one(g, lambda g, s: (x := last_meet(g, s)) and x["m"] <= -20)
def t2(g): return None if g["playoffs"] else one(g, lambda g, s: (x := last_meet(g, s)) and g["start"] - x["start"] < 4.5 * 86400 and x["m"] < 0)
def hot(g, s):
    v = [x["threes"] for x in g["h"][s] if x["threes"] is not None]
    return len(v) >= 11 and mean(v[-3:]) - mean(v[:-3]) >= 3
def t3(g): return flip(one(g, hot))
def lucky(g, s):
    v = [x["m"] > 0 for x in g["h"][s] if abs(x["m"]) <= 5]
    return len(v) >= 6 and mean(v) >= .7
def t4(g): return flip(one(g, lucky))
def t5(g): return "home" if g["home"] in ("DEN", "UTAH", "UTA") and not g["neutral"] else None
def t6(g):
    d = g["p"] - N.cdf(-g["spread"] / 12.5)
    return "home" if d >= .03 else "away" if d <= -.03 else None
def t7(g): return flip(one(g, lambda g, s: g["h"][s] and (g["h"][s][-1]["top5"] or 0) >= 190 and g["start"] - g["h"][s][-1]["start"] < 3.5 * 86400))
def back(g, s):
    r = [x for x in ROWS.get((g["id"], s == "home"), []) if x["rank"] == 1]
    h = [x for x in g["h"][s] if x["pids"]]
    if not r or r[0]["proj"]["PTS"] < 20 or len(h) < 4: return False
    i = [k for k, x in enumerate(h) if r[0]["pid"] in x["pids"]]
    return bool(i) and len(h) - 1 - i[-1] >= 3
def t8(g): return flip(one(g, back))
def t9(g): return None if g["total"] is None or g["total"] > 215 else "home" if g["spread"] >= 6 else "away" if g["spread"] <= -6 else None
def t10(g):
    x = last_meet(g, "home")
    return "under" if x and x["g"]["total"] and x["g"]["points"] - x["g"]["total"] >= 25 else None

def gap(g, s): return next((r["gap"] for r in ROWS.get((g["id"], s == "home"), []) if r["rank"] == 1), None)
def fav(g): return "home" if g["spread"] < 0 else "away"
def oA(g, lay=10, mx=3):
    s = fav(g); k = gap(g, s)
    return s if abs(g["spread"]) >= lay and k is not None and k < mx else None
def oB(g, lay=6, wp=.65):
    s = fav(g); nx = g.get("next", {}).get(g[s])
    if g["playoffs"] or abs(g["spread"]) < lay or not nx or nx["g"]["playoffs"] or nx["start"] - g["start"] > 3.5 * 86400 or nx["opp"] == g[OPP[s]]: return None
    side = "home" if nx["g"]["home"] == nx["opp"] else "away"
    h = [x for x in nx["g"]["h"][side] if x["start"] < g["start"]]
    return OPP[s] if len(h) >= 10 and mean(x["m"] > 0 for x in h) >= wp else None
SEEN = defaultdict(list)
for g in G: g["lg"] = (mean(SEEN[g["season"]]) if len(SEEN[g["season"]]) > 80 else None); SEEN[g["season"]].append(g["points"])
def oC(g, e=8):
    if g["lg"] is None or min(len(g["h"][s]) for s in ("home", "away")) < 10: return None
    a, b = sorted(mean(x["g"]["points"] for x in g["h"][s]) - g["lg"] for s in ("home", "away"))
    return "under" if a <= -e and b >= e else None

T = [("Payback: take the team that lost the last meeting by 20+", t1, 1), ("Same two teams again within 4 days: take the first game's loser", t2, 1),
     ("Hot threes cool off: bet against a team on a hot shooting run", t3, 1), ("Close-game luck runs out: fade teams that win all the tight ones", t4, 1),
     ("Thin air: take Denver and Utah at home on the spread", t5, 1), ("When moneyline and spread disagree, follow the moneyline", t6, 0),
     ("Tired legs: fade a team whose starters just played huge minutes", t7, 1), ("Star's first game back after missing 3+: fade his team", t8, 1),
     ("Low total, big spread: take the points", t9, 0), ("Last meeting flew way over: bet the under in the rematch", t10, 1)]

def book(f, k=None):
    out = []
    for g in G:
        if g["spread"] is None: continue
        s = f(g)
        if not s or (s in ("over", "under") and g["total"] is None): continue
        x = g["margin"] + g["spread"] if s in ("home", "away") else g["points"] - g["total"]
        if s in ("away", "under"): x = -x
        if x: out.append(lab.bet(g["day"], g["id"], C, x > 0, side=s))
    return out
RUNG = defaultdict(list)
for r in lab.board("nba"):
    if r["kind"] in ("SPREAD", "TOTAL"): RUNG[r["id"], r["kind"]].append(r)
def kalshi(f, h):
    out = []
    for g in G:
        if g["season"] != lab.SEASON or g["spread"] is None: continue
        s = f(g)
        if not s: continue
        best = None
        for r in RUNG.get((g["id"], "TOTAL" if s in ("over", "under") else "SPREAD"), []):
            q = r["q"].get(h)
            if not q or not 0 < q[0] < q[1] < 1 or q[1] - q[0] > .1001: continue
            side = "yes" if s == "over" or (s != "under" and r["home"] == (s == "home")) else "no"
            c = lab.buy(q, side); d = abs(sum(q) / 2 - .5)
            if c and (best is None or (d, r["ticker"]) < best[0]): best = ((d, r["ticker"]), c, r["won"] if side == "yes" else 1 - r["won"])
        if best: out.append(lab.bet(g["day"], g["id"], best[1], best[2]))
    return out
OWN = [("Look-ahead: fade a big favorite with a top team up next", oB, 1), ("Balanced big favorites cover (no one-man teams)", oA, 1), ("Fast team meets slow team: bet the under", oC, 1)]

if __name__ == "__main__":
    out = []
    for n, f, h in T + OWN:
        out.append(dict(name=n, **{k: v for k, v in lab.score(book(f), "seasons").items() if k != "cut"}, kalshi=lab.score(kalshi(f, h))))
    print(json.dumps(out))
