import json, sys, collections
from math import lgamma
import numpy as np
from edge import lab
CHECK = len(sys.argv) > 1                       # any argument: extra checks instead of the JSON
KINDS = ('PTS','REB','AST','3PT')
L = lab.lines(); D = {(l['id'],l['pid'],l['stat']):l for l in L}
PJ = {(r['id'],str(r['pid'])):r['proj'] for r in lab.players() if r['day'] >= '2026-10-01'}
B = [r for r in lab.board() if r['kind'] in KINDS and r['pid'] and (r['id'],r['pid'],r['kind']) in D]
M = [r for r in B if D[r['id'],r['pid'],r['kind']]['line'] == r['strike']]
fair = lambda r: D[r['id'],r['pid'],r['kind']]['over']
ok = lambda q: bool(q) and 0 < q[0] < q[1] < 1 and q[1]-q[0] <= .1001
def picks(h, edge, rows=M, f=fair, side=None, cond=lambda r,s: True):
    out = []
    for r in rows:
        q = r['q'][h]
        if not ok(q): continue
        for s in ('yes','no'):
            c = lab.buy(q,s); p = f(r) if s=='yes' else 1-f(r)
            if c and p-c >= edge-1e-9 and side in (None,s) and cond(r,s):
                out.append(lab.bet(r['day'], r['id'], c, r['won'] if s=='yes' else 1-r['won'], r=r, s=s, p=p, e=p-c))
    return out
def gap(gapmin, dk, h=0):                       # middles only pick the side; the price paid is the real quote
    out = []
    for r in M:
        q = r['q'][h]
        if not ok(q): continue
        d = fair(r)-sum(q)/2
        if abs(d) < gapmin-1e-9: continue
        s = 'yes' if (d>0)==dk else 'no'; c = lab.buy(q,s)
        if c: out.append(lab.bet(r['day'],r['id'],c,r['won'] if s=='yes' else 1-r['won'],r=r,s=s))
    return out
# other strikes: slide DraftKings' number up and down his ladder. Spread of results learned from seasons before 2025-26.
X = np.arange(0,121)
def nb(mu,phi):
    k = mu/(phi-1); lg = np.array([lgamma(x+k)-lgamma(x+1) for x in X])
    a = np.exp(lg-lgamma(k)+k*np.log(k/(k+mu))+X*np.log(mu/(k+mu))); return a/a.sum()
PHI = {}
old = [r for r in lab.players() if r['season'] < 2026]
for s in KINDS:
    v = np.array([(r['proj'][s],r[s]) for r in old if r['proj'][s] >= {'PTS':8,'REB':3,'AST':2,'3PT':1}[s]])
    PHI[s] = float(max(1.05, np.mean((v[:,1]-v[:,0])**2/v[:,0])))
MU = {s:np.geomspace(.2,45,220) for s in KINDS}
TAIL = {s:np.array([1-np.cumsum(nb(m,PHI[s])) for m in MU[s]]) for s in KINDS}   # TAIL[s][mean, k] = chance of more than k
def slide(r):
    l = D[r['id'],r['pid'],r['kind']]; T = TAIL[r['kind']]
    a, b = T[:,int(l['line'])], T[:,int(r['strike'])]
    return float(np.interp(l['over'], a, b))
O = [r for r in B if D[r['id'],r['pid'],r['kind']]['line'] != r['strike']]
def agree(r,s):
    p = PJ.get((r['id'],r['pid']));  return bool(p) and (p[r['kind']] > r['strike']) == (s=='yes')
T = [("Kalshi 2+ cents cheaper than DraftKings, at tip-off", picks(0,.02)), ("Kalshi 4+ cents cheaper than DraftKings, at tip-off", picks(0,.04)),
     ("Kalshi 6+ cents cheaper than DraftKings, at tip-off", picks(0,.06)), ("Kalshi 2+ cents cheaper than DraftKings, 1 hour out", picks(1,.02)),
     ("2+ cents cheaper, overs only", picks(0,.02,side='yes')), ("2+ cents cheaper, unders only", picks(0,.02,side='no'))]
