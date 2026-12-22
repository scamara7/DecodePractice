// Technical analysis. Real formulas; what you do with them is your problem.
// Every series function returns an array aligned to its input, with null during warm-up.
export const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
export const sum = a => a.reduce((x, y) => x + y, 0);
export const mean = a => a.length ? sum(a) / a.length : 0;
export const stdev = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
export const last = a => a[a.length - 1];

const roll = (n, len, f) => Array.from({ length: len }, (_, i) => i < n - 1 ? null : f(i));
const win = (a, i, n) => a.slice(i - n + 1, i + 1);

export const sma = (a, n) => roll(n, a.length, i => win(a, i, n).includes(null) ? null : mean(win(a, i, n)));
export function ema(a, n) {
  const k = 2 / (n + 1), out = []; let e = null, seed = [];
  for (const x of a) {
    if (x == null) { out.push(null); continue; }
    if (e == null) { seed.push(x); if (seed.length === n) e = mean(seed); } else e += k * (x - e);
    out.push(e);
  }
  return out;
}
// Wilder smoothing
function rma(a, n) {
  const out = []; let e = null, seed = [];
  for (const x of a) {
    if (x == null) { out.push(null); continue; }
    if (e == null) { seed.push(x); if (seed.length === n) e = mean(seed); } else e += (x - e) / n;
    out.push(e);
  }
  return out;
}
export function rsi(c, n = 14) {
  const d = c.map((x, i) => i ? x - c[i - 1] : null);
  const up = rma(d.map(x => x == null ? null : Math.max(x, 0)), n);
  const dn = rma(d.map(x => x == null ? null : Math.max(-x, 0)), n);
  return up.map((u, i) => u == null ? null : u + dn[i] === 0 ? 50 : 100 * u / (u + dn[i]));
}
export function macd(c, f = 12, s = 26, g = 9) {
  const a = ema(c, f), b = ema(c, s), line = a.map((x, i) => b[i] == null ? null : x - b[i]), sig = ema(line, g);
  return { line, sig, hist: line.map((x, i) => sig[i] == null ? null : x - sig[i]) };
}
export function boll(c, n = 20, k = 2) {
  const mid = sma(c, n), sd = roll(n, c.length, i => stdev(win(c, i, n)));
  return { mid, up: mid.map((m, i) => m == null ? null : m + k * sd[i]), dn: mid.map((m, i) => m == null ? null : m - k * sd[i]) };
}
const hh = (k, n) => roll(n, k.length, i => Math.max(...win(k, i, n).map(x => x.h)));
const ll = (k, n) => roll(n, k.length, i => Math.min(...win(k, i, n).map(x => x.l)));
export function stoch(k, n = 14) {
  const H = hh(k, n), L = ll(k, n), K = k.map((x, i) => H[i] == null ? null : H[i] === L[i] ? 50 : 100 * (x.c - L[i]) / (H[i] - L[i]));
  return { k: K, d: sma(K, 3) };
}
const trueRange = k => k.map((x, i) => i ? Math.max(x.h - x.l, Math.abs(x.h - k[i - 1].c), Math.abs(x.l - k[i - 1].c)) : null);
export const atr = (k, n = 14) => rma(trueRange(k), n);
export function adx(k, n = 14) {
  const pd = [], md = [];
  k.forEach((x, i) => {
    if (!i) { pd.push(null); md.push(null); return; }
    const u = x.h - k[i - 1].h, d = k[i - 1].l - x.l;
    pd.push(u > d && u > 0 ? u : 0); md.push(d > u && d > 0 ? d : 0);
  });
  const t = atr(k, n), p = rma(pd, n).map((x, i) => x == null ? null : t[i] ? 100 * x / t[i] : 0), m = rma(md, n).map((x, i) => x == null ? null : t[i] ? 100 * x / t[i] : 0);
  return { plus: p, minus: m, adx: rma(p.map((x, i) => x == null ? null : x + m[i] ? 100 * Math.abs(x - m[i]) / (x + m[i]) : 0), n) };
}
export function cci(k, n = 20) {
  const tp = k.map(x => (x.h + x.l + x.c) / 3);
  return roll(n, k.length, i => { const w = win(tp, i, n), m = mean(w), d = mean(w.map(x => Math.abs(x - m))); return d ? (tp[i] - m) / (0.015 * d) : 0; });
}
export function mfi(k, n = 14) {
  const tp = k.map(x => (x.h + x.l + x.c) / 3), f = tp.map((x, i) => i ? Math.sign(x - tp[i - 1]) * x * k[i].v : 0);
  return roll(n + 1, k.length, i => { const w = win(f, i, n), u = sum(w.filter(x => x > 0)), d = -sum(w.filter(x => x < 0)); return u + d ? 100 * u / (u + d) : 50; });
}
export function obv(k) { let o = 0; return k.map((x, i) => i ? o += Math.sign(x.c - k[i - 1].c) * x.v : 0); }
// Anchored at the first candle passed in.
export function vwap(k) { let pv = 0, v = 0; return k.map(x => { pv += (x.h + x.l + x.c) / 3 * x.v; v += x.v; return v ? pv / v : x.c; }); }
export function supertrend(k, n = 10, m = 3) {
  const a = atr(k, n), out = []; let up = null, dn = null, dir = 1;
  k.forEach((x, i) => {
    if (a[i] == null) { out.push(null); return; }
    const mid = (x.h + x.l) / 2, pc = k[i - 1].c, bu = mid + m * a[i], bd = mid - m * a[i];
    const pu = up, pd = dn;
    up = pu == null || bu < pu || pc > pu ? bu : pu;
    dn = pd == null || bd > pd || pc < pd ? bd : pd;
    if (pu != null) dir = x.c > pu ? 1 : x.c < pd ? -1 : dir;
    out.push({ v: dir > 0 ? dn : up, dir });
  });
  return out;
}
// spanA/spanB are the un-shifted values; draw them 26 bars ahead.
export function ichimoku(k) {
  const m = n => { const H = hh(k, n), L = ll(k, n); return H.map((x, i) => x == null ? null : (x + L[i]) / 2); };
  const conv = m(9), base = m(26);
  return { conv, base, spanA: conv.map((x, i) => base[i] == null ? null : (x + base[i]) / 2), spanB: m(52) };
}
// Alternating swing pivots; a swing counts once price reverses by `size`.
export function zigzag(k, size) {
  const out = []; if (!k.length) return out;
  let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < k.length; i++) {
    if (dir >= 0 && k[i].h > k[hi].h) hi = i;
    if (dir <= 0 && k[i].l < k[lo].l) lo = i;
    if (dir >= 0 && k[hi].h - k[i].l > size) { out.push({ i: hi, p: k[hi].h, top: true }); dir = -1; lo = i; }
    else if (dir <= 0 && k[i].h - k[lo].l > size) { out.push({ i: lo, p: k[lo].l, top: false }); dir = 1; hi = i; }
  }
  return out;
}
export function spectrum(a, bins) {
  const m = mean(a), n = a.length;
  return Array.from({ length: bins }, (_, b) => {
    let re = 0, im = 0; const w = 2 * Math.PI * (b + 1) / n;
    a.forEach((x, i) => { re += (x - m) * Math.cos(w * i); im += (x - m) * Math.sin(w * i); });
    return Math.hypot(re, im) / n;
  });
}
export function pearson(a, b) {
  const ma = mean(a), mb = mean(b); let x = 0, y = 0, z = 0;
  a.forEach((v, i) => { x += (v - ma) * (b[i] - mb); y += (v - ma) ** 2; z += (b[i] - mb) ** 2; });
  return y && z ? x / Math.sqrt(y * z) : 0;
}
export const YEAR = 365 * 86400;
export function annualVol(c, secondsPerBar) {
  const r = c.slice(1).map((x, i) => Math.log(x / c[i]));
  return stdev(r) * Math.sqrt(YEAR / secondsPerBar);
}
export function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}
// Driftless lognormal chance of finishing at or above the strike.
export function probAbove(S, K, vol, seconds) {
  if (seconds <= 0 || vol <= 0) return S >= K ? 1 : 0;
  const s = vol * Math.sqrt(seconds / YEAR);
  return normCdf((Math.log(S / K) - s * s / 2) / s);
}

