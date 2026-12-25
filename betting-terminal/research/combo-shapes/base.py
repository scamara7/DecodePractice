import json,re,time
import numpy as np
from edge import lab,config,espn
PLAYER={'PTS','REB','AST','3PT'}
def load():
    paid=json.loads((config.CACHE/'combo_first.json').read_text())
    st={time.strftime("%y%b%d",time.strptime(g["day"],"%Y-%m-%d")).upper()+g["away"]["abbr"]+g["home"]["abbr"]:g["start"] for g in espn.season_games("nba",lab.SEASON)}
    out=[]
    for r in lab.combos():
        L=[(l[0].split('-')[0][5:],l[0].split('-')[1],l[0].split('-')[2],l[1],l[2]) for l in r['legs']]
        pl=[(g,t) for k,g,t,s,p in L if k in PLAYER]
        own={}
        for k,g,t,s,p in L:
            if k in PLAYER: own.setdefault((g,t),set()).add(k)
        out.append(dict(r,fav70=all(x[4]>=.7 for x in L),allover=all(x[0] in PLAYER and x[3]=='yes' for x in L),
            anyno=any(x[3]=='no' for x in L),ml=all(x[0]=='GAME' for x in L),
            twostat=any(len(v)>1 for v in own.values()),onlyone=len(pl)==len(L) and len(own)==1 and len(L)>1,
            gap=(min(st[x[1]] for x in L)-r['hour'])/60,first5=paid[r['t']][1],ngames=len({x[1] for x in L})))
    return out
def sc(rows): return lab.score([lab.bet(r['day'],r['day'],r['cost'],r['won']) for r in rows])
C=load(); CUT=lab.cutoff(); E=[r for r in C if r['day']<CUT]
V80=float(np.quantile([r['vol'] for r in E],.8)); F80=float(np.quantile([r['first5'] for r in E],.8)); M80=float(np.quantile([r['first5']*r['price'] for r in E],.8))
LISTED=[("Two-leg combos",lambda r:r['n']==2),("Three-leg combos",lambda r:r['n']==3),
("Every leg a 70%+ favorite",lambda r:r['fav70']),("Every leg a player over",lambda r:r['allover']),
("Any leg taken on NO",lambda r:r['anyno']),("Only moneylines",lambda r:r['ml']),
("Same-game combos",lambda r:r['same']),("Combos across different games",lambda r:not r['same']),
("Includes two different stats from one player",lambda r:r['twostat']),
("Every leg is the same player's stats",lambda r:r['onlyone']),
("Costs under 2 cents",lambda r:r['cost']<.02),("Costs 2 to 5 cents",lambda r:.02<=r['cost']<.05),
("Costs 5 to 12 cents",lambda r:.05<=r['cost']<.12),("Costs 12 to 25 cents",lambda r:.12<=r['cost']<.25),
("Costs over 25 cents",lambda r:r['cost']>=.25),
("Bought in the last hour before the first game",lambda r:r['gap']<=60),("Bought more than an hour before the first game",lambda r:r['gap']>60),
("Busiest fifth by total contracts traded",lambda r:r['vol']>=V80)]
