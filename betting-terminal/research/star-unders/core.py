import sys
from collections import Counter, defaultdict
from edge import lab
G={g["id"]:g for g in lab.games()}
P=lab.players()
prev={}; seen={}
for r in sorted(P,key=lambda r:G[r["id"]]["start"]):
    k=(r["season"],r["pid"]); r["last"]=seen.get(k); seen[k]=r["PTS"]
    r["b2b"]=G[r["id"]]["home_rest" if r["home"] else "away_rest"]==1
TOP=[r for r in P if r["rank"]==1]
CLEAR=4.0
def nearest(ms,h):
    c=[m for m in ms if m["q"][h] and lab.buy(m["q"][h],"yes") and m["q"][h][1]-m["q"][h][0]<=.1001 and lab.buy(m["q"][h],"no")]
    return min(c,key=lambda m:(abs(sum(m["q"][h])/2-.5),m["strike"])) if c else None
mk=defaultdict(list)
for m in lab.board("nba"):
    if m["pid"] and m["kind"] in("PTS","PRA","REB","AST"): mk[m["id"],m["pid"],m["kind"]].append(m)
def picks(kind="PTS",h=0,rows=TOP):
    out=[]
    for r in rows:
        m=nearest(mk.get((r["id"],r["pid"],kind),[]),h)
        if m: out.append((r,m))
    return out
def bets(pk,side,h=0,f=lambda r,m:True):
    return [lab.bet(r["day"],r["id"],lab.buy(m["q"][h],side),m["won"] if side=="yes" else 1-m["won"]) for r,m in pk if f(r,m)]
F={"all":lambda r,m:True,
 "dog":lambda r,m:r["win"]<.5 and (r["gap"] or 0)>=CLEAR,"fav":lambda r,m:r["win"]>.5 and (r["gap"] or 0)>=CLEAR,
 "28":lambda r,m:m["strike"]>=27.5,"35":lambda r,m:r["last"] is not None and r["last"]>=35,"b2b":lambda r,m:r["b2b"]}
# longer history
nm={(r["id"],lab._props.who(r["name"])):r for r in P}
g=defaultdict(list)
for s in lab.stars(): g[s["id"],s["who"]].append(s)
HIST=[];miss=0
for (i,w),v in g.items():
    v=[dict(s,q={0:[s["bid"],s["ask"]]}) for s in v]; m=nearest(v,0)
    r=nm.get((i,lab._props.who(w)))
    if r is None: miss+=1;continue
    if m: m["won"]=m["over"];HIST.append((r,m))
DK=defaultdict(dict)
for l in lab.lines(): DK[l["id"],l["pid"]][l["stat"]]=l
def dk(rows,side,f=lambda r,m:True,vig=1.045,pick=lambda x:x.get("PTS")):
    out=[]
    for r in rows:
        l=pick(DK.get((r["id"],r["pid"]),{}))
        if not l or l["did"]==l["line"] or not 0<l["over"]<1: continue
        m=dict(strike=l["line"])
        if f(r,m):
            p=l["over"] if side=="yes" else 1-l["over"]; w=l["did"]>l["line"]
            out.append(lab.bet(r["day"],r["id"],p*vig,w if side=="yes" else not w))
    return out
