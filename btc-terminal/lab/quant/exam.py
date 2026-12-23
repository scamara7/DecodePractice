"""The sealed exam: April 1 to October 2, 2026, traded by models that had only seen earlier days.

python3 exam.py freeze          writes frozen.json; commit it before going on
python3 exam.py run             one model per week, trained on every day before it; October is replayed too, as practice
python3 exam.py score           the verdict, and what a $25,000 account would have done month by month; writes public/goal.json
python3 exam.py placebo         the same orders on the same days with each day's opinions swapped for another day's: must lose; added to goal.json

How the rule came about. Version 1 was chosen on October 3 to November 1 and frozen (commit b24343e). A first look at every fourth day of the
exam months gave +1.70c per contract, z 3.8, but only +1.16c, z 2.6 once fills were made stricter (orders.trade, `strict`). Version 2 trains and
trades with strict fills, asks for 5c instead of 4c, leans on the trees, and shrinks orders when many coins point the same way. It was chosen on
those first-look days and October, so they no longer count: the verdict comes from the other three quarters of the days, never looked at before.
"""
import sys, os, json, time, datetime as D, numpy as np, pickle, lightgbm as lgb
from concurrent.futures import ProcessPoolExecutor
import data as Q, fine as F, desk as K, goal as G

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../data/exam' + Q.PLACE); FROZEN = os.path.join(HERE, 'frozen.json'); SIZES = (100., 200., 300., 400., 600., 800.)
RULE = dict(name='v2', first='2026-04-01', last='2026-10-02', retrain_days=7, coins=F.ALT, enter=.05, keep=.04, kappa=1., reaction_ms=2000, queue=1., crowd=1., strict=1, fills='hard', rho=.4, from_second=240, to_second=765, mix=.2, train_every=2,
            half_life=60, trees=dict(K.TREES), rounds=K.ROUNDS, ridge=K.RIDGE, size=400, cap=800, halve_at=G.HALF, stop_at=G.STOP, bankroll=G.CASH,
            passes='on the unseen days: profit per contract above zero with z over 1.96 at 400 contracts, every 15-minute window counted once', features=F.NAMES)
ALLROWS = {}


def setting(r, want, **kw): return dict(dict(lo=r['from_second'], hi=r['to_second'], e0=r['enter'], keep=r['keep'], kappa=r['kappa'], lat=r['reaction_ms'], q=r['queue'], mm=r['crowd'], w=r['mix'], strict=r.get('strict', 0), rho=r.get('rho', 0), want=want, shape=r.get('shape')), **kw)


def on_disk(a, b, fourth=False): return [d for d in (f[:-4] for f in sorted(os.listdir(F.OUT)) if f.endswith('.npz') and 'tmp' not in f) if a <= d <= b and (not fourth or first_batch(d))]


def first_batch(d): return (D.date.fromisoformat(d) - D.date(1970, 1, 1)).days % 4 == 0 or d >= '2026-10-03'


def gather(days, r):
    """Training rows of all days in one block, in date order, with the row number where each day starts."""
    n = [0]; parts = []
    with ProcessPoolExecutor(4) as ex:
        for p in ex.map(one, [(d, r['train_every'], r.get('fills', 'fill')) for d in days]): parts.append(p); n.append(n[-1] + len(p[1]))
    X = np.empty((n[-1], len(F.NAMES)), np.float32); Y = np.empty(n[-1], np.float32); W = Y.copy(); L = Y.copy()
    for i, p in enumerate(parts): X[n[i]:n[i + 1]], Y[n[i]:n[i + 1]], W[n[i]:n[i + 1]], L[n[i]:n[i + 1]] = p; parts[i] = None
    return X, Y, W, L, np.array(n)


def one(a): d, every, fills = a; return K.load([d], every=every, fills=fills)


