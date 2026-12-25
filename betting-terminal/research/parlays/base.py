from collections import defaultdict
from itertools import combinations
from math import prod
from edge import lab

UNDER = 1 + 100 / 110

def legs():
    """One row per team per game: what it pays, its fair chance, did it win."""
    out = defaultdict(list)
    for g in sorted(lab.games(), key=lambda g: (g["day"], g["start"], g["id"])):
        for s, o, p in (("home", "away", g["p"]), ("away", "home", 1 - g["p"])):
            out[g["day"]].append(dict(g=g, id=g["id"], day=g["day"], side=s, team=g[s], pays=g[f"pays_{s}"], fav=g[f"pays_{s}"] < g[f"pays_{o}"], p=p,
                                      won=int((g["margin"] > 0) == (s == "home")), rest=g[f"{s}_rest"], orest=g[f"{o}_rest"]))
    return out

NIGHTS = legs()

def ticket(ls):
    """A parlay. The night is the 'game', because tickets on one night share legs."""
    return lab.bet(ls[0]["day"], ls[0]["day"], 1 / prod(l["pays"] for l in ls), prod(l["won"] for l in ls), p=prod(l["p"] for l in ls), legs=ls)

def biggest(k, ok=lambda l: True):
    """One ticket a night: the k shortest-priced favorites."""
    out = []
    for ls in NIGHTS.values():
        f = sorted((l for l in ls if l["fav"] and ok(l)), key=lambda l: l["pays"])
        if len(f) >= k:
            out.append(ticket(f[:k]))
    return out

def every(k, ok, lo=0, hi=99):
    """Every group of k qualifying teams from different games on the same night."""
    out = []
    for ls in NIGHTS.values():
        for c in combinations([l for l in ls if ok(l)], k):
            if len({l["id"] for l in c}) == k and lo - 1e-9 <= prod(l["pays"] for l in c) <= hi + 1e-9:
                out.append(ticket(c))
    return out

def fav_under():
    out = []
    for ls in NIGHTS.values():
        un = [dict(id=l["id"], day=l["day"], pays=UNDER, p=.5, won=int(l["g"]["points"] < l["g"]["total"])) for l in ls
              if l["side"] == "home" and l["g"]["total"] and l["g"]["total"] > 150 and l["g"]["points"] != l["g"]["total"]]
        out += [ticket((f, u)) for f in ls if f["fav"] for u in un if f["id"] != u["id"]]
    return out

def spread(fav=True):
    out = []
    for ls in NIGHTS.values():
        for l in ls:
            s = l["g"]["spread"]
            if not s: continue
            s = s if l["side"] == "home" else -s
            m = (l["g"]["margin"] if l["side"] == "home" else -l["g"]["margin"]) + s
            if (s < 0) == fav and m: out.append(lab.bet(l["day"], l["day"], 1 / UNDER, int(m > 0), p=.5, legs=[l]))
    return out

band = lambda a, b: lambda l: a - 1e-9 <= l["pays"] <= b + 1e-9
FAV, DOG = band(1.25, 1.5), band(2.2, 3.5)
isfav = lambda l: l["fav"]
