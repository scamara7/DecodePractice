"""Downloads what the underdog test learns from: closing moneylines, player game logs, and Kalshi's closing prices.

    python -m edge.dogdata odds      # five seasons of closing odds from ESPN
    python -m edge.dogdata logs      # every rotation player's game log for the same seasons
    python -m edge.dogdata kalshi    # Kalshi's last pregame bid and ask for every NBA game it has listed
    python -m edge.dogdata stars     # the same for each clear best player's points markets
    python -m edge.dogdata old       # eight older seasons of odds and game logs, kept apart: a fresh exam for theories that looked good
    python -m edge.dogdata old-cfb   # the same for college football
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from . import config, espn, http, kalshi

NOW = config.LEAGUES["nba"]["season"]
SEASONS = range(NOW - 4, NOW + 1)
WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba"
BOOKS = ("DraftKings", "ESPN BET", "Caesars Sportsbook (New Jersey)", "Caesars Sportsbook (Colorado)")
OLD_BOOKS = BOOKS + ("Caesars", "Caesars Sportsbook", "Caesar's", "Westgate", "MGM", "BOVADA.lv", "SportsBetting.ag", "BETONLINE.ag", "Unibet", "5Dimes.eu", "CG Technology")
ODDS, LOGS, KX, STARS = (config.CACHE / f"dogs_{n}.json" for n in ("odds", "logs", "kalshi", "stars"))
OLD = range(2015, 2023)                          # seasons nobody looks at while making up a theory
OLD_ODDS, OLD_LOGS, OLD_CFB = (config.CACHE / f"old_{n}.json" for n in ("odds", "logs", "cfb"))


def _american(side):
    """Closing price if the book kept one, else the last pregame price."""
    v = ((side.get("close") or {}).get("moneyLine") or {}).get("american") or side.get("moneyLine")
    try:
        v = 100 if str(v).upper() in ("EVEN", "EV") else int(float(v))
    except (TypeError, ValueError):
        return None
    return v if abs(v) >= 100 else None


def odds(league="nba", seasons=SEASONS, file=ODDS, books=BOOKS):
    have = json.loads(file.read_text()) if file.exists() else {}
    games = [g for s in seasons for g in espn.season_games(league, s) if g["done"] and g["id"] not in have]
    print(len(games), "games to look up", flush=True)

    def one(g):
        try:
            j = http.get("espn", f"{espn.CORE}/{config.LEAGUES[league]['core']}/events/{g['id']}/competitions/{g['id']}/odds", tries=3)
        except RuntimeError:
            return g["id"], None
        got = {}
        for o in j.get("items", []):
            name = (o.get("provider") or {}).get("name") or ""
            h, a = _american(o.get("homeTeamOdds") or {}), _american(o.get("awayTeamOdds") or {})
            if "live" not in name.lower() and h and a:
                got[name] = [name, h, a, o.get("spread"), o.get("overUnder")]
        return g["id"], next((got[b] for b in books if b in got), None)

    with ThreadPoolExecutor(16) as ex:
        for i, (k, v) in enumerate(ex.map(one, games)):
            have[k] = v
            if i % 500 == 499:
                file.write_text(json.dumps(have))
                print(i + 1, "of", len(games), flush=True)
    file.write_text(json.dumps(have))
    print(len(have), "games,", sum(v is not None for v in have.values()), "with odds")


def logs(seasons=SEASONS, file=LOGS):
    """{season: {player id: [name, [[game id, home?, minutes, points, rebounds, assists, threes], ...]]}}"""
    out = {}
    for s in seasons:
        ath = [a for p in (1, 2) for a in http.get("espn", f"{WEB}/statistics/byathlete", dict(
            season=s, seasontype=2, limit=300, page=p, sort="offensive.avgPoints:desc")).get("athletes", [])]
        keep = []
        for a in ath:
            c = {x["name"]: x.get("totals", []) for x in a["categories"]}
            try:
                if float(c["general"][1]) >= 14 and float(c["offensive"][0]) >= 5:       # rotation players only
                    keep.append((a["athlete"]["id"], a["athlete"]["displayName"]))
            except (KeyError, IndexError, ValueError):
                continue

        def one(p):
            try:
                j = http.get("espn", f"{WEB}/athletes/{p[0]}/gamelog", dict(season=s), tries=4)
            except RuntimeError:
                return p, []
            at, rows = {n: i for i, n in enumerate(j.get("names", []))}, []
            for st in j.get("seasonTypes", []):
                if "preseason" in (st.get("displayName") or "").lower():
                    continue
                for e in (e for c in st.get("categories", []) for e in c.get("events", [])):
                    ev, v = j["events"].get(e["eventId"]) or {}, e.get("stats") or []
                    if len(v) < len(at) or not (ev.get("team") or {}).get("id"):
                        continue
                    num = lambda k: float(str(v[at[k]]).split("-")[0] or 0)
                    try:
                        rows.append([e["eventId"], ev["team"]["id"] == ev.get("homeTeamId"), num("minutes"), num("points"), num("totalRebounds"),
                                     num("assists"), num("threePointFieldGoalsMade-threePointFieldGoalsAttempted")])
                    except (KeyError, ValueError):
                        continue
            return p, sorted({r[0]: r for r in rows}.values(), key=lambda r: r[0])

        with ThreadPoolExecutor(12) as ex:
            out[s] = {i: [n, r] for (i, n), r in ex.map(one, keep) if r}
        file.write_text(json.dumps(out))
        print(s, len(out[s]), "players", sum(len(r) for _, r in out[s].values()), "games", flush=True)


def last(candles, start, widest=.06):
    """The last pregame bid and ask. Newer and archived candles name their fields differently."""
    got = None
    for c in candles:
        f = lambda side: float(c[side].get("close_dollars") or c[side].get("close") or 0)
        b, a = f("yes_bid"), f("yes_ask")
        if c["end_period_ts"] <= start and b > 0 and 0 < a < 1 and a - b <= widest:
            got = [b, a]
    return got


def tickers() -> dict:
    """{(day as 26JAN15, team): Kalshi market for that team to win}, for every NBA game Kalshi has listed."""
    index, cursor = {}, ""
    while cursor is not None:                                # archived events no longer list their markets, but the tickers follow a pattern
        j = http.get("kalshi", f"{config.KALSHI_READ}/events", dict(series_ticker="KXNBAGAME", status="settled", limit=200,
                                                                    **({"cursor": cursor} if cursor else {})), cost=100, tries=40)
        for e in j.get("events", []):
            head = e["event_ticker"].split("-")[1]
            for team in (head[7:10], head[10:13]):
                index[head[:7], team] = f"{e['event_ticker']}-{team}"
        cursor = j.get("cursor") or None
    return index


def kalshi_closes():
    """{game id: [bid, ask]} for the home team, from the last hourly candle before the scheduled start."""
    have = json.loads(KX.read_text()) if KX.exists() else {}
    index, by_day = tickers(), {}
    for s in SEASONS:
        for g in espn.season_games("nba", s):
            t = index.get((time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper(), g["home"]["abbr"]))
            if t and g["done"] and g["id"] not in have:
                by_day.setdefault(g["day"], []).append((t, g))
    print(sum(map(len, by_day.values())), "games on", len(by_day), "days", flush=True)

    def batch(v):
        lo, hi, of = min(g["start"] for _, g in v), max(g["start"] for _, g in v), dict(v)
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/markets/candlesticks", dict(
                market_tickers=",".join(of), start_ts=int(lo) - 6 * 3600, end_ts=int(hi), period_interval=60), cost=50, tries=30)
        except RuntimeError:
            return {}
        return {of[m["market_ticker"]]["id"]: q for m in j.get("markets", []) if (q := last(m["candlesticks"], of[m["market_ticker"]]["start"]))}

    def archived(x):
        t, g = x
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets/{t}/candlesticks", dict(
                start_ts=int(g["start"]) - 6 * 3600, end_ts=int(g["start"]), period_interval=60), cost=50, tries=30)
        except RuntimeError:
            return {}
        q = last(j.get("candlesticks", []), g["start"])
        return {g["id"]: q} if q else {}

    def drain(fn, items, what):
        with ThreadPoolExecutor(4) as ex:
            for i, r in enumerate(ex.map(fn, items)):
                have.update(r)
                if i % 50 == 49:
                    KX.write_text(json.dumps(have))
                    print(i + 1, "of", len(items), what, len(have), "games", flush=True)
        KX.write_text(json.dumps(have))

    recent = time.time() - 60 * 86400                        # Kalshi moves settled markets to its archive after a while
    drain(batch, [v for v in by_day.values() if v[0][1]["start"] > recent], "days,")
    drain(archived, [x for v in by_day.values() for x in v if x[1]["id"] not in have], "archived,")
    print(len(have), "Kalshi closes")


def stars():
    """{ticker: [game id, home?, player, strike, projection, gap to the next teammate, bid, ask, went over?]}

    Two markets per player: the strike nearest his projection and the next one up."""
    from . import dogtest, props
    have, by = json.loads(STARS.read_text()) if STARS.exists() else {}, {}
    cursor = ""
    while cursor is not None:
        j = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets", dict(series_ticker="KXNBAPTS", limit=1000, **({"cursor": cursor} if cursor else {})),
                     cost=100, tries=40)
        for m in j.get("markets", []):
            by.setdefault(m["event_ticker"].split("-")[1], {})[m["ticker"]] = m
        cursor = j.get("cursor") or None
    old = set(by)
    for e in kalshi.events("KXNBAPTS", "settled", tries=40):
        by.setdefault(e["event_ticker"].split("-")[1], {}).update({m["ticker"]: m for m in e["markets"]})
    print(len(by), "games with points markets,", len(old), "of them archived", flush=True)
    games = {g["id"]: g for s in (NOW - 1, NOW) for g in espn.season_games("nba", s)}
    want = []
    for r in dogtest.load():
        g = games.get(r["id"])
        if not g or r["gap"] is None or r["gap"] < dogtest.CLEAR:
            continue
        head = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"]["abbr"] + g["home"]["abbr"]
        proj, _, _, name = r["players"][0]
        mine = sorted(((abs(m["floor_strike"] - proj[0]), m["floor_strike"], t, m) for t, m in by.get(head, {}).items()
                       if props.who((m.get("yes_sub_title") or m["no_sub_title"]).split(":")[0]) == props.who(name) and m.get("result") in ("yes", "no")))
        if mine:
            near = mine[0][1]
            for _, k, t, m in mine:
                if k in (near, near + 5) and t not in have:
                    want.append(((k != near, r["p"] >= .5, -g["start"]), t, head in old, g,
                                 [r["id"], r["home"], name, k, round(float(proj[0]), 1), round(r["gap"], 1)], m["result"] == "yes"))
    want.sort(key=lambda x: x[0])                            # underdogs' stars at the nearest strike first, newest first
    print(len(want), "markets to price", flush=True)
    recent = {}
    for x in want:
        if not x[2]:
            recent.setdefault(x[3]["day"], []).append(x[1:])

    def batch(v):                                            # live markets come 100 to a call, archived ones one at a time
        of = {t: (g, row, over) for t, _, g, row, over in v}
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/markets/candlesticks", dict(
                market_tickers=",".join(of), start_ts=int(min(g["start"] for g, *_ in of.values())) - 4 * 3600,
                end_ts=int(max(g["start"] for g, *_ in of.values())), period_interval=60), cost=50, tries=30)
        except RuntimeError:
            return []
        return [(m["market_ticker"], of[m["market_ticker"]][1] + q + [of[m["market_ticker"]][2]]) for m in j.get("markets", [])
                if (q := last(m["candlesticks"], of[m["market_ticker"]][0]["start"], .10))]

    def price(x):
        t, _, g, row, over = x
        try:
            c = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets/{t}/candlesticks", dict(
                start_ts=int(g["start"]) - 4 * 3600, end_ts=int(g["start"]), period_interval=60), cost=50, tries=30).get("candlesticks", [])
        except RuntimeError:
            return []
        q = last(c, g["start"], .10)
        return [(t, row + q + [over])] if q else []

    with ThreadPoolExecutor(6) as ex:
        for fn, items in ((batch, [v[i:i + 100] for v in recent.values() for i in range(0, len(v), 100)]), (price, [x[1:] for x in want if x[2]])):
            for i, r in enumerate(ex.map(fn, items)):
                have.update(r)
                if i % 50 == 49 or i == len(items) - 1:
                    STARS.write_text(json.dumps(have))
                    print(i + 1, "of", len(items), len(have), "priced", flush=True)
    STARS.write_text(json.dumps(have))
    print(len(have), "star markets priced")


if __name__ == "__main__":
    {"odds": odds, "logs": logs, "kalshi": kalshi_closes, "stars": stars,
     "old": lambda: (odds("nba", OLD, OLD_ODDS, OLD_BOOKS), logs(OLD, OLD_LOGS)),
     "old-cfb": lambda: odds("cfb", range(2015, 2025), OLD_CFB, OLD_BOOKS)}[sys.argv[1]]()
