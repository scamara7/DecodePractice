"""Opponent-adjusted offence/defence ratings: time-decayed ridge regression on points scored."""
from dataclasses import dataclass

import numpy as np

from . import config


@dataclass
class Ratings:
    teams: dict[str, int]
    beta: np.ndarray        # [offence..., defence..., hca, b2b_offence, b2b_defence]
    base: float

    def _r(self, team, kind):
        i = self.teams.get(team, self.teams.get("OTHER"))
        return self.beta[i + (len(self.teams) if kind == "def" else 0)] if i is not None else 0.0

    def points(self, team, opp, site: float, b2b: bool, opp_b2b: bool) -> float:
        hca, bo, bd = self.beta[-3:]
        return self.base + self._r(team, "off") + self._r(opp, "def") + site * hca + b2b * bo + opp_b2b * bd

    def predict(self, home, away, neutral=False, hb=False, ab=False):
        """(expected home margin, expected total)"""
        s = 0.0 if neutral else 1.0
        h, a = self.points(home, away, s, hb, ab), self.points(away, home, -s, ab, hb)
        return h - a, h + a

    def net(self, team) -> float:
        return self._r(team, "off") - self._r(team, "def")


def flag_b2b(games: list[dict]) -> None:
    """Marks home_b2b/away_b2b in place: did the team also play the previous day?"""
    last = {}
    for g in games:
        for side in ("home", "away"):
            t = g[side]["id"]
            g[side + "_b2b"] = g["league"] == "nba" and 0 < g["start"] - last.get(t, 0) < 34 * 3600
            last[t] = g["start"]


def fbs_ids(games):
    """College teams with enough games in the data; everyone else (FCS opponents) is pooled."""
    n = {}
    for g in games:
        for s in ("home", "away"):
            n[g[s]["id"]] = n.get(g[s]["id"], 0) + 1
    return {t for t, c in n.items() if c >= 8}


def fit(games: list[dict], league: str, now: float, keep: set | None = None) -> Ratings | None:
    cfg = config.LEAGUES[league]
    games = [g for g in games if g["done"] and g["start"] < now and g["home"]["score"] is not None
             and g["away"]["score"] is not None]
    if len(games) < 40:
        return None
    name = lambda t: t if keep is None or t in keep else "OTHER"
    ids = {t: i for i, t in enumerate(sorted({name(g[s]["id"]) for g in games for s in ("home", "away")}))}
    n, m = len(ids), len(games)
    X, y, w = np.zeros((2 * m, 2 * n + 3)), np.zeros(2 * m), np.zeros(2 * m)
    for k, g in enumerate(games):
        h, a = ids[name(g["home"]["id"])], ids[name(g["away"]["id"])]
        s = 0.0 if g["neutral"] else 1.0
        hb, ab = g.get("home_b2b", False), g.get("away_b2b", False)
        for r, t, o, site, tb, ob, pts in ((2 * k, h, a, s, hb, ab, g["home"]["score"]),
                                           (2 * k + 1, a, h, -s, ab, hb, g["away"]["score"])):
            X[r, t] = X[r, n + o] = 1
            X[r, -3:] = site, tb, ob
            y[r] = pts
            w[r] = 0.5 ** ((now - g["start"]) / 86400 / cfg["half_life"])
    base = np.average(y, weights=w)
    reg = np.r_[np.full(2 * n, cfg["ridge"]), 0.5, 2, 2]
    XtW = X.T * w
    beta = np.linalg.solve(XtW @ X + np.diag(reg), XtW @ (y - base))
    return Ratings(ids, beta, base)
