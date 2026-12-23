"""The model's view every 15 seconds: features from the trade tape and 1-second spot prices, and what a resting order placed then would have got.

python3 fine.py [first day] [last day]   builds data/fine/<day>.npz for every day whose tape is complete
Everything known at grid time t uses seconds that ended by t. Arrays are [coin (8 altcoins), slot 96, grid, ...], YES-oriented.
"""
import os, sys, time, datetime as D, numpy as np, numba as nb
from concurrent.futures import ProcessPoolExecutor
import data as Q, ticks as T, tape as P

LAT = int(os.environ.get('LAT', 1000)); STEP = int(os.environ.get('STEP', 15)); GRID = np.arange(180, 781, STEP)      # seconds between looks
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/fine' + ('' if STEP == 15 else str(STEP)) + ('' if LAT == 1000 else f'-{LAT}ms') + Q.PLACE); ALT = Q.COINS[1:]; LEAD = Q.LEAD
DEPTH = dict(BTC=12000, ETH=1300, SOL=650, XRP=450, DOGE=250, BNB=300, HYPE=700, ZEC=430, NEAR=160, GOLD=1500, SILVER=300, WTI=800, NATGAS=300, COPPER=450, BRENT=5000, PLATINUM=600, PALLADIUM=600)      # usual contracts at the best price (75th percentile, books.py)
WANT = 100.; DROP = .01; LIFE = 60        # a probe order: reaction in ms, contracts, fall in value that pulls it, seconds it may live
SIGNED = ['lm', 'btc', 'eth', 'others', 'gap', 'gapb', 'd5', 'd15', 'd60', 'd180', 'bd5', 'bd15', 'bd60', 'z5', 'z15', 'z30', 'z60', 'z180', 'z600', 'z1800', 'z7200', 'b5', 'b15', 'b30', 'b60', 'b180', 'i60', 'i180', 'i600', 'o10', 'o30', 'o60', 'o300', 'bo10', 'bo30', 'bo60', 'k15', 'k60', 'k180', 'bk15', 'bk60', 'prev']
PLAIN = ['t', 'spread', 'age', 'lv', 'cv', 'volr', 'volr2', 'sigma', 'bvolr', 'hour']
NAMES = SIGNED + PLAIN
lgt = lambda p: np.log(np.clip(p, .002, .998) / (1 - np.clip(p, .002, .998)))


@nb.njit(cache=True)
def probe(first, ms, p, yes, n, A, B, V, grid, lat, queue, want, drop, life, slot, out, strict=0, cent=False):
    """Contracts filled by a resting order placed at each grid time on each side, pulled when the coin's own price costs it `drop` dollars of value.
    `strict` as in orders.trade: a shallow dip through our price fills only what was sold there."""
    for k in range(len(first) - 1):
        st = first[k]; end = first[k + 1]
        for g in range(len(grid)):
            s = grid[g] - 1; t1 = (s + 1) * 1000 + lat; t2 = (s + 1 + life) * 1000
            while st < end and ms[st] < t1: st += 1
            for d in range(2):
                b = B[k, s] if d == 0 else 1 - A[k, s]; a = A[k, s] if d == 0 else 1 - B[k, s]
                if np.isnan(b) or np.isnan(a) or b <= .001 or a >= .999: continue
                tk = .001 if (b < .1 - 1e-9 or b >= .9 - 1e-9) and not cent else .01; q = b; ah = queue
                if a - b > 1.5 * tk: q = b + tk; ah = 0.
                s2 = t1 // 1000 - 1
                if q >= (A[k, s2] if d == 0 else 1 - B[k, s2]) - 1e-9: continue
                m = (a + b) / 2; m = m * (1 - m); dead = float(t2); u = s + 1; got = 0.; i = st
                while i < end and ms[i] < dead and got < want:
                    while u < 899 and (u + 1) * 1000 + lat <= ms[i]:
                        x = (V[k, u] - V[k, s]) * (1 if d == 0 else -1) * m
                        if x < -drop: dead = (u + 1) * 1000. + lat; break
                        u += 1
                    if ms[i] >= dead: break
                    x = p[i] if d == 0 else 1 - p[i]; seller = (not yes[i]) if d == 0 else yes[i]
                    if strict and x < q - 1e-6 and seller and x > q - .07 * q * (1 - q) - .005: got += n[i]; ah = 0.
                    elif x < q - 1e-6 or (x < q + 1e-6 and not seller): got = want          # traded through us: a full fill
                    elif x < q + 1e-6:
                        if ah >= n[i]: ah -= n[i]
                        else: got += n[i] - ah; ah = 0.
                    i += 1
                out[slot[k], g, d] = min(got, want)


