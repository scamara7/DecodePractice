"""Prints every reported theory as JSON. Run from betting-terminal with PYTHONPATH=."""
import json
from base import *

ST, TT, FIT = ("SPREAD", "TOTAL"), ("TEAMTOTAL",), dict(sm=13.5, st=18.0, steam=11.3)      # FIT: average miss sizes in the four seasons before this one


def best(kinds, edge, near=.5):
    d = {}
    for b in curve(kinds, 0, edge, **FIT):
        v = (b["f"] if b["side"] == "yes" else 1 - b["f"]) - b["cost"]
        if abs(b["f"] - .5) <= near and (b["game"] not in d or v > d[b["game"]][0]):
            d[b["game"]] = (v, b)
    return [b for _, b in d.values()]


def at_dk(th):
    return [B_(r, .5238, w) for r in B if is_main(r, "SPREAD") and quotes(r, 0) for m in [sum(r["q"][0]) / 2]
            for p, w in ((m, r["won"]), (1 - m, 1 - r["won"])) if p >= th]


T = [("Winner cheaper on Kalshi than DraftKings, at tip-off", winner(0, 0)),
     ("Winner cheaper on Kalshi than DraftKings, 1 hour out", winner(1, 0)),
     ("Winner 2+ cents cheaper on Kalshi, at tip-off", winner(0, .02)),
     ("Winner 2+ cents cheaper on Kalshi, 1 hour out", winner(1, .02)),
     ("Same spread as DraftKings for under 48 cents, at tip-off", main_line("SPREAD", 0)),
     ("Same spread as DraftKings for under 48 cents, 1 hour out", main_line("SPREAD", 1)),
     ("Same total as DraftKings for under 48 cents, at tip-off", main_line("TOTAL", 0)),
     ("Same total as DraftKings for under 48 cents, 1 hour out", main_line("TOTAL", 1)),
     ("Any spread or total 4+ cents cheap, at tip-off", curve(ST, 0, .04)),
     ("Any spread or total 4+ cents cheap, 1 hour out", curve(ST, 1, .04)),
     ("Any spread or total 6+ cents cheap, at tip-off", curve(ST, 0, .06)),
     ("Any spread or total 6+ cents cheap, 1 hour out", curve(ST, 1, .06)),
     ("Team totals 4+ cents cheap, at tip-off", curve(TT, 0, .04)),
     ("Team totals 4+ cents cheap, 1 hour out", curve(TT, 1, .04)),
     ("One best-value spread per game, at tip-off", best(("SPREAD",), .01)),
     ("One best-value team total per game, near even money", best(TT, .01, .15)),
     ("Take DraftKings' spread on the side Kalshi leans to", at_dk(.51))]
out = []
for n, b in T:
    s = lab.score(b)
    out.append(dict(name=n, all=s["all"], early=s["early"], late=s["late"]))
if __name__ == "__main__":
    print(json.dumps(out, indent=1))
