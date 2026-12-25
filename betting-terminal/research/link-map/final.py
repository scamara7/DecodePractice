"""Each bet 'costs' the multiplied chance (worked out separately early and late), so lab.score's roi is the gain over multiplying,
NOT profit. Only n/games/hit go in all/early/late; the gain and its 90% range print under 'gain'."""
import json, re
from own import *
OWN=["Favorite covers + underdog's best player UNDER on points","Underdog wins + its best player over on points and rebounds","Underdog team total + best and 2nd/3rd player points, all over"]
def report():
    D=load(); e=D[3]<CUT; C={nm:(fam,i,[X,Y]) for fam,nm,i,X,Y in cells(D)}
    R=sorted(((stat(*L,e[i])["lift"],nm) for nm,(f,i,L) in C.items()),reverse=True)
    pick=[(nm,"gain") for _,nm in R[:12]]+[(nm,"fight") for _,nm in R[::-1][:5]]
    I=own(D,(D[0],)); todo=[(nm,k,C[nm][1],C[nm][2]) for nm,k in pick]+[(nm,"own",np.where(I[nm][0])[0],[l[I[nm][0]] for l in I[nm][1]]) for nm in OWN]
    out=[]
    for nm,k,i,L in todo:
        X=np.stack(L); ok=~np.isnan(X).any(0); both=X.prod(0); row=np.repeat(np.arange(len(i))[:,None],ok.shape[1],1); late=~e[i]
        bets=[]; mu={}; act={}
        for t,m in (("early",ok&~late[:,None]),("late",ok&late[:,None])):
            x=X[:,m]; mu[t]=float(np.prod(x.mean(1))); act[t]=float(x.prod(0).mean())
            bets+=[lab.bet(D[3][i[r]],D[4][i[r]],mu[t],w) for r,w in zip(row[m],both[m])]
        s=lab.score(bets,"seasons"); q=lambda d:{a:d[a] for a in ("n","games","hit")}
        x=X[:,ok&late[:,None]]; given=[float(x.prod(0).mean()/x[j].mean()) for j in range(len(x))]
        out.append(dict(name=re.sub(r"^(Underdog [a-z ]+ \+) underdog's",r"\1 its",nm,flags=re.I),kind=k,all=q(s["all"]),early=q(s["early"]),late=q(s["late"]),multiplied=round(mu["late"],4),actual=round(act["late"],4),
             multiplied_early=round(mu["early"],4),both_given_each_leg_late=[round(g,3) for g in given],gain={t:[s[t]["roi"],s[t]["lo"],s[t]["hi"]] for t in ("all","early","late")}))
    return out
if __name__=="__main__": print(json.dumps(report(),indent=0))
