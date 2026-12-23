"""Points projections against Kalshi. Learn the spread of points on 2023-2025 seasons, price every strike this season."""
import json, sys
from collections import defaultdict
from statistics import NormalDist
import numpy as np
from edge import lab
N = NormalDist()
PL = [r for r in lab.players() if r["spread"] is not None and r["total"]]
# who else is playing: projected points of teammates in uniform against the team's average over its last 10 games (for our own idea only)
teams = defaultdict(list)
for r in PL: teams[(r["season"], r["team"], r["day"], r["id"])].append(r)
hist = defaultdict(list)
for k in sorted(teams, key=lambda k: (k[0], k[2])):
    s = sum(r["proj"]["PTS"] for r in teams[k]); h = hist[k[:2]]
    d = s - np.mean(h[-10:]) if len(h) >= 5 else 0.0
    for r in teams[k]: r["short"] = d
    h.append(s)
def z(p): return N.inv_cdf(min(max(p, .02), .98))
TR = [r for r in PL if r["season"] <= 2025]
SL = np.polyfit([z(r["win"]) for r in TR], [r["spread"] for r in TR], 1)     # win chance to point spread
def feats(pp, mp, sp, tot, short, extra):
    pp, mp, sp, tot = (np.asarray(v, float) for v in (pp, mp, sp, tot))
    c = [np.ones(len(pp)), pp, pp**2/30, sp, pp*sp/15, np.abs(sp), pp*np.abs(sp)/15, tot-228, pp*(tot-228)/15]
    if extra: s = np.clip(np.asarray(short, float), -50, 40); c += [mp, mp*mp/30, s, s*pp/15]
    return np.stack(c, 1)
class Model:
    def __init__(m, extra=False):
        m.extra = extra
        X = m.x(TR, [r["spread"] for r in TR], [r["total"] for r in TR]); y = np.array([r["PTS"] for r in TR])
        m.b = np.linalg.lstsq(X, y, rcond=None)[0]; mu = np.maximum(X@m.b, .8)
        V = np.stack([np.ones(len(mu)), mu, mu**2], 1); m.v = np.linalg.lstsq(V, (y-mu)**2, rcond=None)[0]
        e = (y + (np.random.default_rng(0).random(len(y))-.5) - mu)/m.sd(mu)
        m.cut = np.quantile(mu, np.linspace(0, 1, 13)); m.mid = [mu[(mu>=a)&(mu<=b)].mean() for a, b in zip(m.cut, m.cut[1:])]
        m.e = [np.sort(e[(mu>=a)&(mu<=b)]) for a, b in zip(m.cut, m.cut[1:])]
    def x(m, R, sp, tot): return feats([r["proj"]["PTS"] for r in R], [r["proj"]["MIN"] for r in R], sp, tot, [r["short"] for r in R], m.extra)
    def sd(m, mu): return np.sqrt(np.maximum(m.v[0]+m.v[1]*mu+m.v[2]*mu*mu, 2.))
    def p(m, R, sp, tot, k):
        mu = np.maximum(m.x(R, sp, tot)@m.b, .8); t = (np.asarray(k)-mu)/m.sd(mu)
        G = np.stack([1-np.searchsorted(e, t)/len(e) for e in m.e], 1)       # chance by player level, blended between neighbours
        out = np.array([np.interp(a, m.mid, g) for a, g in zip(mu, G)])
        return np.clip(out, .002, .998)
A, B = Model(), Model(True)
by = {(r["id"], r["pid"]): r for r in PL if r["season"] == 2027}
win, tots = {}, defaultdict(list)
for r in lab.board("nba"):
    if r["kind"] == "GAME" and r["home"]: win[r["id"]] = r["q"]
    if r["kind"] == "TOTAL": tots[r["id"]].append((r["strike"], r["q"]))
def total_at(g, h):
    s = sorted((k, sum(q[h])/2) for k, q in tots[g] if lab.buy(q[h]) and q[h][1]-q[h][0] <= .1)
    if len(s) < 3: return None
    return float(np.interp(-.5, [-b for _, b in s], [a for a, _ in s]))      # the total Kalshi calls a coin flip
