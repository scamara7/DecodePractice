"""How strongly each kind of NBA player's numbers move with his team winning, the total, his teammates, the other side and each other.

    python -m edge.links        # writes data/links.json; needs edge.dogdata, edge.dogdata old, edge.combodata box and edge.backtest nba

A star's stats move together less than a bench player's, because his minutes hardly change from night to night. So every link is
measured by role: the underdog's or the favorite's best player (1), the next two scorers (2), everyone else (3).

Thirteen seasons say how the roles differ. There a player's bar is his own recent form, which doesn't know who sat out that night, and
missing news makes his stats look more linked than they are. DraftKings' lines do know, but only this season's are kept, too few to
split by role. So they set the level of each link, and the long history sets how the roles spread around it.
"""
import json
import time
from itertools import combinations, product
from statistics import NormalDist
from types import SimpleNamespace as Games

import numpy as np

from . import combo, config, dogdata, dogtest, espn, lab

FILE = config.DATA / "links.json"
N, STATS, SEATS = NormalDist(), combo.STATS, 9
TIERS = {"1": [0], "2": [1, 2], "3": list(range(3, SEATS))}
TIER = {k: t for t, ks in TIERS.items() for k in ks}
CUTS = (-.5, 0.0, .5, 1.0)                # overs that land about 69%, 50%, 31% and 16% of the time
EVEN = (0.0,) * len(CUTS)
GRID = np.linspace(-.5, .95, 146)
_x, _w = np.polynomial.legendre.leggauss(24)
_t = (_x + 1) / 2 * GRID[:, None]
_q = _w / 2 * GRID[:, None] / (2 * np.pi * np.sqrt(1 - _t * _t))


# ---------------------------------------------------------------- the games


def pack(rows) -> Games:
    """rows: [(season, home's chance, home margin, home margin against the spread, points against the total, home players, away players)],
    players best scorer first, each {stat: surprise}. Comes back from the underdog's side: z[game, 0 = underdog 1 = favorite, seat, stat]."""
    z = np.full((len(rows), 2, SEATS, len(STATS)), np.nan, np.float32)
    dog = np.array([r[1] < .5 for r in rows])
    for i, r in enumerate(rows):
        for home, who in ((True, r[5]), (False, r[6])):
            for k, p in enumerate(who[:SEATS]):
                z[i, int(home != dog[i]), k] = [p.get(s, np.nan) for s in STATS]
    p, m = np.array([r[1] for r in rows]), np.array([r[2] for r in rows], float)
    against = combo._rank_normal([r[3] for r in rows])
    return Games(season=np.array([r[0] for r in rows]), p=np.where(dog, p, 1 - p), won=np.where(dog, m > 0, m < 0), margin=np.where(dog, against, -against),
                 total=combo._rank_normal([r[4] for r in rows]), z=z)


def only(g: Games, keep) -> Games:
    return Games(**{k: v[keep] for k, v in vars(g).items()})


def history() -> Games:
    """Thirteen seasons. A player's bar is his own recent form."""
    def part():
        points = {g["id"]: g["points"] for g in lab.games()}
        return [dict(r, points=points[r["id"]]) for r in dogtest.load() if r["id"] in points and r["spread"] is not None and r["total"] and r["p"] != .5]
    with lab.older():
        teams = part()
    teams += part()
    dogtest.surprise(teams)
    away = {r["id"]: r for r in teams if not r["home"]}
    return pack([(r["season"], r["p"], r["margin"], r["margin"] + r["spread"], r["points"] - r["total"], r["z"], away[r["id"]]["z"]) for r in teams if r["home"] and r["id"] in away])


def market() -> Games:
    """This season, with DraftKings' own player lines as the bar."""
    s = config.LEAGUES["nba"]["season"]
    dk, games = json.loads((config.CACHE / "dk_nba.json").read_text()), {g["id"]: g for y in (s - 1, s) for g in espn.season_games("nba", y)}
    box = [b for b in json.loads((config.CACHE / "nba_box.json").read_text()) if (v := dk.get(b["id"])) and v.get("spread") is not None and v.get("total") and v["p"] != .5]
    z: dict = {}
    for st in STATS:
        rows = [(b["id"], r) for b in box for r in b["rows"] if r[2] == st]
        for (gid, r), v in zip(rows, combo._rank_normal([(r[5] - r[3]) / r[3] ** .5 for _, r in rows])):
            z.setdefault((gid, r[1]), {}).setdefault(r[0], {}).update({st: float(v), "line " + st: r[3]})
    squad = lambda gid, home: sorted((p for p in z.get((gid, home), {}).values() if "line PTS" in p), key=lambda p: -p["line PTS"])
    out = []
    for b in box:
        h, a, v = games[b["id"]]["home"]["score"], games[b["id"]]["away"]["score"], dk[b["id"]]
        out.append((s, v["p"], h - a, h - a + v["spread"], h + a - v["total"], squad(b["id"], True), squad(b["id"], False)))
    return pack(out)


