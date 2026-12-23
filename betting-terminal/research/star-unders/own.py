from core import *
from statistics import NormalDist
N=NormalDist(); cut=lab.cutoff()
PK=picks("PTS",0)
def dkfair(r,m):
    l=DK.get((r["id"],r["pid"]),{}).get("PTS")
    if not l or not 0<l["over"]<1: return None
    return N.cdf(N.inv_cdf(l["over"])+(l["line"]-m["strike"])/(1.6*r["proj"]["PTS"]**.5))
def gapbets(th,side=None):
    out=[]
    for r,m in PK:
        f=dkfair(r,m)
        if f is None: continue
        for s,p,w in(("yes",f,m["won"]),("no",1-f,1-m["won"])):
            c=lab.buy(m["q"][0],s)
            if p-c>=th and side in(None,s): out.append(lab.bet(r["day"],r["id"],c,w))
    return out
hi=lambda d:lambda r,m:m["strike"]-r["proj"]["PTS"]>=d
lo=lambda d:lambda r,m:m["strike"]-r["proj"]["PTS"]<=-d
dud=lambda x:lambda r,m:r["last"] is not None and r["last"]<=x*r["proj"]["PTS"]
if __name__=="__main__":
    import numpy as np
    e=[(dkfair(r,m),sum(m["q"][0])/2) for r,m in PK if r["day"]<cut and dkfair(r,m) is not None]
    print("dk-kalshi",np.mean([a-b for a,b in e]),np.std([a-b for a,b in e]))
    V={f"gap{t}{s}":gapbets(t,s) for t in(0,.02) for s in(None,"yes","no")}
    for d in(0,2): V[f"line above proj {d} under"]=bets(PK,"no",0,hi(d)); V[f"line below proj {d} over"]=bets(PK,"yes",0,lo(d))
    for x in(.5,.7): V[f"dud{x} over"]=bets(PK,"yes",0,dud(x)); V[f"dud{x} under"]=bets(PK,"no",0,dud(x))
    for k,b in V.items(): print(k,lab.score(b)["early"])
