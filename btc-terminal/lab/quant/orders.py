"""Plays model signals against the real order flow, trade by trade, the way a resting order actually lives.

One order per contract. At each minute mark the model names a side and a price; the order goes live `lat` ms later, waits behind `queue`
contracts already at that price (none if it is one tick better than everyone), and is filled by the real sellers that come. It keeps its
place while side and price stay the same, moves when they change, and is pulled within a minute if the coin's own price turns against it.
"""
import os, sys, numpy as np, numba as nb
import data as Q, ticks as T, tape as P

lgt = lambda p: np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))


def book(coin, day):
    """Everything `play` needs for one coin and day, or None."""
    if not os.path.exists(f'{T.DIR}{coin}-{day}.bin'): return None
    x = P.build(coin, day)
    if x is None: return None
    K = len(x['close']); first = np.searchsorted(x['k'], np.arange(K + 1)); return dict(first=first, k=x['k'], ms=x['ms'], p=x['p'], yes=x['yes'], n=x['n'], A=x['a'], B=x['b'], V=lgt(x['fair']).astype(np.float32), close=x['close'], res=x['res'], cent=x['cent'])


def arrival(b, lat):
    """Ask and bid as they are `lat` ms after the end of every second, when an order sent then arrives: the quotes we saw, unless trades have moved them since."""
    f = lambda ms: P.state(b['k'], ms, b['p'], b['yes'], b['n'], len(b['close']), cent=b['cent'])[:2]; return [np.where(np.abs(new - old) < 1e-6, seen, new) for new, old, seen in zip(f(b['ms'] - lat), f(b['ms']), (b['A'], b['B']))]


@nb.njit(cache=True)
def trade(first, ms, p, yes, n, A, B, V, sig, grid, g0, g1, e0, keep, kappa, lat, queue, want, least, crowd, strict=0, share=None, cent=False, last=0, late=None):
    """The model speaks at every `grid` time (seconds since the open), indices g0..g1. New orders go out only then, when a side is worth `e0` more
    than the best bid; they join it, or beat it by one tick when the spread leaves room. An order is re-valued at each grid time and watched every
    second in between: its value moves with the coin's own price (`kappa` times the change in spot-only log-odds), and it is pulled when value
    over price falls under `keep`. Every change takes `lat` ms to arrive. sig holds log-odds per side.

    Fills are pessimistic. Sellers at our price first go through the `queue` contracts ahead of us. When anything trades below our price, or an
    offer is taken at it, the market has moved through us: we get that volume plus `crowd` contracts, the market makers who would rather sell to
    us than offer lower, so losing orders do not get away with a partial fill.
    `strict`: a shallow dip through our price brings only the contracts really sold there. The crowd joins once selling to us beats its own taker
    fee, or when it was already offering at our price. Orders that dip and recover fill partly, orders that keep falling fill in full.
    `last`: other bots always stand in front of us, so we get only what trades below our price, and only as much as was traded.
    `share` [contract, grid, side]: part of `want` to ask for, settled by the last new order before the first fill.
    `late`: the book when an order arrives (arrival), needed for reactions that are not whole seconds.
    Rows: contract, side, dollars paid, contracts, ms of first fill, its price, seconds with a live order, value over price at the first order."""
    K = len(first) - 1; out = np.zeros((K, 8)); out[:, 1] = -1; gap = grid[1] - grid[0]
    for k in range(K):
        i = first[k]; end = first[k + 1]; ls = -1; lp = 0.; la = 0.; got = 0.; paid = 0.; sf = -1; on = 0.; ev = 0.; mm = crowd; full = want
        while i < end and ms[i] < grid[g0] * 1000 + lat: i += 1
        for s in range(grid[g0] - 1, grid[g1] + gap - 1):
            g = min((s + 1 - grid[0]) // gap, g1); at = grid[g] - 1; mark = s == at; d0 = V[k, s] - V[k, at]; ns = ls; np_ = lp; na = la; a0 = A[k, s]; b0 = B[k, s]
            if ls >= 0:
                q = sig[k, g, ls]; w = 1 / (1 + np.exp(-(q + kappa * (d0 if ls == 0 else -d0)))) if not np.isnan(q) else 0.
                b = b0 if ls == 0 else 1 - a0
                if w - lp < keep: ns = -1
                elif mark and b > lp + 1e-6 and w - b > e0: np_ = b; na = queue
            if ns < 0 and mark and not np.isnan(a0) and not np.isnan(b0):
                best = e0
                for d in range(2):
                    if (got > 0 and d != sf) or np.isnan(sig[k, g, d]): continue
                    w = 1 / (1 + np.exp(-sig[k, g, d])); b = b0 if d == 0 else 1 - a0; a = a0 if d == 0 else 1 - b0
                    if b <= least or a >= 1 - least: continue
                    if w - b > best:
                        best = w - b; ns = d; tk = .001 if (b < .1 - 1e-9 or b >= .9 - 1e-9) and not cent else .01
                        if a - b > 1.5 * tk + 1e-9 and w - b - tk > keep: np_ = b + tk; na = 0.
                        else: np_ = b; na = queue
                        if got == 0:
                            ev = w - np_
                            if share is not None: full = want * share[k, g, d]
            t1 = (s + 1) * 1000 + lat; t2 = t1 + 1000
            if ns >= 0 and (ns != ls or abs(np_ - lp) > 1e-6):
                s2 = t1 // 1000 - 1; a = (A[k, s2] if ns == 0 else 1 - B[k, s2]) if late is None else late[0][k, s] if ns == 0 else 1 - late[1][k, s]      # the book as it arrives: post-only, so refused if it would cross
                if np_ >= a - 1e-9: ns = -1
            mm = crowd if ns != ls or abs(np_ - lp) > 1e-6 else mm; ls = ns; lp = np_; la = na; on += ls >= 0
            while i < end and ms[i] < t2 and got < full:
                if ls >= 0:
                    x = p[i] if ls == 0 else 1 - p[i]; f = 0.; seller = (not yes[i]) if ls == 0 else yes[i]
                    if last: f = n[i] if x < lp - 1e-6 else 0.
                    elif strict and x < lp - 1e-6 and seller and x > lp - .07 * lp * (1 - lp) - .005: f = n[i]; la = 0.
                    elif x < lp - 1e-6 or (x < lp + 1e-6 and not seller): f = n[i] + mm; mm = 0.; la = 0.
                    elif x < lp + 1e-6:
                        if la >= n[i]: la -= n[i]
                        else: f = n[i] - la; la = 0.
                    f = min(f, full - got)
                    if f > 0:
                        if got == 0: out[k, 4] = ms[i]; out[k, 5] = lp; sf = ls
                        got += f; paid += f * lp
                i += 1
            if got >= full: break
        out[k, 6] = on
        if got > 0: out[k, 0] = k; out[k, 1] = sf; out[k, 2] = paid; out[k, 3] = got; out[k, 7] = ev
    return out
