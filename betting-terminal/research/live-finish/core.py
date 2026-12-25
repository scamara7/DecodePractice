"""Late-game bets. Rows of lab.live() are carried on to the final horn: lab.live() stops a minute after the last SCORE CHANGE, so
'there is no next minute' would secretly tell you nobody scores again (and drop bets on trailing teams that lost)."""
import json
from edge import lab, config
from edge.pricing import unit_fee

def games():
    raw = json.loads((config.CACHE / "live_nba.json").read_text())
    out = []
    for g in lab.live():
        m, last = list(g["mins"]), g["mins"][-1]
        n = len(m)
        for t, b, a, v in raw[g["id"]]["quotes"]:
            if t > last["t"]:
                if a - b > .5: break                      # book emptied: game is over
                m.append(dict(last, t=t, min=last["min"] + (t - last["t"]) / 60, q=[b, a], vol=v))
        p = sum(g["pre"]) / 2
        out.append(dict(g, mins=m, seen=n, fav=None if abs(p - .5) < 1e-9 else p > .5))
    return out

def cost(q, home):
    """lab.buy, but a side offered at 1 cent with no bid ([0, .01]) can still be bought: leaving those out would hide losers."""
    c = lab.buy(q, "yes" if home else "no")
    if c is None and q[1] - q[0] <= .011:
        p = round(q[1] if home else 1 - q[0], 4)
        if .005 < p < .02: c = p + unit_fee(p)
    return c

def make(G, when, side, delay=1, skips=None, both=False):
    """First minute `when(g, m, j)` holds, buy `side(g, m, j)` (True = home) at the quote `delay` minutes later."""
    out = []
    for g in G:
        for s in ((True, False) if both else (None,)):
            for j, m in enumerate(g["mins"]):
                if not (when(g, m, j, s) if both else when(g, m, j)): continue
                h = s if both else side(g, m, j)
                if h is None: break
                why = None
                if j + delay >= len(g["mins"]): why = "no next minute"
                else:
                    q = g["mins"][j + delay]["q"]
                    if q[1] - q[0] > .1001: why = "wide"
                    else:
                        c = cost(q, h)
                        if c is None: why = "no offer"
                if why is None:
                    out.append(lab.bet(g["day"], g["id"], c, g["won"] if h else 1 - g["won"], home=h, j=j))
                elif skips is not None: skips.append((why, g["id"], h, g["won"]))
                break
    return out

ask = lambda m, h: m["q"][1] if h else 1 - m["q"][0]
q4 = lambda m, left: m["per"] == 4 and m["left"] <= left
late = lambda g, m, j: q4(m, 5) and abs(m["lead"]) <= 5
lateN = lambda g, m, j: late(g, m, j) and m["lead"] != 0
end = lambda g, m, j: q4(m, 2) and 1 <= abs(m["lead"]) <= 3
tied = lambda g, m, j: q4(m, 3) and m["left"] > 0 and m["lead"] == 0
long_ = lambda g, m, j, s: q4(m, 3) and .0299 <= ask(m, s) <= .1201
ot = lambda g, m, j: m["per"] >= 5
trail = lambda g, m, j: m["lead"] < 0
lead = lambda g, m, j: m["lead"] > 0
fav = lambda g, m, j: g["fav"]
dog = lambda g, m, j: None if g["fav"] is None else not g["fav"]
home = lambda g, m, j: True
LISTED = [("trail", lateN, trail, 1, 0), ("lead", lateN, lead, 1, 0), ("fav", late, fav, 1, 0), ("dog", late, dog, 1, 0), ("home", late, home, 1, 0),
          ("end trail", end, trail, 1, 0), ("end lead", end, lead, 1, 0), ("tied fav", tied, fav, 1, 0), ("long", long_, None, 1, 1), ("ot fav", ot, fav, 0, 0), ("ot home", ot, home, 0, 0)]
