"""Three and four leg same-game builds: multiplied vs our combo tool vs what happened.
"cost" handed to lab.score is the tool's own fair chance, so roi = how far reality beat (+) or missed (-) the tool."""
import numpy as np
from edge import lab, combo
T = combo.links("nba")
S = ("PTS", "REB", "AST", "3PT")
G = {g["id"]: g for g in lab.games()}
TEAM = {}
for r in lab.players():
    TEAM.setdefault((r["id"], r["home"]), {})[r["rank"]] = r
_c = {}
def hits(r, st, mult=1.0): return r[st] > r["proj"][st] * mult
def share(rank, st, mult=1.0, side=None):
    k = (rank, st, mult, side)
    if k not in _c:
        _c[k] = float(np.mean([hits(r, st, mult) for r in lab.players() if r["rank"] == rank and (side is None or (r["win"] < .5) == (side == "dog"))]))
    return _c[k]
def tier(rank): return 1 if rank == 1 else 2 if rank < 4 else 3
_p = {}
XS = np.linspace(.01, .99, 50)
def tool(legs, table=None):
    """combo.price, on a 50-point grid of the win chance (the only thing that varies game to game)."""
    i = next((k for k, x in enumerate(legs) if x.get("win")), None)
    key = (id(table), tuple(tuple(sorted((a, b) for a, b in x.items() if not (a == "p" and k == i))) for k, x in enumerate(legs)))
    if key not in _p:
        f = lambda v: combo.price([dict(x, p=v) if k == i else x for k, x in enumerate(legs)], table or T, 100_000)["p"]
        _p[key] = [f(v) for v in XS] if i is not None else f(None)
    v = _p[key]
    return v if i is None else float(np.interp(legs[i]["p"], XS, v))
def build(kind, spec, sided=False, table=None, ranks=(1,)):
    """kind: dog / fav / each / game. spec: tuples ("win",) ("cover",) ("over",) ("under",) ("p", mine?, rank or None, stat, up, mult)."""
    out = []
    for g in G.values():
        homes = [g["p"] < .5] if kind == "dog" else [g["p"] >= .5] if kind == "fav" else [g["spread"] < 0] if kind == "favs" and g["spread"] else \
                [True, False] if kind == "each" else [True] if kind == "game" else []
        for h in homes:
            for rk in ranks:
                # orient so that "our" side is home for the tool: links only care about same side or not
                legs, won, bad = [], True, False
                favsign = (1 if (g["spread"] or 0) < 0 else -1 if (g["spread"] or 0) > 0 else 0) * (1 if h else -1)
                for s in spec:
                    if s[0] == "win":
                        legs.append(dict(var="margin", win=True, home=True, fav=favsign, over=True, p=g["p"] if h else 1 - g["p"])); won &= (g["margin"] > 0) == h
                    elif s[0] == "cover":
                        if g["spread"] is None or g["margin"] + g["spread"] == 0: bad = True; break
                        legs.append(dict(var="margin", win=False, home=True, fav=favsign, over=True, p=.5)); won &= (g["margin"] + g["spread"] > 0) == h
                    elif s[0] in ("over", "under"):
                        if not g["total"] or g["points"] == g["total"]: bad = True; break
                        legs.append(dict(var="total", over=s[0] == "over", p=.5)); won &= (g["points"] > g["total"]) == (s[0] == "over")
                    else:
                        _, mine, rank, st, up, mult = s
                        rank = rank or rk
                        r = TEAM.get((g["id"], h == mine), {}).get(rank)
                        if not r: bad = True; break
                        dog = r["win"] < .5
                        q = share(rank, st, mult, ("dog" if dog else "fav") if sided else None)
                        legs.append(dict(var="stat", stat=st, home=mine, player=f"{mine}{rank}", role=f"{'dog' if dog else 'fav'} {tier(rank)}", over=up, p=q if up else 1 - q))
                        won &= hits(r, st, mult) == up
                if bad: continue
                for x in legs: x["game"] = "g"
                p = tool(legs, table)
                out.append(lab.bet(g["day"], g["id"], p, won, alone=float(np.prod([x["p"] for x in legs])), wp=g["p"] if h else 1 - g["p"]))
    return out
P = lambda rank, st, up=True, mine=True, mult=1.0: ("p", mine, rank, st, up, mult)
W = ("win",)
LISTED = [
 ("Underdog wins + best player's points + his rebounds", "dog", (W, P(1, "PTS"), P(1, "REB")), (1,)),
 ("Underdog wins + best player's points + game under", "dog", (W, P(1, "PTS"), ("under",)), (1,)),
 ("Favorite covers + star's assists + second player's threes", "favs", (("cover",), P(1, "AST"), P(2, "3PT")), (1,)),
 ("A star's points + his threes + game over", "each", (P(1, "PTS"), P(1, "3PT"), ("over",)), (1,)),
 ("One player's points + rebounds + assists", "each", (P(None, "PTS"), P(None, "REB"), P(None, "AST")), tuple(range(1, 11))),
 ("Underdog wins + its top two players' points", "dog", (W, P(1, "PTS"), P(2, "PTS")), (1,)),
 ("Underdog wins + star points + star assists + rival star under", "dog", (W, P(1, "PTS"), P(1, "AST"), P(1, "PTS", False, False)), (1,)),
 ("Both teams' best players over + game over", "game", (P(1, "PTS"), P(1, "PTS", True, False), ("over",)), (1,)),
]
def show(name, rows, cut=None):
    cut = cut or lab.cutoff("seasons")
    for lab_, s in (("all", rows), ("early", [r for r in rows if r["day"] < cut]), ("late", [r for r in rows if r["day"] >= cut])):
        m = lambda k: np.mean([r[k] for r in s])
        w = np.array([r["won"] for r in s]); d = w - np.array([r["cost"] for r in s])
        print(f"{name[:58]:58s} {lab_:5s} n={len(s):6d} mult={m('alone'):.4f} tool={m('cost'):.4f} real={m('won'):.4f} real/tool={m('won')/m('cost'):.3f} real/mult={m('won')/m('alone'):.3f} z={d.mean()/d.std()*len(d)**.5:+.1f}")
