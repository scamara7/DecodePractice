"""python final.py  -> JSON list of every theory reported."""
import json
from own import *
def theories():
    for lg in ("nba", "cfb"): yield from listed(lg)
    B = lab.board("nba")
    yield "NBA: Over on a scorer whose props trade 3x his usual", surge(B, "yes", kinds=("PTS",)), "kalshi"
    yield "NBA: Bet YES when the quote is 5 to 10 cents wide", unsure(B, "yes"), "kalshi"
    yield "NBA: Favorite in the least-traded game of the night", quiet(B, "fav"), "kalshi"
def run():
    out = []
    for n, b, by in theories():
        s = lab.score(b, by); out.append(dict(name=n, all=s["all"], early=s["early"], late=s["late"]))
    return out
if __name__ == "__main__": print(json.dumps(run(), indent=1))
