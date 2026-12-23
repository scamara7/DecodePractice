"""Downloads Kalshi's whole pregame board for games that are over: every strike's bid and ask at six moments before
tip-off, how far the price moved in the last six hours, and how it settled. This is what betting theories get tested on.

    python -m edge.boarddata nba|cfb|nba-side

nba-side is the quieter part of the NBA board: halves, quarters, double-doubles, steals, blocks and other small markets.
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from . import config, espn, http
from .names import norm

SERIES = {"nba": ["KXNBAGAME", "KXNBASPREAD", "KXNBATOTAL", "KXNBAPTS", "KXNBAREB", "KXNBAAST", "KXNBA3PT", "KXNBATEAMTOTAL", "KXNBAPRA"],
          "cfb": ["KXNCAAFGAME", "KXNCAAFSPREAD", "KXNCAAFTOTAL", "KXNCAAFTEAMTOTAL"],
          "nba-side": ["KXNBA1H", "KXNBA1HSPREAD", "KXNBA1HTOTAL", "KXNBA1Q", "KXNBA1QSPREAD", "KXNBA1QTOTAL", "KXNBA2HTOTAL", "KXNBA4QTOTAL", "KXNBA2D", "KXNBA3D",
                       "KXNBASTL", "KXNBABLK", "KXNBASTOCK", "KXNBAPTSLEADER", "KXNBAOT", "KXNBARACE", "KXNBAWINMARGIN"]}
HOURS = (24, 12, 6, 3, 1, 0)                     # hours before the start
KEEP = 47 * 86400                                # Kalshi archives settled markets after about seven weeks
SPLITS = "KXNBAPTSLEADER"                        # players who tie for most points each get paid a share


def path(lg):
    return config.CACHE / f"board_{lg}.json"


def paid(series, m):
    """What a contract settled at: 1 for yes, 0 for no, or its share when players tied. None when it was called off."""
    if m.get("result") == "scalar" and series == SPLITS:
        return float(m["settlement_value_dollars"])
    return {"yes": 1, "no": 0}.get(m.get("result"))


def events(series):
    out, cursor = [], ""
    while cursor is not None:
        j = http.get("kalshi", f"{config.KALSHI_READ}/events", dict(series_ticker=series, status="settled", with_nested_markets="true", limit=200,
                                                                    min_close_ts=int(time.time()) - KEEP, **({"cursor": cursor} if cursor else {})), cost=100, tries=80)
        got = [e for e in j.get("events", []) if e.get("markets")]
        out += got
        cursor = (j.get("cursor") or None) if got else None
    return out


def games(lg):
    """{(day, teams): game}, the same matching the live board uses."""
    out = {}
    for g in espn.season_games(lg, config.LEAGUES[lg]["season"]):
        if g["done"]:
            t = (g["home"]["abbr"], g["away"]["abbr"]) if lg == "nba" else (norm(g["home"]["name"]), norm(g["away"]["name"]))
            out[g["day"], frozenset(t)] = g
    return out


def shape(candles, start):
    """Hourly candles as [quotes at each of HOURS, lowest ask and highest bid in the last six hours, contracts], or None if nobody quoted it.
    Newer and archived candles name their fields differently."""
    f = lambda k, side, what: float(k[side].get(f"{what}_dollars") or k[side].get(what) or 0)
    snaps, low, high, vol = {}, None, None, 0.0
    for k in candles:
        left = (start - k["end_period_ts"]) / 3600
        if left < 0:
            continue
        vol += float(k.get("volume_fp") or k.get("volume") or 0)
        for h in HOURS:                                      # the last quote at or before each moment
            if left >= h:
                snaps[h] = [f(k, "yes_bid", "close"), f(k, "yes_ask", "close")]
        if left < 6:
            lo, hi = f(k, "yes_ask", "low"), f(k, "yes_bid", "high")
            low, high = min(low or 9, lo) if lo else low, max(high or 0, hi)
    return [[snaps.get(h) for h in HOURS], low, high, round(vol)] if snaps else None


def pull(part):
    lg = part.split("-")[0]
    by, want, f = games(lg), {}, path(part)
    have = json.loads(f.read_text()) if f.exists() else {}
    with ThreadPoolExecutor(1) as ex:                       # listings are the calls Kalshi limits hardest
        for series, evs in zip(SERIES[part], ex.map(events, SERIES[part])):
            hit = 0
            for e in evs:
                head = e["event_ticker"].split("-")[1]
                day = datetime.strptime(head[:7], "%y%b%d").date().isoformat()
                teams = (head[7:10], head[10:13]) if lg == "nba" else [norm(x) for x in e["title"].split(":")[0].split(" vs ")]
                g = by.get((day, frozenset(teams)))
                if not g:
                    continue
                hit += 1
                for m in e["markets"]:
                    if m["ticker"] not in have and paid(series, m) is not None:
                        want.setdefault((g["day"], int(g["start"])), []).append((m, g, series))
            print(series, len(evs), "events,", hit, "matched", flush=True)
    jobs = [(k[1], v[i:i + 100]) for k, v in want.items() for i in range(0, len(v), 100)]
    print(sum(len(v) for _, v in jobs), "markets in", len(jobs), "calls", flush=True)

    def one(x):
        start, v = x
        of = {m["ticker"]: (m, g, s) for m, g, s in v}
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/markets/candlesticks", dict(market_tickers=",".join(of), start_ts=start - 25 * 3600, end_ts=start,
                                                                                     period_interval=60), cost=50, tries=40, timeout=60)
        except RuntimeError as e:
            print(str(e)[:100], flush=True)
            return {}
        out = {}
        for c in j.get("markets", []):
            m, g, s = of[c["market_ticker"]]
            if got := shape(c["candlesticks"], start):
                out[m["ticker"]] = [g["id"], s, m.get("floor_strike"), m.get("yes_sub_title") or m.get("title"), paid(s, m), *got]
        return out

    with ThreadPoolExecutor(4) as ex:
        for i, r in enumerate(ex.map(one, jobs)):
            have.update(r)
            if i % 40 == 39 or i == len(jobs) - 1:
                f.write_text(json.dumps(have))
                print(i + 1, "of", len(jobs), len(have), "markets", flush=True)


if __name__ == "__main__":
    pull(sys.argv[1])
