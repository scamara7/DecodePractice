import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import *
T = " Next minute's ask plus fee, hold to the end. Up to 3 bets a game, 20+ real minutes apart."
WHO = {"A": "buy the outscored team.", "W": "buy the team on the run."}
R = lambda n, k, w: f"Lead moved {n}+ points one way over the last {k} real-time minutes: {WHO[w]}" + T
META = [
 ("Buy the team that just got outscored by 8+ in 3 minutes", R(8, 3, "A"), "dead", "Early was slightly up, late lost badly. First bet only gives the same answer: down 21.4%. The price did not bounce back after these runs."),
 ("Buy the team that just got outscored by 10+ in 4 minutes", R(10, 4, "A"), "dead", "Lost in both parts, on under 100 bets. First bet only is the same: down 22.0%."),
 ("Buy the team that just got outscored by 12+ in 5 minutes", R(12, 5, "A"), "dead", "Only 27 bets, but they lost in both parts. No game had a second bet, so first-only is identical."),
 ("Buy the hot team after an 8+ run in 3 minutes", R(8, 3, "W"), "unclear", "Break-even overall, down early and up late. First bet only shows up 6.7%, but its range also covers a loss, so treat it as luck."),
 ("Buy the hot team after a 10+ run in 4 minutes", R(10, 4, "W"), "unclear", "Up in both parts, but on 95 bets luck explains it easily. First bet only is the same: up 7.3%. The price itself did not keep climbing."),
 ("Buy the hot team after a 12+ run in 5 minutes", R(12, 5, "W"), "unclear", "27 bets is too few to say anything. Down early, up late. First-only is identical."),
 ("Price jumped 10+ cents in 3 minutes: bet against the jump", "Middle of the bid and ask moved 10+ cents over the last 3 real-time minutes: buy the team whose price fell." + T, "dead", "The biggest sample here, and it lost in both parts. First bet only is the same: down 10.4%. Big price jumps are not overreactions."),
 ("Price jumped 10+ cents in 3 minutes: go with the jump", "Middle of the bid and ask moved 10+ cents over the last 3 real-time minutes: buy the team whose price rose." + T, "dead", "Lost about what the fee and the gap cost, in both parts. First bet only is roughly break-even, up 0.9%. Nothing left after the jump."),
 ("Price jumped 10+ cents but the lead barely moved: go with it", "Middle of the bid and ask moved 10+ cents over 3 real-time minutes while the lead changed by 4 or less: buy the team whose price rose." + T, "unclear", "Break-even. First bet only shows up 4.5%, within luck. Most are close games with 25 or fewer minutes left, where one basket moves the price, not injury news."),
 ("A 10+ run wipes out a lead: buy the team that lost it", "Lead moved 10+ over the last 4 real-time minutes and the team that was ahead is now tied or behind: buy that team." + T, "dead", "The worst bet here: 45 bets, down in both parts. First bet only is the same: down 44.0%. Don't bet on the comeback just because they led."),
 ("Buy the hot team after an 8+ run, first half only", "Lead moved 8+ over the last 3 real-time minutes with 24+ game minutes left: buy the team on the run." + T, "unclear", "Up in both parts, but the range still covers a loss, and it was the pick of 46 tries. First bet only: up 7.7%. Worth tracking, not betting."),
 ("Favorite gets outscored by 8+ in 3 minutes: buy the favorite", "Lead moved 8+ over the last 3 real-time minutes against a team that was 60%+ before the tip: buy that team." + T, "unclear", "Up a little early, down late, break-even overall. First bet only: down 0.7%. The price already remembers who the better team is."),
 ("Buy the outscored team after 10+, sell 20 minutes later", "Lead moved 10+ over the last 4 real-time minutes: buy the outscored team at the next minute's ask, sell at the bid 20 real minutes later (hold if the game ends first), fees both ways. Up to 3 a game, 20+ minutes apart.", "dead", "Lost about what two fees cost. First bet only: down 3.7%. Here the hit number is the average cash back per contract, not a win rate."),
]
out = []
for (name, rule, verdict, why), (f, h) in zip(META, [(f, None) for _, f in LISTED] + [(f, h) for _, f, h in OWN]):
    s = lab.score(bets(f, hold=h), "kalshi"); one = lab.score(bets(f, 1, hold=h), "kalshi")["all"]
    own = len(out) >= len(LISTED)
    out.append(dict(name=name, rule=rule, prices="Kalshi", own=own, all=s["all"], early=s["early"], late=s["late"], verdict=verdict, why=why, variants_tried=46 if own else 2))
    assert len(name) < 70 and len(rule) < 300 and len(why) < 260, (name, len(name), len(rule), len(why))
    print(name, "| first bet only:", one, file=sys.stderr)
NOTES = ("No, live prices do not overreact to runs, as far as 315 games can show. Betting on the bounce-back lost for all three run sizes; betting with the run was about break-even. "
 "The clearest check ignores fees: 5, 10 and 20 minutes after an 8+ or 10+ run or a price jump, the price had moved less than 1 cent on average. You only pay the fee and the gap. "
 "The worst bet was a team that just blew a lead to a 10+ run: 45 bets, down 41.7%. The other side of those bets was up only 6.5% and lost early, so it is no bet either (looked at afterwards, not a tested theory). "
 "First bet per game gives the same answer except for three go-with-it bets (8+ run, price jump, jump with a quiet score), which go from slightly down to slightly up, and the favorite bet, which goes from +0.5% to -0.7%. All are within luck. "
 "Minutes here are real time, not game clock, so big runs are rare: 27 bets for 12+ in 5. A price jump with little change in the lead is mostly a close game. We have no injury feed, so the news idea is only half tested. "
 "My three ideas came from 46 tries on the early part, but I had already seen the listed theories' late results, so the first-half hot team idea is not a clean test. None passed.")
assert len(NOTES) < 1500, len(NOTES)
print(json.dumps([{k: t[k] for k in ("name", "all", "early", "late")} for t in out]))
