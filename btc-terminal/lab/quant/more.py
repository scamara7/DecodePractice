"""The newer 15-minute markets (gold, silver, oil, gas, copper, the S&P 500 ...): Kalshi quotes from data/more, Binance futures minutes from data/m1.

They settle on one published price at the close, not on an average, so the time left is simply the time left.
"""
import json, os, numpy as np
import data as Q, k1m as K1

NAMES = ['GOLD', 'SILVER', 'WTI', 'BRENT', 'NATGAS', 'COPPER', 'PLATINUM', 'PALLADIUM', 'INX']
START = '2026-07-29'                                  # first day in data/m1


def contracts(names=NAMES, start='2026-10-23', end='2026-12-22'):
    a, b = Q.ts(start), Q.ts(end); S = (b - a) // 900; A = len(names); o = {k: np.full((A, S, 15), np.nan) for k in ('bid', 'ask', 'low', 'high', 'vol')}; strike = np.full((A, S), np.nan); res = np.full((A, S), -1, np.int8)
    for c, n in enumerate(names):
        f = Q.DATA + f'more/{n}.json'
        if not os.path.exists(f): continue
        for close, k, r, v, q, vol in json.load(open(f))['markets']:
            i = (close - 900 - a) // 900
            if not 0 <= i < S or (close - a) % 900: continue
            strike[c, i] = k; res[c, i] = r; o['vol'][c, i] = vol
            for j, z in enumerate(q):
                if z:
                    for m, x in zip(('bid', 'ask', 'low', 'high'), z):
                        if x is not None: o[m][c, i, j] = x / 1000
    return dict(coins=list(names), T0=a, S=S, strike=strike, res=res, close=a + 900 * np.arange(1, S + 1), **o)


def spot(names, K):
    """Log prices at the open and at minute marks 1..15 of every slot, using only candles finished by then: [name, slot, 16]."""
    base = Q.ts(START); i0 = (K['close'] - 900 - base) // 60; out = np.full((len(names), len(i0), 16), np.nan); P = {}
    for c, n in enumerate(names):
        x = np.load(f"{K1.OUT}{K1.SPOT[n]}.npy"); p = np.log(x[:, 0]); P[n] = x
        for j in range(16): i = i0 + j - 1; g = (i >= 0) & (i < len(p)); out[c, g, j] = p[i[g]]
    return out, P
