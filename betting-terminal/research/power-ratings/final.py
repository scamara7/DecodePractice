import json, sys
from rules import *
T = [
 ("Our rating says 3+ points better than the moneyline", ml(.03), "seasons"),
 ("Our rating says 5+ points better than the moneyline", ml(.05), "seasons"),
 ("Our rating says 8+ points better than the moneyline", ml(.08), "seasons"),
 ("Our rating is 3+ points off the spread", ats(3), "seasons"),
 ("Our rating is 5+ points off the spread", ats(5), "seasons"),
 ("Average our rating with the market, bet at +3% value", ml(ev=.03, mix=.5), "seasons"),
 ("Our rating against Kalshi's price a day before", kalshi(24, .03, mine(24), SD), "kalshi"),
 ("Our rating against Kalshi's price 12 hours before", kalshi(12, .03, mine(12), SD), "kalshi"),
 ("3+ points off the spread, first 20 games of a season", ats(3, lambda g: min(g["home_played"], g["away_played"]) < 20), "seasons"),
 ("Bet against our rating when it's 8+ points off", ml(.08, fade=True), "seasons"),
 ("Rating built from past spreads, Kalshi 12 hours before", kalshi(12, .03, line(12), 12), "kalshi"),
]
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b, by).items() if k != "cut"}) for n, b, by in T], indent=1))
