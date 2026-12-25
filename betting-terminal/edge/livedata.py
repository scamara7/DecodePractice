"""Downloads what happened during this season's NBA games, minute by minute: Kalshi's price for the home team to win and the
score at that moment. This is what in-game betting theories get tested on.

    python -m edge.livedata            # this season since early November
    python -m edge.livedata old        # everything before that: last season and the playoffs before it, from Kalshi's archive
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from . import config, dogdata, espn, http

OUT, OLD = config.CACHE / "live_nba.json", config.CACHE / "live_nba_old.json"
SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
BEFORE, AFTER = 10 * 60, 200 * 60                # from ten minutes before the listed start to well past the end


def clock(text) -> float:
    m, _, s = text.rpartition(":")
    return int(m or 0) * 60 + float(s)


def timeline(gid) -> list:
    """[[time, period, seconds left in it, home score, away score], ...] whenever the score or the period changed."""
    out, last = [], None
    for p in http.get("espn", SUMMARY, dict(event=gid)).get("plays") or []:
        if not p.get("wallclock"):
            continue
        now = (p["period"]["number"], p["homeScore"], p["awayScore"])
        if now != last:
            out.append([int(datetime.fromisoformat(p["wallclock"].replace("Z", "+00:00")).timestamp()), now[0], round(clock(p["clock"]["displayValue"])), now[1], now[2]])
            last = now
    return out


def tidy(rows) -> list:
    """[[minute's end, bid, ask, contracts], ...]. Newer and archived candles name their fields differently."""
    f = lambda k, side: float(k[side].get("close_dollars") or k[side].get("close") or 0)
    return [[k["end_period_ts"], f(k, "yes_bid"), f(k, "yes_ask"), round(float(k.get("volume_fp") or k.get("volume") or 0))] for k in rows]


def candles(tickers, start, end) -> dict:
    j = http.get("kalshi", f"{config.KALSHI_READ}/markets/candlesticks", dict(market_tickers=",".join(tickers), start_ts=start, end_ts=end, period_interval=1), cost=50, tries=40, timeout=60)
    return {m["market_ticker"]: tidy(m["candlesticks"]) for m in j.get("markets", [])}


def pull():
    """{game id: {ticker, start, quotes: [[minute's end, bid, ask, contracts], ...], score: timeline}} for the home team."""
    have = json.loads(OUT.read_text()) if OUT.exists() else {}
    by = {g["id"]: g for g in espn.season_games("nba", config.LEAGUES["nba"]["season"])}
    board = json.loads((config.CACHE / "board_nba.json").read_text())
    home = {v[0]: t for t, v in board.items() if v[1] == "KXNBAGAME" and t.endswith(by[v[0]]["home"]["abbr"])}
    todo = [g for g in home if g not in have]
    slots: dict = {}
    for g in todo:
        slots.setdefault(int(by[g]["start"]), []).append(g)
    print(len(home), "games,", len(todo), "to fetch in", len(slots), "calls", flush=True)
    quotes: dict = {}
    with ThreadPoolExecutor(3) as ex:
        for i, r in enumerate(ex.map(lambda s: candles([home[g] for g in slots[s]], s - BEFORE, s + AFTER), slots)):
            quotes.update(r)
            if i % 25 == 24:
                print(i + 1, "of", len(slots), "price calls", flush=True)

    def one(g):
        try:
            return g, timeline(g)
        except (RuntimeError, KeyError, ValueError) as e:
            print(g, str(e)[:100], flush=True)
            return g, []

    with ThreadPoolExecutor(6) as ex:
        for i, (g, score) in enumerate(ex.map(one, todo)):
            q = quotes.get(home[g])
            if q and score:
                have[g] = dict(ticker=home[g], start=int(by[g]["start"]), quotes=q, score=score)
            if i % 60 == 59 or i == len(todo) - 1:
                OUT.write_text(json.dumps(have))
                print(i + 1, "of", len(todo), "scores,", len(have), "games kept", flush=True)


def pull_old():
    """The same for older games. The archive answers one market at a time."""
    have, new = json.loads(OLD.read_text()) if OLD.exists() else {}, json.loads(OUT.read_text())
    index, todo = dogdata.tickers(), []
    for s in dogdata.SEASONS:
        for g in espn.season_games("nba", s):
            t = index.get((time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper(), g["home"]["abbr"]))
            if t and g["done"] and g["id"] not in have and g["id"] not in new:
                todo.append((t, g))
    print(len(todo), "older games to fetch", flush=True)

    def one(x):
        t, g = x
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets/{t}/candlesticks", dict(start_ts=int(g["start"]) - BEFORE, end_ts=int(g["start"]) + AFTER, period_interval=1),
                         cost=50, tries=40, timeout=60)
            return t, g, tidy(j.get("candlesticks", [])), timeline(g["id"])
        except (RuntimeError, KeyError, ValueError) as e:
            print(t, str(e)[:100], flush=True)
            return t, g, [], []

    with ThreadPoolExecutor(4) as ex:
        for i, (t, g, q, score) in enumerate(ex.map(one, todo)):
            if q and score:
                have[g["id"]] = dict(ticker=t, start=int(g["start"]), quotes=q, score=score)
            if i % 100 == 99 or i == len(todo) - 1:
                OLD.write_text(json.dumps(have))
                print(i + 1, "of", len(todo), len(have), "games kept", flush=True)


if __name__ == "__main__":
    t = time.time()
    pull_old() if "old" in sys.argv else pull()
    print(round(time.time() - t), "seconds")
