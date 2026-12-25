"""Prints every near-certain theory with lab.score. `--money` adds the bankroll numbers on stderr."""
import json, sys
import numpy as np
from base import *

def book_favs():
    out = []
    for g in lab.games():
        for side in ("home", "away"):
            pay = g["pays_" + side]
            if pay and 1 / pay >= .85:
                out.append(lab.bet(g["day"], g["id"], 1 / pay, (g["margin"] > 0) == (side == "home")))
    return out

T = [("Anything costing 90 to 97 cents, an hour before tip", LISTED["1"], "kalshi"),
     ("Anything costing 90 to 97 cents, six hours before tip", LISTED["2"], "kalshi"),
     ("Bet NO on player longshots priced 3 to 10 cents", LISTED["3"], "kalshi"),
     ("Easy player lines: YES at 85 to 95 cents", LISTED["4"], "kalshi"),
     ("Bet NO on blowouts: team wins by 15 or more", LISTED["5"], "kalshi"),
     ("Safe-looking game and team totals, 85 to 97 cents", LISTED["6"], "kalshi"),
     ("Heaviest favorites to win, 85 cents and up", LISTED["7"], "kalshi"),
     ("Heaviest favorites at a sportsbook, five seasons", book_favs, "seasons"),
     ("Easy rebound and assist lines: YES at 80 to 84 cents", lambda: run(1, ("yes",), .80, .849, lambda r: r["kind"] in ("REB", "AST")), "kalshi"),
     ("Bet NO on rebound lines at 80 to 84 cents, six hours out", lambda: run(6, ("no",), .80, .849, lambda r: r["kind"] == "REB"), "kalshi")]

def money(name, b):
    """$1,000 split evenly over each night's bets, reset to $1,000 every day; and ten random $100 bets a night."""
    days = {}
    for x in b: days.setdefault(x["day"], []).append(x["won"] / x["cost"] - 1)
    span = (np.datetime64(max(days)) - np.datetime64(min(days))).astype(int) + 1 if len(days) > 1 else 1
    span = 47 if "2026-11-06" <= min(days) else span
    d = np.array([1000 * np.mean(v) for v in days.values()])
    rng = np.random.default_rng(1)
    sim = [sum(100 * rng.choice(v, min(10, len(v)), replace=False).sum() for v in days.values()) * 30 / span for _ in range(1000)]
    c = np.mean([x["cost"] for x in b]); h = np.mean([x["won"] for x in b])
    print(f"{name}: wins per loss needed {c/(1-c):.1f}, got {h/(1-h):.1f}; $ per 30 days split evenly {d.sum()*30/span:.0f}, worst night {d.min():.0f}, losing nights {np.mean(d<0):.2f}; ten $100 bets/night: avg {np.mean(sim):.0f}, 5-95% {np.percentile(sim,5):.0f} to {np.percentile(sim,95):.0f}, ahead {np.mean(np.array(sim)>0):.2f}", file=sys.stderr)

if __name__ == "__main__":
    out = []
    for name, f, by in T:
        b = f(); s = lab.score(b, by)
        out.append(dict(name=name, all=s["all"], early=s["early"], late=s["late"]))
        if "--money" in sys.argv: money(name, b)
    print(json.dumps(out, indent=1))
