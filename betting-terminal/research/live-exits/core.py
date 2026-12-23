"""Buy the last quote before the tip, sell during the game. Shared by explore.py and final.py."""
import numpy as np
from edge import lab
from edge.pricing import unit_fee
L = lab.live()

def entries(kind):
    for g in L:
        b, a = g["pre"]
        if a - b > .1001: continue
        homefav = (a + b) / 2 > .5
        for k in ("dog", "fav"):
            if kind in (k, "both"):
                side = "yes" if homefav == (k == "fav") else "no"
                yield g, side, (a if side == "yes" else 1 - b), lab.buy(g["pre"], side)

def bid(q, side): return q[0] if side == "yes" else 1 - q[1]

def sell_after(g, side, cond):
    """First minute the condition is seen; sell at the next minute's quote (or the first later one with a bid). None = never sold."""
    M = g["mins"]
    for j, m in enumerate(M):
        if cond(bid(m["q"], side), m):
            for m2 in M[j + 1:]:
                s = lab.sell(m2["q"], side)
                if s is not None: return s, bid(m2["q"], side)
            return None
    return None

def run(kind, rule):
    """rule(g, side, paid) -> None (hold), or (net, gross, share sold)."""
    out = []
    for g, side, paid, cost in entries(kind):
        w = float(g["won"] if side == "yes" else 1 - g["won"])
        r = rule(g, side, paid)
        net, gross, sh = r if r else (0, 0, 0)
        out.append(lab.bet(g["day"], g["id"], cost, sh * net + (1 - sh) * w, hold=w, gross=sh * gross + (1 - sh) * w, sold=sh, side=side, paid=paid, key=(g["id"], side)))
    return out

E = 1e-9
hold = lambda g, s, p: None
def when(f, share=1):                      # f(paid, bid, minute)
    def r(g, s, p):
        x = sell_after(g, s, lambda b, m: f(p, b, m))
        return x and (*x, share)
    return r
def half(g, s, p):
    q = g["mins"][g["at"]["half"]]["q"]; v = lab.sell(q, s)
    return None if v is None else (v, bid(q, s), 1)
def rest(target):                          # resting sell order at target(paid), placed at the tip, a quarter of the fee
    def r(g, s, p):
        x = round(target(p), 2)
        if x > .99: return None
        return (x - unit_fee(x) / 4, x, 1) if any(bid(m["q"], s) >= x - E for m in g["mins"]) else None
    return r

LISTED = [
 ("dog", "Underdogs: hold to the end", hold),
 ("dog", "Underdogs: sell when the bid is 10 cents up", when(lambda p, b, m: b >= p + .10 - E)),
 ("dog", "Underdogs: sell when the bid is 20 cents up", when(lambda p, b, m: b >= p + .20 - E)),
 ("dog", "Underdogs: sell when the price doubles", when(lambda p, b, m: b >= 2 * p - E)),
 ("dog", "Underdogs: sell at halftime no matter what", half),
 ("dog", "Underdogs: sell half when it doubles, keep the rest", when(lambda p, b, m: b >= 2 * p - E, .5)),
 ("fav", "Favorites: hold to the end", hold),
 ("fav", "Favorites: sell when the bid is 10 cents up", when(lambda p, b, m: b >= p + .10 - E)),
 ("fav", "Favorites: cut the loss at 15 cents down", when(lambda p, b, m: b <= p - .15 + E)),
 ("fav", "Favorites: sell at halftime no matter what", half),
 ("both", "Both teams: sell 10 cents up or 10 cents down", when(lambda p, b, m: b >= p + .10 - E or b <= p - .10 + E)),
]

def swings(bets):
    c = lab.cutoff("kalshi"); x = np.array([b["won"] / b["cost"] - 1 for b in bets]) * 100
    days = sorted({b["day"] for b in bets}); n = {d: 0 for d in days}
    for b, v in zip(bets, x): n[b["day"]] += v
    cum = np.cumsum([0] + [n[d] for d in days])
    d = np.array([(b["won"] - b["hold"]) / b["cost"] for b in bets]); gr = np.array([(b["gross"] - b["hold"]) / b["cost"] for b in bets])
    ids = sorted({b["game"] for b in bets}); ix = {k: i for i, k in enumerate(ids)}
    t, k = np.zeros(len(ids)), np.zeros(len(ids))
    for b, v in zip(bets, d): t[ix[b["game"]]] += v; k[ix[b["game"]]] += 1
    i = np.random.default_rng(5).integers(0, len(ids), (4000, len(ids))); bs = t[i].sum(1) / k[i].sum(1)
    e = np.array([b["day"] < c for b in bets])
    return dict(sold=round(np.mean([b["sold"] > 0 for b in bets]), 3), bet_up=round((x > 0).mean(), 3), nights_up=round(np.mean([v > 0 for v in n.values()]), 3), nights=len(days),
                sd=round(x.std(), 1), worst=round((np.maximum.accumulate(cum) - cum).max()), end=round(cum[-1]),
                vs_hold=round(d.mean(), 4), vs_lo=round(np.percentile(bs, 5), 4), vs_hi=round(np.percentile(bs, 95), 4), vs_early=round(d[e].mean(), 4), vs_late=round(d[~e].mean(), 4),
                vs_nofee=round(gr.mean(), 4), fee=round((gr - d).mean(), 4))
