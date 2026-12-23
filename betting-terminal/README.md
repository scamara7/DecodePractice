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

## The ladder

The Ladder tab runs the main strategy on paper: $1,000 toward $100,000, one attempt at a time.

1. **First hit:** four $250 shots paying about 10x. If the hit leaves less than $3,250, go all in up to it.
2. **Second hit:** six $500 shots and one $250 paying about 12x, then on to $7,500.
3. **Climb:** all in at each rung: $12.5K, $17.5K, $22.5K, $30K, $45K, $78K, $100K.

- Big shots need +15% EV after fees. On the climb, +10% is enough when two outside prices agree; otherwise 15%.
- The server refuses a bet that misses its EV bar, pays the wrong amount, or can't be filled at the offered size.
- A shot can be a single Kalshi contract at about 7 to 10 cents, or a combo from the Combos tab at the odds you were offered.
- `python -m edge.props` replays the season's player props. DraftKings' line only moves our fair price if that test says it should; the measured weight is currently zero, so props are off.

## Combos

The Combos tab prices any set of legs and gives the worst odds worth taking for +15% EV. Leg chances are Kalshi's midpoints. They are joined with a Gaussian copula whose correlations come from this season's box scores against closing lines.

- `python -m edge.combodata box`, then `python -m edge.combo`: measures the correlations and tests them on later games. Needs the closing lines cached by `edge.backtest`.
- `python -m edge.combodata combos`, then `first`, then `python -m edge.combotest`: replays combos that people really bought on Kalshi. Takes about 20 minutes because of rate limits.
- Kalshi quotes combos privately on request, so live combo offers can't be shown. Type in the odds you see.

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
