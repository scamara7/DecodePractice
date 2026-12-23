"""PYTHONPATH=. python3 final.py : every team-total theory reported, as JSON."""
import json,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
def run():
    T=teams(1); fav=[t for t in T if t["win"]>.5]; dog=[t for t in T if t["win"]<.5]
    lit=[dict(t,at=t["m"]["strike"]) for t in T]
    opp=[]
    for g in G:
        if not g["total"] or g["spread"] is None: continue
        for home in (True,False):
            me,op=("home","away") if home else ("away","home")
            x=(g["hs"] if home else g["as_"])-(g["total"]/2-(1 if home else -1)*g["spread"]/2)
            if x and g[op+"_rest"]==1 and g[me+"_rest"]!=1: opp.append(lab.bet(g["day"],g["id"],.5238,int(x>0)))
    K,S="kalshi","seasons"
    return [("Every team over",kx(T,"yes"),K),("Every team under",kx(T,"no"),K),("Favorites over their team total",kx(fav,"yes"),K),
     ("Underdogs under their team total",kx(dog,"no"),K),("Underdogs over their team total",kx(dog,"yes"),K),
     ("Team on a back-to-back, under",kx([t for t in T if t["rest"]==1],"no"),K),
     ("Kalshi line 2+ points off DraftKings: buy the cheap side",kx(cheap(lit),side),K),
     ("Same, using Kalshi's true 50-cent point",kx(cheap(T),side),K),
     ("Five seasons: favorites over at -110",imp(True,True),S),("Five seasons: favorites under at -110",imp(True,False),S),
     ("Five seasons: underdogs over at -110",imp(False,True),S),("Five seasons: underdogs under at -110",imp(False,False),S),
     ("Rested team over when the opponent is on a back-to-back",opp,S),
     ("Big favorites (75%+ to win) under their team total",kx([t for t in T if t["win"]>=.75],"no"),K),
     ("Bet against high team totals priced 15 to 30 cents",kx([dict(t,m=r) for t in T for r in t["v"] if .15<=mid(r,1)<.3],"no"),K)]
def out(): return [dict(name=n,**{k:v for k,v in lab.score(b,s).items() if k!="cut"}) for n,b,s in run()]
if __name__=="__main__": print(json.dumps(out(),indent=1))
