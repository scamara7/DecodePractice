# LARP Terminal 9000

A hideous Bitcoin trading terminal for Kalshi's 15-minute and hourly BTC contracts. Real market data, paper money.
Unofficial parody, not affiliated with Kalshi.

    cd btc-terminal
    node server.mjs      # Node 18+, nothing to install
    # open http://127.0.0.1:4200

`node --test` checks the indicators, fees, fills and settlement.

- **Live**: with the server running, prices come from Kalshi's public API and Coinbase. No account or key needed.
- **Simulated**: without the server, the page makes up its own market and says so in the top banner.
- **Paper only**: there is no code path that sends an order. Fills walk the displayed book, but do not
  remove liquidity from it or wait in a queue, so results are kinder than reality. Fees are estimates.
- **Toy fair value**: a driftless lognormal on Coinbase spot. Kalshi settles on a 60-second average of
  CF Benchmarks' BRTI, so a "gap" is not an edge.
- Behind an HTTPS proxy on Node 22.21+ or 24+, start it with `NODE_USE_ENV_PROXY=1`.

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
one-second coin prices. When a side is worth about 3¢ more than the best bid it rests an order there. Resting orders pay no fee.
Orders are watched every second and pulled when the coin turns against them. Bets follow their risk: near 0 and 100¢ it asks
for less and buys more, and it halves its orders from 8 to 16 UTC, the weakest hours.

**On paper it met the goal until October and falls short since November.** Every month starts again at $25,000:

| | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec 1-21 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Became | 6.5x | 4.5x | 2.1x | 6.1x | 6.4x | 6.1x | 4.5x | 1.7x | 1.7x |
| Worst fall | 11% | 11% | 29% | 13% | 15% | 23% | 27% | 31% | 32% |

April to October helped to pick the rule, November and December are the test. A year of days like those two would double about
5 months of 12, at 2.1x on average, and lose money in 1 month of 5.

- **The exam.** Version 2 asked for 5¢ and was locked before 138 days nobody had looked at: +4.1¢ a contract, z 11.
- **Version 3.** Kalshi's prices got faster and 5¢ became rare, so it asks for 3¢, chosen on August to October. On November 3 to
  December 21 it made +1.4¢ a contract, $885 a day, z 2.6.
- **Version 4** adds the bets that follow their risk, chosen on April to October, where they made the days much steadier. On November 3
  to December 21 they made no more than version 3: +0.9¢ on more contracts, $934 a day, z 2.2. Shuffled opinions lost 1.5¢.
- **The edge is thin now.** With prices ½¢ worse than simulated, December loses money.
- **Speed matters.** With orders 5 seconds late, December drops from 1.7x to 1.2x.
- **November and December are rebuilt** from Kalshi's public daily files, which do not say who started a trade. That is guessed
  from earlier prices, right 76% of the time. On October days this makes $1,594 a day where the exact tape makes $1,342, so these
  two months may look a little too good.
- **Fills are strict.** Orders wait behind the usual queue and take 2 seconds to arrive. A shallow dip through our price only
  brings what was really sold there. A deep move fills the whole order, so losers never get away with a partial fill.
- **No peeking.** Each week is traded by a model trained only on earlier days. Tests scramble the future and check that nothing
  the model sees moves.
- **What history cannot show:** other bots may step in front of our orders once they see them. Only live trading shows that.
- **Live, on paper:** `node server.mjs` trades the same model with $25,000 of pretend money (`DESK=0` turns it off). Its state is
  in `data/desk.json`. `NODE_USE_ENV_PROXY=1 node lab/replay.mjs` checks its trades against the simulator. Retrain every week.

      pip install numpy pandas scipy scikit-learn lightgbm numba
      node lab/trades.mjs                        # every archived trade to November 1, hours and about 10 GB
      python3 lab/quant/k1s.py BTC,ETH,SOL,XRP,DOGE,BNB,HYPE,ZEC,NEAR 2025-12-10 2026-12-21   # one-second prices
      cd lab/quant && python3 fine.py            # features and test orders, one file per day
      python3 exam.py run && python3 exam.py score   # the exam; writes public/goal.json
      ./pub.sh 2026-11-01 2026-12-21             # newer days from Kalshi's public files
      python3 pub.py sides && python3 pub.py build 2026-11-02 2026-12-21
      python3 now.py run && python3 now.py score # version 4; adds to public/goal.json
      python3 live.py                            # trains the live model on everything; writes public/desk-model.json
      python3 taught.py                          # the rules people teach, with Kalshi's fee

How the rule was picked is written at the top of `lab/quant/exam.py` and `lab/quant/now.py`. The git history holds every frozen version.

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
| `public/lab.js` | strategy lab screen |
| `public/draw.js` | every terminal chart |
| `public/app.js` | tickets, tables, keys, noise, emoji |
