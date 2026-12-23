"""Minute-by-minute quotes rebuilt from the trade tape, in the same layout as data.contracts(), cached per coin and day.

python3 minutes.py            builds whatever is missing for the days on disk
load(coins, start, end)       dict of [coin, slot, minute 15] arrays plus strike, res, close, T0, S
"""
import os, sys, numpy as np, numba as nb, datetime as D
from concurrent.futures import ProcessPoolExecutor
import data as Q, ticks as T, tape as P

OUT = os.path.join(os.path.dirname(__file__), '../../data/minutes/')


@nb.njit(cache=True)
def bars(k, ms, p, n, K):
    lo = np.full((K, 15), np.nan); hi = np.full((K, 15), np.nan); v = np.zeros((K, 15))
    for i in range(len(k)):
        m = ms[i] // 60000
        if m >= 15: continue
        j = k[i]; v[j, m] += n[i]
        if not lo[j, m] <= p[i]: lo[j, m] = p[i]
        if not hi[j, m] >= p[i]: hi[j, m] = p[i]
    return lo, hi, v


def build(j):
    c, d = j; f = f'{OUT}{c}-{d}.npy'
    if os.path.exists(f): return 0
    x = T.load(c, d)
    if not len(x['close']): return 0
    a, b, age, _, _ = P.state(x['k'], x['ms'], x['p'], x['yes'], x['n'], len(x['close'])); lo, hi, v = bars(x['k'], x['ms'], x['p'], x['n'], len(x['close'])); s = np.arange(1, 16) * 60 - 1
    q = np.stack([b[:, s], a[:, s], lo, hi, v, age[:, s]], -1).astype(np.float32); out = np.full((96, 15, 6), np.nan, np.float32); base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); out[(x['close'] - 900 - base) // 900] = q
    np.save(f + '.tmp.npy', out); os.replace(f + '.tmp.npy', f); return 1


def load(coins=Q.COINS, start='2025-12-11', end='2026-11-02'):
    a, b = Q.ts(start), Q.ts(end); S = (b - a) // 900; A = len(coins); X = np.full((A, S, 15, 6), np.nan, np.float32); strike = np.full((A, S), np.nan); res = np.full((A, S), -1, np.int8)
    for c, coin in enumerate(coins):
        for d in range(S // 96):
            f = f'{OUT}{coin}-{D.date.fromisoformat(start) + D.timedelta(d)}.npy'
            if os.path.exists(f): X[c, d * 96:d * 96 + 96] = np.load(f)
        for t, (k, r) in T.results(coin).items():
            i = (t - 900 - a) // 900
            if 0 <= i < S and (t - a) % 900 == 0: strike[c, i] = k; res[c, i] = r
    return dict(coins=list(coins), T0=a, S=S, strike=strike, res=res, close=a + 900 * np.arange(1, S + 1), bid=X[..., 0], ask=X[..., 1], low=X[..., 2], high=X[..., 3], vol=X[..., 4], age=X[..., 5])


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); jobs = [(c, d) for c in Q.COINS for d in T.days_of(c) if not os.path.exists(f'{OUT}{c}-{d}.npy')]
    with ProcessPoolExecutor(3) as ex: n = sum(ex.map(build, jobs, chunksize=4))
    print('built', n, 'coin-days; on disk', len([f for f in os.listdir(OUT) if not f.endswith('.tmp.npy')]))
