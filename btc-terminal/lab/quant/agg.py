"""One-second bars for the commodity markets from Binance futures trades, in the shape k1s.py gives coins.   python3 agg.py 2026-07-30 2026-12-22
data/s1/<NAME>-<day>.npy: float32 [86400, 5] = close, high, low, quote volume, taker-buy quote volume; NaN in seconds without a trade."""
import sys, io, os, time, zipfile, urllib.request, urllib.error, datetime as D
import numpy as np, pandas as pd
from concurrent.futures import ProcessPoolExecutor

SPOT = dict(GOLD='XAUUSDT', SILVER='XAGUSDT', WTI='CLUSDT', NATGAS='NATGASUSDT', COPPER='COPPERUSDT', BRENT='BZUSDT', PLATINUM='XPTUSDT', PALLADIUM='XPDUSDT'); OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/s1/')


def one(j):
    name, d = j; f = f'{OUT}{name}-{d}.npy'
    if os.path.exists(f): return 0
    for k in range(6):
        try: z = urllib.request.urlopen(f'https://data.binance.vision/data/futures/um/daily/aggTrades/{SPOT[name]}/{SPOT[name]}-aggTrades-{d}.zip', timeout=90).read(); break
        except urllib.error.HTTPError as e:
            if e.code == 404: return -1
            time.sleep(1 + k)
        except Exception: time.sleep(1 + k)
    else: return -2
    z = zipfile.ZipFile(io.BytesIO(z)); p = pd.read_csv(io.BytesIO(z.read(z.namelist()[0])), header=None, usecols=[1, 2, 5, 6], names=list('apqbctm'), dtype=str)
    if not p.iloc[0]['p'].replace('.', '').isdigit(): p = p.iloc[1:]
    x = p['p'].to_numpy(float); q = x * p['q'].to_numpy(float); t = p['t'].to_numpy(np.int64); t = t // 1000000 if t[0] > 1e14 else t // 1000; buy = np.char.lower(p['m'].to_numpy(str)) == 'false'; i = t - int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); ok = (i >= 0) & (i < 86400); x, q, i, buy = x[ok], q[ok], i[ok], buy[ok]
    o = np.full((86400, 5), np.nan); o[i, 0] = x; u = np.unique(i); s = np.searchsorted(i, u); o[u, 1] = np.maximum.reduceat(x, s); o[u, 2] = np.minimum.reduceat(x, s); o[:, 3] = np.bincount(i, weights=q, minlength=86400); o[:, 4] = np.bincount(i, weights=q * buy, minlength=86400); np.save(f + '.tmp.npy', o.astype(np.float32)); os.replace(f + '.tmp.npy', f); return 1


if __name__ == '__main__':
    a, b = D.date.fromisoformat(sys.argv[1]), D.date.fromisoformat(sys.argv[2]); jobs = [(n, str(a + D.timedelta(k))) for k in range((b - a).days + 1) for n in SPOT]; t = time.time()
    with ProcessPoolExecutor(3) as ex: r = list(ex.map(one, jobs))
    print('bars', len(jobs), 'new', r.count(1), 'missing', [f'{n}-{d}' for (n, d), x in zip(jobs, r) if x < 0][:20], round(time.time() - t), 's')
