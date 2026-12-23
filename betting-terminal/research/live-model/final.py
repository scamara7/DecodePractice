"""Run: cd betting-terminal && PYTHONPATH=. python3 .../live-model/final.py    (add "notes" to also print log losses and checks)"""
import json,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from core import *
for n in MODELS: train(n)
lead=lambda g,j,s:(g["lead"][j]>0) if s=="yes" else (g["lead"][j]<0)
per=lambda *k:(lambda g,j:g["per"][j] in k)
RUN={
 "Live: textbook formula says 5+ cents better":bets("textbook",.05),
 "Live: textbook formula says 10+ cents better":bets("textbook",.10),
 "Live: bet against the formula at 10+ cents":bets("textbook",.10,against=True),
 "Live: our own number says 3+ cents better":bets("mix",.03),
 "Live: our own number says 5+ cents better":bets("mix",.05),
 "Live: our number, 3+ cents, first half only":bets("mix",.03,per(1,2)),
 "Live: our number, 3+ cents, third quarter only":bets("mix",.03,per(3)),
 "Live: our number, 3+ cents, fourth quarter only":bets("mix",.03,per(4)),
 "Live: buy the leader when history says 5+ cents cheap":bets("history",.05,pick=lead),
 "Live: buy a cheap leader, fourth quarter only":bets("history",.05,per(4),pick=lead),
 "Live: buy the leader when history says 10+ cents cheap":bets("history",.10,pick=lead),
 "Live: score-only number says 10+ cents better":bets("score+pre",.10),
}
if __name__=="__main__":
    out=[]
    for n,b in RUN.items():
        s=lab.score(b,"kalshi"); out.append({"name":n,**{k:s[k] for k in("all","early","late")}})
    if len(sys.argv)<2: print(json.dumps(out,indent=1)); sys.exit()
    for o in out:
        print(o["name"])
        for k in("all","early","late"): print("   ",k,fmt(o[k]))
    LATE=[g for g in L if g["day"]>=CUT]
    for nm,S in(("all",L),("early",EARLY),("late",LATE)):
        for t,r in losses(["mid","textbook","mix","score+pre","history"],S).items(): print(nm,t,r)
        for lo,hi in((36,48),(24,36),(12,24),(2,12)):
            A=[]
            for g in S:
                k=(g["f"]*48>lo)&(g["f"]*48<=hi)&(g["lead"]!=0)&(g["bid"]>0)&(g["ask"]<1)&(g["per"]<=4)
                if k.any():
                    s=np.sign(g["lead"][k]); f=lambda p:np.where(s>0,p[k],1-p[k]).mean()
                    A.append((f(g["mid"]),f(g["history"]),f(np.full(len(g["mid"]),float(g["won"])))))
            A=np.array(A); print("  leader, minutes left",lo,hi,"kalshi/history/won",A.mean(0).round(3),"se won-kalshi",round(float((A[:,2]-A[:,0]).std()/len(A)**.5),3))
    print("fits",{n:fit(n,EARLY).round(3).tolist() for n in MODELS},"SD",SD)
    # checks
    d=max(abs(lab.chance(sum(g["pre"])/2,m["lead"],m["left"] if m["per"]<=4 else 2.5)-g["textbook"][j]) for g in L[:20] for j,m in enumerate(g["mins"])); print("formula check",d)
    print("score mismatch",[(g["id"],g["day"],g["mins"][-1]["lead"],g["margin"],g["mins"][-1]["left"]) for g in L if g["mins"][-1]["lead"]!=g["margin"]])
    B=RUN["Live: buy a cheap leader, fourth quarter only"]
    for b in B[::25]: print({k:(round(v,3) if isinstance(v,float) else v) for k,v in b.items()})
    base=[]
    for g in L:                       # comparison: every fourth-quarter leader, first quote priced in the same range
        for j,m in enumerate(g["mins"][:-1]):
            if m["per"]==4 and m["lead"]:
                s="yes" if m["lead"]>0 else "no"; c=lab.buy(g["mins"][j+1]["q"],s)
                if c: base.append(lab.bet(g["day"],g["id"],c,g["won"] if s=="yes" else 1-g["won"]))
                break
    s=lab.score(base); print("every Q4 leader",*[fmt(s[k]) for k in("all","early","late")],sep="\n  ")
    for a,z in((0,.6),(.6,.8),(.8,1)):
        s=lab.score([b for b in B if a<=b["cost"]<z]); print("cost",a,z,*[fmt(s[k]) for k in("all","early","late")],sep="\n  ")
