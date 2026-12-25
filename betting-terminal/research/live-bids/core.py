import sys
import numpy as np
from edge import lab
fee=lambda p:0.0175*p*(1-p)
def side(q,h):   # [bid, ask] of that team
    return (q[0],q[1]) if h else (round(1-q[1],4),round(1-q[0],4))
def ok(q): return bool(q) and q[0] is not None and q[1] is not None and 0<q[0]<q[1]<1
def rest(g,h,X,start=-1,until=6,sell=None,through=0):
    """Rest a bid at X from minute index `start`; fills at a LATER minute's ask <= X. Returns bet or None."""
    X=round(X,4)
    if X<.01: return None
    M=g["mins"]
    for j in range(start+1,len(M)):
        m=M[j]
        if m["per"]>4 or m["left"]<until: return None
        a=side(m["q"],h)[1] if m["q"][0] is not None and m["q"][1] is not None else 0
        if not 0<a<1: continue                      # an ask of 1 means nobody is really offering
        if a<=X-through+1e-9:
            won=float(g["won"] if h else 1-g["won"]); sold=False
            if sell:
                S=round(sell,4)
                if S<.995:
                    for k in range(j+1,len(M)):
                        if M[k]["q"][0] is not None and side(M[k]["q"],h)[0]>=S-1e-9:
                            won=S-fee(S);sold=True;break
            return lab.bet(g["day"],g["id"],X+fee(X),won,h=h,j=j,X=X,sold=sold,win=g["won"] if h else 1-g["won"],per=m["per"],q=m["q"],lead=m["lead"])
    return None
def tip(g,h):
    return side(g["pre"],h)[1] if ok(g["pre"]) and g["pre"][1]-g["pre"][0]<=.1 else None
def under(d,who="both",up=None,back=False,**k):
    """who: both / fav (60%+) / dog (under 50)"""
    out=[];placed=0
    for g in lab.live():
        for h in (True,False):
            p=tip(g,h)
            if p is None or (who=="fav" and p<.6-1e-9) or (who=="dog" and p>=.5-1e-9): continue
            X=p-d
            if X<.01-1e-9: continue
            placed+=1
            b=rest(g,h,X,sell=X+up if up else p if back else None,**k)
            if b: out.append(b)
    return out,placed
def half(d,sell=None,trail=True):
    out=[];placed=0
    for g in lab.live():
        k=g["at"].get("half")
        if k is None: continue
        m=g["mins"][k]
        if m["lead"]==0 or not ok(m["q"]) or m["q"][1]-m["q"][0]>.1: continue
        h=(m["lead"]<0)==trail
        X=side(m["q"],h)[1]-d
        if X<.01-1e-9: continue
        placed+=1
        b=rest(g,h,X,start=k,sell=X+sell if sell else None)
        if b: out.append(b)
    return out,placed
def forty(X=.4):
    out=[];placed=0
    for g in lab.live():
        a,b=tip(g,True),tip(g,False)
        if a is None or not(X<a<=1-X+.011 and X<b<=1-X+.011): continue
        placed+=2
        out+=[r for r in (rest(g,True,X),rest(g,False,X)) if r]
    return out,placed
def market(who):
    out=[]
    for g in lab.live():
        for h in (True,False):
            p=tip(g,h)
            if p is None or (who=="fav" and p<.6) or (who=="dog" and p>=.5):continue
            c=lab.buy(g["pre"],"yes" if h else "no")
            if c: out.append(lab.bet(g["day"],g["id"],c,g["won"] if h else 1-g["won"]))
    return out,len(out)

def leader_after(d):
    """After halftime, when the trailing team's price is d under its halftime price, buy the LEADER at the next minute's ask."""
    out=[];n=0
    for g in lab.live():
        k=g["at"].get("half")
        if k is None: continue
        m=g["mins"][k]
        if m["lead"]==0 or not ok(m["q"]): continue
        h=m["lead"]<0; n+=1
        b=rest(g,h,side(m["q"],h)[1]-d,start=k)
        if not b or b["j"]+1>=len(g["mins"]): continue
        q=g["mins"][b["j"]+1]["q"]
        c=lab.buy(q,"no" if h else "yes")
        if c: out.append(lab.bet(g["day"],g["id"],c,1-g["won"] if h else g["won"],win=1-g["won"] if h else g["won"]))
    return out,n
THEORIES=[
 ("Bid 10 cents under the tip price on both teams",lambda:under(.1)),
 ("Bid 20 cents under the tip price on both teams",lambda:under(.2)),
 ("Bid 10 cents under on favorites only (60%+)",lambda:under(.1,"fav")),
 ("Bid 20 cents under on favorites only (60%+)",lambda:under(.2,"fav")),
 ("Bid 5 cents under on underdogs only",lambda:under(.05,"dog")),
 ("Bid 10 cents under on underdogs only",lambda:under(.1,"dog")),
 ("Bid 10 under on both teams, sell when it's up 10",lambda:under(.1,up=.1)),
 ("Bid 10 under on favorites, sell back at the tip price",lambda:under(.1,"fav",back=True)),
 ("At halftime, bid 5 cents under on the team that's behind",lambda:half(.05)),
 ("Bid 40 cents on both teams in close matchups",lambda:forty()),
 ("At halftime, bid 10 cents under on the team that's ahead",lambda:half(.1,trail=False)),
 ("Buy the halftime leader once the trailer slips 3 more cents",lambda:leader_after(.03)),
 ("Bid 10 cents under on underdogs, first quarter only",lambda:under(.1,"dog",until=36)),
]
