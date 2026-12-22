// Every chart. Drawn on canvas, in the worst taste available, from the state in feed.js.
import * as ta from './ta.js';
import { S, TF, selected } from './feed.js';
import { levels } from './paper.js';

export const ui = { tf: '1m', bars: 110, chaos: 1, hover: null, off: new Set(), model: [], equity: [], pnl: 0 };
export const OVERLAYS = ['RIBBON', 'BOLL', 'CLOUD', 'VWAP', 'SUPERTREND', 'FIB', 'GANN', 'ELLIOTT', 'VOL PROFILE', 'PROPHECY', 'SIGNALS'];
const G = '#39ff14', R = '#ff0a3c', M = '#ff00e6', C = '#00f0ff', Y = '#ffee00', O = '#ff7b00', W = '#fff';
const hue = (h, l = 55, a = 1) => `hsl(${h} 100% ${l}% / ${a})`;
const on = n => !ui.off.has(n);
export const usd = (x, d = 0) => x == null ? '—' : '$' + x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const cents = p => p == null ? '—' : (Math.round(p * 1000) / 10) + '¢';

/* ---- canvas plumbing ---- */
const panels = [], visible = new Set();
const io = new IntersectionObserver(es => es.forEach(e => visible[e.isIntersecting ? 'add' : 'delete'](e.target)));
export function panel(id, fps, fn) { const el = document.getElementById(id); io.observe(el); panels.push({ el, ctx: el.getContext('2d'), fps, fn, at: 0 }); }
export function frame(now) {
  const t = ui.chaos ? now / 1000 : 0;
  for (const p of panels) {
    if (!visible.has(p.el) || now - p.at < 1000 / (ui.chaos ? p.fps : Math.min(p.fps, 2))) continue;
    p.at = now; const w = p.el.clientWidth, h = p.el.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w || !h) continue;
    if (p.el.width !== Math.round(w * d) || p.el.height !== Math.round(h * d)) { p.el.width = Math.round(w * d); p.el.height = Math.round(h * d); }
    const c = p.ctx; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.globalAlpha = 1; c.shadowBlur = 0; c.setLineDash([]); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineWidth = 1;
    try { p.fn(c, w, h, t); } catch (e) { console.error(p.el.id, e); c.fillStyle = R; c.fillText('CHART EXPLODED', 10, 20); }
  }
}
const font = (c, s, f = 'VT323') => { c.font = `${s}px ${f}, "Courier New", monospace`; };
function text(c, s, x, y, col = W, size = 16, align = 'left', f) { font(c, size, f); c.textAlign = align; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
function line(c, pts, col, w = 1.5) { c.beginPath(); let pen = false; for (const p of pts) { if (!p || p[1] == null || !Number.isFinite(p[1])) { pen = false; continue; } pen ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); pen = true; } c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
const wait = (c, w, h, s = 'SUMMONING DATA…') => text(c, s, w / 2, h / 2, Y, 22, 'center');

/* ---- indicators, recomputed once a second ---- */
let memo = {};
export function calc(tf = ui.tf) {
  const k = S.candles[tf], m = memo[tf], now = Date.now(); if (m && m.k === k && m.n === k.length && now - m.at < 1000) return m;
  const c = k.map(x => x.c);
  return memo[tf] = { k, c, n: k.length, at: now, ribbon: [5, 8, 11, 14, 18, 22, 27, 33, 40, 48, 57, 68].map(n => ta.ema(c, n)), boll: ta.boll(c), rsi: ta.rsi(c), macd: ta.macd(c), stoch: ta.stoch(k), adx: ta.adx(k), cci: ta.cci(k), mfi: ta.mfi(k), obv: ta.obv(k), vwap: ta.vwap(k), st: ta.supertrend(k), ichi: ta.ichimoku(k), atr: ta.atr(k) };
}
export const vol = () => { const c = S.candles['1m'].slice(-121).map(k => k.c); return c.length > 20 ? ta.annualVol(c, 60) : 0; };
export function fair(m = selected()) { return m && S.price && vol() ? ta.probAbove(S.price, m.strike, vol(), (m.close - Date.now()) / 1000) : null; }

/* ================================================= THE BIG ONE */
export function main(c, w, h, t) {
  const I = calc(), { k } = I; if (k.length < 30) return wait(c, w, h);
  const ax = 74, fut = 26, n = Math.min(ui.bars, k.length), i0 = k.length - n, bw = (w - ax) / (n + fut), X = i => (i - i0 + 0.5) * bw, vis = k.slice(i0);
  let hi = Math.max(...vis.map(x => x.h)), lo = Math.min(...vis.map(x => x.l)); const HI = hi, LO = lo, m = selected();
  if (m) { if (m.strike > hi && m.strike < hi + (HI - LO) * 0.6) hi = m.strike; if (m.strike < lo && m.strike > lo - (HI - LO) * 0.6) lo = m.strike; }
  const pad = (hi - lo) * 0.1 || 1; hi += pad; lo -= pad; const H = h - 20, Yy = p => H * (hi - p) / (hi - lo), at = (a, f = x => x) => a.slice(i0).map((v, j) => v == null ? null : [X(i0 + j), Yy(f(v))]);
  const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, hue(280 + 25 * Math.sin(t / 4), 13)); g.addColorStop(0.5, '#050010'); g.addColorStop(1, hue(120 + 40 * Math.sin(t / 5), 9)); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.save(); c.beginPath(); c.rect(0, 0, w - ax, H); c.clip();
  c.strokeStyle = 'rgba(255,0,230,.18)'; c.lineWidth = 1; for (let x = (-t * 4) % 34; x < w; x += 34) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  if (on('VOL PROFILE')) { const B = 44, b = Array(B).fill(0); vis.forEach(x => b[Math.min(B - 1, Math.floor((x.c - LO) / (HI - LO || 1) * B))] += x.v); const mx = Math.max(...b) || 1; b.forEach((v, i) => { c.fillStyle = hue(i * 8, 50, 0.38); const y1 = Yy(LO + (i + 1) * (HI - LO) / B), y0 = Yy(LO + i * (HI - LO) / B); c.fillRect(0, y1, v / mx * w * 0.24, y0 - y1 - 1); }); }
  if (on('CLOUD')) { const A = I.ichi.spanA, B = I.ichi.spanB; for (let i = Math.max(26, i0); i < k.length + 25; i++) { const j = i - 26; if (B[j] == null || B[j + 1] == null) continue; c.beginPath(); c.moveTo(X(i), Yy(A[j])); c.lineTo(X(i + 1), Yy(A[j + 1])); c.lineTo(X(i + 1), Yy(B[j + 1])); c.lineTo(X(i), Yy(B[j])); c.fillStyle = A[j] > B[j] ? 'rgba(57,255,20,.2)' : 'rgba(255,10,60,.24)'; c.fill(); } }
  if (on('GANN')) { const a = I.atr.at(-1) || 1; [1 / 8, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 8].forEach((s, j) => { const j0 = vis.findIndex(x => x.l === LO), x0 = X(i0 + j0), y0 = Yy(LO); c.beginPath(); c.moveTo(x0, y0); c.lineTo(X(k.length + fut), Yy(LO + s * a * 0.35 * (n - j0 + fut))); c.strokeStyle = hue(j * 40, 60, 0.45); c.lineWidth = 1; c.stroke(); }); }
  if (on('FIB')) [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach((f, j) => { const y = Yy(HI - f * (HI - LO)); c.setLineDash([9, 5]); line(c, [[0, y], [w, y]], hue(j * 51, 62, 0.75), 1); c.setLineDash([]); text(c, f === 0.618 ? '0.618 GOLDEN POCKET' : String(f), 6, y - 3, hue(j * 51, 70), 14); });
  if (on('BOLL')) { const u = at(I.boll.up), d = at(I.boll.dn).reverse(); c.beginPath(); [...u, ...d].filter(Boolean).forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fillStyle = 'rgba(0,240,255,.09)'; c.fill(); line(c, u, C, 2); line(c, d, C, 2); }
  if (on('RIBBON')) I.ribbon.forEach((e, j) => line(c, at(e), hue((j * 30 + t * 40) % 360, 58), 2));
  if (on('VWAP')) line(c, at(I.vwap), Y, 4);
  if (on('SUPERTREND')) { let seg = [], dir = null; const flush = () => { line(c, seg, dir > 0 ? G : R, 4); seg = []; }; I.st.forEach((s, i) => { if (i < i0 || !s) return; if (dir != null && s.dir !== dir) flush(); dir = s.dir; seg.push([X(i), Yy(s.v)]); }); flush(); }
  const mv = Math.max(...vis.map(x => x.v)) || 1; vis.forEach((x, j) => { c.fillStyle = hue((j * 7 + t * 20) % 360, 50, 0.4); const y = x.v / mv * H * 0.14; c.fillRect(X(i0 + j) - bw / 2, H - y, bw, y); });
  vis.forEach((x, j) => { const cx = X(i0 + j), up = x.c >= x.o, col = up ? G : R; c.strokeStyle = col; c.lineWidth = Math.max(1, bw * 0.16); c.beginPath(); c.moveTo(cx, Yy(x.h)); c.lineTo(cx, Yy(x.l)); c.stroke(); const y0 = Yy(Math.max(x.o, x.c)), y1 = Yy(Math.min(x.o, x.c)); c.fillStyle = col; c.fillRect(cx - bw * 0.38, y0, bw * 0.76, Math.max(1.5, y1 - y0)); if (bw > 5) { c.strokeStyle = up ? '#fff' : Y; c.lineWidth = 0.7; c.strokeRect(cx - bw * 0.38, y0, bw * 0.76, Math.max(1.5, y1 - y0)); } });
  if (on('ELLIOTT')) { const z = ta.zigzag(k, (I.atr.at(-1) || 1) * 3.2).filter(p => p.i >= i0), L = ['1', '2', '3', '4', '5', 'A', 'B', 'C']; line(c, z.map(p => [X(p.i), Yy(p.p)]), M, 2.5); z.forEach((p, j) => text(c, L[j % 8], X(p.i), Yy(p.p) + (p.top ? -12 : 24), j % 8 > 4 ? O : M, 24, 'center', 'Creepster')); }
  if (on('SIGNALS')) for (let i = Math.max(i0, 30); i < k.length; i++) { const f = I.ribbon[1], s = I.ribbon[5]; if (s[i - 1] != null) { if (f[i - 1] <= s[i - 1] && f[i] > s[i]) text(c, '🚀', X(i), Yy(k[i].l) + 26, W, 20, 'center'); if (f[i - 1] >= s[i - 1] && f[i] < s[i]) text(c, '💀', X(i), Yy(k[i].h) - 12, W, 20, 'center'); } if (I.st[i] && I.st[i - 1] && I.st[i].dir !== I.st[i - 1].dir) { const b = I.st[i].dir > 0, y = Yy(b ? k[i].l : k[i].h) + (b ? 48 : -40); c.fillStyle = b ? G : R; c.fillRect(X(i) - 23, y - 14, 46, 19); font(c, 17); c.fillStyle = b ? '#000' : W; c.textAlign = 'center'; c.fillText(b ? 'BUY!!' : 'SELL!!', X(i), y); } if (I.rsi[i] > 78 && I.rsi[i - 1] <= 78) text(c, '🥵', X(i), Yy(k[i].h) - 28, W, 18, 'center'); if (I.rsi[i] < 22 && I.rsi[i - 1] >= 22) text(c, '🥶', X(i), Yy(k[i].l) + 40, W, 18, 'center'); }
  const px = S.price ?? k.at(-1).c, xL = X(k.length - 1);
  if (on('PROPHECY')) { const v = vol(); [3, 2, 1].forEach((z, q) => { const pt = s => Array.from({ length: fut + 1 }, (_, i) => [X(k.length - 1 + i), Yy(px * Math.exp(s * z * v * Math.sqrt(i * TF[ui.tf] / ta.YEAR)))]); c.beginPath(); [...pt(1), ...pt(-1).reverse()].forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fillStyle = hue(300 - q * 50, 55, 0.2); c.fill(); c.strokeStyle = hue(300 - q * 50, 65); c.lineWidth = 1; c.stroke(); }); text(c, 'PROPHECY CONE', xL + bw * 2, 20, M, 18, 'left', 'Creepster'); text(c, '±1/2/3σ', xL + bw * 2, 36, W, 14); }
  if (m) { const y = Yy(m.strike); if (y > 0 && y < H) { c.setLineDash([14, 8]); c.lineDashOffset = -t * 30; line(c, [[0, y], [w, y]], W, 3); c.setLineDash([]); c.lineDashOffset = 0; text(c, '⚔ STRIKE ' + usd(m.strike, 2), (w - ax) * 0.4, y - 7, W, 22); } else text(c, `STRIKE ${usd(m.strike)} IS OFF SCREEN ${y <= 0 ? '⬆' : '⬇'}`, (w - ax) / 2, y <= 0 ? 24 : H - 10, Y, 20, 'center'); }
  c.shadowColor = M; c.shadowBlur = 16; line(c, [[0, Yy(px)], [w, Yy(px)]], M, 1.5); c.beginPath(); c.arc(xL, Yy(px), 5 + 3 * Math.sin(t * 4), 0, 7); c.fillStyle = W; c.fill(); c.shadowBlur = 0;
  if (ui.hover) { const j = ta.clamp(Math.round(ui.hover.x / bw - 0.5), 0, n - 1), x = vis[j], hx = X(i0 + j); line(c, [[hx, 0], [hx, H]], Y, 1); line(c, [[0, ui.hover.y], [w, ui.hover.y]], Y, 1); const s = [new Date(x.t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'O ' + usd(x.o), 'H ' + usd(x.h), 'L ' + usd(x.l), 'C ' + usd(x.c), 'RSI ' + (I.rsi[i0 + j]?.toFixed(1) ?? '—')], bx = hx > w / 2 ? hx - 116 : hx + 10; c.fillStyle = Y; c.fillRect(bx, 46, 106, 108); font(c, 17); c.textAlign = 'left'; c.fillStyle = '#000'; s.forEach((q, i) => c.fillText(q, bx + 7, 63 + i * 17)); }
  c.restore();
  for (let i = 0; i <= 9; i++) { const p = lo + (hi - lo) * i / 9; if (i && i < 9) text(c, usd(p), w - ax + 6, Yy(p) + 5, hue(i * 40, 70), 16); }
  const s = Math.max(1, Math.round(76 / bw)); for (let i = i0; i < k.length; i += s) text(c, new Date(k[i].t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), X(i), h - 5, C, 14);
  c.fillStyle = M; c.fillRect(w - ax, Yy(px) - 11, ax, 22); font(c, 19); c.textAlign = 'left'; c.fillStyle = W; c.fillText(usd(px), w - ax + 5, Yy(px) + 6);
}

/* ================================================= oscillators */
export function osc(c, w, h, t) {
  const I = calc(); if (I.n < 40) return wait(c, w, h); const n = Math.min(120, I.n), L = 6, H = h / L, ax = 58, X = i => i / (n - 1) * (w - ax), z = a => a.slice(-n);
  const lane = (r, name, lo, hi, series, bands = [], val) => { const y0 = r * H, Yv = v => y0 + 3 + (H - 6) * (1 - (ta.clamp(v, lo, hi) - lo) / (hi - lo || 1)); c.fillStyle = hue(r * 60 + 10 * Math.sin(t), 12); c.fillRect(0, y0, w, H - 2); bands.forEach(b => { c.setLineDash([4, 4]); line(c, [[0, Yv(b)], [w - ax, Yv(b)]], 'rgba(255,255,255,.45)', 1); c.setLineDash([]); }); series.forEach(([a, col, kind]) => { if (kind === 'bar') z(a).forEach((v, i) => { if (v == null) return; const y = Yv(v), o = Yv(0); c.fillStyle = v > 0 ? G : R; c.fillRect(X(i), Math.min(y, o), Math.max(1, (w - ax) / n - 1), Math.max(1, Math.abs(y - o))); }); else line(c, z(a).map((v, i) => v == null ? null : [X(i), Yv(v)]), col, 2); }); text(c, name, 5, y0 + 16, hue(r * 60 + 60, 70), 17); text(c, val, w - 4, y0 + H / 2 + 6, W, 20, 'right'); };
  const f = (a, d = 0) => a.at(-1)?.toFixed(d) ?? '—', mm = Math.max(...z(I.macd.hist).concat(z(I.macd.line)).map(v => Math.abs(v || 0))) || 1, ob = z(I.obv);
  lane(0, 'RSI(14)', 0, 100, [[I.rsi, M]], [30, 70], f(I.rsi, 1)); lane(1, 'MACD', -mm, mm, [[I.macd.hist, G, 'bar'], [I.macd.line, C], [I.macd.sig, O]], [0], f(I.macd.hist, 1));
  lane(2, 'STOCH', 0, 100, [[I.stoch.k, Y], [I.stoch.d, R]], [20, 80], f(I.stoch.k)); lane(3, 'ADX +DI −DI', 0, 60, [[I.adx.plus, G], [I.adx.minus, R], [I.adx.adx, W]], [25], f(I.adx.adx));
  lane(4, 'CCI + MFI', -250, 250, [[I.cci, O], [I.mfi.map(v => v == null ? null : v * 5 - 250), C]], [-100, 100], f(I.cci)); lane(5, 'OBV', Math.min(...ob), Math.max(...ob), [[I.obv, hue(t * 40 % 360)]], [], f(I.obv));
}

/* ================================================= gauges for feelings */
export function feelings() {
  const I = calc('1m'); if (I.n < 40 || !S.price) return []; const k = I.k.slice(-60), atr = I.atr.at(-1) || 1, hi = Math.max(...k.map(x => x.h)), lo = Math.min(...k.map(x => x.l)), rsi = I.rsi.at(-1), red = k.slice(-20).filter(x => x.c < x.o).length;
  let d = Math.round(S.price); while (d > 9) d = [...String(d)].reduce((a, b) => a + +b, 0);
  const tr = S.trades.slice(0, 200), qs = tr.map(x => x.q).sort((a, b) => a - b), med = qs[qs.length >> 1] || 1, recent = S.trades.filter(x => Date.now() - x.at < 60000).length;
  return [
    ['COPE', (hi - S.price) / atr * 12, '60m drawdown ÷ ATR'], ['HOPIUM', red * 5 * (1.5 - rsi / 100), 'red candles × low RSI'], ['FOMO', (S.price - lo) / atr * 12, '60m rally ÷ ATR'], ['BOOMER FEAR', vol() * 100, 'realised vol, annual %'],
    ['WHALE BREATH', Math.log2((qs.at(-1) || 1) / med) * 11, 'biggest trade ÷ median'], ['JEET RATE', recent, 'Kalshi trades last 60s'], ['BROTHER-IN-LAW', 100 - rsi, 'he says the opposite of RSI'], ['MOON JUICE', ta.moonLit(Date.now()) * 100, 'actual % of moon lit'],
    ['NUMEROLOGY', d * 11.1, `price digits reduce to ${d}`], ['REKT-O-METER', 50 - ui.pnl / 20, 'your paper P&L, $1k = pinned'],
  ].map(([n, v, s]) => [n, ta.clamp(v), s]);
}
export function gauges(c, w, h, t) {
  const f = feelings(); if (!f.length) return wait(c, w, h); const cols = w > 1100 ? 10 : w > 560 ? 5 : 2, rows = Math.ceil(f.length / cols), W1 = w / cols, H1 = h / rows;
  f.forEach(([n, v, s], i) => { const cx = (i % cols + 0.5) * W1, cy = Math.floor(i / cols) * H1 + H1 * 0.6, r = Math.min(W1 * 0.4, H1 * 0.46); for (let a = 0; a < 20; a++) { c.beginPath(); c.arc(cx, cy, r, Math.PI * (1 + a / 20), Math.PI * (1 + (a + 0.85) / 20)); c.strokeStyle = hue(120 - a * 6 + i * 36, a * 5 < v ? 55 : 16); c.lineWidth = r * 0.28; c.stroke(); } const j = v > 80 ? Math.sin(t * 40 + i) * 0.03 : 0, A = Math.PI * (1 + v / 100 + j); c.shadowColor = W; c.shadowBlur = 8; line(c, [[cx, cy], [cx + Math.cos(A) * r * 0.98, cy + Math.sin(A) * r * 0.98]], W, 4); c.shadowBlur = 0; c.beginPath(); c.arc(cx, cy, 7, 0, 7); c.fillStyle = M; c.fill(); text(c, Math.round(v), cx, cy - r * 0.32, W, 28, 'center'); text(c, n, cx, cy + 22, hue(i * 36, 65), 19, 'center'); text(c, s, cx, cy + 37, '#ddd', Math.min(14, W1 / 12), 'center'); });
}

/* ================================================= contract price history vs model */
export function yesline(c, w, h) {
  const m = selected(); if (!m || S.tradesFor !== m.ticker || !S.trades.length) return wait(c, w, h, 'NO TRADES YET'); const tr = [...S.trades].sort((a, b) => a.at - b.at), k = S.candles['1m'].filter(x => x.t * 1000 >= tr[0].at - 60000), t0 = tr[0].at, t1 = Math.max(Date.now(), t0 + 1000), X = a => 6 + (a - t0) / (t1 - t0) * (w - 60), Yp = p => 8 + (1 - p) * (h - 30);
  [0, 0.25, 0.5, 0.75, 1].forEach(p => { line(c, [[0, Yp(p)], [w - 50, Yp(p)]], 'rgba(255,255,255,.2)'); text(c, p * 100 + '¢', w - 4, Yp(p) + 5, Y, 15, 'right'); }); const mq = Math.max(...tr.map(x => x.q));
  tr.forEach(x => { c.beginPath(); c.arc(X(x.at), Yp(x.p), 1.5 + 16 * Math.sqrt(x.q / mq), 0, 7); c.fillStyle = x.side === 'yes' ? 'rgba(57,255,20,.35)' : 'rgba(255,10,60,.35)'; c.fill(); }); line(c, tr.map(x => [X(x.at), Yp(x.p)]), W, 2);
  // Bar closes before this page loaded, then the values recorded live since.
  const v = vol(), rec = ui.model.filter(x => x.t === m.ticker && x.f != null), r0 = rec[0]?.at ?? t1;
  const old = k.map(x => ({ at: (x.t + 60) * 1000, p: x.c })).filter(x => x.at >= t0 && x.at < r0).map(x => ({ at: x.at, f: ta.probAbove(x.p, m.strike, v, (m.close - x.at) / 1000) }));
  line(c, [...old, ...rec.filter(x => x.at >= t0)].map(x => [X(x.at), Yp(x.f)]), M, 3);
  text(c, 'white: traded YES price', 8, h - 6, W, 15); text(c, 'pink: toy model', w * 0.55, h - 6, M, 15);
}

/* ================================================= implied distribution */
export function dist(c, w, h) {
  const s = S.strikes; if (s.length < 5 || !S.price) return wait(c, w, h, 'NO STRIKES'); const mid = m => (m.bid + m.ask) / 2, v = vol(), T = (s[0].close - Date.now()) / 1000; let b = s.slice(1).map((m, i) => ({ lo: s[i].strike, hi: m.strike, p: Math.max(0, mid(s[i]) - mid(m)), q: ta.probAbove(S.price, s[i].strike, v, T) - ta.probAbove(S.price, m.strike, v, T) }));
  const j = b.findIndex(x => x.hi > S.price), at = j < 0 ? b.length - 1 : j; b = b.slice(Math.max(0, at - 9), at + 10); const mx = Math.max(0.01, ...b.map(x => Math.max(x.p, x.q))), bw = w / b.length, H = h - 44;
  b.forEach((x, i) => { c.fillStyle = hue(i * 19, 52); const y = x.p / mx * (H - 26); c.fillRect(i * bw + 2, H - y, bw - 4, y); if (x.p / mx > 0.12) text(c, Math.round(x.p * 100) + '%', (i + 0.5) * bw, H - y - 4, W, 15, 'center'); if (i % 3 === 1) text(c, usd(x.lo), (i + 0.5) * bw, H + 16, Y, 14, 'center'); });
  line(c, b.map((x, i) => [(i + 0.5) * bw, H - x.q / mx * (H - 26)]), W, 3); const f = b.findIndex(x => S.price < x.hi); if (f >= 0) text(c, '₿', (f + ta.clamp((S.price - b[f].lo) / (b[f].hi - b[f].lo), 0, 1)) * bw, H - 2, W, 24, 'center'); text(c, 'bars: crowd (ladder mids) · line: toy model', w / 2, h - 5, '#fff', 14, 'center');
}

/* ================================================= spinning probability mountain */
export function surface(c, w, h, t) {
  if (!S.price || !vol()) return wait(c, w, h); const N = 22, a = 0.6 + 0.55 * Math.sin(t * 0.4), v = vol(), P = (i, j) => { const sec = 60 + (j / N) * 7200, K = S.price * (1 + (i / N - 0.5) * 0.02), z = ta.probAbove(S.price, K, v, sec), x = i / N - 0.5, y = j / N - 0.5, X = x * Math.cos(a) - y * Math.sin(a), D = x * Math.sin(a) + y * Math.cos(a); return [w / 2 + X * w * 0.66, h * 0.66 + D * h * 0.42 - z * h * 0.42, D, z]; };
  const q = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; q.push({ p, d: p[0][2] + p[2][2], z: (p[0][3] + p[2][3]) / 2 }); } q.sort((x, y) => x.d - y.d);
  q.forEach(({ p, z }) => { c.beginPath(); p.forEach((r, i) => i ? c.lineTo(r[0], r[1]) : c.moveTo(r[0], r[1])); c.closePath(); c.fillStyle = hue((z * 300 + t * 20) % 360, 48, 0.88); c.fill(); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 0.7; c.stroke(); }); text(c, 'height = P(BTC ≥ strike), spot ±1%, 1–121 min', w / 2, h - 6, W, 15, 'center');
}

/* ================================================= every RSI at once */
let heat = {};
export function rsiheat(c, w, h) {
  const k = S.candles[ui.tf]; if (k.length < 60) return wait(c, w, h); const n = Math.min(100, k.length), key = ui.tf + k.at(-1).t + Math.floor(Date.now() / 4000), L = Array.from({ length: 24 }, (_, i) => i * 2 + 2);
  if (heat.key !== key) { const cl = k.map(x => x.c); heat = { key, r: L.map(p => ta.rsi(cl, p).slice(-n)) }; } const cw = w / n, ch = (h - 20) / L.length;
  heat.r.forEach((r, j) => r.forEach((v, i) => { if (v == null) return; const x = ta.clamp((v - 20) / 60, 0, 1); c.fillStyle = hue(x * 320 + 180, 25 + Math.abs(x - 0.5) * 70); c.fillRect(i * cw, j * ch, cw + 0.6, ch + 0.6); })); text(c, 'RSI(2)', 4, 16, W, 16); text(c, 'RSI(48)', 4, h - 26, W, 16); text(c, 'cyan = oversold · purple = overbought · time →', w / 2, h - 5, W, 15, 'center');
}

/* ================================================= whale sonar */
export function radar(c, w, h, t) {
  const cx = w / 2, cy = h / 2 - 6, r = Math.min(w, h) / 2 - 22, a = t * 1.3; for (let i = 1; i <= 4; i++) { c.beginPath(); c.arc(cx, cy, r * i / 4, 0, 7); c.strokeStyle = 'rgba(57,255,20,.45)'; c.stroke(); } line(c, [[cx - r, cy], [cx + r, cy]], 'rgba(57,255,20,.4)'); line(c, [[cx, cy - r], [cx, cy + r]], 'rgba(57,255,20,.4)');
  for (let i = 0; i < 30; i++) { c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a - i * 0.03 - 0.03, a - i * 0.03); c.fillStyle = `rgba(57,255,20,${0.4 * (1 - i / 30)})`; c.fill(); }
  const tr = S.trades.slice(0, 60), mx = Math.max(1, ...tr.map(x => x.q)); tr.forEach(x => { const age = (Date.now() - x.at) / 1000, z = Math.sqrt(x.q / mx), A = x.p * Math.PI * 2 - Math.PI / 2, D = r * (0.12 + 0.86 * (1 - z)); c.globalAlpha = Math.max(0.25, 1 - age / 240); c.beginPath(); c.arc(cx + Math.cos(A) * D, cy + Math.sin(A) * D, 2 + z * 11, 0, 7); c.fillStyle = x.side === 'yes' ? G : R; c.fill(); if (z > 0.6) text(c, '🐋' + Math.round(x.q), cx + Math.cos(A) * D, cy + Math.sin(A) * D - 9, W, 17, 'center'); }); c.globalAlpha = 1;
  text(c, 'closer = bigger · clock angle = YES price', cx, h - 4, G, 14, 'center');
}

