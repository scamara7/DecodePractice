"""Prints every resting-order theory's score. PYTHONPATH=. python3 final.py from betting-terminal. `detail` as an argument adds the take-the-ask comparison."""
import json, sys
from base import *
Z = lambda r: 0
M = lambda r: r["main"]
W = lambda r: 6 <= r["w"] <= 10
G = lambda r: r["kind"] == "GAME"
P = lambda r: r["kind"] in PROPS
T = [("Join the best bid on YES, every main line", M, "yes", Z),
     ("Join the best bid on NO, every main line", M, "no", Z),
     ("Bid the middle of the gap on YES, main lines", lambda r: M(r) and r["w"] >= 2, "yes", mid),
     ("Bid the middle of the gap on NO, main lines", lambda r: M(r) and r["w"] >= 2, "no", mid),
     ("Bid NO against longshots priced 3 to 15 cents", lambda r: 3 <= r["a"] <= 15, "no", Z),
     ("Bid on underdogs to win", lambda r: G(r) and r["mid"] < 50, "yes", Z),
     ("Bid on favorites to win", lambda r: G(r) and r["mid"] > 50, "yes", Z),
     ("Bid on player unders only", lambda r: M(r) and P(r), "no", Z),
     ("Beat the best YES bid by 3 cents when the gap is wide", W, "yes", lambda r: 3),
     ("Beat the best NO bid by 3 cents when the gap is wide", W, "no", lambda r: 3),
     ("Bid on near-certain player overs, 90 to 97 cents", lambda r: P(r) and 90 <= r["mid"] <= 97, "yes", Z),
     ("Bid on longshot player overs, 3 to 10 cents", lambda r: P(r) and 3 <= r["mid"] <= 10, "yes", Z),
     ("Bid on points overs at each player's main line", lambda r: M(r) and r["kind"] == "PTS", "yes", Z)]
def run(detail=False):
    B, out = load(), []
    for n, f, s, k in T:
        R = [r for r in B if f(r)]
        o = lab.score([z for z in (rest(r, s, k(r)) for r in R) if z])
        d = {"name": n, **{e: o[e] for e in ("all", "early", "late")}}
        if detail:
            d["fill"] = round(o["all"]["n"] / len(R), 3)
            d["take"] = {e: (v.get("n"), v.get("roi")) for e, v in lab.score([z for z in (take(r, s) for r in R) if z]).items() if e != "cut"}
            d["take_filled"] = lab.score([take(r, s) for r in R if rest(r, s, k(r)) and take(r, s)])["all"].get("roi")
            d["never_filled_at_same_price"] = lab.score([allfill(r, s, k(r)) for r in R if not rest(r, s, k(r))])["all"].get("roi")
        out.append(d)
    return out
if __name__ == "__main__": print(json.dumps(run("detail" in sys.argv), indent=1))
