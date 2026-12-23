"""What the trades would have done to a $25,000 account, month by month.

Every month starts with $25,000. Order size follows the account: `n` contracts per order for every $25,000, never more than `cap`. Brakes: size is
halved once the account is 20% under its best level of the month, and trading stops for the month at 35% under.
Version 5 brakes smoothly instead: size follows the distance to a floor at `floor` of the best level, so it shrinks with every loss and never reaches it.
"""
import numpy as np, numba as nb

CASH = 25000.; HALF = .20; STOP = .35


def slots(rows, extra=0.):
    """Profit and contracts per 15-minute slot from a desk.run table; `extra` dollars are lost on every contract on top (worse prices than simulated)."""
    s = rows[:, 1].astype(int); e = rows[:, 2] * rows[:, 4] - rows[:, 3] - extra * rows[:, 4]; u, i = np.unique(s, return_inverse=True); return u, np.bincount(i, weights=e), np.bincount(i, weights=rows[:, 3])


@nb.njit(cache=True)
def want(x, peak, n, floor): return n * max(0., x - floor * peak) / ((1 - floor) * 25000.)


def month(tables, n, cap=800., extra=0., brakes=True, cash=CASH, floor=None):
    """tables: {order size: desk.run table}. The account moves when a slot settles; size is reset once a day from the table nearest to it.
    Returns the path of the account at every settlement and the largest fall from its best level."""
    T = {w: slots(r, extra) for w, r in tables.items()}; W = np.array(sorted(T)); days = np.unique(np.concatenate([t[0] // 96 for t in T.values()])); x = peak = cash; low = 0.; path = [x]
    for d in days:
        z = min(cap, n * x / CASH if floor is None else want(x, peak, n, floor)); w = W[np.argmin(np.abs(np.log(W / max(z, 1e-9))))]; u, e, c = T[w]; m = (u // 96) == d
        for v in e[m] * z / w:
            k = 1.
            if floor is not None: k = min(cap, want(x, peak, n, floor)) / max(z, 1e-9)
            elif brakes: k = 0. if x < peak * (1 - STOP) else (.5 if x < peak * (1 - HALF) else 1.)
            x += v * k; peak = max(peak, x); low = max(low, 1 - x / peak); path.append(x)
            if x <= 0: return np.array(path), 1.
    return np.array(path), low


def resample(tables, n, months=12, days=30, times=2000, seed=1, **kw):
    """Years built by drawing whole days at random from the ones traded: how often would the goal be met if the future is like them?"""
    rng = np.random.default_rng(seed); W = sorted(tables); U = np.unique(np.concatenate([tables[w][:, 1] // 96 for w in W])).astype(int); E = {}
    for w in W: u, e, _ = slots(tables[w], kw.get('extra', 0.)); E[w] = [e[(u // 96) == d] for d in U]
    lw = np.log(np.array(W)); mult = np.empty((times, months)); fall = np.empty((times, months)); cap = kw.get('cap', 800.); brakes = kw.get('brakes', True)
    for a in range(times):
        for b in range(months):
            x = peak = CASH; low = 0.
            for d in rng.integers(0, len(U), days):
                z = min(cap, n * x / CASH); w = W[int(np.argmin(np.abs(lw - np.log(max(z, 1e-9)))))]; p = x + np.cumsum(E[w][d]) * z / w * (1. if not brakes else (0. if x < peak * (1 - STOP) else .5 if x < peak * (1 - HALF) else 1.))
                if len(p): q = np.maximum.accumulate(np.concatenate([[peak], p]))[1:]; low = max(low, float((1 - p / q).max())); x = max(float(p[-1]), 0.); peak = float(q[-1])
            mult[a, b] = x / CASH; fall[a, b] = low
    return mult, fall


@nb.njit(cache=True)
def play(X, W, pick, n, cap, floor, restart):
    """Plays the days pick[year, month, day] of X[size, day, window]. floor < 0: the old brakes. Not restarting: one account, falls from its all-time best."""
    Y, M, D = pick.shape; mult = np.zeros((Y, M)); fall = np.zeros((Y, M))
    for y in range(Y):
        x = peak = CASH
        for m in range(M):
            if restart: x = peak = CASH
            x0 = x; low = 0.
            for d in range(D):
                z = min(cap, n * x / CASH if floor < 0 else want(x, peak, n, floor))
                if z < 1: continue
                w = np.argmin(np.abs(np.log(W / z)))
                for s in range(96):
                    v = X[w, pick[y, m, d], s]
                    if v == 0.: continue
                    k = min(cap, want(x, peak, n, floor)) / z if floor >= 0 else 0. if x < peak * (1 - STOP) else .5 if x < peak * (1 - HALF) else 1.
                    x += v * z / W[w] * k; peak = max(peak, x); low = max(low, 1 - x / peak)
            mult[y, m] = x / x0; fall[y, m] = low
    return mult, fall


def years(tables, n, cap, floor=None, extra=0., restart=True, unsure=True, times=4000, days=30, seed=1):
    """Years of days drawn at random from those in `tables`. `unsure`: each year first draws which days the world is made of, so that the average itself is
    as uncertain as those few days leave it. Returns monthly multiples and falls, [year, month]."""
    W = np.array(sorted(tables)); D = np.unique(np.concatenate([t[:, 1] // 96 for t in tables.values()])).astype(int); X = np.zeros((len(W), len(D), 96)); rng = np.random.default_rng(seed)
    for i, w in enumerate(W): t = tables[w]; s = t[:, 1].astype(int); np.add.at(X, (i, np.searchsorted(D, s // 96), s % 96), t[:, 2] * t[:, 4] - t[:, 3] - extra * t[:, 4])
    pick = rng.integers(0, len(D), (times, 12, days)); pick = np.take_along_axis(rng.integers(0, len(D), (times, len(D))), pick.reshape(times, -1), 1).reshape(pick.shape) if unsure else pick
    return play(X, W, pick, float(n), float(cap), -1. if floor is None else floor, restart)
