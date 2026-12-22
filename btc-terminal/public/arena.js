// Shows the results of lab/arena.mjs: 131,072 strategies per market, cut by half until one is left.
import { panel, text, line, hue, wait } from './draw.js';
const $ = id => document.getElementById(id), G = '#39ff14', R = '#ff0a3c', Y = '#ffee00', W = '#fff', pct = (x, d = 1) => (x * 100).toFixed(d) + '%', usd = x => '$' + Math.round(x).toLocaleString('en-US'), day = s => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
let A = null, sel = 'ALL', mode = 'late'; const sets = {}, MODES = [['late', 'LAST MINUTES ONLY'], ['any', 'ANY TIME']];
const real = e => A.events.find(x => x.event === e && !x.scrambled), twin = e => A.events.find(x => x.event === e && x.scrambled), name = e => e === 'ALL' ? 'ALL COINS' : e;
// Proven = beats the no-edge ceiling, beats its twin, and the edge is significant after counting every tournament.
export const passed = (x, t, n) => x.exam.hit > 0.0467 && x.exam.hit > t.exam.hit && x.exam.roi > 0 && x.exam.z > (n > 5 ? 2.6 : 2.3);
const trained = x => Math.max(...x.rounds.filter(r => !r.judge && r.paths >= 256).map(r => r.best), 0);
function render() {
  const x = real(sel), t = twin(sel), names = [...new Set(A.events.map(e => e.event))], won = names.filter(n => passed(real(n), twin(n), names.length)), m = x.model, e = x.exam;
  $('arhead').innerHTML = `<b class="${won.length ? 'up' : 'dn'}">${won.length ? `${won.map(name).join(', ')} PASSED THE EXAM` : 'EVERY CHAMPION FAILED THE EXAM'}</b><span>${A.size.toLocaleString()} strategies per tournament, ${names.length} tournaments, ${A.contracts.toLocaleString()} real contracts. Goal: ${usd(A.start)} to ${usd(A.goal)}. Exam: ${day(A.exam)} to ${day(A.to)}, never used to choose anything.${A.late ? ' Entries only with 5 to 3 minutes left, or earlier after a big move.' : ''}</span>`;
  $('armode').innerHTML = MODES.filter(([k]) => sets[k]).map(([k, n]) => `<button data-am="${k}" aria-pressed="${k === mode}">${n}</button>`).join('');
  $('arpick').innerHTML = names.map(n => `<button data-ar="${n}" aria-pressed="${n === sel}">${name(n)}</button>`).join('');
  $('arwin').innerHTML = `<h3>${name(sel)} CHAMPION</h3>${m.rules.map((r, i) => `<p>${i ? '<b>OR</b> buy' : 'Buy'} when ${r.map(q => `<mark>${q}</mark>`).join(' and ')}</p>`).join('')}<dl>${[['Side', m.side], ['Order', m.order], ['Bet size', pct(m.size, 0) + ' of bankroll'], ['Coins', m.coins.join(' ')], ['Exam: reached $30k', pct(e.hit)], ['Exam: typical end', usd(e.median)], ['Exam: went broke', pct(e.bust)], ['Played once, in order', usd(e.real.at(-1))], ['Won / needed', `${pct(e.win)} / ${pct(e.win / (1 + e.roi || 1))}`]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  $('arboard').innerHTML = names.map(n => { const x = real(n), e = x.exam; return `<tr class="${n === sel ? 'at' : ''}"><td><button data-ar="${n}" aria-pressed="${n === sel}">${passed(x, twin(n), names.length) ? '👑' : '💀'} ${name(n)}</button></td><td>${pct(trained(x))}</td><td class="${e.hit > 0.0467 ? 'up' : 'dn'}">${pct(e.hit)}</td><td>${pct(twin(n).exam.hit)}</td><td class="${e.median >= A.start ? 'up' : 'dn'}">${usd(e.median)}</td><td>${pct(e.bust)}</td><td>${e.n.toLocaleString()}</td><td class="${e.roi >= 0 ? 'up' : 'dn'}">${pct(e.roi)}</td><td>${e.z.toFixed(2)}</td></tr>`; }).join('');
}
function cull(c, w, h, t) {
  if (!A) return wait(c, w, h); const r = real(sel).rounds, rh = (h - 46) / (r.length + 1), k = t ? Math.min(r.length, Math.floor((t % 14) * 2)) : r.length;
  text(c, 'ALIVE', 6, 16, Y, 17); text(c, 'bankrolls each', w * 0.5, 16, Y, 17, 'center'); text(c, 'best hits $30k', w - 6, 16, Y, 17, 'right');
  [...r, { n: 1, end: 1 }].forEach((q, i) => { const y = 24 + i * rh, on = i <= k, b = Math.log2(q.n * 2) / 18 * w; c.globalAlpha = on ? 1 : 0.2; c.fillStyle = q.judge ? hue(45, 38) : hue(i * 20 + 280, 36); c.fillRect(0, y, b, rh - 2); const s = Math.min(18, rh * 0.8), ty = y + rh * 0.7; text(c, (q.end ? '👑 ' : '') + q.n.toLocaleString(), 6, ty, W, s); if (!q.end) { text(c, q.paths.toLocaleString(), w * 0.5, ty, W, s, 'center'); text(c, pct(q.best, 0), w - 6, ty, q.best > 0.0467 ? G : R, s, 'right'); } }); c.globalAlpha = 1; text(c, 'gold rounds: judged on data they had not evolved on', w / 2, h - 6, Y, 15, 'center');
}
function fan(c, w, h) {
  if (!A) return wait(c, w, h); const x = real(sel), f = x.fan, L = v => Math.log(Math.max(20, v)), lo = L(20), hi = L(40000), X = d => d / (f[0].length - 1) * (w - 66), Yv = v => 10 + (h - 60) * (hi - L(v)) / (hi - lo), band = (a, b, col) => { c.beginPath(); f[a].forEach((v, d) => c[d ? 'lineTo' : 'moveTo'](X(d), Yv(v))); [...f[b]].reverse().forEach((v, d) => c.lineTo(X(f[b].length - 1 - d), Yv(v))); c.fillStyle = col; c.fill(); };
  band(0, 4, hue(290, 45, 0.45)); band(1, 3, hue(190, 50, 0.55)); line(c, f[2].map((v, d) => [X(d), Yv(v)]), Y, 4); [[A.goal, G, 'GOAL $30k'], [A.start, W, '$1,400']].forEach(([v, col, s]) => { c.setLineDash([8, 6]); line(c, [[0, Yv(v)], [w - 66, Yv(v)]], col, 2); c.setLineDash([]); text(c, s, w - 4, Yv(v) - 5, col, 15, 'right'); }); [100].forEach(v => text(c, usd(v), w - 4, Yv(v) + 5, W, 15, 'right'));
  text(c, `${pct(x.exam.hit)} REACHED $30k`, w / 2, h - 30, x.exam.hit > 0.0467 ? G : R, 24, 'center'); text(c, 'sealed days, reshuffled · yellow = typical · bands 50% and 90%', w / 2, h - 7, W, 14, 'center');
}
export async function open() {
  panel('cull', 8, cull); panel('arfan', 1, fan); addEventListener('click', e => { const n = e.target.dataset?.ar; if (n && A) { sel = n; render(); } });
  addEventListener('click', e => { const m = e.target.dataset?.am; if (m && sets[m]) { mode = m; A = sets[m]; render(); } });
  await Promise.all([['late', 'arena-late.json'], ['any', 'arena.json']].map(async ([k, f]) => { try { const r = await fetch(f); if (r.ok) sets[k] = await r.json(); } catch { /* shown below */ } }));
  mode = sets.late ? 'late' : 'any'; A = sets[mode] || null; if (A) render(); else $('arhead').textContent = 'No tournament results. Run node lab/arena.mjs.';
}
