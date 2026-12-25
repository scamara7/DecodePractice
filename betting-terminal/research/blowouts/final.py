"""Prints the score of every theory in the blowouts family. Run from anywhere."""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *
def build():
    o=[]
    def add(n,b,by="kalshi",link=False):
        s=lab.score(b,by); keep=("n","games","hit") if link else ("n","games","hit","cost","roi","lo","hi","p")
        o.append(dict(name=n,**{k:{x:s[k][x] for x in keep if x in s[k]} for k in("all","early","late")}))
    for n,f,s in T: add(n,kal(f("PTS"),s))
    for n,f,s in T: add(n.replace("Points","Pts+reb+ast"),kal(f("PRA"),s))
    add("Assists under, lead guard on underdogs of 12+",kal(LG,"no"))
    for n,f,s in T: add("DraftKings: "+n[0].lower()+n[1:],dkb(f("PTS"),s))
    add("DraftKings: assists under, lead guard on underdogs of 12+",dkb(LG,"no"))
    po={g["id"] for g in lab.games() if g["playoffs"]}
    for n,sg in(("Five seasons: do stars on 12+ favorites fall short?",1),("Five seasons: do stars on 12+ underdogs fall short?",-1)):
        # 'won' = finished under his projection; cost is a dummy and is not reported
        add(n,[lab.bet(r["day"],r["id"],.5,float(r["PTS"]<r["proj"]["PTS"])) for r in lab.players() if r["spread"] is not None and r["id"] not in po and r["rank"]==1 and -r["spread"]*sg>=12],"seasons",True)
    add("Points under, top three scorers on underdogs of 12+",kal(lambda r:r["kind"]=="PTS" and r["fav"]<=-12 and r["rank"]<=3,"no"))
    add("Points under, best scorer on underdogs of 8+",kal(lambda r:r["kind"]=="PTS" and r["fav"]<=-8 and r["rank"]==1,"no"))
    add("Overs on 7th man and lower, underdogs of 8+",kal(lambda r:r["kind"] in("PTS","REB","AST","3PT") and r["fav"]<=-8 and r["rank"]>=7,"yes"))
    return o
if __name__=="__main__": print(json.dumps(build(),indent=1))
