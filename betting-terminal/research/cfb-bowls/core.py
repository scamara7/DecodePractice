from edge import lab
A=.5238
C=lab.cfb(); P=[g for g in C if g['post']]
po=lambda g:'College Football Playoff' in (g['notes'] or '')
B=[g for g in P if not po(g)]; CFP=[g for g in P if po(g)]
def spread(gs,side):                     # side(g)-> True home, False away, None skip. Pushes dropped
    o=[]
    for g in gs:
        h=side(g)
        if h is None or g['spread'] is None: continue
        m=(g['margin']+g['spread'])*(1 if h else -1)
        if m: o.append(lab.bet(g['day'],g['id'],A,m>0,g=g,h=h))
    return o
def ml(gs,side):
    o=[]
    for g in gs:
        h=side(g)
        if h is None: continue
        o.append(lab.bet(g['day'],g['id'],(g['p'] if h else 1-g['p'])*1.045,(g['margin']>0)==h,g=g,h=h))
    return o
def total(gs,over):
    return [lab.bet(g['day'],g['id'],A,(g['points']>g['total'])==over,g=g) for g in gs if g['total'] is not None and g['points']!=g['total']]
dog=lambda g:None if not g['spread'] else g['spread']>0
fav=lambda g:None if not g['spread'] else g['spread']<0
dogp=lambda g:None if g['p']==.5 else g['p']<.5
favp=lambda g:None if g['p']==.5 else g['p']>.5
def better(g):
    a,b=g['home_rank'],g['away_rank']
    return None if a==b or not (a or b) else (a or 99)<(b or 99)
def unranked(g): return None if bool(g['home_rank'])==bool(g['away_rank']) else not g['home_rank']
R1=[g for g in CFP if 'First Round' in g['notes']]
# Kalshi, one bet per game per rule, one hour before kickoff
from edge import espn,config
POST={g['id'] for g in espn.season_games('cfb',config.LEAGUES['cfb']['season']) if g['season_type']==3}
def kalshi(what,ids=POST,h=1):
    by={}
    for r in lab.board('cfb'):
        if ids is None or r['id'] in ids: by.setdefault(r['id'],[]).append(r)
    o=[]
    ok=lambda r:r['q'][h] and 0<r['q'][h][0]<r['q'][h][1]<1 and r['q'][h][1]-r['q'][h][0]<=.1001
    mid=lambda r:sum(r['q'][h])/2
    for i,rs in by.items():
        gm=[r for r in rs if r['kind']=='GAME' and ok(r)]
        if len(gm)!=2 or gm[0]['home']==gm[1]['home'] or mid(gm[0])==mid(gm[1]): continue
        f=max(gm,key=mid); d=min(gm,key=mid)
        if what in('dog win','fav win'): r,s=(d if what=='dog win' else f),'yes'
        else:
            if what in('dog spread','fav spread'):
                c=[r for r in rs if r['kind']=='SPREAD' and r['home']==f['home'] and ok(r)]; s='yes' if what=='fav spread' else 'no'
            else: c=[r for r in rs if r['kind']=='TOTAL' and ok(r)]; s='yes' if what=='over' else 'no'
            if not c: continue
            r=min(c,key=lambda r:(abs(mid(r)-.5),r['strike']))
            if abs(mid(r)-.5)>.1: continue
        x=lab.buy(r['q'][h],s)
        if x: o.append(lab.bet(r['day'],i,x,r['won'] if s=='yes' else 1-r['won'],t=r['ticker'],s=s))
    return o
