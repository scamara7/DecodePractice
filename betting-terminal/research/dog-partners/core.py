import sys
import numpy as np
from collections import defaultdict
from edge import lab
from edge.pricing import unit_fee
G=lab.games(); BYID={g["id"]:g for g in G}
CUT=lab.cutoff("seasons")
T=defaultdict(dict)                       # (game, home?) -> rank -> player
for r in lab.players(): T[r["id"],r["home"]][r["rank"]]=r
def did(r,s): return r["PTS"]+r["REB"]+r["AST"] if s=="PRA" else r[s]
def proj(r,s): return sum(r["proj"][k] for k in("PTS","REB","AST")) if s=="PRA" else r["proj"][s]
def rows(leg):
    """leg(g, dog_is_home) -> list of 0/1/None"""
    out=[]
    for g in G:
        if g["p"]==.5: continue
        h=g["p"]<.5; w=int((g["margin"]>0)==h)
        out+=[(g["day"],g["id"],w,int(x),g) for x in leg(g,h) if x is not None]
    return out
def star(s,ranks=(1,),opp=False,under=False,ok=lambda r,g:True):
    def f(g,h):
        o=[]
        for k in ranks:
            r=T[g["id"],h!=opp].get(k)
            if r and ok(r,g):
                a,b=did(r,s),proj(r,s)
                o.append(None if abs(a-b)<1e-9 else (a<b) if under else (a>b))
        return o
    return f
def total(over):
    return lambda g,h:[None if g["total"] is None or g["points"]==g["total"] else (g["points"]>g["total"])==over]
def team(over,opp=False):
    def f(g,h):
        if g["total"] is None or g["spread"] is None: return []
        side=h!=opp; t=g["total"]/2-(g["spread"] if side else -g["spread"])/2; s=g["hs"] if side else g["as_"]
        return [None if s==t else (s>t)==over]
    return f
def link(rs):
    """Cost of each = dog win rate x leg rate in the same part, so ROI = how much more often both land than multiplying says."""
    e=[r for r in rs if r[0]<CUT]; l=[r for r in rs if r[0]>=CUT]
    m=lambda x:np.mean([r[2] for r in x])*np.mean([r[3] for r in x])
    ce,cl=m(e),m(l)
    bets=[lab.bet(r[0],r[1],ce if r[0]<CUT else cl,r[2]*r[3]) for r in rs]
    s=lab.score(bets,"seasons"); s.pop("cut",None)
    c=lambda x:float(np.corrcoef([r[2] for r in x],[r[3] for r in x])[0,1])
    s["multiplied"]=round(float(m(rs)),4); s["actual"]=round(float(np.mean([r[2]*r[3] for r in rs])),4)
    s["x"]=dict(dog=np.mean([r[2] for r in rs]),leg=np.mean([r[3] for r in rs]),phi=c(rs),phi_e=c(e),phi_l=c(l),lift_e=np.mean([r[2]*r[3] for r in e])/ce,lift_l=np.mean([r[2]*r[3] for r in l])/cl)
    return s
LINKS={}
for s,n in dict(PTS="points",REB="rebounds",AST="assists",**{"3PT":"threes"},PRA="points+rebounds+assists").items(): LINKS[f"Underdog wins + its best player over in {n}"]=star(s)
LINKS["Underdog wins + its 2nd and 3rd players over in points"]=star("PTS",(2,3))
LINKS["Underdog wins + its 6th to 8th players over in points"]=star("PTS",(6,7,8))
LINKS["Underdog wins + the game goes under"]=total(False)
LINKS["Underdog wins + the game goes over"]=total(True)
LINKS["Underdog wins + the opposing star under in points"]=star("PTS",opp=True,under=True)
LINKS["Underdog wins + the opposing star over in points"]=star("PTS",opp=True)
B=defaultdict(list)
for r in lab.board("nba"): B[r["id"],r["kind"]].append(r)
def good(q): return bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.10+1e-9
def dogs(h=1):
    for g in G:
        m=[r for r in B.get((g["id"],"GAME"),[]) if good(r["q"][h])]
        m=[r for r in m if sum(r["q"][h])/2<.5]
        if m: yield g,min(m,key=lambda r:sum(r["q"][h]))
def pick(g,kind,bar,home,pid=None,h=1):
    c=[r for r in B.get((g["id"],kind),[]) if r["home"]==home and (pid is None or r["pid"]==pid) and good(r["q"][h])]
    r=min(c,key=lambda r:abs(r["strike"]-bar),default=None)
    return r if r and abs(r["strike"]-bar)<=3 else None
def price(stat=None,opp=False,side="yes",mark=1.0,kind=None,ok=lambda r:True,h=1,single=False):
    out=[]
    for g,d in dogs(h):
        me=d["home"]!=opp
        if kind=="TEAMTOTAL":
            if g["spread"] is None: continue
            # bar from the 1-hour Kalshi board itself: the strike priced nearest 50 cents
            c=[r for r in B.get((g["id"],kind),[]) if r["home"]==me and good(r["q"][h])]
            m=min(c,key=lambda r:abs(sum(r["q"][h])/2-.5),default=None)
        else:
            r=T[g["id"],me].get(1)
            if not r or not ok(r): continue
            m=pick(g,stat,proj(r,stat),me,r["pid"],h)
        if not m: continue
        q=m["q"][h]; a=q[1] if side=="yes" else 1-q[0]; hit=m["won"] if side=="yes" else 1-m["won"]
        p=d["q"][h][1]*a*mark
        if single: p=a
        out.append(lab.bet(g["day"],g["id"],p+unit_fee(p),hit if single else d["won"]*hit,w=d["won"],leg=hit,ad=d["q"][h][1],al=a,d=d["ticker"],m=m["ticker"]))
    return out
