"""The sealed exam: April 1 to October 2, 2026, traded by models that had only seen earlier days.

python3 exam.py freeze          writes frozen.json; commit it before going on
python3 exam.py peek            first look, on every fourth day only (the first ones downloaded)
python3 exam.py run             all days: one model per week, trained on every day before it
python3 exam.py score [tag]     the verdict, and what a $25,000 account would have done month by month; writes public/goal.json
The rule was chosen on October 3 to November 1. Nothing before October 3 was used to choose it; those days were only ever training data.
If the first look leads to a change, the days it used stop counting and the verdict comes from the other three quarters.
"""
import sys, os, json, time, datetime as D, numpy as np, pickle, lightgbm as lgb
from concurrent.futures import ProcessPoolExecutor
import data as Q, fine as F, desk as K, goal as G

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../data/exam/'); FROZEN = os.path.join(HERE, 'frozen.json'); SIZES = (100., 200., 300., 400., 600., 800.)
RULE = dict(first='2026-04-01', last='2026-10-02', retrain_days=7, coins=F.ALT, enter=.04, keep=.03, kappa=1., reaction_ms=2000, queue=1., crowd=1., from_second=240, to_second=765, mix=.5, train_every=2, half_life=60,
            trees=dict(K.TREES), rounds=K.ROUNDS, ridge=K.RIDGE, size=200, cap=800, halve_at=G.HALF, stop_at=G.STOP, bankroll=G.CASH,
            passes='profit per contract above zero with z over 1.96, every 15-minute window counted once', features=F.NAMES)
ALLROWS = {}


def setting(r, want, **kw): return dict(dict(lo=r['from_second'], hi=r['to_second'], e0=r['enter'], keep=r['keep'], kappa=r['kappa'], lat=r['reaction_ms'], q=r['queue'], mm=r['crowd'], w=r['mix'], want=want), **kw)


def on_disk(a, b, fourth=False): return [d for d in (f[:-4] for f in sorted(os.listdir(F.OUT)) if f.endswith('.npz') and 'tmp' not in f) if a <= d <= b and (not fourth or first_batch(d))]


def first_batch(d): return (D.date.fromisoformat(d) - D.date(1970, 1, 1)).days % 4 == 0 or d >= '2026-10-03'


def gather(days, r):
    """Training rows of all days in one block, in date order, with the row number where each day starts."""
    n = [0]; parts = []
    with ProcessPoolExecutor(4) as ex:
        for p in ex.map(one, [(d, r['train_every']) for d in days]): parts.append(p); n.append(n[-1] + len(p[1]))
    X = np.empty((n[-1], len(F.NAMES)), np.float32); Y = np.empty(n[-1], np.float32); W = Y.copy(); L = Y.copy()
    for i, p in enumerate(parts): X[n[i]:n[i + 1]], Y[n[i]:n[i + 1]], W[n[i]:n[i + 1]], L[n[i]:n[i + 1]] = p; parts[i] = None
    return X, Y, W, L, np.array(n)


def one(a): d, every = a; return K.load([d], every=every)


