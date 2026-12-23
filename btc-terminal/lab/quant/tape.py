"""Second-by-second market state rebuilt from the trades, and a simulator for resting quotes against the real order flow."""
import numpy as np, numba as nb
import ticks as T


@nb.njit(cache=True)
def state(k, ms, p, yes, n, K, wait=1000, w=2, cent=False):
    """Bid and ask at the end of every second, seconds since the last trade, and contracts bought and sold in the second.

    The ask is the last price a buyer paid, the bid the last price a seller got. When one side has not traded for `wait` ms longer
    than the other it is stale, so it is moved to within `w` ticks of the fresher side (checked against Kalshi's own quotes)."""
    a = np.full((K, 900), np.nan); b = np.full((K, 900), np.nan); age = np.full((K, 900), 999.); vb = np.zeros((K, 900)); vs = np.zeros((K, 900)); i = 0; N = len(k)
    for j in range(K):
        A = np.nan; B = np.nan; ta = -1e9; tb = -1e9
        for s in range(900):
            while i < N and k[i] == j and ms[i] < (s + 1) * 1000:
                if yes[i]: A = p[i]; ta = ms[i]; vb[j, s] += n[i]
                else: B = p[i]; tb = ms[i]; vs[j, s] += n[i]
                i += 1
            x = A; y = B; age[j, s] = min(999., (s + 1) - max(ta, tb) / 1000)
            if not np.isnan(A) and not np.isnan(B):
                t = .001 if (B < .1 or B > .9) and not cent else .01
                if tb - ta > wait: x = min(A, B + w * t)
                elif ta - tb > wait: y = max(B, A - w * t)
                if x <= y:
                    if tb >= ta: x = y + t
                    else: y = x - t
            a[j, s] = x; b[j, s] = y
        while i < N and k[i] == j: i += 1
    return a, b, age, vb, vs


def build(coin, day, res=None):
    x = T.load(coin, day); f = T.fair(coin, day, x['close'])
    if f is None or not len(x['ms']): return None
    tail = x['p'][(x['p'] < .1) | (x['p'] > .9)] * 100; cent = not (np.abs(tail - np.round(tail)) > 1e-6).any()      # a day without tenths of a cent: the market moves in whole cents
    a, b, age, vb, vs = state(x['k'], x['ms'], x['p'], x['yes'], x['n'], len(x['close']), cent=cent); R = T.results(coin)
    return dict(x, cent=cent, fair=f, a=a, b=b, age=age, vb=vb, vs=vs, res=np.array([R.get(int(c), (0, -1))[1] for c in x['close']]))


@nb.njit(cache=True)
def tick(p): return .001 if (p < .1 or p > .9) else .01


@nb.njit(cache=True)
def down(p):
    t = tick(p); return np.floor(p / t + 1e-9) * t


@nb.njit(cache=True)
def up(p):
    t = tick(p); return np.ceil(p / t - 1e-9) * t


@nb.njit(cache=True)
def quote(k, ms, p, yes, n, prob, a, b, edge, lat, cap, t0, t1, post, share):
    """Quotes at prob -/+ edge, refreshed every second and live `lat` ms later. A resting quote is filled only when a real
    trade prints THROUGH it (or, for `share` of the volume, at it). `post`: never cross the last seen opposite price; otherwise a
    crossing quote is charged the taker fee. `cap` contracts per side, contract and second. Returns fills: trade index, side, price, size, fee."""
    out = np.empty((len(k), 5)); m = 0; left = np.zeros((2,)); key = -1
    for i in range(len(k)):
        t = ms[i] - lat; s = t // 1000 - 1
        if s < 0 or ms[i] < t0 or ms[i] >= t1: continue
        q = prob[k[i], s]
        if np.isnan(q): continue
        z = k[i] * 1000 + s
        if z != key: key = z; left[:] = cap
        if yes[i]:                                                  # someone buys YES at p: our ask may be hit
            A = up(q + edge); fee = 0.
            if A <= b[k[i], s] + 1e-9:                               # at or through the last seen bid: this would have been a taker order
                if post: A = b[k[i], s] + tick(b[k[i], s])
                else: fee = .07 * A * (1 - A)
            if A >= .999 or A <= .001: continue
            if p[i] > A + 1e-9: f = min(n[i], left[0])
            elif p[i] > A - 1e-9: f = min(n[i] * share, left[0])
            else: continue
            if f > 0: left[0] -= f; out[m, 0] = i; out[m, 1] = -1; out[m, 2] = A; out[m, 3] = f; out[m, 4] = fee; m += 1
        else:
            B = down(q - edge); fee = 0.
            if B >= a[k[i], s] - 1e-9:
                if post: B = a[k[i], s] - tick(a[k[i], s])
                else: fee = .07 * B * (1 - B)
            if B >= .999 or B <= .001: continue
            if p[i] < B - 1e-9: f = min(n[i], left[1])
            elif p[i] < B + 1e-9: f = min(n[i] * share, left[1])
            else: continue
            if f > 0: left[1] -= f; out[m, 0] = i; out[m, 1] = 1; out[m, 2] = B; out[m, 3] = f; out[m, 4] = fee; m += 1
    return out[:m]


