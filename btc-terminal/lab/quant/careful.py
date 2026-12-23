"""What is a start worth now? After a bad stretch a newly trained model trusts itself less and bets less often than the models that played the days before.

A chance is a coin that offers something worth the race's 4 cents or more at any look of a window, so there can be 768 a day. This counts them for the live model (public/desk-model.json) on November 3 to
December 22, shrinks the opinions of the models that were tested until they find as many, and plays those days again with the shrunken opinions, and with some sizes above and below. The live model has
seen these days, but a model finds no fewer chances on days it was trained on, so their number can be compared.

A model that bets less often moves the account less, and the race's formula for a goal with a deadline has to know by how much: with the `swing` of a bolder model it bets too little and runs out of time.
So the swing is measured here for the live model and written into its file, where race.mjs finds it. honest() checks that the caution itself is no mistake.
`python3 now.py score` and `python3 race.py score` read the result.

python3 careful.py          after live.py; three minutes; writes data/exam/careful.pkl and `race` in public/desk-model.json
"""
import os, json, time, pickle, datetime as D, numpy as np, numba as nb
from concurrent.futures import ProcessPoolExecutor
import now as N, race as Z, desk as K, exam as E, pub as B, fine as F

OUT = E.OUT + 'careful.pkl'; MODEL = os.path.join(E.HERE, '../../public/desk-model.json'); DAYS = 15; ABOVE, BELOW = (1., .92, .84), (.9, .8)      # sizes to play besides the live model's own: above it, and shares of it


@nb.njit(parallel=True, cache=True)
def forest(X, f, x, l, r):
    out = np.zeros(len(X))
    for a in nb.prange(len(X)):
        for q in range(len(f)):
            i = 0
            while f[q, i] >= 0: i = l[q, i] if X[a, f[q, i]] <= x[q, i] else r[q, i]
            out[a] += x[q, i]
    return out


def opinions(m, d):
    """The live model's log-odds on one day: [coin, slot, grid, side]."""
    n = max(len(t['f']) for t in m['trees']); pad = lambda k, t: np.array([q[k] + [-1 if k == 'f' else 0] * (n - len(q[k])) for q in m['trees']], t); f, x, l, r = pad('f', np.int64), pad('x', np.float64), pad('l', np.int64), pad('r', np.int64)
    X = np.load(f'{F.OUT}{d}.npz')['X'].astype(np.float64); no = ~np.isfinite(X[..., 0]); sh = X.shape; X = X.reshape(-1, sh[-1]); w = m['rule']['mix']; out = []
    for s in (1, -1): V = X.copy(); V[:, :K.J] *= s; V = np.nan_to_num(V); out.append(m['shift'] + V[:, 0] + w * (V[:, :K.J] @ np.array(m['linear'])) + (1 - w) * forest(V, f, x, l, r))
    q = np.stack(out, -1).reshape(*sh[:3], 2); q[no] = np.nan; return q


def chances(a):
    """How many coins of a day's windows offer something worth the race's 4 cents at any look (race.mjs counts the same live)."""
    d, q, r = a; N.side(d); bid = K.bids(d); lo, hi = np.searchsorted(F.GRID, r['from_second']), np.searchsorted(F.GRID, r['to_second'], 'right'); v = 1 / (1 + np.exp(-K.shape(q.astype(np.float64), bid, r['shape'])[0])) - bid; return int((np.where(np.isfinite(bid) & np.isfinite(v), v, -1)[:, :, lo:hi].max((2, 3)) > Z.RULE['enter']).sum())


def count(S, r):
    with ProcessPoolExecutor(4) as ex: return np.array(list(ex.map(chances, [(d, q, r) for d, q in S.items()], chunksize=4)))


