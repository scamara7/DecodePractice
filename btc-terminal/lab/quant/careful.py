"""What is a start worth now? After a bad stretch a newly trained model trusts itself less, finds fewer chances and bets less often than the models that played the days before.

A chance is a coin that offers something worth the race's 4 cents or more at any look of a window, so there can be 768 a day. In the 20 two-week blocks from April to December 22 their number told
what the race's bets brought (correlation 0.83), better than the value of the chances or the number of bets, and a model finds no fewer of them on days it was trained on.
This counts them for the live model (public/desk-model.json) on the last two weeks, shrinks the opinions of the tested models until they find as many there, and plays November 3 to December 22 again
with those and with some sizes above and below. `python3 now.py score` and `python3 race.py score` read the result.

python3 careful.py          after live.py; three minutes; writes data/exam/careful.pkl
"""
import os, json, time, pickle, numpy as np, numba as nb
from concurrent.futures import ProcessPoolExecutor
import now as N, race as Z, desk as K, exam as E, pub as B, fine as F

OUT = E.OUT + 'careful.pkl'; DAYS = 15; ABOVE, BELOW = (1., .92, .84), (.9, .8)      # sizes to play besides the live model's own: above it, and shares of it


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


if __name__ == '__main__':
    t = time.time(); r = json.load(open(N.RULE)); R = Z.RULE; m = json.load(open(os.path.join(E.HERE, '../../public/desk-model.json'))); raw, own = np.load(N.RAW), np.load(N.SIG); days = [d for d in own.files if R['first'] <= d <= R['last']]; new = days[-DAYS:]; a, b = m['trained']['a'], m['trained']['b']; B.use(); lm = {}
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., F.NAMES.index('lm')]; lm[d] = np.stack([x, -x], -1)
    small = lambda k, ds: {d: (lm[d] + a + b * k * (raw[d] - lm[d])).astype(np.float32) for d in ds}
    live = count({d: opinions(m, d) for d in new}, r).mean(); ks = np.arange(1.2, .35, -.05); n = np.array([count(small(k, new), r).mean() for k in ks]); k = float(np.interp(-live, -n, ks)); found = dict(zip([d for d in own.files if d >= '2026-04-01'], count({d: own[d] for d in own.files if d >= '2026-04-01'}, r).tolist())); B.use(); tested = np.array([found[d] for d in days]); print(f'the live model finds {live:.0f} chances a day from {new[0]} to {new[-1]}, those that were tested {tested[-DAYS:].mean():.0f} there and {tested.mean():.0f} since {days[0]}; opinions x {k:.2f} find as many as the live model', f'{time.time() - t:.0f} s', flush=True)
    s = lambda w, **kw: E.setting(r, w, e0=R['enter'], keep=R['keep'], grow=R['grow'], **kw); race = {('usual', w): s(w) for w in Z.SIZES}; more = {('real', w): s(w, mm=0.) for w in Z.SIZES} | {('behind', w): s(w, last=1) for w in Z.SIZES}; desk = {('desk', w): E.setting(r, w) for w in N.SIZES}; levels = []
    for q in (*(x for x in ABOVE if x > k), k, *(k * x for x in BELOW)):
        S = small(q, days); g = race | more | desk if q == k else race; B.use(); T = dict(zip(g, K.run({d: np.repeat(v[..., None], 2, -1) for d, v in S.items()}, list(g.values())))); levels.append(dict(k=q, chances=float(count(S, r).mean()), trades=T)); print(f"x {q:.2f}: {levels[-1]['chances']:.0f} chances a day, {len(T['usual', 40.]) / len(days):.0f} race bets", f'{time.time() - t:.0f} s', flush=True)
    B.back(); f = OUT + '.tmp'; pickle.dump(dict(model=m['trained'], first=new[0], last=new[-1], live=float(live), tested=float(tested.mean()), then=float(tested[-DAYS:].mean()), k=k, found=found, levels=levels), open(f, 'wb')); os.replace(f, OUT)
