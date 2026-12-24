# LARP Terminal 9000

A hideous Bitcoin trading terminal for Kalshi's 15-minute and hourly BTC contracts. Real market data, paper money.
Unofficial parody, not affiliated with Kalshi.

    cd btc-terminal
    node server.mjs      # Node 22+, nothing to install
    # open http://127.0.0.1:4200

`node --test test/*.test.js` checks the indicators, fees, fills, settlement and the desk.

- **Live**: with the server running, prices come from Kalshi's public API and Coinbase. No account or key needed.
- **Simulated**: without the server, the page makes up its own market and says so in the top banner.
- **Paper only**: there is no code path that sends an order. Fills walk the displayed book, but do not
  remove liquidity from it or wait in a queue, so results are kinder than reality. Fees are estimates.
- **Toy fair value**: a driftless lognormal on Coinbase spot. Kalshi settles on a 60-second average of
  CF Benchmarks' BRTI, so a "gap" is not an edge.
- Behind an HTTPS proxy (Node 22.21+ or 24+), start it with `NODE_USE_ENV_PROXY=1`.

## Strategy lab

Press **STRATEGY LAB** (or `L`). It replays 17 strategies over every settled 15-minute contract in
`public/history.json`: Kalshi's own one-minute YES bid/ask, real results, Coinbase one-minute closes.

- Entries pay the ask, plus slippage (1¢ by default), plus Kalshi's taker fee. One entry per contract.
- Tuning uses the first 70% of history. The last 30% is only used to score.
- SURVIVED means profitable on both parts and still significant after counting every strategy and every
  setting you tried by hand.
- **Limit orders** rest at the bid for a few minutes, with no fee (Kalshi charges only takers on this series).
  *Strict* fills need the price to trade past the order; *hopeful* fills need only a touch. The truth is in between,
  and one-minute data cannot say where.
- Not modelled: how much size was really available, or your real place in the queue.
- **Live bots** forward-test all 16 on paper while the page is open on live data. One tab trades at a time.

      node lab/fetch.mjs 50      # refresh history, about 2 minutes for 50 days
      node lab/backtest.mjs 1 0  # leaderboard: slippage in cents, delay in minutes
      node lab/backtest.mjs 0 0 strict 3  # same with limit orders: strict or hopeful, minutes to wait
      node lab/torture.mjs 150 1 # tune everything, then face unseen data

Add a strategy by adding one entry to `STRATS` in `public/strats.js`; the page, tests, bots and scripts pick it up.

## The Hunger Games

`lab/arena.mjs` starts 131,072 random strategies per market (all nine coins together, then each alone). Every round
the worse half is cut, the top quarter is kept as is, and the quarter in between is modified, until one is left.
Each bankroll starts at $1,400 and wants $30,000 within 30 days; strategies play 4 bankrolls in round one, up to 1,400 later.

      node lab/fetch.mjs 50 all   # nine coins of history into data/ (about 35 minutes, resumes if stopped)
      node lab/arena.mjs          # all tournaments and controls, about 13 minutes on 4 cores

- Evolves on the first 50% of history, judges the last 64 on the next 20%, examines the winner once on the last 30%.
- With no edge, $1,400 reaches $30,000 at most 4.67% of the time (1,400 / 30,000). That is the bar.
- Every tournament has a twin run on scrambled signals. `ARENA_PLANT=0.12` hides a fake edge to prove one can be found.
- Orders are capped at 5% of the last minute's volume. Limit orders use the strict fill rule.
- The exam has now been seen. Running new seeds until one passes would make it worthless; use new data instead.

## THE CLOSER

Enter only with 5 to 3 minutes left, when the leader usually stays the leader; earlier only after a big move.

      node lab/fetch.mjs 30 old    # October, before Kalshi's archive cutoff, into data/old/
      node lab/closer.mjs tune     # tries 7,040 settings on data/, freezes the best in lab/closer-frozen.json
      node lab/closer.mjs exam     # scores it once on October
      node lab/arena.mjs EACH 131072 1 late   # the tournament again, with entries limited to that window

The settings were committed before the October exam ran. Slippage is one real price step (0.1¢ above 90¢, else 1¢).

