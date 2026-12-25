"""Team rating in points. R moves by k * (what happened - what we expected) after each game."""
import math
import numpy as np
from edge import lab

G = sorted(lab.games(), key=lambda g: (g["start"], g["id"]))
CUT = lab.cutoff("seasons")
phi = lambda x: .5 * (1 + math.erf(x / 2 ** .5))


def tired(g):       # +1 when only the away team played yesterday, -1 when only the home team did
    return int(g["away_rest"] is not None and g["away_rest"] <= 1) - int(g["home_rest"] is not None and g["home_rest"] <= 1)


def run(k, hca, carry, b2b, cap=99, learn="margin", lag=0.0):
    """Expected home margin for each game, from games that finished at least `lag` hours before it began.
    learn='line' learns from earlier closing spreads instead of final margins. Returns {id: (number, games seen by the newer team)}"""
    R, seen, season, out, queue = {}, {}, None, {}, []
    def absorb(until):
        while queue and queue[0][0] <= until:
            _, h, a, err = queue.pop(0)
            R[h] = R.get(h, 0) + k * err; R[a] = R.get(a, 0) - k * err
            seen[h] = seen.get(h, 0) + 1; seen[a] = seen.get(a, 0) + 1
    for g in G:
        if g["season"] != season:
            absorb(1e18); season = g["season"]
            for t in R: R[t] *= carry
        absorb(g["start"] - lag * 3600)
        h, a = g["home"], g["away"]
        adj = (0 if g["neutral"] else hca) + b2b * tired(g)
        m = R.get(h, 0) - R.get(a, 0) + adj
        out[g["id"]] = (m, min(seen.get(h, 0), seen.get(a, 0)))
        # the lesson is scored against the forecast made for the game, and is learned three hours after tip-off
        y = max(-cap, min(cap, g["margin"])) if learn == "margin" else -g["spread"] if g["spread"] is not None else None
        if y is not None:
            queue.append((g["start"] + 3 * 3600, h, a, y - m)); queue.sort(key=lambda q: q[0])
    return out
