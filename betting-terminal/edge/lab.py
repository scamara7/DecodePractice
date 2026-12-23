"""The betting lab: real games, real prices and real results in tidy rows, and one honest way to score a theory.

    from edge import lab
    bets = [lab.bet(r["day"], r["id"], cost, won) for r in lab.board("nba") if ...]
    print(lab.score(bets))                 # overall, then the earlier part and the later part on their own

Rules every theory follows: decide using only what was known before the game, pay the ask plus the fee,
choose the rule on the earlier part, and believe it only if the later part agrees.
"""
import json
import re
import time
from functools import lru_cache

import numpy as np

from . import config, dogdata, dogtest, espn, props as _props
from .pricing import american, devig, unit_fee

SEASON = config.LEAGUES["nba"]["season"]          # named for the year it ends, so 2027 is the 2026-27 season
SPLIT = {"kalshi": 0.6, "seasons": SEASON - 1}    # Kalshi's board: first 60% of days, then the rest. Five-season data: before this season and last, then those two
HOURS = (24, 12, 6, 3, 1, 0)


# ---------------------------------------------------------------- scoring


def bet(day: str, game: str, cost: float, won: float, **more) -> dict:
    """cost: dollars paid, fee included, for a bet that returns $1 if it wins. won: 1, 0, or a part."""
    return dict(day=day, game=game, cost=float(cost), won=float(won), **more)


def buy(quote, side="yes") -> float | None:
    """What it costs to take a Kalshi quote [bid, ask] right now, fee included. None if nobody is offering."""
    if not quote:
        return None
    b, a = quote
    p = a if side == "yes" else 1 - b
    return p + unit_fee(p) if 0 < b < a < 1 and .01 <= p <= .99 else None


def _roi(rows, draws=4000, seed=5) -> dict:
    if not rows:
        return dict(n=0)
    g: dict = {}
    for r in rows:
        g.setdefault(r["game"], []).append(r["won"] / r["cost"] - 1)
    tot, cnt = np.array([sum(v) for v in g.values()]), np.array([len(v) for v in g.values()])
    i = np.random.default_rng(seed).integers(0, len(tot), (draws, len(tot)))
    b = tot[i].sum(1) / cnt[i].sum(1)
    mean = float(tot.sum() / cnt.sum())
    return dict(n=len(rows), games=len(g), hit=round(float(np.mean([r["won"] for r in rows])), 4), cost=round(float(np.mean([r["cost"] for r in rows])), 4),
                roi=round(mean, 4), lo=round(float(np.percentile(b, 5)), 4), hi=round(float(np.percentile(b, 95)), 4),
                p=round(float(((b - mean) >= mean).mean()), 4))      # chance of a return this good if the bet were truly break-even


def score(rows, by="kalshi") -> dict:
    """Equal stakes. 90% ranges come from resampling whole games, so bets on one game don't pretend to be independent."""
    if not rows:
        return dict(all=dict(n=0), early=dict(n=0), late=dict(n=0))
    cut = cutoff(by)
    return dict(all=_roi(rows), early=_roi([r for r in rows if r["day"] < cut]), late=_roi([r for r in rows if r["day"] >= cut]), cut=cut)


@lru_cache(8)
def cutoff(by="kalshi") -> str:
    """The first day of the later part, which a theory may only be checked on once. A date works too: score(bets, "2026-10-20")."""
    if by == "seasons":
        return min(g["day"] for g in games() if g["season"] == SPLIT["seasons"])
    if by == "cfb":
        return min(g["day"] for g in cfb() if g["season"] == config.LEAGUES["cfb"]["season"])
    if by not in ("kalshi", "cfb-kalshi"):
        return by
    days = sorted(day for _, day in {(r["id"], r["day"]) for r in board("cfb" if by == "cfb-kalshi" else "nba")})      # one entry per game
    return days[int(len(days) * SPLIT["kalshi"])]


# ---------------------------------------------------------------- games


