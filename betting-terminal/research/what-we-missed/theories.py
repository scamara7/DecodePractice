import sys, collections
from edge import lab
from edge.pricing import unit_fee
mid=lambda q: (q[0]+q[1])/2 if q and 0<q[0]<q[1]<1 else None
ok=lambda q: bool(q) and 0<q[0]<q[1]<1 and q[1]-q[0]<=.10001
C=lab.cutoff
B=lab.board("nba")
P=lab.players()
idx=collections.defaultdict(list)
for r in B:
    if r['pid']: idx[r['id'],r['pid'],r['kind']].append(r)
def main(rows,h):
    c=[r for r in rows if ok(r['q'][h])]
    return min(c,key=lambda r:abs(mid(r['q'][h])-.5)) if c else None
def yes(r,h,side="yes"):
    c=lab.buy(r['q'][h],side) if ok(r['q'][h]) else None
    return None if c is None else lab.bet(r['day'],r['id'],c,r['won'] if side=="yes" else 1-r['won'],r=r)
def add(o,b):
    if b: o.append(b)
def t1(up=.05,flat=.01):
    o=[]
    for (g,p,k),rows in idx.items():
        if k!="PTS": continue
        m=[(a:=mid(r['q'][6]),b:=mid(r['q'][1]),b-a) for r in rows if ok(r['q'][6]) and ok(r['q'][1])]
        m=[x for x in m]
        if not m: continue
        if min(m,key=lambda x:abs(x[0]-.5))[2]<up-1e-9: continue
        for s in ("REB","AST","3PT"):
            r=main([r for r in idx.get((g,p,s),[]) if ok(r['q'][6])],6)
            if r and ok(r['q'][1]) and abs(mid(r['q'][1])-mid(r['q'][6]))<=flat+1e-9: add(o,yes(r,1))
    return o
# team histories this season
T=collections.defaultdict(dict)
for r in P:
    if r['season']==lab.SEASON: T[r['team'],r['id']][r['pid']]=r
G={g['id']:g for g in lab.games()}
S=collections.defaultdict(list)
for g in sorted((g for g in lab.games() if g['season']==lab.SEASON),key=lambda g:g['start']):
    for t in (g['home'],g['away']): S[t].append(g)
def early_exits(frac=.6):
    for t,gs in S.items():
        for a,b in zip(gs,gs[1:]):
            if b['start']-a['start']>3.5*86400 or abs(a['margin'])>=20: continue
            x=T.get((t,a['id']))
            if not x: continue
            s=min(x.values(),key=lambda r:r['rank'])
            if s['proj']['MIN']>=25 and s['MIN']<=frac*s['proj']['MIN']: yield t,a,b,s,x
gm={(r['id'],r['home']):r for r in B if r['kind']=="GAME"}
def t2():
    o=[]
    for t,a,b,s,x in early_exits():
        r=gm.get((b['id'],b['home']==t))
        if r: add(o,yes(r,12,"no"))
    return o
def t3():
    o=[]
    for t,a,b,s,x in early_exits():
        for r in sorted((r for r in x.values() if r['pid']!=s['pid']),key=lambda r:r['rank'])[:3]:
            m=main(idx.get((b['id'],r['pid'],"PTS"),[]),12)
            if m: add(o,yes(m,12))
    return o
def star_out():
    """best projected scorer of the team in its last three games, who played one of them and isn't playing now"""
    for t,gs in S.items():
        for i,g in enumerate(gs):
            now=T.get((t,g['id'])); last=[T.get((t,h['id'])) for h in gs[max(0,i-3):i]]
            pool={}
            for x in last:
                if x: pool.update(x)
            if not now or not pool: continue
            s=max(pool.values(),key=lambda r:r['proj']['PTS'])
            if s['pid'] not in now and s['proj']['PTS']>=18: yield t,g,s,now
side=collections.defaultdict(list)
for r in lab.board("nba-side"):
    side[r['kind'],r['id'],r['pid']].append(r)
    if r['kind']=="2HTOTAL": side["2H",r['id'],0].append(r)
def t4(h=1,k=2):
    o=[]
    for t,g,s,now in star_out():
        for r in sorted(now.values(),key=lambda r:r['rank'])[:k]:
            for m in side.get(("PTSLEADER",g['id'],r['pid']),[]): add(o,yes(m,h))
    return o
