// The tournament's data, genomes and scoring. No I/O except reading data/*.json; see arena.mjs for the loop.
import { rsi, ema, probAbove } from '../public/ta.js';

export const START = 1400, GOAL = 30000, HORIZON = 30, SLIP = 0.01, MAX_SHARE = 0.05, WAIT = 3;
export const EVOLVE = 0.5, JUDGE = 0.7; // evolve on [0, .5), judge finalists on [.5, .7), sealed exam on [.7, 1]
export const SIZES = [0.01, 0.02, 0.03, 0.05, 0.08, 0.12, 0.2, 0.3, 0.5];
export const BINS = 32, G = 32; // thresholds per feature; ints per genome
// "side" features are oriented to the side being bought, so one rule covers both YES and NO.
export const FEATURES = [
  ['price', 'price of the side'], ['chg1', 'its price change, 1 min'], ['chg3', 'its price change, 3 min'], ['chg6', 'its price change, 6 min'],
  ['z1', 'coin momentum toward it, 1 min (σ)'], ['z3', 'coin momentum toward it, 3 min (σ)'], ['z10', 'coin momentum toward it, 10 min (σ)'], ['z30', 'coin momentum toward it, 30 min (σ)'], ['z120', 'coin momentum toward it, 2 h (σ)'],
  ['cushion', 'distance past the strike (σ)'], ['edge60', 'toy-model edge, 1 h vol'], ['edge180', 'toy-model edge, 3 h vol'], ['rsi', 'RSI lean toward it'], ['cross', 'EMA cross toward it (σ)'],
  ['prev', 'last contract went its way'], ['streak', 'streak going its way'], ['bz3', 'BTC momentum toward it, 3 min (σ)'], ['bz10', 'BTC momentum toward it, 10 min (σ)'], ['bprice', 'price of the same side on BTC'],
  ['crowd', 'average price of that side on other coins'], ['gap', 'its price minus the other coins'], ['minute', 'minute of the contract'], ['volr', '20 min vol ÷ 3 h vol'], ['spread', 'bid/ask gap'], ['vol', 'hourly volatility'],
  ['hour', 'hour (UTC)'], ['dow', 'day of week (UTC, 0 = Sunday)'], ['flow', 'contracts traded last minute (log)'],
];
const F = Object.fromEntries(FEATURES.map((f, i) => [f[0], i])), NF = FEATURES.length;
const KEEP = new Set(['price', 'chg1', 'chg3', 'chg6', 'minute', 'spread', 'flow']); // stay honest in the scrambled control

// The timing rule: enter with 5 to 3 minutes left, or earlier if something just moved
// (the contract by 20¢, or the coin by 2.5 sigma, within 3 minutes). Never later.
export const allowed = (left, move, z) => left >= 3 && (left <= 5 || Math.abs(move) >= 0.2 - 1e-9 || Math.abs(z) >= 2.5);

export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));

