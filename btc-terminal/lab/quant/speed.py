"""How fast does Kalshi follow the coins? The share of a coin's 5-second move that is in Kalshi's price at once and after 1, 3 and 10 more seconds,
month by month, averaged over the coins. All days: true tapes to November 1, rebuilt ones after (on days that have both they agree within two points).
Adds `speed` to public/goal.json.   python3 speed.py"""
import os, json, numpy as np
from concurrent.futures import ProcessPoolExecutor
import data as Q, ticks as T, tape as P, pub as B

H = (0, 1, 3, 10); lgt = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99))); S = np.arange(120, 780); FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/goal.json')


def one(a):
    """Regression of Kalshi's move on the move of the fair value (log-odds, from the coin's price alone) over the 5 seconds before."""
    coin, month, days = a; L = []; vol = []; B.EXACT = False      # quotes from the tape alone, on every day
    for d in days:
        (B.use if d > '2026-11-01' else B.back)(); x = P.build(coin, d)
        if x is None: continue
        K = lgt((x['a'] + x['b']) / 2); V = lgt(x['fair']); dv = V[:, S] - V[:, S - 5]; ok = np.isfinite(dv) & (np.abs(dv) > .15) & (np.abs(K[:, S]) < 3); vol.append(np.bincount(x['k'], weights=x['n']).mean())
        L.append([np.nansum(np.where(ok, dv * (K[:, S + h] - K[:, S - 5]), 0)) for h in H] + [np.sum(np.where(ok, dv * dv, 0))])
    if not L: return coin, month, None, 0
    L = np.sum(L, 0); return coin, month, L[:-1] / L[-1], float(np.mean(vol))


if __name__ == '__main__':
    B.back(); full = {c: [d for d in T.days_of(c) if '2026-04' <= d <= '2026-11-01' and os.path.exists(f'{T.DIR}BTC-{d}.bin')] for c in Q.COINS}; B.use(); [full[c].extend(d for d in T.days_of(c) if d > '2026-11-02') for c in Q.COINS]
    months = sorted({d[:7] for d in full['ETH']}); jobs = [(c, m, D) for c in Q.COINS[1:] if c != 'HYPE' for m in months for D in [[d for d in full[c] if d[:7] == m]] if D]; by = {}
    with ProcessPoolExecutor(3) as ex:
        for c, m, r, v in ex.map(one, jobs):
            if r is not None: by.setdefault(m, []).append((r, v))
    out = [dict(month=m, share=[float(x) for x in np.mean([r for r, _ in by[m]], 0)], contracts=float(np.median([v for _, v in by[m]])), days=len({d for c, k, D in jobs if k == m for d in D})) for m in sorted(by)]; R = json.load(open(FILE)); R['speed'] = out; json.dump(R, open(FILE, 'w'))
    for o in out: print(o['month'], ' '.join(f'{x:.2f}' for x in o['share']), round(o['contracts']), o['days'], 'days')
