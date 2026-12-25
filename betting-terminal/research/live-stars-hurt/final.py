import json, os, sys
from core import *
def vs_score(g, M, j):
    s = sgn(M[j]["mid"] - M[j-3]["mid"], .04) if j >= 3 else 0
    return s if s and s * (M[j]["lead"] - M[j-3]["lead"]) < 0 else 0
L = LISTED
T = [("Quick 6-cent move, score barely changed: go with it", L["jump6"], 0, None), ("Quick 6-cent move, score barely changed: bet against it", L["jump6"], 1, None),
 ("Quick 10-cent move, score barely changed: go with it", L["jump10"], 0, None), ("Quick 10-cent move, score barely changed: bet against it", L["jump10"], 1, None),
 ("First-half 6-cent move without points: go with it", L["half1"], 0, None), ("First-half 6-cent move without points: bet against it", L["half1"], 1, None),
 ("6-cent move during a break: go with it", L["break6"], 0, None), ("6-cent move during a break: bet against it", L["break6"], 1, None),
 ("Price drifts 5 cents past the score in 10 minutes: go with it", L["drift"], 0, None), ("Price drifts 5 cents past the score in 10 minutes: fade it", L["drift"], 1, None),
 ("Price moves 5 cents in the first five minutes: go with it", L["first5"], 0, None), ("Price moves 5 cents in the first five minutes: fade it", L["first5"], 1, None),
 ("Burst of heavy trading moves the price: go with it", L["heavy"], 0, None), ("Burst of heavy trading moves the price: bet against it", L["heavy"], 1, None),
 ("Small 2-cent move during a break: bet against it", brk(.02), 1, None), ("Price moves the opposite way to the score: go with the price", vs_score, 0, None),
 ("Go with a quick 6-cent move, sell five minutes later", L["jump6"], 0, 5)]
def results():
    out = []
    for name, s, ag, hold in T:
        r = lab.score(run(s, ag, hold)); r.pop("cut"); out.append(dict(name=name, **r))
    return out
if __name__ == "__main__": print(json.dumps(results(), indent=1))
