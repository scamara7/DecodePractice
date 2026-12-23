"""Shared pieces: tidy threes markets at 1 hour, main line, last game, total, and the count curve."""
from collections import defaultdict
from math import lgamma, log, exp
import numpy as np
from edge import lab

P = lab.players()
G = {g["id"]: g for g in lab.games()}
IDX = {(p["id"], p["pid"]): p for p in P}
B = [r for r in lab.board("nba") if r["kind"] == "3PT"]
CUT = lab.cutoff()

def ok(q): return bool(q) and lab.buy(q) is not None and q[1] - q[0] <= .1001

def bet(r, side, h=1):
    q = r["q"][h]
    if not ok(q): return None
    c = lab.buy(q, side)
    return None if c is None else lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r, side=side)

# last game this season, from games on earlier days
hist = defaultdict(list)
for p in sorted((p for p in P if p["season"] == 2027), key=lambda p: (p["day"], G[p["id"]]["start"])):
    p["prev"] = hist[p["pid"]][-1] if hist[p["pid"]] else None
    p["hist"] = list(hist[p["pid"]])
    hist[p["pid"]].append(dict(day=p["day"], id=p["id"], t=p["3PT"], start=G[p["id"]]["start"]))
for r in B: r["p"] = IDX.get((r["id"], r["pid"]))

# main line: the strike whose 1-hour middle is closest to a coin flip
by = defaultdict(list)
for r in B:
    if ok(r["q"][1]): by[r["id"], r["name"]].append(r)
MAIN = [min(v, key=lambda r: abs(sum(r["q"][1]) / 2 - .5)) for v in by.values()]

# the total as Kalshi had it 1 hour before: strike nearest a coin flip, interpolated
tt = defaultdict(list)
for r in lab.board("nba"):
    if r["kind"] == "TOTAL" and ok(r["q"][1]): tt[r["id"]].append((r["strike"], sum(r["q"][1]) / 2))
KTOT = {}
for k, v in tt.items():
    v.sort(); x = [a for a, _ in v]; y = [b for _, b in v]
    if max(y) >= .5 >= min(y): KTOT[k] = float(np.interp(-.5, [-b for b in y], x))
days = sorted((g["day"], g["total"]) for g in G.values() if g["season"] == 2027 and g["total"])
def top_fifth(gid):          # against this season's totals on earlier days only
    if gid not in KTOT: return None
    past = [t for d, t in days if d < G[gid]["day"]]
    return KTOT[gid] >= np.percentile(past, 80)

# skewed count curve (negative binomial): mean = a*proj^b, spread size = c*mean^d, learned on seasons 2023-2025
def fit(rows):
    x = np.array([max(p["proj"]["3PT"], .05) for p in rows]); y = np.array([int(p["3PT"]) for p in rows])
    lg = np.array([lgamma(k + 1) for k in range(40)])
    lgv = np.vectorize(lgamma)
    b_ = np.unique(np.round(x, 1)); 
    bins = np.round(x, 1); C = np.zeros((len(b_), 20)); np.add.at(C, (np.searchsorted(b_, bins), np.minimum(y, 19)), 1)
    m0 = np.array([x[bins == b].mean() for b in b_]); k = np.arange(20)
    def nll(t):
        mu = np.exp(t[0]) * m0 ** t[1]; s = np.exp(t[2]) * mu ** t[3]
        s, mu = s[:, None], mu[:, None]
        return -(C * (lgv(k + s) - lgv(s) - lg[:20] + s * np.log(s / (s + mu)) + k * np.log(mu / (s + mu)))).sum()
    t, step = np.array([0., 1., 1., .5]), .3
    best = nll(t)
    while step > .002:
        moved = False
        for i in range(4):
            for d in (step, -step):
                u = t.copy(); u[i] += d; v = nll(u)
                if v < best: t, best, moved = u, v, True
        if not moved: step /= 2
    return t
T = fit([p for p in P if p["season"] <= 2025])
def over(proj, strike, t=T):
    mu = exp(t[0]) * max(proj, .05) ** t[1]; s = exp(t[2]) * mu ** t[3]
    return 1 - sum(exp(lgamma(k + s) - lgamma(s) - lgamma(k + 1) + s * log(s / (s + mu)) + k * log(mu / (s + mu))) for k in range(int(strike + .5)))
for r in B: r["m"] = over(r["p"]["proj"]["3PT"], r["strike"]) if r["p"] else None

def model_bets(edge, rows=B, h=1, sides=("yes", "no")):
    out = []
    for r in rows:
        if r["m"] is None: continue
        for s in sides:
            b = bet(r, s, h)
            if b and (r["m"] if s == "yes" else 1 - r["m"]) / b["cost"] - 1 >= edge: out.append(b)
    return out

DK = {(l["id"], l["pid"]): l for l in lab.lines() if l["stat"] == "3PT"}
clean = lambda v: [b for b in v if b]

def listed():
    cnt = lambda r: r["p"] and r["p"]["prev"]
    return {
     "1a": clean(bet(r, "yes") for r in B if r["strike"] == .5 and r["p"] and r["p"]["proj"]["3PT"] >= 1.5),
     "2a": clean(bet(r, "no") for r in B if r["strike"] == 3.5),
     "2b": clean(bet(r, "no") for r in B if r["strike"] == 4.5),
     "3": clean(bet(r, "yes") for r in MAIN if cnt(r) and r["p"]["prev"]["t"] == 0),
     "4": clean(bet(r, "no") for r in MAIN if cnt(r) and r["p"]["prev"]["t"] >= 5),
     "5a": clean(bet(r, "yes") for r in MAIN if r["home"]),
     "5b": clean(bet(r, "yes") for r in MAIN if not r["home"]),
     "6": clean(bet(r, "yes") for r in MAIN if top_fifth(r["id"])),
     "7": model_bets(.10),
    }
