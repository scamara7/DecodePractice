// Strategies + backtester. Pure functions shared by the lab page, the live bots, and lab/backtest.mjs.
// A strategy sees one snapshot x per minute of a 15-minute contract and answers 'yes', 'no' or nothing.
// It gets one entry per contract. Nothing in x comes from after the snapshot.
import { rsi, ema, mean, annualVol, probAbove, normCdf, moonAge, pearson, SHAPES } from './ta.js';
import { fee } from './paper.js';

const pick = (cond, a, b) => cond ? a : b;
const P = (k, name, def, min, max, step) => ({ k, name, def, min, max, step });
// Defaults were written down before the first backtest was run, not tuned to it.
export const STRATS = [
  { id: 'coin', icon: '🪙', name: 'COIN FLIP', what: 'Random side in minute one. The control: anything that cannot beat this is decoration.', params: [], f: x => x.i === 1 && pick(x.rnd < 0.5, 'yes', 'no') },
  { id: 'up', icon: '🐂', name: 'PERMABULL', what: 'Buys YES in minute one, every time, forever.', params: [], f: x => x.i === 1 && 'yes' },
  { id: 'mom', icon: '🦍', name: 'MOMENTUM APE', what: 'BTC moved hard lately? It will obviously keep going.', params: [P('n', 'lookback min', 5, 1, 30, 1), P('s', 'size σ', 1.5, 0.5, 4, 0.25)], f: (x, p) => { const z = x.z(p.n); return Math.abs(z) > p.s && pick(z > 0, 'yes', 'no'); } },
  { id: 'fade', icon: '🧘', name: 'FADE THE APE', what: 'BTC moved hard lately? It will obviously come back.', params: [P('n', 'lookback min', 5, 1, 30, 1), P('s', 'size σ', 1.5, 0.5, 4, 0.25)], f: (x, p) => { const z = x.z(p.n); return Math.abs(z) > p.s && pick(z > 0, 'no', 'yes'); } },
  { id: 'fav', icon: '🤗', name: 'FAVOURITE HUGGER', what: 'Late on, buys whichever side is already winning. Many small wins, then a piano.', params: [P('m', 'from minute', 10, 1, 14, 1), P('c', 'min price ¢', 85, 55, 98, 1)], f: (x, p) => { if (x.i < p.m) return; const c = p.c / 100; return x.ask >= c ? 'yes' : 1 - x.bid >= c && 'no'; } },
  { id: 'lotto', icon: '👺', name: 'LOTTERY GOBLIN', what: 'Buys the side everyone has given up on.', params: [P('m', 'from minute', 8, 1, 14, 1), P('c', 'max price ¢', 10, 1, 40, 1)], f: (x, p) => { if (x.i < p.m) return; const c = p.c / 100; return x.ask <= c ? 'yes' : 1 - x.bid <= c && 'no'; } },
  { id: 'toy', icon: '🤓', name: 'TOY MODEL', what: 'Buys whenever the lognormal formula says the ask is too cheap.', params: [P('e', 'edge ¢', 5, 1, 30, 1), P('v', 'vol lookback min', 60, 20, 180, 10)], f: (x, p) => { const f = x.fair(p.v), e = p.e / 100; return f - x.ask > e ? 'yes' : x.bid - f > e && 'no'; } },
  { id: 'anti', icon: '🙃', name: 'ANTI-NERD', what: 'When the formula and the crowd disagree, sides with the crowd.', params: [P('e', 'edge ¢', 5, 1, 30, 1), P('v', 'vol lookback min', 60, 20, 180, 10)], f: (x, p) => { const f = x.fair(p.v), e = p.e / 100; return f - x.ask > e ? 'no' : x.bid - f > e && 'yes'; } },
  { id: 'rsi', icon: '🧵', name: 'RSI PRIEST', what: 'Overbought means down, oversold means up. As it is written.', params: [P('t', 'extreme', 70, 55, 90, 1)], f: (x, p) => x.rsi > p.t ? 'no' : x.rsi < 100 - p.t && 'yes' },
  { id: 'cross', icon: '⚔️', name: 'GOLDEN CROSSER', what: 'In minute one, follows whether the fast EMA is above the slow EMA.', params: [], f: x => x.i === 1 && pick(x.cross > 0, 'yes', 'no') },
  { id: 'break', icon: '🎰', name: 'STREAK BREAKER', what: 'After a streak, bets on the other colour. The gambler’s fallacy, automated.', params: [P('n', 'streak', 3, 1, 7, 1)], f: (x, p) => x.i === 1 && x.streak(p.n) && pick(x.prev[0], 'no', 'yes') },
  { id: 'ride', icon: '🏄', name: 'STREAK RIDER', what: 'After a streak, bets that it continues. Same fallacy, better outfit.', params: [P('n', 'streak', 3, 1, 7, 1)], f: (x, p) => x.i === 1 && x.streak(p.n) && pick(x.prev[0], 'yes', 'no') },
  { id: 'over', icon: '😱', name: 'PANIC BUYER', what: 'YES price lurched in a few minutes? Bets it was an overreaction.', params: [P('n', 'minutes', 3, 1, 8, 1), P('c', 'lurch ¢', 25, 5, 60, 1)], f: (x, p) => { const d = x.jump(p.n); return d != null && Math.abs(d) >= p.c / 100 && pick(d > 0, 'no', 'yes'); } },
  { id: 'snipe', icon: '🎯', name: 'LAST-MINUTE SNIPER', what: 'Waits until the end, then buys the side BTC is comfortably on.', params: [P('m', 'from minute', 13, 8, 14, 1), P('s', 'cushion σ', 1.5, 0, 4, 0.25), P('c', 'max price ¢', 97, 60, 99, 1)], f: (x, p) => { if (x.i < p.m) return; const z = x.cushion; return z > p.s && x.ask <= p.c / 100 ? 'yes' : z < -p.s && 1 - x.bid <= p.c / 100 && 'no'; } },
  { id: 'closer', icon: '⏰', name: 'THE CLOSER', what: 'Waits for the last few minutes, when the leader usually stays the leader, then buys it. Goes early only if the price just made a big move.', params: [P('a', 'from min left', 5, 2, 10, 1), P('b', 'to min left', 3, 1, 10, 1), P('c', 'min price ¢', 50, 50, 98, 1), P('d', 'max price ¢', 99, 60, 99.5, 0.5), P('m', 'early if moved ¢ (0 = never)', 20, 0, 60, 5)], f: (x, p) => {
    const left = 15 - x.i, yes = x.bid + x.ask > 1, px = yes ? x.ask : 1 - x.bid; if (px < p.c / 100 || px > p.d / 100 || left < p.b) return;
    if (left <= p.a) return pick(yes, 'yes', 'no');
    const j = p.m ? x.jump(3) : null; return j != null && (yes ? j : -j) >= p.m / 100 - 1e-9 && pick(yes, 'yes', 'no');
  } },
  { id: 'moon', icon: '🌝', name: 'MOON BOY', what: 'Buys YES while the moon is waxing and NO while it is waning.', params: [], f: x => x.i === 1 && pick(moonAge(x.at) < 14.765, 'yes', 'no') },
  { id: 'duck', icon: '🦆', name: 'DUCK ORACLE', what: 'If BTC’s last 24 minutes look like a rocket or giraffe, YES. Stairs to hell, NO.', params: [P('r', 'min match %', 70, 30, 98, 1)], f: (x, p) => { if (x.i > 3) return; const s = x.shape(); return s.r >= p.r / 100 && (/ROCKET|GIRAFFE/.test(s.n) ? 'yes' : /HELL/.test(s.n) && 'no'); } },
];
export const byId = Object.fromEntries(STRATS.map(s => [s.id, s]));
export const defaults = s => Object.fromEntries(s.params.map(p => [p.k, p.def]));
export const ASSUME = { qty: 100, slip: 1, delay: 0, tp: 0, sl: 0, maker: 0, wait: 3, tick: 0 }; // tick: slippage of one real price step (0.1¢ beyond 10/90¢, else 1¢) instead of slip.
// slip/tp/sl in cents, delay/wait in minutes
// maker: 0 = take the ask. Otherwise rest at the bid for `wait` minutes, no slippage and no fee (this series
// charges takers only). 1 = filled once the price trades through the order. 2 = filled on a touch, which
// assumes you were first in the queue.
export const SPLIT = 0.7;

