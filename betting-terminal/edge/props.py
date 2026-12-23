"""NBA player props: DraftKings' two-way line, vig removed, against the same number on Kalshi.

    python -m edge.props        # replays this season's props and writes data/backtest_props.json
"""
import json
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import config, espn, http, kalshi
from .backtest import fit_lambda
from .pricing import american, devig, unit_fee

SERIES = {"KXNBAPTS": "Total Points", "KXNBAREB": "Total Rebounds", "KXNBAAST": "Total Assists",
          "KXNBA3PT": "Total 3-Point Field Goals"}
NBA_CORE = f"{espn.CORE}/basketball/leagues/nba"
_names: dict[str, str] = {}


def who(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z ]", "", s.replace("-", " "))
    return re.sub(r"\s+(jr|sr|ii|iii|iv)$", "", s.strip())


def names() -> dict[str, str]:
    """ESPN's player ids and plain names, kept from earlier runs."""
    f = config.CACHE / "nba_names.json"
    if not _names and f.exists():
        _names.update(json.loads(f.read_text()))
    return _names


def athlete(aid: str) -> str:
    if aid not in names():
        j = http.get("espn", f"{NBA_CORE}/seasons/{config.LEAGUES['nba']['season']}/athletes/{aid}", tries=4)
        _names[aid] = who(j["displayName"])
    return _names[aid]


def save_names():
    config.CACHE.mkdir(parents=True, exist_ok=True)
    (config.CACHE / "nba_names.json").write_text(json.dumps(_names))


def parse(items: list[dict]) -> dict:
    """{(athlete id, stat, line): {"close": P(over), "open": P(over)}}. ESPN lists the over first.
    Lines with only one side quoted are dropped: without both, the vig can't be removed."""
    pairs = {}
    for i in items:
        stat, a = (i.get("type") or {}).get("name"), re.search(r"athletes/(\d+)", (i.get("athlete") or {}).get("$ref", ""))
        if a and stat in SERIES.values():
            pairs.setdefault((a[1], stat), []).append(i)
    out = {}
    for (a, stat), two in pairs.items():
        if len(two) != 2:
            continue
        for when, field in (("current", "value"), ("open", "open")):
            line = [((i.get(when) or {}).get("target") or {}).get("value") for i in two]
            p = [american(((i.get("odds") or {}).get("american") or {}).get(field)) for i in two]
            if line[0] and line[0] == line[1] and all(p) and 1.0 < sum(p) < 1.15:
                out.setdefault((a, stat, line[0]), {})["close" if when == "current" else "open"] = devig(*p)
    return out


def draftkings(game_id: str) -> dict:
    """{(player, stat, line): {...}} for one game."""
    j = http.get("espn", f"{NBA_CORE}/events/{game_id}/competitions/{game_id}/odds/100/propBets", dict(limit=1000), tries=4)
    raw = parse(j.get("items", []))
    return {(athlete(a), stat, line): v for (a, stat, line), v in raw.items()}


def index(events: list[dict], stat: str) -> dict:
    """{(Eastern date, teams, player, stat, line): market}"""
    out = {}
    for e in events:
        head = e["event_ticker"].split("-")[1]
        for m in e["markets"]:
            if m.get("floor_strike") is not None and ":" in (m.get("title") or ""):
                out[(head[:7], frozenset((head[7:10], head[10:13])), who(m["title"].split(":")[0]), stat, m["floor_strike"])] = m
    return out


# ---------------------------------------------------------------- replay of the season


def _at(candles, t, widest=0.10):
    best = None
    for c in candles:
        b, a = float(c["yes_bid"].get("close_dollars") or 0), float(c["yes_ask"].get("close_dollars") or 0)
        if c["end_period_ts"] <= t and b > 0 and 0 < a < 1 and a - b <= widest:
            best = (b, a)
    return best


