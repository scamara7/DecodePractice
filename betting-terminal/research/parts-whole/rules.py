from base import *
pl,gs=load(); T=("PTS","REB","AST"); inv={"yes":"no","no":"yes"}
def pra(th,side,both=False):
    out=[]
    for r in pl:
        a=r["avg"]
        if not all(a.get(k) for k in T+("PRA",)): continue
        d=sum(a[k] for k in T)-a["PRA"]
        s="yes" if d>=th else "no" if d<=-th else None
        if s is None or (side and s!=side): continue
        out.append(mk(r,[leg(near(r["m"]["PRA"]),s)]+([leg(near(r["m"][k]),inv[s]) for k in T] if both else []),who=r["name"],d=d))
    return [b for b in out if b]
def total(th,both=False):
    out=[]
    for g in gs:
        if None in (g["total"],g["h"],g["a"]): continue
        d=g["h"]+g["a"]-g["total"]
        if abs(d)<th: continue
        s="yes" if d>0 else "no"          # parts higher: the game total is cheap, buy over
        out.append(mk(g,[leg(near(g["m"]["TOTAL"]),s)]+([leg(near(g["m"]["TEAMTOTAL",x]),inv[s]) for x in (True,False)] if both else []),d=d))
    return [b for b in out if b]
def spread(th,both=False):
    out=[]
    for g in gs:
        if None in (g["spread"],g["h"],g["a"]): continue
        d=g["h"]-g["a"]-g["spread"]
        if abs(d)<th: continue
        home=d>0                          # team totals like the home side more than the spread does: back home on the spread
        m=near(g["m"]["SPREAD",True]+g["m"]["SPREAD",False])
        s=None if not m else "yes" if m["home"]==home else "no"
        out.append(mk(g,[leg(m,s)]+([leg(near(g["m"]["TEAMTOTAL",True]),"no" if home else "yes"),leg(near(g["m"]["TEAMTOTAL",False]),"yes" if home else "no")] if both else []),d=d))
    return [b for b in out if b]
def teams():
    by=defaultdict(list)
    for r in pl:
        if r["avg"].get("PTS"): by[r["id"],r["home"]].append(r)
    return [dict(id=g["id"],day=g["day"],home=x,tt=g[k],rs=by[g["id"],x],sum=sum(r["avg"]["PTS"] for r in by[g["id"],x]),m=g["m"]["TEAMTOTAL",x]) for g in gs for x,k in ((True,"h"),(False,"a")) if g[k] and len(by[g["id"],x])>=3]
TM=teams()
def team(th,both=False,typical=False):
    """typical: compare with the usual gap on EARLIER days for teams with the same number of players listed"""
    out=[]
    for t in TM:
        d=t["sum"]-t["tt"]
        if typical:
            past=[u["sum"]-u["tt"] for u in TM if u["day"]<t["day"] and len(u["rs"])==len(t["rs"])]
            if len(past)<10: continue
            d-=sum(past)/len(past)
        if abs(d)<th: continue
        s="yes" if d>0 else "no"
        legs=[leg(near(t["m"]),s)]
        if both:
            o=[l for l in (leg(near(r["m"]["PTS"]),inv[s]) for r in t["rs"]) if l]
            if len(o)<3: continue
            legs+=o
        out.append(mk(t,legs,d=d))
    return [b for b in out if b]
def baseline(kind,side):
    if kind in T+("PRA",): return [b for b in (mk(r,[leg(near(r["m"].get(kind,[])),side)]) for r in pl) if b]
    ks=[("TEAMTOTAL",True),("TEAMTOTAL",False)] if kind=="TEAMTOTAL" else [("SPREAD",True)] if kind=="SPREAD" else ["TOTAL"]
    return [b for b in (mk(g,[leg(near(g["m"].get(k,[])),side)]) for g in gs for k in ks) if b]
