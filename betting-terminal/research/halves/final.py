"""Halves and quarters on Kalshi, bought 1 hour before the scheduled start."""
import json
import numpy as np
from edge import lab

H = 1
KINDS = ("1H", "1Q", "1HSPREAD", "1QSPREAD", "1HTOTAL", "1QTOTAL", "2HTOTAL", "4QTOTAL")
by = {}
for r in lab.board("nba-side"):
    if r["kind"] in KINDS:
        by.setdefault((r["id"], r["kind"]), []).append(r)
ids = sorted({g for g, _ in by})
sched = {g["id"]: g for g in lab.games()}
skipped = {}


def mid(r, h=H): return sum(r["q"][h]) / 2


def ok(r, h=H):
    q = r["q"][h]
    return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1001


def pay(r, side="yes", h=H):
    c = lab.buy(r["q"][h], side)
    return None if c is None else lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], ticker=r["ticker"], side=side)


def three(g, kind, h=H):
    """home, away, tie markets, or None if any is unusable"""
    m = {r["home"]: r for r in by.get((g, kind), []) if ok(r, h)}
    return (m[True], m[False], m[None]) if len(m) == 3 else None


def winner(kind, who, h=H, keep=lambda *a: True):
    out = []
    for g in ids:
        t = three(g, kind, h)
        if not t:
            skipped[kind] = skipped.get(kind, 0) + 1
            continue
        hm, aw, tie = t
        if not keep(g, hm, aw, tie):
            continue
        if who in ("fav", "dog"):
            if abs(mid(hm, h) - mid(aw, h)) < 1e-9:      # dead even: no favorite
                continue
            r = hm if (mid(hm, h) > mid(aw, h)) == (who == "fav") else aw
            b = pay(r, h=h)
        else:
            b = pay({"home": hm, "away": aw, "tie": tie, "notie": tie}[who], "no" if who == "notie" else "yes", h)
        if b: out.append(b)
    return out


def near(g, kind, h=H):
    c = [r for r in by.get((g, kind), []) if ok(r, h)]
    return min(c, key=lambda r: (round(abs(mid(r, h) - .5), 4), r["ticker"])) if c else None


def total(kind, side, h=H, keep=lambda *a: True):
    out = []
    for g in ids:
        r = near(g, kind, h)
        if r and keep(g, r):
            b = pay(r, "yes" if side == "over" else "no", h)
            if b: out.append(b)
    return out


def spread(kind, win, who, h=H):
    out = []
    for g in ids:
        t, r = three(g, win, h), near(g, kind, h)
        if not t or not r or abs(mid(t[0], h) - mid(t[1], h)) < 1e-9:
            continue
        favhome = mid(t[0], h) > mid(t[1], h)
        b = pay(r, "yes" if (r["home"] == favhome) == (who == "fav") else "no", h)
        if b: out.append(b)
    return out


def tired(kind, how="no", h=H):
    """exactly one team played yesterday: bet on it not winning the period"""
    out = []
    for g in ids:
        s, t = sched.get(g), three(g, kind, h)
        if not s or not t or (s["home_rest"] == 1) == (s["away_rest"] == 1):
            continue
        r = t[0] if s["home_rest"] == 1 else t[1]
        o = t[1] if s["home_rest"] == 1 else t[0]
        b = pay(r, "no", h) if how == "no" else pay(o, "yes", h)
        if b: out.append(b)
    return out


LISTED = [
    ("First-half winner: buy the favorite", lambda: winner("1H", "fav")),
    ("First-half winner: buy the underdog", lambda: winner("1H", "dog")),
    ("First half ends tied: buy the tie", lambda: winner("1H", "tie")),
    ("First-quarter winner: buy the favorite", lambda: winner("1Q", "fav")),
    ("First-quarter winner: buy the underdog", lambda: winner("1Q", "dog")),
    ("First quarter ends tied: buy the tie", lambda: winner("1Q", "tie")),
    ("First-half spread: take the favorite", lambda: spread("1HSPREAD", "1H", "fav")),
    ("First-half spread: take the underdog", lambda: spread("1HSPREAD", "1H", "dog")),
    ("First-half total: bet the over", lambda: total("1HTOTAL", "over")),
    ("First-half total: bet the under", lambda: total("1HTOTAL", "under")),
    ("First-quarter total: bet the over", lambda: total("1QTOTAL", "over")),
    ("First-quarter total: bet the under", lambda: total("1QTOTAL", "under")),
    ("Fourth-quarter total: bet the over", lambda: total("4QTOTAL", "over")),
    ("Fourth-quarter total: bet the under", lambda: total("4QTOTAL", "under")),
    ("Second-half total: bet the over", lambda: total("2HTOTAL", "over")),
    ("Second-half total: bet the under", lambda: total("2HTOTAL", "under")),
    ("Bet against a team that played last night, first half", lambda: tired("1H")),
    ("Bet against a team that played last night, first quarter", lambda: tired("1Q")),
    ("Home team to win the first quarter", lambda: winner("1Q", "home")),
]


# ---- own ideas, picked on the early part only (see ideas.py)
def line(rs, h=H):
    """the points number where the price would be exactly 50 cents, from the four prices nearest 50"""
    c = sorted((r for r in rs if ok(r, h)), key=lambda r: abs(mid(r, h) - .5))[:4]
    if len(c) < 2: return None
    a, b = np.polyfit([mid(r, h) for r in c], [r["strike"] for r in c], 1)
    return a * .5 + b


SHARE = .5123745 + .002          # the usual first-half share of the game line in the early part, plus a little


def high_half():
    game = {}
    for r in lab.board("nba"):
        if r["kind"] == "TOTAL": game.setdefault(r["id"], []).append(r)
    def keep(g, r):
        a, b = line(game.get(g, [])), line(by[g, "1HTOTAL"])
        return bool(a and b and b / a > SHARE)
    return total("1HTOTAL", "under", keep=keep)


def follow():
    out = []
    for g in ids:
        a, b = three(g, "1H", 1), three(g, "1H", 6)
        if a and b:
            d = (mid(a[0], 1) - mid(a[1], 1)) - (mid(b[0], 6) - mid(b[1], 6))
            if abs(d) >= .03:
                x = pay(a[0 if d > 0 else 1])
                if x: out.append(x)
    return out


OWN = [
    ("First-half under when the half line is high for the game line", high_half),
    ("First-half winner: buy the team the price moved toward", follow),
    ("Buy the first-half tie in evenly matched games", lambda: winner("1H", "tie", keep=lambda g, h, a, t: abs(mid(h) - mid(a)) < .12)),
]

if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(f(), "kalshi").items() if k != "cut"}) for n, f in LISTED + OWN], indent=1))