/* ================================================= duck detector */
const SHAPES = {
  '🦆 DUCK': [45, 50, 42, 36, 34, 34, 35, 36, 38, 42, 50, 62, 78, 92, 100, 100, 95, 85, 72, 66, 70, 60, 45, 40], '🦒 GIRAFFE': [30, 32, 34, 34, 33, 34, 35, 36, 40, 46, 53, 60, 67, 74, 81, 88, 94, 100, 98, 90, 88, 86, 84, 82], '🐈 CAT EARS': [20, 40, 70, 100, 80, 62, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 62, 80, 100, 70, 40, 20], '🦕 NESSIE': [0, 30, 55, 60, 55, 30, 0, 30, 55, 60, 55, 30, 0, 30, 55, 60, 55, 30, 0, 40, 75, 100, 95, 85],
  '🪜 STAIRS TO HELL': [100, 100, 100, 84, 84, 84, 70, 70, 70, 56, 56, 56, 42, 42, 42, 28, 28, 28, 14, 14, 14, 0, 0, 0], '🚀 ACTUAL ROCKET': [0, 1, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 27, 33, 40, 48, 57, 66, 75, 84, 92, 100], '🛁 BATHTUB': [100, 85, 55, 30, 15, 8, 5, 4, 3, 3, 3, 3, 3, 3, 3, 3, 4, 5, 8, 15, 30, 55, 85, 100], '🍌 BANANA': [0, 28, 50, 66, 78, 87, 93, 97, 99, 100, 100, 99, 98, 96, 93, 89, 84, 78, 70, 61, 50, 38, 22, 5],
};
export function shapes() { const c = S.candles[ui.tf].slice(-24).map(k => k.c); return c.length < 24 ? [] : Object.entries(SHAPES).map(([n, s]) => ({ n, s, r: ta.pearson(c, s) })).sort((a, b) => b.r - a.r); }
export function duck(c, w, h, t) {
  const a = shapes(); if (!a.length) return wait(c, w, h); const b = a[0], cl = S.candles[ui.tf].slice(-24).map(k => k.c), lo = Math.min(...cl), hi = Math.max(...cl), H = h * 0.56, X = i => 10 + i / 23 * (w - 20), Yv = v => 34 + (H - 34) * (1 - v); c.beginPath(); c.moveTo(X(0), H + 6); b.s.forEach((v, i) => c.lineTo(X(i), Yv(v / 100))); c.lineTo(X(23), H + 6); c.fillStyle = hue(50 + 20 * Math.sin(t), 50, 0.55); c.fill(); line(c, cl.map((v, i) => [X(i), Yv((v - lo) / (hi - lo || 1))]), M, 4);
  text(c, `${(b.r * 100).toFixed(0)}% ${b.n}`, w / 2, 26, Y, 25, 'center'); const rh = (h - H - 28) / 5; a.slice(0, 5).forEach((x, i) => { const y = H + 14 + i * rh; c.fillStyle = hue(i * 60, 40); c.fillRect(6, y, Math.max(0, x.r) * (w - 12), rh - 3); text(c, `${x.n}  ${(x.r * 100).toFixed(0)}%`, 10, y + rh * 0.68, W, 16); }); text(c, 'Pearson correlation, last 24 closes', w / 2, h - 3, W, 13, 'center');
}