def week(a):
    """Trains on every row before `start`, trades the days given, returns {setting name: trades}."""
    start, days, r, extra = a; X, Y, W, L, n, all_days = (ALLROWS[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); m = n[np.searchsorted(all_days, start)]; x, y, w, b = X[:m], Y[:m], W[:m], L[:m]; t = time.time()
    if r['half_life']: age = np.repeat([(D.date.fromisoformat(start) - D.date.fromisoformat(d)).days for d in all_days], np.diff(n))[:m]; w = w * .5 ** (age / r['half_life'])
    lin = K.ridge(x, y, w, b, r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=2, min_data_in_leaf=max(1500, m // 400)), lgb.Dataset(x, y, weight=w, init_score=b), r['rounds']); sig = {d: K.predict((lin, g), d) for d in days}
    grid = {f'{int(s)}': setting(r, s) for s in SIZES}; grid.update({k: setting(r, 200., **v) for k, v in extra.items()}); rows = {k: [] for k in grid}
    for c in r['coins']:
        for d in days:
            z = K.trade((c, d, sig[d][F.ALT.index(c)], list(grid.values())))
            if z: [rows[k].append(v) for k, v in zip(grid, z)]
    print(start, f'trained on {m:,} rows of {np.searchsorted(all_days, start)} days, traded {len(days)} days, {time.time() - t:.0f} s', flush=True); return start, {k: np.concatenate(v) if v else np.empty((0, 10)) for k, v in rows.items()}


STRESS = {'reaction 1 s': dict(lat=1000), 'reaction 5 s': dict(lat=5000), 'three times the queue': dict(q=3.), 'volume-limited fills': dict(mm=0.), 'never pulled between looks': dict(kappa=0.), 'enter at 5c': dict(e0=.05, keep=.04), 'enter at 3c': dict(e0=.03, keep=.02), 'linear model alone': dict(w=1.), 'trees alone': dict(w=0.)}


def run(r, first, last, tag, workers=2, fourth=False):
    os.makedirs(OUT, exist_ok=True); days = on_disk('2025-12-11', last, fourth); t = time.time(); X, Y, W, L, n = gather(days, r); ALLROWS.update(X=X, Y=Y, W=W, L=L, n=n, days=np.array(days)); print(f'{len(days)} days, {len(Y):,} rows, {time.time() - t:.0f} s', flush=True); jobs = []; a = D.date.fromisoformat(first)
    while str(a) <= last: b = a + D.timedelta(r['retrain_days']); w = [d for d in days if str(a) <= d < str(b) and d <= last]; w and jobs.append((str(a), w, r, STRESS)); a = b
    with ProcessPoolExecutor(workers) as ex: R = dict(ex.map(week, jobs[::-1]))
    out = {k: np.concatenate([R[s][k] for s in sorted(R)]) for k in next(iter(R.values()))}; pickle.dump(out, open(f'{OUT}{tag}.pkl', 'wb')); print('done', f'{time.time() - t:.0f} s'); return out


def show(T, name=''):
    for k, r in T.items(): print(f'{name}{k:28s}', K.line(r, float(k) if k.isdigit() else 200.))


MONTHS = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'); DAY0 = D.date(2025, 12, 11).toordinal()


def date(slot): return D.date.fromordinal(DAY0 + int(slot) // 96)


def stats(t):
    """Trades, contracts, profit per contract, return on money risked, z with every 15-minute window counted once, share of days up."""
    e = t[:, 2] * t[:, 4] - t[:, 3]; s = t[:, 1].astype(int); c = np.bincount(s, weights=e); d = np.bincount(s // 96, weights=e)[np.unique(s // 96)]
    return dict(n=len(t), days=len(d), cents=100 * e.sum() / t[:, 4].sum(), ret=100 * e.sum() / t[:, 3].sum(), z=e.sum() / np.sqrt((c ** 2).sum()), up=100 * (d > 0).mean(), day=d.mean(), win=100 * t[:, 2].mean(), price=100 * t[:, 3].sum() / t[:, 4].sum())


def monthly(T, n, extra=0., cap=800.):
    """Every calendar month from $25,000: where it ended, its worst fall, and the account after each day."""
    W = {float(k): v for k, v in T.items() if k.isdigit()}; m = {w: np.array([date(s).strftime('%Y-%m') for s in range(0, int(v[:, 1].max()) + 1, 96)])[v[:, 1].astype(int) // 96] for w, v in W.items()}; out = []
    for x in sorted(set(m[max(W)])):
        t = {w: W[w][m[w] == x] for w in W}; path, low = G.month(t, n, cap=cap, extra=extra); days = np.unique(np.concatenate([a[:, 1] for a in t.values()]) // 96)
        s = stats(t[200.]); out.append(dict(month=x, days=len(days), mult=float(path[-1] / G.CASH), fall=float(low), path=[round(float(v)) for v in path[np.linspace(0, len(path) - 1, min(len(path), 120)).astype(int)]], n=s['n'], cents=s['cents'], z=s['z'], up=s['up']))
    return out


if __name__ == '__main__':
    if sys.argv[1] == 'freeze': json.dump(RULE, open(FROZEN, 'w'), indent=1); print('frozen')
    else:
        r = json.load(open(FROZEN))
        if sys.argv[1] == 'run': run(r, r['first'], r['last'], 'sealed')
        elif sys.argv[1] == 'peek': run(r, r['first'], r['last'], 'peek', fourth=True)
        else: show(pickle.load(open(OUT + (sys.argv + ['sealed'])[2] + '.pkl', 'rb')))
