import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from moves import *

B = lab.board("nba")
K = lambda k: [r for r in B if r["kind"] == k]
T = [("Price rose 5+ cents: buy YES", run(B, 12, 1, .05, "yes")),
     ("Price rose 5+ cents: bet against it, buy NO", run(B, 12, 1, .05, "no")),
     ("Price fell 5+ cents: buy NO", run(B, 12, 1, .05, None, "no")),
     ("Price fell 5+ cents: buy the dip, YES", run(B, 12, 1, .05, None, "yes")),
     ("Big moves of 10+ cents: go with them", run(B, 12, 1, .10, "yes", "no")),
     ("Big moves of 10+ cents: bet against them", run(B, 12, 1, .10, "no", "yes")),
     ("Last-hour moves of 5+ cents: go with them at tip-off", run(B, 1, 0, .05, "yes", "no")),
     ("Moneyline moved 5+ cents: back the team money came in on", run(K("GAME"), 12, 1, .05, "yes")),
     ("Moneyline moved 5+ cents: back the team that got cheaper", run(K("GAME"), 12, 1, .05, None, "yes")),
     ("Player points moved 5+ cents: go with it", run(K("PTS"), 12, 1, .05, "yes", "no")),
     ("Player points moved 5+ cents: bet against it", run(K("PTS"), 12, 1, .05, "no", "yes")),
     ("Moneyline moved but the star's points didn't: buy the star", star_lag()),
     ("Player threes moved 5+ cents: go with it", run(K("3PT"), 12, 1, .05, "yes", "no")),
     ("Game total moved 5+ cents late in the day: bet against it", run(K("TOTAL"), 6, 1, .05, "no", "yes")),
     ("Moneyline moved but the team total didn't: buy the team total", lag("GAME", "TEAMTOTAL", team, 12, 1, .03))]
out = []
for n, b in T:
    s = lab.score(b)
    out.append(dict(name=n, all=s["all"], early=s["early"], late=s["late"]))
print(json.dumps(out, indent=1))
