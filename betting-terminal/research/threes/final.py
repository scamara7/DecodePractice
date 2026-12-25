"""Prints [{name, all, early, late}] for every threes theory. Run from the repo with PYTHONPATH=."""
import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *

NAMES = {"1a": "Over 1+ threes for players projected at 1.5 or more", "2a": "Under on 4+ threes", "2b": "Under on 5+ threes",
 "3": "Over his main threes line after a game with none", "4": "Under his main threes line after a game with five or more",
 "5a": "Over the main threes line for home players", "5b": "Over the main threes line for road players",
 "6": "Over the main threes line in high-total games", "7": "Our threes projection says 10% or better value",
 "o1": "Under his main threes line after a game with none", "o2": "Over 1+ threes when our projection also likes the price",
 "o3": "Kalshi threes price 6% better than DraftKings at tip-off"}

def everything():
    v = listed()
    v["o1"] = clean(bet(r, "no") for r in MAIN if r["p"] and r["p"]["prev"] and r["p"]["prev"]["t"] == 0)
    v["o2"] = model_bets(0, [r for r in B if r["strike"] == .5 and r["p"] and r["p"]["proj"]["3PT"] >= 1.5], 1, ("yes",))
    v["o3"] = []
    for r in B:
        l = DK.get((r["id"], r["pid"]))
        if not l or not l["over"] or l["line"] != r["strike"]: continue
        for s in ("yes", "no"):
            b = bet(r, s, 0)
            if b and (l["over"] if s == "yes" else 1 - l["over"]) / b["cost"] - 1 >= .06: v["o3"].append(b)
    return v

if __name__ == "__main__":
    print(json.dumps([dict(name=NAMES[k], **{s: x[s] for s in ("all", "early", "late")}) for k, b in everything().items() for x in [lab.score(b)]], indent=1))
