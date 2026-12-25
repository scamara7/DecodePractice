import json
from core import *
import own
PK=own.PK; NOW=[r for r in TOP if r["season"]==2027]; O=[]
def add(name,b,by="kalshi"):
    x=lab.score(b,by); O.append(dict(name=name,**{k:x[k] for k in("all","early","late")}))
T=[("all","every team's top scorer"),("dog","the underdog's clear best player"),("fav","the favorite's clear best player"),("28","top scorers with a line of 28+"),
   ("35","a top scorer who just had 35+"),("b2b","top scorers on a back-to-back")]
for k,t in T: add("Under on "+t,bets(PK,"no",0,F[k]))
add("Over on every team's top scorer",bets(PK,"yes"))
add("Under on every top scorer's points+rebounds+assists",bets(picks("PRA",0),"no"))
S={"all":"every clear star","dog":"underdog's star","fav":"favorite's star","28":"star with a 28+ line","35":"star who just had 35+","b2b":"star on a back-to-back"}
for k,t in S.items(): add(f"Two seasons: under on {t}",bets(HIST,"no",0,F[k]),"2026-10-20")
add("Two seasons: over on every clear star",bets(HIST,"yes"),"2026-10-20")
for k,t in T: add("DraftKings: under on "+t.replace("clear ",""),dk(NOW,"no",F[k]))
add("DraftKings: over on every team's top scorer",dk(NOW,"yes"))
add("Over when DraftKings rates it above Kalshi's full cost",own.gapbets(0,"yes"))
add("Over when the line is 2+ below his recent average",bets(PK,"yes",0,own.lo(2)))
add("Under after a dud (70% of his usual points or less)",bets(PK,"no",0,own.dud(.7)))
if __name__=="__main__": print(json.dumps(O))
