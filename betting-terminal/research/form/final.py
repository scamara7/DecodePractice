import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
def good(r): return r["streak"] <= -3 and r["played"] >= 15 and r["wins"] / r["played"] >= .55
T = [("Back a team off a 20+ point loss (spread)", ats, lambda r: r["last"] <= -20),
     ("Back a team off a 20+ point loss to win", ml, lambda r: r["last"] <= -20),
     ("Bet against a team off a 20+ point win (spread)", ats, lambda r: r["olast"] is not None and r["olast"] >= 20),
     ("Bet against win streaks of 5+ (spread)", ats, lambda r: r["ostreak"] >= 5),
     ("Bet against win streaks of 5+ (to win)", ml, lambda r: r["ostreak"] >= 5),
     ("Back teams on losing streaks of 5+ to win", ml, lambda r: r["streak"] <= -5),
     ("Revenge: back a team that lost to this opponent in last 30 days", ats, lambda r: any(m < 0 for m in r["meet"])),
     ("Ride win streaks of 3+ to win", ml, lambda r: r["streak"] >= 3),
     ("Back a good team that has lost 3+ straight (spread)", ats, good),
     ("Back a team off a loss in the playoffs (spread)", ats, lambda r: r["playoffs"] and r["last"] < 0),
     ("Big revenge: lost last meeting by 20+, back them to win", ml, lambda r: r["meet"] and r["meet"][-1] <= -20)]
def picks(f):
    return [r for r in ALL if r["last"] is not None and f(r)] if f not in FADES else [r for r in ALL if f(r)]
ALL = rows(); FADES = [T[i][2] for i in (2, 3, 4)]      # fading needs only the opponent's history
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(k_(picks(f)), "seasons").items() if k != "cut"}) for n, k_, f in T], indent=1))
