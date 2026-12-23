"""Trains the 15-second model on some days and trades it, order by order, on others."""
import os, sys, time, datetime as D, numpy as np, lightgbm as lgb
from concurrent.futures import ProcessPoolExecutor
import data as Q, fine as F, orders as O, model as M

TREES = dict(objective='binary', learning_rate=.03, num_leaves=15, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=50, verbosity=-1); ROUNDS = 250; RIDGE = .002; J = len(F.SIGNED)
BASE = dict(lo=240, hi=765, e0=.04, keep=.03, kappa=.7, lat=1000, q=1., want=100., mm=1.)


def load(days, every=1, off=0, half=None, fills='fill'):
    """Rows of filled probe orders for training: features turned to our side, result, contracts filled (0-1), Kalshi's own log-odds.
    `half`: days after which a row counts half as much."""
    last = D.date.fromisoformat(days[-1])
    X, Y, W, L = [], [], [], []
    for d in days:
        z = np.load(f'{F.OUT}{d}.npz'); x = z['X']; f = z[fills]; r = z['res'][:, :, None]; pick = np.zeros(x.shape[2], bool); pick[off::every] = True; ok = (r >= 0) & np.isfinite(x[..., 0]) & pick[None, None]
        for s in (0, 1):
            m = ok & (f[..., s] > 0); a = np.nan_to_num(x[m]); y = np.broadcast_to(r, m.shape)[m] == 1
            if s: a[:, :J] *= -1; y = ~y
            X.append(a); Y.append(y); W.append(f[..., s][m] / F.WANT * (.5 ** ((last - D.date.fromisoformat(d)).days / half) if half else 1)); L.append(a[:, 0])
    return np.concatenate(X), np.concatenate(Y).astype(np.float32), np.concatenate(W), np.concatenate(L)


def ridge(X, y, w, base, l2=RIDGE):
    s = X[:, :J].std(0).astype(np.float64) + 1e-9; b = np.zeros(J); n = w.sum(); C = 300000
    for _ in range(12):
        G = l2 * b; A = l2 * np.eye(J)
        for i in range(0, len(y), C): Z = X[i:i + C, :J].astype(np.float64) / s; p = 1 / (1 + np.exp(-np.clip(base[i:i + C] + Z @ b, -30, 30))); v = w[i:i + C]; G = G + Z.T @ (v * (p - y[i:i + C])) / n; A = A + (Z * (v * p * (1 - p))[:, None]).T @ Z / n
        d = np.linalg.solve(A, G); b -= d
        if np.abs(d).max() < 1e-6: break
    return b / s