@lru_cache(1)
def games() -> list[dict]:
    """Every NBA game of five seasons with its closing line, rest, and how each team came in."""
    lines, kx = json.loads(dogdata.ODDS.read_text()), json.loads(dogdata.KX.read_text())
    out = []
    for s in dogdata.SEASONS:
        past: dict = {}
        for g in espn.season_games("nba", s):
            v = lines.get(g["id"])
            if not g["done"] or not v or g["home"]["score"] is None:
                continue
            book, mh, ma, spread, total = v
            ih, ia = american(mh), american(ma)
            if not ih or not ia or not 1.0 < ih + ia < 1.12:
                continue
            m = g["home"]["score"] - g["away"]["score"]
            q = kx.get(g["id"])
            r = dict(id=g["id"], season=s, day=g["day"], start=g["start"], playoffs=g["season_type"] != 2, neutral=g["neutral"], notes=g["notes"], home=g["home"]["abbr"],
                     away=g["away"]["abbr"], hs=g["home"]["score"], as_=g["away"]["score"], margin=m, points=g["home"]["score"] + g["away"]["score"], p=devig(ih, ia),
                     pays_home=1 / ih, pays_away=1 / ia, spread=spread, total=total, book=book, bid=q[0] if q else None, ask=q[1] if q else None)
            for side, sign in (("home", 1), ("away", -1)):
                h = past.setdefault(r[side], [])
                rest = (g["start"] - h[-1]["start"]) / 86400 if h else None
                r[f"{side}_rest"] = None if rest is None else round(rest)
                r[f"{side}_in4"] = sum(g["start"] - x["start"] < 3.6 * 86400 for x in h[-3:]) + 1        # games in four nights, counting this one
                r[f"{side}_last"] = h[-1]["m"] if h else None                                           # margin of the game before
                k = 0
                for x in reversed(h):
                    if (x["m"] > 0) != (h[-1]["m"] > 0):
                        break
                    k += 1
                r[f"{side}_streak"] = 0 if not h else k if h[-1]["m"] > 0 else -k
                r[f"{side}_wins"], r[f"{side}_played"] = sum(x["m"] > 0 for x in h), len(h)
            for side, sign in (("home", 1), ("away", -1)):
                past[r[side]].append(dict(start=g["start"], m=m * sign, opp=r["away" if side == "home" else "home"], home=side == "home"))
            out.append(r)
    return out


@lru_cache(1)
def players() -> list[dict]:
    """Every rotation player's games over five seasons: what he did, and what his earlier games said to expect."""
    by, out = {g["id"]: g for g in games()}, []
    for r in dogtest.load():
        g = by.get(r["id"])
        if not g:
            continue
        for k, (proj, did, pid, name) in enumerate(r["players"]):
            out.append(dict(id=r["id"], season=r["season"], day=r["day"], home=r["home"], team=r["team"], opp=g["away" if r["home"] else "home"], pid=pid, name=name, rank=k + 1,
                            gap=r["gap"] if k == 0 else None, win=r["p"], won=r["won"], margin=r["margin"], spread=r["spread"], total=g["total"], points=g["points"],
                            **{s: float(v) for s, v in zip(("PTS", "REB", "AST", "3PT", "MIN"), did)}, proj={s: round(float(v), 2) for s, v in zip(("PTS", "REB", "AST", "3PT", "MIN"), proj)}))
    return out


@lru_cache(1)
def cfb() -> list[dict]:
    """Two seasons of college football against DraftKings' closing line."""
    dk, out = json.loads((config.CACHE / "dk_cfb.json").read_text()), []
    for s in (config.LEAGUES["cfb"]["season"] - 1, config.LEAGUES["cfb"]["season"]):
        for g in espn.season_games("cfb", s):
            v = dk.get(g["id"])
            if g["done"] and v and g["home"]["score"] is not None:
                out.append(dict(id=g["id"], season=s, day=g["day"], start=g["start"], neutral=g["neutral"], post=g["season_type"] == 3, notes=g["notes"], home=g["home"]["name"],
                                away=g["away"]["name"], home_rank=g["home"]["rank"], away_rank=g["away"]["rank"], hs=g["home"]["score"], as_=g["away"]["score"],
                                margin=g["home"]["score"] - g["away"]["score"], points=g["home"]["score"] + g["away"]["score"], p=v["p"], spread=v.get("spread"), total=v.get("total")))
    return out


