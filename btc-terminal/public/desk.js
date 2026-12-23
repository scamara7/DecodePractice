// THE DESK: results of lab/quant/exam.py (goal.json) and, when the server runs, the live paper account trading the same model.
import { panel, text, line, wait } from './draw.js';
const $ = id => document.getElementById(id), G = '#39ff14', R = '#ff6a86', Y = '#ffee00', W = '#fff', C = '#00e5ff', usd = (x, d = 0) => (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), num = x => Math.round(x).toLocaleString('en-US'), sign = (x, d = 1) => (x > 0 ? '+' : '') + x.toFixed(d), cls = x => x > 0 ? 'up' : x < 0 ? 'dn' : '', name = m => new Date(m + '-15').toLocaleDateString('en-US', { month: 'short' });
let D = null, L = null, err = '', live = 'Runs when you start the server: node server.mjs';

// Every month starts again from $25,000; the bar is where it ended.
function months(c, w, h) {
  if (!D) return err ? text(c, err, w / 2, h / 2, W, 18, 'center') : wait(c, w, h);
  const M = D.months, top = Math.max(3, ...M.map(m => m.mult)) * 1.12, x0 = 46, x1 = w - 12, y0 = 44, y1 = h - 66, X = i => x0 + (i + .5) * (x1 - x0) / M.length, V = v => y1 - v / top * (y1 - y0), bw = Math.min(64, (x1 - x0) / M.length * .62);
  for (let v = 1; v < top; v++) { line(c, [[x0, V(v)], [x1, V(v)]], '#443355', 1); text(c, v + 'x', x0 - 8, V(v) + 5, W, 16, 'right'); }
  M.forEach((m, i) => { const y = V(m.mult), x = X(i) - bw / 2; c.fillStyle = m.practice ? '#8a7f99' : m.mult >= 1 ? C : R; c.beginPath(); c.roundRect(x, Math.min(y, y1 - 2), bw, Math.max(2, y1 - y), [4, 4, 0, 0]); c.fill(); text(c, m.mult.toFixed(1) + 'x', X(i), y - 8, W, w < 420 ? 17 : 21, 'center'); text(c, name(m.month), X(i), y1 + 20, W, 17, 'center'); text(c, `-${Math.round(m.fall * 100)}%`, X(i), y1 + 38, '#c9b8dd', 15, 'center'); });
  c.setLineDash([9, 6]); line(c, [[x0, V(2)], [x1, V(2)]], Y, 2.5); c.setLineDash([]); text(c, 'dashed: doubled', x1, 24, Y, w < 420 ? 15 : 17, 'right');
  text(c, '$25,000 each month, times', 8, 24, W, w < 420 ? 15 : 19); text(c, 'below each month: worst fall', x0, h - 8, '#c9b8dd', 15); if (M.some(m => m.practice)) text(c, 'grey: practice month', x1, h - 8, '#c9b8dd', 15, 'right');
}
function money(c, w, h) {
  const v = L?.curve; if (!v || v.length < 2) return text(c, L ? 'NO SETTLED TRADES YET' : 'PAPER DESK IS OFF', w / 2, h / 2, Y, 20, 'center');
  const a = v.map(p => p[1]).concat(L.start), lo = Math.min(...a), hi = Math.max(...a), s = Math.max(hi - lo, 50), X = t => 8 + (t - v[0][0]) / Math.max(1, v.at(-1)[0] - v[0][0]) * (w - 84), V = x => h - 14 - (x - lo) / s * (h - 34);
  c.setLineDash([6, 5]); line(c, [[8, V(L.start)], [w - 76, V(L.start)]], W, 1.5); c.setLineDash([]); line(c, v.map(p => [X(p[0]), V(p[1])]), L.cash >= L.start ? G : R, 3); text(c, usd(v.at(-1)[1]), w - 4, V(v.at(-1)[1]) + 5, W, 18, 'right'); text(c, 'paper account', 10, 16, W, 16);
}
function results() {
  const g = D.goal, e = D.exam, met = g.doubled / g.of >= .75 && g.mean >= 2.5 && g.fall <= .4, tile = (a, b, c, ok) => `<div class="tile"><small>${a}</small><b class="${ok ? 'up' : 'dn'}">${b}</b><small>${c}</small></div>`, y = D.sizes.find(s => s.size === D.rule.size).year;
  $('deskhead').innerHTML = `<b class="${e.pass ? 'up' : 'dn'}">${e.pass ? met ? 'GOAL MET, ON PAPER' : 'MAKES MONEY, MISSES THE GOAL' : 'FAILED THE EXAM'}</b><span>April to September 2026, replayed order by order against every real trade. The model only ever saw earlier days. Each month starts again at $25,000.</span>`;
  $('desktiles').innerHTML = tile('Months doubled', `${g.doubled} of ${g.of}`, 'you wanted 9 of 12', g.doubled / g.of >= .75) + tile('Average month', g.mean.toFixed(1) + 'x', 'you wanted 2.5x', g.mean >= 2.5) + tile('Worst fall', Math.round(g.fall * 100) + '%', 'you allowed 40%', g.fall <= .4) + tile('Profit per contract', sign(e.cents) + '¢', `${num(e.n)} trades on unseen days`, e.pass);
  const table = (h, rows) => `<table class="board"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  $('deskmonths').innerHTML = table(['Month', 'Trades', 'Per contract', 'Days up', '$25,000 became', 'Worst fall'], D.months.map(m => `<tr><td>${name(m.month)}${m.practice ? ' (practice)' : ''}</td><td>${num(m.n)}</td><td class="${cls(m.cents)}">${sign(m.cents)}¢</td><td>${Math.round(m.up)}%</td><td class="${cls(m.mult - 1)}">${usd(m.mult * 25000)}</td><td>${Math.round(m.fall * 100)}%</td></tr>`))
    + table(['Order size', 'Doubled', 'Average month', 'Worst fall'], D.sizes.map(s => `<tr><td>${s.size}${s.size === D.rule.size ? ' (used)' : ''}</td><td>${s.doubled} of ${s.of}</td><td>${s.mean.toFixed(1)}x</td><td>${Math.round(s.fall * 100)}%</td></tr>`))
    + table(['What if', 'Trades a day', 'Per contract', 'z'], [`<tr><td>As tested</td><td>${num(e.n / e.days)}</td><td class="${cls(e.cents)}">${sign(e.cents)}¢</td><td>${e.z.toFixed(1)}</td></tr>`, ...D.stress.concat(D.placebo ? { ...D.placebo, name: 'Shuffled opinions, should lose' } : []).map(s => `<tr><td>${s.name}</td><td>${num(s.n / s.days)}</td><td class="${cls(s.cents)}">${sign(s.cents)}¢</td><td>${s.z.toFixed(1)}</td></tr>`)])
    + (D.calibration ? table(['Model said', 'Trades', 'Really made'], D.calibration.said.map((b, i, A) => `<tr><td>${i < A.length - 1 ? `${b.least} to ${A[i + 1].least}¢ a contract` : `more than ${b.least}¢`}</td><td>${num(b.n)}</td><td class="${cls(b.got)}">${sign(b.got)}¢</td></tr>`)) : '')
    + `<p class="note">z above 2 is unlikely to be luck. "What if" uses only days nobody had looked at. Drawing random days from those, a year would double ${y.doubled.toFixed(0)} of 12 months.</p>`;
}
function taught(T) { $('taught').innerHTML = `<table class="board"><thead><tr><th>Rule</th><th>Trades</th><th>Won</th><th>Paid</th><th>Return</th></tr></thead><tbody>${T.rules.map(r => `<tr><td>${r.rule}</td><td>${num(r.trades)}</td><td>${r.win.toFixed(0)}%</td><td>${r.price.toFixed(0)}¢</td><td class="${cls(r.ret)}">${sign(r.ret)}%</td></tr>`).join('')}</tbody></table>`; }
function desk() {
  if (!L) { $('desklive').textContent = live; return; } const p = x => x == null ? '' : (x * 100).toFixed(x < .1 || x > .9 ? 1 : 0) + '¢', roi = L.staked ? (L.cash - L.start) / L.staked * 100 : 0;
  $('desklive').innerHTML = `<p>${L.status}. Up to ${num(L.size || 0)} contracts an order.</p><dl><dt>Paper money</dt><dd class="${cls(L.cash - L.start)}">${usd(L.cash, 2)}</dd><dt>Settled trades</dt><dd>${num(L.count)}, ${L.count ? Math.round(L.won / L.count * 100) : 0}% won, ${sign(roi)}%</dd></dl><table class="board"><thead><tr><th>Coin</th><th>YES price</th><th>Model</th><th>Order</th><th>Bought</th></tr></thead><tbody>${L.coins.map(c => `<tr><td>${c.coin}</td><td>${p(c.bid)}</td><td>${c.yes ? p(c.yes) : ''}</td><td>${c.side >= 0 && c.side != null ? `${c.side ? 'NO' : 'YES'} ${p(c.price)}` : ''}</td><td>${c.got > 0 ? `${num(c.got)} ${c.held ? 'NO' : 'YES'} ${p(c.paid / c.got)}` : ''}</td></tr>`).join('')}</tbody></table>${L.trades.length ? `<h3>Last trades</h3>${L.trades.slice(0, 12).map(t => `<div class="row"><span>${t.coin} ${t.side ? 'NO' : 'YES'} ${p(t.paid / t.n)}</span><b class="${cls(t.pnl)}">${usd(t.pnl, 2)}</b></div>`).join('')}` : ''}`;
}
async function poll() { try { const r = await fetch('api/desk'); if (!r.ok) throw 0; const j = await r.json(); L = j.status ? j : null; if (j.off) live = j.off; } catch { L = null; } desk(); }
export async function open() {
  panel('deskmon', 2, months); panel('deskcash', 2, money);
  fetch('goal.json').then(r => r.ok ? r.json() : Promise.reject()).then(j => { D = j; results(); }).catch(() => { err = 'No results yet. Run lab/quant/exam.py.'; $('deskhead').textContent = err; });
  fetch('taught.json').then(r => r.ok ? r.json() : Promise.reject()).then(taught).catch(() => { $('taught').textContent = 'No results yet. Run lab/quant/taught.py.'; });
  await poll(); setInterval(() => { if (!document.hidden && !$('lab').hidden) poll(); }, 3000);
}
