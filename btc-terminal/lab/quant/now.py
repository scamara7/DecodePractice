"""The desk as it trades now: version 4, month by month, and its test on November 3 to December 21, 2026.

The exam (exam.py) was passed by version 2, but its 5 cent orders became rare as Kalshi's prices sped up. What came next:
- Version 3 (frozen3.json) asks for 3 cents. Chosen on August to October, tried on November 3 to December 21: +1.4 cents a contract, z 2.6.
- Version 4 (frozen4.json) shapes bets by their risk (desk.shape) and halves them from 8 to 16 UTC. Chosen on April to October, where daily profit over
  its spread rose from 0.65 to 0.82. On November 3 to December 21 it made as much as version 3, not more: +0.9 cents on more contracts, z 2.2.
Both use the same weekly models. The tapes after November 1 are rebuilt from Kalshi's public files (pub.py).

python3 now.py run         weekly models for November 3 to December 21, each trained on every day before
python3 now.py score       month by month from $25,000, and the test; adds "now" to public/goal.json
"""
import sys, os, json, time, pickle, datetime as D, numpy as np
from concurrent.futures import ProcessPoolExecutor
import lightgbm as lgb, fine as F, desk as K, exam as E, goal as G, pub as B

RULE = os.path.join(E.HERE, 'frozen4.json'); SIG = E.OUT + 'sig-v3.npz'; SIZES = (100., 200., 300., 400., 600., 800.); ROWS = {}