// files: { COIN: parsed data/COIN.json }. Ticket index = ((slot * 14 + minute - 1) * coins + coin) * 2 + (NO ? 1 : 0), so
// ticket order is time order. scramble swaps every signal for one from a random other slot; prices and results stay put.
export function build(files, { scramble = 0, plant = 0, evolve = EVOLVE, cuts: given = null, late = false } = {}) {
  const coins = Object.keys(files), A = coins.length, first = Math.min(...coins.map(c => files[c].markets[0][0])), end = Math.max(...coins.map(c => files[c].markets.at(-1)[0])), slots = (end - first) / 900 + 1, N = slots * 14 * A * 2;
  const val = Array.from({ length: NF }, () => new Float32Array(N).fill(NaN)), px = shared(Float32Array, N), bid = shared(Float32Array, N), win = shared(Uint8Array, N), fill = shared(Uint8Array, N), cap = shared(Int32Array, N), mid = Array.from({ length: A }, () => new Float32Array(slots * 14).fill(NaN)), bz = [3, 10].map(() => new Float32Array(slots * 14).fill(NaN));
  coins.forEach((coin, a) => {
    const h = files[coin]; let p = h.btc.find(v => v != null); const c = h.btc.map(v => v == null ? p : p = v), R = rsi(c), E1 = ema(c, 9), E2 = ema(c, 26), s1 = new Float64Array(c.length + 1), s2 = new Float64Array(c.length + 1);
    for (let i = 1; i < c.length; i++) { const r = Math.log(c[i] / c[i - 1]); s1[i + 1] = s1[i] + r; s2[i + 1] = s2[i] + r * r; }
    const sd = (b, n) => { const m = (s1[b + 1] - s1[b + 1 - n]) / n; return Math.sqrt(Math.max(1e-14, (s2[b + 1] - s2[b + 1 - n]) / n - m * m)); };
    const results = new Map(h.markets.map(m => [m[0], m[2]]));
    for (const [close, K, res, , q, vols] of h.markets) {
      const slot = (close - first) / 900; if (!Number.isInteger(slot)) continue;
      let streak = 0; const pr = results.get(close - 900); if (pr != null) while (streak < 8 && results.get(close - 900 * (streak + 1)) === pr) streak++;
      for (let i = 1; i <= 14; i++) {
        const z = q[i - 1]; if (!z) continue; const at = close - 900 + i * 60, b = (at - 60 - h.t0) / 60; if (b < 185 || b >= c.length) continue;
        const t = slot * 14 + i - 1, S = c[b], v60 = sd(b, 60), v180 = sd(b, 180), left = (close - at) / 60, bi = z[0] / 1000, as = z[1] / 1000, m = (bi + as) / 2, Z = n => Math.log(S / c[b - n]) / (v60 * Math.sqrt(n)), yr = Math.sqrt(525600); mid[a][t] = m; if (a === 0) { bz[0][t] = Z(3); bz[1][t] = Z(10); }
        const f60 = probAbove(S, K, v60 * yr, left * 60), f180 = probAbove(S, K, v180 * yr, left * 60), d = n => i > n && q[i - 1 - n] ? m - (q[i - 1 - n][0] + q[i - 1 - n][1]) / 2000 : NaN;
        const signed = { chg1: d(1), chg3: d(3), chg6: d(6), z1: Z(1), z3: Z(3), z10: Z(10), z30: Z(30), z120: Z(120), cushion: Math.log(S / K) / (v60 * Math.sqrt(left)), rsi: R[b] - 50, cross: (E1[b] - E2[b]) / S / v60, prev: pr == null ? NaN : pr ? 1 : -1, streak: pr == null ? NaN : pr ? streak : -streak };
        const plain = { minute: i, volr: sd(b, 20) / v180, spread: as - bi, vol: v60, hour: Math.floor(at / 3600) % 24, dow: (Math.floor(at / 86400) + 4) % 7, flow: Math.log1p(vols[i - 1]) };
        for (const no of [0, 1]) {
          const j = (t * A + a) * 2 + no, sg = no ? -1 : 1, ask = no ? 1 - bi : as; px[j] = ask + (late ? (ask > 0.9 || ask < 0.1 ? 0.001 : SLIP) : SLIP); bid[j] = no ? 1 - as : bi; win[j] = no ? 1 - res : res; cap[j] = late && !allowed(15 - i, d(3), Z(3)) ? 0 : Math.floor(vols[i - 1] * MAX_SHARE);
          for (const k in signed) val[F[k]][j] = signed[k] * sg; for (const k in plain) val[F[k]][j] = plain[k];
          val[F.price][j] = ask; val[F.edge60][j] = (no ? 1 - f60 : f60) - ask; val[F.edge180][j] = (no ? 1 - f180 : f180) - ask;
          // A resting bid counts as filled only once trades go through it, within WAIT minutes.
          for (let u = i + 1; u <= Math.min(15, i + WAIT) && !fill[j]; u++) { const w = q[u - 1]; if (w && w[2] != null && (no ? w[3] > z[1] : w[2] < z[0])) fill[j] = 1; }
        }
      }
    }
  });
  for (let t = 0; t < slots * 14; t++) for (let a = 0; a < A; a++) {
    if (Number.isNaN(mid[a][t])) continue; let s = 0, n = 0; for (let o = 0; o < A; o++) if (o !== a && !Number.isNaN(mid[o][t])) { s += mid[o][t]; n++; }
    for (const no of [0, 1]) { const j = (t * A + a) * 2 + no, f = x => no ? 1 - x : x, sg = no ? -1 : 1; val[F.bz3][j] = bz[0][t] * sg; val[F.bz10][j] = bz[1][t] * sg; val[F.bprice][j] = f(mid[0][t]); if (n) { val[F.crowd][j] = f(s / n); val[F.gap][j] = f(mid[a][t]) - f(s / n); } }
  }
  if (scramble) { const r = rng(scramble), perm = Uint32Array.from({ length: slots }, (_, i) => i), W = 14 * A * 2; for (let i = slots - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; } FEATURES.forEach(([k], f) => { if (KEEP.has(k)) return; const o = val[f].slice(); for (let s = 0; s < slots; s++) val[f].set(o.subarray(perm[s] * W, (perm[s] + 1) * W), s * W); }); }
  // le[f][b] = bitset of tickets whose feature is at or below cut b. The last one means "has a value".
  const words = Math.ceil(N / 32), le = shared(Uint32Array, NF * BINS * words), cuts = [], evoEnd = Math.floor(slots * evolve) * 14 * A * 2;
  for (let f = 0; f < NF; f++) {
    const v = val[f], sample = []; for (let i = 0; i < evoEnd; i += 7) if (!Number.isNaN(v[i])) sample.push(v[i]); sample.sort((x, y) => x - y); const C = given ? given[f] : Array.from({ length: BINS - 1 }, (_, b) => sample[Math.floor((b + 1) / BINS * sample.length)] ?? 0); cuts.push(C);
    const bin = new Uint8Array(N); for (let i = 0; i < N; i++) { const x = v[i]; if (Number.isNaN(x)) { bin[i] = 255; continue; } let lo = 0, hi = BINS - 1; while (lo < hi) { const m = (lo + hi) >> 1; x <= C[m] ? hi = m : lo = m + 1; } bin[i] = lo; }
    for (let b = 0; b < BINS; b++) { const base = (f * BINS + b) * words; for (let i = 0; i < N; i++) if (bin[i] <= b) le[base + (i >>> 5)] |= 1 << (i & 31); }
  }
  // Test hook: a real but modest edge to find. When 10-minute momentum is in its top quarter, that side wins `plant` more often than its price says.
  if (plant) { const r = rng(4), cut = (F.z10 * BINS + 23) * words, any = (F.z10 * BINS + BINS - 1) * words; for (let i = 0; i < N; i++) if ((le[any + (i >>> 5)] & ~le[cut + (i >>> 5)]) >>> (i & 31) & 1) win[i] = r() < bid[i] + plant ? 1 : 0; }
  return { coins, A, slots, N, words, first, px, bid, win, fill, cap, le, cuts };
}

