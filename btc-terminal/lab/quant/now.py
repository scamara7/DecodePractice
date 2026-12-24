"""The desk as it trades now: version 7, month by month, and what November 3 to December 22, 2026 made of it.

The exam (exam.py) was passed by version 2, but its 5 cent orders became rare as Kalshi's prices sped up. What came next:
- Version 3 (frozen3.json) asks for 3 cents. August to October speak for it, but 3, 4 and 5 cents had also been compared on November 3 to December 21
  minutes before it was frozen, so those days are no clean test of it. Only version 2 was fixed before anyone looked at them.
- Version 4 (frozen4.json) shapes bets by their risk (desk.shape) and halves them from 8 to 16 UTC. It was frozen after version 3's November and December
  were known. December 22 is the first day none of the coin rules had seen.
- Version 5 (frozen5.json) traded version 4, unchanged, on eight commodity markets as well (goods.py). Rule, size and brake were committed before any
  commodity trade after November 1 was simulated. They failed that test, so the desk does not trade them.
- Version 6 (frozen6.json) is version 4 on the coins with version 5's smooth brake and faster orders: prices now come by stream, so an order is live after
  about half a second instead of two. That speed matters was seen on these same days.
- Version 7 (frozen7.json) trades like version 6, with a new model: seven of them, each remembering another stretch of the past, averaged, and every week
  believed only as much as they deserved on the 84 days before (`correct`). It was picked on July 1 to November 1 by a rule written down before any of the
  seven was scored; its lead there is within luck. November 3 to December 22 was then read once: $1,565 a day; after later repairs of the code and with one missing
  day of training it is $1,522. Version 6 trained and played on the same tapes makes $1,499, so the lead there is luck too.
Version 6 had shown $933 a day for these weeks. Two files had been cut off while loading, which spoiled November 23, 25 and 26 (+$125 to $190 a day), all trades before December 7
had counted as made at the start of their second (+$200), orders that would cross when they arrive are refused now (+$105), and the model is another (+$50 to $220).
Only the first is clearly more than luck: where the true times are known, guessing them is worth 4%, not the 20 to 40% it brought here.
Since November the only test a rule here met unseen was version 2 on November 3 to December 21. Its first reading was +1.74 cents, z 1.59, below the mark of 1.96 set before. On the
repaired tapes it is +2.0 to 2.4 cents, z 1.9 to 2.2, depending on whose opinions it trades.
The first days nobody has looked at start on December 23, 2026.
The tapes after November 1 are rebuilt from Kalshi's public files (pub.py).

python3 now.py run [last day]          the seven memories' models every two weeks from February 24 on, each trained only on days before; averaged and corrected
python3 now.py trades                  every setting on the coins, to data/exam/now.pkl
DESK=goods python3 goods.py trades     the commodity markets, to data/exam-goods/now.pkl
python3 now.py score                   month by month, the stress tests, the year ahead, and the days since December 23; adds "now" to public/goal.json
python3 race.py trades | score         the same for an account of $250 that wants $10,000
"""
import sys, os, json, time, pickle, datetime as D, numpy as np
from concurrent.futures import ProcessPoolExecutor

RULE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frozen7.json'); os.environ.setdefault('LAT', str(json.load(open(RULE))['reaction_ms']))      # training orders react as fast as the desk; fine.py reads this
import lightgbm as lgb, fine as F, desk as K, exam as E, goal as G, pub as B

SIG = E.OUT + 'sig-v7.npz'; RAW = E.OUT + 'raw-v7.npz'; SIZES = (100., 200., 300., 400., 600., 800.); SOME = (200., 300., 400.); ROWS = {}


day = D.date.fromisoformat
def label(m): return f"last-{m['days']}-days" if m['days'] else f"all-half-life-{m['half_life']}"
def side(d): (B.use if d > '2026-11-01' else B.back)()


