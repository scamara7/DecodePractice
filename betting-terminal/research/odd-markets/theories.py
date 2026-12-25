from base import *
def ask(r, h=H): return (r["q"][h] or [0, 0])[1]
T = {}
CAND = [r for r in LEAD if r["q"][H]]
T["t1"] = bets([r for r in CAND if ask(r) >= .10])
T["t2"] = bets([r for r in CAND if 0 < ask(r) < .10], "no")
T["t3"] = bets(CAND, "no")
CLEAR = {(p["id"], p["pid"]): p for p in lab.players() if p["season"] == lab.SEASON and p["rank"] == 1 and (p["gap"] or 0) >= 4}
def underdog(p): return FAV.get(p["id"]) is not None and FAV[p["id"]] != p["home"]
STAR = [r for r in LEAD if (r["id"], r["pid"]) in CLEAR and underdog(CLEAR[r["id"], r["pid"]])]
T["t4"] = bets(STAR)
OT = rows("OT")
T["t5"], T["t6"] = bets(OT), bets(OT, "no")
def close(g):      # Kalshi's own line an hour out: the favorite is no better than 50-50 to win by more than 3.5
    f = FAV[g]
    if f is None: return True
    r = SPR[g].get((f, 3.5))
    if r and ok(r): return mid(r) <= .5
    w = next(GAME[g][s] for s in (True, False) if s in GAME[g]); m = mid(w)                    # no 3.5 line in the data: use the win price, 61% is about 3.5 points
    return max(m, 1 - m) <= .61
T["t7"] = bets([r for r in OT if close(r["id"])])
RACE = [r for r in rows("RACE") if FAV[r["id"]] is not None]
T["t8a"] = bets([r for r in RACE if r["home"] == FAV[r["id"]]])
T["t8b"] = bets([r for r in RACE if r["home"] != FAV[r["id"]]])
WM = rows("WINMARGIN")
T["t9a"] = bets([r for r in WM if r["home"] == FAV[r["id"]] and suf(r) in ("1TO5", "6TO10")])
T["t9b"] = bets([r for r in WM if suf(r) in ("21PLUS", "16TO25", "26PLUS")])
T["t9c"] = bets([r for r in WM if 0 < ask(r) < .10], "no")
LAD = {"1TO5": (None, 5.5), "6TO10": (5.5, 10.5), "11TO20": (10.5, 20.5), "21PLUS": (20.5, None), "11TO15": (10.5, 15.5), "16TO25": (15.5, 25.5), "26PLUS": (25.5, None), "11PLUS": (10.5, None)}
def leg(g, s, k): return GAME[g].get(s) if k is None else SPR[g].get((s, k))
def pairs(h=H, wide=False):
    """Each band next to the same band built from the spread ladder: (band, lower leg, upper leg or None)."""
    for r in WM:
        lo, hi = LAD[suf(r)]
        a, b = leg(r["id"], r["home"], lo), leg(r["id"], r["home"], hi) if hi else None
        if not a or (hi and not b): continue
        if all(lab.buy(x["q"][h]) and (wide or ok(x, h)) for x in (r, a, b) if x): yield r, a, b
def ladder(gap=.03, h=H, only=None):
    out = []
    for r, a, b in pairs(h):
        c = lab.buy(r["q"][h]); s = lab.buy(a["q"][h]) + (lab.buy(b["q"][h], "no") - 1 if b else 0)    # the pair always hands back $1, plus $1 more in the band
        assert a["won"] - (b["won"] if b else 0) == r["won"], (r, a, b)
        if min(c, s) > .005 and abs(c - s) >= gap - 1e-9 and (only is None or (c < s) == (only == "band")):
            out.append(lab.bet(r["day"], r["id"], min(c, s), r["won"], t=r["ticker"], band=c, ladder=s))
    return out
T["t10"] = ladder()
OWN = {"o1": bets([r for r in CAND if ask(r) >= .40]), "o2": bets([r for r in WM if ask(r) >= .20], "no"),
       "o3": bets([r for r in RACE if r["strike"] == 30 and r["home"] != FAV[r["id"]]])}
T.update(OWN)
