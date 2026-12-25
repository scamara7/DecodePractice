"""Run from betting-terminal: PYTHONPATH=. python <this file>"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
def pre(g,s): return sum(g["pre"])/2 if s==1 else 1-sum(g["pre"])/2
def rest(br,off):
    out=[]
    for g in G:
        i=g["at"][br]; m=g["mins"][i]
        if not m["lead"] or not ok(m["q"]): continue
        s=1 if m["lead"]>0 else -1
        x=round((m["q"][0] if s==1 else 1-m["q"][1])-off,2)
        if x<.05: continue
        for k in g["mins"][i+1:]:
            if k["left"]<m["left"]-12: break
            if not (k["q"] and k["q"][1]>0): continue
            a=k["q"][1] if s==1 else 1-k["q"][0]
            if a<=x+1e-9:
                out.append(lab.bet(g["day"],g["id"],x+.0175*x*(1-x),g["won"] if s==1 else 1-g["won"])); break
    return out
T=[]
def add(n,rule,b,why,verdict="unclear",own=False,v=1):
    s=lab.score(b,"kalshi")
    T.append(dict(name=n,rule=rule,prices="Kalshi",own=own,all=s["all"],early=s["early"],late=s["late"],verdict=verdict,why=why,variants_tried=v))
Z={1:"1-5",6:"6-10",11:"11-15",16:"16+"}
W={(1,1):"Small halftime leads won 71% against a 62% cost, but on 97 games. It's one good cell of eight and the early part was weak, so luck is a fair explanation.",
(1,6):"These leaders won less often than they cost, in both parts. No sign that they're cheap.",
(1,11):"Won 83% and cost 83%. This is a fair price.",
(1,16):"Slightly ahead overall, slightly behind in the late part. Only 56 games, so it can't be told apart from fair.",
(-1,1):"Won 29% against a 42% cost. Close halftime games didn't come back nearly as often as the price said.",
(-1,6):"Won 30% and cost 31%. About fair before the fee, a small loss after it.",
(-1,11):"Won 17% and cost 20%, with too few games to say more.",
(-1,16):"Three comebacks in 56 games, against the 10% you'd pay for. Big halftime comebacks were a bad buy."}
for w,t in((1,"Buy the team ahead"),(-1,"Buy the team behind")):
    for lo,hi in SIZES:
        add(f"{t} by {Z[lo]} at halftime",f"In the last minute of the halftime break, if the lead is {Z[lo]} points, {t.lower()} on Kalshi at the ask plus fee. Hold to the end. Skip gaps over 10 cents or no offer.",
            at_break("half",w,lo,hi),W[w,lo],"dead" if (w,lo) in((-1,1),(-1,16)) else "unclear")
W={("q1",1):"First-quarter leaders won 62% and cost 67%. They lost in both parts, so the early lead looks a bit overpriced if anything.",
("q1",-1):"Won 38% and cost 37%, right around break-even. Early part down, late part up: no real edge.",
("q3",1):"Up a little early, flat late. In line with a fair price.",
("q3",-1):"Won 20% and cost 25%, losing in both parts. Buying the comeback going into the fourth was a loser."}
for br,n in(("q1","first"),("q3","third")):
    for w,t in((1,"Buy the team ahead"),(-1,"Buy the team behind")):
        add(f"{t} after the {n} quarter",f"In the last minute of the break after the {n} quarter, {t.lower()} by any amount on Kalshi at the ask plus fee. Hold to the end. Skip ties, gaps over 10 cents and no offer.",
            at_break(br,w),W[br,w],"dead" if (br,w) in(("q3",-1),("q1",1)) else "unclear")
f=fourth(.9,.97,True)
add("Buy the leader at 90 to 97 cents in the fourth","First minute of the 4th quarter that a team in front has an ask of 90-97 cents: buy it at the NEXT minute's ask plus fee, whatever that is. Once per team per game. Skip if nobody is offering.",f,
    "Won 96% against a 93.5% cost, up in both parts. People may overpay for comebacks. But 9 losses in 226 bets decide it, and 6 more upsets would wipe it out.","promising")
add("Buy the 3 to 10 cent long shot in the fourth","First minute of the 4th quarter that a team's ask is 3-10 cents: buy it at the NEXT minute's ask plus fee, whatever that is. Once per team per game. Skip if nobody is offering.",fourth(.03,.10,False),
    "Six wins in 229 tries, when the price needed about 17. This lost in both parts.","dead")
add("Leader at 90-97 cents, 6+ minutes left","Same as the 90-97 cent fourth-quarter leader bet, but only when that first minute has 6 or more minutes left in the game. Pay the next minute's ask plus fee.",[x for x in f if x["left"]>=6],
    "Won 97% against a 93% cost, up in both parts. It's a slice of the listed bet, not separate proof, and only 4 losses in 133 bets carry it. The late part alone could be luck.","promising",True,6)
add("Pregame underdog that leads after three","In the last minute before the 4th quarter, if the team ahead was under 50% before the tip (middle of the last Kalshi quote), buy it at the ask plus fee. Hold to the end.",at_break("q3",1,cond=lambda g,m,s:pre(g,s)<.5),
    "Won 72% against a 67% cost, but most of the gain was early and the late part was only +2.7%. It was picked from 18 cuts, so expect it to shrink.","unclear",True,18)
add("Bid 10 cents low on the halftime leader","At halftime put in a bid on the team ahead at its current bid minus 10 cents. Leave it through the 3rd quarter, fills when a later minute's ask touches it. Maker fee. Hold to the end.",rest("half",.10),
    "Won 64% against a 58% cost, up in both parts; maybe people overreact to third-quarter runs. But nearly all the profit is from 1-5 point leads, and the same bid after the third quarter lost early on.","promising",True,4)
if __name__=="__main__":
    print(json.dumps([{k:t[k] for k in("name","all","early","late")} for t in T]))
