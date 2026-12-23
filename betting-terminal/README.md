# Edge Desk

A trading terminal for NBA and college football markets on Kalshi, with a College Football Playoff bracket.
It runs on your own computer.

```
./run.sh
```

Then open http://localhost:8787. You need Python 3.10 or newer. On Windows, run
`pip install -r requirements.txt`, then `python -m edge.server`.

## What is live

| Source | Used for | Key needed |
|---|---|---|
| Kalshi production | Prices, order books, price history, settlement | No |
| Kalshi demo | Placing practice orders | Yes, your demo key |
| ESPN | Schedules, scores, injuries, BPI and FPI ratings | No |
| DraftKings, through ESPN | Moneyline, spread, total | No |
| Polymarket | A second market's price | No |

Nothing is mocked. If a source fails, its light turns red and signals that depend on it stop.
ESPN's and Polymarket's endpoints are public but ESPN's are undocumented, so they could change.

## Trading

- **Paper** (default): $10,000 of pretend money. Orders fill only against contracts really on offer on Kalshi at that moment.
- **Kalshi demo**: signed orders to Kalshi's practice exchange. Add the key under Account. It is stored in `secrets/`,
  which git ignores. You can also set `KALSHI_DEMO_KEY_ID` and `KALSHI_DEMO_PRIVATE_KEY_PATH`.
- **Real money**: not possible. The address of Kalshi's production order system isn't in the code, and a test checks that.

Limits: 2% of bankroll per order, 5% per game, 35% overall. Change them in `edge/config.py`.

## The funnel

The Funnel tab runs the 50-group plan ($20,000 into 50 groups of $400, aiming for 10 groups at $100,000) on paper only.

- It scans each stage's price range and shows the best EV per dollar staked, after fees. Bets under +10% are refused.
- Each group follows the plan's stakes: opener, rescue, roll, then 12.5%, 25% and 50% steps, then favorites. A failed group is retired and never refunded.
- Two groups can't have open bets on the same game.
- One Kalshi contract at 18 to 24 cents stands in for the +333 to +433 parlay.
- The simulator gives every bet the same EV and one fixed price per stage. It doesn't model the profit withdrawals at Gates 4 and 5.

## How prices are made

1. Remove DraftKings' vig (power method).
2. Average with the Kalshi and Polymarket midpoints in log-odds, weighted 40/30/30. The weights are a judgment.
3. Move toward our own ratings by the weight they earned in the backtest. **That is currently zero in both leagues.**
4. Price spreads and totals from the measured shape of past misses, including football's key numbers. Average with Kalshi's price.
5. Subtract the ask and Kalshi's fee.

Futures use a simulated NBA season (10,000 runs) and an exact playoff bracket. They are shown as comparisons, not signals.

## Backtest

```
python -m edge.backtest nba
python -m edge.backtest cfb
```

Walk-forward: each game is predicted from earlier games only. The model gets weight only if last season's fit clearly
excludes zero *and* blending it in beats DraftKings' close this season. Results are saved in `data/` and shown on the Model tab.

## Tests

```
pip install -r requirements-dev.txt && python -m pytest
```

`python snapshot.py` freezes the running terminal into one shareable HTML file.
