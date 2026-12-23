import sys
from collections import defaultdict
from datetime import date
from edge import lab
G = lab.games()
REG = [g for g in G if not g["playoffs"]]
V = 0.5238
def dnum(s): return date.fromisoformat(s).toordinal()
open_, close_, brk = {}, {}, {}
for s in {g["season"] for g in REG}:
    days = sorted({dnum(g["day"]) for g in REG if g["season"] == s})
    open_[s] = days[0]
    if s != 2027:
        close_[s] = days[-1]
        feb = [(b - a, a, b) for a, b in zip(days, days[1:]) if date.fromordinal(b).month == 2]
        brk[s] = max(feb)                                   # longest gap in February = the All-Star break
seen = set()
for g in G:                                                 # G is in time order
    g["dn"] = dnum(g["day"]); s = g["season"]
    g["wk1"] = g["dn"] < open_[s] + 14 and not g["playoffs"]
    g["wk2"] = open_[s] + 14 <= g["dn"] < open_[s] + 28 and not g["playoffs"]
    g["end"] = s in close_ and not g["playoffs"] and g["dn"] > close_[s] - 14
    g["pre"] = s in brk and brk[s][1] - 7 < g["dn"] <= brk[s][1]
    g["post"] = s in brk and brk[s][2] <= g["dn"] < brk[s][2] + 7
    g["cup"] = "NBA Cup" in g["notes"] or "In-Season Tournament" in g["notes"]
    for x in ("home", "away"):
        k = (s, g[x]); g[x + "_first"] = s in brk and g["dn"] >= brk[s][2] and k not in seen
        if g[x + "_first"]: seen.add(k)
    g["month"] = int(g["day"][5:7])
    g["xmas"] = "12-23" <= g["day"][5:] <= "12-27"
def side(g, home): return lab.bet(g["day"], g["id"], 1 / g["pays_home" if home else "pays_away"], (g["margin"] > 0) == home)
def ml(rows, want):       # want: dog, fav, home
    out = []
    for g in rows:
        if want == "home": out.append(side(g, True)); continue
        if g["pays_home"] == g["pays_away"]: continue
        hf = g["pays_home"] < g["pays_away"]
        out.append(side(g, hf == (want == "fav")))
    return out
def ats(g, home):
    if g["spread"] is None: return []
    x = (g["margin"] + g["spread"]) * (1 if home else -1)
    return [] if x == 0 else [lab.bet(g["day"], g["id"], V, x > 0)]
def spread(rows, want):
    out = []
    for g in rows:
        if want == "home": out += ats(g, True)
        elif g["spread"]: out += ats(g, (g["spread"] < 0) == (want == "fav"))
    return out
def tot(rows, over):
    return [lab.bet(g["day"], g["id"], V, (g["points"] > g["total"]) == over) for g in rows if g["total"] is not None and g["points"] != g["total"]]
def bad(g, x, lim=.3): return g[x + "_played"] and g[x + "_wins"] / g[x + "_played"] < lim
def fade(rows):
    out = []
    for g in rows:
        h, a = bad(g, "home"), bad(g, "away")
        if bool(h) != bool(a): out += ats(g, not h)         # both bad: no bet
    return out
