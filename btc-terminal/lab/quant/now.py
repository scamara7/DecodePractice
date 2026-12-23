"""The desk as it trades now: version 6, month by month, and what November 3 to December 22, 2026 made of it.

The exam (exam.py) was passed by version 2, but its 5 cent orders became rare as Kalshi's prices sped up. What came next:
- Version 3 (frozen3.json) asks for 3 cents. August to October speak for it, but 3, 4 and 5 cents had also been compared on November 3 to December 21
  minutes before it was frozen, so those days are no clean test of it. Only version 2 was fixed before anyone looked at them.
- Version 4 (frozen4.json) shapes bets by their risk (desk.shape) and halves them from 8 to 16 UTC. It was frozen after version 3's November and December
  were known. December 22 is the first day none of the coin rules had seen.
- Version 5 (frozen5.json) traded version 4, unchanged, on eight commodity markets as well (goods.py). Rule, size and brake were committed before any
  commodity trade after November 1 was simulated. They failed that test, so the desk does not trade them.
- Version 6 (frozen6.json) is version 4 on the coins with version 5's smooth brake and faster orders: prices now come by stream, so an order is live after
  about half a second instead of two. That speed matters was seen on these same days. The first days nobody has looked at start on December 23, 2026.
All use weekly models. The tapes after November 1 are rebuilt from Kalshi's public files, with their exact times (pub.py).

python3 now.py run [last day]          the coins' weekly models from November 3 on, each trained on every day before
python3 now.py trades                  every setting on the coins, to data/exam/now.pkl
DESK=goods python3 goods.py trades     the commodity markets, to data/exam-goods/now.pkl
python3 now.py score                   month by month, the stress tests, the year ahead, and the days since December 23; adds "now" to public/goal.json
"""
import sys, os, json, time, pickle, datetime as D, numpy as np
from concurrent.futures import ProcessPoolExecutor
import lightgbm as lgb, fine as F, desk as K, exam as E, goal as G, pub as B

RULE = os.path.join(E.HERE, 'frozen6.json'); SIG = E.OUT + 'sig-now.npz'; SIZES = (100., 200., 300., 400., 600., 800.); SOME = (200., 300., 400.); ROWS = {}


