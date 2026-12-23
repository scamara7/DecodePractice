import json
from core import *
OWN={"Underdog wins + its own team total over":team(True),"Underdog wins + the favorite's team total under":team(False,True)}
S={n:link(rows(f)) for n,f in {**LINKS,**OWN}.items()}
BOARD=[("best player's points+rebounds+assists",dict(stat="PRA")),("best player's points",dict(stat="PTS")),("best player's threes",dict(stat="3PT"))]
P={}
for n,k in BOARD+[("OWN",dict(kind="TEAMTOTAL",opp=True,side="no"))]:
    for m,t in ((1.0,"seller just multiplies"),(1.11,"seller adds 11%")):
        if n=="OWN" and m==1: continue
        b=price(mark=m,**k); s=lab.score(b); s.pop("cut")
        w=np.array([(x["w"],x["leg"],x["ad"],x["al"]) for x in b]); a=w.mean(0)
        s["multiplied"]=round(float(a[0]*a[1]),4); s["actual"]=round(float((w[:,0]*w[:,1]).mean()),4)
        s["x"]=dict(dog=a[0],leg=a[1],ask_dog=a[2],ask_leg=a[3])
        P[("Kalshi: underdog + the favorite's team total under, " if n=="OWN" else f"Kalshi: underdog + {n}, ")+t]=s
S.update(P)
pn=list(P)
SHORT={pn[i]:x for i,x in enumerate(["Dog + star's pts+reb+ast on Kalshi, asks just multiplied","Dog + star's pts+reb+ast on Kalshi, seller adds 11%","Dog + star's points on Kalshi, asks just multiplied","Dog + star's points on Kalshi, seller adds 11%","Dog + star's threes on Kalshi, asks just multiplied","Dog + star's threes on Kalshi, seller adds 11%","Dog + favorite's team total under on Kalshi, seller adds 11%"])}
if __name__=="__main__":
    print(json.dumps([dict(name=SHORT.get(n,n),**{k:v for k,v in s.items() if k!="x"}) for n,s in S.items()],indent=1))
