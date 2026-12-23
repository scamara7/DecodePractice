import json, os, sys
from core import E, P, feegap, gap, lab, late_min, mid, moved, ok, run
g = lambda c: lambda r, h: gap(r, h, c)
hour = lambda r: late_min(r) == 0
near = lambda r, h: ok(r["q"][h]) and .35 <= mid(r["q"][h]) <= .65
T = [
 ("Kalshi 2+ cents cheaper than Polymarket, 6 hours out", run(g(.02), [6])),
 ("Kalshi 2+ cents cheaper than Polymarket, 1 hour out", run(g(.02), [1])),
 ("Kalshi 2+ cents cheaper than Polymarket, at tip-off", run(g(.02), [0])),
 ("Kalshi 3+ cents cheaper at any check, first time", run(g(.03), lab.HOURS)),
 ("Still 1+ cent cheaper after Kalshi's fee, 1 hour out", run(lambda r, h: feegap(r, h, .01), [1])),
 ("2+ cents cheaper, $20,000+ traded on Polymarket", run(g(.02), [6, 1, 0], lambda r: r["money"] >= 20000)),
 ("2+ cents cheaper, spreads and totals only", run(g(.02), [6, 1, 0], lambda r: r["kind"] != "GAME")),
 ("Kalshi moved 3+ cents alone: bet it comes back", run(lambda r, h: moved(r, "kalshi"), [1])),
 ("Polymarket moved 3+ cents alone: follow it on Kalshi", run(lambda r, h: moved(r, "poly"), [1])),
 ("1.5+ cents cheaper, near even, games starting on the hour", run(lambda r, h: gap(r, h, .015) if near(r, h) else None, [6, 3, 1, 0], hour)),
 ("Moneylines half a cent cheaper, games starting on the hour", run(g(.005), [6, 3, 1, 0], lambda r: hour(r) and r["kind"] == "GAME")),
 ("See a 2+ cent gap, pay Kalshi's next stored price", run(lambda r, h: gap(r, h, .02) if near(r, h) else None, [12, 6, 3, 1], pay_next=True)),
]
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b).items() if k != "cut"}) for n, b in T], indent=1))
