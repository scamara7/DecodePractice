"""Days that Kalshi's archive does not serve yet, rebuilt from its public daily trade files (kalshi-public-docs, reporting/trade_data_<day>.json.gz).

The files hold every trade with its price and size, but not who started it, and before December 7 they give the time in whole seconds. So:
- the taker's side, needed for the best prices, the order flow and how our orders fill, comes from a classifier that is right about 77% of the time (`sides`);
- where the time inside the second is missing it comes from the trade's place in the file, which is in time order across all markets (`ranked`). On December days that
  have both it is typically 0.1 s off;
- best prices at the end of every minute are Kalshi's own (candles from lab/fetch.mjs and lab/archive.mjs), in between they come from the rebuilt tape. That is
  within a tick of the prices from the true tape about 90% of the time, and of Kalshi's own quotes 65 to 80%: trades do not show the whole book.
`check` does all this to October days whose true tape we have. On 24 of them models like version 7's make 3% less on the rebuilt tapes than on the true ones (t -0.4),
the single model that version 6 had in September 22% more (t 2.5). The results also count on 15% less to be safe.
A download that breaks off leaves a file that looks fine but ends early. `day` compares every window with the volume of Kalshi's own candles and refuses a day with holes.

./pub.sh <first day> <last day>            downloads and filters days (New York dates) into data/pub/<day>.rec and data/pub/all/<day>.rec
python3 pub.py sides                       trains the classifier on three October days
python3 pub.py build 2026-11-02 2026-12-22     tapes and features for whole UTC days
python3 pub.py check 2026-10-06 2026-10-31     the same from the true tapes, with side and milliseconds thrown away
"""
import os, sys, json, time, datetime as D, numpy as np, numba as nb
from concurrent.futures import ProcessPoolExecutor
from zoneinfo import ZoneInfo
import data as Q, ticks as T, tape as P, fine as F

HERE = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(HERE, '../../data/pub/'); PUB = RAW + ('goods/' if Q.GOODS else 'ms/'); REC = np.dtype([('coin', 'u1'), ('key', '<u4'), ('sec', '<u4'), ('px', '<u4'), ('n', '<f4')]); NY = ZoneInfo('America/New_York'); TRUE = T.DIR; FINER = f"fine{'' if F.STEP == 15 else F.STEP}{'' if F.LAT == 1000 else f'-{F.LAT}ms'}/"; SIDES = (PUB if Q.GOODS else RAW) + 'sides.txt'; build0 = P.build; FINE = F.OUT; LOOKS = F.GRID.copy()


def key(close): t = D.datetime.fromtimestamp(close, NY); return ((((t.year % 100) * 12 + t.month - 1) * 31 + t.day - 1) * 24 + t.hour) * 60 + t.minute


@nb.njit(cache=True)
def past(k, sec, p, n, F):
    """What a trade looks like against the ones before it and the coin's own fair value a second earlier. Nothing from later: the sides feed the model."""
    N = len(k); X = np.zeros((N, 16), np.float32); s0 = 1; last = 0; f0 = 0.; st = 0; q = 0.
    for i in range(N):
        t = .001 if (p[i] < .1 or p[i] > .9) else .01; new = i == 0 or k[i] != k[i - 1]; f = F[k[i], max(sec[i] - 1, 0)]; f1 = F[k[i], max(sec[i] - 2, 0)]
        if new: s0 = 1; last = sec[i]; f0 = f; st = i; q = p[i]
        for h in range(1, 6): X[i, h - 1] = (p[i] - p[i - h]) / t if i - h >= st else 0.
        d = X[i, 0]; X[i, 5] = s0; X[i, 6] = min(sec[i] - last, 60); X[i, 7] = (f - f0) / t; X[i, 8] = (f - f1) / t; X[i, 9] = np.log1p(n[i]); X[i, 10] = (p[i] - f) / t; X[i, 11] = 0 if new else sec[i] - sec[i - 1]; X[i, 12] = p[i]; X[i, 13] = (p[i] - q) / t; X[i, 14] = (f - F[k[i], max(sec[i] - 6, 0)]) / t; X[i, 15] = n[i] == round(n[i])
        if d > 0: s0 = 1
        elif d < 0: s0 = -1
        if d != 0: last = sec[i]; f0 = f
        q += .2 * (p[i] - q)
    return X


ALL = np.dtype([('coin', 'u1'), ('key', '<u4'), ('sec', '<u4'), ('ms', '<u2'), ('px', '<u4'), ('n', '<f4')]); CODE = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR', 'GOLD', 'SILVER', 'WTI', 'NATGAS', 'COPPER', 'BRENT', 'PLATINUM', 'PALLADIUM']      # data/pub/all, written by pub_all.c


