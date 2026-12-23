"""python3 -m unittest test_quant     Checks the order simulator by hand-made tapes, and that nothing in the pipeline can see the future."""
import os, sys, shutil, tempfile, unittest, struct, warnings, numpy as np
from unittest import mock
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); warnings.filterwarnings('ignore')
import orders as O, fine as F, ticks as T, tape as P, pub as B, goal as G

GRID = np.arange(180, 781, 15)


def tape(rows):
    """rows: (ms, YES price, taker bought YES, contracts) of one contract -> arguments for trade()"""
    ms = np.array([r[0] for r in rows], np.int64); p = np.array([r[1] for r in rows], float); y = np.array([bool(r[2]) for r in rows]); n = np.array([r[3] for r in rows], float); return np.array([0, len(rows)]), ms, p, y, n


def play(rows, sig, bid=.40, ask=.42, V=None, **kw):
    a = dict(e0=.04, keep=.03, kappa=1., lat=1000, queue=50., want=100., crowd=0., strict=0, share=1.); a.update(kw); A = np.full((1, 900), ask); B = np.full((1, 900), bid); V = np.zeros((1, 900), np.float32) if V is None else V
    s = np.full((1, len(GRID), 2), np.nan); s[0, :, 0] = np.log(sig / (1 - sig)); return O.trade(*tape(rows), A, B, V, s, GRID, 4, 39, a['e0'], a['keep'], a['kappa'], a['lat'], a['queue'], a['want'], .015, a['crowd'], a['strict'], np.full((1, len(GRID), 2), a['share']))[0]


class Orders(unittest.TestCase):
    def test_waits_its_turn_in_the_queue(self):                       # spread of one tick: we join at .40 behind 50 contracts
        r = play([(250000, .40, 0, 30), (251000, .40, 0, 30), (252000, .40, 0, 500)], .5, ask=.41); self.assertAlmostEqual(r[3], 100); self.assertAlmostEqual(r[2], 40.); self.assertEqual(r[4], 251000)
        r = play([(250000, .40, 0, 30), (251000, .40, 0, 30)], .5, ask=.41); self.assertAlmostEqual(r[3], 10)

    def test_steps_ahead_when_there_is_room(self):
        r = play([(250000, .40, 0, 30)], .5); self.assertAlmostEqual(r[5], .41); self.assertAlmostEqual(r[3], 30)

    def test_buyers_do_not_fill_a_bid(self):
        self.assertEqual(play([(250000, .42, 1, 500)], .5)[1], -1)

    def test_a_move_through_us_fills_us(self):
        r = play([(250000, .39, 0, 1)], .5, ask=.41, crowd=1000.); self.assertAlmostEqual(r[3], 100)
        r = play([(250000, .39, 1, 1)], .5, ask=.41, crowd=1000.); self.assertAlmostEqual(r[3], 100)           # an offer below our bid means we were hit first

    def test_strict_fills(self):                                       # our bid .40: selling to it costs a taker 1.7 cents, so .39 is a shallow dip and .37 is not
        r = lambda *t: play([(250000, *t)], .5, ask=.41, crowd=1000., strict=1)[3]; self.assertAlmostEqual(r(.39, 0, 7), 7); self.assertAlmostEqual(r(.37, 0, 7), 100); self.assertAlmostEqual(r(.39, 1, 7), 100)

    def test_smaller_share(self):
        self.assertAlmostEqual(play([(250000, .40, 0, 500)], .5, ask=.41, share=.25)[3], 25)

    def test_nothing_before_the_order_arrives(self):                   # first grid time is 240 s, reaction one second
        self.assertEqual(play([(240999, .40, 0, 500)], .5)[1], -1); self.assertGreater(play([(241001, .40, 0, 500)], .5)[3], 0)

    def test_needs_enough_value(self):
        self.assertEqual(play([(250000, .40, 0, 500)], .43)[1], -1)

    def test_pulled_when_the_coin_turns(self):                         # the coin's own price drops at second 245: gone from 247.0 on, one second after it is known
        V = np.zeros((1, 900), np.float32); V[0, 245:] = -.4; self.assertEqual(play([(247001, .40, 0, 500)], .5, V=V)[1], -1); self.assertGreater(play([(246900, .40, 0, 500)], .5, V=V)[3], 0)

    def test_post_only(self):                                          # the offer falls onto our price before the order arrives
        A = np.full((1, 900), .41); A[0, 240:] = .40; B = np.full((1, 900), .40); B[0, 240:] = .39; s = np.full((1, len(GRID), 2), np.nan); s[0, 4, 0] = 0.
        self.assertEqual(O.trade(*tape([(241500, .39, 0, 500)]), A, B, np.zeros((1, 900), np.float32), s, GRID, 4, 4, .04, .03, 1., 1000, 0., 100., .015, 1e9)[0][1], -1)

    def test_post_only_half_a_second_later(self):                      # we see .40 and .42 and bid .41; 0.2 s later the offer falls to .41, so the order is refused; 0.7 s later it was already in the book
        def fill(ms):
            rows = [(1000, .42, 1, 10), (1500, .40, 0, 10), (239000, .42, 1, 10), (239500, .40, 0, 10), (240000 + ms, .41, 1, 10), (241000, .41, 0, 500)]; f, t, p, y, n = tape(rows); k = np.zeros(len(rows), np.int32); a, b, *_ = P.state(k, t, p, y, n, 1); s = np.full((1, len(GRID), 2), np.nan); s[0, 4, 0] = 0.
            late = O.arrival(dict(k=k, ms=t, p=p, yes=y, n=n, A=a, B=b, close=[0], cent=False), 500); return O.trade(f, t, p, y, n, a, b, np.zeros((1, 900), np.float32), s, GRID, 4, 4, .04, .03, 1., 500, 0., 100., .015, 1e9, late=late)[0][3]
        self.assertEqual(fill(200), 0); self.assertEqual(fill(700), 100)

    def test_quotes_the_tape_does_not_know_stay_until_a_trade_moves_them(self):
        f, t, p, y, n = tape([(1000, .42, 1, 10), (1500, .40, 0, 10), (5200, .41, 1, 10)]); a, b, *_ = P.state(np.zeros(3, np.int32), t, p, y, n, 1); A = a.copy(); A[0, 3:5] = .44
        late = O.arrival(dict(k=np.zeros(3, np.int32), ms=t, p=p, yes=y, n=n, A=A, B=b, close=[0], cent=False), 500); self.assertEqual(late[0][0, 3], .44); self.assertEqual(late[0][0, 4], .41)


