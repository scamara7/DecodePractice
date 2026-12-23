"""Shared pieces: ladders, curves, and one function per theory."""
from collections import defaultdict
from functools import lru_cache
from math import erf, lgamma, log, sqrt
from statistics import NormalDist
import numpy as np
from edge import lab

PROPS, KINDS = ("PTS", "REB", "AST", "3PT"), ("PTS", "REB", "AST", "3PT", "TOTAL", "SPREAD")
WORD = {"PTS": "points", "REB": "rebounds", "AST": "assists", "3PT": "threes", "TOTAL": "game totals", "SPREAD": "spreads", "PRA": "points+rebounds+assists", "TEAMTOTAL": "team totals"}
N = NormalDist()
Phi = lambda z: .5 * (1 + erf(z / sqrt(2)))


def good(q):
    return q and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1001

mid = lambda q: (q[0] + q[1]) / 2


@lru_cache(None)
def ladders(kind):
    L = defaultdict(list)
    for r in lab.board("nba"):
        if r["kind"] == kind:
            L[(r["id"], r["home"], r["name"])].append(r)
    return {k: sorted(v, key=lambda r: r["strike"]) for k, v in L.items()}


M = np.exp(np.linspace(log(.15), log(75), 1500))      # possible averages


@lru_cache(None)
def spreadout(stat):
    """Negative binomial: variance = m + c*m^2, for every average in M. c is looser for low averages and tighter for stars, so it is
    measured in ten groups of players by projection, using only the four seasons BEFORE this one, and joined up in between."""
    P = [p for p in lab.players() if p["season"] < 2027]
    get = (lambda p: (p["PTS"] + p["REB"] + p["AST"], sum(p["proj"][s] for s in ("PTS", "REB", "AST")))) if stat == "PRA" else (lambda p: (p[stat], p["proj"][stat]))
    x, m = np.array([get(p) for p in P]).T
    x, m = x[m >= .3], m[m >= .3]
    e = np.quantile(m, np.linspace(0, 1, 11))
    ms, cs = [], []
    for a, b in zip(e, e[1:]):
        i = (m >= a) & (m <= b)
        ms.append(x[i].mean())
        cs.append(max((x[i].var() - x[i].mean()) / x[i].mean() ** 2, .005))      # around the group's own average
    o = np.argsort(ms)
    return np.interp(np.log(M), np.log(np.array(ms)[o]), np.array(cs)[o])


SCALE = {}


def tune(stat):
    """Shrink or widen the curve until it matches the usual shape of Kalshi's own ladders in the EARLY part."""
    best = None
    for x in np.arange(.2, 1.31, .05):
        SCALE[stat] = x; table.cache_clear()
        e = []
        for k, v in ladders(stat).items():
            if v[0]["day"] < lab.cutoff() and (f := fit(stat, v)):
                e += [(f[0](r["strike"]) - mid(r["q"][1])) ** 2 for r in v if good(r["q"][1])]
        if best is None or np.mean(e) < best[0]:
            best = (np.mean(e), x)
    SCALE[stat] = best[1]
    table.cache_clear(); fits.cache_clear()


@lru_cache(None)
def table(stat):
    """over[k] = chance of k or more, for every possible average in M"""
    r, top = 1 / (SCALE.get(stat, 1) * spreadout(stat)), 90
    k = np.arange(top)[:, None]
    lg = np.vstack([np.zeros(len(M)), np.cumsum(np.log((r + k[:-1]) / (k[:-1] + 1)), 0)])
    pmf = np.exp(lg + r * np.log(r / (r + M)) + k * np.log(M / (r + M)))
    return np.vstack([np.ones(len(M)), 1 - np.cumsum(pmf, 0)])


def fit(kind, rows, h=1):
    """Curve through the strikes whose middle price is 25 to 75 cents. Returns f(strike) = chance of going over, and the average."""
    pts = [(r["strike"], mid(r["q"][h])) for r in rows if good(r["q"][h]) and .25 <= mid(r["q"][h]) <= .75]
    if kind in ("TOTAL", "SPREAD", "TEAMTOTAL"):
        if len(pts) < 3:
            return None
        s, z = np.array([p[0] for p in pts]), np.array([N.inv_cdf(p[1]) for p in pts])
        b, a = np.polyfit(s, z, 1)
        return (lambda x: Phi(a + b * x), -a / b) if b < 0 else None
    if not pts:
        return None
    T = table(kind)
    i = int(np.argmin(sum((T[int(s + .5)] - p) ** 2 for s, p in pts)))
    return lambda x: float(T[int(x + .5)][i]), float(M[i])