// The same data cut down to one coin (signals from the other coins stay available). Much faster to search.
export function only(d, a) {
  const T = d.slots * 14, N = T * 2, words = Math.ceil(N / 32), le = shared(Uint32Array, NF * BINS * words), from = (t, no) => (t * d.A + a) * 2 + no, take = src => { const o = shared(src.constructor, N); for (let t = 0; t < T; t++) { o[t * 2] = src[from(t, 0)]; o[t * 2 + 1] = src[from(t, 1)]; } return o; };
  for (let k = 0; k < NF * BINS; k++) for (let t = 0, b = k * d.words, o = k * words; t < T; t++) for (let no = 0; no < 2; no++) { const i = from(t, no), j = t * 2 + no; if (d.le[b + (i >>> 5)] >>> (i & 31) & 1) le[o + (j >>> 5)] |= 1 << (j & 31); }
  return { ...d, coins: [d.coins[a]], A: 1, N, words, le, px: take(d.px), bid: take(d.bid), win: take(d.win), fill: take(d.fill), cap: take(d.cap) };
}

/* genome: [clauses, coinMask, sideMode, order, size, -, then 2 x (count, 4 x (feature, op, cut))] ; op 0: <= cut, 1: > cut */
export const CL = 6, CLEN = 13;
const int = (r, n) => Math.floor(r() * n);
const cond = (g, o, r) => { g[o] = int(r, NF); g[o + 1] = int(r, 2); g[o + 2] = int(r, BINS - 1); };
export function random(g, r, all, single) {
  g.fill(0); g[0] = !single && r() < 0.35 ? 2 : 1; g[1] = r() < 0.5 ? all : (int(r, all) + 1) & all || all; g[2] = r() < 0.7 ? 0 : 1 + int(r, 2); g[3] = int(r, 2); g[4] = int(r, SIZES.length);
  for (let c = 0; c < g[0]; c++) { const o = CL + c * CLEN; g[o] = single ? 1 : 1 + int(r, 4); for (let k = 0; k < g[o]; k++) cond(g, o + 1 + k * 3, r); }
}
export function modify(g, mate, r, all) {
  for (let n = 1 + int(r, 2); n > 0; n--) {
    const o = CL + int(r, g[0]) * CLEN, k = o + 1 + int(r, g[o]) * 3, x = r();
    if (x < 0.36) g[k + 2] = Math.max(0, Math.min(BINS - 2, g[k + 2] + (1 + int(r, 4)) * (r() < 0.5 ? -1 : 1)));
    else if (x < 0.46) cond(g, k, r);
    else if (x < 0.58) { if (g[o] < 4) cond(g, o + 1 + g[o]++ * 3, r); }
    else if (x < 0.66) { if (g[o] > 1) { g[o]--; g.copyWithin(k, o + 1 + g[o] * 3, o + 4 + g[o] * 3); } }
    else if (x < 0.74) g[1] = (g[1] ^ (1 << int(r, 31 - Math.clz32(all) + 1))) & all || all;
    else if (x < 0.78) g[2] = int(r, 3);
    else if (x < 0.82) g[3] ^= 1;
    else if (x < 0.9) g[4] = Math.max(0, Math.min(SIZES.length - 1, g[4] + (r() < 0.5 ? -1 : 1)));
    else { const c = r() < 0.5 && g[0] === 1 ? g[0]++ : int(r, g[0]), m = CL + int(r, mate[0]) * CLEN; g.set(mate.subarray(m, m + CLEN), CL + c * CLEN); } // combo: take a rule from another survivor
  }
}
export function describe(g, d) {
  const num = (k, v) => ['price', 'chg1', 'chg3', 'chg6', 'edge60', 'edge180', 'bprice', 'crowd', 'gap', 'spread'].includes(k) ? (v * 100).toFixed(1) + '¢' : k === 'vol' ? (v * Math.sqrt(60) * 100).toFixed(2) + '%' : k === 'flow' ? Math.round(Math.expm1(v)) : +v.toFixed(2);
  const rules = Array.from({ length: g[0] }, (_, c) => { const o = CL + c * CLEN; return Array.from({ length: g[o] }, (_, k) => { const [f, op, b] = g.subarray(o + 1 + k * 3, o + 4 + k * 3); return `${FEATURES[f][1]} ${op ? '>' : '≤'} ${num(FEATURES[f][0], d.cuts[f][b])}`; }); });
  return { rules, coins: d.coins.filter((_, i) => g[1] >> i & 1), side: ['YES or NO', 'YES only', 'NO only'][g[2]], order: g[3] ? 'limit at the bid' : 'market', size: SIZES[g[4]] };
}

