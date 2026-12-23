"""Kalshi against DraftKings' closing numbers on NBA games."""
from math import erf, sqrt
from edge import lab

G = {g["id"]: g for g in lab.games() if g["season"] == lab.SEASON}
B = [r for r in lab.board("nba") if r["kind"] in ("GAME", "SPREAD", "TOTAL", "TEAMTOTAL") and r["id"] in G]
SD_M, SD_T = 13.0, 19.0
SD_TEAM = sqrt(SD_M**2 + SD_T**2) / 2          # what those two errors imply for one team's score: 11.5


def above(x, mean, sd):
    return .5 * (1 - erf((x - mean) / sd / sqrt(2)))


def quotes(r, h):
    """[(side, all-in cost, won)] for a quote no wider than 10 cents."""
    q = r["q"].get(h)
    if not q or None in q or q[1] - q[0] > .1001:
        return []
    out = [("yes", lab.buy(q, "yes"), r["won"]), ("no", lab.buy(q, "no"), 1 - r["won"])]
    return [x for x in out if x[1] is not None]


def fair(r, sm=SD_M, st=SD_T, steam=SD_TEAM):
    """Chance of YES from DraftKings' numbers."""
    g = G[r["id"]]
    s = g["spread"] if r["home"] else -g["spread"]          # this team's spread
    if r["kind"] == "GAME":
        return g["p"] if r["home"] else 1 - g["p"]
    if r["kind"] == "SPREAD":
        return above(r["strike"], -s, sm)
    if r["kind"] == "TOTAL":
        return above(r["strike"], g["total"], st)
    return above(r["strike"], (g["total"] - s) / 2, steam)


def B_(r, cost, won, **k):
    return lab.bet(r["day"], r["id"], cost, won, t=r["ticker"], **k)


def winner(h, edge):
    return [B_(r, c, w) for r in B if r["kind"] == "GAME" for side, c, w in quotes(r, h) if side == "yes" and fair(r) - c > 0 and fair(r) - c >= edge]


def is_main(r, kind):
    g = G[r["id"]]
    if r["kind"] != kind:
        return False
    return r["strike"] == (g["total"] if kind == "TOTAL" else -g["spread"] if r["home"] else g["spread"])


def main_line(kind, h, cap=.48):
    return [B_(r, c, w, side=s) for r in B if is_main(r, kind) for s, c, w in quotes(r, h) if c < cap]


def curve(kinds, h, edge, **sd):
    return [B_(r, c, w, side=s, f=f) for r in B if r["kind"] in kinds for f in [fair(r, **sd)] for s, c, w in quotes(r, h) if (f if s == "yes" else 1 - f) - c >= edge]
