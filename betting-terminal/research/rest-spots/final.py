import json
from core import *
def fav(g, s): return (g["p"] if s == "home" else 1 - g["p"]) > .5
OWN = {
 "Under when both teams have 3 or more days off": lambda: [b for g in G if rested(g, "home", 3) and rested(g, "away", 3) and (b := tot(g, False))],
 "Back a favorite with 3 or more days off, spread": lambda: run(lambda g, s: ats(g, s) if fav(g, s) and rested(g, s, 3) else None),
 "Home favorite vs a road team that played last night, spread": lambda: run(lambda g, s: ats(g, s) if s == "home" and b2b(g, "away") and ok(g) and g["spread"] < 0 else None),
}
if __name__ == "__main__":
    out = []
    for n, f in {**LISTED, **OWN}.items():
        r = lab.score(f(), "seasons")
        out.append(dict(name=n, all=r["all"], early=r["early"], late=r["late"]))
    print(json.dumps(out, indent=1))
