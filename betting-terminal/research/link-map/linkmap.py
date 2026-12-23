"""Every sensible two-leg pair in one NBA game: how often both land vs multiplying. Cells picked on early seasons."""
import sys
import numpy as np
from edge import lab
ST=("PTS","REB","AST","3PT"); W=dict(zip(ST,("points","rebounds","assists","threes")))
BK={"best":[0],"2nd/3rd":[1,2],"4th-8th":[3,4,5,6,7]}
CUT=lab.cutoff("seasons")
def load(mult=1.0):
    G={g["id"]:g for g in lab.games()}; ids={}; A=[]; meta=[]
    for r in lab.players():
        k=(r["id"],r["home"])
        if k not in ids: ids[k]=len(A); A.append(np.full((8,4),np.nan)); meta.append(k)
        if r["rank"]<=8:
            for j,s in enumerate(ST):
                pj=r["proj"][s]*mult
                if pj>=.5 and r[s]!=pj: A[ids[k]][r["rank"]-1,j]=r[s]>pj      # a bar under half a unit is not a real line
    A=np.array(A); n=len(A); opp=np.array([ids.get((g,not h),-1) for g,h in meta])
    sg=lambda d: np.nan if d==0 or d!=d else float(d>0)
    T={k:np.full(n,np.nan) for k in ("win","cover","tt","over","p")}
    for i,(g,h) in enumerate(meta):
        x=G[g]; s=1 if h else -1; m=x["margin"]*s; sp=x["spread"]*s if x["spread"] is not None else np.nan; tot=np.nan if x["total"] is None else x["total"]
        T["win"][i]=m>0; T["cover"][i]=sg(m+sp); T["tt"][i]=sg((x["hs"] if h else x["as_"])-(tot-sp)/2)
        T["over"][i]=sg(x["points"]-tot); T["p"][i]=x["p"] if h else 1-x["p"]
    day=np.array([G[g]["day"] for g,_ in meta]); gid=np.array([g for g,_ in meta])
    return A,T,opp,day,gid,np.array([h for _,h in meta])
def cells(D):
    """yield name, X, Y, rowmask-team-index ; X,Y are (rows,k) 0/1/nan"""
    A,T,opp,day,gid,home=D; fav=T["p"]>.5; has=opp>=0
    o=lambda v: np.where(has,v[opp],np.nan)
    for role,f in (("favorite",fav),("underdog",~fav)):
        i=np.where(f)[0]; other="underdog" if role=="favorite" else "favorite"
        mk={f"{role} wins":T["win"],f"{role} covers":T["cover"],f"{role} team total over":T["tt"],"game over":T["over"],"game under":1-T["over"],
            f"{other} wins":1-T["win"],f"{other} covers":1-T["cover"],f"{other} team total over":o(T["tt"])}
        for b,rk in BK.items():
            for j,s in enumerate(ST):
                Y=A[i][:,rk,j]
                for nm,v in mk.items(): yield ("market",f"{nm} + {role}'s {b} player {W[s]} over",i,np.repeat(v[i][:,None],len(rk),1),Y)
                for j2 in range(j+1,4): yield ("one player",f"{role}'s {b} player {W[s]} + his {W[ST[j2]]} over",i,Y,A[i][:,rk,j2])
        ks=list(BK)
        for a in range(3):
            for b in range(a,3):
                P=[(x,y) for x in BK[ks[a]] for y in BK[ks[b]] if (x!=y if a!=b else x<y)]
                if not P: continue
                for j in range(4):
                    for j2 in range(4):
                        if a==b and j2<j: continue
                        Q=P if (a!=b or j==j2) else P+[(y,x) for x,y in P]
                        x,y=zip(*Q)
                        yield ("teammate",f"{role}'s {ks[a]} player {W[ST[j]]} + {ks[b]} teammate {W[ST[j2]]} over",i,A[i][:,x,j],A[i][:,y,j2])
    i=np.where(fav&has)[0]
    for a in BK:
        for b in BK:
            x,y=zip(*[(x,y) for x in BK[a] for y in BK[b]])
            for j in range(4):
                for j2 in range(4): yield ("opponent",f"favorite's {a} player {W[ST[j]]} + underdog's {b} player {W[ST[j2]]} over",i,A[i][:,x,j],A[opp[i]][:,y,j2])
def stat(X,Y,m):
    x,y=X[m],Y[m]; ok=~np.isnan(x)&~np.isnan(y); x,y=x[ok],y[ok]; a,b,c=x.mean(),y.mean(),(x*y).mean()
    return dict(n=len(x),a=a,b=b,both=c,mult=a*b,lift=c/(a*b)-1,force=max(c/a,c/b))
def scan(D):
    out=[]
    for fam,nm,i,X,Y in cells(D):
        e=D[3][i]<CUT; out.append(dict(fam=fam,name=nm,e=stat(X,Y,e),l=stat(X,Y,~e)))
    return out
if __name__=="__main__":
    D=load(); R=scan(D); import collections
    print(len(D[0]),(D[2]<0).sum(),len(R),collections.Counter(r["fam"] for r in R),min(r["e"]["n"] for r in R))
    f=lambda r:f'{r["fam"]:10} {r["name"]:75} E n{r["e"]["n"]} {r["e"]["mult"]:.3f}>{r["e"]["both"]:.3f} {r["e"]["lift"]:+.3f} | L {r["l"]["mult"]:.3f}>{r["l"]["both"]:.3f} {r["l"]["lift"]:+.3f} a{r["l"]["a"]:.2f} b{r["l"]["b"]:.2f} f{r["e"]["force"]:.2f}'
    R.sort(key=lambda r:-r["e"]["lift"])
    for r in R[:40]: print(f(r))
    print()
    for r in R[-22:]: print(f(r))
    for F in ("market","one player","teammate","opponent"):
        q=[r for r in R if r["fam"]==F]; print(F,"corr E/L",np.corrcoef([r["e"]["lift"] for r in q],[r["l"]["lift"] for r in q])[0,1],np.mean([r["e"]["lift"] for r in q]))
        for r in q[:4]+q[-4:]: print("  ",f(r))
