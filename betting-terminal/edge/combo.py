"""Combos: how legs in one game move together, and what a combo is really worth.

Each leg is an event on a bell curve. Legs in the same game share correlated curves, with the
correlations measured from real box scores. A combo's fair chance is the chance they all land
together, which can be well above or below what you get by multiplying the legs.

    python -m edge.combo        # measures the correlations and tests them on later games
"""
import json
import re
import sys
import time
from functools import lru_cache
from itertools import combinations
from statistics import NormalDist

import numpy as np

from . import config
from .pricing import logit, unit_fee

N, STATS = NormalDist(), ("PTS", "REB", "AST", "3PT")
FILE, ROLE_FILE = config.DATA / "correlations.json", config.DATA / "backtest_dogs.json"      # the second comes from edge.dogtest


# ---------------------------------------------------------------- pricing


def key(a: dict, b: dict) -> tuple[str, float] | None:
    """Which measured correlation links two legs, and its sign. A leg is dict(var, home, stat, player)."""
    if a["game"] != b["game"]:
        return None
    va, vb = a["var"], b["var"]
    if va == vb == "margin":
        return "same", 1.0 if a["home"] == b["home"] else -1.0
    if va == vb == "total":
        return "same", 1.0
    if {va, vb} == {"margin", "total"}:                       # signed toward the favourite, whichever leg it is
        m = a if va == "margin" else b
        return "favorite|total", m.get("fav", 0.0) * (1 if m["home"] else -1)
    if "stat" in (va, vb) and va != vb:
        s, o = (a, b) if va == "stat" else (b, a)
        if o["var"] == "total":
            return f"total|{s['stat']}", 1.0
        name = f"{'team wins' if o.get('win') else 'team margin'}|{s['stat']}" + (f"|{s['role']}" if s.get("role") else "")
        return name, 1.0 if s["home"] == o["home"] else -1.0
    x, y = sorted((a["stat"], b["stat"]), key=STATS.index)
    if a["player"] == b["player"]:
        return ("same", 1.0) if x == y else (f"same player|{x}|{y}", 1.0)
    return f"{'teammates' if a['home'] == b['home'] else 'opponents'}|{x}|{y}", 1.0


def strength(name: str, table: dict) -> float:
    """The measured link, or the all-players figure when this kind of player or bet hasn't been measured."""
    if name == "same":
        return 1.0
    if name not in table and name.startswith("team "):
        name = "team margin|" + name.split("|")[1]
    return table.get(name, {}).get("r", 0.0)


def rank(points: dict[str, float], underdog: bool) -> dict[str, str]:
    """Each player's role, from the points he's expected to score: "dog 1" is the underdog's best player,
    2 is the next two, 3 is everyone else. How hard a player leans on his team winning depends on this."""
    order = sorted(points, key=lambda k: -points[k])
    return {k: f"{'dog' if underdog else 'fav'} {1 if i == 0 else 2 if i < 3 else 3}" for i, k in enumerate(order)}


def middle(strikes: list[tuple[float, float]]) -> float:
    """The points total a player is even money to pass, from the strike priced closest to 50%."""
    k, p = min(strikes, key=lambda x: abs(x[1] - .5))
    return k + N.inv_cdf(min(max(p, .02), .98)) * 1.66 * max(k, 4.0) ** .5


def matrix(legs: list[dict], table: dict) -> np.ndarray:
    """Correlations between legs, already flipped for legs that need the under."""
    n = len(legs)
    m = np.eye(n)
    for i, j in combinations(range(n), 2):
        k = key(legs[i], legs[j])
        if k:
            t = table.get(legs[i]["league"], {}) if "league" in legs[i] else table
            m[i, j] = m[j, i] = strength(k[0], t) * k[1] * (1 if legs[i]["over"] == legs[j]["over"] else -1)
    return m