def rows(h):
    out, tc = [], {}
    for r in lab.board("nba"):
        if r["kind"] != "PTS": continue
        pl, q, w = by.get((r["id"], r["pid"])), r["q"][h], (win.get(r["id"]) or {}).get(h)
        if not pl or not w or not lab.buy(w) or not lab.buy(q) or q[1]-q[0] > .1+1e-9: continue
        if r["id"] not in tc: tc[r["id"]] = total_at(r["id"], h)
        if tc[r["id"]] is None: continue
        s = np.polyval(SL, z(sum(w)/2)); s = s if pl["home"] else -s
        out.append(dict(r=r, pl=pl, q=q, sp=s, tot=tc[r["id"]], mid=sum(q)/2))
    a = ([o["pl"] for o in out], [o["sp"] for o in out], [o["tot"] for o in out], [o["r"]["strike"] for o in out])
    for o, x, y in zip(out, A.p(*a), B.p(*a)): o["p"], o["p2"] = float(x), float(y)
    return out
def bets(R, ev, p=lambda o: o["p"], sides=("yes", "no"), ok=lambda o: True):
    out = []
    for o in R:
        if not ok(o): continue
        for s in sides:
            c = lab.buy(o["q"], s); pr = p(o) if s == "yes" else 1-p(o)
            if c and pr/c-1 >= ev-1e-12:
                w = o["r"]["won"]; out.append(lab.bet(o["r"]["day"], o["r"]["id"], c, w if s == "yes" else 1-w, side=s, o=o))
    return out
R1, R12 = rows(1), rows(12)
half = lambda o: (o["p"]+o["mid"])/2
mid2080 = lambda o: .2 <= o["q"][0] and o["q"][1] <= .8
def acc(R, key):
    f = lambda S, k: round(float(np.mean([(o[k]-o["r"]["won"])**2 for o in S])), 5)
    g = lambda S, k: round(float(-np.mean([np.log(max(1e-3, o[k] if o["r"]["won"] else 1-o[k])) for o in S])), 5)
    c = lab.cutoff(); P = dict(all=R, early=[o for o in R if o["r"]["day"] < c], late=[o for o in R if o["r"]["day"] >= c])
    return {n: dict(n=len(S), brier=f(S, key), kalshi=f(S, "mid"), log=g(S, key), klog=g(S, "mid")) for n, S in P.items()}
def link(R):
    s = lab.score([lab.bet(o["r"]["day"], o["r"]["id"], 1, o["r"]["won"]) for o in R])
    return {k: {x: s[k][x] for x in ("n", "games", "hit")} for k in ("all", "early", "late")}
T = [("Our points projection says 10%+ edge, 1 hour out", bets(R1, .10)), ("Our points projection says 15%+ edge, 1 hour out", bets(R1, .15)),
     ("Our points projection says 25%+ edge, 1 hour out", bets(R1, .25)), ("Our points projection says 10%+ edge, 12 hours out", bets(R12, .10)),
     ("Our points projection says 15%+ edge, 12 hours out", bets(R12, .15)), ("Our points projection says 25%+ edge, 12 hours out", bets(R12, .25)),
     ("Average our chance with Kalshi's, bet 5%+ edge", bets(R1, .05, half)), ("Same 10%+ edge, only 20 to 80 cent strikes", bets(R1, .10, ok=mid2080))]
OWN = [("Smarter projection (minutes, who's out), 10%+ edge", bets(R1, .10, lambda o: o["p2"])), ("Smarter projection (minutes, who's out), 25%+ edge", bets(R1, .25, lambda o: o["p2"])),
       ("Bet against our projection when it sees 25%+ edge", [lab.bet(x["day"], x["game"], lab.buy(x["o"]["q"], "no" if x["side"] == "yes" else "yes"), 1-x["won"]) for x in bets(R1, .25)])]
def main():
    out = [dict(name=n, **{k: v for k, v in lab.score(b).items() if k != "cut"}) for n, b in T]
    out.append(dict(name="Whose points chances are closer, ours or Kalshi's?", **link(R1)))
    out += [dict(name=n, **{k: v for k, v in lab.score(b).items() if k != "cut"}) for n, b in OWN]
    print(json.dumps(out, indent=1))
if __name__ == "__main__": main()