@nb.njit(cache=True)
def limit(q, edge):
    """Highest price worth paying for a side worth q, after the taker fee and the required edge."""
    lo = 0.; hi = q
    for _ in range(30):
        m = (lo + hi) / 2
        if q - m - .07 * m * (1 - m) >= edge: lo = m
        else: hi = m
    return down(lo)


@nb.njit(cache=True)
def take(k, ms, p, yes, n, prob, a, b, age, lat, edge, t0, t1, stale):
    """Marketable limit orders. At the end of every second, if the last seen offer is worth taking, an order goes out and arrives `lat` ms
    later. What it finds is read from the NEXT real trade on that side within one second of arrival: at or below our limit we get
    that price (kind 1), above it the offer had moved and we get nothing (kind 0), no such trade leaves the offer unproven (kind 2, last
    seen price plus one tick). Rows: contract, second, side, probability, last seen price, price paid, size of the proving trade, kind, contracts traded within our limit in that second."""
    K = prob.shape[0]; out = np.empty((400000, 9)); m = 0; first = np.full(K + 1, len(k)); 
    for i in range(len(k) - 1, -1, -1): first[k[i]] = i
    for j in range(K - 1, -1, -1):
        if first[j] == len(k): first[j] = first[j + 1]
    for j in range(K):
        iy = first[j]; ino = first[j]; end = first[j + 1]
        for s in range(t0, t1):
            q = prob[j, s]
            if np.isnan(q) or age[j, s] > stale: continue
            T = (s + 1) * 1000 + lat
            while iy < end and (ms[iy] < T or not yes[iy]): iy += 1
            while ino < end and (ms[ino] < T or yes[ino]): ino += 1
            for side in (1, -1):
                w = q if side > 0 else 1 - q; seen = a[j, s] if side > 0 else 1 - b[j, s]; L = limit(w, edge)
                if not (seen <= L + 1e-9) or seen < .01 or seen > .99 or m >= len(out): continue
                i = iy if side > 0 else ino; kind = 2.; px = min(L, seen + tick(seen)); sz = 0.
                if i < end and ms[i] < T + 1000:
                    x = p[i] if side > 0 else 1 - p[i]; sz = n[i]
                    if x <= L + 1e-9: kind = 1.; px = x
                    else: kind = 0.; px = x
                out[m, 0] = j; out[m, 1] = s; out[m, 2] = side; out[m, 3] = w; out[m, 4] = seen; out[m, 5] = px; out[m, 6] = sz; out[m, 7] = kind; vol = 0.
                if kind == 1.:
                    h = i
                    while h < end and ms[h] < T + 1000:
                        if yes[h] == (side > 0) and (p[h] if side > 0 else 1 - p[h]) <= L + 1e-9: vol += n[h]
                        h += 1
                out[m, 8] = vol; m += 1
    return out[:m]


@nb.njit(cache=True)
def rest(k, ms, p, yes, n, prob, a, b, edge, lat, cap, t0, t1, improve, share):
    """Post-only orders next to the best price: join it (improve=0) or beat it by one tick (improve=1), only while the value is at least
    `edge` better than our price, re-decided every second, live `lat` ms later. Filled by real trades through our price, and by
    `share` of the volume traded exactly at it. Rows: trade index, side, price, size, probability of our side at decision time."""
    out = np.empty((len(k), 5)); m = 0; left = np.zeros((2,)); key = -1
    for i in range(len(k)):
        t = ms[i] - lat; s = t // 1000 - 1
        if s < t0 or s >= t1: continue
        q = prob[k[i], s]; A0 = a[k[i], s]; B0 = b[k[i], s]
        if np.isnan(q) or np.isnan(A0) or np.isnan(B0): continue
        z = k[i] * 1000 + s
        if z != key: key = z; left[:] = cap
        if yes[i]:
            P = min(A0, 1.) - improve * tick(A0 - 1e-6)
            if P <= B0 + 1e-9: P = B0 + tick(B0)
            if P > A0 + 1e-9 or P - q < edge or P > .995 or P < .005: continue
            f = min(n[i], left[0]) if p[i] > P + 1e-9 else (min(n[i] * share, left[0]) if p[i] > P - 1e-9 else 0.)
            if f > 0: left[0] -= f; out[m, 0] = i; out[m, 1] = -1; out[m, 2] = P; out[m, 3] = f; out[m, 4] = 1 - q; m += 1
        else:
            P = B0 + improve * tick(B0 + 1e-6)
            if P >= A0 - 1e-9: P = A0 - tick(A0)
            if P < B0 - 1e-9 or q - P < edge or P > .995 or P < .005: continue
            f = min(n[i], left[1]) if p[i] < P - 1e-9 else (min(n[i] * share, left[1]) if p[i] < P + 1e-9 else 0.)
            if f > 0: left[1] -= f; out[m, 0] = i; out[m, 1] = 1; out[m, 2] = P; out[m, 3] = f; out[m, 4] = q; m += 1
    return out[:m]