# ---------------------------------------------------------------- Kalshi


@lru_cache(1)
def _people() -> dict[str, str]:
    """Player name as Kalshi writes it, to his ESPN id."""
    out = {v: k for k, v in json.loads((config.CACHE / "nba_names.json").read_text()).items()}
    for pid, (name, _) in json.loads(dogdata.LOGS.read_text())[str(SEASON)].items():
        out[_props.who(name)] = pid
    return out


@lru_cache(2)
def board(lg="nba") -> list[dict]:
    """Every Kalshi market on this season's games since early November: quotes [bid, ask] at 24, 12, 6, 3, 1 and 0 hours
    before the start, the lowest ask and highest bid in the last six hours, and whether YES paid."""
    f, by = config.CACHE / f"board_{lg}.json", {g["id"]: g for g in espn.season_games(lg, config.LEAGUES[lg]["season"])}
    out = []
    for t, (gid, series, strike, label, won, quotes, low, high, vol) in json.loads(f.read_text()).items():
        g, kind = by[gid], re.sub(r"^KX(NBA|NCAAF)", "", series)
        r = dict(ticker=t, id=gid, day=g["day"], kind=kind, strike=strike, label=label, won=won, q=dict(zip(HOURS, quotes)), low=low, high=high, vol=vol, home=None, pid=None, name=None)
        tail = t.split("-", 2)[2] if t.count("-") >= 2 else ""
        if lg == "nba" and kind in ("GAME", "SPREAD", "TEAMTOTAL", "PTS", "REB", "AST", "3PT", "PRA"):
            r["home"] = tail[:3] == g["home"]["abbr"]
        elif kind in ("GAME", "SPREAD", "TEAMTOTAL"):
            from .names import norm
            r["home"] = norm(re.split(r" wins by| over | to ", label)[0]) == norm(g["home"]["name"])
        if kind in ("PTS", "REB", "AST", "3PT", "PRA"):
            r["name"] = label.split(":")[0]
            r["pid"] = _people().get(_props.who(r["name"]))
        out.append(r)
    return out


@lru_cache(1)
def lines() -> list[dict]:
    """DraftKings' closing prop lines this season with the vig out, and what the player did."""
    out = []
    for b in json.loads((config.CACHE / "nba_box.json").read_text()):
        out += [dict(id=b["id"], day=b["day"], pid=r[0], home=r[1], stat=r[2], line=r[3], over=r[4], did=r[5]) for r in b["rows"]]
    return out


@lru_cache(1)
def stars() -> list[dict]:
    """Kalshi's points markets on clear best players since last November, near what was projected, at the last pregame
    quote, joined to his team's result. `ml` = the ask on his team to win, `over` = he got there, `p` = his team's chance."""
    return dogtest.priced(dogtest.load())


@lru_cache(1)
def combos() -> list[dict]:
    """Real NBA combos people bought on Kalshi, all before their games started. `legs` = [ticker, side, price of that leg].
    Working out every fair price takes a minute, so it's kept on disk."""
    import pickle

    from . import combotest
    f, src = config.CACHE / "lab_combos.pkl", [config.CACHE / n for n in ("combos.json", "combo_legs.json", "combo_first.json")]
    if f.exists() and f.stat().st_mtime > max(x.stat().st_mtime for x in src):
        return pickle.loads(f.read_bytes())
    px = json.loads(src[1].read_text())
    raw = {c["t"]: c for c in json.loads(src[0].read_text())}
    out = []
    for r in combotest.load():
        c = raw[r["t"]]
        legs = []
        for t, side in c["legs"]:
            b, a = px[f"{c['hour']}|{t}"]
            legs.append([t, side, round((b + a) / 2 if side == "yes" else 1 - (b + a) / 2, 4)])
        out.append(dict(r, day=time.strftime("%Y-%m-%d", time.gmtime(c["hour"] - 6 * 3600)), hour=c["hour"], legs=legs))
    f.write_bytes(pickle.dumps(out))
    return out
