"""PYTHONPATH=. python3 final.py  -> JSON list of every theory with lab.score numbers"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *


def run():
    out = [("Free money between two strikes", freebets(free()[0]))]
    for k in KINDS:
        out += [(f"Buy outer {WORD[k]} strikes that look 3c+ cheap", outer(k, "yes")),
                (f"Bet NO on outer {WORD[k]} strikes that look 3c+ rich", outer(k, "no")),
                (f"Buy the longest {WORD[k]} strike", end(k, True)),
                (f"Buy the shortest {WORD[k]} strike", end(k, False)),
                (f"Buy the gap between neighboring {WORD[k]} strikes", gaps(k))]
    out.append(("Bet NO on every player's longest strike", sum((end(k, True, "no") for k in PROPS), [])))
    out.append(("Bet NO on combined-stats overs his separate stats don't support", pra("no", .02)))
    for k in PROPS:
        tune(k)
    out.append(("Buy outer player strikes 2c+ cheap for a typical Kalshi ladder", sum((outer(k, "yes", .02) for k in PROPS), [])))
    return out


if __name__ == "__main__":
    res = []
    for name, bets in run():
        s = lab.score(bets)
        res.append(dict(name=name, all=s["all"], early=s["early"], late=s["late"]))
    print(json.dumps(res, indent=1))
