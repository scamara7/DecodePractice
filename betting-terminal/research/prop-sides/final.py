import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
SD = dict(PTS=6, REB=2.5, AST=2, PRA=8); SD["3PT"] = 1.2
def own(M):
    W = {}                                  # each team's chance from Kalshi's game market at the same hour
    for r in lab.board("nba"):
        if r["kind"] == "GAME" and ok(r["q"][1]): W[r["id"], r["home"]] = sum(r["q"][1]) / 2
    return [("Overs on players whose team is a big underdog", [r for r in M if W.get((r["id"], r["home"]), 1) <= .3], "yes"),
            ("Overs after the over got 3 cents cheaper that day", [r for r in M if ok(r["q"][6]) and r["mid"] - sum(r["q"][6]) / 2 <= -.03], "yes"),
            ("Overs when his past games point well above the line", [r for r in M if r["rank"] and (r["proj"] - r["strike"]) / SD[r["kind"]] > .3], "yes")]
def run():
    M = mains(); return [(n, bets(rows, s)) for n, rows, s in listed(M) + own(M)]
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b).items() if k != "cut"}) for n, b in run()], indent=1))