def write(coin, d, close, k, sec, p, n, model, exact=None):
    """One tape in the archive's format under data/pub/, the side filled in; without `exact` milliseconds trades are spread evenly inside their second."""
    o = np.argsort(k if exact is None else k * 1000000 + sec.astype(np.int64) * 1000 + exact, kind='stable'); k, sec, p, n = k[o], sec[o].astype(np.int64), p[o], n[o]; g = k.astype(np.int64) * 1000 + sec; u, st, cnt = np.unique(g, return_index=True, return_counts=True); j = np.searchsorted(u, g); ms = np.maximum(1, sec * 1000 + ((np.arange(len(g)) - st[j] + .5) / cnt[j] * 1000).astype(np.int64)) if exact is None else np.maximum(1, sec * 1000 + exact[o]); X = None
    if coin == 'BTC': X = past(k, sec, p, n, np.zeros((len(close), 900))); yes = np.where(X[:, 0] != 0, X[:, 0], X[:, 5]) > 0        # dense enough for the plain rule: up is a buyer, down a seller, no change as before
    else: yes = model.predict(past(k, sec, p, n, T.fair(coin, d, close)), num_threads=1) > .5
    out = []; first = np.searchsorted(k, np.arange(len(close) + 1))
    for i, c in enumerate(close): a, b = first[i], first[i + 1]; r = np.empty(b - a, T.REC); r['ms'] = ms[a:b]; r['px'] = np.round(p[a:b] * 1000).astype(np.uint16) + 32768 * yes[a:b]; r['n'] = n[a:b]; out.append(np.array([c, b - a], '<u4').tobytes() + r.tobytes())
    open(f'{PUB}{coin}-{d}.bin', 'wb').write(b''.join(out))


def quotes(coin):
    """{close: Kalshi's own bid and ask at the end of each minute}"""
    q = {}
    for f in (f'{Q.FEED}{coin}.json',) if Q.GOODS else (f'{HERE}/../../data/old/{coin}.json', f'{HERE}/../../data/{coin}.json'):
        for m in json.load(open(f))['markets']: q[int(m[0])] = m[4]
    return q


QUOTES = {}


def build(coin, d, res=None):
    x = build0(coin, d)
    if x is None or not EXACT: return x
    q = QUOTES.setdefault(coin, None) or quotes(coin); QUOTES[coin] = q
    for i, c in enumerate(x['close']):
        for j, z in enumerate(q.get(int(c)) or []):
            if z and z[0] is not None and z[1] is not None: x['b'][i, 60 * j + 59] = z[0] / 1000; x['a'][i, 60 * j + 59] = z[1] / 1000
            else: x['b'][i, 60 * j + 59] = x['a'][i, 60 * j + 59] = np.nan
    return x


EXACT = True


def use():
    """Points the simulator at the rebuilt days."""
    T.DIR = PUB; F.OUT = PUB + FINER; P.build = build; os.makedirs(F.OUT, exist_ok=True)


def back():
    """Points it at the true tapes again."""
    T.DIR = TRUE; F.OUT = FINE; P.build = build0