/* ---- astrology, unfortunately also real maths ---- */
const EL = { // JPL approximate elements: a, e, I, L, peri, node, then rates/century for L, peri, node
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729, 0.00268329, -0.27769418],
  Earth: [1.00000261, 0.01671123, 0, 100.46457166, 102.93768193, 0, 35999.37244981, 0.32327364, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, 1222.49362201, -0.41897216, -0.28867794],
};
const RAD = Math.PI / 180, JD = ms => ms / 86400000 + 2440587.5;
function helio(name, ms) {
  const T = (JD(ms) - 2451545) / 36525, [a, e, I, L0, w0, N0, dL, dw, dN] = EL[name];
  const w = w0 + dw * T, N = (N0 + dN * T) * RAD, M = ((L0 + dL * T - w) % 360) * RAD, inc = I * RAD, arg = w * RAD - N;
  let E = M; for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), ca = Math.cos(arg), sa = Math.sin(arg);
  const X = ca * x - sa * y, Y = sa * x + ca * y;
  return [Math.cos(N) * X - Math.sin(N) * Math.cos(inc) * Y, Math.sin(N) * X + Math.cos(N) * Math.cos(inc) * Y];
}
export function geoLon(name, ms) {
  const e = helio('Earth', ms), p = name === 'Sun' ? [0, 0] : helio(name, ms);
  return (Math.atan2(p[1] - e[1], p[0] - e[0]) / RAD + 360) % 360;
}
export function retrograde(name, ms) {
  const d = geoLon(name, ms + 43200000) - geoLon(name, ms - 43200000);
  return ((d + 540) % 360) - 180 < 0;
}
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
export const moonAge = ms => (((JD(ms) - 2451550.1) % 29.530588853) + 29.530588853) % 29.530588853;
export const moonLit = ms => (1 - Math.cos(2 * Math.PI * moonAge(ms) / 29.530588853)) / 2;

