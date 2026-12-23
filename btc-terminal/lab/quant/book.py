"""Turns model probabilities into orders the way a careful trader would: one position per contract, minute by minute, asking more for a bet
that adds to a one-sided slot and less for one that balances it."""
import numpy as np, numba as nb


def cube(D, prob, coins=9):
    """[slot, minute, coin, side] arrays from flat predictions; side 0 = YES, 1 = NO."""
    s0 = D['slot'].min(); S = int(D['slot'].max() - s0) + 1; sh = (S, 15, coins, 2); ix = (D['slot'] - s0, D['minute'], D['coin'], (D['side'] < 0).astype(int)); out = {}
    for k, v in (('prob', D[prob]), ('bid', D['bid']), ('ask', D['ask']), ('size', D['size']), ('y', D['y'])): x = np.full(sh, np.nan, np.float32); x[ix] = v; out[k] = x
    return out, s0


@nb.njit(cache=True)
def trade(prob, bid, ask, size, lo, hi, e0, kappa, skip, least, unit):
    """unit 0: threshold in dollars of value; 1: value over the standard deviation of the bet. Exposure counts open orders and fills, one unit each.
    Rows: slot, minute, coin, side, exposure on our side when ordering, filled."""
    S, _, C, _ = prob.shape; out = np.empty((S * C, 6)); m = 0
    for s in range(S):
        X = 0.; done = np.zeros(C, np.bool_); expire = np.zeros((20, 2))
        for t in range(lo, hi + 1):
            X -= expire[t, 0] - expire[t, 1]                                # bids that ran out unfilled stop counting
            cand = np.zeros((C, 2))
            for c in range(C):
                if done[c] or c == skip: continue
                for k in range(2):
                    b = bid[s, t, c, k]; p = prob[s, t, c, k]
                    if np.isnan(b) or np.isnan(p) or b <= least or ask[s, t, c, k] >= 1 - least: continue
                    e = p - b; cand[c, k] = e / np.sqrt(b * (1 - b)) if unit else e
            while True:                                                   # best adjusted order first, exposure updated after each
                best = 0.; bc = -1; bk = 0
                for c in range(C):
                    for k in range(2):
                        if cand[c, k] == 0: continue
                        v = cand[c, k] - e0 - kappa * (X if k == 0 else -X)
                        if v > best: best = v; bc = c; bk = k
                if bc < 0: break
                f = size[s, t, bc, bk] > 0; out[m, 0] = s; out[m, 1] = t; out[m, 2] = bc; out[m, 3] = bk; out[m, 4] = X if bk == 0 else -X; out[m, 5] = f; m += 1; done[bc] = True; cand[bc, :] = 0; X += 1 if bk == 0 else -1
                if not f: expire[t + 3, bk] += 1
    return out[:m]
