"""One-minute quotes and volumes rebuilt from the trade tape, in the format of lab/fetch.mjs, so older rules can be replayed on days without candles.

python3 bars.py [first day] [last day] [coins]     writes data/year/<COIN>.bars.json"""
import sys, json, datetime as D, numpy as np
from concurrent.futures import ProcessPoolExecutor
import ticks as T, tape as P


def day(a):
    coin, d = a; x = P.build(coin, d); out = []
    if x is None: return out
    R = T.results(coin); m = np.minimum(x['ms'] // 60000, 14).astype(int); key = x['k'] * 15 + m; K = len(x['close']); lo = np.full(K * 15, np.inf); hi = np.full(K * 15, -np.inf); np.minimum.at(lo, key, x['p']); np.maximum.at(hi, key, x['p']); v = np.bincount(key, weights=x['n'], minlength=K * 15); e = np.arange(1, 16) * 60 - 1; i = lambda p: int(round(p * 1000))
    for k, c in enumerate(x['close']):
        r = R.get(int(c))
        if r is None or r[1] < 0: continue
        q = [[i(x['b'][k, s]), i(x['a'][k, s]), i(lo[k * 15 + j]) if np.isfinite(lo[k * 15 + j]) else None, i(hi[k * 15 + j]) if np.isfinite(hi[k * 15 + j]) else None] if np.isfinite(x['a'][k, s]) and np.isfinite(x['b'][k, s]) else None for j, s in enumerate(e)]
        out.append([int(c), r[0], r[1], int(v[k * 15:k * 15 + 15].sum()), q, [int(z) for z in v[k * 15:k * 15 + 15]]])
    return out


if __name__ == '__main__':
    a, b, coins = (sys.argv + ['2026-03-31', '2026-11-01', 'BTC,XRP'][len(sys.argv) - 1:])[1:4]
    for c in coins.split(','):
        days = [d for d in T.days_of(c) if a <= d <= b]; d0 = D.date.fromisoformat(days[0]) - D.timedelta(1); t0 = int(D.datetime.combine(d0, D.time(), D.timezone.utc).timestamp()); spot = []
        for k in range((D.date.fromisoformat(days[-1]) - d0).days + 1):
            try: p = np.load(f'{T.S1}{c}-{d0 + D.timedelta(k)}.npy', mmap_mode='r')[59::60, 0].astype(float)
            except FileNotFoundError: p = np.full(1440, np.nan)
            spot += [round(float(z), 6) if np.isfinite(z) and z > 0 else None for z in p]
        with ProcessPoolExecutor(3) as ex: M = [m for r in ex.map(day, [(c, d) for d in days], chunksize=4) for m in r]
        json.dump(dict(made='tape', t0=t0, btc=spot, markets=sorted(M)), open(f'{T.MK}{c}.bars.json', 'w')); print(c, len(days), 'days', len(M), 'contracts')
