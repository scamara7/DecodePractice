"""Combos: how legs in one game move together, and what a combo is really worth.

Each leg is an event on a bell curve. Legs in the same game share correlated curves, with the
correlations measured from real box scores. A combo's fair chance is the chance they all land
together, which can be well above or below what you get by multiplying the legs.

    python -m edge.combo        # measures the correlations; edge.links then splits the NBA ones by role and tests them
"""
import json
import math
import re
import time
from functools import lru_cache
from itertools import combinations
from statistics import NormalDist

import numpy as np

from . import config

N, STATS = NormalDist(), ("PTS", "REB", "AST", "3PT")
FILE, ROLE_FILE = config.DATA / "correlations.json", config.DATA / "links.json"               # the second comes from edge.links


# ---------------------------------------------------------------- pricing


def pair(kind: str, s: str, ra: str, t: str, rb: str) -> str:
    """The name of the link between two players' stats, the same whichever way round they come."""
    (s, ra), (t, rb) = sorted(((s, ra), (t, rb)), key=lambda v: (STATS.index(v[0]), v[1]))
    return f"{kind}|{s}|{t}|{ra}|{rb}"


def plain(name: str) -> str:
    """A link's name without the players' roles."""
    p = name.split("|")
    return "|".join(p[:2] if p[0] in ("total", "team wins", "team margin") else p[:3])


def key(a: dict, b: dict) -> tuple[str, float] | None:
    """Which measured correlation links two legs, and its sign. A leg is dict(var, home, stat, player, role)."""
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
        role = f"|{s['role']}" if s.get("role") else ""
        if o["var"] == "total":
            return f"total|{s['stat']}{role}", 1.0
        return f"{'team wins' if o.get('win') else 'team margin'}|{s['stat']}{role}", 1.0 if s["home"] == o["home"] else -1.0
    x, y = sorted((a["stat"], b["stat"]), key=STATS.index)
    if a["player"] == b["player"]:
        return ("same", 1.0) if x == y else (f"same player|{x}|{y}" + (f"|{a['role']}" if a.get("role") else ""), 1.0)
    kind = "teammates" if a["home"] == b["home"] else "opponents"
    return pair(kind, a["stat"], a["role"], b["stat"], b["role"]) if a.get("role") and b.get("role") else f"{kind}|{x}|{y}", 1.0


def strength(name: str, table: dict) -> float:
    """The measured link, or the all-players figure when this kind of player or bet hasn't been measured."""
    if name == "same":
        return 1.0
    if name not in table:
        name = plain(name).replace("team wins", "team margin")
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


def _draw(n: int, draws: int, seed: int) -> np.ndarray:
    z = np.random.default_rng(seed).standard_normal((draws // 2, n))
    return np.concatenate([z, -z])


_normals = lru_cache(4)(_draw)
_ANGLES = (np.arange(400) + .5) / 400


def pair_up(p: float, q: float, r: float) -> float:
    """Exact chance of two linked legs: multiply them, then add what the link is worth."""
    if abs(r) > 1 - 1e-9:
        return min(p, q) if r > 0 else max(0.0, p + q - 1)
    a, b, t = N.inv_cdf(p), N.inv_cdf(q), _ANGLES * np.arcsin(r)
    link = np.exp(-(a * a + b * b - 2 * a * b * np.sin(t)) / (2 * np.cos(t) ** 2)).mean() * np.arcsin(r) / (2 * np.pi)
    return float(np.clip(p * q + link, max(0.0, p + q - 1), min(p, q)))


def joint(probs: list[float], corr: np.ndarray, draws: int = 200_000) -> float:
    """Chance every leg lands. Exact for two legs or when nothing is linked, simulated otherwise."""
    n, probs = len(probs), [min(max(p, 1e-6), 1 - 1e-6) for p in probs]
    if np.allclose(corr, np.eye(n)):
        return float(np.prod(probs))
    if n == 2:
        return pair_up(*probs, float(np.clip(corr[0, 1], -1, 1)))
    w, v = np.linalg.eigh(corr)
    a = v * np.sqrt(np.clip(w, 0, None))                      # measured pieces may not fit together perfectly; use the nearest that do
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    cut = np.array([N.inv_cdf(p) for p in probs])
    land = lambda z: float((z @ a.T < cut).all(1).mean())
    p = land(_normals(n, draws, 11))
    if p < .03 and draws >= 200_000:                          # a long shot lands too rarely for one batch to settle
        p = float(np.mean([p] + [land(_draw(n, draws, s)) for s in range(12, 16)]))
    return p


@lru_cache(4)
def links(league: str) -> dict:
    """Every measured correlation: this season's for everybody, plus thirteen NBA seasons of how it differs by a player's role."""
    out = dict(json.loads(FILE.read_text())[league]["table"]) if FILE.exists() else {}
    if league == "nba" and ROLE_FILE.exists():
        out.update(json.loads(ROLE_FILE.read_text())["table"])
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
    """The worst odds you can take and still have the EV you want, rounded so that they really clear it."""
    pays = (1 + ev) / p
    up = lambda v: math.ceil(v - 1e-9)
    return dict(pays=up(pays * 100) / 100, american=up((pays - 1) * 100 if pays >= 2 else -100 / (pays - 1)))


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
    out = {g["id"]: dict(id=g["id"], day=g["day"], margin_z=float(a), total_z=float(b), fav=float(-np.sign(dk[g["id"]]["spread"])), players=[])
           for g, a, b in zip(gs, m, t)}
    if league == "nba":
        box = json.loads((config.CACHE / "nba_box.json").read_text())
        for st in STATS:
            rows = [(b, r) for b in box for r in b["rows"] if r[2] == st]
            z = _rank_normal([(r[5] - r[3]) / r[3] ** .5 for _, r in rows])
            for (b, r), v in zip(rows, z):
                g = out.setdefault(b["id"], dict(id=b["id"], day=b["day"], margin_z=None, total_z=None, fav=0.0, players=[]))
                g["players"].append((r[0], r[1], st, float(v)))
    return sorted(out.values(), key=lambda g: g["day"])


def run() -> dict:
    return dict(generated=time.strftime("%Y-%m-%d"), **{lg: dict(games=len(g), table=measure(g)) for lg in ("nba", "cfb") for g in [load(lg)]})


if __name__ == "__main__":
    r = run()
    FILE.write_text(json.dumps(r, indent=1))
    for lg in ("nba", "cfb"):
        print(lg, r[lg]["games"])
        for k, v in sorted(r[lg]["table"].items(), key=lambda x: -abs(x[1]["r"])):
            print(f"  {k:28s} {v['raw']:+.3f} ±{v['se']:.3f} -> {v['r']:+.3f}  n={v['n']}")
