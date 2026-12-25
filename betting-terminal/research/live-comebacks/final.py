"""The favorite falls behind: buy it, or buy the team that is ahead. Prints JSON scores for every theory reported."""
import json
from edge import lab

def games(floor=.60):
    """One row per game with a favorite, everything turned round to the favorite's side."""
    for g in lab.live():
        mid = sum(g["pre"]) / 2
        home = mid >= .5
        p = mid if home else 1 - mid
        if p < floor - 1e-9:
            continue
        s = 1 if home else -1
        yield g, home, p, s

def price(m, home):
    mid = sum(m["q"]) / 2
    return mid if home else 1 - mid

def make(g, home, j, dog=False):
    """Buy at minute j's quote, on the favorite or on the other team."""
    if j is None or j >= len(g["mins"]):
        return []
    q = g["mins"][j]["q"]
    if q[1] - q[0] > .10 + 1e-9:
        return []
    yes = home != dog
    c = lab.buy(q, "yes" if yes else "no")
    return [] if c is None else [lab.bet(g["day"], g["id"], c, g["won"] if yes else 1 - g["won"], j=j, home=home)]

def brk(lo, hi, floor=.6, dog=False, at="half", side=None):
    out = []
    for g, home, p, s in games(floor):
        j = g["at"].get(at)
        if j is not None and (side is None or home == side) and lo <= -s * g["mins"][j]["lead"] <= hi:
            out += make(g, home, j, dog)
    return out

def first(test, floor=.6, dog=False):
    """First minute where test(minute, favorite's price before the tip, now, points behind) holds; pay the next minute."""
    out = []
    for g, home, p, s in games(floor):
        for j, m in enumerate(g["mins"]):
            if test(m, p, price(m, home), -s * m["lead"]):
                out += make(g, home, j + 1, dog)
                break
    return out

down = lambda per: (lambda m, p, now, b: m["per"] == per and b >= 10)
drop = lambda m, p, now, b: now <= p - .20 + 1e-9

LISTED = [
    ("Favorite down 5 to 9 at the half: buy it", lambda: brk(5, 9)),
    ("Favorite down 10 or more at the half: buy it", lambda: brk(10, 99)),
    ("Favorite down 1 to 4 at the half: buy it", lambda: brk(1, 4)),
    ("Big favorite (75%+) behind at the half: buy it", lambda: brk(1, 99, .75)),
    ("Favorite down 10+ in the first quarter: buy it", lambda: first(down(1))),
    ("Favorite down 10+ in the second quarter: buy it", lambda: first(down(2))),
    ("Favorite down 10+ in the third quarter: buy it", lambda: first(down(3))),
    ("Favorite's price drops 20 cents: buy it", lambda: first(drop)),
    ("Favorite's price drops under 50 cents: buy it", lambda: first(lambda m, p, now, b: now < .5 - 1e-9)),
    ("Underdog up 5 to 9 at the half: buy the underdog", lambda: brk(5, 9, dog=True)),
    ("Underdog up 10 or more at the half: buy the underdog", lambda: brk(10, 99, dog=True)),
    ("Favorite's price drops 20 cents: buy the underdog", lambda: first(drop, dog=True)),
]
OWN = [      # picked on the early part from 18 tries (9 rules, each side), see explore.py
    ("Underdog up 1 to 9 after three quarters: buy the underdog", lambda: brk(1, 9, at="q3", dog=True)),
    ("Road favorite behind at the half: buy the home underdog", lambda: brk(1, 99, side=False, dog=True)),
    ("Favorite falls 15 behind at any point: buy it", lambda: first(lambda m, p, now, b: b >= 15)),
]

if __name__ == "__main__":
    print(json.dumps([{"name": n, **{k: v for k, v in lab.score(f()).items() if k != "cut"}} for n, f in LISTED + OWN], indent=1))