def features(d):
    """Features every 15 seconds. At the minute marks everything comes from Kalshi's own quotes except the changes over 5 and 15 seconds, which compare rebuilt quotes with each other."""
    global EXACT
    X = {}; out = f'{PUB}{FINER}'; F.OUT = f'{PUB}raw{F.STEP}-{F.LAT}/'; os.makedirs(F.OUT, exist_ok=True); f = f'{F.OUT}{d}.npz'
    for e, grid in ((False, LOOKS), (True, LOOKS[::60 // F.STEP])):
        EXACT = e; F.GRID = grid
        if os.path.exists(f): os.remove(f)
        if not F.day(d): EXACT = True; F.GRID = LOOKS; F.OUT = out; return                # a closed market
        X[e] = dict(np.load(f))
    EXACT = True; F.GRID = LOOKS; F.OUT = out; os.remove(f); keep = [F.NAMES.index(n) for n in ('d5', 'd15', 'bd5', 'bd15')]; X[True]['X'][..., keep] = X[False]['X'][:, :, ::60 // F.STEP][..., keep]
    for n in ('X', 'bid', 'ask', 'fill', 'hard'): X[False][n][:, :, ::60 // F.STEP] = X[True][n]
    np.savez(f'{out}{d}.tmp.npz', **X[False]); os.replace(f'{out}{d}.tmp.npz', f'{out}{d}.npz')


def ranked(sec):
    """Milliseconds from a trade's place among all trades of its second. The nine coins make about 80 trades a second, so that is many marks."""
    u, st, cnt = np.unique(sec, return_index=True, return_counts=True); j = np.searchsorted(u, sec); return ((np.arange(len(sec)) - st[j] + .5) / cnt[j] * 1000).astype(np.uint16)


def part(e):
    """One day of Kalshi's public trades. Files before December 7 only know the second, and Bitcoin, which only feeds features, comes from such a file on every day."""
    a = np.fromfile(f'{RAW}all/{e}.rec', ALL); known = a['ms'].any()
    if not known: a['ms'] = ranked(a['sec'])
    if Q.GOODS: return a
    a = a[a['coin'] < 9]; r = np.fromfile(f'{RAW}{e}.rec', REC); ms = ranked(r['sec']); btc = r['coin'] == 0; b = np.zeros(btc.sum(), ALL)
    for n in REC.names: b[n] = r[n][btc]
    if not known: assert (~btc).sum() == len(a) and (r['sec'][~btc] == a['sec']).all(), e; a['ms'] = ms[~btc]      # with Bitcoin's trades in between there are more marks in a second
    return np.concatenate([b, a])


def holes(coin, d):
    """Windows of a rebuilt day that hold less than 90% of the contracts Kalshi's own candles count: a download that broke off."""
    try: x = T.load(coin, d); got = dict(zip(x['close'].tolist(), np.bincount(x['k'], weights=x['n'], minlength=len(x['close']))))
    except FileNotFoundError: got = {}
    base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); f = f'{Q.FEED}{coin}.json' if Q.GOODS else f'{HERE}/../../data/{coin}.json'
    return [int(m[0]) for m in json.load(open(f))['markets'] if base < m[0] <= base + 86400 and m[3] and got.get(int(m[0]), 0) < .9 * m[3]]


def day(a):
    import lightgbm as lgb
    d, fake = a
    if os.path.exists(f'{PUB}{FINER}{d}.npz'): return d, 0
    t = time.time(); model = lgb.Booster(model_file=SIDES); base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); close = np.array([base + 900 * (i + 1) for i in range(96)])
    if fake:
        T.DIR = TRUE; X = {c: T.load(c, d) for c in dict.fromkeys(Q.COINS) if os.path.exists(f'{TRUE}{c}-{d}.bin')}; at = np.concatenate([(x['close'][x['k']].astype(np.int64) - 900) * 1000 + x['ms'] for x in X.values()]); o = np.argsort(at, kind='stable'); ms = np.empty(len(at), np.int64); ms[o] = ranked(at[o] // 1000)
        for (c, x), m in zip(X.items(), np.split(ms, np.cumsum([len(x['ms']) for x in X.values()])[:-1])): write(c, d, x['close'], x['k'], x['ms'] // 1000, x['p'], x['n'], model, m if c != 'BTC' else None)
    else:
        r = np.concatenate([part(e) for e in (str(D.date.fromisoformat(d) - D.timedelta(1)), d)]);  K = np.array([key(int(c)) for c in close]); o = np.argsort(K); i = np.searchsorted(K[o], r['key']); ok = i < 96; ok[ok] = K[o][i[ok]] == r['key'][ok]; r = r[ok]; k = o[i[ok]]; sec = r['sec'].astype(np.int64) - (close[k] - 900); ok = (sec >= 0) & (sec < 900); r, k, sec = r[ok], k[ok], sec[ok]
        for coin in dict.fromkeys(Q.COINS): m = r['coin'] == CODE.index(coin); m.any() and write(coin, d, close, k[m].astype(np.int64), sec[m], r['px'][m] / 1e4, r['n'][m].astype(np.float64), model, r['ms'][m].astype(np.int64) if coin != 'BTC' else None)
    use(); bad = {} if fake else {c: n for c in dict.fromkeys(Q.COINS) for n in [len(holes(c, d))] if n}
    if bad: raise ValueError(f'{d}: trades are missing, windows per market: {bad}. Delete that day and the day before in data/pub and data/pub/all, then run pub.sh again')
    features(d); return d, time.time() - t


if __name__ == '__main__':
    os.makedirs(PUB, exist_ok=True)
    if sys.argv[1] == 'sides':
        import lightgbm as lgb
        rng = np.random.default_rng(1); A = []; B = []
        for c in F.ALT:
            for d in ('2026-10-06', '2026-10-14', '2026-10-20') if Q.GOODS else ('2026-10-05', '2026-10-19', '2026-10-25'):
                if not os.path.exists(f'{T.DIR}{c}-{d}.bin'): continue
                x = T.load(c, d); i = rng.random(len(x['p'])) < .3; A.append(past(x['k'], x['ms'] // 1000, x['p'], x['n'], T.fair(c, d, x['close']))[i]); B.append(x['yes'][i])
        g = lgb.train(dict(objective='binary', num_leaves=63, learning_rate=.15, num_threads=3, verbosity=-1), lgb.Dataset(np.concatenate(A), np.concatenate(B).astype(float)), 60); g.save_model(SIDES)
        for d in ('2026-10-28',) if Q.GOODS else ('2026-10-29', '2026-12-21'): print(d, 'sides right:', ' '.join(f"{c} {100 * ((g.predict(past(x['k'], x['ms'] // 1000, x['p'], x['n'], T.fair(c, d, x['close']))) > .5) == x['yes']).mean():.0f}%" for c in F.ALT if os.path.exists(f'{T.DIR}{c}-{d}.bin') for x in [T.load(c, d)]))
    else:
        a, b = D.date.fromisoformat(sys.argv[2]), D.date.fromisoformat(sys.argv[3]); days = [str(a + D.timedelta(i)) for i in range((b - a).days + 1)]; fake = sys.argv[1] == 'check'
        if not fake: days = [d for d in days if all(os.path.exists(f'{RAW}all/{e}.rec' if Q.GOODS else f'{RAW}{e}.rec') for e in (d, str(D.date.fromisoformat(d) - D.timedelta(1))))]
        with ProcessPoolExecutor(4) as ex:
            for d, s in ex.map(day, [(d, fake) for d in days]): print(d, f'{s:.0f} s', flush=True)
