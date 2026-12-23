"""Prints every parlay theory's score. Run from betting-terminal with PYTHONPATH=. (base.py sits next to this file)."""
import json
from base import *

THEORIES = [
    ("The two biggest favorites of the night", lambda: biggest(2)),
    ("The three biggest favorites of the night", lambda: biggest(3)),
    ("The four biggest favorites of the night", lambda: biggest(4)),
    ("Two favorites between -200 and -400", lambda: every(2, FAV)),
    ("Two underdogs between +120 and +250", lambda: every(2, DOG)),
    ("Three underdogs between +120 and +250", lambda: every(3, DOG)),
    ("A favorite to win plus another game's under", fav_under),
    ("Climbing bet: one favorite against the spread", spread),
    ("Climbing bet: one short favorite paying 1.3x to 2.3x", lambda: every(1, isfav, 1.3, 2.3)),
    ("Climbing bet: two-favorite parlay paying 1.3x to 2.3x", lambda: every(2, isfav, 1.3, 2.3)),
    ("Two rested favorites facing teams that played last night", lambda: every(2, lambda l: l["fav"] and l["orest"] == 1 and (l["rest"] or 0) >= 2)),
    ("Two favorites that both lost their last game", lambda: every(2, lambda l: l["fav"] and (l["g"][l["side"] + "_last"] or 0) < 0)),
    ("The two biggest road favorites of the night", lambda: biggest(2, lambda l: l["side"] == "away")),
]

def run():
    out = []
    for name, f in THEORIES:
        b = f()
        s = lab.score(b, "seasons")
        r = dict(name=name, all=s["all"], early=s["early"], late=s["late"])
        if len(b[0]["legs"]) > 1:
            r.update(multiplied=round(sum(x["p"] for x in b) / len(b), 4), actual=s["all"]["hit"])
        out.append(r)
    return out

if __name__ == "__main__":
    print(json.dumps(run(), indent=1))
