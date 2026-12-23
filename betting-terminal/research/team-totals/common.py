import sys
from edge import lab
G=lab.games(); BY={g["id"]:g for g in G}
def ok(q): return bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.1001
def mid(r,h): return sum(r["q"][h])/2
def half(v,h):
    "strike where Kalshi's own prices cross 50 cents (straight line between neighbouring strikes)"
    v=sorted(v,key=lambda r:r["strike"])
    for a,b in zip(v,v[1:]):
        x,y=mid(a,h),mid(b,h)
        if x>=.5>=y and x>y and b["strike"]-a["strike"]<=6: return a["strike"]+(x-.5)/(x-y)*(b["strike"]-a["strike"])
def teams(h=1):
    lad,tot,ml={},{},{}
    for r in lab.board("nba"):
        if not ok(r["q"][h]): continue
        if r["kind"]=="TEAMTOTAL": lad.setdefault((r["id"],r["home"]),[]).append(r)
        elif r["kind"]=="TOTAL": tot.setdefault(r["id"],[]).append(r)
        elif r["kind"]=="GAME": ml.setdefault(r["id"],{})[r["home"]]=mid(r,h)
    out=[]
    for (i,home),v in sorted(lad.items()):
        m=min(v,key=lambda r:(round(abs(mid(r,h)-.5),4),r["strike"])); g=BY.get(i); w=ml.get(i,{})
        win=w[home] if home in w else 1-w[not home] if w else None
        t=dict(id=i,home=home,day=m["day"],m=m,v=v,h=h,g=g,win=win,at=half(v,h),tot=half(tot.get(i,[]),h),line=None,rest=None)
        if g:
            s="home" if home else "away"; t["rest"]=g[s+"_rest"]
            if g["total"] and g["spread"] is not None: t["line"]=g["total"]/2-(1 if home else -1)*g["spread"]/2
        out.append(t)
    d={(t["id"],t["home"]):t for t in out}
    for t in out: t["other"]=d.get((t["id"],not t["home"]))
    return out
def kx(rows,side):
    "side: yes, no, or a function of the row"
    out=[]
    for t in rows:
        s=side(t) if callable(side) else side; m=t["m"]; c=lab.buy(m["q"][t["h"]],s)
        if c: out.append(lab.bet(t["day"],t["id"],c,m["won"] if s=="yes" else 1-m["won"],t=t,s=s))
    return out
def imp(fav,over):
    out=[]
    for g in G:
        if not g["total"] or not g["spread"]: continue
        home=(g["spread"]<0)==fav; bar=g["total"]/2+(1 if fav else -1)*abs(g["spread"])/2
        x=(g["hs"] if home else g["as_"])-bar
        if x: out.append(lab.bet(g["day"],g["id"],.5238,int((x>0)==over),x=x,g=g))
    return out
def cheap(T): return [t for t in T if t["line"] is not None and t["at"] is not None and abs(t["at"]-t["line"])>=2]
side=lambda t:"yes" if t["at"]<t["line"] else "no"
