"""The rules people teach for these markets, tried on nine coins, Oct 3 - Dec 21, 2026: buying at the offer with Kalshi's fee.
python3 taught.py            prints a table and writes public/taught.json for the page"""
import os, json, numpy as np
import data as Q

fee = lambda p: .07 * p * (1 - p)


def main():
    K = Q.contracts(Q.COINS, ('old', 'new'), '2026-10-03', '2026-12-21T23:59'); bid, ask, res = K['bid'].astype(float), K['ask'].astype(float), K['res']; A, N, _ = bid.shape; ok = (res >= 0); y = (res == 1).astype(float); mid = (bid + ask) / 2; prev = np.full((A, N), np.nan); prev[:, 1:] = np.where(res[:, :-1] >= 0, res[:, :-1], np.nan); day = np.arange(N) // 96; D = int(day.max()) + 1; rows = []
    cost = {1: ask, 0: 1 - bid}; sell = {1: bid, 0: 1 - ask}; won = {1: y, 0: 1 - y}

    def add(name, picks, exits=None):
        """picks: list of (coin, slot, minute index, side) arrays; one buy per contract. exits: function giving (price sold at or nan)."""
        c, s, m, k = [np.concatenate([p[i] for p in picks]) for i in range(4)]; key = s.astype(np.int64) * 16 + c; o = np.lexsort((m, key)); _, u = np.unique(key[o], return_index=True); i = o[u]; c, s, m, k = c[i], s[i], m[i], k[i]
        p = np.where(k == 1, cost[1][c, s, m], cost[0][c, s, m]); w = np.where(k == 1, won[1][c, s], won[0][c, s]); g = np.isfinite(p) & (p < .995) & (p > .005) & ok[c, s]; c, s, m, k, p, w = [x[g] for x in (c, s, m, k, p, w)]; e = w - p - fee(p)
        if exits is not None:
            stop, take = exits; out = np.full(len(p), np.nan)
            for h in range(1, 15):
                q = np.where(m + h < 14, np.where(k == 1, sell[1][c, s, np.minimum(m + h, 14)], sell[0][c, s, np.minimum(m + h, 14)]), np.nan); hit = np.isnan(out) & np.isfinite(q) & ((q <= stop) | (q >= take)); out[hit] = q[hit]
            x = np.isfinite(out); e = np.where(x, out - fee(np.clip(out, 0, 1)) - p - fee(p), e)
        cl = np.bincount(s, weights=e, minlength=N); d = np.bincount(day[s], weights=e / np.maximum(p, .02), minlength=D); z = e.sum() / max(np.sqrt((cl ** 2).sum()), 1e-9)
        rows.append(dict(rule=name, trades=int(len(p)), price=round(100 * p.mean(), 1), win=round(100 * (w if exits is None else (e > 0)).mean(), 1), cents=round(100 * e.mean(), 2), ret=round(100 * e.sum() / p.sum(), 1), z=round(float(z), 1), up=round(100 * (d > 0).mean()))); r = rows[-1]; print(f"{name:66s} {r['trades']:6d} at {r['price']:4.0f}c  wins {r['win']:4.1f}%  {r['cents']:+5.2f}c  {r['ret']:+5.1f}% of money staked  z {r['z']:+5.1f}  days up {r['up']}%")
    C, S = np.meshgrid(np.arange(A), np.arange(N), indexing='ij'); at = lambda f, m: [(C[f], S[f], np.full(f.sum(), m), None)]

    def side(f1, f0, m): return [(C[f1], S[f1], np.full(f1.sum(), m), np.ones(f1.sum(), int)), (C[f0], S[f0], np.full(f0.sum(), m), np.zeros(f0.sum(), int))]

    def fav(lo, hi, ms): return [q for m in ms for q in side((ask[:, :, m] >= lo) & (ask[:, :, m] < hi), (1 - bid[:, :, m] >= lo) & (1 - bid[:, :, m] < hi), m)]
    add('Buy the favorite at 80-90c with 5 to 3 minutes left', fav(.8, .9, (9, 10, 11))); add('Buy the favorite at 90-97c with 5 to 3 minutes left', fav(.9, .97, (9, 10, 11))); add('Buy the favorite at 95-99c in the last 2 minutes', fav(.95, .99, (12, 13))); add('Buy the favorite at 80-90c in the first 8 minutes', fav(.8, .9, range(0, 8))); add('Same, but sell if it drops to 50c', fav(.8, .9, range(0, 8)), (.5, 2)); add('Same, sell at 60c or cash out at 97c', fav(.8, .9, range(0, 8)), (.6, .97))
    add('Buy whatever won the last window', side(prev == 1, prev == 0, 0)); add('Bet against whatever won the last window', side(prev == 0, prev == 1, 0)); p2 = np.roll(prev, 1, 1); p3 = np.roll(prev, 2, 1); up3 = (prev == 1) & (p2 == 1) & (p3 == 1); dn3 = (prev == 0) & (p2 == 0) & (p3 == 0); add('After three in a row, bet it continues', side(up3, dn3, 0)); add('After three in a row, bet it flips', side(dn3, up3, 0))
    mv = mid[:, :, 1:] - mid[:, :, :-1]; f = lambda m, t: (mv[:, :, m - 1] > t); g = lambda m, t: (mv[:, :, m - 1] < -t); add('Momentum: price jumped 10c in a minute, follow it', [q for m in range(1, 8) for q in side(f(m, .1), g(m, .1), m)]); add('Mean reversion: price jumped 10c in a minute, fade it', [q for m in range(1, 8) for q in side(g(m, .1), f(m, .1), m)]); add('Buy the dip: price fell 25c in a minute', [q for m in range(1, 10) for q in side(g(m, .25), f(m, .25), m)])
    add('Last winner and momentum agree, price 45c or less', [q for m in (1, 2, 3) for q in side((prev == 1) & (mv[:, :, m - 1] > .02) & (ask[:, :, m] <= .45), (prev == 0) & (mv[:, :, m - 1] < -.02) & (1 - bid[:, :, m] <= .45), m)])
    lead = np.repeat(mid[:1], A, 0); alt = np.broadcast_to((np.arange(A) > 0)[:, None], (A, N)); add('Bitcoin is over 80c, the altcoin is under 60c: buy the altcoin', [q for m in range(2, 12) for q in side(alt & (lead[:, :, m] > .8) & (ask[:, :, m] < .6), alt & (lead[:, :, m] < .2) & (1 - bid[:, :, m] < .6), m)])
    add('Lottery tickets: buy anything at 5c or less', [q for m in range(3, 13) for q in side(ask[:, :, m] <= .05, 1 - bid[:, :, m] <= .05, m)])
    both = ask + (1 - bid); q = np.isfinite(both[:, :, :14]) & ok[:, :, None]; arb = (both[:, :, :14] + fee(ask[:, :, :14]) + fee(1 - bid[:, :, :14]) < 1) & q; print(f'Both sides for under $1 after fees: {arb.sum()} of {q.sum()} minutes checked; cheapest pair ${np.nanmin(both[:, :, :14][q]):.3f} before fees')
    # Doubling after every loss: $25,000, first bet $100, follow the last winner in BTC, stop when the next bet cannot be covered.
    runs = []
    for c in range(A):
        cash, bet, broke, low = 25000., 100., None, 25000.
        for s in range(1, N):
            if not ok[c, s] or not np.isfinite(prev[c, s]) or not np.isfinite(ask[c, s, 0] + bid[c, s, 0]): continue
            k = int(prev[c, s]); p = cost[k][c, s, 0]
            if not .02 < p < .98: continue
            if bet > cash: broke = s; break
            n = bet / (p + fee(p)); cash += n * won[k][c, s] - bet; low = min(low, cash); bet = 100. if won[k][c, s] else bet * 2
        runs.append((Q.COINS[c], None if broke is None else round(broke / 96, 1), round(cash)))
    print('Doubling after every loss from $100, $25,000 bankroll: day it could no longer cover the bet, money left:', runs)
    json.dump(dict(rules=rows, pairs=[int(arb.sum()), int(q.sum())], doubling=runs), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/taught.json'), 'w'))


if __name__ == '__main__': main()