/* ================================================= vibe octagon */
export function vibe(c, w, h, t) {
  const I = calc(); if (I.n < 60) return wait(c, w, h); const f = feelings(), ax = [['RSI', I.rsi.at(-1)], ['STOCH', I.stoch.k.at(-1)], ['MFI', I.mfi.at(-1)], ['ADX', I.adx.adx.at(-1) * 1.6], ['COPE', f[0]?.[1]], ['FOMO', f[2]?.[1]], ['MOON', f[7]?.[1]], ['YES ¢', (selected()?.last || 0) * 100]].map(([n, v]) => [n, ta.clamp(v || 0)]), cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 34, P = (i, v) => { const A = i / 8 * Math.PI * 2 - Math.PI / 2 + Math.sin(t * 0.7) * 0.12; return [cx + Math.cos(A) * r * v, cy + Math.sin(A) * r * v]; };
  for (let k = 5; k; k--) { c.beginPath(); ax.forEach((_, i) => c[i ? 'lineTo' : 'moveTo'](...P(i, k / 5))); c.closePath(); c.fillStyle = hue(k * 65 + t * 15, k % 2 ? 22 : 13); c.fill(); c.strokeStyle = '#fff5'; c.lineWidth = 1; c.stroke(); } c.beginPath(); ax.forEach(([, v], i) => c[i ? 'lineTo' : 'moveTo'](...P(i, v / 100))); c.closePath(); c.fillStyle = 'rgba(255,238,0,.6)'; c.fill(); c.strokeStyle = M; c.lineWidth = 4; c.stroke(); ax.forEach(([n, v], i) => { const [x, y] = P(i, 1.17); text(c, `${n} ${Math.round(v)}`, ta.clamp(x, 34, w - 34), y + 5, hue(i * 45, 68), 17, 'center'); });
}

