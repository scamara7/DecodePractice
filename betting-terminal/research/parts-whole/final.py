import json, os, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rules import *
R=[("Player combo stat over when his three separate stats add up to more",pra(1.5,"yes")),
("Player combo stat under when his three separate stats add up to less",pra(1.5,"no")),
("Team total against its players' points added up",team(2)),
("Game total against the two team totals added up",total(2)),
("Spread against the gap between the two team totals",spread(2)),
("Hold both: player combo stat against his three separate stats",pra(1.5,None,True)),
("Hold both: team total against its players' points",team(2,True)),
("Hold both: game total against the two team totals",total(2,True)),
("Hold both: spread against the two team totals",spread(2,True)),
("Player combo stat when the parts are off by just half a point",pra(.5,None)),
("Game total when the team totals are off by just 0.3 points",total(.3)),
("Hold both: team total far from its usual gap to its players",team(6,True,True))]
if __name__=="__main__":
    out=[]
    for n,b in R:
        s=lab.score(b); out.append(dict(name=n,**{k:s[k] for k in("all","early","late")}))
    print(json.dumps(out,indent=1))
