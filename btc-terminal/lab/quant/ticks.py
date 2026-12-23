"""Every archived trade, and a fair value for every second of every contract.

`load(coin, day)`  -> trades of all contracts that opened that UTC day.
`fair(coin, day)`  -> [contracts, 900] fair YES probability at the END of each second, from 1-second spot prices only.
"""
import os, json, functools, datetime as D, numpy as np
import data as Q

DIR = os.path.join(os.path.dirname(__file__), '../../data/trades/')
S1 = os.path.join(os.path.dirname(__file__), '../../data/s1/')
MK = os.path.join(os.path.dirname(__file__), '../../data/year/')
REC = np.dtype([('ms', '<u4'), ('px', '<u2'), ('n', '<f4')])


@functools.lru_cache(16)
def results(coin):
    """{close time: (opening price, 1 if YES won)} from the archive list and, for days after Nov 1, from the candle file."""
    r = {int(a): (b, int(c)) for a, b, c, _ in json.load(open(f'{MK}{coin}.markets.json'))}; f = f'{Q.FEED}{coin}.json'
    if os.path.exists(f): r.update({int(m[0]): (m[1], int(m[2])) for m in json.load(open(f))['markets']})
    return r


def load(coin, day):
    """close[K], and per trade: k (contract), ms since the open, price in dollars, taker bought YES, contracts."""
    raw = open(f'{DIR}{coin}-{day}.bin', 'rb').read(); i = 0; close = []; K = []; parts = []
    while i < len(raw):
        c, n = np.frombuffer(raw, '<u4', 2, i); r = np.frombuffer(raw, REC, int(n), i + 8); parts.append(r); K.append(np.full(int(n), len(close), np.int32)); close.append(int(c)); i += 8 + 10 * int(n)
    r = np.concatenate(parts) if parts else np.empty(0, REC)
    # Names use New York time, so the hour repeated when clocks go back fetches the wrong trades: drop contracts whose trades fall outside.
    k = np.concatenate(K) if K else np.empty(0, np.int32); ms = r['ms'].astype(np.int64); off = (ms == 0) | (ms > 905000); N = len(close); bad = np.bincount(k, weights=off, minlength=N) > .02 * np.maximum(np.bincount(k, minlength=N), 1); keep = ~bad[k] & (ms < 900000) if N else np.empty(0, bool); r = r[keep]; k = k[keep]
    return dict(close=np.array(close, np.int64), k=k, ms=r['ms'].astype(np.int64), p=(r['px'] & 32767) / 1000., yes=(r['px'] & 32768) > 0, n=r['n'].astype(np.float64))


def days_of(coin):
    return sorted(f[len(coin) + 1:-4] for f in os.listdir(DIR) if f.startswith(coin + '-') and f.endswith('.bin'))


def prices(coin, day, back=1):
    """1-second closes from `back` days before `day` to the end of the following day's first hour, forward-filled."""
    d0 = D.date.fromisoformat(day); out = []
    for k in range(-back, 2):
        f = f'{S1}{coin}-{d0 + D.timedelta(k)}.npy'; out.append(np.load(f, mmap_mode='r')[:3600 if k == 1 else None, 0].astype(np.float64) if os.path.exists(f) else np.full(3600 if k == 1 else 86400, np.nan))
    p = np.concatenate(out); ok = np.isfinite(p) & (p > 0)
    if not ok.any(): return None, 0
    j = np.where(ok, np.arange(len(p)), 0); np.maximum.accumulate(j, out=j); p = p[j]; p[:np.argmax(ok)] = p[np.argmax(ok)]
    return p, back * 86400                                             # price array and the index of this day's midnight


def fair(coin, day, close, var=(.25, .35, .4), noise=1.5e-4, scale=1.):
    """d/sd for every second (z-score of finishing above the strike). Variance blends the last 15 minutes, hour and day."""
    from scipy.stats import norm
    p, mid = prices(coin, day)
    if p is None: return None
    base = int(D.datetime.fromisoformat(day).replace(tzinfo=D.timezone.utc).timestamp()); lp = np.log(p); cs = np.concatenate([[0], np.cumsum(p)])
    r2 = np.zeros(len(p)); r2[10:] = (lp[10:] - lp[:-10]) ** 2 / 10; c2 = np.concatenate([[0], np.cumsum(r2)]); o = close - 900 - base + mid
    t = np.arange(900); u = o[:, None] + t + 1                          # prices with index < u are known at the end of second t
    A = (cs[o] - cs[o - 60]) / 60; now = p[u - 1]; v = lambda w: (c2[u] - c2[np.maximum(u - w, 0)]) / w
    s2 = var[0] * v(900) + var[1] * v(3600) + var[2] * v(86400); left = 899 - t; rem = np.minimum(left, 60)      # seconds still to be averaged
    if Q.GOODS:                                                          # settles on one price at the close against one price at the open
        sd = np.sqrt(np.maximum(s2 * left, 0) + noise ** 2) * scale; return norm.cdf(np.log(now / p[o - 1][:, None]) / sd)
    known = np.where(left < 60, cs[u] - cs[(o + 840)[:, None]], 0) * (left < 60); avg = (known + rem * now) / 60
    eff = np.where(left >= 60, left - 40, rem ** 3 / 10800.); sd = np.sqrt(np.maximum(s2 * eff, 0) + noise ** 2) * scale
    z = np.log(avg / A[:, None]) / sd; return norm.cdf(z)
