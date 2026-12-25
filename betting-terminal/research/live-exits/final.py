"""Prints a JSON list of {name, all, early, late} for every theory reported. `--swings` also shows how each exit changes the ride."""
import json, os, sys
from core import LISTED, half, lab, rest, run, swings
def ahead(g, s): return g["mins"][g["at"]["half"]]["lead"] * (1 if s == "yes" else -1)
behind = lambda g, s, p: half(g, s, p) if ahead(g, s) < 0 else None
OWN = [("fav", "Favorites: leave a sell order 5 cents up", rest(lambda p: p + .05)),
       ("dog", "Underdogs: sell at halftime only if losing", behind),
       ("fav", "Favorites: sell at halftime only if losing", behind)]
if __name__ == "__main__":
    out = []
    for k, n, r in LISTED + OWN:
        b = run(k, r); s = lab.score(b, "kalshi")
        out.append(dict(name=n, **{x: s[x] for x in ("all", "early", "late")}))
        if "--swings" in sys.argv: print(n, {a: float(v) for a, v in swings(b).items()}, file=sys.stderr)
    print(json.dumps(out, indent=1))
