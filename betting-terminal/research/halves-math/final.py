import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from theories import *
def run():
    W = list(winner_gaps("1H", H)); T = list(ladder_gaps("1HTOTAL", Link("1HTOTAL", C("TOTAL"), H), H))
    S = list(ladder_gaps("1HSPREAD", Link("1HSPREAD", C("SPREAD"), H), H)); Q = list(ladder_gaps("1QSPREAD", Link("1QSPREAD", C("SPREAD"), H), H))
    sets = []
    for h in (12, 6, 3, 1, 0): sets += [lab.bet(DAY[g], g, c, w) for _, g, c, w, _ in t8(h)[1]]
    follow = [atm(g, "1HTOTAL", "no" if low[AWAY[g]] else "yes", H) for g in G]
    return [("First-half winner 3+ cents under what the game price implies", bets(best(W, .03), H)),
            ("First-half winner 5+ cents under what the game price implies", bets(best(W, .05), H)),
            ("First-half over 4+ cents cheap against the full-game total", bets(best(T, .04, "above"), H)),
            ("First-half under 4+ cents cheap against the full-game total", bets(best(T, .04, "below"), H)),
            ("Two halves disagree with the full-game total: buy the cheap over", bets(t4(H)[0], H)),
            ("First quarter disagrees with first half: buy the cheap over", bets(t5(H), H)),
            ("First-half spread 2+ cents cheap against the full-game spread", bets(best(S, .02), H)),
            ("One first-half total 3+ cents out of line with its neighbors", bets(t7(H), H)),
            ("Half, quarter and game bets that lock in a sure profit", sets),
            ("First-half total cheap after allowing for who the visitors are", bets(habit("1HTOTAL", .02, H), H)),
            ("First-quarter spread 1+ cent cheap against the full-game spread", bets(best(Q, .01), H)),
            ("First-half under with slow-start visitors, over with the rest", bets([x for x in follow if x], H))]
if __name__ == "__main__":
    out = []
    for n, b in run():
        s = lab.score(b); s.pop("cut", None); out.append(dict(name=n, **s))
    print(json.dumps(out, indent=1))
