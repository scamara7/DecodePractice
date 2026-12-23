"""Binance futures one-minute klines for the non-coin markets:  python3 k1m.py [start=2026-07-29] [end=2026-12-21]
data/m1/<SYMBOL>.npy: float64 [minutes since start, 5] = close, high, low, quote volume, taker-buy quote volume; NaN where missing."""
import sys, io, os, zipfile, time, urllib.request, urllib.error, datetime as D
import numpy as np, pandas as pd
from concurrent.futures import ThreadPoolExecutor

SPOT = {'GOLD': 'XAUUSDT', 'SILVER': 'XAGUSDT', 'PLATINUM': 'XPTUSDT', 'PALLADIUM': 'XPDUSDT', 'WTI': 'CLUSDT', 'BRENT': 'BZUSDT', 'NATGAS': 'NATGASUSDT', 'COPPER': 'COPPERUSDT', 'INX': 'SPYUSDT', 'NDQ': 'QQQUSDT', 'BTC': 'BTCUSDT'}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/m1/')


def one(j):
    s, d = j; u = f'https://data.binance.vision/data/futures/um/daily/klines/{s}/1m/{s}-1m-{d}.zip'; o = np.full((1440, 5), np.nan)
    for k in range(6):
        try: z = urllib.request.urlopen(u, timeout=40).read(); break
        except urllib.error.HTTPError as e:
            if e.code == 404: return o
            time.sleep(1 + k)
        except Exception: time.sleep(1 + k)
    else: return o
    f = zipfile.ZipFile(io.BytesIO(z)); p = pd.read_csv(io.BytesIO(f.read(f.namelist()[0])), header=None, low_memory=False)
    if isinstance(p.iloc[0, 0], str): p = p.iloc[1:]
    p = p.astype(float); t = p[0].to_numpy(); t = t / 1000 if t[0] < 1e14 else t / 1e6; i = ((t - D.datetime(d.year, d.month, d.day, tzinfo=D.timezone.utc).timestamp()) // 60).astype(int); ok = (i >= 0) & (i < 1440); o[i[ok]] = p[[4, 2, 3, 7, 10]].to_numpy()[ok]; return o


if __name__ == '__main__':
    a = D.date.fromisoformat(sys.argv[1] if len(sys.argv) > 1 else '2026-07-29'); b = D.date.fromisoformat(sys.argv[2] if len(sys.argv) > 2 else '2026-12-21'); os.makedirs(OUT, exist_ok=True); days = [a + D.timedelta(i) for i in range((b - a).days + 1)]; t = time.time()
    with ThreadPoolExecutor(12) as ex:
        for c, s in SPOT.items(): x = np.concatenate(list(ex.map(one, [(s, d) for d in days]))); np.save(f'{OUT}{s}.npy', x); print(c, s, 'minutes', len(x), 'missing', f'{np.isnan(x[:, 0]).mean() * 100:.1f}%', 'last', x[-1, 0], round(time.time() - t), 's', flush=True)
