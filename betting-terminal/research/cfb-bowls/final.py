import json,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from core import *
S='Sportsbook close';K='Kalshi'
kr='One hour before kickoff of a 2026 bowl or playoff game, buy %s on Kalshi at the ask plus fee, if the quote is 10 cents wide or less. One bet a game.'
near=' on the line priced closest to 50 cents'
# name, rule, prices, own, bets, split, verdict, variants, why
T=[
('Bowl underdogs with the points','Every bowl that is not a playoff game: bet the underdog on DraftKings\' closing spread at -110. Pushes dropped.',S,0,spread(B,dog),'cfb','dead',2,'Underdogs covered 20 of 44 and lost in both seasons. Adding the playoff games still loses. 44 games is too few to be sure, but nothing here says bet it.'),
('Bowl underdogs to win','Every bowl that is not a playoff game: bet the team with under a 50% chance to win, at DraftKings\' closing fair chance times 1.045.',S,0,ml(B,dogp),'cfb','dead',2,'Only 13 of 44 underdogs won. The prices needed about 15 to 16. Both seasons lost, and one of nine has come in so far this year.'),
('Bowl favorites with the points','Every bowl that is not a playoff game: bet the favorite on DraftKings\' closing spread at -110.',S,0,spread(B,fav),'cfb','unclear',2,'24 of 44 covered, just one game more than you need to break even. That is a coin flip. Add the playoff games and it loses about 3%.'),
('Bowl unders','Every bowl that is not a playoff game: bet under DraftKings\' closing total at -110.',S,0,total(B,False),'cfb','unclear',2,'26 of 44 went under, best of the simple bowl bets, but luck alone does this about one time in five. Add the playoff games and the profit is gone.'),
('Playoff: better-seeded team with the points','Every playoff game: bet the team with the better listed ranking (the playoff seed) on the closing spread at -110.',S,0,spread(CFP,better),'cfb','dead',1,'Better seeds covered 5 of 15. Last year was an upset-heavy playoff, and this year is 2 of 4. Fifteen games prove very little.'),
('Playoff: better-seeded team to win','Every playoff game: bet the team with the better listed ranking (the playoff seed) to win, at the closing fair chance times 1.045.',S,0,ml(CFP,better),'cfb','dead',1,'Better seeds won 8 of 15 when prices needed about 10 or 11. Mostly one wild playoff last year, so it is no proof the other side is a good bet.'),
('Playoff first round: home team with the points','All first-round playoff games on campus: bet the home team on the closing spread at -110.',S,0,spread(R1,lambda g:True),'cfb','dead',1,'Home teams covered 3 of 8. Eight games is nothing, but there is no sign the campus crowd is underpriced.'),
('Playoff first round: home team to win','All first-round playoff games on campus: bet the home team to win at the closing fair chance times 1.045.',S,0,ml(R1,lambda g:True),'cfb','dead',1,'Home teams won 5 of 8 at prices that needed about 6. Eight games is far too few to say more.'),
('Ranked vs unranked bowl: unranked with the points','Bowls outside the playoff with exactly one ranked team: bet the unranked team on the closing spread at -110.',S,0,spread(B,unranked),'cfb','unclear',1,'4 of 7 covered. One game going the other way turns the profit into a loss, and only one of these has been played this season.'),
('Ranked vs unranked bowl: unranked to win','Bowls outside the playoff with exactly one ranked team: bet the unranked team to win at the closing fair chance times 1.045.',S,0,ml(B,unranked),'cfb','dead',1,'Only 2 of 7 won, short of the 3 or so the prices needed. Seven games cannot settle anything.'),
('This year\'s bowls on Kalshi: underdog to win',kr%'YES on the cheaper team to win',K,0,kalshi('dog win'),'cfb-kalshi','dead',1,'2 of 14 won when prices needed 4 or 5. A bad week for underdogs. All 14 are from one eight-day stretch, so there is no earlier sample to compare.'),
('This year\'s bowls on Kalshi: favorite to win',kr%'YES on the pricier team to win',K,0,kalshi('fav win'),'cfb-kalshi','unclear',1,'12 of 14 won, about two more than the prices asked for. Across all 280 college games on Kalshi this season, the same bet roughly broke even.'),
('This year\'s bowls on Kalshi: underdog with the points',kr%('NO on the favorite covering'+near),K,0,kalshi('dog spread'),'cfb-kalshi','dead',1,'6 of 14 covered, about one short of break-even. The same bet also lost money across all 280 college games.'),
('This year\'s bowls on Kalshi: favorite with the points',kr%('YES on the favorite covering'+near),K,0,kalshi('fav spread'),'cfb-kalshi','unclear',1,'8 of 14 covered. One different result erases the profit, and the same bet lost money across all 280 college games.'),
('This year\'s bowls on Kalshi: overs',kr%('YES on the total'+near),K,0,kalshi('over'),'cfb-kalshi','unclear',1,'9 of 14 went over, about two more than needed. Last year\'s bowls leaned the other way, and overs lost money across all 280 college games.'),
('This year\'s bowls on Kalshi: unders',kr%('NO on the total'+near),K,0,kalshi('under'),'cfb-kalshi','dead',1,'Only 5 of 14 stayed under. That clashes with last year\'s bowls, a good sign that neither unders nor overs are a real edge.'),
('Bowl favorites of 7 or more, with the points','Bowls outside the playoff where DraftKings\' closing spread is 7 points or more: bet the favorite at -110.',S,1,spread([g for g in B if abs(g['spread'])>=7],fav),'cfb','unclear',7,'My idea, chosen from last season, when 8 of 12 covered. It then went 2 of 5 this season. A flop so far on the check that counts, on a tiny sample.'),
('Bowl underdogs of 4 or less, to win','Bowls outside the playoff where DraftKings\' closing spread is 4 points or less: bet the underdog to win at the closing fair chance times 1.045.',S,1,ml([g for g in B if abs(g['spread'])<=4],dogp),'cfb','unclear',7,'My idea, chosen from last season, when it barely made money (9 of 20). It won 1 of 4 this season. No sign of an edge.'),
]
def rows():
    o=[]
    for n,r,p,own,b,by,v,k,w in T:
        s=lab.score(b,by)
        o.append(dict(name=n,rule=r,prices=p,own=bool(own),**{x:s[x] for x in('all','early','late')},verdict=v,why=w,variants_tried=k))
    return o