def day(d):
    f = f'{OUT}{d}.npz'
    if os.path.exists(f): return 0
    G = len(GRID); d0 = D.date.fromisoformat(d); base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); N = len(Q.COINS); nan = lambda *s: np.full(s, np.nan, np.float32)
    bid, ask, V, age = nan(N, 96, 900), nan(N, 96, 900), nan(N, 96, 900), nan(N, 96, 900); vb, vs = np.zeros((2, N, 96, 900)); res = np.full((N, 96), -1, np.int8); prev = np.zeros((N, 96), np.float32); fill = np.zeros((N, 96, G, 2), np.float32); hard = fill.copy()
    for c, coin in enumerate(Q.COINS):
        if not os.path.exists(f'{T.DIR}{coin}-{d}.bin'): continue
        x = P.build(coin, d)
        if x is None: continue
        K = len(x['close']); j = ((x['close'] - 900 - base) // 900).astype(np.int64); v = lgt(x['fair']).astype(np.float32); bid[c, j] = x['b']; ask[c, j] = x['a']; V[c, j] = v; age[c, j] = x['age']; vb[c, j] = x['vb']; vs[c, j] = x['vs']; res[c, j] = x['res']; R = T.results(coin)
        for s in range(96): r = R.get(base + s * 900); prev[c, s] = 0 if r is None else 2 * r[1] - 1
        for out, strict in ((fill, 0), (hard, 1)) if c else (): probe(np.searchsorted(x['k'], np.arange(K + 1)), x['ms'], x['p'], x['yes'], x['n'], x['a'], x['b'], v, GRID, LAT, float(DEPTH[coin]), WANT, DROP, LIFE, j, out[c], strict, x['cent'])
    if np.isnan(bid[0]).all() or np.isnan(bid[1:]).all(): return 0
    u = (np.arange(96)[:, None] * 900 + GRID[None] - 1); q = GRID - 1; mid = (bid + ask) / 2; lm = lgt(mid); X = nan(N, 96, G, len(NAMES)); put = lambda n, v: X.__setitem__((Ellipsis, NAMES.index(n)), v)
    take = lambda a, h=0: a[:, :, q - h]; now = take(lm); put('lm', now); put('btc', now[LEAD]); put('eth', np.repeat(now[1:2], N, 0)); alt = now.copy(); alt[0] = np.nan; own = np.nan_to_num(alt); pal = (LEAD[:, None] == LEAD[None]).astype(float); tot = np.einsum('ab,b...->a...', pal, own); cnt = np.einsum('ab,b...->a...', pal, np.isfinite(alt).astype(float)); put('others', np.where(cnt - np.isfinite(alt) > 0, (tot - own) / np.maximum(cnt - np.isfinite(alt), 1), 0)); gap = take(V) - now; put('gap', gap); put('gapb', gap[LEAD])
    for h in (5, 15, 60, 180): v = now - (take(lm, h) if h < 180 else np.where((q - h >= 0)[None, None], lm[:, :, np.maximum(q - h, 0)], 0)); put(f'd{h}', v); h < 180 and put(f'bd{h}', v[LEAD])
    cb = np.concatenate([np.zeros((N, 96, 1)), np.cumsum(vb - vs, 2)], 2); ct = np.concatenate([np.zeros((N, 96, 1)), np.cumsum(vb + vs, 2)], 2)
    for h in (15, 60, 180): v = (cb[:, :, q + 1] - cb[:, :, np.maximum(q + 1 - h, 0)]) / (ct[:, :, q + 1] - ct[:, :, np.maximum(q + 1 - h, 0)] + 50); put(f'k{h}', v); h < 180 and put(f'bk{h}', v[LEAD])
    Z = {}
    for c, coin in enumerate(Q.COINS):
        s = []
        for k in (-1, 0): g = f'{T.S1}{coin}-{d0 + D.timedelta(k)}.npy'; s.append(np.load(g, mmap_mode='r')[:, [0, 3, 4]].astype(np.float64) if os.path.exists(g) else np.full((86400, 3), np.nan))
        s = np.concatenate(s); px = s[:, 0]; ok = np.isfinite(px) & (px > 0)
        if not ok.any(): continue
        j = np.where(ok, np.arange(len(px)), 0); np.maximum.accumulate(j, out=j); lp = np.log(px[j].clip(1e-12)); lp[:np.argmax(ok)] = lp[np.argmax(ok)]; qv = np.nan_to_num(s[:, 1]); bv = np.nan_to_num(s[:, 2]); cq = np.concatenate([[0], np.cumsum(qv)]); cv = np.concatenate([[0], np.cumsum(2 * bv - qv)]); r2 = np.zeros(len(lp)); r2[10:] = (lp[10:] - lp[:-10]) ** 2 / 10; c2 = np.concatenate([[0], np.cumsum(r2)]); w = u + 86400; var = lambda h: (c2[w + 1] - c2[w + 1 - h]) / h; v3, v36, vd = var(300), var(3600), var(86399); sg = np.sqrt(.25 * var(900) + .35 * v36 + .4 * vd + 1e-14)
        for h in (5, 15, 30, 60, 180, 600, 1800, 7200): Z[c, h] = np.clip((lp[w] - lp[w - h]) / (sg * np.sqrt(h)), -6, 6); X[c, :, :, NAMES.index(f'z{h}')] = Z[c, h]
        for h in (10, 30, 60, 300): X[c, :, :, NAMES.index(f'o{h}')] = (cv[w + 1] - cv[w + 1 - h]) / (cq[w + 1] - cq[w + 1 - h] + 1e-9)
        X[c, :, :, NAMES.index('volr')] = np.log((v3 + 1e-14) / (v36 + 1e-14)); X[c, :, :, NAMES.index('volr2')] = np.log((v36 + 1e-14) / (vd + 1e-14)); X[c, :, :, NAMES.index('sigma')] = np.log(sg)
    for c in range(N):
        for h in (5, 15, 30, 60, 180): X[c, :, :, NAMES.index(f'b{h}')] = Z.get((LEAD[c], h), 0)
        for h in (60, 180, 600): X[c, :, :, NAMES.index(f'i{h}')] = np.clip(Z.get((c, h), 0) - Z.get((LEAD[c], h), 0), -6, 6) if (c, h) in Z else 0
        for h in (10, 30, 60): X[c, :, :, NAMES.index(f'bo{h}')] = X[LEAD[c], :, :, NAMES.index(f'o{h}')]
        X[c, :, :, NAMES.index('bvolr')] = X[LEAD[c], :, :, NAMES.index('volr')]
    put('prev', np.repeat(prev[:, :, None], G, 2)); put('t', np.broadcast_to(GRID / 60, (N, 96, G))); put('spread', take(ask) - take(bid)); put('age', np.minimum(take(age), 60)); vol = ct[:, :, q + 1]; put('lv', np.log1p(vol)); put('cv', np.log1p(ct[:, :, q + 1] - ct[:, :, np.maximum(q - 59, 0)])); put('hour', np.broadcast_to((np.arange(96) / 4)[None, :, None], (N, 96, G)))
    os.makedirs(OUT, exist_ok=True); np.savez(f + '.tmp.npz', X=X[1:], bid=take(bid)[1:], ask=take(ask)[1:], fill=fill[1:], hard=hard[1:], res=res[1:]); os.replace(f + '.tmp.npz', f); return 1


if __name__ == '__main__':
    a, b = (sys.argv + ['2025-12-11', '2026-11-01'])[1:3] if len(sys.argv) > 2 else ('2025-12-11', '2026-11-01'); have = {}
    for f in os.listdir(T.DIR):
        if f.endswith('.bin'): have.setdefault(f[-14:-4], set()).add(f[:-15])
    first = {c: D.datetime.fromtimestamp(min(T.results(c)), D.timezone.utc).date() for c in Q.COINS}; todo = [d for d in sorted(have) if a <= d <= b and all(c in have[d] for c in Q.COINS if str(first[c]) < d) and not os.path.exists(f'{OUT}{d}.npz')]; t = time.time()
    with ProcessPoolExecutor(3) as ex: n = sum(ex.map(day, todo))
    print('built', n, 'of', len(todo), 'days in', round(time.time() - t), 's; on disk', len([f for f in os.listdir(OUT) if f.endswith('.npz') and 'tmp' not in f]))
