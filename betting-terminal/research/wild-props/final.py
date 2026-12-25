"""Run from the repo: PYTHONPATH=. python3 .../wild-props/final.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *

def most_traded(kind):
    top = {}
    for m in B:
        if m["kind"] == kind and ok(m["q"][0]) and .1 <= mid(m["q"][0]) <= .9 and m["vol"] > top.get(m["id"], {"vol": 0})["vol"]:
            top[m["id"]] = m
    return [b for m in top.values() for b in [kal(m, "yes", 0)] if b]

T = {"round": "Fade the round number: no on 10, 20 or 30 points",
     "book": "Trust the sportsbook when it disagrees with Kalshi",
     "revenge": "Revenge game: points over against last season's team",
     "rust": "Rust: points under in the first game back",
     "role": "Minutes jumped lately, so take the points over",
     "tired": "Dead legs: under after 38+ minutes last night",
     "air": "Thin air: visitors' points unders in Denver and Utah",
     "matinee": "Afternoon tip: threes under",
     "scorer": "Friendly home scorekeeper: home assists over",
     "rematch": "Quick rematch: under on the guy who torched them"}

def rows():
    out = []
    for k, (a, b) in listed().items():
        name = T[k]
        out.append((k + "/K", name + " (Kalshi)", a))
        out.append((k + "/D", ("Trust Kalshi when it disagrees with the sportsbook" if k == "book" else name) + " (book)", b))
    out.append(("own-book5", "Trust the sportsbook only when it's 5 cents off", disagree(.05)[0]))
    out.append(("own-reb", "Join the crowd: most traded rebound prop, yes", most_traded("REB")))
    return out

if __name__ == "__main__":
    o = []
    for k, n, b in rows():
        s = lab.score(b)
        o.append(dict(name=n, all=s["all"], early=s["early"], late=s["late"]))
    print(json.dumps(o, indent=1))
