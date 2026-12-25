import json, math
from edge import lab
B = lab.board("cfb"); DK = {g["id"]: g for g in lab.cfb()}
HS = lab.HOURS
cdf = lambda z: .5 * (1 + math.erf(z / math.sqrt(2)))
def ok(q): return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1 + 1e-9
def mk(r, h, side):
    q = r["q"][h]
    if not ok(q): return None
    c = lab.buy(q, side)
    return None if c is None else lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], t=r["ticker"], kind=r["kind"], side=side, q=q)
def cl(x): return [b for b in x if b]
def mid(r, h): return sum(r["q"][h]) / 2
G = [r for r in B if r["kind"] == "GAME"]; L = [r for r in B if r["kind"] != "GAME"]
def ml(h, fav): return cl(mk(r, h, "yes") for r in G if ok(r["q"][h]) and (mid(r, h) > .5 if fav else mid(r, h) < .5))
def cheap(side, h=0, lo=.05, hi=.15): return cl(mk(r, h, side) for r in L if ok(r["q"][h]) and lo - 1e-9 <= r["q"][h][1] <= hi + 1e-9)
def fair(r, s=16, t=17):
    g = DK.get(r["id"])
    if not g or r["kind"] == "GAME": return None
    sp, tot = g["spread"], g["total"]
    if r["kind"] == "SPREAD":
        if sp is None: return None
        return cdf(((-sp if r["home"] else sp) - r["strike"]) / s)
    if tot is None: return None
    if r["kind"] == "TOTAL": return cdf((tot - r["strike"]) / t)
    if sp is None: return None
    return cdf(((tot + (-sp if r["home"] else sp)) / 2 - r["strike"]) / (math.hypot(s, t) / 2))
def model(edge=.04, kinds=None, h=0, sides=("yes", "no")):
    o = []
    for r in L:
        if kinds and r["kind"] not in kinds: continue
        f, q = fair(r), r["q"][h]
        if f is None or not ok(q): continue
        if "yes" in sides and f - q[1] >= edge - 1e-9: o.append(mk(r, h, "yes"))
        if "no" in sides and (1 - f) - (1 - q[0]) >= edge - 1e-9: o.append(mk(r, h, "no"))
    return cl(o)
def mldk(edge=.02):
    o = []
    for r in G:
        g, q = DK.get(r["id"]), r["q"][0]
        if g and g["p"] and ok(q) and (g["p"] if r["home"] else 1 - g["p"]) - q[1] >= edge - 1e-9: o.append(mk(r, 0, "yes"))
    return cl(o)
def main_total(side, h=0):
    by = {}
    for r in L:
        if r["kind"] == "TOTAL" and ok(r["q"][h]): by.setdefault(r["id"], []).append(r)
    return cl(mk(min(v, key=lambda r: (abs(mid(r, h) - .5), r["strike"])), h, side) for v in by.values())
def ladder():
    """best pair per ladder per hour; cost and payout halved so a guaranteed pair returns .5 or 1"""
    by, o = {}, []
    for r in L: by.setdefault((r["id"], r["kind"], r["home"]), []).append(r)
    for k, v in by.items():
        v.sort(key=lambda r: r["strike"])
        for h in HS:
            best = None
            for i, a in enumerate(v):
                ca = lab.buy(a["q"][h], "yes") if ok(a["q"][h]) else None
                if ca is None: continue
                for b in v[i + 1:]:
                    if b["strike"] <= a["strike"] or not ok(b["q"][h]): continue
                    cb = lab.buy(b["q"][h], "no")
                    if cb is not None and ca + cb < 1 and (best is None or ca + cb < best[0]): best = (ca + cb, a, b)
            if best:
                c, a, b = best
                o.append(lab.bet(a["day"], a["id"], c / 2, (a["won"] + 1 - b["won"]) / 2, h=h, t=a["ticker"], t2=b["ticker"], q=a["q"][h], q2=b["q"][h]))
    return o
LISTED = {
 **{f"{n} to win, bought {w}": (lambda h=h, f=f: ml(h, f)) for n, f in (("Underdogs", False), ("Favorites", True)) for h, w in ((24, "a day before"), (6, "6 hours before"), (0, "at kickoff"))},
 "Cheap strikes (5 to 15 cents), YES": lambda: cheap("yes"),
 "NO on the cheap strikes": lambda: cheap("no"),
 "4+ cents cheaper than DraftKings' spread and total imply": model,
 "Teams 2+ cents cheaper than DraftKings' fair chance": mldk,
 "Under at the main total": lambda: main_total("no"),
 "Over at the main total": lambda: main_total("yes"),
 "Free money inside a ladder": ladder,
}
def sure_tt():
    """NO on team-total strikes whose YES costs 85 to 95 cents at 0 hours"""
    return cl(mk(r, 0, "no") for r in L if r["kind"] == "TEAMTOTAL" and ok(r["q"][0]) and .85 <= r["q"][0][1] <= .95)
def real_misses(edge=.03):
    """fair chances from how far DraftKings' 2025 closing lines really missed, instead of a guessed bell curve"""
    import numpy as np
    g25 = [g for g in lab.cfb() if g["season"] == 2025 and g["spread"] is not None and g["total"] is not None]
    S = np.sort([s * (x["margin"] + x["spread"]) for x in g25 for s in (1, -1)])
    T = np.sort([x["points"] - x["total"] for x in g25])
    M = np.sort([x["hs"] - (x["total"] - x["spread"]) / 2 for x in g25] + [x["as_"] - (x["total"] + x["spread"]) / 2 for x in g25])
    o = []
    for r in L:
        g, q = DK.get(r["id"]), r["q"][0]
        if not g or not ok(q): continue
        sp = -g["spread"] if r["home"] else g["spread"]
        R, mu = {"SPREAD": (S, sp), "TOTAL": (T, g["total"]), "TEAMTOTAL": (M, (g["total"] + sp) / 2)}[r["kind"]]
        f = 1 - np.searchsorted(R, r["strike"] - mu) / len(R)
        if f - q[1] >= edge: o.append(mk(r, 0, "yes"))
        if q[0] - f >= edge: o.append(mk(r, 0, "no"))
    return cl(o)
def cross():
    """YES team to win + NO on that team winning by more than some number, or YES on both teams, for under $1 after fees"""
    by, o = {}, []
    for r in B:
        if r["kind"] in ("GAME", "SPREAD"): by.setdefault(r["id"], []).append(r)
    for v in by.values():
        for h in HS:
            best = None
            for a in (r for r in v if r["kind"] == "GAME" and ok(r["q"][h])):
                for b in v:
                    if b is a or not ok(b["q"][h]): continue
                    side = "no" if b["home"] == a["home"] and b["kind"] == "SPREAD" else "yes" if b["kind"] == "GAME" else None
                    if side is None: continue
                    ca, cb = lab.buy(a["q"][h]), lab.buy(b["q"][h], side)
                    if ca and cb and ca + cb < 1 and (best is None or ca + cb < best[0]): best = (ca + cb, a["won"] + (b["won"] if side == "yes" else 1 - b["won"]))
            if best: o.append(lab.bet(v[0]["day"], v[0]["id"], best[0] / 2, best[1] / 2))
    return o
OWN = {
 "NO on near-sure team totals (YES at 85 to 95 cents)": sure_tt,
 "3+ cents off DraftKings, using its real past misses": real_misses,
 "Free money between the moneyline and the spread": cross,
}
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(f(), "cfb-kalshi").items() if k != "cut"}) for n, f in {**LISTED, **OWN}.items()]))
