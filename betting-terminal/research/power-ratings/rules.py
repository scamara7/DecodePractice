from model import *
MINE = run(.04, 2, .65, 3, 30); SD = 13
BY = {g["id"]: g for g in G}
OK = [g for g in G if MINE[g["id"]][1] >= 10]           # skip the first weeks of the first season, when nobody has a rating


def ml(edge=None, ev=None, mix=0.0, keep=lambda g: True, fade=False, o=MINE, sd=SD):
    out = []
    for g in OK:
        if not keep(g): continue
        p = (1 - mix) * phi(o[g["id"]][0] / sd) + mix * g["p"]
        best = max(((p, 1 / g["pays_home"], g["margin"] > 0), (1 - p, 1 / g["pays_away"], g["margin"] < 0)), key=lambda s: s[0] - s[1] if ev is None else s[0] / s[1])
        if (best[0] - best[1] >= edge) if ev is None else (best[0] / best[1] - 1 >= ev):
            if fade: best = (0, 1 / g["pays_away"], g["margin"] < 0) if best[1] == 1 / g["pays_home"] and best[2] == (g["margin"] > 0) else (0, 1 / g["pays_home"], g["margin"] > 0)
            out.append(lab.bet(g["day"], g["id"], best[1], best[2]))
    return out


def ats(gap, keep=lambda g: True, fade=False, o=MINE):
    out = []
    for g in OK:
        if g["spread"] is None or not keep(g): continue
        d, r = o[g["id"]][0] + g["spread"], g["margin"] + g["spread"]
        if abs(d) >= gap and r:
            out.append(lab.bet(g["day"], g["id"], .5238, ((d > 0) == (r > 0)) != fade))
    return out


def kalshi(h, edge, o, sd, fade=False):
    """Buy YES on whichever team is priced at least `edge` under our chance, fee included."""
    best = {}
    for m in lab.board("nba"):
        q = m["q"][h] if m["kind"] == "GAME" else None
        c = lab.buy(q)
        if c is None or q[1] - q[0] > .1 + 1e-9 or m["id"] not in o: continue
        p = phi(o[m["id"]][0] / sd); p = p if m["home"] else 1 - p
        e = p - c
        if e >= edge and e > best.get(m["id"], (0,))[0]: best[m["id"]] = (e, lab.bet(m["day"], m["id"], c, m["won"]))
    return [b for _, b in best.values()]


def mine(h): return run(.04, 2, .65, 3, 30, lag=h)
def line(h): return run(.2, 2, .5, 2, learn="line", lag=h)
