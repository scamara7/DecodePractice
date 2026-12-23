import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *
mid = lambda m: sum(m["q"]) / 2
move = lambda g, m, j: mid(m) - mid(g["mins"][j - 1])
OWN = [("leading dog", lambda g, m, j: lateN(g, m, j) and g["fav"] is not None and (m["lead"] > 0) != g["fav"], lead, 1, 0),
       ("follow jump", lambda g, m, j: q4(m, 3) and j > 0 and abs(move(g, m, j)) >= .1499, lambda g, m, j: move(g, m, j) > 0, 1, 0),
       ("88-97", lambda g, m, j: q4(m, 3) and .8799 <= max(ask(m, True), ask(m, False)) <= .9701, lambda g, m, j: ask(m, True) > ask(m, False), 1, 0)]
NAMES = {"trail": "Late and close: buy the team that's behind", "lead": "Late and close: buy the team that's ahead", "fav": "Late and close: buy the pregame favorite",
         "dog": "Late and close: buy the pregame underdog", "home": "Late and close: buy the home team", "end trail": "Last 2 minutes, down 1 to 3: buy the team that's behind",
         "end lead": "Last 2 minutes, up 1 to 3: buy the team that's ahead", "tied fav": "Tied in the last 3 minutes: buy the pregame favorite",
         "long": "Last 3 minutes: buy any team priced 3 to 12 cents", "ot fav": "Overtime: buy the pregame favorite", "ot home": "Overtime: buy the home team",
         "leading dog": "Late and close: buy the underdog when it's ahead", "follow jump": "Last 3 minutes: follow a price jump of 15 cents or more",
         "88-97": "Last 3 minutes: buy the team priced 88 to 97 cents"}
def run():
    G, out = games(), []
    for k, w, s, d, b in LISTED + OWN:
        r = lab.score(make(G, w, s, d, None, b))
        out.append(dict(name=NAMES[k], **{x: r[x] for x in ("all", "early", "late")}))
    return out
if __name__ == "__main__": print(json.dumps(run(), indent=1))
