"""Shared pieces: tidy games, last-three averages, and a walk-forward scoring rating (points for/against per team)."""
from collections import defaultdict
from functools import lru_cache
import numpy as np
from edge import lab, espn, http
# lab.cfb() would fetch any week missing from the disk cache from ESPN. Stay on disk: those weeks come back empty.
MISSING = []
def _offline(*a, **k):
    MISSING.append(a[2]); return {"events": []}
http.get = _offline
C = 0.5238
G = [g for g in lab.cfb() if g["total"]]

def allg(s):
    return sorted([g for g in espn.season_games("cfb", s) if g["done"] and g["home"]["score"] is not None], key=lambda g: g["start"])

@lru_cache(None)
def last3():
    """Game id -> each team's average combined score over its last three finished games this season (needs three)."""
    out = {}
    for s in (2025, 2026):
        h = defaultdict(list)
        for g in allg(s):
            a, b = [[p for d, p in h[g[k]["name"]] if d < g["day"]][-3:] for k in ("home", "away")]
            if len(a) == 3 and len(b) == 3:
                out[g["id"]] = (np.mean(a), np.mean(b))
            for k in ("home", "away"):
                h[g[k]["name"]].append((g["day"], g["home"]["score"] + g["away"]["score"]))
    return out

@lru_cache(None)
def rate(lam, mingp=4):
    """Predicted total from offence + defence ratings, ridge strength lam, refit each day on earlier days of that season."""
    out = {}
    for s in (2025, 2026):
        gs = allg(s)
        nm = {n: i for i, n in enumerate(sorted({g[k]["name"] for g in gs for k in ("home", "away")}))}
        T = len(nm)
        A, B, cnt, tot, n = np.zeros((2*T, 2*T)), np.zeros(2*T), np.zeros(T), 0., 0
        rs = np.zeros(2*T)
        days = sorted({g["day"] for g in gs})
        for d in days:
            today = [g for g in gs if g["day"] == d]
            if n > 40:
                mu = tot / n
                x = np.linalg.solve(A + lam*np.eye(2*T), B - mu*rs)
                for g in today:
                    h, a = nm[g["home"]["name"]], nm[g["away"]["name"]]
                    if min(cnt[h], cnt[a]) >= mingp:
                        out[g["id"]] = 2*mu + x[h] + x[T+a] + x[a] + x[T+h]
            for g in today:
                h, a = nm[g["home"]["name"]], nm[g["away"]["name"]]
                for o, e, p in ((h, a, g["home"]["score"]), (a, h, g["away"]["score"])):
                    i, j = o, T+e
                    A[i, i] += 1; A[j, j] += 1; A[i, j] += 1; A[j, i] += 1
                    B[i] += p; B[j] += p; rs[i] += 1; rs[j] += 1; tot += p; n += 1
                cnt[h] += 1; cnt[a] += 1
    return out

def bets(pick):
    """pick(g) -> 'over', 'under' or None. Pushes dropped."""
    out = []
    for g in G:
        s = pick(g)
        if s and g["points"] != g["total"]:
            out.append(lab.bet(g["day"], g["id"], C, (g["points"] > g["total"]) == (s == "over")))
    return out
