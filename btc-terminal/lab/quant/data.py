"""Loads Kalshi 15-minute contracts and Binance 1-second prices into aligned arrays.

Kalshi arrays are [coin, slot, minute]: bid/ask are the closing YES quotes of minute 1..15, low/high the traded
YES range inside that minute, vol the contracts traded in it. A slot is one 15-minute window; slot s closes at T0+900*s.
"""
import json, os, datetime as D
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, '../../data/')
GOODS = os.environ.get('DESK') == 'goods'             # the eight commodity markets instead of the coins; gold leads, so it is listed twice
COINS = ['GOLD', 'GOLD', 'SILVER', 'WTI', 'NATGAS', 'COPPER', 'BRENT', 'PLATINUM', 'PALLADIUM'] if GOODS else ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR']
LEAD = np.array([0, 0, 0, 3, 3, 0, 3, 0, 0] if GOODS else [0] * 9)      # whose market everyone in the group watches: Bitcoin; gold for metals, WTI for energy
FEED = DATA + 'more/' if GOODS else DATA                                 # Kalshi's minute quotes and results since late October
PLACE = '-goods/' if GOODS else '/'
ts = lambda s: int(D.datetime.fromisoformat(s).replace(tzinfo=D.timezone.utc).timestamp())


def contracts(coins=COINS, sources=('old', 'new'), start='2026-10-02', end='2026-12-22T21:00'):
    """sources: year = data/year (before Oct 3), old = data/old (Oct 3 to Nov 1), new = data (Nov 2 on)."""
    a, b = ts(start), ts(end); S = (b - a) // 900 + 1; A = len(coins)
    out = {k: np.full((A, S, 15), np.nan, np.float32) for k in ('bid', 'ask', 'low', 'high', 'vol')}
    strike = np.full((A, S), np.nan); res = np.full((A, S), -1, np.int8)
    for c, coin in enumerate(coins):
        rows = []
        for s in sources:
            if s == 'year':
                p = DATA + f'year/{coin}'
                if not os.path.exists(p + '.jsonl'): continue
                meta = {m[0]: m for m in json.load(open(p + '.markets.json'))}
                for line in open(p + '.jsonl'):
                    if line.endswith('\n'): close, q, v = json.loads(line); m = meta[close]; rows.append((close, m[1], m[2], q, v))
            else:
                f = DATA + ('old/' if s == 'old' else '') + coin + '.json'
                if os.path.exists(f): rows += [(m[0], m[1], m[2], m[4], m[5]) for m in json.load(open(f))['markets']]
        for close, k, r, q, v in rows:
            i = (close - a) // 900
            if not 0 <= i < S or (close - a) % 900: continue
            strike[c, i] = k; res[c, i] = r; out['vol'][c, i] = v
            for j, z in enumerate(q):
                if z:
                    for n, x in zip(('bid', 'ask', 'low', 'high'), z):
                        if x is not None: out[n][c, i, j] = x / 1000
    return dict(coins=coins, T0=a, S=S, strike=strike, res=res, close=a + 900 * np.arange(S), **out)


def seconds(coin, start, end, fields=(0,)):
    """1-second Binance columns [close, high, low, quote volume, taker-buy quote volume] on [start, end), prices forward-filled."""
    a, b = D.date.fromisoformat(start), D.date.fromisoformat(end); days = (b - a).days
    x = np.full((days * 86400, len(fields)), np.nan, np.float32)
    for d in range(days):
        f = DATA + f's1/{coin}-{a + D.timedelta(d)}.npy'
        if os.path.exists(f): x[d * 86400:(d + 1) * 86400] = np.load(f, mmap_mode='r')[:, list(fields)]
    for j, k in enumerate(fields):
        v = x[:, j]; bad = np.isnan(v)
        if k in (3, 4): v[bad] = 0
        elif bad.any() and not bad.all():
            i = np.where(~bad, np.arange(len(v)), 0); np.maximum.accumulate(i, out=i); x[:, j] = v[i]
    return x