def fit(days, threads=4, leaf=None, **kw):
    X, y, w, base = load(days, **kw); b = ridge(X, y, w, base); g = lgb.train(dict(TREES, seed=1, num_threads=threads, min_data_in_leaf=leaf or max(1500, len(y) // 400)), lgb.Dataset(X, y, weight=w, init_score=base), ROUNDS); return b, g, len(y)


def export(m, rule):
    """The model as plain JSON for desk.mjs: linear weights, and each tree as arrays (feature or -1 for a leaf, threshold or leaf value, left, right)."""
    trees = []
    for t in m[1].dump_model()['tree_info']:
        f, x, l, r = [], [], [], []

        def walk(n):
            i = len(f); f.append(-1); x.append(0.); l.append(0); r.append(0)
            if 'leaf_value' in n: x[i] = float(f"{n['leaf_value']:.7g}"); return i
            f[i] = n['split_feature']; x[i] = n['threshold']; l[i] = walk(n['left_child']); r[i] = walk(n['right_child']); return i
        walk(t['tree_structure']); trees.append(dict(f=f, x=x, l=l, r=r))
    return dict(rule=rule, depth=F.DEPTH, names=F.NAMES, linear=[float(f'{v:.8g}') for v in m[0]], trees=trees)


def predict(m, d):
    """[coin, slot, grid, side, (ridge, trees)] log-odds that the side wins."""
    x = np.load(f'{F.OUT}{d}.npz')['X']; sh = x.shape[:3]; x = np.nan_to_num(x.reshape(-1, x.shape[-1])); out = []
    for s in (1, -1): a = x.copy(); a[:, :J] *= s; out.append(np.stack([a[:, 0] + a[:, :J] @ m[0], a[:, 0] + m[1].predict(a, raw_score=True, num_threads=1)], -1))
    return np.stack(out, 1).reshape(*sh, 2, 2).astype(np.float32)


def bids(d): z = np.load(f'{F.OUT}{d}.npz'); return np.stack([z['bid'], 1 - z['ask']], -1).astype(np.float64)


def same_way(q, b, e0, lo):
    """How many coins have shown a side worth `e0` more than its best bid by each grid time since `lo`: [slot, grid, side]. They mostly win or lose together."""
    up = (1 / (1 + np.exp(-q)) - b > e0) & np.isfinite(b); up[:, :, F.GRID < lo] = False; return np.logical_or.accumulate(up, 2).sum(0)


def shape(q, bid, h):
    """Bets shaped by their risk, as Kelly would. A contract at price p swings by the root of p(1-p), so near 0 and 1 less value is asked for (at most
    h['stretch'] times less) and more contracts are bought, up to h['big'] times; in the weak hours (UTC) h['weak'] = [from, to, share] fewer.
    q: log-odds [coin, slot, grid, side], bid: best bid of each side. Returns log-odds with the value over the bid stretched, and the size factor."""
    v = np.clip(bid * (1 - bid), 1e-4, 1); m = np.minimum(.5 / np.sqrt(v), h['stretch']); w = np.clip(bid + (1 / (1 + np.exp(-q)) - bid) * m, 1e-4, 1 - 1e-4); t = np.arange(96) / 4; a, b, k = h['weak']
    return np.log(w / (1 - w)), np.nan_to_num(np.minimum(.25 / v, h['big']), nan=1.) * np.where((t >= a) & (t < b), k, 1.)[:, None, None]


def grown(q, bid, e0, power):
    """More contracts for more value: (value over the best bid / the least we ask for) to the given power, from 1 to 3 times that least."""
    return np.nan_to_num(np.clip((1 / (1 + np.exp(-q)) - bid) / e0, 1, 3) ** power, nan=1.)


def trade(a):
    """All settings for one coin-day; `sig` holds every coin's opinions for that day. Rows: coin, slot (from START), won, dollars paid, contracts, ms, side, seconds live, value over price, price."""
    coin, d, every, grid = a; b = O.book(coin, d); c0 = F.ALT.index(coin)
    if b is None: return None
    bid = bids(d)
    books = {l: O.arrival(b, l) for l in {g['lat'] for g in grid} if l % 1000}; i0 = (D.date.fromisoformat(d) - D.date.fromisoformat('2025-12-11')).days * 96; base = int(D.datetime.fromisoformat(d).replace(tzinfo=D.timezone.utc).timestamp()); j = ((b['close'] - 900 - base) // 900).astype(int); out = []
    for g in grid:
        w = g.get('w', .5); q = (w * every[..., 0] + (1 - w) * every[..., 1]).astype(np.float64); G = F.GRID; lo, hi = np.searchsorted(G, g['lo']), np.searchsorted(G, g['hi'], 'right') - 1; size = 1.
        if g.get('shape'): q, size = shape(q, bid, g['shape']); size = size[c0]
        if g.get('grow'): size = size * grown(q, bid, g['e0'], g['grow'])[c0]
        s = q[c0][j]; share = (1 / (1 + g['rho'] * np.maximum(same_way(q, bid, g['e0'], g['lo']) - 1, 0)) * size)[j] if g.get('rho') else None
        o = O.trade(b['first'], b['ms'], b['p'], b['yes'], b['n'], b['A'], b['B'], b['V'], s, G, lo, hi, g['e0'], g['keep'], g['kappa'], g['lat'], g['q'] * F.DEPTH[coin], g['want'], .015, g['mm'] * F.DEPTH[coin], g.get('strict', 0), share, b['cent'], g.get('last', 0), books.get(g['lat'])); m = (o[:, 1] >= 0) & (b['res'] >= 0); y = np.where(o[m, 1] == 0, b['res'][m] == 1, b['res'][m] == 0)
        out.append(np.c_[np.full(m.sum(), Q.COINS.index(coin)), i0 + j[m], y, o[m, 2], o[m, 3], o[m, 4], o[m, 1], np.full(m.sum(), o[:, 6].mean()), o[m, 7], o[m, 5]])
    return out


def run(sig, grid, coins=F.ALT, workers=4):
    """sig: {day: predict(...)}. One table of trades per setting."""
    jobs = [(c, d, sig[d], grid) for c in coins for d in sig]
    with ProcessPoolExecutor(workers) as ex: R = [r for r in ex.map(trade, jobs, chunksize=4) if r is not None]
    return [np.concatenate([r[i] for r in R]) for i in range(len(grid))]


def line(r, want=100.):
    e = r[:, 2] * r[:, 4] - r[:, 3]; s = r[:, 1].astype(int); n = s.max() + 1; cl = np.bincount(s, weights=e, minlength=n); t = e.sum() / np.sqrt((cl ** 2).sum()); u = np.unique(s // 96); d = np.bincount(s // 96, weights=e)[u]; D_ = len(u)
    return f'{len(r) / D_:4.0f}/day filled {100 * r[:, 4].mean() / want:3.0f}%  {100 * e.sum() / r[:, 4].sum():+5.2f}c {100 * e.sum() / r[:, 3].sum():+5.1f}% z {t:+.2f}  day mean/sd {d.mean() / d.std():+.2f}  ${d.mean():6.0f}/day  up {100 * (d > 0).mean():.0f}%  live {r[:, 7].mean():.0f}s'
