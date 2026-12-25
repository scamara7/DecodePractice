"""Underdog to win + its clear best player over his points. PYTHONPATH=. python final.py  (add -v for the working)"""
import json, sys
from functools import lru_cache
import numpy as np
from edge import lab, config
from edge.dogtest import both_over, _inv
from edge.pricing import unit_fee

LINK = json.loads((config.DATA / "backtest_dogs.json").read_text())["links"]["team wins|PTS|dog 1"]["r"]
STARS_CUT, W = "2026-10-20", 0.10 + 1e-9
fee = lambda p: p + unit_fee(p)
ok = lambda q: bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= W
mid = lambda q: (q[0] + q[1]) / 2

@lru_cache(1)
def board_pairs():
    """This season, 1 hour out. One row per underdog with a clear best player; s[k] = his market k strikes above the nearest."""
    pts, ml = {}, {}
    for b in lab.board("nba"):
        if b["kind"] == "PTS" and b["pid"]: pts.setdefault((b["id"], b["pid"]), []).append(b)
        if b["kind"] == "GAME": ml[b["id"], b["home"]] = b
    out = []
    for r in lab.players():
        if r["rank"] != 1 or r["gap"] is None or r["gap"] < 4: continue
        t, f, L = ml.get((r["id"], r["home"])), ml.get((r["id"], not r["home"])), sorted(pts.get((r["id"], r["pid"]), []), key=lambda b: b["strike"])
        if not t or not L or not ok(t["q"][1]) or mid(t["q"][1]) >= .5: continue
        i = min(range(len(L)), key=lambda j: abs(L[j]["strike"] - r["proj"]["PTS"]))
        s = {k: (L[i + k]["q"][1], L[i + k]["won"], L[i + k]["strike"]) for k in (0, 1, 2) if i + k < len(L) and ok(L[i + k]["q"][1])}
        out.append(dict(id=r["id"], day=r["day"], who=r["name"], proj=r["proj"]["PTS"], pts=r["PTS"], tq=t["q"][1], tw=t["won"], p=mid(t["q"][1]), team=t["q"][1][1],
                        fav=f["q"][1] if f and ok(f["q"][1]) else None, fw=f["won"] if f else None, s=s))
    return out

@lru_cache(1)
def star_pairs():
    """Last season and this one, last quote before the start. Last season has no Kalshi price on the team, so it uses the sportsbook's closing price."""
    proj = {(r["id"], r["name"]): r["proj"]["PTS"] for r in lab.players() if r["rank"] == 1}
    fav = {(g["id"], h): (g["pays_home"] if h else g["pays_away"]) for g in lab.games() for h in (True, False)}
    side = {(r["id"], r["name"]): r["home"] for r in lab.players() if r["rank"] == 1}
    got = {}
    for r in lab.stars():
        k = (r["id"], r["who"])
        if r["p"] >= .5 or k not in proj: continue
        x = got.setdefault(k, dict(id=r["id"], day=r["day"], who=r["who"], proj=proj[k], tw=int(r["won"]), p=r["p"], team=r["ml"] or 1 / r["pays"], book=not r["ml"],
                                   fav=None, favpay=fav[r["id"], not side[k]], fw=1 - int(r["won"]), s={}))
        x["s"][0 if abs(r["strike"] - proj[k]) <= 2.55 else 1] = ([r["bid"], r["ask"]], int(r["over"]), r["strike"])
    return list(got.values())

def rows(P, k=0, lo=0., hi=.5): return [r for r in P if k in r["s"] and lo <= r["p"] < hi]

def separate(P, k=0):
    out = []
    for r in rows(P, k):
        q, w, _ = r["s"][k]
        # a sportsbook price has its cut built in, so only the Kalshi price gets the fee
        out += [lab.bet(r["day"], r["id"], r["team"] if r.get("book") else fee(r["team"]), r["tw"]), lab.bet(r["day"], r["id"], lab.buy(q), w)]
    return out

def multiplied(P, k=0, lo=0., hi=.5):
    return [lab.bet(r["day"], r["id"], fee(r["team"] * r["s"][k][0][1]), r["tw"] * r["s"][k][1]) for r in rows(P, k, lo, hi)]

def seller(P, k=0):
    R = rows(P, k)
    a, b = np.array([r["p"] for r in R]), np.array([mid(r["s"][k][0]) for r in R])
    price = a * b * (both_over(-_inv(a), -_inv(b), LINK) / (a * b)) ** .94 * 1.11
    return [lab.bet(r["day"], r["id"], fee(float(c)), r["tw"] * r["s"][k][1]) for r, c in zip(R, price)]

def mirror(P, how):
    """The favorite to win + the underdog's star to stay under the strike nearest his projection."""
    out = []
    for r in rows(P):
        q, w, _ = r["s"][0]
        f = r["fav"][1] if r["fav"] else 1 / r["favpay"] if "favpay" in r else None      # last season: sportsbook close
        if f is None: continue
        u = 1 - q[0]
        if how == "seller":
            a, b = np.array([1 - r["p"]]), np.array([1 - mid(q)])
            c = float((a * b * (both_over(-_inv(a), -_inv(b), LINK) / (a * b)) ** .94 * 1.11)[0])
            out.append(lab.bet(r["day"], r["id"], fee(min(c, .98)), r["fw"] * (1 - w)))
            continue
        if how == "both": out.append(lab.bet(r["day"], r["id"], fee(f * u), r["fw"] * (1 - w)))
        else: out += [lab.bet(r["day"], r["id"], fee(f), r["fw"]), lab.bet(r["day"], r["id"], lab.buy(q, "no"), 1 - w)]
    return out

