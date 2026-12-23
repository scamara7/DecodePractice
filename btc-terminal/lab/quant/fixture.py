"""Makes test/desk-fixture.json: a made-up market pushed through the Python pipeline, so desk.mjs can be checked number for number.   python3 fixture.py"""
import os, json, struct, tempfile, numpy as np, lightgbm as lgb
import fine as F, ticks as T, orders as O, desk as K, tape as P

HERE = os.path.dirname(os.path.abspath(__file__)); DAY = '2026-10-20'; SLOT = 30; G = [8, 20, 38]
rng = np.random.default_rng(7); tmp = tempfile.mkdtemp() + '/'; base = 1792454400      # 2026-10-20 00:00 UTC
i = np.arange(86400 * 2)                                                              # seconds since midnight the day before
spot = lambda c: (100 * np.exp(.0005 * np.sin(i / 37 + c) + .001 * np.sin(i / 911 + 2 * c) + .0002 * np.sin(i * 1.7 + c)), 1000 * (1.1 + np.sin(i / 5 + c)), 1000 * (1.1 + np.sin(i / 5 + c)) * (.5 + .4 * np.sin(i / 11 + 2 * c)))
trades = []
for c, coin in enumerate(F.Q.COINS):
    p, q, b = spot(c)
    for d, k in (('2026-10-19', 0), (DAY, 1)): np.save(f'{tmp}{coin}-{d}.npy', np.stack([p, p, p, q, b], 1)[k * 86400:(k + 1) * 86400])
    n = 260; ms = np.sort(rng.integers(500, 900000, n)); m = np.clip(.5 + np.cumsum(rng.normal(0, .012, n)), .06, .94); yes = rng.random(n) < .5; px = np.round(m + np.where(yes, .01, -.0), 2); sz = np.round(rng.exponential(60, n) + 1, 2)
    trades.append([[int(a), float(x), int(y), float(z)] for a, x, y, z in zip(ms, px, yes, sz)]); r = np.zeros(n, T.REC); r['ms'] = ms; r['px'] = np.round(px * 1000).astype(int) + 32768 * yes; r['n'] = sz; open(f'{tmp}{coin}-{DAY}.bin', 'wb').write(struct.pack('<II', base + (SLOT + 1) * 900, n) + r.tobytes())
prev = [int(x) for x in rng.integers(0, 2, 9)]; res = {c: {base + SLOT * 900: (1., prev[j]), base + (SLOT + 1) * 900: (1., 1)} for j, c in enumerate(F.Q.COINS)}
T.DIR = T.S1 = tmp; F.OUT = tmp; T.results = lambda c: res[c]; F.day(DAY); z = np.load(f'{tmp}{DAY}.npz'); X = z['X'][:, SLOT]
# a small forest and linear model on noise, only to check the arithmetic
A = np.nan_to_num(np.concatenate([X.reshape(-1, X.shape[-1])] * 4)); A += rng.normal(0, .3, A.shape); y = rng.random(len(A)) < .5; m = (rng.normal(0, .02, K.J), lgb.train(dict(objective='binary', num_leaves=6, min_data_in_leaf=20, learning_rate=.3, verbosity=-1, seed=1), lgb.Dataset(A.astype(np.float32), y, init_score=A[:, 0]), 12)); rule = dict(enter=.04, keep=.03, kappa=1., least=.015, mix=.2); s = K.predict(m, DAY)[:, SLOT] @ np.array([.2, .8])
# the order simulator on the same tapes, with a generous made-up signal so that orders happen
orders = []; differ = 0; rng2 = np.random.default_rng(11)
for c, coin in enumerate(F.ALT):
    b = O.book(coin, DAY); q = np.full((1, len(F.GRID), 2), np.nan); q[0] = np.stack([F.lgt((b['A'] + b['B'])[0, F.GRID - 1] / 2 + .05), F.lgt(1 - (b['A'] + b['B'])[0, F.GRID - 1] / 2 + .05 * (c % 2))], 1) + rng.normal(0, .15, (len(F.GRID), 2)); o = O.trade(b['first'], b['ms'], b['p'], b['yes'], b['n'], b['A'], b['B'], b['V'], q, F.GRID, 4, 39, .04, .03, 1., 1000, 90., 300., .015, 40.)[0]; share = np.round(rng2.uniform(.1, 1, (1, len(F.GRID), 2)), 3); h = O.trade(b['first'], b['ms'], b['p'], b['yes'], b['n'], b['A'], b['B'], b['V'], q, F.GRID, 4, 39, .04, .03, 1., 1000, 90., 5000., .015, 400., 1, share)[0]; loose = O.trade(b['first'], b['ms'], b['p'], b['yes'], b['n'], b['A'], b['B'], b['V'], q, F.GRID, 4, 39, .04, .03, 1., 1000, 90., 5000., .015, 400.)[0]; differ = differ + (loose[3] != h[3]); slow = O.trade(b['first'], b['ms'], b['p'], b['yes'], b['n'], b['A'], b['B'], b['V'], q, F.GRID, 4, 39, .04, .03, 1., 2000, 90., 300., .015, 40.)[0]; orders.append(dict(signal=[[round(float(v), 9) for v in r] for r in q[0]], side=int(o[1]), paid=float(o[2]), got=float(o[3]), at=float(o[4]), price=float(o[5]), strict=[int(h[1]), float(h[3]), float(h[2])], slow=[int(slow[1]), float(slow[3]), float(slow[2])], share=share[0].tolist()))
# bets shaped by their risk, inside and outside the weak hours
h = dict(stretch=3., big=2., weak=[8, 16, .5]); sb = np.round(rng2.uniform(.02, .98, (1, 96, 1, 2)), 3); sq = F.lgt(sb) + rng2.normal(0, .4, sb.shape); so, sz = K.shape(sq, sb, h); shaped = [[float(x) for x in (sq[0, i, 0, d], sb[0, i, 0, d], base + i * 900, so[0, i, 0, d], sz[0, i, 0, d])] for i in range(0, 96, 5) for d in (0, 1)]
json.dump(dict(shape=h, shaped=shaped, open=base + SLOT * 900, prev=[2 * p - 1 for p in prev], trades=trades, grid=[int(F.GRID[g]) for g in G], features=[[[float(f'{v:.7g}') for v in X[c, g]] for c in range(8)] for g in G], value=[[[float(f'{v:.7g}') for v in s[c, g]] for c in range(8)] for g in G], model=K.export(m, rule), orders=orders), open(os.path.join(HERE, '../../test/desk-fixture.json'), 'w'))
print('fixture written;', sum(o['got'] > 0 for o in orders), 'of 8 orders filled;', differ, 'differ under strict fills')