/* ---- scoring ---- */
export function scorer(d) {
  const { A, words, le, px, bid, win, fill, cap } = d, tmp = new Uint32Array(words), acc = new Uint32Array(words), max = d.slots * A, T = { n: 0, slot: new Int32Array(max), px: new Float64Array(max), win: new Uint8Array(max), cap: new Int32Array(max), coin: new Uint8Array(max), maker: 0 }, seen = new Int32Array(A), W = 14 * A * 2, SIDE = [0xffffffff, 0x55555555, 0xaaaaaaaa];
  // All entries for slots [from, to). One attempt per contract. Both sides signalling at once is no signal.
  function trades(g, from, to) {
    const w0 = (from * W) >>> 5, w1 = Math.min(words, Math.ceil(to * W / 32)), lo = from * W, hi = to * W;
    for (let c = 0; c < g[0]; c++) {
      const o = CL + c * CLEN, n = g[o], dst = c ? tmp : acc;
      for (let k = 0; k < n; k++) { const f = g[o + 1 + k * 3], op = g[o + 2 + k * 3], b = (f * BINS + g[o + 3 + k * 3]) * words, h = (f * BINS + BINS - 1) * words; if (op) { if (k) for (let w = w0; w < w1; w++) dst[w] &= le[h + w] & ~le[b + w]; else for (let w = w0; w < w1; w++) dst[w] = le[h + w] & ~le[b + w]; } else if (k) for (let w = w0; w < w1; w++) dst[w] &= le[b + w]; else for (let w = w0; w < w1; w++) dst[w] = le[b + w]; }
      if (c) for (let w = w0; w < w1; w++) acc[w] |= tmp[w];
    }
    seen.fill(-1); T.n = 0; T.maker = g[3]; const mask = g[1], price = g[3] ? bid : px, side = SIDE[g[2]];
    for (let w = w0; w < w1; w++) {
      let x = acc[w]; if (!x) continue; x &= ~((x & 0x55555555) << 1 | (x & 0xaaaaaaaa) >>> 1) & side; // drop YES+NO pairs
      while (x) { const i = (w << 5) + 31 - Math.clz32(x & -x); x &= x - 1; if (i < lo || i >= hi) continue; const a = (i >>> 1) % A; if (!(mask >> a & 1)) continue; const s = Math.floor(i / W); if (seen[a] === s) continue; const p = price[i]; if (!(p > 0.001 && p < 0.995) || cap[i] < 1) continue; seen[a] = s; if (g[3] && !fill[i]) continue; const n = T.n++; T.slot[n] = s; T.px[n] = p; T.win[n] = win[i]; T.cap[n] = cap[i]; T.coin[n] = a; }
    }
    return T;
  }
  const dayStart = new Int32Array(80);
  // Play `paths` bankrolls over HORIZON days drawn at random from [from, to). Same draws for every strategy in a round.
  function bankrolls(g, T, from, to, paths, seed, keep) {
    const f = SIZES[g[4]], maker = g[3], days = Math.floor((to - from) / 96), out = { hit: 0, bust: 0, prog: 0, ends: keep ? [] : null, daily: keep ? [] : null }; let t = 0;
    for (let k = 0; k <= days; k++) { while (t < T.n && T.slot[t] < from + k * 96) t++; dayStart[k] = t; }
    const r = rng(seed), L = Math.log(GOAL / START);
    for (let q = 0; q < paths; q++) { let E = START; const trail = keep ? [E] : null; for (let k = 0; k < HORIZON; k++) { const day = Math.floor(r() * days); if (E > 5 && E < GOAL) E = play(T, dayStart[day], dayStart[day + 1], E, f, maker); if (keep) trail.push(E); } if (E >= GOAL) out.hit++; else if (E <= 70) out.bust++; out.prog += Math.max(-1, Math.log(Math.min(E, GOAL) / START) / L); if (keep) { out.ends.push(E); out.daily.push(trail); } }
    out.hit /= paths; out.bust /= paths; out.prog /= paths; return out;
  }
  function play(T, i, end, E, f, maker) {
    while (i < end && E < GOAL) { const s = T.slot[i], stake = E * f; let cash = E, back = 0; for (; i < end && T.slot[i] === s; i++) { const p = T.px[i], q = Math.min(T.cap[i], Math.floor(Math.min(stake, cash / 1.03) / p)); if (q < 1) continue; cash -= q * p + (maker ? 0 : Math.ceil(7 * q * p * (1 - p) - 1e-9) / 100); if (T.win[i]) back += q; } E = cash + back; }
    return E;
  }
  // Equal-stake edge per $1 risked, with the same conservative z-score as the strategy lab.
    // Coins move together, so the error bar counts each 15-minute slot once.
  function edge(T) { let c = 0, n = T.n, pnl = 0, seenVar = 0, imp = 0; const v = []; for (let i = 0; i < n; i++) { const p = T.px[i], fee = T.maker ? 0 : 0.07 * p * (1 - p), x = T.win[i] - p - fee; pnl += x; c += p + fee; v.push(x); imp += p * (1 - p); } const m = pnl / (n || 1); for (let i = 0; i < n;) { const s = T.slot[i]; let q = 0; for (; i < n && T.slot[i] === s; i++) q += v[i] - m; seenVar += q * q; } return { n, roi: c ? pnl / c : 0, z: n ? pnl / Math.sqrt(Math.max(seenVar, imp) || 1) : 0, win: n ? v.filter((_, i) => T.win[i]).length / n : 0, avg: n ? T.px.subarray(0, n).reduce((a, b) => a + b, 0) / n : 0 }; }
  function score(g, from, to, paths, seed, minTrades) { const T = trades(g, from, to); if (T.n < minTrades) return [-9, 0]; const b = bankrolls(g, T, from, to, paths, seed); return [b.hit + 0.2 * b.prog, b.hit]; }
  return { trades, bankrolls, play, edge, score };
}
