"""Prints every theory's score. Run: PYTHONPATH=<repo> python3 final.py"""
import json, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from base import *
NAMES = {"1": "Top rebounder over in the lowest-total games", "2": "Lead guard assists over in the highest-total games", "3": "Rebounds under for the team's top scorer",
         "4": "Assists over for the underdog's lead guard", "5yes": "10+ rebounds YES for players projected 8 to 11", "5no": "10+ rebounds NO for players projected 8 to 11",
         "6yes": "10+ assists YES for players projected 7 to 10", "6no": "10+ assists NO for players projected 7 to 10", "7": "Rebounds over for the big favorite's top rebounder",
         "A": "Assists over for strong rebounders", "B": "Top rebounder over in every game", "C": "Assists over when Kalshi is no pricier than DraftKings"}
def own():
    bigs = bets([(p, "AST", "yes") for ps in TEAM.values() for p in ps if p["proj"]["REB"] >= 7])
    every = bets([(top(ps, "REB"), "REB", "yes") for ps in TEAM.values()])
    gap = []
    for r in B:                       # quote at tip-off, because DraftKings' line is its closing one
        v = LINE.get((r["id"], r["pid"], r["kind"]))
        if r["kind"] == "AST" and v and v["line"] == r["strike"] and ok(r["q"][0]):
            c = lab.buy(r["q"][0], "yes")
            if c and c <= v["over"]: gap.append(lab.bet(r["day"], r["id"], c, r["won"]))
    return dict(A=bigs, B=every, C=gap)
if __name__ == "__main__":
    out, o = listed(); out.update(own())
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(out[c]).items() if k != "cut"}) for c, n in NAMES.items()], indent=1))
