"""Features for every contract at every minute mark, from 1-second spot prices and Kalshi quotes.

Everything about spot is measured `lag` seconds BEFORE the minute mark whose quote would be traded, so a signal always
has that long to be computed and sent. Arrays are [coin, slot, 14]; index 0 is one minute after the open.
"""
import numpy as np, datetime as D
import data as Q

HOR = (5, 15, 30, 60, 180, 600, 1800, 7200)          # look-back windows for momentum, seconds
VOLW = (60, 300, 900, 3600, 14400, 86400)            # look-back windows for volatility, seconds
FLOW = (10, 30, 60, 300)                             # look-back windows for signed spot volume, seconds


def spot(K, start, end, lag=5, coins=None):
    """Spot features. The settlement is the mean of the last 60 seconds, so the effective time left is 40 s shorter."""
    A, S = K['res'].shape; T0 = K['T0']; mins = np.arange(1, 15); F = {}
    open_ = (K['close'] - 900 - Q.ts(start)).astype(np.int64); t = open_[:, None] + 60 * mins[None, :] - lag   # [S,14] second index
    names = ['d', 'taueff'] + [f'r{h}' for h in HOR] + [f'v{w}' for w in VOLW] + [f'o{w}' for w in FLOW] + ['volu', 'season', 'rv_next', 'set']
    for n in names: F[n] = np.full((A, S, 14), np.nan, np.float32)
    tau = 900 - 60 * mins + lag; F['taueff'][:] = np.maximum(tau - 40, 1)[None, None, :]
    for c, coin in enumerate(K['coins']):
        x = Q.seconds(coin, start, end, (0, 3, 4)); p = x[:, 0].astype(np.float64); n = len(p)
        if np.isnan(p).all(): continue
        p[np.isnan(p)] = p[~np.isnan(p)][0]; lp = np.log(p); cp = np.concatenate([[0], np.cumsum(p)])
        r2 = np.zeros(n); r2[10:] = (lp[10:] - lp[:-10]) ** 2 / 10; c2 = np.concatenate([[0], np.cumsum(r2)])
        q = np.concatenate([[0], np.cumsum(x[:, 1].astype(np.float64))]); b = np.concatenate([[0], np.cumsum(x[:, 2].astype(np.float64))])
        ok = (open_ >= 86400 + 60) & (open_ + 900 <= n); o = open_[ok]; u = t[ok]
        a = (cp[o] - cp[o - 60]) / 60; se = (cp[o + 900] - cp[o + 840]) / 60; now = lp[u - 1]
        F['d'][c, ok] = now - np.log(a)[:, None]; F['set'][c, ok] = np.log(se / a)[:, None]
        for h in HOR: F[f'r{h}'][c, ok] = now - lp[u - 1 - h]
        for w in VOLW: F[f'v{w}'][c, ok] = (c2[u] - c2[u - w]) / w
        for w in FLOW: qv = q[u] - q[u - w]; F[f'o{w}'][c, ok] = np.where(qv > 0, (2 * (b[u] - b[u - w]) - qv) / np.maximum(qv, 1e-9), 0)
        F['volu'][c, ok] = np.log1p(q[u] - q[u - 300]) - np.log1p((q[u] - q[u - 86400]) / 288)
        F['rv_next'][c, ok] = (c2[(o + 860)[:, None]] - c2[u]) / np.maximum(o[:, None] + 860 - u, 1)
        # Variance by quarter hour of the UTC day, from the PREVIOUS days only (running mean), relative to the daily mean.
        day = n // 86400; g = np.add.reduceat(r2[:day * 86400], np.arange(0, day * 86400, 900)).reshape(day, 96) / 900; g = g / np.maximum(g.mean(1, keepdims=True), 1e-30)
        cum = np.cumsum(g, 0); prof = np.ones((day + 1, 96)); k = np.arange(1, day + 1)[:, None]; prof[1:] = (cum + 5) / (k + 5)
        prof = (np.roll(prof, 1, 1) + prof * 2 + np.roll(prof, -1, 1)) / 4; F['season'][c, ok] = prof[np.minimum(o // 86400, day), (o % 86400) // 900][:, None]
    return F


def quotes(K):
    """Kalshi features at the same minute marks, YES-oriented."""
    b, a = K['bid'], K['ask']; mid = (b + a) / 2; m = mid[:, :, :14]; F = dict(mid=m, bid=b[:, :, :14], ask=a[:, :, :14], spread=(a - b)[:, :, :14])
    lg = logit(mid); F['lm'] = lg[:, :, :14]
    for h in (1, 3): x = np.full_like(lg, np.nan); x[:, :, h:] = lg[:, :, h:] - lg[:, :, :-h]; F[f'dl{h}'] = np.nan_to_num(x[:, :, :14])
    v = np.nan_to_num(K['vol']); F['lv'] = np.log1p(v[:, :, :14]); F['cv'] = np.log1p(np.cumsum(v, 2)[:, :, :14])
    last = np.where(np.isfinite(K['low']) & np.isfinite(K['high']), (K['low'] + K['high']) / 2, mid); F['press'] = np.nan_to_num((last - mid)[:, :, :14])
    r = K['res'].astype(np.float32); r[r < 0] = np.nan; pr = np.full_like(r, np.nan); pr[:, 1:] = 2 * r[:, :-1] - 1; F['prev'] = np.repeat(np.nan_to_num(pr)[:, :, None], 14, 2)
    F['btc'] = np.repeat(F['lm'][:1], len(b), 0)
    n = np.isfinite(F['lm']).sum(0); s = np.nansum(F['lm'], 0); F['others'] = (s[None] - np.nan_to_num(F['lm'])) / np.maximum(n[None] - np.isfinite(F['lm']), 1)
    return F


def logit(p, e=0.004): p = np.clip(p, e, 1 - e); return np.log(p / (1 - p))
