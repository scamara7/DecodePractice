"""Ladder plans, 100,000 runs each (two halves of 50,000), checked against exact arithmetic. --table prints everything."""
import json, sys
import numpy as np
from edge import ladder
RUNS, GOALS, EVS = 100_000, (3250, 7500, 30000, 100000), (-.10, -.05, 0, .05, .10, .15)
R = tuple(ladder.RUNGS); JUMP = (7500., 30000., 100000.)
W = [(500., 12.)] * 6 + [(250., 12.)]
def plan(first, second, climb=R):
    """first/second = list of (stake, payout) shots, stop at the first hit; [] = all in to the gate."""
    def nxt(s):                                   # state: balance, stage, shots used
        b, st, k = s
        if st == 0 and first and k < len(first): return (*first[k], None)
        if st == 0: return (b, 3250 / b, 3250.) if b > 0 else None
        if st == 2 and k < len(second): return (*second[k], None)
        t = next((r for r in climb if r > b + 1e-6), None)
        return (b, t / b, t) if t and b > 0 else None
    def after(s, won, bet):
        b, st, k = s; stake, pay, tgt = bet
        b = round(b - stake + (stake * pay if won else 0), 6)
        if not won: return (b, st, k + 1)
        if st == 0: return (b, 2 if second else 3, 0) if b >= 3250 - 1e-6 else (b, 1, 0)
        if st == 1: return (b, 2 if second else 3, 0)
        return (b, 5, 0)
    def topup(s): return (s[0], 3250 / s[0], 3250.) if s[1] == 1 and s[0] > 0 else None
    def straight(s): return nxt(s) if s[1] != 1 else topup(s)
    return ((1000., 0 if first is not None else 3, 0), straight, after)
def go(pl, ev, n=None, rng=None):
    """n=None: exact chances. Otherwise n random runs, grouped by identical state. Returns chance per goal and average bets."""
    s0, nxt, after = pl; live = {s0: 1.0 if n is None else n}; hit = np.zeros(4); bets = 0
    while live:
        new = {}
        for s, m in live.items():
            b = nxt(s)
            if not b: continue
            bets += m; q = min(1., (1 + ev) / b[1]); w = m * q if n is None else int(rng.binomial(m, q))
            for won, x in ((1, w), (0, m - w)):
                if x > 0:
                    t = after(s, won, b); new[t] = new.get(t, 0) + x
                    if won: hit += [x if s[0] < g - 1e-6 <= t[0] and (s[1] not in (2, 5) or g > 3250) else 0 for g in GOALS]
        live = new
    d = 1 if n is None else n
    return hit / d, bets / d
def grind(ev, n, rng, bets=1000, f=.10):          # 10% of what you have, even money
    b = np.full(n, 1000.); top = b.copy(); used = np.zeros(n)
    for _ in range(bets):
        a = (b < 100000) & (b >= 10); used += a                       # stop at the goal or below $10
        b = np.where(a, b * np.where(rng.random(n) < (1 + ev) / 2, 1 + f, 1 - f), b); top = np.maximum(top, b)
    return np.array([(top >= g).mean() for g in GOALS]), used.mean()
F = [(250., 10.)] * 4
P = {"The plan as written": plan(F, W), "First step: four $250 bets at 5x": plan([(250., 5.)] * 4, W),
     "First step: ten $100 bets at 10x": plan([(100., 10.)] * 10, W), "First step: one all-in bet at 3.25x": plan([], W),
     "First step: two $500 bets at 5x": plan([(500., 5.)] * 2, W), "Second step: all in at 2.3x": plan(F, []),
     "Three all-in jumps: $7.5K, $30K, $100K": plan(None, [], JUMP),
     "Keep the early shots, climb in two jumps": plan(F, W, JUMP),
     "Smaller shots in both big steps": plan([(100., 10.)] * 10, [(250., 12.)] * 13),
     "Bet 10% of your money at 2x, 1,000 times": None}
def sim(k, ev):
    out = []
    for h in (0, 1):
        r = np.random.default_rng([7, h, list(P).index(k), int(round((ev + 1) * 100))])
        out.append(go(P[k], ev, RUNS // 2, r) if P[k] else grind(ev, RUNS // 2, r))
    return out
def row(name, s):
    f = lambda n, p: dict(n=n, hit=round(float(p), 4))
    return dict(name=name, all=f(RUNS, (s[0][0][1] + s[1][0][1]) / 2), early=f(RUNS // 2, s[0][0][1]), late=f(RUNS // 2, s[1][0][1]))
if __name__ == "__main__":
    if "--table" in sys.argv:
        for e in EVS:
            o = ladder.odds(e, small=1); x = go(P["The plan as written"], e)[0]
            assert abs(x[0] - o["base"]) < 1e-9 and abs(x[1] - o["rungs"][0]) < 1e-9 and abs(x[3] - o["rungs"][-1]) < 1e-9, (x, o)
        for k in P:
            print(k)
            for e in EVS:
                s = sim(k, e); m = (s[0][0] + s[1][0]) / 2
                x = go(P[k], e)[0] if P[k] else m
                print(f"  {e:+.0%} sim", *(f"{v:.2%}" for v in m), "| exact", *(f"{v:.3%}" for v in x), f"| bets {(s[0][1]+s[1][1])/2:.1f}")
    else:
        S = {k: sim(k, 0) for k in P}
        out = [row(k, S[k]) for k in P]
        out.append(row("Best plan with no edge: three all-in jumps", S["Three all-in jumps: $7.5K, $30K, $100K"]))
        out.append(row("Best plan at +10%: many small bets", sim("Bet 10% of your money at 2x, 1,000 times", .10)))
        print(json.dumps(out, indent=1))