def train(start, m, r, threads):
    """One memory's model as it stood on the morning of `start`: the days before it, `days` back at most, a day's weight halved every `half_life` days."""
    X, Y, W, L, n, ds = (ROWS[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); i1 = np.searchsorted(ds, start); i0 = np.searchsorted(ds, str(day(start) - D.timedelta(m['days']))) if m['days'] else 0; a, b = n[i0], n[i1]; w = W[a:b]
    if m['half_life']: w = w * (.5 ** (np.repeat([(day(start) - day(d)).days for d in ds[i0:i1]], np.diff(n[i0:i1 + 1])) / m['half_life'])).astype(np.float32)
    return K.ridge(X[a:b], Y[a:b], w, L[a:b], r['ridge']), lgb.train(dict(r['trees'], seed=1, num_threads=threads, min_data_in_leaf=max(1500, (b - a) // 400)), lgb.Dataset(X[a:b], Y[a:b], weight=w, init_score=L[a:b]), r['rounds'])


def holds(f, days):
    """Whether the opinions on disk cover these days. A two-week block that was run before it was over lacks its last ones."""
    if not os.path.exists(f): return False
    with np.load(f) as z: return set(days) <= set(z.files)


def fit(a):
    """That model's opinions on the days given, kept on disk."""
    start, days, m, r = a; f = f'{E.OUT}mem/{label(m)}-{start}.npz'; t = time.time()
    if not holds(f, days):
        g = train(start, m, r, 2); out = {}
        for d in days: side(d); out[d] = K.predict(g, d)
        np.savez(f + '.tmp.npz', **out); os.replace(f + '.tmp.npz', f); print(label(m), start, f'{time.time() - t:.0f} s', flush=True)
    return f


def rows(r, last):
    """Training rows of every day up to `last`: true tapes to November 1, rebuilt ones after."""
    B.back(); old = E.on_disk('2025-12-11', '2026-11-01'); A = E.gather(old, r); B.use(); new = E.on_disk('2026-11-02', last); C = E.gather(new, r); B.back(); return dict(zip(('X', 'Y', 'W', 'L'), (np.concatenate([a, c]) for a, c in zip(A, C)))) | dict(n=np.concatenate([A[4], A[4][-1] + C[4][1:]]), days=np.array(old + new))


def average(files, mix):
    """The memories' opinions, linear and tree parts mixed, averaged: {day: [coin, slot, grid, side]}."""
    out = {}
    for f in files:
        z = np.load(f)
        for d in z.files: out.setdefault(d, []).append(mix * z[d][..., 0] + (1 - mix) * z[d][..., 1])
    return {d: np.mean(v, 0).astype(np.float32) for d, v in out.items()}


def seen(a):
    """What came of a day's probe orders: contracts filled, won, Kalshi's log-odds for our side, how far the opinion was from them."""
    d, q = a; side(d); z = np.load(f'{F.OUT}{d}.npz'); x = z['X'][..., F.NAMES.index('lm')].astype(np.float64); r = z['res'][:, :, None]; out = []
    for s in (0, 1): lm = -x if s else x; m = (r >= 0) & (z['hard'][..., s] > 0) & np.isfinite(q[..., s]) & np.isfinite(lm); y = np.broadcast_to(r, m.shape)[m] == 1; out.append(np.c_[z['hard'][..., s][m] / F.WANT, y ^ (s == 1), lm[m], q[..., s][m] - lm[m]])
    return np.concatenate(out)


def trust(A):
    """a and b of: log-odds = Kalshi's + a + b x (opinion - Kalshi's), by weighted logistic regression."""
    w, y, o = A[:, 0], A[:, 1], A[:, 2]; X = np.c_[np.ones(len(A)), A[:, 3]]; b = np.array([0., 1.])
    for _ in range(12):
        p = 1 / (1 + np.exp(-(o + X @ b))); d = np.linalg.solve((X * (w * p * (1 - p))[:, None]).T @ X, X.T @ (w * (p - y))); b = b - d
        if np.abs(d).max() < 1e-7: break
    return b


def correct(raw, r, first, last):
    """Every week the opinions are believed as much as they deserved on the `correct_days` days before: a says whether fills have become worse for us, b how much of
    the model's difference from Kalshi's price came true. Nothing is changed before there are 26 such days."""
    days = sorted(raw)
    with ProcessPoolExecutor(4) as ex: S = dict(zip(days, ex.map(seen, [(d, raw[d]) for d in days], chunksize=4)))
    out = {}; told = []; s = day(first)
    while str(s) <= last:
        past = [S[d] for d in days if str(s - D.timedelta(r['correct_days'])) <= d < str(s)]; a, b = trust(np.concatenate(past)) if len(past) >= 26 else (0., 1.); told.append((str(s), float(a), float(b)))
        for d in days:
            if str(s) <= d < str(s + D.timedelta(7)): side(d); x = np.load(f'{F.OUT}{d}.npz')['X'][..., F.NAMES.index('lm')]; lm = np.stack([x, -x], -1); out[d] = (lm + a + b * (raw[d] - lm)).astype(np.float32)
        s += D.timedelta(7)
    return out, told


def run(r, last):
    """Every memory's model every `retrain_days` days from `from`, then the average and its weekly correction."""
    os.makedirs(E.OUT + 'mem', exist_ok=True); ROWS.update(rows(r, last)); jobs = []; a = day(r['from'])
    while str(a) <= last: b = a + D.timedelta(r['retrain_days']); jobs += [(str(a), [d for d in ROWS['days'] if str(a) <= d < str(b)], m, r) for m in r['memories']]; a = b
    with ProcessPoolExecutor(2) as ex: files = list(ex.map(fit, jobs[::-1]))      # the newest first
    raw = average(files, r['mix']); np.savez(RAW, **raw); out, told = correct(raw, r, r['from'], last) if r['correct_days'] else (raw, []); np.savez(SIG, **out); B.back()
    for s, a, b in told: print(s, f'a {a:+.3f}  b {b:.2f}')


def settings(r):
    """Every way the trades are played: as the rule says; only what was really traded; other bots always in front; orders that take 2 or 5 seconds; bets of one size."""
    s = lambda w, **kw: E.setting(r, w, **kw); out = {}
    for w in SIZES: out['usual', w] = s(w); out['real', w] = s(w, mm=0.); out['behind', w] = s(w, last=1); out['two', w] = s(w, lat=2000); out['slow', w] = s(w, lat=5000); out['flat', w] = s(w, shape=None)
    for w in SOME: out['fast', w] = s(w, lat=300); out['one', w] = s(w, lat=1000)
    return out


def save(r, true, rebuilt):
    """Trades every setting on the days with true tapes and on the rebuilt ones, and the rebuilt ones once more with the next day's opinions: those must lose,
    or the rebuilt tape hands out money. Opinions: {day: desk.predict(...)}. Writes {(setting, size): table} to now.pkl."""
    t = time.time(); g = settings(r); B.back(); a = K.run(true, list(g.values())); B.use(); b = K.run(rebuilt, list(g.values())); T = {k: np.concatenate(x) for k, x in zip(g, zip(a, b))}; days = [d for d in sorted(rebuilt) if d <= r.get('last', d)]; i = F.NAMES.index('lm'); own = {}
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., i]; own[d] = np.stack([x, -x], -1)[..., None]
    T.update({('shuffled', w): x for w, x in zip(SOME, K.run({d: (own[d] + np.nan_to_num(rebuilt[o] - own[o])).astype(np.float32) for d, o in zip(days, days[1:] + days[:1])}, [E.setting(r, w) for w in SOME]))}); B.back(); pickle.dump(T, open(E.OUT + 'now.pkl', 'wb')); print(len(true), '+', len(rebuilt), 'days,', len(T), f'tables, {time.time() - t:.0f} s')


def trades(r):
    """The coins from April 1."""
    z = np.load(SIG); S = {d: np.repeat(z[d][..., None], 2, -1) for d in z.files if d >= '2026-04-01'}; save(r, {d: v for d, v in S.items() if d <= '2026-11-01'}, {d: v for d, v in S.items() if d > '2026-11-02'})


def split(T, name): return {w: t for (n, w), t in T.items() if n == name}


def account(tables, ok, n, cap, floor=None, extra=0.):
    """What the days for which ok('2026-04-01') is true make of $25,000."""
    p, low = G.month({w: E.pick(t, ok) for w, t in tables.items()}, n, cap=cap, floor=floor, extra=extra); return dict(mult=float(p[-1] / G.CASH), fall=float(low))


def year(tables, ok, n, cap, floor=None, extra=0., **kw):
    """The next twelve months if they are made of the days for which ok(day) is true. `lost`: what a losing month loses, `refill`: dollars a year to start each at $25,000 again."""
    T = {w: E.pick(t, ok) for w, t in tables.items()}; m, f = G.years(T, n, cap, floor, extra, **kw); one = G.years(T, n, cap, floor, extra, restart=False, **kw)[1].max(1)
    return dict(mean=float(m.mean()), middle=float(np.median(m)), doubled=float(12 * (m >= 2).mean()), nine=float(((m >= 2).sum(1) >= 9).mean()), all=float((((m >= 2).sum(1) >= 9) & (m.mean(1) >= 2.5) & (f.max(1) <= .4)).mean()), down=float((m < 1).mean()),
                lost=float(1 - m[m < 1].mean()) if (m < 1).any() else 0., refill=float(np.maximum(1 - m, 0).sum(1).mean() * G.CASH), fall=float(np.median(f.max(1))), bad=float(np.quantile(f.max(1), .9)), broke=float((one > .4).mean()))


WAYS = dict(real=('real', 0.), behind=('behind', 0.), worse=('usual', .005), two=('two', 0.), slow=('slow', 0.))      # what may go wrong: table, dollars lost on every contract
STRESS = (('As the rule says', 'usual', 0.), ('Orders take 1 second', 'one', 0.), ('Orders take 2 seconds', 'two', 0.), ('Orders take 5 seconds', 'slow', 0.), ('Only what was really traded', 'real', 0.), ('Other bots always in front', 'behind', 0.), ('Every price ½¢ worse', 'usual', .005), ('All bets one size', 'flat', 0.), ('Opinions from the wrong day (must lose)', 'shuffled', 0.))


def score(r, old):
    """`old`: the results on the page now; the commodity markets are taken from there when their trades are not on disk."""
    c = pickle.load(open(E.OUT + 'now.pkl', 'rb')); m = r['money']; new = dict(n=m['size'], cap=m['cap'], floor=m['floor']); w = float(m['size']); usual = split(c, 'usual'); days = [str(D.date.fromordinal(E.DAY0 + int(x))) for x in np.unique(c['usual', w][:, 1] // 96)]
    since = lambda d: r['first'] <= d <= r['last']; fresh = lambda d: d >= r['clean']; some = lambda t: {q: v for q, v in E.stats(t).items() if q in ('n', 'days', 'cents', 'z', 'up', 'day')}; stats = lambda t, ok, x=0.: some((lambda t: np.c_[t[:, :3], t[:, 3] + x * t[:, 4], t[:, 4:]])(E.pick(t, ok)))
    each = lambda t, names: [dict(name=names[int(i)], **some(t[t[:, 0] == i])) for i in np.unique(t[:, 0])]

    def months(ok):
        """One row for every calendar month with such days."""
        out = []
        for k in sorted({d[:7] for d in days if ok(d)}): mine = lambda d: d[:7] == k and ok(d); out.append(dict(month=k, **stats(c['usual', w], mine), **account(usual, mine, **new), **{q: account(split(c, a), mine, **new, extra=e) for q, (a, e) in WAYS.items()}))
        return out
    M = months(lambda d: d <= r['last']); total = lambda R: {q: dict(doubled=sum(x['mult'] >= 2 for x in y), of=len(y), mean=float(np.mean([x['mult'] for x in y])), fall=max(x['fall'] for x in y)) for q in ('usual', *WAYS) for y in [[x if q == 'usual' else x[q] for x in R]]}
    out = dict(rule={q: r[q] for q in ('name', 'enter', 'keep', 'reaction_ms', 'retrain_days', 'shape', 'first', 'last', 'clean', 'money')}, months=M, before=total([x for x in M if x['month'] < r['first'][:7]]), after=total([x for x in M if x['month'] >= r['first'][:7]]))
    out.update(test=stats(c['usual', w], since), stress=[dict(name=n, **stats(c[a, w], since, x)) for n, a, x in STRESS], coins=each(E.pick(c['usual', w], since), F.Q.COINS), calibration=E.calibration(E.pick(c['flat', w], since), ((2, 2.5), (2.5, 3), (3, 3.5), (3.5, 4), (4, 5), (5, 100))))
    ahead = dict(usual=('usual', 0.), less=('usual', .15 * out['test']['cents'] / 100), **WAYS); out.update(run=dict(since=r['first'], **account(usual, since, **new)), ahead=[dict(way=q, **year(split(c, a), since, **new, extra=e)) for q, (a, e) in ahead.items()]); out['ahead'][0]['known'] = year(usual, since, **new, unsure=False)['nine']      # `less`: the rebuilt days may look 15% too good
    f = E.OUT + 'careful.pkl'
    if os.path.exists(f):      # a model that trusts itself as little as the live one does now; every pair: all days since `first`, and the newer half of them alone
        z = pickle.load(open(f, 'rb')); z = next(x for x in z['levels'] if x['k'] == z['k'])['trades']; half = [d for d in days if since(d)]; late = half[len(half) // 2]; t = split(z, 'desk')[w]
        both = lambda q: [year(split(z, q), ok, **new) for ok in (since, lambda d: late <= d <= r['last'])]; own, behind = both('desk'), both('desk behind'); out['ahead'] += [dict(way='careful', **own[0]), dict(way='careful_behind', **behind[0])]
        out['careful'] = dict(stats(t, since), since=late, late=own[1], behind=behind, real=both('desk real'), halves=[stats(x, ok) for x in (c['usual', w], t) for ok in (lambda d: r['first'] <= d < late, lambda d: late <= d <= r['last'])])      # halves: older and newer, the tested models and then the careful one
    f = E.OUT[:-1] + '-goods/now.pkl'; out['goods'] = old.get('goods')
    if os.path.exists(f):
        g = pickle.load(open(f, 'rb')); v5 = json.load(open(os.path.join(E.HERE, 'frozen5.json'))); test = lambda d: v5['first'] <= d <= v5['last']; goods = {q: stats(g[q, 200.], test) for q in ('usual', 'real', 'behind')}
        out['goods'] = dict(goods, first=v5['first'], last=v5['last'], passed=bool(goods['usual']['cents'] > 0 and goods['usual']['z'] > 1.96), markets=each(E.pick(g['usual', 200.], test), ['GOLD'] + v5['goods']['markets']))
    if any(map(fresh, days)): out['clean'] = dict(stats(c['usual', w], fresh), months=months(fresh))
    return json.loads(json.dumps(out, default=float))


if __name__ == '__main__':
    r = json.load(open(RULE))
    if sys.argv[1] == 'run': run(r, (sys.argv + [r['last']])[2])
    elif sys.argv[1] == 'trades': trades(r)
    else:
        f = os.path.join(E.HERE, '../../public/goal.json'); g = json.load(open(f)); v = g['now'] = score(r, g.get('now', {})); json.dump(g, open(f, 'w')); say = lambda x: f"{x['n'] / x['days']:.0f}/day {x['cents']:+.2f}c z {x['z']:+.2f} ${x['day']:.0f}/day, {x['up']:.0f}% of {x['days']} days up"
        print('coins', say(v['test'])); print('untouched days', say(v['clean']) if 'clean' in v else 'none yet')
        for m in v['months'] + v.get('clean', {}).get('months', []): print(m['month'], say(m), '|', ' | '.join(f"{n} x{x['mult']:.2f} -{100 * x['fall']:.0f}%" for n, x in (('as is', m), *((k, m[k]) for k in WAYS))))
        for k in ('before', 'after'): print(k, json.dumps(v[k]))
        for x in v['stress'] + v['coins']: print(x['name'].ljust(40), say(x))
        for x in v['ahead']: print(json.dumps(x))
        print(json.dumps(v['run'])); print(json.dumps(v['calibration']['said']))
        if v['goods']: print('commodities', say(v['goods']['usual']), 'PASSED' if v['goods']['passed'] else 'FAILED'); [print(x['name'].ljust(40), say(x)) for x in v['goods']['markets']]
