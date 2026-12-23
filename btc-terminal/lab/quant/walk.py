"""Walk-forward through the year: every month is traded by models trained only on the days before it.

python3 walk.py build                 features for every coin, day and minute (tape quotes to Nov 1, candle quotes after)
python3 walk.py run 2026-10 2026-11   train on everything before each month, save that month's predictions
"""
import sys, os, time, json, datetime as D, numpy as np
import data as Q, feat as X, model as M, minutes as B, ticks as T, tape as P
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__)); DIR = os.path.join(HERE, '../../data/walk/'); START = '2025-12-11'; MID = '2026-11-02'; END = '2026-12-22'
TREES = dict(objective='binary', learning_rate=.03, num_leaves=15, min_data_in_leaf=4000, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=50, verbosity=-1, num_threads=4); ROUNDS = 250; RIDGE = .002
WAIT = 180; LATE = 2                                  # a resting bid lives this many seconds, starting this long after the minute mark


def through(j):
    """For bids and offers placed at every minute mark: did a trade print through them within WAIT seconds, and how many contracts did?"""
    c, d = j; f = f'{B.OUT}{c}-{d}.npy'
    if not os.path.exists(f): return None
    q = np.load(f); x = T.load(c, d); base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); slot = ((x['close'] - 900 - base) // 900).astype(int)
    out = np.zeros((96, 14, 2), np.float32); hit(x['k'], x['ms'], x['p'], x['yes'], x['n'], slot, q[:, :14, 0].astype(np.float64), q[:, :14, 1].astype(np.float64), out, WAIT * 1000, LATE * 1000); return out


import numba as nb
@nb.njit(cache=True)
def hit(k, ms, p, yes, n, slot, bid, ask, out, wait, late):
    for i in range(len(k)):
        s = slot[k[i]]
        for m in range(14):
            t0 = (m + 1) * 60000 + late
            if ms[i] < t0: break
            if ms[i] >= t0 + wait: continue
            if p[i] < bid[s, m] - 1e-6: out[s, m, 0] += n[i]
            if p[i] > ask[s, m] + 1e-6: out[s, m, 1] += n[i]


def join(a, b):
    """Two contract tables one after the other."""
    r = dict(coins=a['coins'], T0=a['T0'], S=a['S'] + b['S'])
    for k in ('strike', 'res', 'bid', 'ask', 'low', 'high', 'vol'): r[k] = np.concatenate([a[k], b[k]], 1)
    r['close'] = np.concatenate([a['close'], b['close']]); return r


def build():
    os.makedirs(DIR, exist_ok=True); t0 = time.time(); a = B.load(Q.COINS, START, MID); b = Q.contracts(Q.COINS, ('new',), MID, '2026-12-21T23:59'); b = {k: (v[:, 1:] if isinstance(v, np.ndarray) and v.ndim > 1 else v) for k, v in b.items()}; b['close'] = b['close'][1:]; b['S'] = len(b['close']); n = a['S']
    # The candle file starts with the contract CLOSING at midnight; the tape files are keyed by opening time, hence the shift by one above.
    K = join(a, b); assert (np.diff(K['close']) == 900).all(); fill = np.zeros(K['res'].shape + (14, 2), np.float32)
    jobs = [(c, str(D.date.fromisoformat(START) + D.timedelta(i))) for c in Q.COINS for i in range(n // 96)]
    with ProcessPoolExecutor(4) as ex:
        for (c, d), r in zip(jobs, ex.map(through, jobs, chunksize=8)):
            if r is not None: i = (D.date.fromisoformat(d) - D.date.fromisoformat(START)).days * 96; fill[Q.COINS.index(c), i:i + 96] = r
    # After Nov 1 there is no tape: a fill needs the candle low (high) of the next three minutes to be through the quote; size from the minute volume.
    w = WAIT // 60
    for i in range(14):
        lo = np.nanmin(np.where(np.isfinite(b['low'][:, :, i + 1:i + 1 + w]), b['low'][:, :, i + 1:i + 1 + w], 9), 2); hi = np.nanmax(np.where(np.isfinite(b['high'][:, :, i + 1:i + 1 + w]), b['high'][:, :, i + 1:i + 1 + w], -9), 2); v = np.nansum(b['vol'][:, :, i + 1:i + 1 + w], 2)
        fill[:, n:, i, 0] = np.where(lo < b['bid'][:, :, i] - 1e-6, v * .25, 0); fill[:, n:, i, 1] = np.where(hi > b['ask'][:, :, i] + 1e-6, v * .25, 0)
    print('quotes and fills', round(time.time() - t0), 's', flush=True)
    F = X.spot(K, START, END, 5); q = X.quotes(K); print('spot features', round(time.time() - t0), 's', flush=True)
    np.savez(DIR + 'base.npz', close=K['close'], res=K['res'], strike=K['strike'], fill=fill, vol=K['vol'].astype(np.float32)); np.savez(DIR + 'spot.npz', **F); np.savez(DIR + 'quotes.npz', **{k: v.astype(np.float32) for k, v in q.items()}); print('saved', round(time.time() - t0), 's')


def run(months, window=None, tag=''):
    import lightgbm as lgb
    t0 = time.time(); K = dict(np.load(DIR + 'base.npz')); F = dict(np.load(DIR + 'spot.npz')); q = dict(np.load(DIR + 'quotes.npz')); A, N = K['res'].shape; slot = np.broadcast_to(np.arange(N)[None, :, None], (A, N, 14)); mins = np.broadcast_to(np.arange(1, 15)[None, None, :], slot.shape); coin = np.broadcast_to(np.arange(A)[:, None, None], slot.shape)
    y = np.repeat((K['res'] == 1)[:, :, None], 14, 2).astype(np.float32); base = (K['res'] >= 0)[:, :, None] & np.isfinite(q['mid']) & np.isfinite(q['btc']) & np.isfinite(F['d']) & np.isfinite(F['v86400']) & (mins >= 3) & (mins <= 13); price = {1: (q['ask'], q['bid']), -1: (1 - q['bid'], 1 - q['ask'])}
    js = [M.NAMES.index(n) for n in M.SIGNED]
    for mo in months:
        y0, m0 = map(int, mo.split('-')); a = Q.ts(f'{mo}-01'); b = Q.ts(f'{y0 + m0 // 12}-{m0 % 12 + 1:02d}-01'); s0, s1 = np.searchsorted(K['close'], [a + 900, b + 900]); first = 0 if not window else max(0, s0 - window * 96); tr = (np.arange(N) >= first) & (np.arange(N) < s0 - 4)
        if tr.sum() < 1000 or not base[:, s0:s1].any(): print(mo, 'skipped'); continue
        Tb, pf = M.table(K, F, q, tr); trm = base & tr[None, :, None]; tem = base & (slot >= s0) & (slot < s1); R = []; Y = []; O = []
        for s in (1, -1): m = trm & (K['fill'][..., 0 if s > 0 else 1] > 0); R.append(M.rows(Tb, m, s)); Y.append(y[m] if s > 0 else 1 - y[m]); O.append(Tb['lm'][m] * s)
        R = np.concatenate(R); Y = np.concatenate(Y); O = np.concatenate(O); n = len(Y); H = R[:, js]; w = ridge(H, Y, O); ds = lgb.Dataset(R, Y, init_score=O, free_raw_data=True); g = lgb.train(dict(TREES, seed=1), ds, ROUNDS); del R, H, ds; out = []
        for s in (1, -1):
            Rt = M.rows(Tb, tem, s); o = Tb['lm'][tem] * s; i = 0 if s > 0 else 1
            out.append(dict(slot=slot[tem].astype(np.int32), coin=coin[tem].astype(np.int8), minute=mins[tem].astype(np.int8), side=np.full(tem.sum(), s, np.int8), y=(y[tem] if s > 0 else 1 - y[tem]), ask=price[s][0][tem], bid=price[s][1][tem], size=K['fill'][..., i][tem], lin=(o + Rt[:, js] @ w).astype(np.float32), gbm=(o + g.predict(Rt, raw_score=True)).astype(np.float32)))
        np.savez_compressed(f'{DIR}pred{tag}-{mo}.npz', **{k: np.concatenate([d[k] for d in out]) for k in out[0]}); g.save_model(f'{DIR}trees{tag}-{mo}.txt'); np.save(f'{DIR}lin{tag}-{mo}.npy', w); print(mo, 'trained on', n, 'rows,', int(tr.sum() // 96), 'days; predicted', len(out[0]['slot']) * 2, round(time.time() - t0), 's', flush=True)


def ridge(H, y, base):
    """model.logistic with the normal matrix built in blocks, so a year of rows fits in memory."""
    s = H.std(0).astype(np.float64) + 1e-9; w = np.zeros(H.shape[1]); n = len(y); C = 400000
    for _ in range(12):
        G = RIDGE * w; A = RIDGE * np.eye(len(w))
        for i in range(0, n, C): Z = H[i:i + C].astype(np.float64) / s; p = 1 / (1 + np.exp(-np.clip(base[i:i + C] + Z @ w, -30, 30))); G = G + Z.T @ (p - y[i:i + C]) / n; A = A + (Z * (p * (1 - p))[:, None]).T @ Z / n
        d = np.linalg.solve(A, G); w -= d
        if np.abs(d).max() < 1e-6: break
    return w / s


if __name__ == '__main__':
    if sys.argv[1] == 'build': build()
    else:
        win = next((int(a[2:]) for a in sys.argv if a.startswith('w=')), None); run([a for a in sys.argv[2:] if '=' not in a], win, f'-w{win}' if win else '')
