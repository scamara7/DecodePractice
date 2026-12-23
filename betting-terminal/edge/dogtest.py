"""Does it pay to buy an underdog together with its clear best player? Five seasons of NBA games.

    python -m edge.dogtest      # needs edge.dogdata, edge.combodata and edge.backtest nba to have run first

Everything a bet uses is known before tip-off: the closing odds, and a scoring projection built
only from the player's earlier games.
"""
import json
import time
from statistics import NormalDist

import numpy as np

from . import combo, config, dogdata, espn
from .combo import _rank_normal
from .pricing import american, devig, unit_fee

FILE = config.DATA / "backtest_dogs.json"
N = NormalDist()
CLEAR = 4.0                     # projected points ahead of the next teammate that make someone the clear best player
KEEP, PRIOR = 0.5 ** (1 / 15), 8.0   # a game counts half as much after 15 more; last season is worth 8 games
STATS = ("PTS", "REB", "AST", "3PT")


def load() -> list[dict]:
    """One row per team per game: its price, the result, and its players ranked by projected points."""
    logs, lines = json.loads(dogdata.LOGS.read_text()), json.loads(dogdata.ODDS.read_text())
    kx = json.loads(dogdata.KX.read_text()) if dogdata.KX.exists() else {}
    rows, last = [], {}
    for s in dogdata.SEASONS:
        games = [g for g in espn.season_games("nba", s) if g["done"] and lines.get(g["id"]) and g["home"]["score"] is not None]
        at = {g["id"]: g["start"] for g in games}
        who: dict = {}
        ends = {}
        for pid, (name, played) in logs[str(s)].items():
            played = sorted((r for r in played if r[0] in at and r[2] > 0), key=lambda r: at[r[0]])
            base = last.get(pid)
            w, tot = (PRIOR, PRIOR * base) if base is not None else (0.0, np.zeros(5))
            for r in played:
                now = np.array([r[3], r[4], r[5], r[6], r[2]])                # points, rebounds, assists, threes, minutes
                if w >= 4:                                                    # enough history to know the player
                    who.setdefault((r[0], r[1]), []).append((tot / w, now, pid, name))
                w, tot = w * KEEP + 1, tot * KEEP + now
            if w:
                ends[pid] = tot / w
        last = {**last, **ends}
        for g in games:
            book, mh, ma, spread, total = lines[g["id"]]
            ih, ia, diff = american(mh), american(ma), g["home"]["score"] - g["away"]["score"]
            if not ih or not ia or not 1.0 < ih + ia < 1.12:                  # a broken pair of prices
                continue
            ph = devig(ih, ia)
            for home in (True, False):
                q = kx.get(g["id"])
                ps = sorted(who.get((g["id"], home), []), key=lambda x: -x[0][0])
                rows.append(dict(id=g["id"], season=s, day=g["day"], home=home, team=g["home" if home else "away"]["abbr"], p=ph if home else 1 - ph,
                                 pays=1 / (ih if home else ia), spread=None if spread is None else spread if home else -spread, total=total,
                                 margin=diff if home else -diff, won=(diff > 0) == home, ask=None if not q else q[1] if home else round(1 - q[0], 4),
                                 mid=None if not q else (q[0] + q[1]) / 2 if home else 1 - (q[0] + q[1]) / 2, players=ps,
                                 gap=ps[0][0][0] - ps[1][0][0] if len(ps) > 1 else None))
    return rows


def surprise(rows: list[dict]):
    """Adds bell-curve surprises: the team's margin against the spread, and each player's stats against his projection."""
    m = [r for r in rows if r["spread"] is not None]
    for r, z in zip(m, _rank_normal([r["margin"] + r["spread"] for r in m])):
        r["mz"] = float(z)
    P = [(r, k, x) for r in rows for k, x in enumerate(r["players"])]
    for r in rows:
        r["z"] = [dict() for _ in r["players"]]
    for j, st in enumerate(STATS):
        for (r, k, _), z in zip(P, _rank_normal([(x[1][j] - x[0][j]) / max(x[0][j], .5) ** .5 for *_, x in P])):
            r["z"][k][st] = float(z)


def link(pairs) -> dict:
    """Correlation and its error, counting each game once."""
    a = np.array(pairs, float)
    if len(a) < 50:
        return dict(n=len(a))
    x, y = a[:, 0] - a[:, 0].mean(), a[:, 1] - a[:, 1].mean()
    r = float((x * y).sum() / np.sqrt((x * x).sum() * (y * y).sum()))
    return dict(r=round(r, 4), se=round(float((1 - r * r) / np.sqrt(len(a))), 4), n=len(a))


