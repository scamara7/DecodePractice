"""The desk's model on the 15-minute commodity markets: gold, silver, WTI, natural gas, copper, Brent, platinum, palladium.   DESK=goods python3 goods.py <step>

These markets settle on one Pyth price at the close against one at the open. The model watches Binance's futures on the same goods (agg.py) and Kalshi's trades.
The trading rule is version 4 of the coins, unchanged; frozen5.json was written before anything after November 1 was tried.

build [workers]        features: true tapes to November 1 (data/fine-goods); pub.py build makes those after, from Kalshi's public files
rows                   training rows of every day to data/exam-goods/rows-*.npy; without DESK=goods it writes the coins' to data/exam/
walk <first> <last>    the two weekly models, each trained on every day before its week; opinions to data/exam-goods/sig-<kind>-<week>.npz
trades                 the trades of every setting to data/exam-goods/now.pkl, for now.py score
"""
import os, sys, json, time, pickle, datetime as D, numpy as np, lightgbm as lgb
from concurrent.futures import ProcessPoolExecutor
import data as Q, ticks as T, fine as F, desk as K, exam as E, pub as B

R = json.load(open(os.path.join(E.HERE, 'frozen4.json'))); V5 = json.load(open(os.path.join(E.HERE, 'frozen5.json'))); COIN = E.OUT.replace('-goods', '')


def have():
    """Days with archived tapes. The markets were listed one after the other, so the first days have only three."""
    on = {}
    for f in os.listdir(T.DIR):
        if f.endswith('.bin') and f[:-15] in Q.COINS: on.setdefault(f[-14:-4], set()).add(f[:-15])
    return [d for d in sorted(on) if 'GOLD' in on[d]]


def rows(folder, start, since=None):
    """Training rows of the days before `start` (from `since`), weighted by age."""
    n = np.load(folder + 'rows-n.npy'); ds = np.load(folder + 'rows-days.npy'); b = n[np.searchsorted(ds, start)]; a = n[np.searchsorted(ds, since)] if since else 0; age = np.repeat([(D.date.fromisoformat(start) - D.date.fromisoformat(d)).days for d in ds], np.diff(n))[a:b]
    X, Y, W, L = (np.asarray(np.load(folder + f'rows-{k}.npy', mmap_mode='r')[a:b]) for k in 'XYWL'); return X, Y, W * .5 ** (age / R['half_life']), L


def model(start, kind, threads=2):
    f = f'{E.OUT}model-{kind}-{start}.pkl'
    if os.path.exists(f): lin, g = pickle.load(open(f, 'rb')); return lin, lgb.Booster(model_str=g)
    z = rows(E.OUT, start)
    if kind == 'both': c = rows(COIN, start, str(D.date.fromisoformat(start) - D.timedelta(120))); z = [np.concatenate(p) for p in zip(z, (c[0][::2], c[1][::2], c[2][::2] / 1.5, c[3][::2]))]; del c
    X, Y, W, L = z; lin = K.ridge(X, Y, W, L, R['ridge']); g = lgb.train(dict(R['trees'], seed=1, num_threads=threads, min_data_in_leaf=max(1500, len(Y) // 400)), lgb.Dataset(X, Y, weight=W, init_score=L), R['rounds'])
    pickle.dump((lin, g.model_to_string()), open(f, 'wb')); return lin, g


def week(a):
    start, days, kind = a; t = time.time(); f = f'{E.OUT}sig-{kind}-{start}.npz'
    if os.path.exists(f): return
    m = model(start, kind); out = {}
    for d in days: (B.use if d > '2026-11-01' else B.back)(); out[d] = K.predict(m, d)
    np.savez(f, **out); print(kind, start, f'{time.time() - t:.0f} s', flush=True)


def walk(first, last):
    ds = [str(d) for d in np.load(E.OUT + 'rows-days.npy')]; jobs = []; a = D.date.fromisoformat(first)
    while str(a) <= last: b = a + D.timedelta(R['retrain_days']); jobs += [(str(a), [d for d in ds if str(a) <= d < str(b) and d <= last], k) for k in ('goods', 'both')]; a = b
    with ProcessPoolExecutor(2) as ex: list(ex.map(week, [j for j in jobs if j[1]]))


def opinions(first, last):
    """{day: the average of both models}"""
    S = {k: {} for k in ('goods', 'both')}
    for k in S:
        for f in sorted(os.listdir(E.OUT)):
            if f.startswith(f'sig-{k}-') and f.endswith('.npz'): z = np.load(E.OUT + f); S[k].update({d: z[d] for d in z.files if first <= d <= last})
    return {d: (S['goods'][d] + S['both'][d]) / 2 for d in sorted(S['goods'])}


if __name__ == '__main__':
    t = time.time(); os.makedirs(E.OUT, exist_ok=True); step = sys.argv[1]
    if step == 'build':
        todo = [d for d in have() if d <= '2026-11-01' and not os.path.exists(f'{F.OUT}{d}.npz')]
        with ProcessPoolExecutor(int((sys.argv + [3])[2])) as ex: n = sum(ex.map(F.day, todo))
        print('built', n, 'of', len(todo), round(time.time() - t), 's')
    elif step == 'rows':
        import now as N
        z = N.rows(R, V5['last']); [np.save(f'{E.OUT}rows-{k}.npy', z[k]) for k in z]; print(len(z['Y']), 'rows', len(z['days']), 'days', round(time.time() - t), 's')
    elif step == 'walk': walk(*sys.argv[2:4])
    elif step == 'trades':
        import now as N
        S = opinions('2026-09-01', V5['last']); N.save(R, {d: v for d, v in S.items() if d <= '2026-11-01'}, {d: v for d, v in S.items() if d >= V5['first']})
