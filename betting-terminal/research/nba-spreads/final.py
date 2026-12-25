"""Prints every reported theory's score. Own ideas were picked on the early seasons only, from 11 tried."""
import json
from common import *
prev, last = {}, {}                      # did this team lose its previous playoff game against this same opponent this season?
for r in sorted(SIDES, key=lambda r: r["g"]["start"]):
    if r["po"]:
        g = r["g"]; me, op = (g["home"], g["away"]) if r["home"] else (g["away"], g["home"])
        m = last.get((g["season"], me, op)); prev[r["id"], r["home"]] = m is not None and m < 0
        last[g["season"], me, op] = r["margin"]
OWN = [
 ("Playoffs: back the team that just lost to this opponent", ats(lambda r: prev.get((r["id"], r["home"]), False)), "seasons"),
 ("March and April: lay 10 or more with the big favorite", ats(lambda r: r["line"] <= -10 and r["day"][5:7] in ("03", "04") and not r["po"]), "seasons"),
 ("Underdogs in each team's first 10 games", ats(lambda r: r["line"] > 0 and r["g"]["home_played"] < 10 and r["g"]["away_played"] < 10), "seasons"),
]
def run():
    return [dict(name=n, **{k: v for k, v in lab.score(b, by).items() if k != "cut"}) for n, b, by in LISTED + OWN]
if __name__ == "__main__":
    print(json.dumps(run(), indent=1))