def ret(rows, cost, hit, by=lambda r: r["id"]) -> dict:
    """Profit per dollar at equal stakes, with a 90% range from resampling games."""
    if not rows:
        return dict(n=0)
    g: dict = {}
    for r in rows:
        g.setdefault(by(r), []).append(hit(r) / cost(r) - 1)
    tot, cnt = np.array([sum(v) for v in g.values()]), np.array([len(v) for v in g.values()])
    i = np.random.default_rng(5).integers(0, len(tot), (2000, len(tot)))
    b = tot[i].sum(1) / cnt[i].sum(1)
    return dict(n=len(rows), hit=round(float(np.mean([hit(r) for r in rows])), 4), cost=round(float(np.mean([cost(r) for r in rows])), 4),
                ret=round(float(tot.sum() / cnt.sum()), 4), lo=round(float(np.percentile(b, 5)), 4), hi=round(float(np.percentile(b, 95)), 4))


# ---------------------------------------------------------------- how hard each kind of player leans on winning

_x, _w = np.polynomial.legendre.leggauss(12)
_cdf = np.vectorize(N.cdf)
_inv = np.vectorize(N.inv_cdf)


def both_over(a, b, r):
    """Chance two bell curves with correlation r both land above a and b."""
    t, w = (_x + 1) / 2 * r, _w / 2 * r
    a_, b_ = a[:, None], b[:, None]
    f = np.exp(-(a_ * a_ - 2 * t * a_ * b_ + b_ * b_) / (2 * (1 - t * t))) / (2 * np.pi * np.sqrt(1 - t * t))
    return _cdf(-a) * _cdf(-b) + (f * w).sum(1)


def fit(event, p, z, cuts=(0.0, 0.5, 1.0)) -> dict:
    """The correlation that best explains how often the event and the over happened together, at three strikes."""
    event, z = np.asarray(event, bool), np.asarray(z)
    a = -_inv(np.clip(p, .02, .98))
    pe, grid, ll = _cdf(-a), np.linspace(-.25, .55, 17), np.zeros(17)
    for c in cuts:
        o = z > c
        b, q = np.full(len(z), -N.inv_cdf(float(o.mean()))), float(o.mean())
        for i, r in enumerate(grid):
            j = both_over(a, b, r)
            pr = np.where(event, np.where(o, j, pe - j), np.where(o, q - j, 1 - pe - q + j))
            ll[i] += np.log(np.clip(pr, 1e-9, 1)).sum() / len(cuts)
    k = int(np.clip(ll.argmax(), 1, len(grid) - 2))
    h, d1, d2 = grid[1] - grid[0], (ll[k + 1] - ll[k - 1]) / 2, ll[k + 1] - 2 * ll[k] + ll[k - 1]
    r, se = float(grid[k] - h * d1 / d2), float(h / np.sqrt(-d2))
    return dict(r=round(r ** 3 / (r * r + se * se), 4), raw=round(r, 4), se=round(se, 4), n=len(z))      # noisy ones shrink toward zero


def pairs(rows, role, stat):
    """(won?, chance, covered?, surprise) for every player with this role."""
    side, tier = role.split()
    ks = dict(zip("123", ([0], [1, 2], range(3, 9))))[tier]
    out = [(r["won"], r["p"], r["mz"] > 0, r["z"][k][stat]) for r in rows if (r["p"] < .5) == (side == "dog") for k in ks if k < len(r["z"])]
    if len(out) > 9000:                              # plenty; more only costs time
        out = [out[i] for i in np.random.default_rng(1).choice(len(out), 9000, replace=False)]
    return map(np.array, zip(*out))


ROLES = tuple(f"{s} {t}" for s in ("dog", "fav") for t in "123")


def links(rows, stats=STATS) -> dict:
    rows, out = [r for r in rows if "mz" in r], {}
    for st in stats:
        for role in ROLES:
            won, p, covered, z = pairs(rows, role, st)
            out[f"team wins|{st}|{role}"] = fit(won, p, z)
            out[f"team margin|{st}|{role}"] = fit(covered, np.full(len(z), .5), z)
    return out


# ---------------------------------------------------------------- checks on real results


def check(rows, late=dogdata.NOW - 1) -> list[dict]:
    """Links learned from the earlier seasons, tried on the later ones: how often did "team wins + his over" really land?"""
    rows = [r for r in rows if "mz" in r and r["gap"] is not None]
    tb, flat = links([r for r in rows if r["season"] < late], ("PTS",)), json.loads(combo.FILE.read_text())["nba"]["table"]["team margin|PTS"]["r"]
    out = []
    for name, side in (("Underdog + its clear best player", True), ("Favorite + its clear best player", False)):
        s = [r for r in rows if r["season"] >= late and (r["p"] < .5) == side and r["gap"] >= CLEAR]
        a = -_inv(np.clip([r["p"] for r in s], .02, .98))
        new = tb[f"team wins|PTS|{'dog' if side else 'fav'} 1"]["r"]
        for c in (0.0, 0.5, 1.0):
            o = np.array([r["z"][0]["PTS"] > c for r in s])
            hit, b = o & np.array([r["won"] for r in s]), np.full(len(s), -N.inv_cdf(float(o.mean())))
            m = lambda r: round(float(both_over(a, b, r).mean()), 4)
            out.append(dict(name=name, over=round(float(o.mean()), 3), n=len(s), alone=m(0.0), old=m(flat), ours=m(new), hit=round(float(hit.mean()), 4),
                            se=round(float(hit.std() / len(s) ** .5), 4)))
    return out


