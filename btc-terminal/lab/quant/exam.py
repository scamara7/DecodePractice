"""The sealed exam: every day from April 1 to October 2, 2026, traded by models that had only seen earlier days.

python3 exam.py freeze          writes frozen.json; commit it before going on
python3 exam.py run             one model per week, trained on every day before it; saves the trades of each week in data/exam/
python3 exam.py score           the verdict, and what a $25,000 account would have done month by month
Nothing before October 3 was used to choose the rule. Months before the exam week are only ever training data.
"""
import sys, os, json, time, datetime as D, numpy as np, pickle, lightgbm as lgb
from concurrent.futures import ProcessPoolExecutor
import data as Q, fine as F, desk as K, goal as G

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../data/exam/'); FROZEN = os.path.join(HERE, 'frozen.json'); SIZES = (100., 200., 300., 400., 600., 800.)
RULE = dict(first='2026-04-01', last='2026-10-02', retrain_days=7, coins=F.ALT, enter=.04, keep=.03, kappa=1., reaction_ms=2000, queue=1., crowd=1., from_second=240, to_second=765, mix=.5, train_every=2, half_life=None,
            trees=dict(K.TREES), rounds=K.ROUNDS, ridge=K.RIDGE, size=200, cap=800, halve_at=G.HALF, stop_at=G.STOP, bankroll=G.CASH,
            passes='profit per contract above zero with z over 1.96, every 15-minute window counted once', features=F.NAMES)
ALLROWS = {}


def setting(r, want, **kw): return dict(dict(lo=r['from_second'], hi=r['to_second'], e0=r['enter'], keep=r['keep'], kappa=r['kappa'], lat=r['reaction_ms'], q=r['queue'], mm=r['crowd'], w=r['mix'], want=want), **kw)


def on_disk(a, b): return [f[:-4] for f in sorted(os.listdir(F.OUT)) if f.endswith('.npz') and 'tmp' not in f and a <= f[:-4] <= b]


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


def run(r, first, last, tag, workers=2):
    os.makedirs(OUT, exist_ok=True); days = on_disk('2025-12-11', last); t = time.time(); X, Y, W, L, n = gather(days, r); ALLROWS.update(X=X, Y=Y, W=W, L=L, n=n, days=np.array(days)); print(f'{len(days)} days, {len(Y):,} rows, {time.time() - t:.0f} s', flush=True); jobs = []; a = D.date.fromisoformat(first)
    while str(a) <= last: b = a + D.timedelta(r['retrain_days']); w = [d for d in days if str(a) <= d < str(b) and d <= last]; w and jobs.append((str(a), w, r, STRESS)); a = b
    with ProcessPoolExecutor(workers) as ex: R = dict(ex.map(week, jobs[::-1]))
    out = {k: np.concatenate([R[s][k] for s in sorted(R)]) for k in next(iter(R.values()))}; pickle.dump(out, open(f'{OUT}{tag}.pkl', 'wb')); print('done', f'{time.time() - t:.0f} s'); return out


def show(T, name=''):
    for k, r in T.items(): print(f'{name}{k:28s}', K.line(r, float(k) if k.isdigit() else 200.))


if __name__ == '__main__':
    if sys.argv[1] == 'freeze': json.dump(RULE, open(FROZEN, 'w'), indent=1); print('frozen')
    else:
        r = json.load(open(FROZEN))
        if sys.argv[1] == 'run': run(r, r['first'], r['last'], 'sealed')
        else: show(pickle.load(open(OUT + 'sealed.pkl', 'rb')))
