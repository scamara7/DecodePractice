"""PYTHONPATH=. python3 final.py : every NBA-totals theory reported, as JSON."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
G, by = load(), ladder(); M = main(by); S, K = "seasons", "kalshi"
T = [
 ("Bet every under", tot(G,"under"), S),
 ("Bet every over", tot(G,"over"), S),
 ("Under when the total is in the season's top 10%", tot([g for g in G if g["hi"] and g["total"]>=g["hi"]],"under"), S),
 ("Over when the total is in the season's bottom 10%", tot([g for g in G if g["lo"] and g["total"]<=g["lo"]],"over"), S),
 ("Unders in the playoffs", tot([g for g in G if g["playoffs"]],"under"), S),
 ("Over when both teams' last 5 ran 8+ above the total", tot([g for g in G if both(g,5,lambda h:avg(h)>=g["total"]+8)],"over"), S),
 ("Under after both teams' last 3 games all went over", tot([g for g in G if both(g,3,lambda h:all(x[1]>0 for x in h))],"under"), S),
 ("Under when the spread is 12 or more", tot([g for g in G if g["spread"] is not None and abs(g["spread"])>=12],"under"), S),
 ("Kalshi main total, every over, 1 hour before", kx(M,"yes"), K),
 ("Kalshi main total, every under, 1 hour before", kx(M,"no"), K),
 ("Over in the last dozen games of the regular season", tot([g for g in G if not g["playoffs"] and min(g["home_played"],g["away_played"])>=70],"over"), S),
 ("Over in the first ten games of the season", tot([g for g in G if max(g["home_played"],g["away_played"])<10],"over"), S),
 ("Kalshi: bet against high totals priced 25 to 40 cents", kx([r for v in by.values() for r in v if .25<=sum(r["q"][1])/2<.4],"no"), K),
]
print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b, s).items() if k != "cut"}) for n, b, s in T], indent=1))