## XRP training camp

      node lab/archive.mjs XRP,BTC   # Oct 3 to 23, one contract at a time
      node lab/xrp.mjs freeze        # saves the late tournament's XRP champion
      node lab/xrp.mjs walk          # train on the past, trade the next stretch, five times, with a scrambled twin
      node lab/xrp.mjs train         # eight tournaments of 131,072; each starts with the earlier winners inside
      node lab/xrp.mjs exam          # scores both on Oct 3 to 23, which no training reads

      node lab/xrp-stress.mjs        # worse fills, single weeks, single rules, random look-alikes

The October 3 to 23 exam has now been used. A second test on older data settled it:

      python3 lab/quant/bars.py      # one-minute bars for April to October, rebuilt from the trades (see THE DESK)
      node lab/xrp.mjs year          # the frozen rules on April 1 to October 2

The champion lost 6.0% a trade over 3,295 trades, the retrained one 3.6% over 5,308. Its October profit was luck.

## THE DESK

Goal: turn $25,000 into $50,000 in 9 of 12 months, 2.5x in an average month, never more than 40% below the best level.

Every 15 seconds a model prices both sides of the eight altcoin markets from the trades, the order flow, Bitcoin and
one-second coin prices. When a side is worth about 3¢ more than the best bid it rests an order there, or one tick above it when
there is room. Resting orders pay no fee. Orders are watched every second and pulled when the coin turns against them. Bets follow
their risk: near 0 and 100¢ it asks for less and buys up to twice as much, and it halves its orders from 8 to 16 UTC, the weakest
hours. Orders are full size at the account's best level and shrink to nothing at 40% below it.

**On paper it met the goal, but the edge is shrinking.** With days like the 50 since November 3, 10 of 12 months would double. The live model has also seen the weak last
weeks and trusts itself less: as careful as it is now, it would be 3 to 7, and if other bots also always got filled first 0 to 1. Every month starts again at $25,000:

|  | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec 1-22 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| As simulated | 6.5x | 4.9x | 3.5x | 8.4x | 6.5x | 6.6x | 5.9x | 4.3x | 1.7x |
| Only real trades | 2.6x | 1.7x | 2.9x | 5.3x | 4.0x | 5.3x | 5.4x | 3.6x | 1.4x |
| Others in front | 2.2x | 1.3x | 2.4x | 4.4x | 2.6x | 4.3x | 3.9x | 2.1x | 1.1x |
| ½¢ worse | 5.5x | 3.9x | 2.5x | 7.2x | 5.0x | 5.2x | 4.2x | 2.8x | 1.3x |
| Worst fall | 12% | 9% | 16% | 10% | 13% | 24% | 20% | 21% | 29% |

A year made of days like the 50 since November 3:

| | Average month | Months doubled | 9 or more | Months that lose |
| --- | --- | --- | --- | --- |
| As simulated | 3.5x | 10 of 12 | 74% | 3% |
| 15% less profit | 3.0x | 8 of 12 | 57% | 5% |
| Only real trades | 2.9x | 9 of 12 | 59% | 4% |
| ½¢ worse | 2.6x | 7 of 12 | 37% | 9% |
| Orders 5 s late | 2.3x | 6 of 12 | 28% | 12% |
| Others in front | 1.9x | 5 of 12 | 14% | 14% |
| As careful as now | 2.3x | 7 of 12 | 36% | 7% |
| Careful and others in front | 1.3x | 1 of 12 | <1% | 32% |

- **Reading the tables.** Every month starts at $25,000: profit is taken out, a loss is topped up. Left alone, the account stops
  doubling, because orders stop at 800 contracts. The live paper account is never topped up. "9 or more" is the chance that at least
  9 of the 12 months double. It allows for 50 days being too few to know the true edge; if every day were just like one of
  them it would be 92%. The middle month makes 3.5x and a losing month loses $3,700 on average. In a typical
  year the account is 33% under its best level at some point.
- **Others in front is the big unknown.** Other bots see a resting order and may step in front of it. Paper trading cannot show how
  often they do. Only small real orders can, and there is no code for those here.
- **The edge is shrinking.** With 400 contracts on every order the desk makes this much a day:

  | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | $2,800 | $2,010 | $1,440 | $3,560 | $2,780 | $2,820 | $2,400 | $1,900 | $860 |

  From July to December it fell to a quarter. June was weak too, and July came back. November 3 to 27 made +2.1¢ a contract, November 28 to
  December 22 +1.0¢. Their z is 3.7 and 1.5. z says how far a result is from luck: above 2 is unlikely to be luck.
