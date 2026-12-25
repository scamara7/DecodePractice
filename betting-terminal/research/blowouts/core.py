import sys, collections
import numpy as np
from edge import lab
H=1
CUT=lab.cutoff("kalshi")
def spreads1h():
    """expected home margin at 1 hour, from Kalshi's own spread ladder: where the chance crosses 50%"""
    g=collections.defaultdict(list)
    for r in lab.board("nba"):
        if r["kind"]=="SPREAD":
            q=r["q"].get(H)
            if q and 0<q[0]<q[1]<1 and q[1]-q[0]<=.10:
                m=(q[0]+q[1])/2
                g[r["id"]].append((r["strike"],m) if r["home"] else (-r["strike"],1-m))   # P(home margin > x)
    out={}
    for i,v in g.items():
        v.sort(); x=np.array([a for a,_ in v]); p=np.minimum.accumulate(np.array([b for _,b in v]))
        if len(v)>3 and p[0]>=.5>=p[-1]: out[i]=float(np.interp(-.5,-p,x))
    return out
SP=spreads1h()
PL={(r["id"],r["pid"]):r for r in lab.players() if r["season"]==lab.SEASON}
LEAD={}
for r in PL.values():
    k=(r["id"],r["home"])
    if k not in LEAD or r["proj"]["AST"]>LEAD[k]["proj"]["AST"]: LEAD[k]=r
def rungs():
    """one market per player and stat: the rung priced nearest to 50% one hour before"""
    best={}
    for r in lab.board("nba"):
        if r["kind"] not in("PTS","REB","AST","3PT","PRA") or r["id"] not in SP: continue
        p=PL.get((r["id"],r["pid"])); q=r["q"].get(H)
        if not p or not q or not 0<q[0]<q[1]<1 or q[1]-q[0]>.1001: continue
        d=abs((q[0]+q[1])/2-.5); k=(r["id"],r["pid"],r["kind"])
        if k not in best or d<best[k][0]:
            best[k]=(d,dict(day=r["day"],id=r["id"],kind=r["kind"],q=q,won=r["won"],strike=r["strike"],name=r["name"],p=p,rank=p["rank"],
              fav=SP[r["id"]]*(1 if p["home"] else -1),lead=LEAD[r["id"],p["home"]]["pid"]==p["pid"]))
    return [v for _,v in best.values()]
R=rungs()
def dk():
    G={g["id"]:g for g in lab.games() if g["season"]==lab.SEASON}; out=[]
    for r in lab.lines():
        p=PL.get((r["id"],r["pid"]))
        if not p or r["did"]==r["line"] or r["over"] is None: continue
        q=r["over"]
        out.append(dict(day=r["day"],id=r["id"],kind=r["stat"],over=q,won=float(r["did"]>r["line"]),p=p,rank=p["rank"],fav=-p["spread"],
            lead=LEAD[r["id"],p["home"]]["pid"]==p["pid"]))
    return out
DK=dk()
VIG=22/21     # -110 on both sides
def kal(f,side,rows=None):
    o=[]
    for r in rows or R:
        if f(r):
            c=lab.buy(r["q"],side)
            if c and c<1: o.append(lab.bet(r["day"],r["id"],c,r["won"] if side=="yes" else 1-r["won"]))
    return o
def dkb(f,side):
    return [lab.bet(r["day"],r["id"],min(.99,VIG*(r["over"] if side=="yes" else 1-r["over"])),r["won"] if side=="yes" else 1-r["won"]) for r in DK if f(r)]
T=[("Points under, top three scorers on favorites of 12+",lambda k:lambda r:r["kind"]==k and r["fav"]>=12 and r["rank"]<=3,"no"),
   ("Points over, 7th man and lower on favorites of 12+",lambda k:lambda r:r["kind"]==k and r["fav"]>=12 and r["rank"]>=7,"yes"),
   ("Points under, best scorer on underdogs of 12+",lambda k:lambda r:r["kind"]==k and r["fav"]<=-12 and r["rank"]==1,"no"),
   ("Points over, best scorers when the spread is 3 or less",lambda k:lambda r:r["kind"]==k and abs(r["fav"])<=3 and r["rank"]==1,"yes")]
LG=lambda r:r["kind"]=="AST" and r["fav"]<=-12 and r["lead"]