T += [(f"2+ cents cheaper, {n} only", picks(0,.02,cond=lambda r,s,k=k: r['kind']==k)) for k,n in zip(KINDS,('points','rebounds','assists','threes'))]
T += [("When they disagree by 2+ cents, side with DraftKings", gap(.02,True)), ("When they disagree by 2+ cents, side with Kalshi", gap(.02,False))]
SLIDE = picks(0,.04,O,slide,cond=lambda r,s: .1<=slide(r)<=.9)
T += [("2+ cents cheaper and his past games agree", picks(0,.02,cond=agree)),
      ("Any price below DraftKings' fair number at tip-off", picks(0,0)),
      ("Other rungs of his ladder, 4+ cents below DraftKings", SLIDE)]
def main():
    print(json.dumps([dict(name=n, **{k:v for k,v in lab.score(b).items() if k!='cut'}) for n,b in T], indent=1))
def checks():
    cut = lab.cutoff(); print('PHI',PHI)
    for n,b in T:
        s = lab.score(b); print(n); [print('   ',k,s[k]) for k in ('all','early','late')]
    print('--early only variants')
    for n,b in [('agree1c',picks(0,.01,cond=agree)),('0c',picks(0,0)),('1c',picks(0,.01))]+[(f'slide{e}',picks(0,e,O,slide,cond=lambda r,s:.1<=slide(r)<=.9)) for e in (.02,.04,.06)]:
        print(n, lab.score(b)['early'])
    rng = np.random.default_rng(1)
    for h in (0,1):
      for g in (0,.02,.04):
        for part in ('all','early','late'):
          w = [r for r in M if ok(r['q'][h]) and abs(fair(r)-sum(r['q'][h])/2) >= g-1e-9 and (part=='all' or (r['day']<cut)==(part=='early'))]
          k = np.array([sum(r['q'][h])/2 for r in w]); d = np.array([fair(r) for r in w]); y = np.array([float(r['won']) for r in w])
          _,gi = np.unique([r['id'] for r in w], return_inverse=True); n=gi.max()+1; x=(d-k)
          A = np.bincount(gi,x*(y-k),n); C = np.bincount(gi,x*x,n); i=rng.integers(0,n,(2000,n)); bt=A[i].sum(1)/C[i].sum(1)
          fav = np.where(x>0,y,1-y).mean(); fk=np.where(x>0,k,1-k).mean(); fd=np.where(x>0,d,1-d).mean()
          print(h,g,part,len(w),'brier K %.5f DK %.5f'%(((k-y)**2).mean(),((d-y)**2).mean()),'DK weight %.2f (%.2f,%.2f)'%(A.sum()/C.sum(),*np.percentile(bt,[5,95])),'DK side: K says %.4f DK says %.4f landed %.4f'%(fk,fd,fav))
    p1 = picks(1,.02); both=[b for b in p1 if ok(b['r']['q'][0])]
    mv=[(sum(b['r']['q'][0])-sum(b['r']['q'][1]))/2*(1 if b['s']=='yes' else -1) for b in both]
    e0=[b['p']-lab.buy(b['r']['q'][0],b['s']) for b in both if lab.buy(b['r']['q'][0],b['s'])]
    print('1h picks',len(p1),'edge1h',np.mean([b['e'] for b in p1]),'mean move to DK by 0h',np.mean(mv),'still 2c',np.mean(np.array(e0)>=.02),len(both))
    print('same picks bought at 0h',lab.score([lab.bet(b['day'],b['game'],lab.buy(b['r']['q'][0],b['s']),b['won']) for b in both if lab.buy(b['r']['q'][0],b['s'])]))
    S={id(b['r']) for b in picks(0,.02)}
    print('1h picks gone by tip',lab.score([b for b in p1 if id(b['r']) not in S])); print('1h picks still there, 1h price',lab.score([b for b in p1 if id(b['r']) in S]))
    for b in p1[::max(1,len(p1)//5)]+picks(0,.04)[::30]+SLIDE[::max(1,len(SLIDE)//6)]: r=b['r'];print(r['label'],r['kind'],r['day'],r['q'][1],r['q'][0],D[r['id'],r['pid'],r['kind']],b['s'],round(b['cost'],3),round(b['p'],3),b['won'])
checks() if CHECK else main()