def week(a):
    start, days, r = a; X, Y, W, L, n, ds = (ROWS[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); m = n[np.searchsorted(ds, start)]; t = time.time(); age = np.repeat([(D.date.fromisoformat(start) - D.date.fromisoformat(d)).days for d in ds], np.diff(n))[:m]; w = W[:m] * .5 ** (age / r['half_life'])
    lin = K.ridge(X[:m], Y[:m], w, L[:m], r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=2, min_data_in_leaf=max(1500, m // 400)), lgb.Dataset(X[:m], Y[:m], weight=w, init_score=L[:m]), r['rounds']); pickle.dump((lin, g.model_to_string()), open(f'{E.OUT}model-{start}.pkl', 'wb')); B.use(); print(start, f'trained on {m:,} rows, {time.time() - t:.0f} s', flush=True); return {d: K.predict((lin, g), d) for d in days}


def rows(r, last):
    """Training rows of every day up to `last`: true tapes to November 1, rebuilt ones after."""
    B.back(); old = E.on_disk('2025-12-11', '2026-11-01'); A = E.gather(old, r); B.use(); new = E.on_disk('2026-11-02', last); C = E.gather(new, r); B.back(); return dict(zip(('X', 'Y', 'W', 'L'), (np.concatenate([a, c]) for a, c in zip(A, C)))) | dict(n=np.concatenate([A[4], A[4][-1] + C[4][1:]]), days=np.array(old + new))


def run(r, last):
    ROWS.update(rows(r, last)); jobs = []; a = D.date.fromisoformat(r['first'])
    while str(a) <= last: b = a + D.timedelta(r['retrain_days']); jobs.append((str(a), [d for d in ROWS['days'] if str(a) <= d < str(b)], r)); a = b
    with ProcessPoolExecutor(2) as ex: S = {d: v for s in ex.map(week, jobs) for d, v in s.items()}
    np.savez(SIG, **S)


def settings(r):
    """Every way the trades are played: as the rule says; only what was really traded; other bots always in front; orders that take 2 or 5 seconds; bets of one size."""
    s = lambda w, **kw: E.setting(r, w, **kw); out = {}
    for w in SIZES: out['usual', w] = s(w); out['real', w] = s(w, mm=0.); out['behind', w] = s(w, last=1); out['two', w] = s(w, lat=2000); out['slow', w] = s(w, lat=5000); out['flat', w] = s(w, shape=None)
    for w in SOME: out['fast', w] = s(w, lat=300); out['one', w] = s(w, lat=1000)
    return out


def save(r, true, rebuilt):
    """Trades every setting on the days with true tapes and on the rebuilt ones, and the rebuilt ones once more with the next day's opinions: those must lose,
    or the rebuilt tape hands out money. Opinions: {day: desk.predict(...)}. Writes {(setting, size): table} to now.pkl."""
    t = time.time(); g = settings(r); B.back(); a = K.run(true, list(g.values())); B.use(); b = K.run(rebuilt, list(g.values())); T = {k: np.concatenate(x) for k, x in zip(g, zip(a, b))}; days = sorted(rebuilt); i = F.NAMES.index('lm'); own = {}
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., i]; own[d] = np.stack([x, -x], -1)[..., None]
    T.update({('shuffled', w): x for w, x in zip(SOME, K.run({d: (own[d] + np.nan_to_num(rebuilt[o] - own[o])).astype(np.float32) for d, o in zip(days, days[1:] + days[:1])}, [E.setting(r, w) for w in SOME]))}); B.back(); pickle.dump(T, open(E.OUT + 'now.pkl', 'wb')); print(len(true), '+', len(rebuilt), 'days,', len(T), f'tables, {time.time() - t:.0f} s')


def trades(r):
    """The coins from April 1, with the weekly models' opinions."""
    S = {}
    for f in sorted(os.listdir(E.OUT)):
        if f.startswith('sig-v2-') and f.endswith('.npz'): z = np.load(E.OUT + f); S.update({d: z[d] for d in z.files})
    z = np.load(SIG); save(r, S, {d: z[d] for d in z.files})


def split(T, name): return {w: t for (n, w), t in T.items() if n == name}


def account(tables, ok, n, cap, floor=None, extra=0.):
    """What the days for which ok('2026-04-01') is true make of $25,000."""
    p, low = G.month({w: E.pick(t, ok) for w, t in tables.items()}, n, cap=cap, floor=floor, extra=extra); return dict(mult=float(p[-1] / G.CASH), fall=float(low))


def year(tables, since, n, cap, floor=None, extra=0., **kw):
    """The next twelve months if they are made of days like those from `since` on."""
    T = {w: E.pick(t, lambda d: d >= since) for w, t in tables.items()}; m, f = G.years(T, n, cap, floor, extra, **kw); one = G.years(T, n, cap, floor, extra, restart=False, **kw)[1].max(1)
    return dict(size=n, since=since, mean=float(m.mean()), middle=float(np.median(m)), doubled=float(12 * (m >= 2).mean()), nine=float(((m >= 2).sum(1) >= 9).mean()), all=float((((m >= 2).sum(1) >= 9) & (m.mean(1) >= 2.5) & (f.max(1) <= .4)).mean()), down=float((m < 1).mean()), fall=float(np.median(f.max(1))), bad=float(np.quantile(f.max(1), .9)), broke=float((one > .4).mean()))


WAYS = dict(real=('real', 0.), behind=('behind', 0.), worse=('usual', .005), two=('two', 0.), slow=('slow', 0.))      # what may go wrong: table, dollars lost on every contract
STRESS = (('As the rule says', 'usual', 0.), ('Orders take 1 second', 'one', 0.), ('Orders take 2 seconds', 'two', 0.), ('Orders take 5 seconds', 'slow', 0.), ('Only what was really traded', 'real', 0.), ('Other bots always in front', 'behind', 0.), ('Every price ½¢ worse', 'usual', .005), ('All bets one size', 'flat', 0.), ("Tomorrow's opinions (must lose)", 'shuffled', 0.))


def score(r):
    c = pickle.load(open(E.OUT + 'now.pkl', 'rb')); g = pickle.load(open(E.OUT[:-1] + '-goods/now.pkl', 'rb')); v5 = json.load(open(os.path.join(E.HERE, 'frozen5.json'))); m = r['money']; new = dict(n=m['size'], cap=m['cap'], floor=m['floor']); w = float(m['size'])
    since = lambda d: d >= r['first']; some = lambda t: {q: v for q, v in E.stats(t).items() if q in ('n', 'days', 'cents', 'z', 'up', 'day')}; stats = lambda t, ok, x=0.: some((lambda t: np.c_[t[:, :3], t[:, 3] + x * t[:, 4], t[:, 4:]])(E.pick(t, ok)))
    each = lambda t, names: [dict(name=names[int(i)], **some(t[t[:, 0] == i])) for i in np.unique(t[:, 0])]
    M = []
    for x in range(4, 13):
        k = f'2026-{x:02d}'; ok = lambda d: d[:7] == k
        M.append(dict(month=k, **stats(c['usual', w], ok), **account(split(c, 'usual'), ok, **new), **{q: account(split(c, a), ok, **new, extra=e) for q, (a, e) in WAYS.items()}, v4=account(split(c, 'two'), ok, 400, 800)))
    full = [x for x in M if x['days'] >= 25]; total = lambda f: dict(doubled=sum(f(x)['mult'] >= 2 for x in full), of=len(full), mean=float(np.mean([f(x)['mult'] for x in full])), fall=max(f(x)['fall'] for x in M))
    test = lambda d: v5['first'] <= d <= v5['last']; goods = {q: stats(g[a, 200.], test) for q, a in (('usual', 'usual'), ('real', 'real'), ('behind', 'behind'))}; goods['passed'] = bool(goods['usual']['cents'] > 0 and goods['usual']['z'] > 1.96); goods['markets'] = each(E.pick(g['usual', 200.], test), ['GOLD'] + v5['goods']['markets'])
    out = dict(rule={q: r[q] for q in ('enter', 'keep', 'reaction_ms', 'retrain_days', 'shape', 'first', 'last', 'clean', 'money')}, months=M, goal=total(lambda x: x), **{q: total(lambda x: x[q]) for q in (*WAYS, 'v4')})
    out.update(test=stats(c['usual', w], since), stress=[dict(name=n, **stats(c[a, w], since, x)) for n, a, x in STRESS], coins=each(E.pick(c['usual', w], since), F.Q.COINS), goods=goods, calibration=E.calibration(E.pick(c['flat', w], since), ((3, 3.5), (3.5, 4), (4, 5), (5, 100))))
    out.update(run=dict(since=r['first'], **account(split(c, 'usual'), since, **new)), ahead=[year(split(c, 'usual'), r['first'], **new)] + [dict(year(split(c, a), r['first'], **new, extra=e), way=q) for q, (a, e) in WAYS.items()])
    fresh = lambda d: d >= r['clean']
    if len(E.pick(c['usual', w], fresh)): out['clean'] = stats(c['usual', w], fresh)
    return json.loads(json.dumps(out, default=float))


if __name__ == '__main__':
    r = json.load(open(RULE))
    if sys.argv[1] == 'run': run(r, (sys.argv + [r['last']])[2])
    elif sys.argv[1] == 'trades': trades(r)
    else:
        v = score(r); f = os.path.join(E.HERE, '../../public/goal.json'); g = json.load(open(f)); g.pop('v3', None); g['now'] = v; json.dump(g, open(f, 'w')); say = lambda x: f"{x['n'] / x['days']:.0f}/day {x['cents']:+.2f}c z {x['z']:+.2f} ${x['day']:.0f}/day, {x['up']:.0f}% of {x['days']} days up"
        print('coins', say(v['test'])); print('commodities', say(v['goods']['usual']), 'PASSED' if v['goods']['passed'] else 'FAILED'); print('untouched days', say(v['clean']) if 'clean' in v else 'none yet')
        for m in v['months']: print(m['month'], say(m), '|', ' | '.join(f"{n} x{x['mult']:.2f} -{100 * x['fall']:.0f}%" for n, x in (('as is', m), *((k, m[k]) for k in (*WAYS, 'v4')))))
        for k in ('goal', *WAYS, 'v4'): print(k.ljust(7), json.dumps(v[k]))
        for x in v['stress'] + v['coins'] + v['goods']['markets']: print(x['name'].ljust(33), say(x))
        for x in v['ahead']: print(json.dumps(x))
        print(json.dumps(v['run'])); print(json.dumps(v['calibration']))