def week(a):
    start, days, r = a; X, Y, W, L, n, ds = (ROWS[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); m = n[np.searchsorted(ds, start)]; t = time.time(); age = np.repeat([(D.date.fromisoformat(start) - D.date.fromisoformat(d)).days for d in ds], np.diff(n))[:m]; w = W[:m] * .5 ** (age / r['half_life'])
    lin = K.ridge(X[:m], Y[:m], w, L[:m], r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=2, min_data_in_leaf=max(1500, m // 400)), lgb.Dataset(X[:m], Y[:m], weight=w, init_score=L[:m]), r['rounds']); B.use(); print(start, f'trained on {m:,} rows, {time.time() - t:.0f} s', flush=True); return {d: K.predict((lin, g), d) for d in days}


def rows(r, last):
    """Training rows of every day up to `last`: true tapes to November 1, rebuilt ones after."""
    B.back(); old = E.on_disk('2025-12-11', '2026-11-01'); A = E.gather(old, r); B.use(); new = E.on_disk('2026-11-02', last); C = E.gather(new, r); B.back(); return dict(zip(('X', 'Y', 'W', 'L'), (np.concatenate([a, c]) for a, c in zip(A, C)))) | dict(n=np.concatenate([A[4], A[4][-1] + C[4][1:]]), days=np.array(old + new))


def run(r):
    ROWS.update(rows(r, r['last'])); jobs = []; a = D.date.fromisoformat(r['first'])
    while str(a) <= r['last']: b = a + D.timedelta(r['retrain_days']); jobs.append((str(a), [d for d in ROWS['days'] if str(a) <= d < str(b)], r)); a = b
    with ProcessPoolExecutor(2) as ex: S = {d: v for s in ex.map(week, jobs) for d, v in s.items()}
    np.savez(SIG, **S)


def settings(r):
    """Every way the trades are played: as the rule says, only what was really traded, other bots always in front, orders that take 5 seconds, and bets of one size (version 3)."""
    s = lambda w, **kw: E.setting(r, w, **kw); out = {}
    for w in SIZES: out['usual', w] = s(w); out['real', w] = s(w, mm=0.); out['behind', w] = s(w, last=1); out['slow', w] = s(w, lat=5000); out['flat', w] = s(w, shape=None)
    for w in (200., 400.): out['fast', w] = s(w, lat=1000)
    return out


def save(r, true, rebuilt):
    """Trades every setting on the days with true tapes and on the rebuilt ones, and the rebuilt ones once more with the next day's opinions: those must lose,
    or the rebuilt tape hands out money. Opinions: {day: desk.predict(...)}. Writes {(setting, size): table} to now.pkl."""
    t = time.time(); g = settings(r); B.back(); a = K.run(true, list(g.values())); B.use(); b = K.run(rebuilt, list(g.values())); T = {k: np.concatenate(x) for k, x in zip(g, zip(a, b))}; days = sorted(rebuilt); i = F.NAMES.index('lm'); own = {}
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., i]; own[d] = np.stack([x, -x], -1)[..., None]
    T.update({('shuffled', w): x for w, x in zip((200., 400.), K.run({d: (own[d] + np.nan_to_num(rebuilt[o] - own[o])).astype(np.float32) for d, o in zip(days, days[1:] + days[:1])}, [E.setting(r, 200.), E.setting(r, 400.)]))}); B.back(); pickle.dump(T, open(E.OUT + 'now.pkl', 'wb')); print(len(true), '+', len(rebuilt), 'days,', len(T), f'tables, {time.time() - t:.0f} s')


def trades(r):
    """The coins from April 1, with the weekly models' opinions."""
    S = {}
    for f in sorted(os.listdir(E.OUT)):
        if f.startswith('sig-v2-') and f.endswith('.npz'): z = np.load(E.OUT + f); S.update({d: z[d] for d in z.files})
    z = np.load(SIG); save(r, S, {d: z[d] for d in z.files})


def account(tables, n, month, cap=800., extra=0.):
    p, low = G.month({w: E.pick(t, lambda d: d[:7] == month) for w, t in tables.items()}, n, cap=cap, extra=extra); return dict(mult=float(p[-1] / G.CASH), fall=float(low))


def ahead(tables, n, since, cap=800.):
    """A year of days drawn at random from those since `since`: what to expect if the market stays as it was then."""
    m, f = G.resample({w: E.pick(t, lambda d: d >= since) for w, t in tables.items()}, n, times=400, cap=cap); return dict(size=n, since=since, mean=float(m.mean()), middle=float(np.median(m)), doubled=float(12 * (m >= 2).mean()), nine=float(((m >= 2).sum(1) >= 9).mean()), down=float((m < 1).mean()), fall=float(np.median(f.max(1))), bad=float(np.quantile(f.max(1), .9)))


def score(r, v3, v2):
    s = lambda rule, w=400., **kw: E.setting(rule, w, **kw); grid = [s(r, w) for w in SIZES] + [s(r, mm=0.), s(r, lat=5000), s(r, lat=1000), s(r, q=3.), s(v2)] + [s(v3, w) for w in SIZES]; T = trades(grid); pickle.dump(T, open(E.OUT + 'now.pkl', 'wb')); A = dict(zip(SIZES, T)); real, slow, fast, queue, locked = T[6:11]; plain = dict(zip(SIZES, T[11:]))
    test = lambda t: E.stats(E.pick(t, lambda d: d >= r['first'])); main = test(A[400.]); main['pass'] = bool(main['cents'] > 0 and main['z'] > 1.96); M = []
    for m in range(4, 13):
        k = f'2026-{m:02d}'; x = E.stats(E.pick(A[400.], lambda d: d[:7] == k)); M.append(dict(month=k, **{q: x[q] for q in ('days', 'n', 'cents', 'z', 'up', 'day')}, **account(A, 400, k), half=account(A, 200, k, 400.), strictest=account({400.: real}, 400, k), slow=account({400.: slow}, 400, k), worse=account(A, 400, k, extra=.005), plain=account(plain, 400, k)))
    full = [m for m in M if m['days'] >= 25]; one = lambda f: dict(doubled=sum(f(m)['mult'] >= 2 for m in full), of=len(full), mean=float(np.mean([f(m)['mult'] for m in full])), fall=max(f(m)['fall'] for m in M))
    return json.loads(json.dumps(dict(rule={k: r[k] for k in ('first', 'last', 'enter', 'keep', 'reaction_ms', 'retrain_days', 'size', 'cap', 'shape')}, test=main, months=M, goal=one(lambda m: m), **{k: one(lambda m: m[k]) for k in ('half', 'strictest', 'slow', 'worse', 'plain')},
        ahead=[ahead(A, 400, r['first']), ahead(A, 200, r['first'], 400.), dict(ahead({400.: real}, 400, r['first']), strictest=True), dict(ahead(plain, 400, r['first']), plain=True), ahead(A, 400, '2026-08-01')], calibration=E.calibration(E.pick(plain[400.], lambda d: d >= r['first']), ((3, 3.5), (3.5, 4), (4, 5), (5, 100))),
        stress=[dict(name=n, **test(t)) for n, t in (('Orders take 1 second', fast), ('Orders take 5 seconds', slow), ('Three times the queue', queue), ('Never more than really traded', real), ('Without the new sizing', plain[400.]), ('The locked 5¢ rule', locked))], placebo=shuffled(r)), default=float))


if __name__ == '__main__':
    r = json.load(open(RULE))
    if sys.argv[1] == 'run': run(r)
    else:
        v = score(r, *(json.load(open(E.FROZEN.replace('frozen', f))) for f in ('frozen3', 'frozen'))); f = os.path.join(E.HERE, '../../public/goal.json'); g = json.load(open(f)); g.pop('v3', None); g['now'] = v; json.dump(g, open(f, 'w')); t = v['test']; print('PASSED' if t['pass'] else 'FAILED', {k: round(x, 2) for k, x in t.items()})
        for m in v['months']: print(m['month'], m['days'], 'days', f"{m['n'] / m['days']:.0f}/day {m['cents']:+.2f}c z {m['z']:+.2f} ${m['day']:.0f}/day |", ' | '.join(f"{n} x{x['mult']:.2f} -{100 * x['fall']:.0f}%" for n, x in (('as is', m), *((k, m[k]) for k in ('half', 'strictest', 'slow', 'worse', 'plain')))))
        for k in ('goal', 'half', 'strictest', 'slow', 'worse', 'plain', 'ahead', 'stress', 'placebo', 'calibration'): print(k, json.dumps(v[k]))
