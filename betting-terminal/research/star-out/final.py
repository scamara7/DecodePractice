"""Prints every theory's score as a JSON list. Run from the repo with PYTHONPATH=."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *
by = {g["id"]: g for g in G}
def ml(k, own):
    g = by[k[0]]; hm = k[1] == own
    return [lab.bet(g["day"], g["id"], 1 / g["pays_home" if hm else "pays_away"], float((g["margin"] > 0) == hm))]
mates = lambda K, h, f=lambda p: True: [b for k in K for p in here[k] if f(p) for st in STATS for b in prop(k, p["pid"], st, h)]
W = {1: "1 hour before", 0: "at tip-off"}
T = []
add = lambda name, bets, sort="kalshi": T.append((name, bets, sort))
for st, n in (("PTS", "Star out: best scorer left, points over"), ("AST", "Star out: best passer left, assists over"), ("REB", "Star out: best rebounder left, rebounds over")):
    for h in (1, 0): add(f"{n}, {W[h]}", [b for k in KEYS for b in prop(k, best(k, st), st, h)])
    add(f"{n}, DraftKings", [b for k in KEYS_DK for b in dk(k, best(k, st), st)])
for h in (1, 0): add(f"Star out: every teammate's overs, {W[h]}", mates(KEYS, h))
add("Star out: every teammate's overs, DraftKings", [b for k in KEYS_DK for p in here[k] for st in STATS for b in dk(k, p["pid"], st)])
for n, own in (("Star out: bet against his team", False), ("Star out: back his team to win", True)):
    for h in (1, 0): add(f"{n}, {W[h]}", [b for k in KEYS for b in take(games.get((k[0], k[1] == own)), h)])
    add(f"{n}, five seasons", [b for k in OUT for b in ml(k, own)], "seasons")
for h in (6, 12): add(f"Hindsight: teammates' overs {h} hours early", mates(KEYS, h))
add("Star out: overs on teammates ranked 4th or lower", mates(KEYS, 1, lambda p: p["rank"] >= 4))
add("Star out: 4th or lower teammates' overs, DraftKings", [b for k in KEYS_DK for p in here[k] if p["rank"] >= 4 for st in STATS for b in dk(k, p["pid"], st)])
add("Star played last game, out now: teammates' overs", mates([k for k in KEYS if OUT[k][0][3] == 0], 1))
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b, s).items() if k != "cut"}) for n, b, s in T], indent=1))
