"""Kalshi NBA board, 1 hour before: YES and NO by price. Bands use the quoted price (before the fee): low end in, high end out."""
import json
from edge import lab

ROWS = [r for r in lab.board("nba") if r["q"][1] and r["q"][1][1] - r["q"][1][0] <= .1001]


def bets(side, lo, hi, kinds=None, wide=11):
    out = []
    for r in ROWS:
        if kinds and r["kind"] not in kinds:
            continue
        b, a = r["q"][1]
        c, p = lab.buy((b, a), side), round(100 * (a if side == "yes" else 1 - b))
        if c and lo <= p < hi and round(100 * (a - b)) <= wide:
            out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"]))
    return out


BANDS = [(1, 5), (5, 10), (10, 20), (20, 35), (35, 65), (65, 80), (80, 98)]
KINDS = {"games and spreads": ("GAME", "SPREAD"), "totals and team totals": ("TOTAL", "TEAMTOTAL"), "player props": ("PTS", "REB", "AST", "3PT", "PRA")}
T = [(f"Buy {s.upper()} at {l} to {min(h, 97)} cents, whole board", (s, l, h)) for s in ("yes", "no") for l, h in BANDS]
T += [(f"Buy {s.upper()} at 5 to 15 cents on {k}", (s, 5, 16, v)) for k, v in KINDS.items() for s in ("yes", "no")]
OWN = [("Bet unders priced 35 to 65 cents on totals and team totals", ("no", 35, 65, KINDS["totals and team totals"])),
       ("Buy underdogs to win the game at 10 to 35 cents", ("yes", 10, 35, ("GAME",))),
       ("Buy YES at 80 to 97 cents only when the gap is 1 cent", ("yes", 80, 98, None, 1))]


def main():
    out = []
    for n, a in T + OWN:
        s = lab.score(bets(*a))
        out.append(dict(name=n, all=s["all"], early=s["early"], late=s["late"]))
    return out


if __name__ == "__main__":
    print(json.dumps(main(), indent=1))