def t5(h=1):
    o=[]
    for t,g,s,now in star_out():
        for p in now:
            for m in side.get(("2D",g['id'],p),[]):
                if ok(m['q'][h]) and .1<=mid(m['q'][h])<=.8: add(o,yes(m,h))
    return o
def t6(sp=3.5):
    o=[]
    for (k,g,_),rows in list(side.items()):
        if k=="2H" and g in G and abs(G[g]['spread'])<=sp:
            m=main(rows,1)
            if m: add(o,yes(m,1))
    return o
CF=lab.board("cfb")
def t7(mv=.05,go=True):
    o=[];by=collections.defaultdict(list)
    for r in CF: by[r['id'],r['kind'],r['home'] if r['kind'] in("SPREAD","TEAMTOTAL","GAME") else None].append(r)
    done=collections.defaultdict(list)
    for (g,k,s),rows in by.items():
        m=main([r for r in rows if ok(r['q'][24])],24)
        if m: done[g,k].append(m)
    for (g,k),ms in done.items():
        if k!="TEAMTOTAL": ms=[min(ms,key=lambda r:(abs(mid(r['q'][24])-.5),r['ticker']))]
        for m in ms:
            if not ok(m['q'][1]): continue
            d=mid(m['q'][1])-mid(m['q'][24])
            if abs(d)>=mv-1e-9: add(o,yes(m,1,"yes" if (d>0)==go else "no"))
    return o
def t8():
    o=[];last={}
    for g in sorted(lab.cfb(),key=lambda g:g['start']):
        for s,sg in (("home",1),("away",-1)):
            k=(g['season'],g[s]);rk=g[s+"_rank"]
            if k in last and not last[k] and rk and g['spread'] is not None:
                m=(g['margin']+g['spread'])*sg
                if m: o.append(lab.bet(g['day'],g['id'],.5238,float(m<0)))
            last[k]=rk
    return o
BT={r['ticker']:r for r in B}
def t9(up=.05):
    o=[]
    for c in lab.combos():
        ratio=1.;seen=0
        for t,sd,px in c['legs']:
            r=BT.get(t)
            if not r or r['id'] not in G: continue
            left=(G[r['id']]['start']-c['hour'])/3600
            hs=[h for h in lab.HOURS if h>=left+3 and ok(r['q'][h])]
            if not hs: continue
            old=mid(r['q'][min(hs)]);old=old if sd=="yes" else 1-old
            ratio*=px/old;seen+=1
        if seen and ratio>=1+up: o.append(lab.bet(c['day'],c['day'],c['cost'],c['won'],r=c))
    return o
def t10(off=.10):
    o=[];by=collections.defaultdict(list)
    for r in B:
        if r['kind'] in("GAME","SPREAD","TOTAL"): by[r['id'],r['kind']].append(r)
    for (g,k),rows in by.items():
        if k=="GAME": rows=[r for r in rows if r['home']]
        m=main(rows,6)
        if not m: continue
        b,a=m['q'][6]
        x=round(a-off,4)
        if x>=.01 and m['low'] and m['low']<=x+1e-9: o.append(lab.bet(m['day'],g,x+.0175*x*(1-x),m['won'],r=m))
        x=round(1-b-off,4)
        if x>=.01 and m['high'] and 1-m['high']<=x+1e-9: o.append(lab.bet(m['day'],g,x+.0175*x*(1-x),1-m['won'],r=m))
    return o
def t11(gap=.02):
    o=[]
    for r in lab.poly("cfb"):
        q,p=r['q'][1],r['poly'].get(1)
        if not ok(q) or not p: continue
        if p-q[1]>=gap-1e-9: add(o,yes(r,1))
        elif q[0]-p>=gap-1e-9: add(o,yes(r,1,"no"))
    return o
def t12(lo=.96,hi=.98,left=3):
    o=[]
    for g in lab.live():
        M=g['mins']
        for i in range(len(M)-1):
            m=M[i];n=M[i+1]
            if not(m['per']==4 and m['left']<left and m['lead']): continue
            sd="yes" if m['lead']>0 else "no"
            q=n['q'];p=q[1] if sd=="yes" else 1-q[0]
            if n['lead']*m['lead']>0 and lo-1e-9<=p<=hi+1e-9 and lab.buy(q,sd):
                o.append(lab.bet(g['day'],g['id'],lab.buy(q,sd),g['won'] if sd=="yes" else 1-g['won'],r=n));break
    return o
