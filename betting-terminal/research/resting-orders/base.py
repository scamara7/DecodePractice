"""Rest a bid 6 hours before the game; it counts only if the market later traded all the way to it."""
from edge import lab
PROPS = ("PTS", "REB", "AST", "3PT", "PRA")
def c(x): return int(round(x * 100))
def load():
    out = []
    for r in lab.board("nba"):
        q = r["q"][6]
        if not q or not (0 < q[0] < q[1] < 1): continue
        b, a = c(q[0]), c(q[1])
        if not (1 <= b < a <= 99) or a - b > 10: continue
        r = dict(r, b=b, a=a, w=a - b, mid=(a + b) / 2)
        out.append(r)
    best = {}
    for r in out:      # one line per game (each team for moneyline and team total, each player for props)
        k = (r["id"], r["kind"], r["home"] if r["kind"] in ("GAME", "TEAMTOTAL") else None, r["name"])
        s = (abs(r["mid"] - 50), r["w"], r["ticker"])
        if k not in best or s < best[k][0]: best[k] = (s, r)
    main = {v[1]["ticker"] for v in best.values()}
    for r in out: r["main"] = r["ticker"] in main
    return out
def rest(r, side, better=0):
    """Join the best bid (or beat it by `better` cents). None if it never filled."""
    if side == "yes":
        x = r["b"] + better
        if not 1 <= x < r["a"] or not r["low"] or r["low"] > x / 100 + 1e-9: return None
        p, won = x / 100, r["won"]
    else:
        y = r["a"] - better
        if not r["b"] < y <= 99 or not r["high"] or r["high"] < y / 100 - 1e-9: return None
        p, won = 1 - y / 100, 1 - r["won"]
    return lab.bet(r["day"], r["id"], p + .0175 * p * (1 - p), won, t=r["ticker"])
def mid(r): return r["w"] // 2          # rounds to the cent that is cheaper for us
def take(r, side, h=6):
    k = lab.buy(r["q"][h], side)
    if k is None or r["q"][h][1] - r["q"][h][0] > .1001: return None
    return lab.bet(r["day"], r["id"], k, r["won"] if side == "yes" else 1 - r["won"], t=r["ticker"])
def allfill(r, side, better=0):
    p = (r["b"] + better) / 100 if side == "yes" else 1 - (r["a"] - better) / 100
    return lab.bet(r["day"], r["id"], p + .0175 * p * (1 - p), r["won"] if side == "yes" else 1 - r["won"])
