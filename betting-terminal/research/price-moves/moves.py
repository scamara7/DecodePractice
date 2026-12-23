"""Shared pieces. A move is the change in the middle of the quote; bets always pay the ask plus the fee."""
from edge import lab
E = 1e-9


def mid(q):
    """Middle of a quote no wider than 10 cents, else None. Used only to spot a move, never as a price."""
    return (q[0] + q[1]) / 2 if q and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .10 + E else None


def move(r, a, b):
    x, y = mid(r["q"][a]), mid(r["q"][b])
    return None if x is None or y is None else y - x


def take(r, h, side):
    c = lab.buy(r["q"][h], side)
    return [] if c is None else [lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r, side=side)]


def run(rows, a, b, size, up=None, down=None, top=9):
    """Bet at hour b: `up` is the side to buy after a rise of `size` or more, `down` after a fall."""
    out = []
    for r in rows:
        m = move(r, a, b)
        if m is None:
            continue
        s = up if size - E <= m < top else down if -top < m <= -size + E else None
        if s:
            out += take(r, b, s)
    return out


def star_lag(big=.05, still=.02, a=6, b=0, flip=False):
    """Team moneyline moved `big`; its top projected scorer's points market (the one nearest 50c at hour a) moved under `still`."""
    star = {(p["id"], p["home"]): p["pid"] for p in lab.players() if p["rank"] == 1}
    pts, out = {}, []
    for r in lab.board("nba"):
        if r["kind"] == "PTS" and r["pid"] and star.get((r["id"], r["home"])) == r["pid"] and move(r, a, b) is not None:
            pts.setdefault((r["id"], r["home"]), []).append(r)
    for g in lab.board("nba"):
        if g["kind"] != "GAME":
            continue
        m, c = move(g, a, b), pts.get((g["id"], g["home"]))
        if m is None or abs(m) < big - E or not c:
            continue
        r = min(c, key=lambda x: (abs(mid(x["q"][a]) - .5), x["strike"]))
        if abs(move(r, a, b)) < still - E:
            out += take(r, b, "yes" if (m > 0) != flip else "no")
    return out


def lag(lead, follow, key, a, b, big, still=.02):
    """Something moved `big` in one market while a related market (nearest 50c at hour a) moved under `still`: buy the slow one the same way."""
    L, F, out = {}, {}, []
    for r in lab.board("nba"):
        if r["kind"] in (lead, follow) and key(r) and move(r, a, b) is not None:
            (L if r["kind"] == lead else F).setdefault(key(r), []).append(r)
    near = lambda c: min(c, key=lambda x: (abs(mid(x["q"][a]) - .5), x["strike"] or 0))
    for k, c in L.items():
        if k in F:
            m, r = move(near(c), a, b), near(F[k])
            if abs(m) >= big - E and abs(move(r, a, b)) < still - E:
                out += take(r, b, "yes" if m > 0 else "no")
    return out


person = lambda r: r["pid"] and (r["id"], r["pid"])
team = lambda r: (r["id"], r["home"])
