"""Were real Kalshi combos worth buying? Replays combos that traded, at the price paid plus the fee.

    python -m edge.combotest
"""
import json
import time

import numpy as np

from . import combo, config, espn
from .pricing import unit_fee


def load():
    table = json.loads(combo.FILE.read_text())["nba"]["table"]
    cs = json.loads((config.CACHE / "combos.json").read_text())
    px = json.loads((config.CACHE / "combo_legs.json").read_text())
    paid = json.loads((config.CACHE / "combo_first.json").read_text())
    starts = {}
    for g in espn.season_games("nba", config.LEAGUES["nba"]["season"]):
        day = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper()
        starts[day + g["away"]["abbr"] + g["home"]["abbr"]] = g["start"]
    out = []
    for c in cs:
        if c["t"] not in paid:                                    # nobody bought it in its first minutes
            continue
        c = dict(c, price=paid[c["t"]][0])
        legs = []
        for t, side in c["legs"]:
            q = px.get(f"{c['hour']}|{t}")
            x = combo.leg(t, side, (q[0] + q[1]) / 2) if q else None
            if not x or starts.get(x["game"], 0) < c["hour"] + 60:           # unknown price, or the game was already on
                break
            legs.append(x)
        if len(legs) != len(c["legs"]) or len(legs) > 12 or not .005 < c["price"] < .95:
            continue
        r = combo.price(legs, table, 40_000)
        if r["p"] <= 0:
            continue
        cost = c["price"] + unit_fee(c["price"])
        out.append(dict(price=c["price"], cost=cost, won=float(c["won"]), p=r["p"], alone=r["alone"], lift=r["lift"], n=len(legs), vol=c["vol"],
                        day=c["hour"] // 86400, same=len({x["game"] for x in legs}) == 1, linked=any(abs(v) > .05 for v in
                        combo.matrix(legs, table)[np.triu_indices(len(legs), 1)])))
    return out


def returns(rows):
    """Return per dollar when every combo gets the same stake, with a range from resampling whole evenings."""
    if not rows:
        return dict(n=0)
    by = {}
    for r in rows:
        by.setdefault(r["day"], []).append(r["won"] / r["cost"] - 1)
    g, rng = [np.array(v) for v in by.values()], np.random.default_rng(3)
    tot, cnt = np.array([v.sum() for v in g]), np.array([len(v) for v in g])
    i = rng.integers(0, len(g), (2000, len(g)))
    b = tot[i].sum(1) / cnt[i].sum(1)
    m = lambda k: round(float(np.mean([r[k] for r in rows])), 4)
    return dict(n=len(rows), paid=m("price"), fair=m("p"), alone=m("alone"), hit=m("won"), promised=round(float(np.mean([r["p"] / r["cost"] - 1 for r in rows])), 4),
                wins=int(sum(r["won"] for r in rows)), ret=round(float(tot.sum() / cnt.sum()), 4),
                **(dict(lo=round(float(np.percentile(b, 5)), 4), hi=round(float(np.percentile(b, 95)), 4)) if sum(r["won"] for r in rows) >= 10 else {}))


def run():
    rows = load()
    same = [r for r in rows if r["same"]]
    near = lambda lo, hi: [r for r in rows if lo <= r["price"] < hi]
    out = dict(generated=time.strftime("%Y-%m-%d"), n=len(rows), days=len({r["day"] for r in rows}), groups=[
        dict(name="All combos", **returns(rows)),
        dict(name="Same game", **returns(same)),
        dict(name="Different games", **returns([r for r in rows if not r["same"]])),
        dict(name="2 or 3 legs", **returns([r for r in rows if r["n"] <= 3])),
        dict(name="4 or 5 legs", **returns([r for r in rows if 4 <= r["n"] <= 5])),
        dict(name="6 or more legs", **returns([r for r in rows if r["n"] >= 6])),
        dict(name="About 10x to 12x (7¢ to 11¢)", **returns(near(.07, .11))),
        dict(name="Strong links (1.2x or more)", **returns([r for r in rows if r["lift"] >= 1.2])),
        dict(name="Working against each other (0.9x or less)", **returns([r for r in rows if r["lift"] <= .9]))],
        floors=[dict(floor=f, **returns([r for r in rows if r["p"] / r["cost"] - 1 >= f])) for f in (0, .05, .10, .15, .25)])
    # how much of the correlation do sellers already charge for? 0 = none of it, 1 = all of it
    L = [r for r in rows if abs(np.log(r["lift"])) > .05]
    if len(L) > 50:
        x, y = np.array([np.log(r["lift"]) for r in L]), np.array([np.log(r["price"] / r["alone"]) for r in L])
        k = np.polyfit(x, y, 1)
        out["charged"] = dict(share=round(float(k[0]), 3), markup=round(float(np.exp(k[1]) - 1), 4), n=len(L))
    return out


if __name__ == "__main__":
    r = run()
    (config.DATA / "backtest_combos.json").write_text(json.dumps(r, indent=1))
    print(r["n"], r["days"], r.get("charged"))
    for g in r["groups"] + r["floors"]:
        print(g)