- **As careful as now.** The model is trained again every two weeks. The live one has seen everything to December 22, a day that alone would have cost $7,308, and bets about half as often as the
  models that were tested. `careful.py` shrinks the tested opinions until they find as many chances as the live model and plays the same 50 days again: +1.7¢ a contract, $848 a day. On the
  newer half of them alone, since November 28, 3 of 12 months double and the average month makes 1.7x.
- **The fair test has begun.** Version 7 was picked on July to October, but November and December had been looked at before. December 23 is
  the first day nobody had seen when it was locked. With 400 contracts on every order it made $342 with the models under test and $1,455 with the live one. A day swings by about $2,000
  either way, so that says nothing yet. One to three months tell skill from luck, depending on how much of the edge is left.
  `lab/quant/fair.sh` adds every new day from the public files, so this test needs no computer that is always on.
- **Speed matters.** With 400 contracts on every order the days since November 3 make $1,522 a day when orders are live half a second after a look, $1,226 after one second, $1,065
  after two and $864 after five. The desk needs half a second when Kalshi answers at once, 0.3 s of it assumed for the way there, and one to two when Kalshi refuses.
- **Fills are strict.** Orders wait behind the usual queue. A shallow dip through our price only brings what was really sold there. A
  deep move fills the whole order, so losers never get away with a partial fill. That also fills contracts nobody traded: "only real
  trades" leaves them out, a third of the profit until October and a fifth since.
- **One tick above the bid** is rarely as good as it sounds. The trade files do not show the order book, and in the real one about half
  of these orders would be refused and most others stand behind somebody. Where the real quotes are known, at every full minute, using
  them changes the profit by less than 5%. The live desk checks every order against the real book.
- **November and December are rebuilt** from Kalshi's public daily files. They do not say who started a trade; that is guessed, right 77%
  of the time. Before December 7 they give whole seconds only, so the time inside a second comes from the trade's place in the file. On 24
  October days that have both, the rebuilt tape made 3% less than the true one with models like these, give or take 15%, and 22% more
  with an older one. That is why there is a "15% less profit" line.
- **Why this page once said less.** Version 6 showed $933 a day since November 3. Two trade files had been cut off, which spoiled three
  days: a fifth to a third of the rise. Better times inside a second, orders refused when they would cross, and the new model are the rest, and
  that may be luck.
- **No peeking.** Every model is trained only on earlier days. Tests scramble the future and check that nothing the model sees moves.
  With another day's opinions the same orders lose $1,240 a day.

What each version changed:

| | |
| --- | --- |
| 2 | Asks for 5¢. Locked before 138 days nobody had looked at: +4.1¢ a contract, z 11. Since then, November 3 to December 21 are the only days a rule here met unseen. First reading: +1.74¢, z 1.59, below the mark of 1.96 set before. With the trade files repaired: +2.0 to 2.4¢, z 1.9 to 2.2, depending on the model |
| 3 | Asks for 3¢, because Kalshi's prices got faster and 5¢ became rare |
| 4 | Bets follow their risk |
| 5 | The same model on gold, silver, oil, gas, copper, platinum and palladium. Great in September and October, then one locked test: +0.15¢, z 0.4. Not traded |
| 6 | Prices come by stream: an order is live half a second after a look instead of two. Smoother brake |
| 7 | Seven models that remember different stretches of the past, averaged, and checked every week against the 84 days before. Since November 3 $1,522 a day against $1,499 for version 6, a lead within luck |

Tried and dropped: looking every 5 seconds, selling a position back early, the order flow of Binance's futures, a market of its own for
Bitcoin, buying at the offer, Kalshi's Coin Race (which of five coins rises most: +1.6¢, z 1.2 on its test), the rules people teach.

**Live, on paper:** `node server.mjs` trades the same model with $25,000 of pretend money (`DESK=0` turns it off). Its state is in
`data/desk.json`. Leave the computer on day and night and keep it from going to sleep; a wrong clock is put right by itself. Kalshi answers an
internet address about 4 times a second and the desk needs one of those. On a shared address (a cloud server, a school, a VPN) others use them
up. Without a complete list of trades the desk is blind and does not bet; the page says how often that happened. `NODE_USE_ENV_PROXY=1 node lab/replay.mjs` checks its trades against the simulator. Retrain every two weeks.

Does the live desk trade like the simulation? On December 23 version 7 was awake for 19 windows and made 17 trades. The replay from Kalshi's public files has 13 of them too, all on the same
side, and 11 more that the desk missed.

## $250 TO $10,000

