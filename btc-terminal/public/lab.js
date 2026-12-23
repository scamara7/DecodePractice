// The strategy lab screen.
import * as L from './strats.js';
import * as B from './bots.js';
import { panel, text, line, hue, wait, cents } from './draw.js';
import { S } from './feed.js';
import { mean } from './ta.js';
import * as arena from './arena.js';
import * as closer from './closer.js';
import * as xrp from './xrp.js';
import * as desk from './desk.js';

const $ = id => document.getElementById(id), G = '#39ff14', R = '#ff0a3c', Y = '#ffee00', W = '#fff', M = '#ff00e6';
const html = (id, s) => { const e = $(id); if (e._h !== s) { e._h = s; e.innerHTML = s; } };
const usd = x => (x < 0 ? '−$' : '+$') + Math.abs(Math.round(x)).toLocaleString('en-US'), pct = (x, d = 1) => (x * 100).toFixed(d) + '%', cls = x => x >= 0 ? 'up' : 'dn', col = i => hue(i * 137 % 360, 62);
const day = s => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
let data = null, all = [], sel = 'mom', as = { ...L.ASSUME }, set = {}, peeks = 0, tort = null, busy = false, opened = false, cal = 7;
const cur = () => all.find(r => r.s.id === sel), params = s => set[s.id] || L.defaults(s), tested = () => L.STRATS.length * (as.maker ? 2 : 1) + peeks; // limit orders are a second round of experiments

function run(only) {
  if (!data) return;
  if (only) all = all.map(r => r.s.id === only ? L.evaluate(data, r.s, params(r.s), as, tested()) : { ...r, verdict: L.verdict(r.train, r.hold, tested()) });
  else all = L.STRATS.map(s => L.evaluate(data, s, params(s), as, tested()));
  render();
}
let timer; const later = only => { clearTimeout(timer); timer = setTimeout(() => run(only), 120); };