@lru_cache(None)
def fits(kind, h=1):
    return {k: f for k, v in ladders(kind).items() if (f := fit(kind, v, h))}


def outer(kind, side, edge=.03, h=1):
    out = []
    for k, (f, _) in fits(kind, h).items():
        for r in ladders(kind)[k]:
            q = r["q"][h]
            if not good(q) or .25 <= mid(q) <= .75:
                continue
            c, p = lab.buy(q, side), f(r["strike"])
            if c is None:
                continue
            if (side == "yes" and p - c >= edge) or (side == "no" and q[0] - p >= edge):
                out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r, curve=p))
    return out


def end(kind, last, side="yes", h=1):
    out = []
    for v in ladders(kind).values():
        v = [r for r in v if r["q"][h] and 0 < r["q"][h][0] < r["q"][h][1] < 1]
        if len(v) < 2:
            continue
        r = v[-1 if last else 0]
        c = lab.buy(r["q"][h], side)
        if good(r["q"][h]) and c is not None:
            out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r))
    return out


def gaps(kind, h=1, outlay=False):
    """Buy the lower strike, buy NO on the next one up. A dollar always comes back, so what's at risk is the cost beyond $1; the gap landing pays $1 more."""
    out = []
    for k, (f, _) in fits(kind, h).items():
        v = [r for r in ladders(kind)[k] if good(r["q"][h])]
        for a, b in zip(v, v[1:]):
            c1, c2 = lab.buy(a["q"][h]), lab.buy(b["q"][h], "no")
            if c1 is None or c2 is None:
                continue
            c, worth = c1 + c2 - 1, f(a["strike"]) - f(b["strike"])
            if .01 <= c < worth:
                w = a["won"] - b["won"]
                out.append(lab.bet(a["day"], a["id"], (1 + c) / 2 if outlay else c, (1 + w) / 2 if outlay else w, a=a, b=b, curve=worth))
    return out


def free(kinds=KINDS):
    """Every pair, every hour: YES on the lower strike plus NO on a higher one for under $1, fees included."""
    hits, before_fee, looked = [], defaultdict(int), defaultdict(int)
    for kind in kinds:
        for key, v in ladders(kind).items():
            for h in lab.HOURS:
                w = [r for r in v if good(r["q"][h])]
                looked[kind, h] += len(w) > 1
                best = None
                for i, a in enumerate(w):
                    for b in w[i + 1:]:
                        if b["q"][h][0] <= a["q"][h][1]:
                            continue
                        before_fee[kind, h] += 1
                        c1, c2 = lab.buy(a["q"][h]), lab.buy(b["q"][h], "no")
                        if c1 and c2 and c1 + c2 < 1 and (best is None or c1 + c2 < best[0]):
                            best = (c1 + c2, a, b)
                if best:
                    hits.append(dict(kind=kind, h=h, key=key, cost=best[0], a=best[1], b=best[2]))
    return hits, before_fee, looked


def freebets(hits):
    seen, out = set(), []
    for x in hits:                       # first time each ladder shows it
        if (x["kind"], x["key"]) in seen:
            continue
        seen.add((x["kind"], x["key"]))
        out.append(lab.bet(x["a"]["day"], x["a"]["id"], x["cost"] / 2, (1 + x["a"]["won"] - x["b"]["won"]) / 2, x=x))
    return out


def pra(side="no", edge=.02):
    """Add up the averages his points, rebounds and assists ladders imply, and price his combined ladder from that."""
    out, T = [], table("PRA")
    for key in fits("PRA"):
        parts = [fits(s).get(key) for s in ("PTS", "REB", "AST")]
        if not all(parts):
            continue
        i = int(np.argmin(abs(M - sum(f[1] for f in parts))))
        for r in ladders("PRA")[key]:
            q = r["q"][1]
            if not good(q) or (c := lab.buy(q, side)) is None:
                continue
            p = float(T[int(r["strike"] + .5)][i])
            if (p if side == "yes" else 1 - p) - c >= edge:
                out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r, curve=p))
    return out
