"""Probability models that start from the Kalshi price and learn only what it misses.

Rows are oriented to one side of a contract, so one model covers YES and NO. Every feature with a sign flips with the side.
"""
import numpy as np
import data as Q, feat as X

SIGNED = ['lm', 'btc', 'others', 'eth', 'lf', 'lfb', 'gapf', 'z60', 'z180', 'z600', 'z1800', 'z7200', 'i60', 'i180', 'i600', 'o10', 'o30', 'o60', 'o300', 'bo30', 'bo60', 'bz60', 'dl1', 'dl3', 'bdl1', 'press', 'prev']
PLAIN = ['minute', 'spread', 'lv', 'cv', 'volr', 'volr2', 'volu', 'hour', 'bvolr']
NAMES = SIGNED + PLAIN


def fair(K, F, train):
    """Independent fair value: a log-HAR variance forecast per coin and a fitted probability scale, learned on `train` slots."""
    from scipy.stats import norm
    from scipy.optimize import minimize_scalar
    A, S, _ = F['d'].shape; lv = [np.log(np.maximum(F[f'v{w}'], 1e-14)) for w in X.VOLW]; M = np.stack([np.ones_like(lv[0])] + lv + [np.log(np.maximum(F['season'], 1e-3))], -1); sig = np.full(F['d'].shape, np.nan)
    good = np.isfinite(F['d']) & np.isfinite(F['v86400']) & (F['v3600'] > 0); tr = np.broadcast_to(train[None, :, None], good.shape) & good
    for c in range(A):
        a = tr[c] & (F['rv_next'][c] > 0)
        if a.sum() > 500: w = np.linalg.lstsq(M[c][a].astype(float), np.log(F['rv_next'][c][a].astype(float)), rcond=None)[0]; sig[c] = np.exp(M[c] @ w)
    z = F['d'] / np.sqrt(sig * F['taueff']); y = np.repeat((K['res'] == 1)[:, :, None], 14, 2).astype(float); m = tr & np.isfinite(z) & (K['res'] >= 0)[:, :, None]
    g = lambda k: -np.mean(np.log(np.clip(np.where(y[m] > .5, norm.cdf(z[m] * k), norm.cdf(-z[m] * k)), 1e-5, 1))); k = minimize_scalar(g, bounds=(.4, 1.6), method='bounded').x
    return norm.cdf(z * k), sig, k


def table(K, F, q, train):
    """dict of [coin, slot, 14] YES-oriented features. `train` marks the slots the fair-value model may learn from."""
    pf, sig, k = fair(K, F, train); T = {n: q[n] for n in ('lm', 'btc', 'others', 'dl1', 'dl3', 'press', 'prev', 'spread', 'lv', 'cv')}; A = len(pf)
    T['eth'] = np.repeat(q['lm'][1:2], A, 0); T['lf'] = X.logit(pf); T['lfb'] = np.repeat(T['lf'][:1], A, 0); T['gapf'] = T['lf'] - T['lm']; s = np.sqrt(np.maximum(sig, 1e-14)); sb = s[:1]
    for h in (60, 180, 600, 1800, 7200): T[f'z{h}'] = np.clip(F[f'r{h}'] / (s * np.sqrt(h)), -6, 6)
    for h in (60, 180, 600): T[f'i{h}'] = np.clip(T[f'z{h}'] - np.repeat(F[f'r{h}'][:1] / (sb * np.sqrt(h)), A, 0), -6, 6)
    for w in X.FLOW: T[f'o{w}'] = F[f'o{w}']
    T['bo30'] = np.repeat(F['o30'][:1], A, 0); T['bo60'] = np.repeat(F['o60'][:1], A, 0); T['bz60'] = np.repeat(T['z60'][:1], A, 0); T['bdl1'] = np.repeat(q['dl1'][:1], A, 0)
    T['minute'] = np.broadcast_to(np.arange(1, 15, dtype=np.float32), q['lm'].shape); T['volr'] = np.log(np.maximum(F['v300'], 1e-14) / np.maximum(F['v3600'], 1e-14)); T['volr2'] = np.log(np.maximum(F['v3600'], 1e-14) / np.maximum(F['v86400'], 1e-14)); T['volu'] = F['volu']
    T['hour'] = np.broadcast_to(((K['close'] - 900) % 86400 / 3600)[None, :, None], q['lm'].shape).astype(np.float32); T['bvolr'] = np.repeat(T['volr'][:1], A, 0)
    return T, pf


def rows(T, m, side):
    """Feature matrix for tickets m (boolean [coin, slot, 14]), oriented to side +1 (YES) or -1 (NO)."""
    out = np.empty((int(m.sum()), len(NAMES)), np.float32)
    for j, n in enumerate(NAMES): v = T[n][m]; out[:, j] = v * side if n in SIGNED else v
    return np.nan_to_num(out, nan=0., posinf=0., neginf=0.)


def logistic(M, y, l2, base, wt=None):
    """Ridge logistic regression on standardised columns with a fixed offset. Odd in the signed features by construction (no intercept)."""
    s = M.std(0) + 1e-9; Z = M / s; w = np.zeros(Z.shape[1]); R = l2 * np.eye(len(w))
    for _ in range(25):
        p = 1 / (1 + np.exp(-np.clip(base + Z @ w, -30, 30))); H = (Z * (p * (1 - p))[:, None]).T @ Z / len(y) + R; d = np.linalg.solve(H, Z.T @ (p - y) / len(y) + R @ w); w -= d
        if np.abs(d).max() < 1e-7: break
    return w / s


def logloss(p, y): p = np.clip(p, 1e-5, 1 - 1e-5); return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def cluster_t(e, slot, n):
    """Mean and t-value with everything in one 15-minute slot counted as one observation (coins move together)."""
    c = np.bincount(slot, weights=e, minlength=n); return e.mean(), e.sum() / max(np.sqrt((c ** 2).sum()), 1e-12)