/* ================================================= square of nine */
export function gann(c, w, h, t) {
  if (!S.price) return wait(c, w, h); const n = 9, z = Math.min(w, h - 18) / n, ox = (w - z * n) / 2, step = 25, base = Math.floor(S.price / step) * step - step * 40; let x = 4, y = 4, dx = 1, dy = 0, run = 1, left = 1, turns = 0; for (let i = 0; i < 81; i++) { const p = base + i * step, here = p <= S.price && S.price < p + step, diag = x === y || x + y === 8; c.fillStyle = here ? W : hue((i * 11 + t * 30) % 360, diag ? 45 : 20); c.fillRect(ox + x * z + 1, y * z + 1, z - 2, z - 2); font(c, Math.max(11, z * 0.4)); c.textAlign = 'center'; c.fillStyle = here ? '#000' : W; c.fillText(String(Math.round(p)).slice(-5), ox + (x + 0.5) * z, (y + 0.65) * z); x += dx; y += dy; if (!--left) { [dx, dy] = [dy, -dx]; if (++turns % 2 === 0) run++; left = run; } } text(c, 'price spirals out in $25 steps · white = now', w / 2, h - 3, W, 14, 'center');
}

/* ================================================= the heavens */
export function sky(c, w, h, t) {
  const now = Date.now(), cx = w / 2, cy = h / 2 - 8, r = Math.min(w, h) / 2 - 28; for (let i = 0; i < 70; i++) { c.fillStyle = hue(i * 40, 80, 0.4 + 0.4 * Math.sin(t * 1.5 + i)); c.fillRect((i * 97.3) % w, (i * 53.7) % h, 2, 2); } '♈♉♊♋♌♍♎♏♐♑♒♓'.match(/./gu).forEach((s, i) => { const a = -(i + 0.5) * Math.PI / 6; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a - Math.PI / 12, a + Math.PI / 12); c.fillStyle = hue(i * 30, 24, 0.75); c.fill(); text(c, s + '\uFE0E', cx + Math.cos(a) * r * 1.02, cy + Math.sin(a) * r * 1.02 + 7, hue(i * 30, 72), 21, 'center'); });
  [['Sun', '☀️'], ...ta.PLANETS.map((p, i) => [p, ['☿', '♀', '♂', '♃', '♄'][i]])].forEach(([p, g], i) => { const a = -ta.geoLon(p, now) * Math.PI / 180, d = r * (0.3 + i * 0.1), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; c.beginPath(); c.arc(cx, cy, d, 0, 7); c.strokeStyle = '#fff3'; c.stroke(); text(c, g + (i ? '\uFE0E' : ''), x, y + 8, i && ta.retrograde(p, now) ? R : Y, 27, 'center'); });
  const L = ta.moonLit(now), wax = ta.moonAge(now) < 14.765, m = r * 0.2; c.beginPath(); c.arc(cx, cy, m, 0, 7); c.fillStyle = '#333'; c.fill(); c.beginPath(); c.arc(cx, cy, m, -Math.PI / 2, Math.PI / 2, !wax); c.ellipse(cx, cy, m * Math.abs(1 - 2 * L), m, 0, Math.PI / 2, -Math.PI / 2, wax ? L < 0.5 : L >= 0.5); c.fillStyle = '#ffffd0'; c.fill();
  const re = ta.PLANETS.filter(p => ta.retrograde(p, now)); text(c, re.length ? re.join(' & ').toUpperCase() + ' IN RETROGRADE' : 'NOTHING IS IN RETROGRADE', cx, h - 5, re.length ? R : G, 17, 'center');
}