@lru_cache(1)
def five(): return [r for r in lab.players() if r["rank"] == 1 and r["gap"] is not None and r["gap"] >= 4 and r["win"] < .5]

def link(k, lo=0., hi=.5):
    """'cost' here is what multiplying says (team's fair chance x how often stars in that group got there), so 'roi' is the gain over multiplying."""
    R = [r for r in five() if lo <= r["win"] < hi]
    m = float(np.mean([r["win"] for r in R]) * np.mean([r["PTS"] > r["proj"]["PTS"] + k for r in R]))
    return [lab.bet(r["day"], r["id"], m, r["won"] and r["PTS"] > r["proj"]["PTS"] + k) for r in R]

def real(): return [lab.bet(r["day"], r["day"], r["cost"], r["won"]) for r in lab.combos() if r["dog"]]

def fair(P, k=0, lo=0., hi=.5): return float(np.mean([r["p"] * mid(r["s"][k][0]) for r in rows(P, k, lo, hi)]))

def mfair(P): return float(np.mean([(1 - r["p"]) * (1 - mid(r["s"][0][0])) for r in rows(P)]))

def theories():
    B, S, c = board_pairs(), star_pairs(), STARS_CUT
    T = [("Underdog and its star over, bought separately", separate(B), "kalshi", None),
         ("Bought separately, last season and this one", separate(S), c, None),
         ("Underdog + star over combo, prices just multiplied", multiplied(B), "kalshi", fair(B)),
         ("Multiplied combo, last season and this one", multiplied(S), c, fair(S)),
         ("Underdog + star over combo at sellers' real prices", seller(B), "kalshi", fair(B)),
         ("Combo at sellers' real prices, last season and this one", seller(S), c, fair(S)),
         ("Multiplied combo, small underdogs (35% to 50%)", multiplied(B, 0, .35, .5), "kalshi", fair(B, 0, .35, .5)),
         ("Small underdogs, last season and this one", multiplied(S, 0, .35, .5), c, fair(S, 0, .35, .5)),
         ("Multiplied combo, bigger underdogs (15% to 35%)", multiplied(B, 0, .15, .35), "kalshi", fair(B, 0, .15, .35)),
         ("Bigger underdogs, last season and this one", multiplied(S, 0, .15, .35), c, fair(S, 0, .15, .35)),
         ("Multiplied combo, star needs one strike more", multiplied(B, 1), "kalshi", fair(B, 1)),
         ("One strike more, last season and this one", multiplied(S, 1), c, fair(S, 1)),
         ("Multiplied combo, star needs two strikes more", multiplied(B, 2), "kalshi", fair(B, 2))]
    for k in (0, 3, 6, 10):
        T.append((f"How often: underdog wins + star beats projection by {k}+" if k else "How often: underdog wins + star beats his projection", link(k), "seasons", link(k)[0]["cost"]))
    for lo, hi, k in SPOTS:
        T.append((f"How often: {round(lo*100)}% to {round(hi*100)}% underdog wins + star beats by {k}+", link(k, lo, hi), "seasons", link(k, lo, hi)[0]["cost"]))
    T += [("Favorite wins and underdog's star under, separately", mirror(B, "sep"), "kalshi", None),
          ("Favorite wins + underdog's star under, multiplied", mirror(B, "both"), "kalshi", mfair(B)),
          ("Favorite + star under, multiplied, last season and this one", mirror(S, "both"), c, mfair(S)),
          ("Favorite + star under combo at sellers' real prices", mirror(S, "seller"), c, mfair(S)),
          ("Real combos people bought with an underdog + its star", real(), "kalshi", None)]
    return T

SPOTS = [(0, .15, 10), (.35, .5, 10)]

if __name__ == "__main__":
    out = [dict(name=n, **{k: v for k, v in lab.score(b, by).items() if k != "cut"}, **({"multiplied": round(m, 4)} if m else {})) for n, b, by, m in theories()]
    if "-v" not in sys.argv: print(json.dumps(out, indent=1))
    else:
        f = lambda d: f"n={d['n']} g={d.get('games')} hit={d.get('hit')} c={d.get('cost')} roi={d.get('roi')} [{d.get('lo')},{d.get('hi')}] p={d.get('p')}"
        for o in out: print(o["name"], o.get("multiplied")); [print("   ", k, f(o[k])) for k in ("all", "early", "late")]
        print("\nfive seasons grid: band, beat by, n, multiplied, actual, gain")
        for lo, hi in ((0, .15), (.15, .25), (.25, .35), (.35, .5)):
            for k in (0, 3, 6, 10):
                s = lab.score(link(k, lo, hi), "seasons"); a = s["all"]
                R=[r for r in five() if lo<=r["win"]<hi]
                print(lo, hi, k, a["n"], a["cost"], a["hit"], a["roi"], a["lo"], a["hi"], "| early", s["early"]["roi"], "late", s["late"]["roi"], "| wins", round(np.mean([r["won"] for r in R]),3), "fair", round(np.mean([r["win"] for r in R]),3), "over", round(np.mean([r["PTS"]>r["proj"]["PTS"]+k for r in R]),3))
