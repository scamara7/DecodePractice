import numpy as np
from statistics import NormalDist
from edge import lab
N=NormalDist(); inv=N.inv_cdf
cdf=np.vectorize(N.cdf)
def logit(p): p=np.clip(p,.003,.997); return np.log(p/(1-p))
L=lab.live(); CUT=lab.cutoff(); G={g["id"]:g for g in lab.games()}
EARLY=[g for g in L if g["day"]<CUT]
hist=[r for r in lab.games() if r["season"]<2027 and r["spread"] is not None]
SD=float(np.std([r["margin"]+r["spread"] for r in hist]))
# the plain formula with everything as arrays, same numbers as lab.chance
for g in L:
    M=g["mins"]; p=min(max(sum(g["pre"])/2,.01),.99)
    lead=np.array([m["lead"] for m in M],float); left=np.array([m["left"] if m["per"]<=4 else 2.5 for m in M])
    f=np.maximum(left,.1)/48
    g["f"],g["lead"]=f,lead
    g["per"]=np.array([m["per"] for m in M]); g["bid"]=np.array([m["q"][0] for m in M]); g["ask"]=np.array([m["q"][1] for m in M])
    g["mid"]=(g["bid"]+g["ask"])/2
    g["x1"],g["x2"]=lead/f**.5,inv(p)*f**.5
    g["textbook"]=cdf(g["x1"]/13+g["x2"])
    s=G[g["id"]]["spread"]
    g["history"]=cdf((lead-s*f)/(SD*f**.5)) if s is not None else None
MODELS={
 "score+pre":lambda g:np.c_[np.clip(g["x1"]/13,-6,6),g["x2"]],
 "score+pre+time":lambda g:np.c_[np.clip(g["x1"]/13,-6,6),np.clip(g["x1"]/13,-6,6)*g["f"],g["x2"],g["x2"]*g["f"]],
 "mix":lambda g:np.c_[logit(g["mid"]),logit(g["textbook"])],
 "mix+parts":lambda g:np.c_[logit(g["mid"]),np.clip(g["x1"]/13,-6,6),g["x2"]],
}
def fit(name,games):
    X=[];y=[];w=[]
    for g in games:
        k=(g["bid"]>0)&(g["ask"]<1)&(g["per"]<=4)
        x=MODELS[name](g)[k]; X.append(x); y.append(np.full(len(x),float(g["won"]))); w.append(np.full(len(x),1/len(x)))
    X,y,w=map(np.concatenate,(X,y,w)); b=np.zeros(X.shape[1])
    for _ in range(30):
        p=1/(1+np.exp(-X@b)); b+=np.linalg.solve((X*(w*p*(1-p))[:,None]).T@X+1e-3*np.eye(len(b)),X.T@(w*(y-p))-1e-3*b)
    return b
def train(name):
    """Early games are judged by a fit that never saw their own week-block (5 blocks of days); late games by the fit on all early games."""
    days=sorted({g["day"] for g in EARLY}); fold={d:i*5//len(days) for i,d in enumerate(days)}
    bs=[fit(name,[g for g in EARLY if fold[g["day"]]!=k]) for k in range(5)]; full=fit(name,EARLY)
    for g in L:
        b=bs[fold[g["day"]]] if g["day"]<CUT else full
        g[name]=1/(1+np.exp(-MODELS[name](g)@b))
    return full
def bets(num,gap,ok=lambda g,j:True,against=False,pick=None):
    out=[]
    for g in L:
        z=g[num]
        if z is None: continue
        M=g["mins"]
        for side in("yes","no"):
            for j in range(len(M)-1):
                b,a=g["bid"][j],g["ask"][j]
                if not(0<b<a<1) or a-b>.1 or not ok(g,j): continue
                edge=z[j]-a if side=="yes" else b-z[j]
                if edge<gap-1e-9 or (pick and not pick(g,j,side)): continue
                buy=("no" if side=="yes" else "yes") if against else side
                q=M[j+1]["q"]; c=lab.buy(q,buy)
                if c is None or q[1]-q[0]>.1: continue
                w=g["won"] if buy=="yes" else 1-g["won"]
                out.append(lab.bet(g["day"],g["id"],c,w,side=buy,j=j,z=float(z[j]),q=M[j]["q"],lead=M[j]["lead"],left=M[j]["left"])); break
    return out
def ll(p,y): p=np.clip(p,.005,.995); return float(-np.mean(y*np.log(p)+(1-y)*np.log(1-p)))
def losses(names,games):
    r={}
    for t in(12,24,36,43):
        i=[(g,next(j for j,m in enumerate(g["mins"]) if m["per"]<=4 and 48-m["left"]>=t)) for g in games]
        y=np.array([g["won"] for g,_ in i]); r[t]={n:round(ll(np.array([g[n][j] for g,j in i]),y),4) for n in names}
    return r
def fmt(r): return f"{r['n']:4d} hit {r.get('hit',0):.3f} cost {r.get('cost',0):.3f} roi {r.get('roi',0):+.3f} [{r.get('lo',0):+.3f},{r.get('hi',0):+.3f}] p{r.get('p',9):.3f}"