/* ================================================= spectrum + attractor */
export function fft(c, w, h, t) {
  const cl = S.candles[ui.tf].slice(-257).map(k => k.c); if (cl.length < 64) return wait(c, w, h); const n = 32, s = ta.spectrum(cl.slice(1).map((x, i) => Math.log(x / cl[i])), n), mx = Math.max(...s) || 1, bw = w / n; s.forEach((v, i) => { const L = Math.round(v / mx * 18 * (ui.chaos ? 0.92 + 0.08 * Math.sin(t * 5 + i) : 1)); for (let j = 0; j < 18; j++) { c.fillStyle = hue(120 - j * 8, j < L ? 52 : 9); c.fillRect(i * bw + 1, h - 20 - (j + 1) * (h - 24) / 18, bw - 2, (h - 24) / 18 - 2); } }); text(c, 'Fourier transform of returns · slow → fast', w / 2, h - 4, W, 15, 'center');
}
export function attractor(c, w, h, t) {
  const cl = S.candles[ui.tf].map(k => k.c); if (cl.length < 60) return wait(c, w, h); const r = cl.slice(1).map((x, i) => Math.log(x / cl[i])), sd = ta.stdev(r) || 1, a = t * 0.3, H = h - 18, p = r.slice(2).map((x, i) => { const X = r[i] / sd, Yy = r[i + 1] / sd, Z = x / sd; return [w / 2 + (X * Math.cos(a) - Z * Math.sin(a)) * w / 8, H / 2 + (Yy + (X * Math.sin(a) + Z * Math.cos(a)) * 0.35) * H / 8]; }); for (let i = 1; i < p.length; i++) line(c, [p[i - 1], p[i]], hue(i * 1.5 + t * 30, 60, 0.15 + 0.7 * i / p.length), 1.5); const q = p.at(-1); c.beginPath(); c.arc(...q, 7, 0, 7); c.fillStyle = W; c.fill(); text(c, 'each return vs the two after it. it means nothing', w / 2, h - 4, W, 14, 'center');
}

