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

An all-in bet that would pay under 1.15x is skipped, and the money goes to the next step. It could never be 15% ahead, not even by winning every time. Skipping it leaves the chance of $100K about the same.

- Big shots need +15% EV after fees. On the climb, +10% is enough when two outside prices agree; otherwise 15%. That lower bar is untested: in seven weeks of real prices it only came up on long shots.
- The server refuses a bet that misses its EV bar, pays the wrong amount, or can't be filled at the offered size.
- A shot can be a single Kalshi contract at about 7 to 10 cents, or a combo from the Combos tab at the odds you were offered.
- `python -m edge.props` replays the season's player props. DraftKings' line only moves our fair price if that test says it should; the measured weight is currently zero, so props are off.

The tab also shows what bets at each step's price have really returned (`python -m edge.costs`). That is the bill an edge has to beat.

## Combos

The Combos tab prices any set of legs and gives the worst odds worth taking for +15% EV. Leg chances are Kalshi's midpoints. They are joined with a Gaussian copula, using links measured over 13 seasons. A link depends on the player's role: an underdog's best player isn't treated like a favorite's or a role player.

- `python -m edge.combodata box`, then `python -m edge.combo`: spreads, totals and college football. Needs the closing lines cached by `edge.backtest`.
- `python -m edge.links`: the NBA links by role. It learns on eight older seasons, tests on the five after them, then sets the level with this season's DraftKings player lines.
- `python -m edge.combodata combos`, then `first`, then `python -m edge.combotest`: replays combos that people really bought on Kalshi. Takes about half an hour, mostly waiting on rate limits. It also needs the game logs (`edge.dogdata logs`) and the board (`edge.boarddata nba`).
- Two legs are priced exactly. Longer combos are simulated, so the same one can come out a little different on the phone and on your computer.
- Kalshi quotes combos privately on request, so live combo offers can't be shown. Type in the odds you see.

## Dogs

Lists every underdog on the board with a clear best player, prices his team winning plus his points as one bet, and says what odds make it worth taking. `python -m edge.dogtest` checks the idea on 13 seasons and on Kalshi's own closing prices. It needs `python -m edge.dogdata odds`, `logs`, `kalshi`, `stars` and `old` first.

## Tracker

Logs bets from any sportsbook and shows profit, return, expected wins against real wins, and how the ladder is going. Practice bets are counted on their own and never move the ladder. On your computer bets are kept in `data/desk.db`. On the phone page they are kept with Claude, where only the signed-in user can open them.

## Theories

Every betting theory we tested, with its rule, its result and whether it held up. `edge/theories.py` decides what each result means, the same way for all of them:

- Every bet gets the same stake at a price someone could really have paid, fees included. Ranges cover 90% and come from resampling whole games. When fewer than 30 of the bets lost (or won), they also allow for the losses luck kept away. About one theory in eight had no real price to test against. Those only say how often something happens, and never count as winners.
- A theory has to make money in the early and the late part of the games, survive a second analyst trying to break it, and be too good for luck given how many were tried.
- Where older prices exist, the same rules were then run, unchanged, on older games nobody had looked at. Combos and most pregame player prices don't have any yet.

The scripts are in `research/`, one folder per family. `python research/run.py` runs them again and says where a number moved. They need everything downloaded first. `research/README.md` lists it in order. Beyond the downloads named under Combos and Dogs, that means these:

| Command | What it downloads |
|---|---|
| `python -m edge.boarddata nba`, `nba-side`, `cfb` | Kalshi's whole pregame board at six moments before each game |
| `python -m edge.livedata`, `python -m edge.livedata old` | Prices and scores minute by minute: this season, then April 2025 to early November 2026 |
| `python -m edge.polydata nba 2026-11-06 2026-12-22`, or `cfb` | Polymarket's prices at the same moments, between two dates |
| `python -m edge.dogdata old`, `old-cfb` | Older seasons of odds and game logs, kept apart for the second test |
| `python -m edge.propexam list`, then `pull` | Player prices from Kalshi's archive, November 2025 to early November 2026, for the player rules' second test |

`python -m edge.pairs` measures the "What really goes together" table.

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

`python snapshot.py` freezes the running terminal into one HTML file for a phone. Prices in it don't update, but the tracker saves when the page is opened as a Claude artifact.