NOTES=r'''Nothing here is worth betting on its own. No bowl or playoff rule passed, and the few that made money are within ordinary luck.

How little this proves: there are 59 bowl and playoff games with sportsbook lines, 46 from last season and 13 from this one. At normal -110 prices you need to win 52.4%. To be reasonably sure of a 5% edge you would need about 2,250 games, roughly 48 years of bowls. Even a 10% edge needs about 560 games, around 12 years. So "dead" here means the results lean against it, not that it is disproved.

The tempting ones: bowl unders (26 of 44) and this year's Kalshi favorites to win (12 of 14). Unders lose their profit once playoff games are added, and this year's games on Kalshi went 9 of 14 over. Favorites to win only broke even across all 280 college games on Kalshi this season.

The playoff surprise: better seeds covered just 5 of 15, mostly because of last year's upsets. Don't turn that into "always bet the lower seed". It is 15 games.

Bowl rules leave out playoff games unless they say otherwise. Including them made favorites and unders worse and underdogs less bad, but no bowl rule became a winner. All Kalshi bowl games fall between Dec 15 and 22, so there is no early sample to check them against. My two own ideas were picked from seven tried on last season, and both lost this season. I had already seen this season's scores when I picked them, so that check was not fully blind.'''
PROBLEMS=['The Dec 22 2026 Independence Bowl (Arizona State at Washington) has Kalshi prices but no DraftKings closing line, so it counts in the 14 Kalshi games but not in the 13 sportsbook games this season.','Rankings on playoff games look like playoff seeds, not poll ranks (for example Tulane 11 and James Madison 12 last season). The better-seeded test uses those seeds.','The sportsbook file has no actual moneyline or spread prices, so those costs are estimates: fair chance times 1.045, and -110.','The late result for the unranked team with the points is one game, so its range and luck figure mean nothing.']
if __name__=='__main__':
    print(json.dumps([{k:t[k] for k in('name','all','early','late')} for t in rows()],indent=1))
