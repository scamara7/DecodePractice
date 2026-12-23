"""ESPN: schedules, results, live scores, DraftKings lines, injuries, power ratings."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import config, http
from .names import NBA, nba_code
from .pricing import american, devig

SITE = "https://site.api.espn.com/apis/site/v2/sports"
CORE = "https://sports.core.api.espn.com/v2/sports"
LA = {"LAL": "LA Lakers", "LAC": "LA Clippers"}
ET = ZoneInfo("America/New_York")


def _team(c, league):
    t = c["team"]
    rank = (c.get("curatedRank") or {}).get("current")
    rec = next((r.get("summary") for r in c.get("records", []) if r.get("type") in ("total", "ytd") or
                r.get("name") == "overall"), None)
    abbr = t.get("abbreviation", "TBD")
    color = t.get("color") or ""
    return dict(id=t.get("id"), abbr=nba_code(abbr) if league == "nba" else abbr,
                name=LA.get(abbr) if league == "nba" and abbr in LA else t.get("location") or t.get("displayName"), nick=t.get("name") or t.get("shortDisplayName"),
                color="#" + color if re.fullmatch(r"[0-9a-fA-F]{6}", color) else "#888888",
                rank=rank if rank and rank <= 25 else None, record=rec,
                score=int(c["score"]) if str(c.get("score", "")).isdigit() else None, winner=c.get("winner"))


def _odds(c):
    o = next((x for x in c.get("odds") or [] if x), None)
    if not o:
        return None
    ml = o.get("moneyline") or {}
    side = lambda s: american(((ml.get(s) or {}).get("close") or {}).get("odds"))
    h, a = side("home"), side("away")
    return dict(book=(o.get("provider") or {}).get("name"), spread=o.get("spread"), total=o.get("overUnder"),
                p_home=devig(h, a) if h and a else None,
                home_ml=((ml.get("home") or {}).get("close") or {}).get("odds"),
                away_ml=((ml.get("away") or {}).get("close") or {}).get("odds"))


def parse(e: dict, league: str) -> dict | None:
    c = e["competitions"][0]
    side = {t["homeAway"]: t for t in c["competitors"]}
    if len(side) != 2:
        return None
    home, away = _team(side["home"], league), _team(side["away"], league)
    if league == "nba" and not {home["abbr"], away["abbr"]} <= NBA:
        return None
    start = datetime.fromisoformat(e["date"].replace("Z", "+00:00"))
    st = e["status"]["type"]
    return dict(id=e["id"], league=league, start=start.timestamp(), day=start.astimezone(ET).date().isoformat(),
                state=st["state"], done=bool(st.get("completed")), status=st.get("shortDetail"),
                neutral=bool(c.get("neutralSite")), season_type=(e.get("season") or {}).get("type"),
                notes=" ".join(n.get("headline") or "" for n in c.get("notes", [])),
                venue=(c.get("venue") or {}).get("fullName"), home=home, away=away, odds=_odds(c))


def _chunks(league, season):
    """(name, params) blocks that together cover a season."""
    if league == "nba":
        first, last = {2020: (10, 3), 2021: (12, 7)}.get(season, (10, 6))         # 2020 stopped in March (the bubble is left out), 2021 started at Christmas
        return [(f"{y}{m:02d}", dict(dates=f"{y}{m:02d}", limit=1000)) for y, m in
                [(season - 1, m) for m in range(first, 13)] + [(season, m) for m in range(1, last + 1)]]
    return [(f"{season}w{w}", dict(dates=season, seasontype=2, week=w, groups=80, limit=300)) for w in range(1, 17)] + \
           [(f"{season}post", dict(dates=season, seasontype=3, week=1, groups=80, limit=300))]


def season_games(league: str, season: int) -> list[dict]:
    """Every game of a season. A block whose games are all over is cached on disk for good."""
    cfg = config.LEAGUES[league]
    config.CACHE.mkdir(parents=True, exist_ok=True)

    def block(ch):
        f = config.CACHE / f"{league}_{ch[0]}.json"
        if f.exists():
            return json.loads(f.read_text())
        ev = http.get("espn", f"{SITE}/{cfg['path']}/scoreboard", ch[1]).get("events", [])
        games = [g for g in (parse(e, league) for e in ev) if g]
        month_over = max((g["start"] for g in games), default=9e18) < datetime.now(timezone.utc).timestamp() - 3 * 86400
        if games and month_over:
            f.write_text(json.dumps(games))
        return games

    with ThreadPoolExecutor(6) as ex:
        blocks = list(ex.map(block, _chunks(league, season)))
    seen = {g["id"]: g for b in blocks for g in b if g["season_type"] in (2, 3, 5)}
    return sorted(seen.values(), key=lambda g: g["start"])


def slate(league: str) -> list[dict]:
    """Games from today onward (Eastern), as far as the league's config looks ahead."""
    cfg = config.LEAGUES[league]
    url, today = f"{SITE}/{cfg['path']}/scoreboard", datetime.now(ET).date()
    if league == "nba":
        q = [dict(dates=(today + timedelta(d)).strftime("%Y%m%d")) for d in range(cfg["days"])]
    else:
        q = [dict(dates=cfg["season"], seasontype=3, week=1, groups=80, limit=300)]
    ev = [e for p in q for e in http.get("espn", url, p).get("events", [])]
    return [g for g in (parse(e, league) for e in ev) if g]


def closing_line(league: str, game_id: str) -> dict | None:
    """DraftKings close for a finished game: no-vig home win probability, spread, total."""
    j = http.get("espn", f"{CORE}/{config.LEAGUES[league]['core']}/events/{game_id}/competitions/{game_id}/odds", tries=3)
    for o in j.get("items", []):
        if "live" in (o.get("provider") or {}).get("name", "").lower():
            continue
        ml = lambda k: american(((((o.get(k) or {}).get("close") or {}).get("moneyLine")) or {}).get("american"))
        h, a = ml("homeTeamOdds"), ml("awayTeamOdds")
        if h and a:
            return dict(p=devig(h, a), spread=o.get("spread"), total=o.get("overUnder"))
    return None


def injuries() -> dict[str, list]:
    out = {}
    for t in http.get("espn", f"{SITE}/basketball/nba/injuries").get("injuries", []):
        out[t["displayName"]] = [dict(name=i["athlete"]["displayName"], status=i.get("status"),
                                      note=i.get("shortComment") or "") for i in t["injuries"]][:12]
    return out


def power_index(league: str) -> dict[str, float]:
    """ESPN's BPI / FPI by team id: points better than an average team on a neutral floor."""
    cfg = config.LEAGUES[league]
    j = http.get("espn", f"{CORE}/{cfg['core']}/seasons/{cfg['season']}/powerindex", dict(limit=200))
    key, out = ("bpi", {}) if league == "nba" else ("fpi", {})
    for i in j.get("items", []):
        tid = re.search(r"/teams/(\d+)", i["team"]["$ref"]).group(1)
        v = next((s.get("value") for s in (i.get("stats") or i.get("predictives") or []) if s["name"] == key), None)
        if v is not None:
            out[tid] = v
    return out


def live_wp(league: str, game_id: str) -> float | None:
    j = http.get("espn", f"{SITE}/{config.LEAGUES[league]['path']}/summary", dict(event=game_id), tries=2)
    w = j.get("winprobability") or []
    return w[-1].get("homeWinPercentage") if w else None