def honest(r, last):
    """Is a model right to trust itself less? For every two weeks, each with a model of its own: how far its opinions lay from Kalshi's prices (`size`, in log-odds) and what share of that came true (`slope`)."""
    raw = np.load(N.RAW); days = [d for d in sorted(raw.files) if d <= last]; out = []; a = N.day(r['from']); fit = lambda A: N.trust(np.concatenate(A))[1]
    with ProcessPoolExecutor(4) as ex: S = dict(zip(days, ex.map(N.seen, [(d, raw[d]) for d in days], chunksize=4)))
    while str(a) <= last:
        b = a + D.timedelta(r['retrain_days']); A = [S[d] for d in days if str(a) <= d < str(b)]; j = np.array([fit(A[:i] + A[i + 1:]) for i in range(len(A))]); w, x = np.concatenate(A)[:, [0, 3]].T      # the error comes from leaving out one day at a time
        out.append(dict(start=str(a), size=float(np.sqrt((w * x * x).sum() / w.sum())), slope=float(fit(A)), error=float(np.sqrt((len(A) - 1) * j.var())))); a = b
    s, y, e = (np.array([o[k] for o in out]) for k in ('size', 'slope', 'error')); w = 1 / e ** 2; mean = float((w * y).sum() / w.sum()); x = np.log(s) - (w * np.log(s)).sum() / w.sum(); tilt = (w * x * y).sum() / (w * x * x).sum()
    more = max(1., ((w * (y - mean - tilt * x) ** 2).sum() / (len(y) - 2)) ** .5); return dict(blocks=out, slope=mean, tilt=float(tilt), error=float(more * (w * x * x).sum() ** -.5))      # tilt: 0 if small opinions are as right as big ones, -slope if their size meant nothing; its error grows when the blocks differ by more than their own errors allow


if __name__ == '__main__':
    t = time.time(); r = json.load(open(N.RULE)); R = Z.RULE; m = json.load(open(MODEL)); raw, own = np.load(N.RAW), np.load(N.SIG); days = [d for d in own.files if R['first'] <= d <= R['last']]; a, b = m['trained']['a'], m['trained']['b']; B.use(); lm = {}; say = lambda *x: print(*x, f'{time.time() - t:.0f} s', flush=True)
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., F.NAMES.index('lm')]; lm[d] = np.stack([x, -x], -1)
    small = lambda k: {d: (lm[d] + a + b * k * (raw[d] - lm[d])).astype(np.float32) for d in days}; three = lambda n: [float(n.mean()), float(n[len(n) // 2:].mean()), float(n[-DAYS:].mean())]      # chances a day: on all days, on the newer half, on the last two weeks
    live = count({d: opinions(m, d) for d in days}, r); tested = count({d: own[d] for d in days}, r); say('chances a day, live model', three(live), 'tested models', three(tested)); ks = np.arange(1.05, .45, -.1); k = float(np.interp(-live.mean(), [-count(small(q), r).mean() for q in ks], ks)); say(f'opinions x {k:.3f} find as many as the live model')
    s = lambda w, **kw: E.setting(r, w, e0=R['enter'], keep=R['keep'], grow=R['grow'], **kw); race = {('usual', w): s(w) for w in Z.SIZES}; more = {('real', w): s(w, mm=0.) for w in Z.SIZES} | {('behind', w): s(w, last=1) for w in Z.SIZES} | {(n, w): E.setting(r, w, **kw) for w in N.SIZES for n, kw in (('desk', {}), ('desk real', dict(mm=0.)), ('desk behind', dict(last=1)))}; levels = []
    for q in (*(x for x in ABOVE if x > k), k, *(k * x for x in BELOW)):
        S = small(q); g = race | more if q == k else race; B.use(); T = dict(zip(g, K.run({d: np.repeat(v[..., None], 2, -1) for d, v in S.items()}, list(g.values())))); levels.append(dict(k=q, chances=three(count(S, r)), swing=Z.swing(T), trades=T)); say(f"x {q:.2f}: {levels[-1]['chances'][0]:.0f} chances a day, {len(T['usual', 20.]) / len(days):.0f} race bets, swing {levels[-1]['swing']:.3f}")
    B.back(); pickle.dump(dict(model=m['trained'], first=days[-DAYS], last=days[-1], live=three(live), tested=three(tested), k=k, levels=levels, honest=honest(r, R['last'])), open(OUT + '.tmp', 'wb')); os.replace(OUT + '.tmp', OUT)
    m['race'] = dict(swing=round(next(x['swing'] for x in levels if x['k'] == k), 3)); json.dump(m, open(MODEL + '.tmp', 'w'), separators=(',', ':')); os.replace(MODEL + '.tmp', MODEL); say('the live model has', m['race'])