# ---------------------------------------------------------------- the links


def fit(parts) -> dict:
    """The correlation that best explains how often two things happened together.
    parts: [(chance of the first, chance of the second, which times the first happened, which times the second did)]"""
    ll, n = np.zeros(len(GRID)), 0.0
    for p, q, u, v in parts:
        i, j = -N.inv_cdf(min(max(float(p), .01), .99)), -N.inv_cdf(min(max(float(q), .01), .99))
        both = p * q + (_q * np.exp(-(i * i - 2 * _t * i * j + j * j) / (2 * (1 - _t * _t)))).sum(1)
        n11 = (u & v).sum()
        n10, n01 = u.sum() - n11, v.sum() - n11
        for k, pr in ((n11, both), (n10, p - both), (n01, q - both), (len(u) - n11 - n10 - n01, 1 - p - q + both)):
            ll += k * np.log(np.clip(pr, 1e-9, 1)) / len(CUTS)
        n += len(u) / len(CUTS)
    k = int(np.clip(ll.argmax(), 1, len(GRID) - 2))
    h, d1, d2 = GRID[1] - GRID[0], (ll[k + 1] - ll[k - 1]) / 2, ll[k + 1] - 2 * ll[k] + ll[k - 1]
    return dict(r=float(GRID[k] - h * d1 / d2), se=float(h / np.sqrt(-d2)), n=round(n))


def overs(x, y, first=CUTS) -> list:
    return [((x > a).mean(), (y > b).mean(), x > a, y > b) for a, b in zip(first, CUTS)]


def wins(p, won, z) -> list:
    """Games are grouped by the team's chance, so a big underdog's rare wins aren't judged like a coin flip's."""
    at = np.searchsorted(np.quantile(p, np.linspace(0, 1, 25)[1:-1]), p, side="right")
    return [(p[s].mean(), (z > c).mean(), won[s], z[s] > c) for b in range(24) if (s := at == b).sum() > 5 for c in CUTS]


def measure(g: Games, least: int = 100) -> dict:
    """{link: dict(r, se, n)} by role, straight from one set of games."""
    out, two = {}, {}
    sides = [("dog", g.z[:, 0], g.p, g.won, g.margin), ("fav", g.z[:, 1], 1 - g.p, ~g.won, -g.margin)]
    for side, z, p, won, margin in sides:
        for t, seats in TIERS.items():
            role, who = f"{side} {t}", z[:, seats]
            game = np.repeat(np.arange(len(z)), len(seats))
            for a, s in enumerate(STATS):
                v = who[..., a].ravel()
                ok = ~np.isnan(v)
                v, i = v[ok], game[ok]
                if len(v) >= least:
                    out[f"total|{s}|{role}"] = fit(overs(g.total[i], v, EVEN))
                    out[f"team margin|{s}|{role}"] = fit(overs(margin[i], v, EVEN))
                    out[f"team wins|{s}|{role}"] = fit(wins(p[i], won[i], v))
            for (a, s), (b, u) in combinations(enumerate(STATS), 2):
                two[f"same player|{s}|{u}|{role}"] = [(who[..., a].ravel(), who[..., b].ravel())]
        for i, j in combinations(range(SEATS), 2):
            for (a, s), (b, u) in product(enumerate(STATS), repeat=2):
                two.setdefault(combo.pair("teammates", s, f"{side} {TIER[i]}", u, f"{side} {TIER[j]}"), []).append((z[:, i, a], z[:, j, b]))
    for i, j in product(range(SEATS), repeat=2):
        for (a, s), (b, u) in product(enumerate(STATS), repeat=2):
            two.setdefault(combo.pair("opponents", s, f"dog {TIER[i]}", u, f"fav {TIER[j]}"), []).append((g.z[:, 0, i, a], g.z[:, 1, j, b]))
    for k, v in two.items():
        x, y = (np.concatenate(c) for c in zip(*v))
        ok = ~(np.isnan(x) | np.isnan(y))
        if ok.sum() >= least:
            out[k] = fit(overs(x[ok], y[ok]))
    return out


def level(long: dict, short: dict) -> dict:
    """How far DraftKings' lines put each link from the long history, pooled over roles: {kind of link: (shift, its error)}."""
    acc: dict = {}
    for k, v in short.items():
        if k in long:
            acc.setdefault(combo.plain(k), []).append((v["r"] - long[k]["r"], 1 / (v["se"] ** 2 + long[k]["se"] ** 2)))
    out = {}
    for k, v in acc.items():
        d, w = np.array(v).T
        m, se = float((d * w).sum() / w.sum()), float(w.sum() ** -.5)
        out[k] = (m ** 3 / (m * m + se * se), se)                     # a shift no bigger than its error barely counts
    return out