def replay(n_games=220):
    games = [g for g in espn.season_games("nba", config.LEAGUES["nba"]["season"]) if g["done"]][-n_games:]
    with ThreadPoolExecutor(2) as ex:
        listed = list(ex.map(lambda s: index(kalshi.events(s, "settled", tries=40), SERIES[s]), SERIES))
    k = {key: m for d in listed for key, m in d.items()}
    print(len(k), "settled Kalshi props", file=sys.stderr)

    def one(g):
        try:
            dk = draftkings(g["id"])
            day = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper()
            teams = frozenset((g["home"]["abbr"], g["away"]["abbr"]))
            hit = {m["ticker"]: (key, v, m) for key, v in dk.items() if (m := k.get((day, teams, *key)))}
            if not hit:
                return []
            url, t0, ts = f"{config.KALSHI_READ}/markets/candlesticks", int(g["start"]), list(hit)[:100]
            late = http.get("kalshi", url, dict(market_tickers=",".join(ts), start_ts=t0 - 1500, end_ts=t0 - 120, period_interval=1),
                            cost=50, tries=25)
            early = http.get("kalshi", url, dict(market_tickers=",".join(ts), start_ts=t0 - 9 * 3600, end_ts=t0 - 5 * 3600,
                                                 period_interval=60), cost=50, tries=25)
        except RuntimeError as e:
            print(g["id"], str(e)[:80], file=sys.stderr)
            return []
        rows = []
        for when, j, src in (("close", late, "close"), ("early", early, "open")):
            for m in j.get("markets", []):
                key, v, mk = hit[m["market_ticker"]]
                px, val = _at(m["candlesticks"], t0), mk.get("settlement_value_dollars")
                if px and v.get(src) and val not in (None, "") and mk["result"] in ("yes", "no"):   # a scratch is refunded, so skip it
                    rows.append(dict(when=when, day=g["day"], game=g["id"], stat=key[1], player=key[0], line=key[2], fair=round(v[src], 4),
                                     bid=px[0], ask=px[1], won=float(val)))
        return rows

    with ThreadPoolExecutor(6) as ex:
        rows = [r for x in ex.map(one, games) for r in x]
    save_names()
    (config.CACHE / "props_rows.json").write_text(json.dumps(rows))
    return rows


def bets(rows, floor):
    """Every side that showed at least `floor` EV at the Kalshi ask, fee included: (claimed ROI, realised ROI, game)."""
    out = []
    for r in rows:
        for price, p, w in ((r["ask"], r["fair"], r["won"]), (1 - r["bid"], 1 - r["fair"], 1 - r["won"])):
            c = price + unit_fee(price)
            if config.MIN_PRICE <= price <= config.MAX_PRICE and p / c - 1 >= floor:
                out.append((p / c - 1, w / c - 1, r["game"]))
    return out


def weight(rows) -> dict:
    """How far to move Kalshi's price toward DraftKings', fitted on results near tip-off. Counts only if clearly above zero."""
    r = [x for x in rows if x["when"] == "close" and .02 < x["fair"] < .98]
    lo = lambda p: np.log(p / (1 - p))
    k, d, y = lo(np.array([(x["bid"] + x["ask"]) / 2 for x in r])), lo(np.array([x["fair"] for x in r])), np.array([x["won"] for x in r])
    at, rng = {}, np.random.default_rng(1)
    for i, x in enumerate(r):
        at.setdefault(x["game"], []).append(i)
    g = list(at.values())
    ci = np.percentile([fit_lambda(d[i], k[i], y[i]) for i in (np.concatenate([g[j] for j in rng.integers(0, len(g), len(g))])
                                                              for _ in range(100))], [5, 95])
    raw = fit_lambda(d, k, y)
    return dict(weight=round(min(1.0, raw), 3) if ci[0] > 0 else 0.0, weight_raw=round(raw, 3), weight_ci=[round(float(c), 3) for c in ci])


def report(rows) -> dict:
    out = dict(weight(rows), generated=time.strftime("%Y-%m-%d"), games=len({r["game"] for r in rows}))
    rng = np.random.default_rng(3)
    for when in ("close", "early"):
        part = [r for r in rows if r["when"] == when]
        table = []
        for floor in (0.0, 0.03, 0.05, 0.10, 0.15):
            b = bets(part, floor)
            row = dict(floor=floor, n=len(b))
            if b:
                by = {}
                for c, w, g in b:
                    by.setdefault(g, []).append(w)
                gs = list(by.values())                     # resample whole games: props in one game move together
                bs = [np.mean([x for i in rng.integers(0, len(gs), len(gs)) for x in gs[i]]) for _ in range(500)]
                row.update(claimed=round(float(np.mean([x[0] for x in b])), 4), realized=round(float(np.mean([x[1] for x in b])), 4),
                           lo=round(float(np.percentile(bs, 5)), 4), hi=round(float(np.percentile(bs, 95)), 4))
            table.append(row)
        out[when] = dict(props=len(part), table=table)
    return out


if __name__ == "__main__":
    r = report(replay(int(sys.argv[1]) if len(sys.argv) > 1 else 220) if "--cached" not in sys.argv
               else json.loads((config.CACHE / "props_rows.json").read_text()))
    (config.DATA / "backtest_props.json").write_text(json.dumps(r, indent=1))
    print(json.dumps(r, indent=1))
