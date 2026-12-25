"""Two outside prices against Kalshi at tip-off. Prints every theory scored with lab.score.
Data notes: Polymarket's tip-off prices for 401910129 (Lakers at Minnesota, Dec 16) are broken (moneyline jumps 0.735 vs Kalshi 0.485, spreads
all near 0.55), so that game is dropped. Polymarket lines were stored only if they traded $1,000+ in total, in-game money included, so far-off lines are in
the data mostly when they came close: long shots look too good. Lines near DraftKings' number are nearly all there (NEAR), so theory 11 uses only those."""
import json, sys
from statistics import NormalDist
import numpy as np
from edge import lab
N = NormalDist(); cdf = N.cdf
E = 1e-9
BAD = {"401910129"}
G = {g["id"]: g for g in lab.games()}
old = [g for g in G.values() if g["season"] < lab.SEASON and g["spread"] is not None and g["total"]]
SDM = float(np.std([g["margin"] + g["spread"] for g in old])); SDT = float(np.std([g["points"] - g["total"] for g in old]))

def dk(r):
    g = G.get(r["id"])
    if not g: return None
    if r["kind"] == "GAME": return g["p"] if r["home"] else 1 - g["p"]
    if r["kind"] == "SPREAD":
        if g["spread"] is None: return None
        return 1 - cdf((r["strike"] - (-g["spread"] if r["home"] else g["spread"])) / SDM)
    return 1 - cdf((r["strike"] - g["total"]) / SDT) if g["total"] else None

def near_line(r):
    """Within 4 points of DraftKings' spread or total, or the winner market."""
    g = G[r["id"]]
    if r["kind"] == "GAME": return True
    return abs(r["strike"] - (g["total"] if r["kind"] == "TOTAL" else -g["spread"] if r["home"] else g["spread"])) < 4

def quote(r, h):
    q = r["q"][h]
    return q if q and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .10 + E else None

def side_rows(h, poly=True):
    """One row per thing you could buy. The two winner markets of a game are the same bet twice, so only the cheaper is kept."""
    out = {}
    for r in (lab.poly("nba") if poly else [r for r in lab.board("nba") if r["kind"] in ("GAME", "SPREAD", "TOTAL")]):
        if poly and r["id"] in BAD: continue
        q, p, d = quote(r, h), r["poly"][h] if poly else 0, dk(r)
        if not q or p is None or d is None: continue
        for s in ("yes", "no"):
            c = lab.buy(q, s)
            if c is None: continue
            y = s == "yes"
            ask = q[1] if y else 1 - q[0]
            mid = sum(q) / 2 if y else 1 - sum(q) / 2
            k = (r["id"], "GAME", r["home"] == y) if r["kind"] == "GAME" else (r["ticker"], s)
            x = dict(day=r["day"], id=r["id"], tk=r["ticker"], key=k, kind=r["kind"], side=s, ask=ask, cost=c, mid=mid, d=d if y else 1 - d, p=p if y else 1 - p,
                     won=r["won"] if y else 1 - r["won"], near=near_line(r), vol=r["vol"], h=h)
            if k not in out or c < out[k]["cost"]: out[k] = x
    return list(out.values())

def bets(rows): return [lab.bet(x["day"], x["id"], x["cost"], x["won"]) for x in rows]

R = side_rows(0)
for x in R: x["gd"], x["gp"] = x["d"] - x["ask"] + E, x["p"] - x["ask"] + E
T = {}
for n in (1, 2, 3): T[str(n)] = [x for x in R if min(x["gd"], x["gp"]) >= n / 100]
T["4"] = [x for x in R if x["gd"] >= .03 and x["gp"] < .01]
T["5"] = [x for x in R if x["gp"] >= .03 and x["gd"] < .01]
T["6"] = [x for x in R if x["d"] - x["p"] + E >= .04]
T["7"] = [x for x in R if x["p"] - x["d"] + E >= .04]
T["8"] = [x for x in R if (x["mid"] + x["d"] + x["p"]) / 3 - x["cost"] + E >= .01]

# 9. props: same line at DraftKings and Kalshi; the next Kalshi strike on each side, read off a normal curve, also says this one is cheap
L = {(l["id"], l["pid"], l["stat"], l["line"]): l["over"] for l in lab.lines()}
lad = {}
for r in lab.board("nba"):
    if r["kind"] in ("PTS", "REB", "AST", "3PT") and r["pid"]:
        q = quote(r, 0)
        if q: lad.setdefault((r["id"], r["pid"], r["kind"]), {})[r["strike"]] = (r, q)
P9, P9all = [], []
for k, v in lad.items():
    ks = sorted(v)
    for i, s in enumerate(ks):
        o = L.get((*k, s))
        if o is None: continue
        r, q = v[s]
        near = None
        if 0 < i < len(ks) - 1:
            a, b = ks[i - 1], ks[i + 1]
            za, zb = (N.inv_cdf(sum(v[t][1]) / 2) for t in (a, b))
            near = cdf(za + (zb - za) * (s - a) / (b - a))
        for y in (True, False):
            c = lab.buy(q, "yes" if y else "no"); ask = q[1] if y else 1 - q[0]
            x = dict(day=r["day"], id=r["id"], tk=r["ticker"], side=y, ask=ask, cost=c, d=o if y else 1 - o, near=None if near is None else near if y else 1 - near,
                     won=r["won"] if y else 1 - r["won"], kind=r["kind"])
            P9all.append(x)
T["9"] = [x for x in P9all if x["d"] - x["ask"] + E >= .05 and x["near"] is not None and x["near"] - x["ask"] + E >= .01]

def value(x, f): return f / x["cost"] - 1
T["10"] = [x for x in R if min(value(x, x["d"]), value(x, x["p"])) >= .10]
T["11"] = [x for x in T["1"] if x["near"]]
RD = side_rows(0, poly=False)                       # every Kalshi winner, spread and total market, Polymarket not needed, so no gaps in the sample
T["12"] = [x for x in RD if value(x, x["d"]) >= .15]
NAMES = {
 "1": "Both outside prices say Kalshi is 1+ cent cheap at tip-off", "2": "Both outside prices say Kalshi is 2+ cents cheap at tip-off",
 "3": "Both outside prices say Kalshi is 3+ cents cheap at tip-off", "4": "Only DraftKings says 3+ cents cheap, Polymarket disagrees",
 "5": "Only Polymarket says 3+ cents cheap, DraftKings disagrees", "6": "The two disagree by 4+ cents: follow DraftKings",
 "7": "The two disagree by 4+ cents: follow Polymarket", "8": "Buy anything 1+ cent under the average of all three prices",
 "9": "Player props DraftKings and nearby Kalshi strikes both call cheap", "10": "The owner's rule: both prices show 10%+ value at tip-off",
 "11": "Both say 1+ cent cheap, only lines near the real spread or total",
 "12": "One price only: DraftKings shows 15%+ value at tip-off"}
if __name__ == "__main__":
    out = []
    for k, n in NAMES.items():
        s = lab.score(bets(T[k]), "kalshi"); s.pop("cut", None)
        out.append(dict(name=n, **s))
    print(json.dumps(out, indent=1))