@lru_cache(4)
def _normals(n: int, draws: int) -> np.ndarray:
    z = np.random.default_rng(11).standard_normal((draws // 2, n))
    return np.concatenate([z, -z])


def joint(probs: list[float], corr: np.ndarray, draws: int = 200_000) -> float:
    """Chance every leg lands. Exact when nothing is correlated, simulated otherwise."""
    n = len(probs)
    if np.allclose(corr, np.eye(n)):
        return float(np.prod(probs))
    w, v = np.linalg.eigh(corr)
    a = v * np.sqrt(np.clip(w, 0, None))                      # measured pieces may not fit together perfectly; use the nearest that do
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    cut = np.array([N.inv_cdf(min(max(p, 1e-6), 1 - 1e-6)) for p in probs])
    return float((_normals(n, draws) @ a.T < cut).all(1).mean())


@lru_cache(4)
def links(league: str) -> dict:
    """Every measured correlation: this season's, plus five seasons of how each kind of NBA player leans on his team winning."""
    out = dict(json.loads(FILE.read_text())[league]["table"]) if FILE.exists() else {}
    if league == "nba" and ROLE_FILE.exists():
        out.update(json.loads(ROLE_FILE.read_text())["links"])
    return out


def price(legs: list[dict], table: dict, draws: int = 200_000) -> dict:
    """Fair chance of the combo, against simply multiplying the legs."""
    alone = float(np.prod([x["p"] for x in legs]))
    p = joint([x["p"] for x in legs], matrix(legs, table), draws)
    return dict(p=p, alone=alone, lift=p / alone)


def leg(ticker: str, side: str, p_yes: float, fav: float = 0.0) -> dict | None:
    """Reads an NBA leg straight from its Kalshi ticker, e.g. KXNBAPTS-26DEC19PORCHA-PORJMORANT1-15."""
    m = re.match(r"KXNBA(GAME|SPREAD|TOTAL|PTS|REB|AST|3PT)-(\d\d[A-Z]{3}\d\d)([A-Z]{3})([A-Z]{3})-(.+)$", ticker)
    if not m:
        return None
    kind, day, away, home, rest = m.groups()
    out = dict(game=day + away + home, over=side == "yes", p=p_yes if side == "yes" else 1 - p_yes, ticker=ticker, side=side)
    if kind == "TOTAL":
        return dict(out, var="total")
    if kind in ("GAME", "SPREAD"):
        return dict(out, var="margin", home=rest[:3] == home, fav=fav, win=kind == "GAME")
    return dict(out, var="stat", stat=kind, home=rest[:3] == home, player=rest.rsplit("-", 1)[0])


def terms(p: float, ev: float = 0.15) -> dict:
    """The worst price you can take and still have the EV you want."""
    pays = (1 + ev) / p                                       # decimal odds a sportsbook has to offer
    lo, hi = 0.0, 1.0
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if m + unit_fee(m) < 1 / pays else (lo, m)
    return dict(pays=round(pays, 2), american=round((pays - 1) * 100) if pays >= 2 else round(-100 / (pays - 1)), kalshi=round(lo, 4))


# ---------------------------------------------------------------- measuring the correlations


def _rank_normal(x):
    """Turns any lopsided stat into a bell curve by rank, breaking ties at random."""
    x = np.asarray(x, float)
    o = np.lexsort((np.random.default_rng(2).random(len(x)), x))
    r = np.empty(len(x))
    r[o] = (np.arange(len(x)) + .5) / len(x)
    return np.array([N.inv_cdf(v) for v in r])


def measure(games: list[dict]) -> dict:
    """games: [dict(margin_z, fav, total_z, players=[(id, home, stat, z)])] to pooled correlations by kind of pair."""
    acc: dict[str, list] = {}
    for g in games:
        here: dict[str, list] = {}
        add = lambda k, x, y: here.setdefault(k, []).append((x * y, x * x, y * y))
        if g["margin_z"] is not None and g["fav"]:
            add("favorite|total", g["fav"] * g["margin_z"], g["total_z"])
        for pid, home, st, z in g["players"]:
            if g["margin_z"] is not None:
                add(f"total|{st}", g["total_z"], z)
                add(f"team margin|{st}", g["margin_z"] * (1 if home else -1), z)
        for (p1, h1, s1, z1), (p2, h2, s2, z2) in combinations(g["players"], 2):
            if STATS.index(s1) > STATS.index(s2):
                s1, z1, s2, z2 = s2, z2, s1, z1
            add(f"{'same player' if p1 == p2 else 'teammates' if h1 == h2 else 'opponents'}|{s1}|{s2}", z1, z2)
        for k, v in here.items():
            acc.setdefault(k, []).append(np.sum(v, axis=0).tolist() + [len(v)])
    out = {}
    for k, v in acc.items():
        v = np.array(v)
        xy, xx, yy, n = v.sum(0)
        r = xy / np.sqrt(xx * yy)
        # error from the spread between games, since pairs inside one game aren't independent
        se = float(np.sqrt(((v[:, 0] - r * np.sqrt(v[:, 1] * v[:, 2])) ** 2).sum()) / np.sqrt(xx * yy))
        out[k] = dict(r=round(float(r * r * r / (r * r + se * se)), 4), raw=round(float(r), 4), se=round(se, 4), n=int(n))   # shrink the noisy ones
    return out


def load(league: str) -> list[dict]:
    """Past games as bell-curve surprises against the closing lines."""
    from . import espn
    season, dk = config.LEAGUES[league]["season"], json.loads((config.CACHE / f"dk_{league}.json").read_text())
    gs = [g for s in (season - 1, season) for g in espn.season_games(league, s)
          if g["done"] and g["home"]["score"] is not None and (v := dk.get(g["id"])) and v.get("spread") is not None and v.get("total")]
    m = _rank_normal([g["home"]["score"] - g["away"]["score"] + dk[g["id"]]["spread"] for g in gs])
    t = _rank_normal([g["home"]["score"] + g["away"]["score"] - dk[g["id"]]["total"] for g in gs])
    out = {g["id"]: dict(id=g["id"], day=g["day"], margin_z=float(a), total_z=float(b), fav=float(-np.sign(dk[g["id"]]["spread"])), players=[], lines=[])
           for g, a, b in zip(gs, m, t)}
    if league == "nba":
        box = json.loads((config.CACHE / "nba_box.json").read_text())
        for st in STATS:
            rows = [(b, r) for b in box for r in b["rows"] if r[2] == st]
            z = _rank_normal([(r[5] - r[3]) / r[3] ** .5 for _, r in rows])
            for (b, r), v in zip(rows, z):
                g = out.setdefault(b["id"], dict(id=b["id"], day=b["day"], margin_z=None, total_z=None, fav=0.0, players=[], lines=[]))
                g["players"].append((r[0], r[1], st, float(v)))
                g["lines"].append(dict(var="stat", game=b["id"], player=r[0], home=r[1], stat=st, p=r[4], hit=r[5] > r[3]))
    return sorted(out.values(), key=lambda g: g["day"])


def check(games: list[dict], table: dict, per_game: int = 40) -> list[dict]:
    """On games the correlations never saw: how often random same-game combos hit, against both prices."""
    rng, rows = np.random.default_rng(4), []
    for g in games:
        legs = list(g["lines"])
        if g["margin_z"] is not None:
            legs += [dict(var="margin", game=g["id"], home=True, fav=g["fav"], p=.5, hit=g["margin_z"] > 0),
                     dict(var="total", game=g["id"], p=.5, hit=g["total_z"] > 0)]
        if len(legs) < 6:
            continue
        mine: dict = {}
        for x in legs:
            if x["var"] == "stat":
                mine.setdefault(x["player"], []).append(x)
        mine = [v for v in mine.values() if len(v) > 1]
        for k in range(per_game):                             # half at random, half from one player's stats, where the links are strong
            pool = mine[int(rng.integers(len(mine)))] if k % 2 and mine else legs
            pick = [pool[i] for i in rng.choice(len(pool), min(len(pool), int(rng.integers(2, 5))), replace=False)]
            flip = bool(rng.random() < .5)
            pick = [dict(x, over=(o := flip if k % 4 == 1 else bool(rng.random() < .5)), p=x["p"] if o else 1 - x["p"], hit=x["hit"] == o) for x in pick]
            r = price(pick, table, 20_000)
            rows.append((r["lift"], r["alone"], r["p"], all(x["hit"] for x in pick), g["id"]))
    lift = np.array([r[0] for r in rows])
    out = []
    for lo, hi in ((0, .7), (.7, .9), (.9, 1.1), (1.1, 1.4), (1.4, 9)):
        s = [r for r, x in zip(rows, lift) if lo <= x < hi]
        if len(s) > 30:
            by: dict = {}
            for r in s:
                by.setdefault(r[4], []).append(r[3] - r[2])
            se = float(np.sqrt(sum(np.sum(v) ** 2 for v in by.values())) / len(s))
            out.append(dict(lo=lo, hi=hi, n=len(s), alone=round(float(np.mean([r[1] for r in s])), 4), ours=round(float(np.mean([r[2] for r in s])), 4),
                            hit=round(float(np.mean([r[3] for r in s])), 4), se=round(se, 4)))
    return out


def run() -> dict:
    out = dict(generated=time.strftime("%Y-%m-%d"))
    for lg in ("nba", "cfb"):
        g = load(lg)
        res = dict(games=len(g), table=measure(g))
        if lg == "nba":
            withp = [x for x in g if x["players"]]
            cut = withp[int(len(withp) * .6)]["day"]
            res.update(player_games=len(withp), check=check([x for x in withp if x["day"] >= cut], measure([x for x in g if x["day"] < cut])),
                       check_from=cut)
        out[lg] = res
    return out


if __name__ == "__main__":
    r = run()
    FILE.write_text(json.dumps(r, indent=1))
    for lg in ("nba", "cfb"):
        print(lg, r[lg]["games"])
        for k, v in sorted(r[lg]["table"].items(), key=lambda x: -abs(x[1]["r"])):
            print(f"  {k:28s} {v['raw']:+.3f} ±{v['se']:.3f} -> {v['r']:+.3f}  n={v['n']}")
    for c in r["nba"]["check"]:
        print(c)
