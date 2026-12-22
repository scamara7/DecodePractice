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

The October 3 to 23 exam has now been used. The next fair test is live paper trading.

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
| `public/lab.js` | strategy lab screen |
| `public/draw.js` | every terminal chart |
| `public/app.js` | tickets, tables, keys, noise, emoji |