class NoPeeking(unittest.TestCase):
    """Rewrites everything after second 420 of one 15-minute window with garbage and checks that no earlier feature, quote or fair value moves."""
    @classmethod
    def setUpClass(c):
        c.day = '2026-10-20'
        if not all(os.path.exists(f'{T.DIR}{k}-{c.day}.bin') for k in F.Q.COINS): raise unittest.SkipTest('no tape on disk')
        c.keep = (T.DIR, T.S1, F.OUT); c.tmp = tempfile.mkdtemp() + '/'; c.slot = 50; c.cut = 420; os.makedirs(c.tmp + 'trades'); os.makedirs(c.tmp + 's1'); os.makedirs(c.tmp + 'a'); os.makedirs(c.tmp + 'b'); F.OUT = c.tmp + 'a/'; F.day(c.day); rng = np.random.default_rng(1)
        for k in F.Q.COINS:
            raw = open(f'{T.DIR}{k}-{c.day}.bin', 'rb').read(); i = 0; out = []
            while i < len(raw):
                cl, n = struct.unpack_from('<II', raw, i); r = np.frombuffer(raw, T.REC, n, i + 8).copy(); i += 8 + 10 * n
                if (cl // 900) % 96 == (c.slot + 1) % 96: late = r['ms'] >= c.cut * 1000; r['px'][late] = rng.integers(1, 999, late.sum()) + 32768 * rng.integers(0, 2, late.sum()); r['n'][late] = rng.random(late.sum()) * 1e4
                if (cl // 900) % 96 != (c.slot + 1) % 96 and ((cl // 900 - 1) % 96) > c.slot: r['px'] = 500
                out.append(struct.pack('<II', cl, n) + r.tobytes())
            open(f'{c.tmp}trades/{k}-{c.day}.bin', 'wb').write(b''.join(out))
            for f in os.listdir(T.S1):
                if f in (f'{k}-2026-10-19.npy', f'{k}-2026-10-20.npy', f'{k}-2026-10-21.npy'):
                    x = np.load(T.S1 + f).copy()
                    if '10-20' in f: x[c.slot * 900 + c.cut:] *= 1 + rng.random((86400 - c.slot * 900 - c.cut, 5))
                    if '10-21' in f: x *= 3
                    np.save(c.tmp + 's1/' + f, x)
        T.DIR, T.S1, F.OUT = c.tmp + 'trades/', c.tmp + 's1/', c.tmp + 'b/'; F.day(c.day); c.a, c.b = [dict(np.load(f'{c.tmp}{k}/{c.day}.npz')) for k in 'ab']

    @classmethod
    def tearDownClass(c): T.DIR, T.S1, F.OUT = c.keep; shutil.rmtree(c.tmp)

    def test_features_know_only_the_past(self):
        g = F.GRID <= self.cut
        for k in ('X', 'bid', 'ask'):
            np.testing.assert_allclose(self.a[k][:, :self.slot], self.b[k][:, :self.slot], rtol=1e-5, atol=1e-5, equal_nan=True)                    # every earlier window
            np.testing.assert_allclose(self.a[k][:, self.slot][:, g], self.b[k][:, self.slot][:, g], rtol=1e-4, atol=1e-4, equal_nan=True)          # this window up to the cut
        self.assertFalse(np.allclose(self.a['X'][:, self.slot][:, ~g], self.b['X'][:, self.slot][:, ~g], equal_nan=True))                            # and the garbage did reach the rest


class Rebuilt(unittest.TestCase):
    def test_sides_know_only_the_past(self):                            # who started a trade is guessed from the trades before it and the coin a second earlier
        rng = np.random.default_rng(2); k = np.repeat([0, 1], 200); sec = np.concatenate([np.sort(rng.integers(0, 900, 200)) for _ in (0, 1)]); p = rng.integers(20, 80, 400) / 100; n = rng.random(400) * 50; f = rng.random((2, 900)); cut = 150; a = B.past(k, sec, p, n, f)
        p[cut:200] = rng.integers(1, 99, 50) / 100; n[cut:200] *= 3; f[0, sec[cut]:] = rng.random(900 - sec[cut]); b = B.past(k, sec, p, n, f); np.testing.assert_array_equal(a[:cut], b[:cut]); np.testing.assert_array_equal(a[200:], b[200:]); self.assertFalse(np.array_equal(a[cut:200], b[cut:200]))


class Money(unittest.TestCase):
    """Tables as desk.run makes them: coin, slot, won, dollars paid, contracts. Two order sizes, 30 days."""
    def tables(c, edge, seed=1):
        rng = np.random.default_rng(seed); s = np.sort(rng.integers(0, 30 * 96, 3000)); won = rng.random(3000) < .5 + edge; return {w: np.c_[np.ones(3000), s, won, np.full(3000, .5 * w), np.full(3000, w)] for w in (100., 400.)}

    def test_the_brake(self):
        for x, want in ((25000, 300), (20000, 150), (15000, 0), (14000, 0)): self.assertAlmostEqual(G.want(float(x), 25000., 300., .6), want)
        self.assertAlmostEqual(G.want(40000., 40000., 300., .6), 480)                                   # a new best level is full size again, for the bigger account

    def test_never_under_the_floor(self):
        for seed in range(5): p, low = G.month(self.tables(-.05, seed), 300, cap=600, floor=.6); self.assertLess(low, .4); self.assertLess(p[-1], G.CASH)

    def test_both_ways_to_count_agree(self):
        T = self.tables(.01); W = np.array(sorted(T)); X = np.zeros((2, 30, 96))
        for i, w in enumerate(W): t = T[w]; s = t[:, 1].astype(int); np.add.at(X, (i, s // 96, s % 96), t[:, 2] * t[:, 4] - t[:, 3])
        for floor in (None, .6):
            p, low = G.month(T, 300, cap=600, floor=floor); m, f = G.play(X, W, np.arange(30)[None, None], 300., 600., -1. if floor is None else floor, True); self.assertAlmostEqual(p[-1] / G.CASH, m[0, 0], 6); self.assertAlmostEqual(low, f[0, 0], 6)


class Version7(unittest.TestCase):
    def test_the_weekly_correction_finds_what_is_there(self):
        import now as N
        rng = np.random.default_rng(3); n = 400000; lm = rng.normal(0, 1, n); d = rng.normal(0, .2, n); y = rng.random(n) < 1 / (1 + np.exp(-(lm - .05 + .7 * d))); a, b = N.trust(np.c_[rng.random(n), y, lm, d]); self.assertAlmostEqual(a, -.05, delta=.02); self.assertAlmostEqual(b, .7, delta=.07)

    def test_many_models_in_one_file(self):
        import lightgbm as lgb, live as V, desk as K
        rng = np.random.default_rng(4); X = rng.normal(0, 1, (3000, len(F.NAMES))).astype(np.float32); y = (rng.random(3000) < 1 / (1 + np.exp(-X[:, 0]))).astype(float); M = [(rng.normal(0, .05, K.J), lgb.train(dict(objective='binary', num_leaves=7, verbosity=-1, seed=i), lgb.Dataset(X, y, init_score=X[:, 0]), 5)) for i in (1, 2)]
        m = V.merge(M, -.02, .9, dict(mix=.2)); x = X[:50].astype(float); each = [.2 * (x[:, 0] + x[:, :K.J] @ l) + .8 * (x[:, 0] + g.predict(x, raw_score=True)) for l, g in M]; np.testing.assert_allclose([V.value(m, q) for q in x], x[:, 0] - .02 + .9 * (np.mean(each, 0) - x[:, 0]), atol=1e-4)

    def test_a_block_that_was_not_over_is_trained_again(self):           # opinions on disk for one day of two are not taken for both
        import now as N; days = ['2026-12-22', '2026-12-23']; m = dict(half_life=60, days=0)
        with tempfile.TemporaryDirectory() as d, mock.patch.object(N.E, 'OUT', d + '/'), mock.patch.object(N, 'train', return_value=None) as train, mock.patch.object(N, 'side'), mock.patch.object(N.K, 'predict', return_value=np.zeros(3)):
            os.mkdir(d + '/mem'); f = N.fit(('2026-12-15', days[:1], m, {})); N.fit(('2026-12-15', days[:1], m, {})); self.assertEqual(train.call_count, 1)
            self.assertEqual(N.fit(('2026-12-15', days, m, {})), f); self.assertEqual(train.call_count, 2); self.assertTrue(N.holds(f, days))

    def test_a_broken_download_is_noticed(self):
        import json, data as Q
        keep = (T.DIR, B.HERE, Q.GOODS); tmp = tempfile.mkdtemp(); c = 1793491200 + 900      # November 1, 00:15 UTC
        try:
            os.makedirs(tmp + '/data'); T.DIR, B.HERE, Q.GOODS = tmp + '/', tmp + '/a/b', False; os.makedirs(B.HERE); r = np.zeros(2, T.REC); r['ms'] = 1000; r['px'] = 500; r['n'] = 50
            with open(tmp + '/ETH-2026-11-01.bin', 'wb') as f:
                for i in (0, 1): f.write(struct.pack('<II', c + 900 * i, 2) + r.tobytes())
            json.dump(dict(markets=[[c, 0, 0, 100, []], [c + 900, 0, 0, 300, []], [c + 1800, 0, 0, 40, []]]), open(tmp + '/data/ETH.json', 'w')); self.assertEqual(B.holes('ETH', '2026-11-01'), [c + 900, c + 1800])
        finally: T.DIR, B.HERE, Q.GOODS = keep; shutil.rmtree(tmp)


class Race(unittest.TestCase):
    def test_the_height_of_the_normal_curve(self):
        import race as R; from scipy.stats import norm
        p = np.array([1e-6, .001, .0242, .0243, .1, .5, .7, .9999]); np.testing.assert_allclose([R.height(x) for x in p], norm.pdf(norm.ppf(p)), rtol=1e-6); self.assertEqual([R.height(x) for x in (-1., 0., 1.)], [0, 0, 0])

    def test_the_deadline_formula(self):
        """One day of coin flips that win or lose half of what they cost: after every window the account must be where the formula says."""
        import race as R; from scipy.stats import norm
        W = np.array(R.SIZES); rng = np.random.default_rng(4); up = rng.integers(0, 2, 96); C = np.repeat(.5 * W[:, None, None], 96, 2); P = np.where(up, .25, -.25) * W[:, None, None]
        for start, aim in ((250., 1.), (250., 1.02), (9990., 1.02)):
            x = start; G = aim * 10000
            for s in range(96):
                n = min(1.5 * G * norm.pdf(norm.ppf(x / G)) / (.771 * np.sqrt(96 - s)), 2000.)
                if n >= 1: x += (.25 if up[s] else -.25) * min(n, x / .5)
                if x >= 10000: break
            hit, low, path = R.race(P, C, W, np.zeros((1, 1), int), 1.5, 10000., start, 2000., .771, aim); self.assertAlmostEqual(path[0, 1] if hit[0] < 0 else 10000., min(x, 10000.), places=4)
        hit, _, path = R.race(P, C, W, np.zeros((1, 1), int), 1., 1e9, 250., 2000.); y = 250.
        for u in up: y += (.25 if u else -.25) * min(.016 * y, y / .5) if .016 * y >= 1 else 0
        self.assertAlmostEqual(path[0, 1], y, places=6)


if __name__ == '__main__': unittest.main()
