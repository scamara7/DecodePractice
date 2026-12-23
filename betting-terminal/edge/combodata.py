"""Downloads what the combo model learns from: box scores, prop lines, and Kalshi combos that really traded.

    python -m edge.combodata box       # this season's box scores and DraftKings prop lines
    python -m edge.combodata combos    # settled Kalshi combos made only of NBA or college football legs
"""
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from . import config, espn, http, kalshi, props

STATS = {"Total Points": "PTS", "Total Rebounds": "REB", "Total Assists": "AST", "Total 3-Point Field Goals": "3PT"}


def one_box(g):
    """Each player's line and result: [player id, home?, stat, line, P(over), actual]."""
    try:
        s = http.get("espn", f"{espn.SITE}/basketball/nba/summary", dict(event=g["id"]), tries=4)
        j = http.get("espn", f"{props.NBA_CORE}/events/{g['id']}/competitions/{g['id']}/odds/100/propBets", dict(limit=1000), tries=4)
    except RuntimeError:
        return None
    got = {}
    for t in (s.get("boxscore") or {}).get("players", []):
        home, st = t["team"]["id"] == g["home"]["id"], t["statistics"][0]
        for a in st["athletes"]:
            props.names().setdefault(a["athlete"]["id"], props.who(a["athlete"]["displayName"]))
            if a.get("stats") and not a.get("didNotPlay"):
                v = dict(zip(st["names"], a["stats"]))
                got[a["athlete"]["id"]] = (home, {k: float(str(v[k]).split("-")[0]) for k in STATS.values() if v.get(k) not in (None, "", "--")})
    rows = []
    for (a, stat, line), v in props.parse(j.get("items", [])).items():
        if a in got and v.get("close") and STATS[stat] in got[a][1]:
            rows.append([a, got[a][0], STATS[stat], line, round(v["close"], 4), got[a][1][STATS[stat]]])
    return dict(id=g["id"], day=g["day"], margin=g["home"]["score"] - g["away"]["score"], total=g["home"]["score"] + g["away"]["score"], rows=rows)


def box():
    games = [g for g in espn.season_games("nba", config.LEAGUES["nba"]["season"]) if g["done"]]
    with ThreadPoolExecutor(12) as ex:
        out = [b for b in ex.map(one_box, games) if b and b["rows"]]
    (config.CACHE / "nba_box.json").write_text(json.dumps(out))
    props.save_names()
    print(len(out), "games", sum(len(b["rows"]) for b in out), "player lines")


OURS = re.compile(r"^KX(NBA|NCAAF)(GAME|SPREAD|TOTAL|PTS|REB|AST|3PT)-")


def slim(m):
    legs = [(x["market_ticker"], x["side"]) for x in m.get("mve_selected_legs") or []]
    if not legs or not all(OURS.match(t) for t, _ in legs) or m.get("result") not in ("yes", "no") or not float(m.get("volume_fp") or 0):
        return None
    return dict(t=m["ticker"], legs=legs, price=float(m["last_price_dollars"]), won=m["result"] == "yes", vol=float(m["volume_fp"]),
                made=m["created_time"], close=m["close_time"])


def combos(days=50, hours=(-3, -2, -1, 0, 1), seconds=25):
    """A sample taken just after the hour each evening (UTC), by creation time. Sampling by closing time would be
    biased: losers close when a leg fails and winners close at the buzzer. On the hour, each leg's own price is known too."""
    f, now = config.CACHE / "combos.json", int(time.time())
    midnight, out, seen = now - now % 86400, {}, 0
    windows = [midnight - d * 86400 + h * 3600 for d in range(1, days + 1) for h in hours]

    def pull(lo):
        try:
            j = http.get("kalshi", f"{kalshi.K}/markets", dict(mve_filter="only", limit=1000, min_created_ts=lo, max_created_ts=lo + seconds),
                         cost=100, tries=25)
        except RuntimeError:
            return 0, []
        return len(j["markets"]), [dict(x, hour=lo) for x in map(slim, j["markets"]) if x]

    with ThreadPoolExecutor(4) as ex:
        for i, (n, got) in enumerate(ex.map(pull, windows)):
            seen += n
            out.update({c["t"]: c for c in got})
            if i % 10 == 9:
                f.write_text(json.dumps(list(out.values())))
                print(i + 1, "of", len(windows), seen, "seen,", len(out), "kept", flush=True)
    f.write_text(json.dumps(list(out.values())))
    legs(list(out.values()))


