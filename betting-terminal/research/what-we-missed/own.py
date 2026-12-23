from theories import *
def lag(mv=.03,flat=.01,dirs=(1,-1)):
    """points price moved, his other stats didn't: bet the others the same way at 1h"""
    o=[]
    for (g,p,k),rows in idx.items():
        if k!="PTS": continue
        m=main([r for r in rows if ok(r['q'][6]) and ok(r['q'][1])],6)
        if not m: continue
        d=mid(m['q'][1])-mid(m['q'][6])
        for s in dirs:
            if d*s<mv-1e-9: continue
            for st in ("REB","AST","3PT"):
                r=main(idx.get((g,p,st),[]),6)
                if r and ok(r['q'][1]) and abs(mid(r['q'][1])-mid(r['q'][6]))<=flat+1e-9: add(o,yes(r,1,"yes" if s>0 else "no"))
    return o
def trip(which="first_home",k=4,fade=True):
    o=[];h=collections.defaultdict(list)
    for g in sorted(lab.games(),key=lambda g:g['start']):
        for s in("home","away"):
            h[g['season'],g[s]].append((g,s=="home"))
    for gs in h.values():
        for i,(g,home) in enumerate(gs):
            prev=gs[max(0,i-k):i]
            if which=="first_home": hit=home and len(prev)==k and not any(x[1] for x in prev)
            else: hit=not home and i>=k-1 and not any(x[1] for x in gs[i-k+1:i]) and i+1<len(gs) and gs[i+1][1]
            if hit and not g['neutral'] and not g['playoffs']:
                m=(g['margin']+g['spread'])*(1 if home else -1)
                if m: o.append(lab.bet(g['day'],g['id'],.5238,float((m<0)==fade)))
    return o
tot=collections.defaultdict(list)
for r in B:
    if r['kind']=="TOTAL": tot[r['id']].append(r)
def outtotal(sd="no"):
    o=[];seen=set()
    for t,g,s,now in star_out():
        if g['id'] in seen: continue
        seen.add(g['id']);m=main(tot.get(g['id'],[]),1)
        if m: add(o,yes(m,1,sd))
    return o
def exit5(fade=True):
    """star left the last game early (same rule as idea 2), closing spread at -110, five seasons"""
    X=collections.defaultdict(dict);h=collections.defaultdict(list);o=[]
    for r in P: X[r['team'],r['id']][r['pid']]=r
    for g in sorted(lab.games(),key=lambda g:g['start']):
        for s in("home","away"): h[g['season'],g[s]].append(g)
    for (_,t),gs in h.items():
        for a,b in zip(gs,gs[1:]):
            x=X.get((t,a['id']))
            if not x or b['start']-a['start']>3.5*86400 or abs(a['margin'])>=20: continue
            s=min(x.values(),key=lambda r:r['rank'])
            if s['proj']['MIN']>=25 and s['MIN']<=.6*s['proj']['MIN']:
                m=(b['margin']+b['spread'])*(1 if b['home']==t else -1)
                if m: o.append(lab.bet(b['day'],b['id'],.5238,float((m<0)==fade)))
    return o
OWN=[("exit fade",exit5,{},"seasons"),("exit back",exit5,dict(fade=False),"seasons"),("lag 3c both",lag,{}, "kalshi"),("lag 5c down",lag,dict(mv=.05,dirs=(-1,)),"kalshi"),("lag 3c down",lag,dict(dirs=(-1,)),"kalshi"),("lag 5c both",lag,dict(mv=.05),"kalshi"),
("home after 4 road fade",trip,{}, "seasons"),("last of 4 road fade",trip,dict(which="last"),"seasons"),("last of 4 back",trip,dict(which="last",fade=False),"seasons"),("home after 4 back",trip,dict(fade=False),"seasons"),
("star out under",outtotal,{}, "kalshi"),("star out over",outtotal,dict(sd="yes"),"kalshi")]
if __name__=="__main__":
    for n,f,k,by in OWN: print(n,lab.score(f(**k),by)['early'])
    pc=lab.poly("cfb");print(len(pc),len({r['id'] for r in pc}),sum(r['poly'].get(1) is not None for r in pc),collections.Counter(r['kind'] for r in pc))
    print(sum(1 for r in CF if r['kind']=="GAME" and not ok(r['q'][24])),"cfb game mkts w/o usable 24h of",sum(r['kind']=="GAME" for r in CF))
    # hand checks
    for r in t1()[:6]: x=r['r'];print(x['ticker'],x['q'],x['won'],round(r['cost'],3))
    for r in t10()[:6]: x=r['r'];print(x['ticker'],x['q'],x['low'],x['high'],x['won'],round(r['cost'],3),r['won'])
    for r in t11(): x=r['r'];print(x['ticker'],x['q'][1],x['poly'],x['won'])
