from core import *
H = 1
C = lambda k: (lambda g, h: centre(g, k, h))
low = {}                                                     # visiting team -> does its first half run low? learned from EARLY prices
_games = {x["id"]: x for x in lab.games()}
def ratio(g, h): 
    a, b = centre(g, "1HTOTAL", h), centre(g, "TOTAL", h); return a / b if a and b else None
AWAY = {g: next(r["ticker"].split("-")[1][7:10] for r in G[g]["1HTOTAL"]) for g in G}
_t = collections.defaultdict(list)
for g in EARLY:
    v = ratio(g, H)
    if v: _t[AWAY[g]].append(v)
low = {k: float(np.median(v)) < .5 for k, v in _t.items()}

def winner_gaps(kind, h):
    """fair price of the home or away team winning the half, from the full game's price; ties counted because the link is fitted on these same markets"""
    def rows(gs):
        for g in gs:
            p = pwin(g, h)
            if p is None: continue
            for r in G[g][kind]:
                if r["home"] is not None and ok(r["q"][h]): yield g, r, z(p if r["home"] else 1 - p) * PTS_PER_Z
    L = {}
    for side in (True, False):
        s = [(x, z(mid(r["q"][h]))) for _, r, x in rows(EARLY) if r["home"] is side]
        L[side] = fit([[1, x] for x, _ in s], [y for _, y in s])
    for g, r, x in rows(G):
        f = Phi(float(L[r["home"]] @ [1, x])); yield f - r["q"][h][1], g, r, "yes", "above", f

def atm(g, kind, side, h):
    """the over/under priced nearest 50c"""
    p = [(abs(m - .5), i, r) for i, (_, m, r, _) in enumerate(pts(g, kind, h))]
    return (g, min(p)[2], side, None) if p else None

def t4(h, t=1.0):
    d = {}
    for g in G:
        m = [centre(g, k, h) for k in ("1HTOTAL", "2HTOTAL", "TOTAL")]
        if None not in m: d[g] = m
    norm = float(np.median([m[0] + m[1] - m[2] for g, m in d.items() if g in set(EARLY)]))
    out = []
    for g, m in d.items():
        e = m[0] + m[1] - m[2] - norm
        if e >= t: out.append(atm(g, "TOTAL", "yes", h))
        elif e <= -t: out += [atm(g, "1HTOTAL", "yes", h), atm(g, "2HTOTAL", "yes", h)]
    return [x for x in out if x], norm, len(d)

def t5(h, t=.5):
    d = {g: (centre(g, "1QTOTAL", h), centre(g, "1HTOTAL", h)) for g in G}; d = {g: v for g, v in d.items() if None not in v}
    b = fit([[1, d[g][1]] for g in EARLY if g in d], [d[g][0] for g in EARLY if g in d]); out = []
    for g, (q, m) in d.items():
        e = q - float(b @ [1, m])
        if e <= -t: out.append(atm(g, "1QTOTAL", "yes", h))
        elif e >= t: out.append(atm(g, "1HTOTAL", "yes", h))
    return [x for x in out if x]

def t7(h, t=.03, kind="1HTOTAL"):
    out = []
    for g in G:
        p = pts(g, kind, h)
        for a, b, c in zip(p, p[1:], p[2:]):
            if not (b[0] - a[0] == c[0] - b[0] == 2): continue
            f = (a[1] + c[1]) / 2; q = b[2]["q"][h]
            if f - q[1] >= t - 1e-9: out.append((g, b[2], "yes", f - q[1]))
            elif q[0] - f >= t - 1e-9: out.append((g, b[2], "no", q[0] - f))
    return out

def fee(p): return p + lab.unit_fee(p)
def t8(h, fees=True):
    """sets whose worst case pays at least $1 (or $2). Yields (what, game, cost per $1 guaranteed, actual pay per $1 guaranteed, legs)"""
    c = (lambda q, s: lab.buy(q, s)) if fees else (lambda q, s: price(q, s))
    n = collections.Counter(); out = []
    def add(what, g, legs, floor):
        cs = [c(r["q"][h], s) for r, s in legs]
        if None in cs: return
        n[what] += 1
        if sum(cs) < floor - 1e-9: out.append((what, g, sum(cs) / floor, sum(r["won"] if s == "yes" else 1 - r["won"] for r, s in legs) / floor, legs))
    for g in G:
        K = {k: [r for r in G[g][k] if ok(r["q"][h])] for k in SIDE + ("GAME", "SPREAD", "TOTAL")}
        for k in ("1H", "1Q", "GAME"):                          # every outcome of a winner market, or against every outcome
            if len(K[k]) == (2 if k == "GAME" else 3):
                add("winner: all outcomes", g, [(r, "yes") for r in K[k]], 1); add("winner: against all", g, [(r, "no") for r in K[k]], len(K[k]) - 1)
        lad = {k: [(r["strike"], r) for r in K[k]] for k in ("1HTOTAL", "1QTOTAL", "2HTOTAL", "4QTOTAL", "TOTAL")}
        for k, v in lad.items():                                # a lower over plus a higher under always pays
            for a, r in v:
                for b, s in v:
                    if a < b: add("same totals ladder", g, [(r, "yes"), (s, "no")], 1)
        for sm, bg in (("1QTOTAL", "1HTOTAL"), ("1HTOTAL", "TOTAL"), ("2HTOTAL", "TOTAL"), ("4QTOTAL", "2HTOTAL")):
            for a, r in lad[bg]:
                for b, s in lad[sm]:
                    if a <= b: add("part inside the whole", g, [(r, "yes"), (s, "no")], 1)
        for k, w in (("1HSPREAD", "1H"), ("1QSPREAD", "1Q"), ("SPREAD", "GAME")):
            ab = [line(r) + (r,) for r in K[k]] + [((0.5, True) if r["home"] else (-.5, False)) + (r,) for r in K[w] if r["home"] is not None]
            hi = lambda up, buy: buy == up                      # buying YES on an 'above' line, or NO on a 'below' line, is 'above'
            for a, ua, r in ab:
                for b, ub, s in ab:
                    if a <= b and r is not s: add("spreads and winner", g, [(r, "yes" if ua else "no"), (s, "no" if ub else "yes")], 1)
        S = {b: s for b, s in lad["2HTOTAL"]}; T = {f: r for f, r in lad["TOTAL"]}
        for a, r in lad["1HTOTAL"]:                             # best mixes of the two halves against the full game
            for b, s in S.items():
                f = T.get(a + b + .5) or T.get(a + b - .5)
                if f: add("both halves v full game", g, [(f, "yes"), (r, "no"), (s, "no")], 1)
                f = T.get(a + b - .5) or T.get(a + b + .5)
                if f: add("both halves v full game", g, [(f, "no"), (r, "yes"), (s, "yes")], 1)
    return n, out

def habit(kind, t, h):
    """own idea: the same total-against-full-game check, with one link for low-first-half visitors and another for the rest.
    Which group a visitor is in comes from early prices only"""
    out = []
    for grp in (True, False):
        dr = lambda g, hh, grp=grp: centre(g, "TOTAL", hh) if low.get(AWAY[g]) is grp else None
        out += ladder_gaps(kind, Link(kind, dr, h), h)
    return best(out, t)
