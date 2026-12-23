import numpy as np
from collections import defaultdict
from edge import lab
from edge.pricing import unit_fee
B=[r for r in lab.board("nba") if r['won'] in (0,1)]
PL=("PTS","REB","AST","3PT","PRA"); H=lab.HOURS
def ok(q): return bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.1001
def mid(q): return (q[0]+q[1])/2
def fam(r):
    k=r['kind']
    if k=='GAME': return (r['id'],k) if r['home'] else None      # the two sides of a game mirror each other: use one
    if k in ('SPREAD','TOTAL'): return (r['id'],k)
    if k=='TEAMTOTAL': return (r['id'],k,r['home'])
    return (r['id'],k,r['name'])
G=defaultdict(list)
for r in B:
    # no player filter needed: name is always present
    r['ha']='-HOME' if r['home'] else ''
    f=fam(r)
    if f: G[f].append(r)
def main(h):
    """one market per question: the one whose price at hour h is closest to 50c"""
    out={}
    for f,v in G.items():
        c=[r for r in v if ok(r['q'][h])]
        if c:
            m=min(c,key=lambda r:(abs(mid(r['q'][h])-.5),r['ticker']))
            if .2<=mid(m['q'][h])<=.8 or m['kind']=='GAME': out[f]=m     # a lone far-off rung is not a main line
    return out
M={h:main(h) for h in H}
def bet(r,h,side,quote=None,**k):
    c=lab.buy(quote or r['q'][h],side)
    return None if c is None else lab.bet(r['day'],r['id'],c,r['won'] if side=='yes' else 1-r['won'],r=r,side=side,h=h,**k)
def bets(it): return [b for b in it if b]
def both(h,keep=lambda f:True): return bets(bet(r,h,s) for f,r in M[h].items() if keep(f) for s in('yes','no'))
def ml(h,dog): return bets(bet(r,h,'yes') for r in B if r['kind']=='GAME' and ok(r['q'][h]) and ((mid(r['q'][h])<.4999) if dog else (mid(r['q'][h])>.5001)))
def props(h,side,keep=lambda f:True): return bets(bet(r,h,side) for f,r in M[h].items() if f[1] in PL and keep(f))
STUCK=[0]
def flip(sides=('yes','no')):
    out=[];STUCK[0]=0
    for r in M[12].values():
        for s in sides:
            b=bet(r,12,s); q=r['q'][0]
            if not b: continue
            if q and 0<q[0]<1 and 0<q[1]<1:      # sell at the bid (for NO: 1 minus the ask)
                x=q[0] if s=='yes' else 1-q[1]; b['won']=max(0,x-unit_fee(x))
            else: STUCK[0]+=1                    # nobody to sell to: hold it to the result
            out.append(b)
    return out
def brier(h1=24,h2=0,tight=True):
    """same markets, all strikes; squared miss of the middle of the quote at each time"""
    seen=[]
    for r in B:
        if r['kind']=='GAME' and not r['home']: continue
        a,b=r['q'][h1],r['q'][h2]
        if ok(a) and ok(b): seen.append((r['id'],r['kind'],r['day'],(mid(a)-r['won'])**2,(mid(b)-r['won'])**2))
    return seen
def bsum(rows):
    g=defaultdict(list)
    for x in rows: g[x[0]].append(x[3]-x[4])
    t=np.array([sum(v) for v in g.values()]);c=np.array([len(v) for v in g.values()])
    i=np.random.default_rng(5).integers(0,len(t),(4000,len(t)));d=t[i].sum(1)/c[i].sum(1)
    return dict(n=len(rows),games=len(g),miss_before=round(float(np.mean([x[3] for x in rows])),4),miss_after=round(float(np.mean([x[4] for x in rows])),4),
      gain=round(float(t.sum()/c.sum()),4),gain_lo=round(float(np.percentile(d,5)),4),gain_hi=round(float(np.percentile(d,95)),4))
def projected():
    """own chance for each player market, from four EARLIER seasons: how often players projected about the same beat that strike"""
    P=lab.players(); S=("PTS","REB","AST","3PT")
    val=lambda r,k:sum(r[s] for s in S[:3]) if k=='PRA' else r[k]
    prj=lambda r,k:sum(r['proj'][s] for s in S[:3]) if k=='PRA' else r['proj'][k]
    now={(r['id'],r['pid']):r for r in P if r['season']==lab.SEASON}
    old=[r for r in P if r['season']<lab.SEASON]; tab={}
    for k in PL:
        x=np.array([prj(r,k) for r in old]);y=np.array([val(r,k) for r in old]);o=np.argsort(x,kind='stable');tab[k]=(x[o],y[o])
    memo={}
    for r in B:
        if r['kind'] not in PL or not ok(r['q'][12]): continue
        n=now.get((r['id'],r['pid']))
        if not n: continue
        k=r['kind'];m=prj(n,k);key=(k,round(m,2),r['strike'])
        if key not in memo:
            x,y=tab[k];i=int(np.searchsorted(x,m));lo=max(0,min(i-400,len(x)-800));memo[key]=float((y[lo:lo+800]>r['strike']).mean())
        yield r,memo[key]
def disagree(gap=.10):
    out=[]
    for r,p in projected():
        b,a=r['q'][12]
        if p-a>=gap-1e-9: out.append(bet(r,12,'yes',p=p))
        elif b-p>=gap-1e-9: out.append(bet(r,12,'no',p=p))
    return bets(out)