const ORDER = ['market', 'limit, strict fills', 'limit, hopeful fills'];
const ASK = [['maker', 'Order type', 0, 2, 1, ''], ['wait', 'Limit waits', 1, 14, 1, ' min'], ['qty', 'Contracts per trade', 10, 1000, 10, ''], ['slip', 'Slippage', 0, 5, 0.5, '¢'], ['delay', 'Slow fingers', 0, 3, 1, ' min'], ['tp', 'Take profit', 0, 50, 1, '¢'], ['sl', 'Stop loss', 0, 50, 1, '¢']];
const slider = (id, label, v, min, max, step, unit, off) => `<label for="${id}">${label} <b>${id === 'as-maker' ? ORDER[v] : off && !v ? 'off' : v + unit}</b><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
const drawAssume = () => { $('assume').innerHTML = ASK.map(([k, l, a, b, s, u]) => slider('as-' + k, l, as[k], a, b, s, u, k === 'tp' || k === 'sl')).join(''); $('as-wait').disabled = !as.maker; $('as-slip').disabled = !!as.maker;
  $('ordernote').textContent = ['Market orders pay the ask, plus slippage, plus the fee.', 'Limit orders rest at the bid with no fee. Strict: you only count as filled once the price trades past you.', 'Limit orders rest at the bid with no fee. Hopeful: any touch fills you, as if you were always first in the queue. You are not.'][as.maker]; };
function drawParams() { const s = L.byId[sel], p = params(s); $('params').innerHTML = s.params.map(q => slider('p-' + q.k, q.name, p[q.k], q.min, q.max, q.step, '')).join('') || '<p>No settings. It is pure of heart.</p>'; }

function render() {
  const rows = [...all].sort((a, b) => b.all.roi - a.all.roi), won = all.filter(r => r.verdict[0] === 'SURVIVED').length, up = all.filter(r => r.all.pnl > 0).length;
  html('labhead', `<b class="${won ? 'up' : 'dn'}">${won} OF ${all.length} STRATEGIES SURVIVED</b><span>${up} made money overall. ${data.length.toLocaleString()} real contracts, ${day(data[0].close)} to ${day(data.at(-1).close)}, real quotes, real results. Holdout starts ${day(L.split(data))}.</span>`);
  html('board', rows.map((r, i) => `<tr class="${r.s.id === sel ? 'at' : ''}"><td><button data-s="${r.s.id}" aria-pressed="${r.s.id === sel}">${i + 1}. ${r.s.icon} ${r.s.name}</button></td><td>${r.all.n.toLocaleString()}</td><td>${pct(r.all.win)}</td><td>${cents(r.all.avg)}</td><td class="${cls(r.all.roi)}">${pct(r.all.roi)}</td><td class="${cls(r.train.pnl)}">${usd(r.train.pnl)}</td><td class="${cls(r.hold.pnl)}">${usd(r.hold.pnl)}</td><td class="vd">${r.verdict[1]} ${r.verdict[0]}</td></tr>`).join(''));
  const r = cur(), be = r.t.length ? mean(r.t.map(x => x.px + x.fees / x.qty)) : 0;
  html('about', `<h3>${r.s.icon} ${r.s.name}</h3><p>${r.s.what}</p>`);
  html('facts', [['Verdict', `${r.verdict[1]} ${r.verdict[0]}`], ['Win rate', pct(r.all.win)], ...(as.maker ? [['Orders filled', r.all.n + r.missed.length ? pct(r.all.n / (r.all.n + r.missed.length)) : '—'], ['Missed orders won', r.missed.length ? pct(r.missed.filter(x => x.win).length / r.missed.length) : '—']] : []), ['Win rate needed', as.tp || as.sl ? 'varies with exits' : pct(be)], ['Return on stake', pct(r.all.roi, 2)], ['Total P&L', usd(r.all.pnl)], ['Worst drawdown', usd(-r.all.dd)], ['Fees paid', usd(-r.t.reduce((s, x) => s + x.fees, 0))], ['Holdout z-score', r.hold.z.toFixed(2)]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''));
  $('torture').disabled = busy || !r.s.params.length;
  html('peeks', `Settings tried by hand: ${peeks}. Every try raises the bar for SURVIVED, because enough tries will always find something.`);
  html('log', r.t.slice(-40).reverse().map(x => `<div class="${cls(x.pnl)}"><span>${new Date(x.close * 1000).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><span>${x.side.toUpperCase()} ${cents(x.px)} @${x.i}m</span><span>${usd(x.pnl)}</span></div>`).join('') || 'No trades.');
  html('tortmsg', tort?.id === sel ? tort.msg : r.s.params.length ? 'Tries 60 random settings on the old data, picks the best, then shows how it did on data it never saw.' : 'Nothing to tune on this one.');
}
function botTable() {
  if (S.mode !== 'live') return html('bots', '<p>The live bots need real prices. Run the terminal with <b>node server.mjs</b> on your computer and they start by themselves.</p>');
  const r = L.STRATS.map(s => ({ s, ...B.record(s.id) })).sort((a, b) => b.pnl - a.pnl);
  html('bots', `<p>${B.running ? '🟢 trading in this tab. Keep it open.' : '👀 another tab is doing the trading.'} Since ${new Date(B.B.since).toLocaleString()}. Many bots only act in the first minute of a contract.</p><table><thead><tr><th>Bot</th><th>W–L</th><th>P&L</th><th>Holding now</th></tr></thead><tbody>${r.map(x => `<tr><td>${x.s.icon} ${x.s.name}</td><td>${x.wins}–${x.n - x.wins}</td><td class="${cls(x.pnl)}">${usd(x.pnl)}</td><td>${x.open ? `${x.open.side.toUpperCase()} @ ${cents(x.open.px)}` : '—'}</td></tr>`).join('')}</tbody></table>`);
}
async function torture() {
  const s = L.byId[sel]; if (busy || !s.params.length) return; busy = true; let out = [];
  for (let i = 0; i < 20; i++) { tort = { id: s.id, out, msg: `TORTURING… ${i * 3}/60` }; render(); await new Promise(r => setTimeout(r, 10)); out = out.concat(L.torture(data, s, as, 3, i === 0)); }
  out.sort((a, b) => b.train.z - a.train.z); busy = false; const w = out[0];
  tort = { id: s.id, out, msg: w ? `Best on old data: ${s.params.map(p => `${p.name} ${w.params[p.k]}`).join(', ')}. It made ${usd(w.train.pnl)} there and ${usd(w.hold.pnl)} on unseen data. <button id="loadwin">LOAD IT</button>` : 'No setting traded 30 times.' }; render();
}

/* ---- charts ---- */
const curve = t => { let e = 0; return t.map(x => [x.close, e += x.pnl]); };
function race(c, w, h) {
  if (!all.length) return wait(c, w, h, 'RUNNING EXPERIMENTS…'); const cs = all.map(r => r._c ||= curve(r.t)), v = cs.flatMap(a => a.length ? [Math.min(...a.map(p => p[1])), Math.max(...a.map(p => p[1]))] : []).concat(0), lo = Math.min(...v), hi = Math.max(...v), t0 = data[0].close, t1 = data.at(-1).close, X = t => (t - t0) / (t1 - t0) * (w - 62), Yv = y => 8 + (h - 30) * (hi - y) / (hi - lo || 1), sx = X(L.split(data));
  c.fillStyle = 'rgba(255,238,0,.13)'; c.fillRect(sx, 0, w - 62 - sx, h - 20); text(c, 'HOLDOUT', sx + 6, h - 28, Y, 17); line(c, [[0, Yv(0)], [w - 62, Yv(0)]], W, 2); text(c, '$0', w - 58, Yv(0) + 5, W, 16); text(c, usd(lo), w - 58, h - 26, R, 16);
  all.forEach((r, i) => { if (r.s.id !== sel) line(c, cs[i].filter((_, j) => j % 6 === 0).map(([t, y]) => [X(t), Yv(y)]), col(i), 1.5); }); const i = all.findIndex(r => r.s.id === sel); c.shadowColor = W; c.shadowBlur = 10; line(c, cs[i].map(([t, y]) => [X(t), Yv(y)]), W, 4); c.shadowBlur = 0; if (cs[i].length) { const [t, y] = cs[i].at(-1); text(c, all[i].s.icon, X(t) + 4, Yv(y) + 6, W, 24); } text(c, day(t0), 4, h - 5, W, 15); text(c, day(t1), w - 64, h - 5, W, 15, 'right');
}
function derby(c, w, h, t) {
  if (!all.length) return wait(c, w, h, 'SADDLING UP…'); const k = t ? Math.min(1, (t % 40) / 34) : 1, now = data[0].close + k * (data.at(-1).close - data[0].close), pos = all.map(r => { const a = r._c ||= curve(r.t); let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; a[m][0] <= now ? lo = m + 1 : hi = m; } return lo ? a[lo - 1][1] : 0; }), end = all.map(r => r.all.pnl), lo = Math.min(-1, ...end) * 1.12, hi = Math.max(1000, ...end) * 1.1, lh = (h - 22) / all.length, X = v => 26 + (w - 52) * (v - lo) / (hi - lo);
  all.forEach((r, i) => { c.fillStyle = hue(i * 137 % 360, i % 2 ? 17 : 12); c.fillRect(0, i * lh, w, lh); }); c.setLineDash([6, 5]); line(c, [[X(0), 0], [X(0), h - 20]], W, 3); c.setLineDash([]); all.forEach((r, i) => { const y = i * lh + lh * 0.75, x = X(pos[i]); text(c, r.s.name, x > w * 0.5 ? 5 : w - 5, y, hue(i * 137 % 360, 70), Math.min(15, lh * 0.8), x > w * 0.5 ? 'left' : 'right'); text(c, r.s.icon, x, y + 2 + (t ? Math.sin(t * 9 + i) * 2 : 0), W, Math.min(24, lh), 'center'); }); text(c, `${day(now)} · dashed line = where they started`, w / 2, h - 5, Y, 16, 'center');
}
function scatter(c, w, h) {
  if (tort?.id !== sel || !tort.out.length) return wait(c, w, h, 'PRESS THE TORTURE BUTTON'); const o = tort.out, mx = Math.max(...o.map(x => Math.abs(x.train.roi)), 0.01), my = Math.max(...o.map(x => Math.abs(x.hold.roi)), 0.01), X = v => w / 2 + v / mx * (w / 2 - 18), Yv = v => (h - 20) / 2 - v / my * ((h - 20) / 2 - 14); c.fillStyle = 'rgba(57,255,20,.15)'; c.fillRect(w / 2, 0, w / 2, (h - 20) / 2); line(c, [[w / 2, 0], [w / 2, h - 20]], '#fff8'); line(c, [[0, (h - 20) / 2], [w, (h - 20) / 2]], '#fff8');
  o.forEach((x, i) => { c.beginPath(); c.arc(X(x.train.roi), Yv(x.hold.roi), i ? 5 : 10, 0, 7); c.fillStyle = i ? hue(x.hold.roi > 0 ? 120 : 340, 55, 0.7) : Y; c.fill(); }); text(c, 'BEST', X(o[0].train.roi), Yv(o[0].hold.roi) - 13, Y, 18, 'center'); text(c, 'good on both', w - 6, 18, G, 16, 'right'); text(c, '→ return on old data · ↑ return on unseen data', w / 2, h - 5, W, 15, 'center');
}
function monte(c, w, h) {
  const r = cur(); if (!r?.t.length) return wait(c, w, h, 'NO TRADES'); const n = 300, K = 140; r._m ||= Array.from({ length: K }, () => { let e = 0; const a = [0]; for (let i = 1; i <= n; i++) { e += r.t[Math.floor(Math.random() * r.t.length)].pnl; if (i % 10 === 0) a.push(e); } return a; }); const e = r._m.map(a => a.at(-1)).sort((a, b) => a - b), all2 = r._m.flat(), lo = Math.min(...all2), hi = Math.max(...all2), Yv = v => 24 + (h - 48) * (hi - v) / (hi - lo || 1);
  r._m.forEach((a, i) => line(c, a.map((v, j) => [j / (a.length - 1) * (w - 60), Yv(v)]), hue(i * 137 % 360, 60, 0.4), 1)); line(c, [[0, Yv(0)], [w - 60, Yv(0)]], W, 3); [e[Math.floor(K * 0.95)], e[K >> 1], e[Math.floor(K * 0.05)]].forEach(v => text(c, usd(v), w - 4, Yv(v) + 5, v >= 0 ? G : R, 16, 'right')); text(c, `${pct(e.filter(v => v < 0).length / K, 0)} OF FUTURES LOSE MONEY`, w / 2, 18, Y, 20, 'center'); text(c, 'its own past trades reshuffled, 300 at a time', w / 2, h - 5, W, 15, 'center');
}
function calib(c, w, h) {
  if (!data) return wait(c, w, h); const b = L.calibration(data, cal), z = Math.min(w - 50, h - 50), ox = (w - z) / 2, oy = 6, X = p => ox + p * z, Yv = p => oy + (1 - p) * z; c.fillStyle = '#1a0030'; c.fillRect(ox, oy, z, z); c.setLineDash([6, 5]); line(c, [[X(0), Yv(0)], [X(1), Yv(1)]], W, 2); c.setLineDash([]); b.forEach((k, i) => { const e = 1.96 * Math.sqrt(k.p * (1 - k.p) / k.n), odd = Math.abs(k.w - k.p) > e; line(c, [[X(k.p), Yv(Math.min(1, k.w + e))], [X(k.p), Yv(Math.max(0, k.w - e))]], hue(i * 18, 60), 3); c.beginPath(); c.arc(X(k.p), Yv(k.w), 4 + Math.sqrt(k.n) / 5, 0, 7); c.fillStyle = hue(i * 18, 55, 0.85); c.fill(); if (odd) { c.strokeStyle = W; c.lineWidth = 3; c.stroke(); } });
  text(c, `minute ${cal}: → YES price · ↑ how often YES won`, w / 2, h - 24, W, 16, 'center'); text(c, 'on the line = priced right · white ring = outside 95% range', w / 2, h - 7, Y, 14, 'center');
}
function hours(c, w, h) {
  const r = cur(); if (!r) return wait(c, w, h); const b = Array(24).fill(0); r.t.forEach(x => b[new Date(x.close * 1000 - 1000).getHours()] += x.pnl); const mx = Math.max(1, ...b.map(Math.abs)), bw = w / 24, mid = (h - 40) / 2 + 4; b.forEach((v, i) => { c.fillStyle = v >= 0 ? hue(90 + i * 3, 50) : hue(340 - i * 3, 50); const y = v / mx * (mid - 10); c.fillRect(i * bw + 1, Math.min(mid, mid - y), bw - 2, Math.abs(y)); if (i % 3 === 0) text(c, i, (i + 0.5) * bw, h - 22, Y, 15, 'center'); }); line(c, [[0, mid], [w, mid]], W, 2); text(c, 'P&L by your local hour. The best one is luck.', w / 2, h - 5, W, 15, 'center');
}

/* ---- wiring ---- */
export async function open() {
  if (opened) return; opened = true; drawAssume(); desk.open(); arena.open(); closer.open(); xrp.open();
  for (const [id, fps, f] of [['race', 2, race], ['derby', 20, derby], ['scatter', 4, scatter], ['monte', 1, monte], ['calib', 2, calib], ['hours', 1, hours]]) panel(id, fps, f);
  $('assume').addEventListener('input', e => { as[e.target.id.slice(3)] = +e.target.value; const a = document.activeElement?.id; drawAssume(); $(a)?.focus(); tort = null; later(); });
  $('params').addEventListener('input', e => { set[sel] = { ...params(L.byId[sel]), [e.target.id.slice(2)]: +e.target.value }; const b = e.target.parentElement.querySelector('b'); b.textContent = e.target.value; later(sel); });
  $('params').addEventListener('change', () => { peeks++; later(sel); });
  $('board').addEventListener('click', e => { const s = e.target.dataset.s; if (s) { sel = s; drawParams(); render(); } });
  $('torture').addEventListener('click', torture);
  $('tortmsg').addEventListener('click', e => { if (e.target.id === 'loadwin') { set[sel] = tort.out[0].params; peeks++; drawParams(); run(sel); } });
  $('defaults').addEventListener('click', () => { delete set[sel]; drawParams(); run(sel); });
  $('deploy').addEventListener('click', () => { if (S.mode !== 'live') return $('deploymsg').textContent = 'Bots only run on live prices.'; B.deploy(sel, params(L.byId[sel])); $('deploymsg').textContent = 'Deployed. Its live record starts over.'; botTable(); });
  $('cal').addEventListener('input', e => { cal = +e.target.value; });
  try { const r = await fetch('history.json'); if (!r.ok) throw new Error(r.status); const j = await r.json(); $('labhead').textContent = 'REPLAYING EVERY BAD DECISION…'; await new Promise(r => setTimeout(r, 30)); data = L.prepare(j); }
  catch (e) { opened = false; $('labhead').textContent = `Could not load the history file (${e.message}).`; return; }
  drawParams(); run(); botTable(); setInterval(botTable, 2000);
}
