"""python final.py -> JSON list of every theory. Run from the repo with PYTHONPATH=."""
import json,os,sys;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from core import *
def moved(game,g,follow):
    out=[]
    for f,r in M[1].items():
        if (f[1] in PL)==game or not ok(r['q'][12]): continue
        d=mid(r['q'][1])-mid(r['q'][12])
        if abs(d)>=g-1e-9: out.append(bet(r,1,'yes' if (d>0)==follow else 'no'))
    return bets(out)
def same(h): return bets(bet(r,h,x) for r in M[12].values() if all(ok(r['q'][k]) for k in H[1:]) for x in('yes','no'))
def run():
    T=[(f"Main line, either side, {h} hour{'s'[:h>1]} before" if h else "Main line, either side, at the start",both(h)) for h in H]
    T+=[("Underdog to win, bought 24 hours before",ml(24,1)),("Underdog to win, bought at the start",ml(0,1)),
        ("Favorite to win, bought 24 hours before",ml(24,0)),("Favorite to win, bought at the start",ml(0,0)),
        ("Player overs, bought 12 hours before",props(12,'yes')),("Player overs, bought at the start",props(0,'yes')),
        ("Buy 12 hours before, sell at the start",flip()),("Is the price at the start smarter than a day before?",None),
        ("Your projection disagrees by 10+ points at 12 hours",disagree()),
        ("Bet against a big game-line move an hour before",moved(True,.05,False)),
        ("Follow a big player-line move an hour before",moved(False,.08,True)),
        ("Wait from 12 hours to 1 hour on the same market",same(1))]
    out=[]
    for n,b in T:
        if b is None:
            x=brier();c=lab.cutoff();e={k:bsum(v) for k,v in(('all',x),('early',[r for r in x if r[2]<c]),('late',[r for r in x if r[2]>=c]))}
            out.append(dict(name=n,**{k:dict(n=v['n'],games=v['games']) for k,v in e.items()},accuracy=e))
        else:
            s=lab.score(b);out.append(dict(name=n,all=s['all'],early=s['early'],late=s['late']))
    return out
if __name__=='__main__': print(json.dumps(run(),indent=1))
