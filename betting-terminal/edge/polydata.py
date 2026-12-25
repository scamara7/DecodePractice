"""Downloads Polymarket's old pregame prices for games that are over, so Kalshi can be compared with a second market
at the same moment. Moneylines, spreads and totals only: almost nobody trades Polymarket's player props.

    python -m edge.polydata nba|cfb 2026-11-06 2026-12-22
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

from . import config, espn, http
from .names import norm

GAMMA = "https://gamma-api.polymarket.com/markets"
PAST = "https://data-api.polymarket.com/v2/prices-history"
HOURS = (24, 12, 6, 3, 1, 0)                     # hours before the start, the same moments as boarddata
BUSY = 1000                                      # dollars traded; below that nobody has corrected the price
WIDE = 600                                       # ten-minute steps, so a price is at most about 20 minutes old


def path(lg):
    return config.CACHE / f"poly_{lg}.json"


def listed(lg, day):
    """Every settled moneyline, spread and total whose game starts on this US date."""
    out, quarters = [], ((day, "12:00", "17:59"), (day, "18:00", "23:59"), (day + timedelta(1), "00:00", "05:59"), (day + timedelta(1), "06:00", "11:59"))
    for kind in ("moneyline", "spreads", "totals"):
        for d, a, b in quarters:                                         # their lists stop at 2,000, and a college Saturday has more
            for off in range(0, 2001, 100):
                got = http.get("poly", GAMMA, dict(tag_id=config.LEAGUES[lg]["poly_tag"], sports_market_types=kind, closed="true", limit=100, offset=off,
                                                   end_date_min=f"{d}T{a}:00Z", end_date_max=f"{d}T{b}:59Z"))
                out += got
                if len(got) < 100:
                    break
    return out


def pull(lg, first, last):
    http.BUCKETS["poly"] = http.Bucket(12, 20)                          # their limit is 20 a second
    f = path(lg)
    have = json.loads(f.read_text()) if f.exists() else {}
    names = {}
    for g in espn.season_games(lg, config.LEAGUES[lg]["season"]):
        if g["done"]:
            names[g["day"], frozenset((norm(g["home"]["name"]), norm(g["away"]["name"])))] = names[g["day"], frozenset((norm(g["home"].get("nick") or ""), norm(g["away"].get("nick") or "")))] = g
    days = [first + timedelta(i) for i in range((last - first).days + 1)]
    want, seen, missed = [], set(), 0
    with ThreadPoolExecutor(3) as ex:
        for day, ms in zip(days, ex.map(lambda d: listed(lg, d), days)):
            for m in ms:
                if m["slug"] in seen or m["slug"] in have or not m.get("gameStartTime") or float(m.get("volumeNum") or 0) < BUSY:
                    continue
                seen.add(m["slug"])
                sides = json.loads(m["outcomes"])
                teams = sides if m["sportsMarketType"] != "totals" else m["question"].split(":")[0].split(" vs. ")
                g = next((x for d in (day, day - timedelta(1), day + timedelta(1)) if (x := names.get((d.isoformat(), frozenset(norm(t) for t in teams))))), None)
                if not g or abs(datetime.fromisoformat(m["gameStartTime"].replace(" ", "T").replace("+00", "+00:00")).timestamp() - g["start"]) > 6 * 3600:
                    missed += 1
                    continue
                want.append((m, g, sides))
    print(len(want), "markets to price,", missed, "without a matching game", flush=True)

    def one(x):
        m, g, sides = x
        start = int(g["start"])
        try:
            rows = http.get("poly", PAST, dict(token_id=json.loads(m["clobTokenIds"])[0], start=start - 25 * 3600, end=start, bucket_seconds=WIDE, limit=1000))["data"]
        except RuntimeError as e:
            print(str(e)[:120], flush=True)
            return None
        at = {}
        for r in rows:
            done = r["timestamp"] + r["resolution_seconds"]              # only steps that had finished by then
            if r["resolution_seconds"]:
                for h in HOURS:
                    if done <= start - h * 3600:
                        at[h] = r["price"]
        home = norm(sides[0]) in (norm(g["home"]["name"]), norm(g["home"].get("nick") or ""))
        return m["slug"], [g["id"], m["sportsMarketType"], m.get("line"), None if m["sportsMarketType"] == "totals" else int(home), round(float(m.get("volumeNum") or 0)),
                           [at.get(h) for h in HOURS], json.loads(m["outcomePrices"])[0]]

    with ThreadPoolExecutor(6) as ex:
        for i, r in enumerate(ex.map(one, want)):
            if r:
                have[r[0]] = r[1]
            if i % 200 == 199 or i == len(want) - 1:
                f.write_text(json.dumps(have))
                print(i + 1, "of", len(want), flush=True)


if __name__ == "__main__":
    pull(sys.argv[1], date.fromisoformat(sys.argv[2]), date.fromisoformat(sys.argv[3]))
