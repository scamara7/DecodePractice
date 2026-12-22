// Shows the results of lab/closer.mjs: buy the leader late, unless the price just moved.
import { panel, text, line, wait } from './draw.js';
const $ = id => document.getElementById(id), G = '#39ff14', R = '#ff0a3c', Y = '#ffee00', W = '#fff', pct = (x, d = 1) => (x * 100).toFixed(d) + '%', usd = x => '$' + Math.round(x).toLocaleString('en-US'), day = s => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
let D = null, err = '';
function stay(c, w, h) {
  if (!D) return err ? text(c, err, w / 2, h / 2, W, 18, 'center') : wait(c, w, h);
  const L = D.examLead, x0 = 54, x1 = w - 16, y0 = 40, y1 = h - 92, X = l => x0 + (14 - l) / 13 * (x1 - x0), V = v => y1 - (v - 0.55) / 0.4 * (y1 - y0);
  c.fillStyle = '#3a2f00'; c.fillRect(X(5), y0, X(3) - X(5), y1 - y0); text(c, 'YOUR WINDOW', (X(5) + X(3)) / 2, y0 + 20, Y, 17, 'center');
  for (const v of [0.6, 0.7, 0.8, 0.9]) { line(c, [[x0, V(v)], [x1, V(v)]], '#444', 1); text(c, pct(v, 0), x0 - 6, V(v) + 5, W, 15, 'right'); }
  line(c, L.map(r => [X(r.left), V(r.paid)]), R, 4); line(c, L.map(r => [X(r.left), V(r.win)]), G, 4);
  for (const r of L) { c.fillStyle = G; c.beginPath(); c.arc(X(r.left), V(r.win), 5, 0, 7); c.fill(); if (r.left % 2) text(c, r.left, X(r.left), y1 + 20, W, 16, 'center'); }
  text(c, 'minutes left', (x0 + x1) / 2, y1 + 40, W, 16, 'center'); text(c, '● leader wins', x0 + 8, y0 - 14, G, 18); text(c, '● price you pay', x1, y0 - 14, R, 18, 'right');
  const r = L.find(q => q.left === 3); text(c, `3 min left: wins ${pct(r.win)}, costs ${(r.paid * 100).toFixed(1)}¢`, w / 2, h - 28, Y, w < 420 ? 16 : 22, 'center'); text(c, `after fees: ${(r.edge * 100).toFixed(2)}¢ per $1 contract`, w / 2, h - 6, r.edge > 0 ? G : R, 16, 'center');
}
function render() {
  const p = D.params, e = D.exam, [mk, lim] = D.examPlain, ok = e.roi > 0 && e.z > 1.65, row = (n, r) => `<tr><td>${n}</td><td>${r.n.toLocaleString()}</td><td>${pct(r.win)}</td><td>${(r.avg * 100).toFixed(1)}¢</td><td class="${r.roi > 0 ? 'up' : 'dn'}">${pct(r.roi, 2)}</td><td>${r.z.toFixed(1)}</td></tr>`;
  $('closer').innerHTML = `<h3 class="${ok ? 'up' : 'dn'}">${ok ? 'PASSED OCTOBER' : 'FAILED OCTOBER'}</h3><p>Exam: ${day(D.from)} to ${day(D.to)}, ${D.contracts.toLocaleString()} contracts, settings locked before it ran.</p><div class="scrollx"><table class="board"><thead><tr><th>Rule</th><th>Trades</th><th>Won</th><th>Paid</th><th>Return</th><th>z</th></tr></thead><tbody>${row('Yours, market', mk)}${row('Yours, limit', lim)}${row('Tuned, practice', D.practice)}${D.second ? row('Tuned, Oct 24–Nov 1', D.first) + row('Tuned, Oct 3–23', D.second) : ''}${row(D.second ? 'Tuned, both exams' : 'Tuned, exam', e)}</tbody></table></div><dl>${[['Tuned rule', `${p.a === p.b ? p.a : p.a + ' to ' + p.b} min left`], ['Early only if moved', p.m ? p.m + '¢ in 3 min' : 'never'], ['Price range', `${p.c}¢ to ${p.d}¢`], ['Order', D.maker ? 'limit at the bid' : 'market'], ['Settings tried', D.tried.toLocaleString()], [`$1,400 to $30k, betting ${pct(D.size, 0)}`, pct(e.hit)], ['Typical end', usd(e.median)], ['Went broke', pct(e.bust)]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
}
export async function open() {
  panel('stay', 1, stay); try { const r = await fetch('closer.json'); if (!r.ok) throw new Error(r.status); D = await r.json(); render(); } catch { err = 'No results yet. Run node lab/closer.mjs exam.'; $('closer').textContent = err; }
}
