import json,sys,time
import numpy as np
from edge import lab
ST=("PTS","REB","AST")
def wide(q): return q[1]-q[0]>.1001
def ok(q): return bool(q) and 0<q[0]<q[1]<1 and not wide(q)
P=lab.players(); PI={(p["id"],p["pid"]):p for p in P}
def arr(rows): return np.array([[p["proj"][s] for s in ST] for p in rows]),np.array([[p[s] for s in ST] for p in rows])
def chance(test,hist,K=1500):
    """each player's own chance: the 1,500 most similar projections in earlier seasons, their misses in all three stats kept together,
    added to his projection. Returns 2D, 3D and the 10+ chance for each stat."""
    hp,hd=arr(hist); tp,_=arr(test); f=lambda x:np.sqrt(np.maximum(x,.3)); H,T=f(hp),f(tp); Z=(hd-hp)/H; out=[]
    for t,s in zip(tp,T):
        i=np.argpartition(((H-s)**2).sum(1),K)[:K]
        ten=t+Z[i]*s>=9.5; c=ten.sum(1)
        out.append([(c>=2).mean(),(c>=3).mean(),*ten.mean(0)])
    return np.array(out)
def links(hist):
    hp,hd=arr(hist); m=hp[:,0]>=9; z=((hd-hp)/np.sqrt(np.maximum(hp,.3)))[m]
    r=z.argsort(0).argsort(0)
    return np.corrcoef(r.T)
def inv(p): 
    from statistics import NormalDist
    return NormalDist().inv_cdf(min(max(p,1e-4),1-1e-4))
def setup():
    hist=[p for p in P if p["season"]<lab.SEASON]
    S=[r for r in lab.board("nba-side") if r["kind"] in("2D","3D")]; B=lab.board("nba")
    game={(r["id"],r["home"]):sum(r["q"][1])/2 for r in B if r["kind"]=="GAME" and ok(r["q"][1])}
    lad={(r["id"],r["pid"],r["kind"]):r["q"][1] for r in B if r["kind"] in ST and r["strike"]==9.5 and r["pid"] and ok(r["q"][1])}
    C=links(hist); G=np.random.default_rng(3).standard_normal((20000,3))@np.linalg.cholesky(C).T
    R=[r for r in S if ok(r["q"][1])]
    t=[r for r in R if (r["id"],r["pid"]) in PI]
    for r,c in zip(t,chance([PI[r["id"],r["pid"]] for r in t],hist)): r["mine"]=float(c[0] if r["kind"]=="2D" else c[1]); r["tens"]=c[2:]
    for r in R:
        r["win"]=game.get((r["id"],r["home"])); r["b"],r["a"]=r["q"][1]
        l=[lad.get((r["id"],r["pid"],s)) for s in ST]
        if l[0] and (l[1] or l[2]) and "mine" in r:
            p=[sum(q)/2 if q else float(r["tens"][i]) for i,q in enumerate(l)]
            c=(G>np.array([-inv(x) for x in p])).sum(1); r["lad"]=float((c>=(2 if r["kind"]=="2D" else 3)).mean())
    return S,R,C
def b(r,side,h=1): 
    q=r["q"][h]; c=lab.buy(q,side) if ok(q) else None
    return None if c is None else lab.bet(r["day"],r["id"],c,r["won"] if side=="yes" else 1-r["won"],r=r)
def bets(rows,side,h=1): return [x for r in rows if (x:=b(r,side,h))]
