import sys,json
from own import *
L=[("His points price jumped, buy his other stats that didn't move",t1,"kalshi"),
("Star left the last game early: bet against his team that morning",t2,"kalshi"),
("Star left the last game early: teammates' points overs that morning",t3,"kalshi"),
("Star out: his two best teammates to be the game's top scorer",t4,"kalshi"),
("Star out: teammates to get a double-double",t5,"kalshi"),
("Close matchups: second-half over, because overtime counts",t6,"kalshi"),
("College: go with a price that moved 5+ cents since yesterday",t7,"cfb-kalshi"),
("College: bet against a team that just entered the rankings",t8,"cfb"),
("Combos whose legs got better in the hours before the buy",t9,"kalshi"),
("Lowball bids 10 cents under the price, six hours before",t10,"kalshi"),
("College: Kalshi 2+ cents cheaper than Polymarket, 1 hour before",t11,"cfb-kalshi"),
("Decided games: buy the leader at 96-98 cents, last 3 minutes",t12,"kalshi"),
("Star left the last game early: bet against his team on the spread",exit5,"seasons"),
("Points price moved 5+ cents: bet his other stats the same way",lambda:lag(mv=.05),"kalshi"),
("First home game after a 4+ game road trip: bet against them",trip,"seasons")]
print(json.dumps([dict(name=n,**{k:v for k,v in lab.score(f(),by).items() if k!="cut"}) for n,f,by in L]))