/* ================================================= bead road + equity + depth */
export function road(c, w, h) {
  const s = S.settled; if (!s.length) return wait(c, w, h, 'NO RESULTS YET'); const cols = [], list = [...s].reverse(); list.forEach(m => { const l = cols.at(-1); l && l[0].result === m.result && l.length < 6 ? l.push(m) : cols.push([m]); }); const z = Math.min((h - 44) / 6, 38), fit = Math.floor((w - 8) / z); cols.slice(-fit).forEach((col, i) => col.forEach((m, j) => { const x = 4 + (i + 0.5) * z, y = 4 + (j + 0.5) * z; c.beginPath(); c.arc(x, y, z * 0.42, 0, 7); c.fillStyle = m.result === 'yes' ? G : R; c.fill(); c.strokeStyle = W; c.lineWidth = 2; c.stroke(); font(c, z * 0.62); c.textAlign = 'center'; c.fillStyle = m.result === 'yes' ? '#000' : W; c.fillText(m.result === 'yes' ? 'U' : 'D', x, y + z * 0.2); }));
  const u = s.filter(m => m.result === 'yes').length; let k = 1; while (s[k]?.result === s[0].result) k++; text(c, `last ${s.length}: ${u} UP / ${s.length - u} DOWN`, 6, h - 22, W, 18); text(c, `streak: ${k} ${s[0].result === 'yes' ? 'UP' : 'DOWN'}. it predicts nothing`, 6, h - 5, Y, 17);
}
export function equity(c, w, h) { const e = ui.equity; if (e.length < 2) return text(c, 'EQUITY CURVE: WARMING UP', w / 2, h / 2 + 5, C, 17, 'center'); const v = e.concat(10000), lo = Math.min(...v) - 1, hi = Math.max(...v) + 1, Yv = x => 4 + (h - 8) * (hi - x) / (hi - lo), up = e.at(-1) >= 10000; c.setLineDash([5, 5]); line(c, [[0, Yv(10000)], [w, Yv(10000)]], '#fff8'); c.setLineDash([]); line(c, e.map((x, i) => [i / (e.length - 1) * w, Yv(x)]), up ? G : R, 3); }
export function depth(c, w, h) {
  if (!S.book) return wait(c, w, h); const f = (side, act) => { let s = 0; return levels(S.book, side, act).slice(0, 40).map(([p, q]) => [p, s += q]); }, b = f('yes', 'sell'), a = f('yes', 'buy'), mx = Math.max(1, b.at(-1)?.[1] || 0, a.at(-1)?.[1] || 0), X = p => p * w, Yv = q => h - q / mx * (h - 22); [[b, G, 'rgba(57,255,20,.35)'], [a, R, 'rgba(255,10,60,.4)']].forEach(([s, col, fill]) => { if (!s.length) return; const pts = [[X(s[0][0]), h]]; s.forEach(([p, q]) => { pts.push([X(p), pts.at(-1)[1]], [X(p), Yv(q)]); }); c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.lineTo(pts.at(-1)[0], h); c.fillStyle = fill; c.fill(); line(c, pts, col, 2); }); text(c, '0¢', 3, h - 4, W, 14); text(c, 'YES depth', w / 2, 14, Y, 15, 'center'); text(c, '100¢', w - 3, h - 4, W, 14, 'right');
}

