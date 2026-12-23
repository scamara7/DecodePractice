// $250 TO $10,000: how likely and how fast (lab/quant/race.py, "race" in goal.json), and the paper accounts that are trying it right now (race.mjs).
import { text, line, wait } from './draw.js';
const W = '#fff', DIM = '#c9b8dd', LOOK = { week: ['One-week shot', '#ff6a86'], fast: ['Fast', '#ffee00'], safe: ['Safe', '#00e5ff'] }, usd = (x, d = 0) => '$' + x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), pct = x => x > 0 && x < .005 ? '&lt;1%' : Math.round(x * 100) + '%', long = d => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), day = (d, n = 0) => new Date(Date.parse(d + 'T12:00') + n * 864e5);
const table = (h, rows) => `<table class="board"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`, row = c => `<tr>${c.map(x => `<td>${x}</td>`).join('')}</tr>`, mark = g => `<i style="color:${LOOK[g][1]}">■</i> ${LOOK[g][0]}`;

// The accounts on a scale where every step up is the same multiple: one try of seven days starting on every day, and the two patient accounts from the first day on.
export function climb(c, w, h, R, err) {
  if (!R) return err ? text(c, err, w / 2, h / 2, W, 18, 'center') : wait(c, w, h);
  const small = w < 480, n = R.days, lo = 5, hi = R.rule.goal * 1.25, x0 = small ? 52 : 70, x1 = w - 12, y0 = 40, y1 = h - 58, X = d => x0 + d / n * (x1 - x0), V = v => y1 - (Math.log(Math.max(v, lo)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) * (y1 - y0), G = Object.fromEntries(R.gears.map(g => [g.name, g]));
  for (const v of [10, 50, 250, 1000, 5000]) { line(c, [[x0, V(v)], [x1, V(v)]], '#443355', 1); text(c, usd(v), x0 - 6, V(v) + 5, W, small ? 13 : 16, 'right'); }
  c.setLineDash([9, 6]); line(c, [[x0, V(R.rule.goal)], [x1, V(R.rule.goal)]], '#39ff14', 2.5); c.setLineDash([]); text(c, usd(R.rule.goal), x0 - 6, V(R.rule.goal) + 5, W, small ? 13 : 16, 'right');
  c.globalAlpha = .55; G.week.tries.forEach((p, i) => { const k = p.findIndex(v => v >= R.rule.goal), q = k < 0 ? p : p.slice(0, k + 1); line(c, q.map((v, j) => [X(i + j), V(v)]), LOOK.week[1], 1.5); }); c.globalAlpha = 1;
  G.week.tries.forEach((p, i) => { const k = p.findIndex(v => v >= R.rule.goal); if (k < 0) return; c.fillStyle = LOOK.week[1]; c.beginPath(); c.arc(X(i + k), V(R.rule.goal), 5, 0, 7); c.fill(); });
  for (const g of ['safe', 'fast']) { const p = G[g].path, k = p.findIndex(v => v >= R.rule.goal), q = k < 0 ? p : p.slice(0, k + 1); line(c, q.map((v, j) => [X(j), V(v)]), '#0a0012', 7); line(c, q.map((v, j) => [X(j), V(v)]), LOOK[g][1], 3.5); if (k >= 0) { c.fillStyle = LOOK[g][1]; c.beginPath(); c.arc(X(k), V(R.rule.goal), 7, 0, 7); c.fill(); } }
  const f = d => day(R.rule.first, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); [0, Math.round(n / 2), n - 1].forEach((d, i) => text(c, f(d), X(d), y1 + 20, W, small ? 13 : 16, ['left', 'center', 'right'][i]));
  let x = x0; for (const [g, s] of [['week', small ? `a shot a day: ${G.week.weeks.hit} of ${G.week.weeks.of} got there` : `one-week shot, one a day: ${G.week.weeks.hit} of ${G.week.weeks.of} got there`], ['fast', 'fast'], ['safe', 'safe']]) { const z = small ? 13 : 16; c.fillStyle = LOOK[g][1]; c.fillRect(x, h - 26, 12, 12); text(c, s, x + 17, h - 15, W, z); c.font = `${z}px VT323, monospace`; x += 17 + s.length * z * .46 + 16; }
  text(c, small ? '$250 since ' + f(0) : `$250 on the real days since ${long(day(R.rule.first))}`, 8, 22, W, small ? 14 : 19);
}
const time = d => d == null ? 'never' : d < 21 ? `${Math.round(d)} days` : `${Math.round(d / 7)} weeks`;
export function odds(R) {
  const G = Object.fromEntries(R.gears.map(g => [g.name, g])), w = G.week, P = (g, d) => pct(g.by[d]);
  return `<p class="arhead"><b>1 IN ${Math.round(1 / w.usual.by[7])} IN A WEEK. ${P(G.fast.usual, 56)} IN 8 WEEKS.</b><span>Simulated chance that ${usd(R.rule.start)} becomes ${usd(R.rule.goal)}. A fair bet gets there 1 time in ${R.rule.goal / R.rule.start}. Paper money only.</span></p>`
    + table(['Speed', '1 week', '4 weeks', '8 weeks', '13 weeks', 'Typical'], R.gears.map(g => row([mark(g.name), P(g.usual, 7), ...(g.name === 'week' ? ['', '', '', ''] : [P(g.usual, 28), P(g.usual, 56), P(g.usual, 91), time(g.usual.middle)])])))
    + `<p class="note">The shot bets by a formula for goals with a deadline: about ${Math.round(w.first)} times as much of its money as the desk at the start, more the less time is left, less near the goal. It is all or nothing: ${pct(w.usual.week.out)} end under ${usd(R.rule.start / 10)}, the average one at ${usd(Math.round(w.usual.week.mean))}. With two weeks ${pct(w.longer[14])} would get there, with four ${pct(w.longer[28])}. Fast bets ${G.fast.bets} times as much as the desk and safe the same. Both play on until they are there: ${pct(G.fast.usual.out)} of the fast accounts fall under ${usd(R.rule.start / 10)} on the way, and ${G.safe.usual.out < .005 ? 'almost none' : pct(G.safe.usual.out)} of the safe ones.</p>`
    + `<p class="note">${R.days} days, ${long(day(R.rule.first))} to ${long(day(R.rule.last))}, tell the chances only roughly. Each could be anything in these ranges: the shot ${pct(w.sure[0])} to ${pct(w.sure[1])}, fast in 8 weeks ${pct(G.fast.sure[0])} to ${pct(G.fast.sure[1])}, safe in 13 weeks ${pct(G.safe.sure[0])} to ${pct(G.safe.sure[1])}.</p>`;
}
export function worse(R) {
  const G = Object.fromEntries(R.gears.map(g => [g.name, g])), P = (g, d) => pct(g.by[d]);
  return `<h3>If it goes worse</h3>` + table(['', 'Shot, 1 week', 'Fast, 8 weeks', 'Safe, 13 weeks'], [['usual', 'As simulated'], ['real', 'Only real trades'], ['worse', '½¢ worse'], ['behind', 'Others in front'], ['newer', `Only since ${day(R.newer).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`]].map(([k, s]) => row([s, P(G.week[k], 7), P(G.fast[k], 56), P(G.safe[k], 91)])))
    + `<p class="note">Others in front: other bots always get filled before us. Paper cannot show how often they do.</p>`;
}
// The accounts trading now.
export function racing(L) {
  const v = L?.race; if (!v) return ''; const left = r => r.end ? `${Math.max(0, (r.end - Date.now()) / 864e5).toFixed(1)} days left` : `day ${Math.floor((Date.now() - r.since) / 864e5) + 1}`, some = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const w = v.tally.week, over = w.there + w.late + w.broke, off = Object.values(v.tally).reduce((x, t) => x + t.asleep, 0), done = ['fast', 'safe'].map(g => [g, v.tally[g]]).filter(([, t]) => t.there + t.broke).map(([g, t]) => ` ${LOOK[g][0]}: ${t.there} of ${t.there + t.broke} got there.`).join('');
  return `<h3>Trying it now, on paper</h3>` + table(['Speed', 'Account', 'Trades won', 'Time'], v.runs.map(r => row([mark(r.gear), `<b class="${r.cash >= v.start ? 'up' : 'dn'}">${usd(r.cash, 2)}</b>`, `${r.won} of ${r.n}`, left(r)])))
    + `<p class="note">A new one-week shot starts every day. ${over ? `${some(over, 'shot has', 'shots have')} had the whole week: ${w.there} got there.` : 'None has had its whole week yet.'}${w.early ? ` ${some(w.early, 'more is', 'more are')} there already.` : ''}${done} The chances above need a computer that is on day and night${off ? `; ${some(off, 'account', 'accounts')} that missed more than a tenth of the time ${off === 1 ? 'is' : 'are'} not counted` : ''}.</p>`;
}