def table(long: dict, short: dict | None = None) -> dict:
    by, out = level(long, short or {}), {}
    for k, v in long.items():
        r, (d, se) = v["r"], by.get(combo.plain(k), (0.0, 0.0))
        r = r ** 3 / (r * r + v["se"] ** 2)
        out[k] = dict(r=round(float(np.clip(r + d, -.95, .95)), 4), se=round((v["se"] ** 2 + se * se) ** .5, 4), n=v["n"])
    return out


# ---------------------------------------------------------------- does it hold up?

BUILDS = [("Favorite's star: points, rebounds and assists", 1, ("PTS", "REB", "AST")), ("Underdog's star: points, rebounds and assists", 0, ("PTS", "REB", "AST")),
          ("Favorite's star: points and threes", 1, ("PTS", "3PT")), ("Underdog's star: points and threes", 0, ("PTS", "3PT")),
          ("Underdog wins + its star's points", 0, ("win", "PTS")), ("Underdog wins + its star's points and rebounds", 0, ("win", "PTS", "REB")),
          ("Underdog wins + its top two scorers' points", 0, ("win", "PTS", "2 PTS")), ("Favorite wins + its star's points and rebounds", 1, ("win", "PTS", "REB")),
          ("Both stars' points", 0, ("PTS", "their PTS")), ("Both stars' points + the game goes over", 0, ("PTS", "their PTS", "over"))]


def check(g: Games, learned: dict, old: dict, bar: float = .5) -> list[dict]:
    """How often builds people really bet landed in games the links never saw, against multiplying, the links that ignore roles, and ours."""
    out = []
    for name, side, legs in BUILDS:
        hit, spec = [], []
        for x in legs:
            if x == "win":
                hit.append(g.won if side == 0 else ~g.won)
                spec.append(dict(game=1, var="margin", home=True, win=True, fav=1.0 if side else -1.0, over=True))
            elif x == "over":
                hit.append(g.total > 0)
                spec.append(dict(game=1, var="total", over=True))
            else:
                st, seat, s = x.split()[-1], int(x[0] == "2"), 1 - side if x.startswith("their") else side
                hit.append(np.where(np.isnan(g.z[:, s, seat, STATS.index(st)]), np.nan, g.z[:, s, seat, STATS.index(st)] > bar))
                spec.append(dict(game=1, var="stat", stat=st, home=s == side, player=f"{s}{seat}", role=f"{'fav' if s else 'dog'} {TIER[seat]}", over=True))
        h = np.array(hit, float)
        ok = ~np.isnan(h).any(0)
        h, p = h[:, ok], (g.p if side == 0 else 1 - g.p)[ok]
        rate, both = h.mean(1), h.all(0)
        at = np.searchsorted(np.quantile(p, np.linspace(0, 1, 9)[1:-1]), p, side="right") if "win" in legs else np.zeros(len(p), int)
        say = []
        for t in ({}, old, learned):
            m = combo.matrix(spec, t)
            say.append(sum((at == b).mean() * combo.joint([float(h[i, at == b].mean()) if x == "win" else float(rate[i]) for i, x in enumerate(legs)], m, 60_000) for b in set(at)))
        out.append(dict(name=name, n=int(ok.sum()), alone=round(say[0], 4), before=round(say[1], 4), ours=round(say[2], 4), hit=round(float(both.mean()), 4),
                        se=round(float(both.std() / len(both) ** .5), 4)))
    return out


def run() -> dict:
    g = history()
    flat = json.loads(combo.FILE.read_text())["nba"]["table"]                                              # one link for everybody, from this season alone
    first = min(dogdata.SEASONS)
    return dict(generated=time.strftime("%Y-%m-%d"), games=len(g.p), seasons=len(set(g.season.tolist())), table=table(measure(g), measure(market(), 100)),
                check=check(only(g, g.season >= first), table(measure(only(g, g.season < first))), flat), check_games=int((g.season >= first).sum()), learned=int((g.season < first).sum()))


if __name__ == "__main__":
    r = run()
    FILE.write_text(json.dumps(r, separators=(",", ":")))
    print(r["games"], "games,", r["seasons"], "seasons,", len(r["table"]), "links,", FILE.stat().st_size // 1024, "KB")
    print("learned on", r["learned"], "games, tried on the next", r["check_games"])
    for x in r["check"]:
        print(f"  {x['name']:50s} multiplied {x['alone']:.3f}  before {x['before']:.3f}  ours {x['ours']:.3f}  hit {x['hit']:.3f} ±{x['se']:.3f}")
