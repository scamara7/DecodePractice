"""All tunables in one place."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA, CACHE, SECRETS = ROOT / "data", ROOT / "data" / "cache", ROOT / "secrets"

# Market data is read from production (public, keyless). Orders can only go to demo:
# there is deliberately no production trading host anywhere in this codebase.
KALSHI_READ = "https://external-api-read.kalshi.com/trade-api/v2"
KALSHI_DEMO_READ = "https://external-api-read.demo.kalshi.co/trade-api/v2"
KALSHI_DEMO_TRADE = "https://external-api.demo.kalshi.co/trade-api/v2"

PORT = int(os.environ.get("PORT", 8787))

PAPER_BANKROLL = 10_000.0
KELLY_FRACTION = 0.25        # quarter Kelly
MAX_ORDER_PCT = 0.02         # of bankroll, one order
MAX_EVENT_PCT = 0.05         # of bankroll, one game
MAX_TOTAL_PCT = 0.35         # of bankroll, everything open
MIN_EDGE = 0.01              # $ per contract after fees before a signal is shown
MIN_PRICE, MAX_PRICE = 0.05, 0.95   # longshot tails are where models are worst

# Pregame consensus weights (renormalised over the venues that are quoting).
VENUE_WEIGHTS = {"kalshi": 0.4, "poly": 0.3, "dk": 0.3}

LEAGUES = {
    "nba": dict(path="basketball/nba", core="basketball/leagues/nba", season=2027, half_life=60, ridge=4.0,
                game="KXNBAGAME", spread="KXNBASPREAD", total="KXNBATOTAL", poly_tag=745, days=3),
    "cfb": dict(path="football/college-football", core="football/leagues/college-football", season=2026,
                half_life=150, ridge=1.5, game="KXNCAAFGAME", spread="KXNCAAFSPREAD", total="KXNCAAFTOTAL",
                poly_tag=100351, days=40),
}
FUTURES = {
    "nba": {"title": "KXNBA", "east": "KXNBAEAST", "west": "KXNBAWEST", "playoffs": "KXNBAPLAYOFF", "wins": "KXNBAWINS"},
    "cfb": {"title": "KXNCAAF", "final": "KXNCAAFFINALIST", "semi": "KXNCAAFSF", "matchup": "KXNCAAFMATCHUP"},
}
