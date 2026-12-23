import pandas as pd,numpy as np
from edge import lab
ST=("REB","AST","3PT","PRA")
def lg(x):
    s=np.zeros_like(x);y=x.copy()
    for _ in range(8): s+=np.log(y);y=y+1
    return (y-.5)*np.log(y)-y+.9189385332+1/(12*y)-1/(360*y**3)-s
def feats(P,s,mates):
    m=P["p"+s].clip(lower=.05);l=np.log(m)
    c=[np.ones(len(P)),l,l**2,np.log(P.pMIN.clip(lower=5)/26),P.spread.fillna(0)/10,(P.spread.fillna(0)/10)**2,np.log(P.total.fillna(228)/228),P.home*1.]
    if mates: c+=[P.out.values,P["out"+s].values]
    return np.column_stack(c)
def poisson(X,y):
    b=np.zeros(X.shape[1]);b[1]=1
    for _ in range(12):
        mu=np.exp(X@b);b+=np.linalg.solve((X*mu[:,None]).T@X+1e-6*np.eye(len(b)),X.T@(y-mu))
    return b
def nbll(r,mu,y): return lg(y+r)-lg(r)-lg(y+1)+r*np.log(r/(r+mu))+y*np.log(mu/(r+mu))
def disp(P,mu,y):
    Z=np.column_stack([np.ones(len(mu)),np.log(mu),np.log(P.pMIN.clip(lower=5)/26)]);t=np.array([1.5,.5,0.]);h=1e-3
    f=lambda t:nbll(np.exp(np.clip(Z@t,-2,7)),mu,y)
    for _ in range(25):      # scoring steps
        G=np.column_stack([(f(t+h*e)-f(t-h*e))/(2*h) for e in np.eye(3)]);d=np.linalg.solve(G.T@G,G.sum(0));t=t+np.clip(d,-1,1)
        if abs(d).max()<1e-4:break
    return t
def over(mu,r,k):   # chance of more than k (k a half number)
    K=np.floor(k).astype(int);q=r/(r+mu);t=np.exp(r*np.log(q));c=t.copy()
    for i in range(1,K.max()+1):
        t=t*(r+i-1)/i*(1-q);c+=np.where(i<=K,t,0)
    return np.clip(1-c,1e-4,1-1e-4)
def shape(p,mu): 
    l=np.log(p/(1-p));m=np.log(mu);return np.column_stack([np.ones(len(l)),l,l**2,l**3,m,m*l])
def bend(mu,r,y):   # straighten the curve: what chances like this really came to on the learning seasons
    X,Y=[],[]
    for f in (.4,.6,.8,1,1.2,1.4,1.7,2,2.4):
        k=np.floor(mu*f)+.5;X.append(shape(over(mu,r,k),mu));Y.append(y>k)
    X=np.vstack(X);Y=np.concatenate(Y);b=np.zeros(X.shape[1]);b[1]=1
    for _ in range(8):
        q=1/(1+np.exp(-X@b));b+=np.linalg.solve((X*(q*(1-q))[:,None]).T@X+np.eye(len(b)),X.T@(Y-q))
    return b
def chance(m,i,k):
    mu,r=m[0][i],m[1][i];return np.clip(1/(1+np.exp(-shape(over(mu,r,k),mu)@m[4])),1e-4,1-1e-4)
def table():
    P=pd.DataFrame(lab.players())
    for s in ("REB","AST","3PT","PTS","MIN"):P["p"+s]=P.proj.map(lambda d:d[s])
    P["PRA"]=P.PTS+P.REB+P.AST;P["pPRA"]=P.pPTS+P.pREB+P.pAST
    # share of the usual lineup that is missing: this group's usual minutes against the team's average over its last 10 games
    T=P.groupby(["season","team","id","day"])[["pMIN","pREB","pAST","p3PT","pPRA"]].sum().reset_index().sort_values(["day","id"])
    for a,b in (("pMIN","out"),("pREB","outREB"),("pAST","outAST"),("p3PT","out3PT"),("pPRA","outPRA")):
        u=T.groupby(["season","team"])[a].transform(lambda x:x.shift().rolling(10,min_periods=3).mean())
        T[b]=(1-T[a]/u).fillna(0).clip(-.5,.5)
    return P.merge(T[["id","team","out","outREB","outAST","out3PT","outPRA"]],on=["id","team"],how="left")
def fit(P,mates=False,train=(2023,2024,2025)):
    tr=P.season.isin(train).values;out={}
    for s in ST:
        X=feats(P,s,mates);y=P[s].values;b=poisson(X[tr],y[tr]);mu=np.exp(X@b);t=disp(P[tr],mu[tr],y[tr])
        Z=np.column_stack([np.ones(len(mu)),np.log(mu),np.log(P.pMIN.clip(lower=5)/26)])
        r=np.exp(np.clip(Z@t,-2,7));out[s]=(mu,r,b,t,bend(mu[tr],r[tr],y[tr]))
    return out
def markets(P,M,M2):
    ix={k:i for i,k in enumerate(zip(P.id,P.pid)) };rows=[]
    for r in lab.board("nba"):
        if r["kind"] not in ST or r["won"] not in (0,1):continue
        i=ix.get((r["id"],r["pid"]))
        if i is None:continue
        rows.append((r["ticker"],r["id"],r["day"],r["kind"],r["name"],r["strike"],r["won"],r["q"][1],r["q"][0],i,r["vol"]))
    B=pd.DataFrame(rows,columns="t id day kind name strike won q1 q0 i vol".split())
    for h in(1,0):
        q=B[f"q{h}"]
        B[f"b{h}"]=[x[0] if x and x[0] else 0 for x in q];B[f"a{h}"]=[x[1] if x and x[1] else 0 for x in q]
        B[f"ok{h}"]=(B[f"b{h}"]>0)&(B[f"a{h}"]<1)&(B[f"a{h}"]>B[f"b{h}"])&(B[f"a{h}"]-B[f"b{h}"]<=.1001)
        B[f"y{h}"]=[lab.buy(x,"yes") or np.nan for x in q];B[f"n{h}"]=[lab.buy(x,"no") or np.nan for x in q]
        B[f"m{h}"]=(B[f"b{h}"]+B[f"a{h}"])/2
    for c,m in(("p",M),("pm",M2)):
        B[c]=0.
        for s in ST:
            j=(B.kind==s).values;i=B.i[j].values;B.loc[j,c]=chance(m[s],i,B.strike[j].values)
    return B
def pick(B,p,ev,h=1,side="both"):
    ey=p/B[f"y{h}"]-1;en=(1-p)/B[f"n{h}"]-1;ok=B[f"ok{h}"]
    ey=ey.where(ok).fillna(-9);en=en.where(ok).fillna(-9)
    if side=="under":ey[:]=-9
    if side=="over":en[:]=-9
    out=[]
    for d,g,k,w,cy,cn,a,b in zip(B.day,B.id,B.kind,B.won,B[f"y{h}"],B[f"n{h}"],ey,en):
        if max(a,b)>=ev: out.append(lab.bet(d,g,cy,w,k=k,s="o") if a>=b else lab.bet(d,g,cn,1-w,k=k,s="u"))
    return out