const hash = n => { let h = n | 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// closes: one-minute BTC closes ending at the snapshot. mids: YES mid per elapsed minute so far.
export function snapshot({ i, bid, ask, strike, close, at, closes, mids, prev, r, cross }) {
  const S = closes.at(-1), left = Math.max(1, (close - at) / 1000), vols = {};
  const vol = n => vols[n] ??= annualVol(closes.slice(-n - 1), 60) || 1e-6, perMin = () => vol(60) / Math.sqrt(525600);
  return {
    i, bid, ask, strike, S, at, left, prev, rsi: r, cross, rnd: hash(close / 1000),
    fair: n => probAbove(S, strike, vol(n), left),
    z: n => Math.log(S / closes.at(-1 - n)) / (perMin() * Math.sqrt(n)),
    get cushion() { return Math.log(S / strike) / (perMin() * Math.sqrt(left / 60)); },
    jump: n => i - n < 1 || mids[i - n - 1] == null ? null : (bid + ask) / 2 - mids[i - n - 1],
    streak: n => prev.length >= n && prev.slice(0, n).every(q => q === prev[0]),
    shape: () => { const c = closes.slice(-24); return Object.entries(SHAPES).map(([n, s]) => ({ n, r: pearson(c, s) })).reduce((a, b) => b.r > a.r ? b : a); },
  };
}

// Turn the downloaded file into ready-made snapshots.
export function prepare(h) {
  let p = h.btc.find(v => v != null); const btc = h.btc.map(v => v == null ? p : p = v), R = rsi(btc), A = ema(btc, 9), B = ema(btc, 26);
  return h.markets.map(([c, k, r, v, q], m) => {
    const prev = []; for (let j = m - 1; j >= 0 && prev.length < 8 && h.markets[j][0] === c - 900 * (m - j); j--) prev.push(h.markets[j][2]);
    const mids = q.map(z => z && (z[0] + z[1]) / 2000), xs = [];
    for (let i = 1; i <= 14; i++) {
      const z = q[i - 1]; if (!z) { xs.push(null); continue; }
      // BTC bars are stamped by their start, so the last finished one began a minute earlier.
      const at = c - 900 + i * 60, b = (at - 60 - h.t0) / 60;
      xs.push(snapshot({ i, bid: z[0] / 1000, ask: z[1] / 1000, strike: k, close: c * 1000, at: at * 1000, closes: btc.slice(b - 180, b + 1), mids: mids.slice(0, i), prev, r: R[b], cross: A[b] - B[b] }));
    }
    return { close: c, strike: k, res: r, vol: v, q, xs };
  });
}

const sidePrice = (q, side) => side === 'yes' ? q[1] / 1000 : 1 - q[0] / 1000;
const sideBid = (q, side) => side === 'yes' ? q[0] / 1000 : 1 - q[1] / 1000;
// Did minute z trade at (or, if strict, beyond) a bid resting at quote q's price? NO bids sit at the YES ask.
const touched = (z, q, side, strict) => !!z && z[2] != null && (side === 'yes' ? (strict ? z[2] < q[0] : z[2] <= q[0]) : strict ? z[3] > q[1] : z[3] >= q[1]);
export function backtest(data, s, params = defaults(s), as = ASSUME) {
  const out = [], tick = p => p > 0.9 || p < 0.1 ? 0.001 : 0.01, slipAt = p => as.tick ? tick(p) : as.slip / 100; out.missed = [];
  for (const m of data) {
    for (let i = 1; i <= 14; i++) {
      const x = m.xs[i - 1], side = x && s.f(x, params); if (!side) continue;
      const q = m.q[i - 1 + as.delay]; if (!q || i + as.delay > 14) break;
      const px = as.maker ? sideBid(q, side) : sidePrice(q, side) + slipAt(sidePrice(q, side)); if (px >= 0.999 || px <= 0) continue; // nothing on offer
      const win = (side === 'yes') === !!m.res; let got = win ? 1 : 0, exit = null, fees = as.maker ? 0 : fee(as.qty, px), at = i + as.delay;
      if (as.maker) {
        const end = Math.min(15, at + as.wait); let hit = 0;
        for (let j = at + 1; j <= end && !hit; j++) if (touched(m.q[j - 1], q, side, as.maker === 1)) hit = j;
        if (!hit) { out.missed.push({ win, pnl: as.qty * (got - px) }); break; }
        at = hit;
      }
      if (as.tp || as.sl) for (let j = at + 1; j <= 14; j++) {
        const e = m.q[j - 1]; if (!e) continue; const b = sideBid(e, side);
        if ((as.tp && b >= px + as.tp / 100) || (as.sl && b <= px - as.sl / 100)) { got = Math.max(0, b - slipAt(b)); fees += fee(as.qty, got); exit = j; break; }
      }
      out.push({ qty: as.qty, close: m.close, strike: m.strike, i, side, px, got, exit, win: exit ? got > px : win, fees, pnl: as.qty * (got - px) - fees });
      break;
    }
  }
  return out;
}

export function stats(t) {
  const n = t.length, pnl = t.reduce((s, x) => s + x.pnl, 0), staked = t.reduce((s, x) => s + x.qty * x.px + x.fees, 0);
  if (!n) return { n: 0, pnl: 0, win: 0, avg: 0, roi: 0, z: 0, p: 1, dd: 0 };
  // Spread of results: the larger of what we saw and what the prices paid imply. Buying at 95¢ and
  // not having lost yet looks riskless in the sample; the price says otherwise.
  const m = pnl / n, seen = t.reduce((s, x) => s + (x.pnl - m) ** 2, 0), implied = t.reduce((s, x) => s + x.qty ** 2 * x.px * (1 - x.px), 0), z = pnl / Math.sqrt(Math.max(seen, implied) || 1);
  let e = 0, top = 0, dd = 0; for (const x of t) { e += x.pnl; top = Math.max(top, e); dd = Math.max(dd, top - e); }
  return { n, pnl, win: t.filter(x => x.win).length / n, avg: mean(t.map(x => x.px)), roi: pnl / staked, z, p: 1 - normCdf(z), dd };
}

export function split(data) { return data[Math.floor(data.length * SPLIT)].close; }
// tested = how many strategies are being compared: the bar rises with every extra lottery ticket.
export function verdict(train, hold, tested) {
  if (hold.n < 30 || train.n < 30) return ['TOO FEW TRADES', '🤷'];
  if (train.pnl > 0 && hold.pnl > 0 && hold.p * tested < 0.05) return ['SURVIVED', '👑'];
  if (train.pnl > 0 && hold.pnl > 0) return ['MAYBE JUST LUCK', '🍀'];
  if (train.pnl > 0) return ['FELL APART', '🫠'];
  if (hold.pnl > 0) return ['LATE FLUKE', '🎲'];
  return ['BURNS MONEY', '🔥'];
}
export function evaluate(data, s, params, as, tested = STRATS.length) {
  const t = backtest(data, s, params, as), cut = split(data), train = stats(t.filter(x => x.close < cut)), hold = stats(t.filter(x => x.close >= cut));
  return { missed: t.missed, s, params: params || defaults(s), t, all: stats(t), train, hold, verdict: verdict(train, hold, tested) };
}
// Random search on the training part only. The holdout score is attached for the reveal, never used to choose.
export function torture(data, s, as, tries = 60, withDefaults = true) {
  const cut = split(data), old = data.filter(m => m.close < cut), out = [];
  for (let i = 0; i < tries; i++) {
    const params = i || !withDefaults ? Object.fromEntries(s.params.map(p => [p.k, +(p.min + Math.floor(Math.random() * (Math.round((p.max - p.min) / p.step) + 1)) * p.step).toFixed(4)])) : defaults(s);
    const a = stats(backtest(old, s, params, as)); if (a.n >= 30) out.push({ params, train: a });
  }
  out.sort((a, b) => b.train.z - a.train.z); const fresh = data.filter(m => m.close >= cut);
  for (const o of out) o.hold = stats(backtest(fresh, s, o.params, as)); return out;
}
// Do prices mean what they say? Buckets YES mid at one minute against what happened.
export function calibration(data, minute) {
  const b = Array.from({ length: 20 }, () => ({ n: 0, p: 0, w: 0 })); for (const m of data) { const q = m.q[minute - 1]; if (!q) continue; const p = (q[0] + q[1]) / 2000, k = b[Math.min(19, Math.floor(p * 20))]; k.n++; k.p += p; k.w += m.res; }
  return b.filter(k => k.n).map(k => ({ n: k.n, p: k.p / k.n, w: k.w / k.n }));
}