// 24-point silhouettes for the duck detector.
export const SHAPES = {
  '🦆 DUCK': [45, 50, 42, 36, 34, 34, 35, 36, 38, 42, 50, 62, 78, 92, 100, 100, 95, 85, 72, 66, 70, 60, 45, 40], '🦒 GIRAFFE': [30, 32, 34, 34, 33, 34, 35, 36, 40, 46, 53, 60, 67, 74, 81, 88, 94, 100, 98, 90, 88, 86, 84, 82], '🐈 CAT EARS': [20, 40, 70, 100, 80, 62, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 62, 80, 100, 70, 40, 20], '🦕 NESSIE': [0, 30, 55, 60, 55, 30, 0, 30, 55, 60, 55, 30, 0, 30, 55, 60, 55, 30, 0, 40, 75, 100, 95, 85],
  '🪜 STAIRS TO HELL': [100, 100, 100, 84, 84, 84, 70, 70, 70, 56, 56, 56, 42, 42, 42, 28, 28, 28, 14, 14, 14, 0, 0, 0], '🚀 ACTUAL ROCKET': [0, 1, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 27, 33, 40, 48, 57, 66, 75, 84, 92, 100], '🛁 BATHTUB': [100, 85, 55, 30, 15, 8, 5, 4, 3, 3, 3, 3, 3, 3, 3, 3, 4, 5, 8, 15, 30, 55, 85, 100], '🍌 BANANA': [0, 28, 50, 66, 78, 87, 93, 97, 99, 100, 100, 99, 98, 96, 93, 89, 84, 78, 70, 61, 50, 38, 22, 5],
};
