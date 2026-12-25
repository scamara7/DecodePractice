"""Favorite wins/covers + a second leg: how often both land over five seasons, then at Kalshi prices."""
import sys
import numpy as np
from collections import defaultdict
from edge import lab
from edge.pricing import unit_fee
G=lab.games(); CUT=lab.cutoff("seasons"); STAR_CUT="2026-10-20"
T=defaultdict(dict)
for r in lab.players(): T[r["id"],r["home"]][r["rank"]]=r
KEYS=lambda s:("PTS","REB","AST") if s=="PRA" else (s,)
did=lambda r,s:sum(r[k] for k in KEYS(s)); proj=lambda r,s:sum(r["proj"][k] for k in KEYS(s))
def fav(g,ev):
    """(favorite at home?, did it happen) or None; coin flips and pushes dropped"""
    if g["p"]==.5: return None
    h=g["p"]>.5
    if ev=="wins": return h,int((g["margin"]>0)==h)
    s=g["spread"]
    if s is None: return None
    s=s if h else -s; m=g["margin"] if h else -g["margin"]
    return None if s>=0 or m+s==0 else (h,int(m+s>0))
def player(s,ranks=(1,),opp=False,under=False,gap=0):
    def f(g,h):
        o=[]
        for k in ranks:
            r=T[g["id"],h!=opp].get(k)
            if r and (not gap or (r["gap"] or 0)>=gap):
                a,b=did(r,s),proj(r,s)
                if abs(a-b)>1e-9: o.append(int((a<b) if under else (a>b)))
        return o
    return f
def total(over): return lambda g,h:[] if g["total"] is None or g["points"]==g["total"] else [int((g["points"]>g["total"])==over)]
def team(over,opp=False):
    def f(g,h):
        if g["total"] is None or g["spread"] is None: return []
        side=h!=opp; t=g["total"]/2-(g["spread"] if side else -g["spread"])/2; s=g["hs"] if side else g["as_"]
        return [] if s==t else [int((s>t)==over)]
    return f
def rows(ev,leg,ok=lambda g:True):
    out=[]
    for g in G:
        e=fav(g,ev)
        if e and ok(g): out+=[(g["day"],g["id"],e[1],x,g) for x in leg(g,e[0])]
    return out
def link(rs):
    """Cost = the two hit rates multiplied, within each part, so ROI is how much more often both landed than multiplying says."""
    m=lambda x:np.mean([r[2] for r in x])*np.mean([r[3] for r in x])
    e=[r for r in rs if r[0]<CUT]; l=[r for r in rs if r[0]>=CUT]; ce,cl=m(e),m(l)
    s=lab.score([lab.bet(r[0],r[1],ce if r[0]<CUT else cl,r[2]*r[3]) for r in rs],"seasons"); s.pop("cut")
    s["multiplied"]=round(float(m(rs)),4); s["actual"]=round(float(np.mean([r[2]*r[3] for r in rs])),4)
    # same check with each game's own win chance, to be sure mixing big and small favorites isn't the story
    pg=lambda x:np.sum([r[2]*r[3] for r in x])/np.sum([max(r[4]["p"],1-r[4]["p"])*np.mean([q[3] for q in x]) for r in x])
    c=lambda x:round(float(np.corrcoef([r[2] for r in x],[r[3] for r in x])[0,1]),3)
    s["x"]=dict(ev=np.mean([r[2] for r in rs]),leg=np.mean([r[3] for r in rs]),phi_e=c(e),phi_l=c(l),pg_e=pg(e),pg_l=pg(l))
    return s
PART={"its best player over in points":player("PTS"),"its best player over in rebounds":player("REB"),"its best player over in assists":player("AST"),"its best player over in threes":player("3PT"),
 "its 2nd and 3rd players over in points":player("PTS",(2,3)),"its 6th to 8th players over in points":player("PTS",(6,7,8)),"the underdog's star under in points":player("PTS",opp=True,under=True),
 "the game goes under":total(False),"the game goes over":total(True)}
B=defaultdict(list)
for r in lab.board("nba"): B[r["id"],r["kind"]].append(r)
good=lambda q:bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.10+1e-9
mid=lambda r,h:sum(r["q"][h])/2
def near50(c,h): return min(c,key=lambda r:abs(mid(r,h)-.5),default=None)
def price(ev,kind,opp=False,side="yes",ranks=(1,),gap=0,mark=1.0,h=1,single=False,need=lambda g,d:True):
    out=[]
    for g in G:
        d=[r for r in B.get((g["id"],"GAME"),[]) if good(r["q"][h]) and mid(r,h)>.5]
        if not d: continue
        d=max(d,key=lambda r:mid(r,h)); home=d["home"]
        if ev=="covers":
            d=near50([r for r in B.get((g["id"],"SPREAD"),[]) if r["home"]==home and good(r["q"][h])],h)
            if not d or abs(mid(d,h)-.5)>.1: continue
        legs=[]
        if kind in("TOTAL","TEAMTOTAL"):
            m=near50([r for r in B.get((g["id"],kind),[]) if (kind=="TOTAL" or r["home"]==(home!=opp)) and good(r["q"][h])],h)
            if m and abs(mid(m,h)-.5)<=.1: legs=[m]
        else:
            for k in ranks:
                r=T[g["id"],home!=opp].get(k)
                if not r or (gap and (r["gap"] or 0)<gap): continue
                c=[x for x in B.get((g["id"],kind),[]) if x["pid"]==r["pid"] and good(x["q"][h])]
                m=min(c,key=lambda x:abs(x["strike"]-proj(r,kind)),default=None)
                if m and abs(m["strike"]-proj(r,kind))<=(1 if kind=="3PT" else 3): legs.append(m)
        if not need(g,d): continue
        for m in legs:
            q=m["q"][h]; a=q[1] if side=="yes" else 1-q[0]; hit=m["won"] if side=="yes" else 1-m["won"]
            p=a if single else d["q"][h][1]*a*mark
            if not .01<=p<=.99: continue
            out.append(lab.bet(g["day"],g["id"],p+unit_fee(p),hit if single else d["won"]*hit,w=d["won"],leg=hit,ae=d["q"][h][1],al=a,d=d["ticker"],m=m["ticker"]))
    return out
def scored(b,by="kalshi"):
    s=lab.score(b,by); s.pop("cut",None)
    w=np.array([(x["w"],x["leg"],x["ae"],x["al"]) for x in b]).astype(float); a=w.mean(0)
    s["multiplied"]=round(float(a[0]*a[1]),4); s["actual"]=round(float((w[:,0]*w[:,1]).mean()),4); s["x"]=dict(ev=a[0],leg=a[1],ask_ev=a[2],ask_leg=a[3])
    return s
def show(n,s):
    f=lambda k:"%5d %+.3f [%+.3f %+.3f] p%.3f"%tuple(s[k][i] for i in("n","roi","lo","hi","p")) if s[k]["n"] else "0"
    print(n[:58].ljust(58),f("all"),"| E",f("early"),"| L",f("late"),"| mult",s["multiplied"],"act",s["actual"],{k:round(float(v),3) for k,v in s["x"].items()})