/* ================================================= committee of idiots */
export function council() {
  const I = calc(); if (I.n < 60) return []; const p = S.price ?? I.c.at(-1), v = (x, a, b) => x > a ? 1 : x < b ? -1 : 0, L = a => a.at(-1), sh = shapes()[0], now = Date.now(), f = fair(), m = selected(), cross = v(L(I.ribbon[1]) - L(I.ribbon[5]), 0, 0);
  let d = Math.round(p); while (d > 9) d = [...String(d)].reduce((a, b) => a + +b, 0);
  return [['RSI', -v(L(I.rsi), 65, 35)], ['MACD', v(L(I.macd.hist), 0, 0)], ['EMA ribbon', cross], ['Supertrend', L(I.st)?.dir || 0], ['VWAP', v(p - L(I.vwap), 0, 0)], ['Bollinger', p > L(I.boll.up) ? -1 : p < L(I.boll.dn) ? 1 : 0], ['Ichimoku', v(p - L(I.ichi.spanA), 0, 0)], ['Stochastic', -v(L(I.stoch.k), 80, 20)], ['ADX / DI', L(I.adx.adx) < 20 ? 0 : v(L(I.adx.plus) - L(I.adx.minus), 0, 0)], ['CCI', -v(L(I.cci), 100, -100)], ['Money flow', -v(L(I.mfi), 80, 20)], ['OBV slope', v(L(I.obv) - I.obv.at(-10), 0, 0)], ['Toy model', f == null || !m ? 0 : f > m.ask ? 1 : f < m.bid ? -1 : 0], ['Best shape', /ROCKET|GIRAFFE/.test(sh?.n) ? 1 : /HELL/.test(sh?.n) ? -1 : 0], ['Moon', ta.moonAge(now) < 14.765 ? 1 : -1], ['Mercury', ta.retrograde('Mercury', now) ? -1 : 1], ['Numerology', d % 2 ? 1 : -1], ['Brother-in-law', v(L(I.rsi), 50, 50) * -1]];
}
