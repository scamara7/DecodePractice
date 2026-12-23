import json, math
from collections import defaultdict
from functools import lru_cache
from statistics import NormalDist
import numpy as np
from edge import lab
ND=NormalDist(); H=1
# ---- player ladders: negative binomial, mean M and extra spread K (variance = M + K*M^2)
MS=np.exp(np.linspace(math.log(.3),math.log(75),280)); KS=np.array([.01,.03,.06,.1,.15,.22,.32])
def _surv():
    n=np.arange(0,160); lf=np.array([math.lgamma(i+1) for i in n]); out=np.empty((len(KS),len(MS),len(n)))
    for a,k in enumerate(KS):
        r=1/k; lg=np.array([math.lgamma(i+r)-math.lgamma(r) for i in n])
        for b,m in enumerate(MS):
            pm=np.exp(lg-lf+r*math.log(r/(r+m))+n*math.log(m/(r+m))); out[a,b]=1-np.concatenate([[0],np.cumsum(pm)[:-1]])
    return out          # out[k,m,x] = P(X >= x)
S=_surv(); PRIOR={"PTS":.12,"REB":.10,"AST":.10,"PRA":.07,"3PT":.10}
ok=lambda q: bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.1001
def fit_player(rows,kind):
    """rows=[(strike,mid)]; None unless two live strikes and one between 20c and 80c"""
    if len(rows)<2 or not any(.2<=p<=.8 for _,p in rows): return None
    x=[int(s+.5) for s,_ in rows]; p=np.array([v for _,v in rows])
    e=((S[:,:,x]-p)**2).sum(2)+.0004*(np.log(KS/PRIOR[kind])**2)[:,None]
    a,b=np.unravel_index(e.argmin(),e.shape); b=min(max(b,1),len(MS)-2)
    l,c,r=e[a,b-1:b+2]; d=(l-r)/(2*(l-2*c+r)) if l-2*c+r>0 else 0
    return float(np.interp(b+d,range(len(MS)),MS))
def fit_normal(rows):
    """rows=[(strike,mid of over)] -> average"""
    r=[(s,ND.inv_cdf(p)) for s,p in rows if .12<=p<=.88]
    if len(r)<4: return None
    s,z=map(np.array,zip(*r)); b,a=np.polyfit(s,z,1)
    return -a/b if b<0 else None
mid=lambda q:(q[0]+q[1])/2
def near(ms,h=H):
    """the live market priced closest to 50c"""
    ms=[m for m in ms if ok(m["q"][h])]
    m=min(ms,key=lambda m:(abs(mid(m["q"][h])-.5),m["ticker"])) if ms else None
    return m if m and .2<=mid(m["q"][h])<=.8 else None
def leg(m,side,h=H):
    if not m: return None
    c=lab.buy(m["q"][h],side)
    return None if c is None else (c,m["won"] if side=="yes" else 1-m["won"],m["ticker"],side)
def mk(o,legs,**k):
    """one bet, or several held together with the same number of contracts of each (cost and result averaged)"""
    if any(l is None for l in legs): return None
    return lab.bet(o["day"],o["id"],sum(l[0] for l in legs)/len(legs),sum(l[1] for l in legs)/len(legs),legs=legs,**k)
@lru_cache(4)
def load(h=H):
    P,G=defaultdict(lambda:defaultdict(list)),defaultdict(lambda:defaultdict(list))
    for m in lab.board("nba"):
        if m["won"] not in (0,1): continue
        k=m["kind"]
        if k in ("PTS","REB","AST","PRA"): P[m["id"],m["home"],m["name"]][k].append(m)
        elif k in ("SPREAD","TEAMTOTAL"): G[m["id"]][k,m["home"]].append(m)
        elif k=="TOTAL": G[m["id"]][k].append(m)
    pl=[]
    for (i,home,name),d in P.items():
        r=dict(id=i,home=home,name=name,m=d,pid=next(iter(d.values()))[0]["pid"],day=next(iter(d.values()))[0]["day"])
        r["avg"]={k:fit_player([(m["strike"],mid(m["q"][h])) for m in v if ok(m["q"][h])],k) for k,v in d.items()}
        pl.append(r)
    gs=[]
    for i,d in G.items():
        f=lambda k:fit_normal([(m["strike"],mid(m["q"][h])) for m in d.get(k,[]) if ok(m["q"][h])])
        sp=[(m["strike"],mid(m["q"][h])) for m in d.get(("SPREAD",True),[]) if ok(m["q"][h])]+[(-m["strike"],1-mid(m["q"][h])) for m in d.get(("SPREAD",False),[]) if ok(m["q"][h])]
        gs.append(dict(id=i,day=next(iter(d.values()))[0]["day"],m=d,total=f("TOTAL"),h=f(("TEAMTOTAL",True)),a=f(("TEAMTOTAL",False)),spread=fit_normal(sp)))
    return pl,gs