40 times the money. **On paper, started now: 1 in 15 to 60 in a week, 1 in 4 to 10 in four weeks.** All days since November 3 say 1 in 15 and 1 in 4, those since December 8 alone 1 in 60 and 1 in 10.
On those newest days the same bets without any edge get there 1 in 65 and 1 in 14: so few days cannot tell an edge from luck.

On the days since November 3 the models that were tested had 21% in a week and 68% in four weeks. The live model trusts itself less, and the shrinking edge comes on top. If other bots always got filled first
it would be 1 in 90 in a week and 1 in 14 in four weeks.

| A start now | Shot, 1 week | Plan, 4 weeks | Fast, 8 weeks | Safe, 13 weeks |
| --- | --- | --- | --- | --- |
| Days since November 3 | 7% | 26% | 18% | 1% |
| the same bets without an edge | 3% | 5% | 2% | <1% |
| Only since November 28 | 6% | 17% | 12% | 1% |
| the same bets without an edge | 4% | 9% | 4% | <1% |
| Only since December 8 | 2% | 10% | 6% | <1% |
| the same bets without an edge | 2% | 7% | 3% | <1% |
| Likely range | 2% to 12% | 3% to 55% | <1% to 47% | 0% to 2% |
| Only real trades | 3% | 18% | 13% | 1% |
| ½¢ worse | 5% | 17% | 9% | <1% |
| Others in front | 1% | 7% | 4% | <1% |
| The models that were tested | 21% | 68% | 82% | 74% |

- **All or nothing.** Of the shots started now 87% end under $25, and so do 67% of the four-week plans. The averages, $940 and $2,896, come from the few that get there.
- **The numbers are rough.** They come from 50 days. If orders fill as simulated, the true chance is in the likely range 8 times in 10. That and the rows below it count all days since
  November 3. The chance that the shot is worse than a fair bet is 13%, with the days since November 28 alone 36%.
- **Without an edge** a fair bet gets there 1 time in 40. The table says more in some places, because nobody knows the edge exactly: every try first draws a world from these few days, and some of those
  worlds have an edge. Only what lies above these rows comes from the edge that was measured. Since December 8 that is 1.6% against 1.6% for the shot
  and 10% against 7% for the four-week plan.
- **On the real days** a model as careful as the live one got there in none of the 44 weeks since November 3 and in 3 of the 23 stretches of four weeks. The tested models got there in 10 and in all 23. These
  stretches overlap, so they are fewer than they look.
- **How the live model is copied.** A chance is a coin that offers a bet worth 4¢ or more in a 15-minute window, less near 0 and 100¢. On the days since November 3 the live model finds 99 a day, the tested
  ones found 250. `careful.py` shrinks their opinions until they find as many and plays the same days again.
- **The bets fit the model.** The formula for a goal with a deadline has to know how much the account moves in a typical window. In this race the live model bets 64 times a day, the
  tested ones did 199 times. With the old size it would run out of time, 1 in 60 in a week and 1 in 11 in four. So `careful.py` measures it for every new model, and the shot and the plan now bet 2.0 times as much
  each time. If that is 15% to 20% off, the chances change by 1.5 points at most. The price: 87% of the shots end broke instead of 71%, and the average shot ends with $940 instead of $964.
- **The caution is no mistake.** Every two weeks since February a new model was trained. From April to December their opinions shrank to a third, and what they claimed came true at about the same
  rate whether they were bold or careful, 98% on average. For the models since November 3 it was 80%, give or take 12, and for the newest, with only 8 days so far, 21%, give or take 35.
- **More time** helps only if the edge stops shrinking: started now, the formula gets there in 9% to 13% of the tries with two weeks, 29% to 45% with eight, 39% to 60% with thirteen. The lower
  numbers count only the days since November 28.

**The edge is shrinking.** Shots with the models of the time, one started on every real day, and how many got there:

| Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 27 of 30 | 17 of 31 | 13 of 30 | 31 of 31 | 26 of 31 | 21 of 30 | 17 of 26 | 7 of 28 | 3 of 16 |

The rule was picked on July to October.

**With the models that were tested**, days since November 3. Four kinds of small paper accounts run beside the desk with the same model:

| | Bets | 1 week | 4 weeks | 8 weeks | 13 weeks | Broke |
| --- | --- | --- | --- | --- | --- | --- |
| One-week shot | a deadline formula | **21%** |  |  |  | 72% |
| Four-week plan | the same formula | 0% | **68%** |  |  | 26% |
| Fast | 3 times the desk’s | <1% | 43% | 82% | 94% | 1% |
| Safe | the desk’s | 0% | <1% | 25% | 74% | 0% |

