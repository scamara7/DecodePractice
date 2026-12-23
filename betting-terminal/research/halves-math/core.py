"""Shared pieces: tidy quotes, full-game -> half/quarter price links (fitted on the early part's PRICES only), bets."""
import sys, json, collections
from statistics import NormalDist
import numpy as np
from edge import lab
N = NormalDist(); z = N.inv_cdf; Phi = N.cdf
CUT = lab.cutoff("kalshi")
SIDE = ("1H", "1Q", "1HSPREAD", "1QSPREAD", "1HTOTAL", "1QTOTAL", "2HTOTAL", "4QTOTAL")
G = collections.defaultdict(lambda: collections.defaultdict(list)); DAY = {}
for r in lab.board("nba-side"):
    if r["kind"] in SIDE: G[r["id"]][r["kind"]].append(r); DAY[r["id"]] = r["day"]
for r in lab.board("nba"):
    if r["kind"] in ("GAME", "SPREAD", "TOTAL") and r["id"] in DAY: G[r["id"]][r["kind"]].append(r)
EARLY = [g for g in G if DAY[g] < CUT]

def real(q): return bool(q) and 0 < q[0] < q[1] < 1
def ok(q): return real(q) and q[1] - q[0] <= .1001
def mid(q): return (q[0] + q[1]) / 2

def line(r):
    """Every spread as 'home margin > k'. Returns k and whether YES is that event."""
    return (r["strike"], True) if r["home"] else (-r["strike"], False)
def pts(g, kind, h):
    """[(k, chance of being above k, row, yes_is_above)] from tight quotes"""
    out = []
    for r in G[g][kind]:
        if ok(r["q"][h]):
            k, up = line(r) if "SPREAD" in kind else (r["strike"], True)
            m = mid(r["q"][h]); out.append((k, m if up else 1 - m, r, up))
    return sorted(out, key=lambda x: x[0])
def centre(g, kind, h):
    """The number a ladder of lines is centred on: straight line through the quotes between 10c and 90c"""
    p = [(k, z(m)) for k, m, _, _ in pts(g, kind, h) if .1 < m < .9]
    if len(p) < 4: return None
    b, a = np.polyfit([x[0] for x in p], [x[1] for x in p], 1)
    return -a / b if b < -.01 else None
def pwin(g, h, kind="GAME"):
    """home team's chance with the two (or three) quotes squared up"""
    q = {r["home"]: r["q"][h] for r in G[g][kind]}
    if not all(ok(v) for v in q.values()) or True not in q or False not in q: return None
    m = {k: mid(v) for k, v in q.items()}
    return m[True] / sum(m.values())

_l = lab.games(); _z = np.array([z(g["p"]) for g in _l if g["spread"] is not None]); _s = np.array([-g["spread"] for g in _l if g["spread"] is not None])
PTS_PER_Z = float((_z * _s).sum() / (_z * _z).sum())        # five seasons: a win chance as an expected margin
def fit(X, y): return np.linalg.lstsq(np.array(X), np.array(y), rcond=None)[0]

def feat(k, mu): return [1, mu, k]
class Link:
    """fair chance 'kind is above k' given the driver number mu; probit surface with a bend, fitted on early quotes"""
    def __init__(s, kind, driver, h):
        s.kind, s.driver, s.h = kind, driver, h; X, y = [], []
        for g in EARLY:
            mu = driver(g, h)
            if mu is None: continue
            for k, m, _, _ in pts(g, kind, h):
                if .03 < m < .97: X.append(feat(k, mu)); y.append(z(m))
        s.b = fit(X, y); u = np.array(X) @ s.b
        s.c = fit(np.c_[np.ones(len(u)), u, u * u, u ** 3], y); s.n = len(y)
    def __call__(s, k, mu):
        u = float(np.dot(feat(k, mu), s.b)); return Phi(float(np.dot([1, u, u * u, u ** 3], s.c)))

def B(g, r, side, h, **m):
    c = lab.buy(r["q"][h], side)
    return None if c is None else lab.bet(DAY[g], g, c, r["won"] if side == "yes" else 1 - r["won"], r=r, side=side, **m)
def price(q, side): return q[1] if side == "yes" else 1 - q[0]

def ladder_gaps(kind, link, h):
    """every buyable side of every line: (gap = fair minus price, game, row, side, 'above'/'below', fair)"""
    for g in G:
        mu = link.driver(g, h)
        if mu is None: continue
        for k, m, r, up in pts(g, kind, h):
            f = link(k, mu)
            for side in ("yes", "no"):
                above = (side == "yes") == up; fair = f if above else 1 - f; p = price(r["q"][h], side)
                if .05 <= p <= .95: yield fair - p, g, r, side, "above" if above else "below", fair
def best(gaps, t, way=None):
    """one bet a game: the biggest gap of t or more"""
    d = {}
    for x in gaps:
        if x[0] >= t - 1e-9 and (way is None or x[4] == way) and (x[1] not in d or x[0] > d[x[1]][0]): d[x[1]] = x
    return [(x[1], x[2], x[3], x[0]) for x in d.values()]
def bets(sel, h): return [b for b in (B(g, r, s, h, gap=e) for g, r, s, e in sel) if b]
def show(n, b):
    s = lab.score(b)
    print(f"{n:58s}", " | ".join(f"n{v['n']} g{v.get('games',0)} c{v.get('cost',0):.3f} h{v.get('hit',0):.3f} {100*v.get('roi',0):+.1f}% [{100*v.get('lo',0):+.0f},{100*v.get('hi',0):+.0f}] p{v.get('p',1):.2f}" for v in (s['all'], s['early'], s['late'])))
    return s
