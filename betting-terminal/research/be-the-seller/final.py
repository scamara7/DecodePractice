"""Selling Kalshi combos. Prints the scores; add `bank` to print the bankroll tables instead."""
import json, sys
import numpy as np
from edge import lab
from edge.pricing import unit_fee
C = lab.combos()
def sell(rows, k=1.0, fee=True):
    # seller puts up 1 - price (plus fee), gets $1 back if the combo misses. k = share of the real price he asks for
    return [lab.bet(r["day"], r["day"], 1 - r["price"] * k + (unit_fee(r["price"] * k) if fee else 0), 1 - r["won"]) for r in rows]
six, tiny = [r for r in C if r["n"] >= 6], [r for r in C if r["price"] < .05]
T = [("Sell every combo", sell(C)),
     ("Sell combos with six legs or more", sell(six)),
     ("Sell combos priced under 5 cents", sell(tiny)),
     ("Sell same-game combos", sell([r for r in C if r["same"]])),
     ("Sell combos spread across different games", sell([r for r in C if not r["same"]])),
     ("Sell only combos priced 10%+ above our fair chance", sell([r for r in C if r["price"] >= 1.10 * r["p"]])),
     ("Sell only combos priced 25%+ above our fair chance", sell([r for r in C if r["price"] >= 1.25 * r["p"]])),
     ("Sell combos with eight legs or more", sell([r for r in C if r["n"] >= 8])),
     ("Sell six legs or more, but 5% cheaper than the winning price", sell(six, .95)),
     ("Sell under-5-cent combos, 10% cheaper than the winning price", sell(tiny, .90))]
def run(x):
    best = cur = 0
    for v in x: cur = cur + 1 if v else 0; best = max(best, cur)
    return best
def bank(name, bets, rng):
    by = {}
    for b in bets: by.setdefault(b["day"], []).append(b["won"] / b["cost"] - 1)
    days = sorted(by); g = [np.array(by[d]) for d in days]; x = np.array([v.mean() for v in g]) * 1000
    eq = np.r_[0, np.cumsum(x)]; dd = np.maximum.accumulate(eq) - eq; under = run(dd > 1e-9)
    out = dict(name=name, nights=len(x), per_night=round(x.mean(), 2), median=round(float(np.median(x)), 2), losing=int((x < 0).sum()), worst=(days[int(x.argmin())], round(x.min(), 0), len(g[int(x.argmin())])),
               worst10=round(min([v for v, w in zip(x, g) if len(w) >= 10], default=0), 0), losing_run=run(x < 0), biggest_slide=round(dd.max(), 0), nights_underwater=under)
    # a person fills 10 at random a night; whole or part of bankroll at risk, 50 nights, compounding. Resample nights.
    for frac in (1, .25, .1):
        end, low = [], []
        for _ in range(3000):
            r = np.array([rng.choice(g[i], 10).mean() for i in rng.integers(0, len(g), 50)])
            w = 1000 * np.cumprod(1 + frac * r); end.append(w[-1]); w = np.r_[1000, w]; low.append((1 - w / np.maximum.accumulate(w)).max())
        out[f"risk{frac}"] = dict(end_med=round(float(np.median(end))), end_5th=round(float(np.percentile(end, 5))), lose=round(float(np.mean(np.array(end) < 1000)), 3),
                                  slide_med=round(float(np.median(low)), 3), slide_95=round(float(np.percentile(low, 95)), 3), halved=round(float(np.mean(np.array(low) >= .5)), 3))
    return out
if __name__ == "__main__":
    if "bank" in sys.argv:
        rng = np.random.default_rng(1)
        for n, b in T: print(json.dumps(bank(n, b, rng)))
        print("no fee", [(n, lab.score(sell(R, 1, False))["all"]) for n, R in (("all", C), ("six", six), ("tiny", tiny))])
        # one collateral pool filled in proportion to what buyers traded
        w = np.array([r["vol"] * (1 - r["won"] - (1 - r["price"]) - unit_fee(r["price"])) for r in C]); s = np.array([r["vol"] * (1 - r["price"]) for r in C])
        print("weighted by contracts traded", w.sum() / s.sum()); print("hits under 5c", sum(r["won"] for r in tiny), "6+", sum(r["won"] for r in six))
    else:
        print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b).items() if k != "cut"}) for n, b in T], indent=1))