- **Broke** means under $25: at the deadline for the first two, at any time for the others.
- **The first two have a deadline.** They bet by Browne's formula of 1999 for goals with a deadline: more the less time is left, less near the goal. The shot takes 1.5 times the formula, the plan
  1.25 times. Started now that is about 22 and 9 times the desk's bets. They aim 2% past $10,000, because just under its aim the formula bets almost nothing.
- **Fast** bets 3 times as much as the desk, **safe** the same. Both play on until they are there.
- Small orders are easy to fill, so these accounts can be picky: they ask for 4¢ and bet more when the edge is bigger.
- 1 time in 5 the true chance lies outside these ranges, even if orders fill as simulated: the shot 9% to 33%, the four-week plan 35% to 93%, fast in 8 weeks 50% to 100%, safe in 13
  weeks 21% to 100%. With others in front the shot gets there in 4% and the plan in 23%.
- All of this was picked on July to October, with the edge there cut to what November left of it. November 3 to December 22 was read once with bets of one size, 10 times the desk's: 15% for the
  shot. Then one reviewer showed that the formula does better on July to October too, another that it got stuck just under the goal, and a third that the live model is more careful than the tested
  ones. So these numbers are a third look at the same days, and those for a start now a fourth.
- The chances need a computer that is on day and night. Runs that miss more than a tenth of their time are not counted.

Live: `race.mjs`, state in `data/race.json`. A new one-week shot starts every day; the others start again when they are done.

## Doing the research again

      pip install numpy pandas scipy scikit-learn lightgbm numba      # and gcc for the public files
      node lab/fetch.mjs 50 all && node lab/fetch.mjs 30 old          # Kalshi's one-minute quotes and results
      node lab/trades.mjs                        # every archived trade to November 1, hours and about 10 GB
      python3 lab/quant/k1s.py BTC,ETH,SOL,XRP,DOGE,BNB,HYPE,ZEC,NEAR 2025-12-10 2026-12-22   # one-second prices
      cd lab/quant && python3 fine.py            # features and test orders, one file per day
      python3 exam.py run && python3 exam.py score   # version 2's exam; writes public/goal.json
      ./pub.sh 2026-11-01 2026-12-22             # newer days from Kalshi's public files, about 14 GB to download, little kept
      python3 pub.py sides && python3 pub.py build 2026-11-02 2026-12-22
      LAT=500 python3 fine.py && LAT=500 python3 pub.py build 2026-11-02 2026-12-22      # the same for orders live after half a second
      python3 now.py run && python3 now.py trades && python3 now.py score   # version 7; adds to public/goal.json
      python3 race.py trades && python3 race.py score   # $250 to $10,000
      python3 speed.py                           # how fast Kalshi follows the coins
      python3 live.py                            # trains the live model on everything; writes public/desk-model.json
      python3 careful.py                         # after every live.py: sizes the race's bets for the new model and plays a start with it; then now.py score and race.py score again
      python3 taught.py                          # the rules people teach, with Kalshi's fee
      ./fair.sh                                  # the fair test: every new day since December 23, about 15 minutes

How each rule was picked is written at the top of `lab/quant/exam.py`, `now.py` and `race.py`. The git history holds every frozen version.

| File | Job |
| --- | --- |
| `server.mjs` | static files, plus a cached, rate-limited, read-only proxy |
| `public/feed.js` | live and simulated feeds |
| `public/ta.js` | indicators, probability, astronomy |
| `public/paper.js` | paper account |
| `public/strats.js` | strategies, backtester, statistics |
| `public/bots.js` | live paper bots |
| `lab/arena-core.mjs`, `lab/arena.mjs` | the tournament |
| `public/arena.js` | its results screen |
| `lab/closer.mjs`, `public/closer.js` | the late-entry rule: tuning, exam, screen |
| `lab/xrp.mjs`, `lab/archive.mjs`, `public/xrp.js` | the XRP camp |
| `lab/quant/` | the desk's research: tape, features, order simulator, model, exam |
| `desk.mjs`, `public/desk.js` | the desk live on paper, and its screen |
| `race.mjs`, `public/race.js` | the $250 accounts, and their screen |
| `public/lab.js` | strategy lab screen |
| `public/draw.js` | every terminal chart |
| `public/app.js` | tickets, tables, keys, noise, emoji |