def moneylines(rows) -> list[dict]:
    """Buying every underdog at the sportsbook's closing price, then at Kalshi's ask plus its fee."""
    dogs, won = [r for r in rows if r["p"] < .5 and r["gap"] is not None], lambda r: float(r["won"])
    book, ask = lambda r: 1 / r["pays"], lambda r: r["ask"] + unit_fee(r["ask"])
    k = [r for r in dogs if r["ask"] and r["ask"] < .97]
    band = lambda lo, hi: [r for r in dogs if lo <= r["p"] < hi]
    return [dict(name="Every underdog, sportsbook close", **ret(dogs, book, won)),
            dict(name="Underdogs with a clear best player", **ret([r for r in dogs if r["gap"] >= CLEAR], book, won)),
            dict(name="Under 15% to win", **ret(band(0, .15), book, won)), dict(name="15% to 35%", **ret(band(.15, .35), book, won)),
            dict(name="35% to 50%", **ret(band(.35, .5), book, won)),
            dict(name="Every underdog, Kalshi close", **ret(k, ask, won)),
            dict(name="Kalshi, with a clear best player", **ret([r for r in k if r["gap"] >= CLEAR], ask, won))]


def priced(rows) -> list[dict]:
    """Every clear best player's points market on Kalshi, at its last pregame price, joined to his game."""
    by, out = {(r["id"], r["home"]): r for r in rows}, []
    for t, (gid, home, who, strike, proj, gap, bid, ask, over) in json.loads(dogdata.STARS.read_text()).items():
        r = by.get((gid, home))
        if r and .05 < (bid + ask) / 2 < .95:
            out.append(dict(id=gid, season=r["season"], day=r["day"], dog=r["p"] < .5, p=r["mid"] or r["p"], won=r["won"], pays=r["pays"], ml=r["ask"],
                            who=who, strike=strike, gap=gap, bid=bid, ask=ask, mid=(bid + ask) / 2, over=float(over)))
    return out


def stars(P) -> list[dict]:
    over, under = lambda r: r["ask"] + unit_fee(r["ask"]), lambda r: 1 - r["bid"] + unit_fee(r["bid"])
    out = []
    for name, dog in (("Underdog's", True), ("Favorite's", False)):
        s = [r for r in P if r["dog"] == dog]
        for side, cost, hit in (("over", over, lambda r: r["over"]), ("under", under, lambda r: 1 - r["over"])):
            out.append(dict(name=f"{name} best player, {side}", priced=round(float(np.mean([r["mid"] if side == "over" else 1 - r["mid"] for r in s])), 4),
                            **ret(s, cost, hit)))
    return out


def together(P, table) -> list[dict]:
    """The play itself at real prices: what we'd have said, what multiplying says, and how often both happened."""
    out = []
    for name, dog in (("Underdog wins + best player over", True), ("Favorite wins + best player over", False)):
        s = [r for r in P if r["dog"] == dog]
        a, b = -_inv(np.clip([r["p"] for r in s], .02, .98)), -_inv([r["mid"] for r in s])
        ours, both = both_over(a, b, table[f"team wins|PTS|{'dog' if dog else 'fav'} 1"]["r"]), np.array([r["won"] and r["over"] for r in s], float)
        g: dict = {}
        for r, x, y in zip(s, both, ours):
            g.setdefault(r["id"], []).append((x, y))
        k = [np.array(v).sum(0).tolist() + [len(v)] for v in g.values()]
        i = np.random.default_rng(7).integers(0, len(k), (2000, len(k)))
        k = np.array(k)
        bs = k[i, 0].sum(1) / k[i, 1].sum(1)
        alone = np.array([r["p"] * r["mid"] for r in s])
        # what you'd get back per dollar at the odds a seller asks if he multiplies the two prices after their fees
        cost = np.array([(1 / r["pays"]) * (r["ask"] + unit_fee(r["ask"])) for r in s])
        out.append(dict(name=name, n=len(s), games=len(k), alone=round(float(alone.mean()), 4), ours=round(float(ours.mean()), 4), hit=round(float(both.mean()), 4),
                        ratio=round(float(both.sum() / ours.sum()), 3), lo=round(float(np.percentile(bs, 5)), 3), hi=round(float(np.percentile(bs, 95)), 3),
                        multiplied=round(float((both / cost).mean() - 1), 4)))
    return out


def run() -> dict:
    rows = load()
    surprise(rows)
    table, P = links(rows), priced(rows)
    return dict(generated=time.strftime("%Y-%m-%d"), seasons=len(dogdata.SEASONS), games=len({r["id"] for r in rows}), clear=CLEAR, links=table, check=check(rows),
                moneyline=moneylines(rows), stars=stars(P), together=together(P, table), priced_from=min(r["day"] for r in P), players=len({(r["id"], r["who"]) for r in P}))


if __name__ == "__main__":
    r = run()
    FILE.write_text(json.dumps(r, indent=1))
    for k in ("check", "moneyline", "stars", "together"):
        print(k)
        for x in r[k]:
            print("  ", x)
