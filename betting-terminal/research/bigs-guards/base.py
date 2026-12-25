"""Shared pieces. Everything is what was showing 1 hour before the game."""
from edge import lab
import numpy as np, collections
H=1
def ok(q): return bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.1001
def mid(q): return (q[0]+q[1])/2
B=lab.board("nba"); G={g["id"]:g for g in lab.games() if g["season"]==2027}
T=collections.defaultdict(list); S=collections.defaultdict(list); WIN={}
for r in B:
    if not ok(r["q"][H]): continue
    if r["kind"]=="TOTAL": T[r["id"]].append((abs(mid(r["q"][H])-.5),r["strike"]))
    if r["kind"]=="SPREAD": S[r["id"]].append((abs(mid(r["q"][H])-.5),-r["strike"] if r["home"] else r["strike"]))
    if r["kind"]=="GAME": WIN[r["id"],r["home"]]=mid(r["q"][H])
TOT={k:min(v)[1] for k,v in T.items()}; SPR={k:min(v)[1] for k,v in S.items()}     # Kalshi's own total and home spread, 1 hour out
def fifth(day):           # cut points from this season's earlier games only
    t=[g["total"] for g in G.values() if g["day"]<day and g["total"]]
    return np.percentile(t,[20,80])
CUT={d:fifth(d) for d in {r["day"] for r in B}}
M=collections.defaultdict(list)
for r in B:
    if r["kind"] in("REB","AST") and r["pid"] and ok(r["q"][H]): M[r["id"],r["pid"],r["kind"]].append(r)
TEAM=collections.defaultdict(list); P={}
for r in lab.players():
    if r["season"]==2027 and r["day"]>="2026-11-06": TEAM[r["id"],r["home"]].append(r); P[r["id"],r["pid"]]=r
LINE={(l["id"],l["pid"],l["stat"]):l for l in lab.lines()}
def main(p,stat):         # the strike closest to a coin flip
    c=M.get((p["id"],p["pid"],stat)); 
    return min(c,key=lambda r:abs(mid(r["q"][H])-.5)) if c else None
def mk(r,side):
    c=lab.buy(r["q"][H],side)
    return None if c is None else lab.bet(r["day"],r["id"],c,r["won"] if side=="yes" else 1-r["won"],r=r)
def top(ps,s): return max(ps,key=lambda p:p["proj"][s])
def guard(ps):            # no positions on file: top projected passer, if he passes more than he rebounds
    p=top(ps,"AST"); return p if p["proj"]["AST"]>p["proj"]["REB"] else None
def win(k): return WIN.get(k) if k in WIN else (1-WIN[k[0],not k[1]] if (k[0],not k[1]) in WIN else None)
def picks():
    o=collections.defaultdict(list)
    for (g,h),ps in TEAM.items():
        d=ps[0]["day"]; t=TOT.get(g); s=SPR.get(g); w=win((g,h)); c=CUT.get(d); big=top(ps,"REB"); lead=guard(ps)
        if t is not None and c is not None and t<=c[0]: o["1"].append((big,"REB","yes"))
        if t is not None and c is not None and t>=c[1] and lead: o["2"].append((lead,"AST","yes"))
        o["3"].append((top(ps,"PTS"),"REB","no"))
        if w is not None and w<.5 and lead: o["4"].append((lead,"AST","yes"))
        if s is not None and (s if h else -s)<=-8: o["7"].append((big,"REB","yes"))
    return o
def bets(l):
    ms=[(main(p,st),side) for p,st,side in l]
    return [b for b in [mk(m,side) for m,side in ms if m] if b]
def dk(l):
    x=[]
    for p,st,side in l:
        v=LINE.get((p["id"],p["pid"],st))
        if v and v["did"]!=v["line"]: x.append((v["over"],v["did"]>v["line"]))
    return (len(x),*np.round(np.mean(x,0),3)) if x else None
def listed():
    o=picks(); out={k:bets(v) for k,v in o.items()}
    for k,st,lo,hi in(("5","REB",8,11),("6","AST",7,10)):
        rs=[r for (g,pid,kk),v in M.items() if kk==st and (g,pid) in P and lo<=P[g,pid]["proj"][st]<=hi for r in v if r["strike"]==9.5]
        for s in("yes","no"): out[k+s]=[b for r in rs if (b:=mk(r,s))]
    return out,o
