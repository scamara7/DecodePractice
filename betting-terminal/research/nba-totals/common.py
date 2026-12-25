import bisect
import numpy as np
from collections import defaultdict
from edge import lab
C = 0.5238
def load():
    """Each game with a believable total, plus what was known beforehand: percentile thresholds, last games' points and overs."""
    seas, hist, out = defaultdict(list), defaultdict(list), []
    allg = lab.games()
    byday = defaultdict(list)
    for g in allg: byday[g["day"]].append(g)
    for day in sorted(byday):
        for g in byday[day]:
            s = g["season"]; t = g["total"]; ok = t is not None and t > 150
            prev = seas[s]
            r = dict(g, ok=ok, hi=np.quantile(prev, .9) if len(prev) >= 100 else None, lo=np.quantile(prev, .1) if len(prev) >= 100 else None)
            for side in ("home", "away"): r[side+"_h"] = list(hist[s, g[side]])
            if ok: out.append(r)
        for g in byday[day]:      # only add the day's games after all its bets are decided
            s, t = g["season"], g["total"]; ok = t is not None and t > 150
            if ok: seas[s].append(t)
            for side in ("home", "away"): hist[s, g[side]].append((g["points"], (np.sign(g["points"]-t) if ok else 0)))
    return out
def tot(rows, side):
    return [lab.bet(g["day"], g["id"], C, (g["points"] > g["total"]) == (side == "over")) for g in rows if g["points"] != g["total"]]
def both(g, k, f):
    return len(g["home_h"]) >= k and len(g["away_h"]) >= k and f(g["home_h"][-k:]) and f(g["away_h"][-k:])
def avg(h): return sum(x[0] for x in h)/len(h)
def ladder():
    by = defaultdict(list)
    for r in lab.board("nba"):
        q = r["q"][1]
        if r["kind"] == "TOTAL" and q and 0 < q[0] < q[1] < 1 and q[1]-q[0] <= .1001: by[r["id"]].append(r)
    return by
def main(by):
    """The strike whose 1-hour YES quote is centred closest to 50 cents (40-60 only)."""
    m = [min(v, key=lambda r: (abs(sum(r["q"][1])/2-.5), r["strike"])) for v in by.values()]
    return [r for r in m if abs(sum(r["q"][1])/2-.5) <= .1]
def kx(rows, side):
    out = []
    for r in rows:
        c = lab.buy(r["q"][1], side)
        if c: out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1-r["won"]))
    return out
