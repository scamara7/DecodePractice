"""Prints [{name, all, early, late}] for every steals and blocks theory. Run from the repo with PYTHONPATH=."""
import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import base
from base import *
from screen import rest
base_rule = "1 hour before, gap 10c or less. "
near = "Take his %s line with the middle price nearest 50c and buy "
T = [ # key, name, rule, verdict-free reason, variants
 ("1 over steals", "Over his main steals line", base_rule + near % "steals" + "YES at the ask.", 1),
 ("1 over blocks", "Over his main blocks line", base_rule + near % "blocks" + "YES at the ask.", 1),
 ("1 over steals+blocks", "Over his main steals+blocks line", base_rule + near % "steals+blocks" + "YES at the ask.", 1),
 ("2 under steals", "Under his main steals line", base_rule + near % "steals" + "NO.", 1),
 ("2 under blocks", "Under his main blocks line", base_rule + near % "blocks" + "NO.", 1),
 ("2 under steals+blocks", "Under his main steals+blocks line", base_rule + near % "steals+blocks" + "NO.", 1),
 ("3 long yes", "Steals and blocks longshots at 3 to 15 cents", base_rule + "Buy YES on every steals, blocks or steals+blocks line whose ask is 3 to 15 cents.", 1),
 ("4 long no", "Bet against those 3 to 15 cent longshots", base_rule + "Buy NO on every steals, blocks or steals+blocks line whose YES ask is 3 to 15 cents.", 1),
 ("5 one plus", "At least one steal or one block at 50 to 80 cents", base_rule + "Buy YES on 1+ steals and 1+ blocks when the ask is 50 to 80 cents. Steals+blocks is left out because its lowest line is 2+.", 1),
 ("6a opp dog", "Steals over against a big underdog", base_rule + "Buy YES on his steals line nearest 50c when Kalshi gives his team an 80% or better chance to win at that moment.", 1),
 ("6b opp fav", "Steals over against a big favorite", base_rule + "Buy YES on his steals line nearest 50c when Kalshi gives his team a 20% or lower chance to win at that moment.", 1),
 ("7 guards blk under", "Blocks under on guards", base_rule + "Guard = projected for at least as many assists as rebounds. Buy NO on his blocks line nearest 50c.", 1),
 ("8a rate over", "Over when his record this season beats the price by 5 cents", base_rule + "Take the share of his earlier markets at that same line that paid YES since Nov 6, at least 5 of them. Buy YES if that share is 5+ cents above the ask.", 1),
 ("8b rate under", "Under when his record this season beats the price by 5 cents", base_rule + "Same record, at least 5 earlier markets at that line. Buy NO if the share that paid NO is 5+ cents above the NO price.", 1),
 ("9a buy stock", "Buy steals+blocks when cheaper than steals and blocks apart", base_rule + "Build his chance of each total from the middle prices on steals and on blocks, treated as unrelated (Poisson curve for unlisted lines). Buy YES if that beats ask plus fee.", 1),
 ("9b sell stock", "Sell steals+blocks when dearer than steals and blocks apart", base_rule + "Same worked-out chance. Buy NO on steals+blocks if the chance of NO beats the NO price plus fee.", 1),
 ("o1", "Bet against 3+ blocks", base_rule + "Buy NO on every 3+ blocks line.", 13),
 ("o2", "Offer 2+ or higher lines for sale 6 hours before", "6 hours before, gap 10c or less, lines of 2+ and up on all three stats. Offer to sell YES at the current ask and leave it. Counts as filled only if a bid later reaches that price before tip. Pay the smaller resting-order fee.", 4),
 ("o3", "Under after the price has fallen 4 cents or more", base_rule + "Buy NO on any steals, blocks or steals+blocks line whose middle price is 4+ cents lower than it was 6 hours before (that gap 10c or less too).", 4)]
def everything():
    v = listed()
    v["o1"] = bets([r for r in B if r["kind"] == "BLK" and r["strike"] == 2.5], "no")
    v["o2"] = rest([r for r in B if r["strike"] >= 1.5], "no", 6)
    v["o3"] = bets([r for r in B if quote(r) and quote(r, 6) and mid(r, 6) - mid(r) >= .04], "no")
    return v
if __name__ == "__main__":
    v = everything()
    print(json.dumps([dict(name=n, **{s: x[s] for s in ("all", "early", "late")}) for k, n, _, _ in T for x in [lab.score(v[k])]], indent=1))
