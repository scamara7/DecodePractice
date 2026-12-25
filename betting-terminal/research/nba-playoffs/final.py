"""NBA playoffs theories. Series and game numbers are counted from the schedule; play-in games are not series games."""
import json, sys
from collections import defaultdict
from statistics import NormalDist
from edge import lab
VIG = 0.5238

def rows():
    S = defaultdict(list); out = []; out_ok = {}
    for g in sorted((g for g in lab.games() if g["playoffs"]), key=lambda g: g["start"]):
        if "Play-In" in g["notes"]: continue
        k = (g["season"], *sorted((g["home"], g["away"]))); past = S[k]
        r = dict(g, n=len(past) + 1, w={t: sum(x == t for x in past) for t in (g["home"], g["away"])}, prev=past[-1] if past else None,
                 first=bool("1st Round" in g["notes"]))
        assert f"Game {r['n']}" in g["notes"] and max(r["w"].values()) < 4
        r["lastg"] = S[k + ("g",)][-1] if past else None
        # two games (NYK-PHI and CLE-ORL on 2024-04-22) carry broken lines (total of 27.5, spread against the moneyline): no bets on them at all
        r["ok"] = abs(-g["spread"] / 12.5 - NormalDist().inv_cdf(g["p"])) < .4
        r["lastg_ok"] = out_ok.get(r["lastg"]["id"]) if past else None; out_ok[r["id"]] = r["ok"]
        past.append(g["home"] if g["margin"] > 0 else g["away"]); S[k + ("g",)].append(g); out.append(r)
    return out

def spread(g, team):
    if not g["ok"]: return []
    x = g["margin"] + g["spread"]
    if team != g["home"]: x = -x
    return [] if x == 0 else [lab.bet(g["day"], g["id"], VIG, x > 0)]
def ml(g, team):
    h = team == g["home"]
    return [lab.bet(g["day"], g["id"], 1 / g["pays_home" if h else "pays_away"], (g["margin"] > 0) == h)]
def tot(g, over):
    x = (g["points"] - g["total"]) * (1 if over else -1)
    return [] if x == 0 else [lab.bet(g["day"], g["id"], VIG, x > 0)]
def loser(g): return None if g["n"] == 1 else g["home"] if g["prev"] == g["away"] else g["away"]
def dog(g): return g["home"] if g["p"] < .5 else g["away"]
def d02(g): return g["n"] == 3 and g["w"][g["away"]] == 2 and g["p"] < .5

T = {
 "Back whoever lost the last game, with the points": lambda g: spread(g, loser(g)) if g["n"] > 1 else [],
 "Back whoever lost the last game to win": lambda g: ml(g, loser(g)) if g["n"] > 1 else [],
 "Home favorites in Game 1, laying the points": lambda g: spread(g, g["home"]) if g["n"] == 1 and g["p"] > .5 else [],
 "Home underdog down 0-2 in Game 3, with the points": lambda g: spread(g, g["home"]) if d02(g) else [],
 "Home underdog down 0-2 in Game 3, to win": lambda g: ml(g, g["home"]) if d02(g) else [],
 "Unders when a team can be knocked out": lambda g: tot(g, 0) if max(g["w"].values()) == 3 else [],
 "First-round underdogs to win": lambda g: ml(g, dog(g)) if g["first"] and g["p"] != .5 else [],
 "Road team after losing Game 1, with the points": lambda g: spread(g, g["away"]) if g["n"] == 2 and g["prev"] == g["home"] else [],
 "Overs in Game 1": lambda g: tot(g, 1) if g["n"] == 1 else [],
 # own ideas, picked from 13 looked at on the early seasons only (explore.py)
 "Home team that just lost, with the points": lambda g: spread(g, g["home"]) if g["n"] > 1 and loser(g) == g["home"] else [],
 "Over when the total drops 3+ from the last game": lambda g: tot(g, 1) if g["n"] > 1 and g["lastg_ok"] and g["total"] <= g["lastg"]["total"] - 3 else [],
 "Team facing elimination, with the points": lambda g: spread(g, min(g["w"], key=g["w"].get)) if max(g["w"].values()) == 3 > min(g["w"].values()) else [],
}
def run(f, R): return [b for g in R if g["ok"] for b in f(g)]
if __name__ == "__main__":
    R = rows()
    print(json.dumps([dict(name=k, **{s: v for s, v in lab.score(run(f, R), "seasons").items() if s != "cut"}) for k, f in T.items()], indent=1))
