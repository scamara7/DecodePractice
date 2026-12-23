import json, sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
OWN = [("Under in his first game back from missing 3+", lambda r: r["f"]["back"]==1, "no"),
       ("Over on an ice-cold player whose minutes haven't moved", lambda r: r["f"]["cold"].get(r["k"]) and r["f"]["dmin"] is not None and abs(r["f"]["dmin"])<2, "yes"),
       ("Under right after his best game in ten", lambda r: r["f"]["best"].get(r["k"]), "no")]
FLOOR = dict(zip(ST,(5,2,1,.5)))          # below this a 25% miss is meaningless
def five():
    """Every player-stat over five seasons: did he beat his projection? cost = how often players with the same stat and
    a similar projection do that in general, so 'roi' is extra frequency, not money."""
    R = [dict(id=g,day=f["day"],s=f["season"],k=k,f=f,proj=f["proj"][k],did=f["did"][k],pre=f["pre"].get(k),a3=f["avg3"].get(k)) for (g,_),f in F.items() if f["proj"] for k in ST if f["proj"][k]>=FLOOR[k]]
    for k in ST:
        v = sorted((r for r in R if r["k"]==k), key=lambda r: r["proj"])
        for c in np.array_split(np.arange(len(v)), 20):
            m = float(np.mean([v[i]["did"]>v[i]["proj"] for i in c])); a = float(np.mean([v[i]["did"]/v[i]["proj"] for i in c]))
            for i in c: v[i]["base"], v[i]["ratio"] = m, a
    return R
def fb(R,c,up=True):                      # up: beats his projection. not up: misses it
    return [lab.bet(r["day"],r["id"],r["base"] if up else 1-r["base"],float((r["did"]>r["proj"])==up),r=r) for r in R if c(r)]
FIVE = [("Five seasons: do three-game hot streaks carry on?", lambda r: r["f"]["hot"].get(r["k"]), True), ("Five seasons: do three-game cold streaks carry on?", lambda r: r["f"]["cold"].get(r["k"]), False)]
def all_bets():
    T = []
    for tag,M in (("DraftKings",dk()),("Kalshi",kx())):
        T += [(f"{n} ({tag})", bets(M,c,s), "kalshi") for n,c,s in RULES+OWN]
    R = five(); return T+[(n,fb(R,c,u),"seasons") for n,c,u in FIVE], R
if __name__ == "__main__":
    print(json.dumps([dict(name=n,**{k:v for k,v in lab.score(b,by).items() if k!="cut"}) for n,b,by in all_bets()[0]], indent=1))
