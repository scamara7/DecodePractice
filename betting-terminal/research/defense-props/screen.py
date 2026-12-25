from base import *                            # early part only: nothing here prints the late part
CUT=lab.cutoff()
E=[r for r in B if r["day"]<CUT]
N=0
def show(n,b):
    global N;N+=1
    x=lab.score(b)["early"];print(f"{n:42}",x)
def rest(rows,side,h,up=0):
    o=[]
    for r in rows:
        q=quote(r,h)
        if not q or not r["high"] or not r["low"]:continue
        if side=="no":
            p=q[1]+up
            if p>=1 or r["high"]<p-1e-9:continue
            c=1-p;w=1-r["won"]
        else:
            p=q[0]-up
            if p<=0 or r["low"]>p+1e-9:continue
            c=p;w=r["won"]
        o.append(lab.bet(r["day"],r["id"],c+.0175*c*(1-c),w,r=r,side=side))
    return o
if __name__=="__main__":
    for k,s in (("STL",1.5),("STL",2.5),("BLK",1.5),("BLK",2.5),("STOCK",2.5),("STOCK",3.5)):
        show(f"no {k}{s}",bets([r for r in E if r["kind"]==k and r["strike"]==s],"no"))
    for lo,hi in((.16,.25),(.26,.35),(.36,.5)):
        show(f"no ask {lo}-{hi}",bets([r for r in E if quote(r) and lo<=r["q"][1][1]<=hi],"no"))
    for h in(6,3):
        for sd in("no","yes"): show(f"rest {sd} at {h}h strikes 2+",rest([r for r in E if r["strike"]>=1.5],sd,h if h==6 else 6,0 if h==6 else .01))
    def moved(d,h=6):
        return [r for r in E if quote(r) and quote(r,h) and (mid(r)-mid(r,h))*d>=.04]
    show("fell 4c -> no",bets(moved(-1),"no"));show("fell 4c -> yes",bets(moved(-1),"yes"));show("rose 4c -> yes",bets(moved(1),"yes"));show("rose 4c -> no",bets(moved(1),"no"))
    # results against price so far
    RES=defaultdict(list)
    for r in B:
        if quote(r):RES[who(r),r["kind"]].append((r["day"],r["won"]-mid(r)))
    def res(r):
        v=[x for d,x in RES[who(r),r["kind"]] if d<r["day"]]
        return sum(v)/len(v) if len(v)>=10 else None
    X=[(r,res(r)) for r in E if quote(r)]
    show("cold vs price -> no",bets([r for r,x in X if x is not None and x<=-.08],"no"))
    show("hot vs price -> yes",bets([r for r,x in X if x is not None and x>=.08],"yes"))
    show("wide 5-10c no, thin",bets([r for r in E if quote(r) and r["vol"]==0],"no"))
    big=[r for r in E if r["kind"]=="STL" and r["strike"]>=1.5 and (p:=P.get((r["id"],r["pid"]))) and p["proj"]["REB"]>=6]
    show("steals 2+ under bigs",bets(big,"no"))
    print("variants",N)
