"""What the trades would have done to a $25,000 account, month by month.

Every month starts with $25,000. Order size follows the account: `n` contracts per order for every $25,000, never more than `cap`. Brakes: size is
halved once the account is 20% under its best level of the month, and trading stops for the month at 35% under.
"""
import numpy as np

CASH = 25000.; HALF = .20; STOP = .35


def slots(rows, extra=0.):
    """Profit and contracts per 15-minute slot from a desk.run table; `extra` dollars are lost on every contract on top (worse prices than simulated)."""
    s = rows[:, 1].astype(int); e = rows[:, 2] * rows[:, 4] - rows[:, 3] - extra * rows[:, 4]; u, i = np.unique(s, return_inverse=True); return u, np.bincount(i, weights=e), np.bincount(i, weights=rows[:, 3])


def month(tables, n, cap=800., extra=0., brakes=True, cash=CASH):
    """tables: {order size: desk.run table}. The account moves when a slot settles; size is reset once a day from the table nearest to it.
    Returns the path of the account at every settlement and the largest fall from its best level."""
    T = {w: slots(r, extra) for w, r in tables.items()}; W = np.array(sorted(T)); days = np.unique(np.concatenate([t[0] // 96 for t in T.values()])); x = peak = cash; low = 0.; path = [x]
    for d in days:
        z = min(cap, n * x / CASH); w = W[np.argmin(np.abs(np.log(W / max(z, 1e-9))))]; u, e, c = T[w]; m = (u // 96) == d
        for v in e[m] * z / w:
            k = 1.
            if brakes: k = 0. if x < peak * (1 - STOP) else (.5 if x < peak * (1 - HALF) else 1.)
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