def legs(cs):
    """Each leg's own bid and ask at the hour its combo was made."""
    starts = {time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"]["abbr"] + g["home"]["abbr"]: g["start"]
              for g in espn.season_games("nba", config.LEAGUES["nba"]["season"])}
    want = {}
    for c in cs:
        if len(c["legs"]) > 12 or any(not t.startswith("KXNBA") or starts.get(t.split("-")[1], 0) < c["hour"] + 60 for t, _ in c["legs"]):
            continue                                         # NBA only, and only before the games start
        for t, _ in c["legs"]:
            want.setdefault(c["hour"], set()).add(t)
    jobs = [(h, sorted(ts)[i:i + 100]) for h, ts in want.items() for i in range(0, len(ts), 100)]
    print(len(jobs), "leg batches", flush=True)

    def pull(job):
        h, ts = job
        try:
            j = http.get("kalshi", f"{kalshi.K}/markets/candlesticks", dict(market_tickers=",".join(ts), start_ts=h - 1800, end_ts=h + 60,
                                                                            period_interval=60), cost=50, tries=25)
        except RuntimeError:
            return {}
        r = {}
        for m in j.get("markets", []):
            q = props._at(m["candlesticks"], h + 60)
            if q:
                r[f"{h}|{m['market_ticker']}"] = q
        return r

    out = {}
    with ThreadPoolExecutor(6) as ex:
        for i, r in enumerate(ex.map(pull, jobs)):
            out.update(r)
            if i % 50 == 49:
                print(i + 1, flush=True)
    (config.CACHE / "combo_legs.json").write_text(json.dumps(out))
    print(len(out), "leg prices", flush=True)


def first():
    """What buyers paid in a combo's first five minutes. Its last price is no good: that is often a mid-game trade."""
    px = json.loads((config.CACHE / "combo_legs.json").read_text())
    by = {}
    for c in json.loads((config.CACHE / "combos.json").read_text()):
        if len(c["legs"]) <= 12 and all(f"{c['hour']}|{t}" in px for t, _ in c["legs"]):
            by.setdefault(c["hour"], []).append(c["t"])
    jobs = [(h, ts[i:i + 100]) for h, ts in by.items() for i in range(0, len(ts), 100)]
    print(len(jobs), "batches", flush=True)

    def pull(job):
        h, ts = job
        try:
            j = http.get("kalshi", f"{kalshi.K}/markets/candlesticks", dict(market_tickers=",".join(ts), start_ts=h, end_ts=h + 330, period_interval=1),
                         cost=50, tries=25)
        except RuntimeError:
            return {}
        r = {}
        for m in j.get("markets", []):
            t = [(float(c["price"]["mean_dollars"]), float(c["volume_fp"])) for c in m["candlesticks"]
                 if float(c.get("volume_fp") or 0) > 0 and (c.get("price") or {}).get("mean_dollars")]
            if t:
                r[m["market_ticker"]] = [round(sum(p * v for p, v in t) / sum(v for _, v in t), 4), sum(v for _, v in t)]
        return r

    out = {}
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(pull, jobs):
            out.update(r)
    (config.CACHE / "combo_first.json").write_text(json.dumps(out))
    print(len(out), "first prices", flush=True)


if __name__ == "__main__":
    {"box": box, "combos": combos, "first": first, "legs": lambda: legs(json.loads((config.CACHE / "combos.json").read_text()))}[sys.argv[1]]()
