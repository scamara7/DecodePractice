// Shows the results of lab/xrp.mjs.
import { panel, text, line, wait } from './draw.js';
const $ = id => document.getElementById(id), G = '#39ff14', R = '#ff0a3c', Y = '#ffee00', W = '#fff', pct = (x, d = 1) => (x * 100).toFixed(d) + '%', usd = x => '$' + Math.round(x).toLocaleString('en-US'), day = s => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
let D = null, err = '';
function chart(c, w, h) {
  if (!D) return err ? text(c, err, w / 2, h / 2, W, 18, 'center') : wait(c, w, h);
  const S = [['champion', '#00e5ff', 'old champion'], ['trained', Y, 'retrained']].filter(([k]) => D[k]), top = Math.max(2000, ...S.flatMap(([k]) => D[k].real)) * 1.1, n = Math.max(...S.map(([k]) => D[k].real.length)) - 1, x1 = w - 70, X = i => 8 + i / n * (x1 - 8), V = v => h - 70 - v / top * (h - 120);
  for (const v of [0, top / 2.2, top / 1.1]) { line(c, [[8, V(v)], [x1, V(v)]], '#444', 1); text(c, usd(v), w - 4, V(v) + 5, W, 15, 'right'); }
  c.setLineDash([8, 6]); line(c, [[8, V(1400)], [x1, V(1400)]], W, 2); c.setLineDash([]); text(c, 'start $1,400', 12, V(1400) - 6, W, 15);
  S.forEach(([k, col, name], i) => { line(c, D[k].real.map((v, j) => [X(j), V(v)]), col, 4); text(c, `● ${name}: ${usd(D[k].real.at(-1))}`, 10, 24 + i * 24, col, 20); });
  text(c, `played once, in order, ${day(D.from)} to ${day(D.to)}`, w / 2, h - 34, W, 16, 'center'); text(c, 'data no training ever read', w / 2, h - 12, Y, 16, 'center');
}
function render() {
  const S = [['Old champion', D.champion], ['Retrained', D.trained]].filter(x => x[1]), ok = S.some(([, x]) => x.roi > 0 && x.z > 1.96), t = D.trained || D.champion, w = D.walk?.res, row = (n, r) => `<tr><td>${n}</td><td>${r.n.toLocaleString()}</td><td>${pct(r.win)}</td><td>${(r.avg * 100).toFixed(1)}¢</td><td class="${r.roi > 0 ? 'up' : 'dn'}">${pct(r.roi)}</td><td>${r.z.toFixed(1)}</td></tr>`, head = a => `<thead><tr><th>${a}</th><th>Trades</th><th>Won</th><th>Paid</th><th>Return</th><th>z</th></tr></thead>`;
  $('xrpr').innerHTML = `<h3 class="${ok ? 'up' : 'dn'}">${ok ? 'XRP PASSED' : 'XRP NOT PROVEN'}</h3><table class="board">${head('Sealed exam')}<tbody>${S.map(([n, x]) => row(n, x)).join('')}</tbody></table>${w ? `<table class="board">${head('Walk-forward')}<tbody>${[['Chase $30k', w.goal], ['Steady profit', w.steady], ['Chase, scrambled', w.goalScrambled], ['Steady, scrambled', w.steadyScrambled]].map(([n, x]) => row(n, x)).join('')}</tbody></table>` : ''}<p>${t.model.rules.map((r, i) => `${i ? '<b>OR</b> buy' : 'Buy'} XRP when ${r.map(q => `<mark>${q}</mark>`).join(' and ')}`).join('<br>')}</p><p>${t.model.side}, ${t.model.order}, ${pct(t.model.size, 0)} per bet.${D.tried ? ` Best of ${D.tried.toLocaleString()} tried.` : ''}</p>`;
}
export async function open() { panel('xrpc', 1, chart); try { const r = await fetch('xrp.json'); if (!r.ok) throw new Error(r.status); D = await r.json(); render(); } catch { err = 'No results yet. Run node lab/xrp.mjs exam.'; $('xrpr').textContent = err; } }
