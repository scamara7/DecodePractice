"""What each kind of ladder bet has really returned on Kalshi's NBA board, buying everything at the right price with no opinion about
which side is better. That is the bill a plan has to beat before it makes a cent.

    python -m edge.costs      # needs edge.boarddata nba and the downloads for edge.combotest
"""
import json
import time

from . import combotest, config, lab, ladder

FILE = config.DATA / "costs.json"
CLIMB = (1.28, 1.75)                         # the smallest and largest jump on the climb


def singles(low, high) -> dict:
    """Every contract, either side, whose price an hour before the game fell in this range."""
    out = []
    for r in lab.board("nba"):
        q = r["q"][1]
        for side in ("yes", "no"):
            c = lab.buy(q, side)
            if c and low <= (q[1] if side == "yes" else 1 - q[0]) <= high:
                out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"]))
    s = lab.score(out)["all"]
    return dict(n=s["n"], hit=s["hit"], cost=s["cost"], ret=s["roi"], lo=s["lo"], hi=s["hi"])


def combos(payout) -> dict:
    """Combos people really bought at about this payout."""
    rows = [x for x in combotest.load() if payout * .95 <= 1 / x["cost"] <= payout * 1.10]
    r = combotest.returns(rows)
    return dict(n=r["n"], hit=r["hit"], cost=round(sum(x["cost"] for x in rows) / len(rows), 4), ret=r["ret"], lo=r.get("lo"), hi=r.get("hi"))


def run() -> dict:
    rows = []
    for step, (_, pays) in ladder.SHOTS.items():
        rows += [dict(step=step, what="one contract", **singles(*ladder.band(pays))), dict(step=step, what="combo", **combos(pays))]
    rows.append(dict(step="climb", what="one contract", **singles(ladder.price_for(CLIMB[1]), ladder.price_for(CLIMB[0]))))
    every = combotest.returns(combotest.load())
    return dict(generated=time.strftime("%Y-%m-%d"), games=len({r["id"] for r in lab.board("nba")}), rows=rows, combos=dict(n=every["n"], ret=every["ret"]))


if __name__ == "__main__":
    d = run()
    FILE.write_text(json.dumps(d, indent=1))
    for r in d["rows"]:
        print(r)
