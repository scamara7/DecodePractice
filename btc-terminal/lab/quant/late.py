"""Fair value for the end of a contract, sharpened: forecast of the index-minus-Binance gap, per-coin noise, and a fitted short-term variance.

z = (ln of the expected settlement average + forecast gap - ln strike) / sd,   sd^2 = variance rate * effective seconds left + noise^2
"""
import os, json, datetime as D, numpy as np
import ticks as T, data as Q

W = (30, 120, 600, 3600, 86400)                       # look-back windows of the variance blend, seconds


def gaps(coin):
    """For every contract: close time, strike, result, and the gap forecast inputs (gap at the open, mean of the 8 before it) in log units."""
    m = np.array(json.load(open(f'{T.MK}{coin}.markets.json')), dtype=np.float64); return m


def grid(coin, day, secs, strikes, feats=False):
    """Inputs at the END of each second in `secs` for every contract opening on `day`. strikes: {close: (strike, result)}."""
    p, mid = T.prices(coin, day)
    if p is None: return None
    base = int(D.datetime.fromisoformat(day).replace(tzinfo=D.timezone.utc).timestamp()); lp = np.log(p); cs = np.concatenate([[0], np.cumsum(p)])
    r2 = np.zeros(len(p)); r2[5:] = (lp[5:] - lp[:-5]) ** 2 / 5; c2 = np.concatenate([[0], np.cumsum(r2)])
    gap = lambda t: (np.log(strikes[t][0] / ((cs[t - base + mid] - cs[t - base + mid - 60]) / 60)) if t in strikes and strikes[t][0] > 0 and t - base + mid >= 60 else np.nan)
    G = {t: gap(t) for t in range(base - 12 * 900, base + 86400, 900)}      # keyed by OPEN time: strike of the contract opening at t
    close = np.arange(base + 900, base + 86400 + 1, 900); o = close - 900 - base + mid; secs = np.asarray(secs); u = o[:, None] + secs + 1
    b0 = np.array([G[c - 900] for c in close]); m8 = np.array([np.nanmean([G[c - 900 - 900 * i] for i in range(1, 9)]) if any(np.isfinite(G[c - 900 - 900 * i]) for i in range(1, 9)) else np.nan for c in close])
    K = np.array([strikes[c - 900][0] if c - 900 in strikes else np.nan for c in close]); res = np.array([strikes[c - 900][1] if c - 900 in strikes else -1 for c in close])
    left = 899 - secs; rem = np.minimum(left, 60); known = np.where(left < 60, cs[u] - cs[(o + 840)[:, None]], 0); now = p[u - 1]; avg = (known + rem * now) / 60
    v = np.stack([(c2[u] - c2[np.maximum(u - w, 0)]) / w for w in W], -1); eff = np.where(left >= 60, left - 40, rem ** 3 / 10800.)
    return dict(close=close, res=res, x=np.log(avg / K[:, None]), b0=b0, m8=np.where(np.isfinite(m8), m8, b0), v=v, eff=np.broadcast_to(eff, avg.shape), secs=secs)


def strikes(coin):
    """{open time: (strike, result)} from the market list and, for November and December, the quote files."""
    out = {}
    f = f'{T.MK}{coin}.markets.json'
    if os.path.exists(f):
        for c, k, r, _ in json.load(open(f)): out[int(c) - 900] = (k, r)
    for sub in ('old/', ''):
        f = os.path.join(os.path.dirname(__file__), f'../../data/{sub}{coin}.json')
        if os.path.exists(f):
            for m in json.load(open(f))['markets']: out.setdefault(int(m[0]) - 900, (m[1], m[2] if m[2] in (0, 1) else -1))
    return out


def value(g, P, coin):
    """Probability that YES settles, for every row of a `grid`, from fitted parameters P (w, noise, g, nu)."""
    from scipy.stats import t as student
    gap = P['g'] * g['b0'] + (1 - P['g']) * g['m8']; z = (g['x'] + gap[:, None]) / np.sqrt(g['v'] @ np.array(P['w']) * g['eff'] + P['noise'][coin] ** 2); return student.cdf(z, P['nu'])