def week(a):
    """Trains on every row before `start`, trades the days given, returns {setting name: trades}."""
    start, days, r, extra = a; X, Y, W, L, n, all_days = (ALLROWS[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); m = n[np.searchsorted(all_days, start)]; x, y, w, b = X[:m], Y[:m], W[:m], L[:m]; t = time.time()
    if r['half_life']: age = np.repeat([(D.date.fromisoformat(start) - D.date.fromisoformat(d)).days for d in all_days], np.diff(n))[:m]; w = w * .5 ** (age / r['half_life'])
    lin = K.ridge(x, y, w, b, r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=2, min_data_in_leaf=max(1500, m // 400)), lgb.Dataset(x, y, weight=w, init_score=b), r['rounds']); sig = {d: K.predict((lin, g), d) for d in days}
    np.savez(f"{OUT}sig-{r.get('name', 'v1')}-{start}-{len(days)}.npz", **sig)      # the model's opinions, to replay under other fill assumptions
    grid = {f'{int(s)}': setting(r, s) for s in SIZES}; grid.update({k: setting(r, 400., **v) for k, v in extra.items()}); rows = {k: [] for k in grid}
    for c in r['coins']:
        for d in days:
            z = K.trade((c, d, sig[d], list(grid.values())))
            if z: [rows[k].append(v) for k, v in zip(grid, z)]
    print(start, f'trained on {m:,} rows of {np.searchsorted(all_days, start)} days, traded {len(days)} days, {time.time() - t:.0f} s', flush=True); return start, {k: np.concatenate(v) if v else np.empty((0, 10)) for k, v in rows.items()}


STRESS = {'reaction 1 s': dict(lat=1000), 'reaction 5 s': dict(lat=5000), 'three times the queue': dict(q=3.), 'volume-limited fills': dict(mm=0.), 'looser fills': dict(strict=0), 'never pulled between looks': dict(kappa=0.), 'enter at 4c': dict(e0=.04, keep=.03), 'enter at 6c': dict(e0=.06, keep=.05),
          'linear model alone': dict(w=1.), 'trees alone': dict(w=0.), 'full size always': dict(rho=0.)}      # all at 400 contracts


def run(r, first, last, tag, workers=2, fourth=False):
    os.makedirs(OUT, exist_ok=True); days = on_disk('2025-12-11', last, fourth); t = time.time(); X, Y, W, L, n = gather(days, r); ALLROWS.update(X=X, Y=Y, W=W, L=L, n=n, days=np.array(days)); print(f'{len(days)} days, {len(Y):,} rows, {time.time() - t:.0f} s', flush=True); jobs = []; a = D.date.fromisoformat(first)
    while str(a) <= last: b = a + D.timedelta(r['retrain_days']); w = [d for d in days if str(a) <= d < str(b) and d <= last]; w and jobs.append((str(a), w, r, STRESS)); a = b
    with ProcessPoolExecutor(workers) as ex: R = dict(ex.map(week, jobs[::-1]))
    out = {k: np.concatenate([R[s][k] for s in sorted(R)]) for k in next(iter(R.values()))}; pickle.dump(out, open(f'{OUT}{tag}.pkl', 'wb')); print('done', f'{time.time() - t:.0f} s'); return out


def show(T, name=''):
    for k, r in T.items(): print(f'{name}{k:28s}', K.line(r, float(k) if k.isdigit() else 400.))


DAY0 = D.date(2025, 12, 11).toordinal()


def date(slot): return D.date.fromordinal(DAY0 + int(slot) // 96)


def pick(t, ok):
    """The trades of the days for which ok('2026-04-01') is true."""
    d = t[:, 1].astype(int) // 96; good = {x: ok(str(D.date.fromordinal(DAY0 + int(x)))) for x in np.unique(d)}; return t[[good[x] for x in d]]


def stats(t):
    """Trades, days, profit per contract, return on money risked, z with every 15-minute window counted once, share of days up."""
    e = t[:, 2] * t[:, 4] - t[:, 3]; s = t[:, 1].astype(int); c = np.bincount(s, weights=e); d = np.bincount(s // 96, weights=e)[np.unique(s // 96)]
    return dict(n=len(t), days=len(d), cents=100 * e.sum() / t[:, 4].sum(), ret=100 * e.sum() / t[:, 3].sum(), z=e.sum() / np.sqrt((c ** 2).sum()), up=100 * (d > 0).mean(), day=d.mean(), win=100 * t[:, 2].mean(), price=100 * t[:, 3].sum() / t[:, 4].sum())


def calibration(t, bins=((5, 6), (6, 7), (7, 9), (9, 100))):
    """Does the model keep its word? What it said each order was worth when it was placed, against what the filled orders really made."""
    said = 100 * t[:, 8]; got = 100 * (t[:, 2] - t[:, 3] / t[:, 4]); p = 100 * (t[:, 8] + t[:, 9]); w = t[:, 4]; av = lambda x, m: float((x[m] * w[m]).sum() / w[m].sum()); out = dict(said=[], odds=[])
    for a, b in bins: m = (said >= a) & (said < b); m.sum() >= 50 and out['said'].append(dict(least=a, n=int(m.sum()), said=av(said, m), got=av(got, m)))
    for a in range(0, 100, 20): m = (p >= a) & (p < a + 20); m.sum() >= 50 and out['odds'].append(dict(least=a, n=int(m.sum()), said=av(p, m), won=av(100 * t[:, 2], m)))
    return out


def monthly(T, n, extra=0., cap=800.):
    """Every calendar month from $25,000: where it ended, its worst fall, and the path of the account."""
    W = {float(k): v for k, v in T.items() if k.isdigit()}; out = []
    for x in sorted({str(date(s))[:7] for s in np.unique(W[max(W)][:, 1])}):
        t = {w: pick(v, lambda d: d[:7] == x) for w, v in W.items()}; path, low = G.month(t, n, cap=cap, extra=extra); s = stats(t[float(n)])
        out.append(dict(month=x, days=s['days'], mult=float(path[-1] / G.CASH), fall=float(low), path=[round(float(v)) for v in path[np.linspace(0, len(path) - 1, min(len(path), 120)).astype(int)]], n=s['n'], cents=s['cents'], z=s['z'], up=s['up']))
    return out


WORDS = {'reaction 1 s': 'Orders take 1 second', 'reaction 5 s': 'Orders take 5 seconds', 'three times the queue': 'Three times the queue', 'volume-limited fills': 'Never more than really traded', 'looser fills': 'Easier fills', 'never pulled between looks': 'Never pulling early',
         'enter at 4c': 'Looser: 4¢ of value', 'enter at 6c': 'Pickier: 6¢ of value', 'linear model alone': 'Simple model alone', 'trees alone': 'Tree model alone', 'full size always': 'Same size every time'}


def cautious(t, n, months):
    """The same months if an order never gets more contracts than really changed hands at its price or below. One order size only, scaled with the account."""
    out = {}
    for x in months: p, low = G.month({float(n): pick(t, lambda d: d[:7] == x)}, n); out[x] = dict(mult=float(p[-1] / G.CASH), fall=float(low))
    return out


def report(tag='sealed', most=25, some=20):
    """Everything the page shows. `T`: all days of the exam months; `U`: only the days nobody had looked at; `P`: October, where the rule was tuned."""
    r = json.load(open(FROZEN)); A = pickle.load(open(f'{OUT}{tag}.pkl', 'rb')); n = r['size']; k = str(n); T, U, P = ({w: pick(t, ok) for w, t in A.items()} for ok in (lambda d: d <= r['last'], lambda d: d <= r['last'] and not first_batch(d), lambda d: '2026-10-01' <= d <= '2026-10-31'))
    main = stats(U[k]); main['pass'] = bool(main['cents'] > 0 and main['z'] > 1.96); full = lambda M, least: [m for m in M if m['days'] >= least]; M = full(monthly(T, n), most); V = full(monthly(U, n), some); one = lambda M: dict(doubled=sum(m['mult'] >= 2 for m in M), of=len(M), mean=float(np.mean([m['mult'] for m in M])), fall=max(m['fall'] for m in M))
    sizes = []
    for q in (100, 200, 300, 400, 600):
        m, f = G.resample({float(w): t for w, t in U.items() if w.isdigit()}, q, times=300); sizes.append(dict(size=q, **one(full(monthly(T, q), most)), year=dict(mean=float(m.mean()), doubled=float(12 * (m >= 2).mean()), nine=float(((m >= 2).sum(1) >= 9).mean()), fall=float(np.median(f.max(1))), bad=float(np.quantile(f.max(1), .9)))))
    c = cautious(A['volume-limited fills'], n, [m['month'] for m in M] + ['2026-10'])
    out = dict(rule={x: r[x] for x in ('first', 'last', 'enter', 'keep', 'reaction_ms', 'retrain_days', 'size', 'cap', 'halve_at', 'stop_at')}, exam=main, all=stats(T[k]), practice=stats(P[k]) if len(P[k]) else None, goal=one(M), goalUnseen=one(V), months=[dict(m, strictest=c[m['month']]) for m in M + [dict(m, practice=True) for m in full(monthly(P, n), most)]], unseen=[dict(month=m['month'], days=m['days'], mult=m['mult'], cents=m['cents'], z=m['z']) for m in V],
               stress=[dict(name=WORDS[x], **stats(U[x])) for x in WORDS], calibration=calibration(U[k]), coins=[dict(coin=x, **stats(t)) for x in r['coins'] for t in [U[k][U[k][:, 0] == Q.COINS.index(x)]] if len(t) > 50], sizes=sizes, worse={str(x): one(full(monthly(T, n, extra=x / 100), most)) for x in (.5, 1.)})
    return json.loads(json.dumps(out, default=float))


def placebo(r, ok, shift=1, want=400.):
    """Is the profit knowledge, or does the simulator hand it out? Every coin and moment gets the model's view from `shift` days later, added to today's
    price. The orders look just like the real ones but know nothing."""
    S = {}; files = sorted(f for f in os.listdir(OUT) if f.startswith(f"sig-{r['name']}-") and f.endswith('.npz'))
    for f in files: z = np.load(OUT + f); S.update({d: z[d] for d in z.files if ok(d)})
    days = sorted(S); i = F.NAMES.index('lm'); own = {}; Z = {}
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., i]; own[d] = np.stack([x, -x], -1)[..., None]
    for k, d in enumerate(days): o = days[(k + shift) % len(days)]; Z[d] = (own[d] + np.nan_to_num(S[o] - own[o])).astype(np.float32)
    return stats(K.run(Z, [setting(r, want)])[0])


if __name__ == '__main__':
    if sys.argv[1] == 'freeze': json.dump(RULE, open(FROZEN, 'w'), indent=1); print('frozen')
    elif sys.argv[1] == 'run': r = json.load(open(FROZEN)); run(r, r['first'], '2026-11-01', 'sealed')
    elif sys.argv[1] == 'placebo':
        r = json.load(open(FROZEN)); f = os.path.join(HERE, '../../public/goal.json'); R = json.load(open(f)); R['placebo'] = json.loads(json.dumps(placebo(r, lambda d: r['first'] <= d <= r['last'] and not first_batch(d)), default=float)); json.dump(R, open(f, 'w')); print({k: round(v, 2) for k, v in R['placebo'].items()})
    else:
        R = report(); f = os.path.join(HERE, '../../public/goal.json'); old = json.load(open(f)) if os.path.exists(f) else {}; R.update({k: old[k] for k in ('placebo', 'speed', 'now') if k in old}); json.dump(R, open(f, 'w')); e = R['exam']; print('PASSED' if e['pass'] else 'FAILED', {k: round(v, 2) for k, v in e.items()})
        for m in R['months']: print(m['month'], 'practice' if m.get('practice') else '', f"x{m['mult']:.2f}, worst fall {100 * m['fall']:.0f}%, {m['n']} trades, {m['cents']:+.2f}c, z {m['z']:+.2f}, strictest fills x{m['strictest']['mult']:.2f} -{100 * m['strictest']['fall']:.0f}%")
        for k in ('goal', 'goalUnseen', 'worse', 'sizes', 'stress', 'coins', 'calibration'): print(k, json.dumps(R[k]))
