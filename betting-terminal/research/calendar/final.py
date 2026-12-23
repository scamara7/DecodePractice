import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rules import *
M = {10: "October", 11: "November", 12: "December", 1: "January", 2: "February", 3: "March", 4: "April", 5: "May", 6: "June"}
sel = lambda k: [g for g in G if g[k]]
hf = [g for g in G if g["home_first"] and g["pays_home"] < g["pays_away"]]
def theories():
    t = [("Underdogs to win in the first two weeks", ml(sel("wk1"), "dog")),
         ("Unders in the first two weeks", tot(sel("wk1"), False)),
         ("Overs in the first two weeks", tot(sel("wk1"), True)),
         ("Home favorites to win, first game after the All-Star break", ml(hf, "fav")),
         ("Home favorites on the spread, first game after the All-Star break", [b for g in hf for b in ats(g, True)]),
         ("Last two weeks: bet against bad teams on the spread", fade(sel("end"))),
         ("Last two weeks: underdogs to win", ml(sel("end"), "dog")),
         ("NBA Cup games: favorites to win", ml(sel("cup"), "fav")),
         ("NBA Cup games: favorites on the spread", spread(sel("cup"), "fav")),
         ("NBA Cup games: unders", tot(sel("cup"), False))]
    t += [(f"Home teams to win in {n}", ml([g for g in G if g["month"] == m and not g["neutral"]], "home")) for m, n in M.items()]
    t += [("Christmas week: unders", tot(sel("xmas"), False)), ("Christmas week: underdogs to win", ml(sel("xmas"), "dog"))]
    t += [("Unders in the first week after the All-Star break", tot(sel("post"), False)),
          ("Overs in the last two weeks of the season", tot(sel("end"), True)),
          ("Road teams on the spread in the last two weeks", [b for g in sel("end") for b in ats(g, False)])]
    return t
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b, "seasons").items() if k != "cut"}) for n, b in theories()]))
