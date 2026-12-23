"""Were real Kalshi combos worth buying? Replays combos that traded, at the price paid plus the fee.

    python -m edge.combotest      # needs edge.combodata, edge.dogdata logs and edge.boarddata nba to have run first
"""
import json
import re
import time

import numpy as np

from . import boarddata, combo, config, dogdata, espn, props
from .pricing import unit_fee


def code(name):
    """Kalshi's way of writing a player in a ticker: first initial, then the last name."""
    first, *rest = props.who(name).split()
    return (first[0] + "".join(rest)).upper()


def roles():
    """{(game, home?, player code): role} for this season, from the points lines that night."""
    dk, out = json.loads((config.CACHE / "dk_nba.json").read_text()), {}
    games = {g["id"]: g for g in espn.season_games("nba", config.LEAGUES["nba"]["season"])}
    for b in json.loads((config.CACHE / "nba_box.json").read_text()):
        g, line = games.get(b["id"]), dk.get(b["id"])
        if not g or not line:
            continue
        head = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"]["abbr"] + g["home"]["abbr"]
        for home in (True, False):
            pts = {r[0]: r[3] for r in b["rows"] if r[2] == "PTS" and r[1] == home}
            for pid, role in combo.rank(pts, (line["p"] if home else 1 - line["p"]) < .5).items():
                out[head, home, code(props.athlete(pid))] = role
    return out


PLAYER = re.compile(r"^KXNBA(PTS|REB|AST|3PT|PRA)-")


def man(ticker):
    """(game, player code) of a player market."""
    _, head, who, *_ = ticker.split("-")
    return head, re.sub(r"\d+$", "", who[3:])


def played(combos):
    """Everyone who got on the floor. When a player sits out, his markets pay a fair price instead of yes or no, and so do his
    combos, except the ones another leg already lost. Counting only those would make buyers look worse than they did."""
    head = {g["id"]: time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"]["abbr"] + g["home"]["abbr"]
            for g in espn.season_games("nba", config.LEAGUES["nba"]["season"])}
    logs = json.loads(dogdata.LOGS.read_text())[str(config.LEAGUES["nba"]["season"])]
    out = {(head[r[0]], code(name)) for name, rows in logs.values() for r in rows if r[0] in head and r[2] > 0}
    out |= {(head[b["id"]], code(props.athlete(r[0]))) for b in json.loads((config.CACHE / "nba_box.json").read_text()) for r in b["rows"]}
    out |= {man(t) for t in json.loads(boarddata.path("nba").read_text()) if PLAYER.match(t)}          # only yes/no results are kept there
    return out | {man(t) for c in combos if c["won"] for t, _ in c["legs"] if PLAYER.match(t)}         # a combo that won had everyone playing


def load(table=None, everyone=False):
    """Every combo somebody bought before its games began. everyone keeps the ones with a player who sat out."""
    table, role = table or combo.links("nba"), roles()
    cs = json.loads((config.CACHE / "combos.json").read_text())
    on = played(cs)
    cs = [c for c in cs if everyone or all(man(t) in on for t, _ in c["legs"] if PLAYER.match(t))]
    px = json.loads((config.CACHE / "combo_legs.json").read_text())
    paid = json.loads((config.CACHE / "combo_first.json").read_text())
    starts, homes, dk = {}, {}, json.loads((config.CACHE / "dk_nba.json").read_text())
    for g in espn.season_games("nba", config.LEAGUES["nba"]["season"]):
        head = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"]["abbr"] + g["home"]["abbr"]
        starts[head], homes[head] = g["start"], (dk.get(g["id"]) or {}).get("p", .5)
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
            if x["var"] == "stat":
                x["role"] = role.get((x["game"], x["home"], re.sub(r"\d+$", "", x["player"][3:])), ("dog" if x["home"] == (homes[x["game"]] < .5) else "fav") + " 3")
            legs.append(x)
        if len(legs) != len(c["legs"]) or len(legs) > 12 or not .005 < c["price"] < .95:
            continue
        r = combo.price(legs, table, 40_000)
        if r["p"] <= 0:
            continue
        cost = c["price"] + unit_fee(c["price"])
        out.append(dict(t=c["t"], price=c["price"], cost=cost, won=float(c["won"]), p=r["p"], alone=r["alone"], lift=r["lift"], n=len(legs), vol=c["vol"],
                        day=(c["hour"] - 5 * 3600) // 86400, same=len({x["game"] for x in legs}) == 1, dog=star_build(legs, "dog"), fav=star_build(legs, "fav"), linked=any(abs(v) > .05 for v in
                        combo.matrix(legs, table)[np.triu_indices(len(legs), 1)])))
    return out


def star_build(legs, side):
    """A team to win plus its own best player going over something: the build people call dog and star."""
    wins = [(x["game"], x["home"] == x["over"]) for x in legs if x.get("win") and (x["p"] < .5) == (side == "dog")]
    return any(x["var"] == "stat" and x["over"] and x["role"] == f"{side} 1" and (x["game"], x["home"]) in wins for x in legs)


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
    out = dict(generated=time.strftime("%Y-%m-%d"), n=len(rows), days=len({r["day"] for r in rows}), sat_out=len(load(everyone=True)) - len(rows), groups=[
        dict(name="All combos", **returns(rows)),
        dict(name="Same game", **returns(same)),
        dict(name="Different games", **returns([r for r in rows if not r["same"]])),
        dict(name="2 or 3 legs", **returns([r for r in rows if r["n"] <= 3])),
        dict(name="4 or 5 legs", **returns([r for r in rows if 4 <= r["n"] <= 5])),
        dict(name="6 or more legs", **returns([r for r in rows if r["n"] >= 6])),
        dict(name="About 10x to 12x (7¢ to 11¢)", **returns(near(.07, .11))),
        dict(name="Strong links (1.2x or more)", **returns([r for r in rows if r["lift"] >= 1.2])),
        dict(name="Working against each other (0.9x or less)", **returns([r for r in rows if r["lift"] <= .9])),
        dict(name="Underdog + its best player over", **returns([r for r in rows if r["dog"]])),
        dict(name="Favorite + its best player over", **returns([r for r in rows if r["fav"]]))],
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
