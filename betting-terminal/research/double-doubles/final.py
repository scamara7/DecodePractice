import json,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from core import *
S,R,C=setup(); D=[r for r in R if r["kind"]=="2D"]; T=[r for r in R if r["kind"]=="3D"]
pj=lambda r:PI[r["id"],r["pid"]]["proj"]
M=[r for r in D if "mine" in r]; L=[r for r in D if "lad" in r]; e=1e-9
mv=lambda r:(r["a"]+r["b"])/2-sum(r["q"][6])/2
TH=[("Double-double YES, priced 20 to 80 cents",bets([r for r in D if .2<=r["a"]<=.8],"yes")),
("Double-double NO, YES priced 20 to 80 cents",bets([r for r in D if .2<=r["a"]<=.8],"no")),
("Double-double YES on long shots under 20 cents",bets([r for r in D if r["a"]<.2],"yes")),
("Double-double NO on players priced over 60 cents",bets([r for r in D if r["a"]>.6],"no")),
("Triple-double YES, every player",bets(T,"yes")),
("Triple-double NO, every player",bets(T,"no")),
("Double-double YES when our own number is 5+ cents higher",bets([r for r in M if r["mine"]-r["a"]>=.05-e],"yes")),
("Double-double NO when our own number is 5+ cents lower",bets([r for r in M if r["b"]-r["mine"]>=.05-e],"no")),
("Double-double when his 10+ markets disagree by 4+ cents",bets([r for r in L if r["lad"]-r["a"]>=.04-e],"yes")+bets([r for r in L if r["b"]-r["lad"]>=.04-e],"no")),
("Double-double YES when his team is a 60%+ favorite",bets([r for r in D if r["win"] and r["win"]>=.6],"yes")),
("Double-double YES when his team is the underdog",bets([r for r in D if r["win"] and r["win"]<.5],"yes")),
("Double-double NO on passers (more assists than rebounds)",bets([r for r in M if pj(r)["AST"]>pj(r)["REB"] and r["a"]>.1],"no")),
("Double-double NO after the price rose 3+ cents since 6 hours out",bets([r for r in D if ok(r["q"][6]) and mv(r)>=.03],"no")),
("Double-double NO when our number and his 10+ markets both say rich",bets([r for r in L if r["b"]-max(r["lad"],r["mine"])>=.02],"no"))]
if __name__=="__main__":
    out=[]
    for n,x in TH:
        v=lab.score(x); out.append(dict(name=n,all=v["all"],early=v["early"],late=v["late"]))
    print(json.dumps(out,indent=1))
