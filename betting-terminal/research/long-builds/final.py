"""Prints the JSON list of every theory with lab.score, cost = our combo tool's own fair chance (not a market price)."""
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *
OWN = [
 ("Both teams' stars 25% past projection + game over", "game", (P(1,"PTS",True,True,1.25), P(1,"PTS",True,False,1.25), ("over",)), (1,)),
 ("Underdog wins + its top two both 25% past projection", "dog", (W, P(1,"PTS",True,True,1.25), P(2,"PTS",True,True,1.25)), (1,)),
 ("Favorite wins + its star's points + rebounds + assists", "fav", (W, P(1,"PTS"), P(1,"REB"), P(1,"AST")), (1,)),
]
def main():
    out = []
    for n, k, s, rk in LISTED + OWN:
        b = build(k, s, ranks=rk); r = lab.score(b, "seasons")
        out.append(dict(name=n, all=r["all"], early=r["early"], late=r["late"], multiplied=round(float(np.mean([x["alone"] for x in b])), 4),
                        tool=r["all"]["cost"], actual=r["all"]["hit"]))
        if "-v" in sys.argv: show(n, b)
    return out
if __name__ == "__main__":
    print(json.dumps(main()))
