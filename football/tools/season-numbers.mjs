// What the quick simulator produces, next to the real league.  node tools/season-numbers.mjs [games] [minutes]
import { quickGame, strength, leagueNorm } from '../src/football/quick-game.js';
import { buildRoster } from '../src/football/roster.js';
import { TEAMS } from '../src/football/teams.js';
const n = +process.argv[2] || 2000, minutes = +process.argv[3] || 15, R = TEAMS.map(buildRoster), P = R.map(strength), norm = leagueNorm(P), sum = {}, pts = [], margin = [], win = {}, drives = {}, py = [], ry = []; let ot = 0, nd = 0, corr = 0;
const t0 = performance.now();
for (let i = 0; i < n; i++) {
  const h = i % 8, a = (h + 1 + (i >> 3) % 7) % 8, g = quickGame({ home: { id: TEAMS[h].id, roster: R[h], power: P[h] }, away: { id: TEAMS[a].id, roster: R[a], power: P[a] }, seed: i + 1, minutes, norm });
  g.team.forEach((t, k) => { for (const f in t) sum[f] = (sum[f] || 0) + t[f]; py.push(t.passYds); ry.push(t.rushYds); void k; }); pts.push(...g.score); margin.push(g.score[0] - g.score[1]); if (g.overtime) ot++; corr += (g.score[0] - 23) * (g.score[1] - 23);
  for (const [x, s] of [[h, g.score[0] - g.score[1]], [a, g.score[1] - g.score[0]]]) { const w = (win[TEAMS[x].id] ||= [0, 0]); w[1]++; if (s > 0) w[0]++; }
  for (const d of g.drives) { drives[d.result] = (drives[d.result] || 0) + 1; nd++; }
}
const T = 2 * n, a = (k) => sum[k] / T, sd = (L) => { const m = L.reduce((x, y) => x + y) / L.length; return Math.sqrt(L.reduce((x, y) => x + (y - m) ** 2, 0) / L.length); }, avg = (L) => L.reduce((x, y) => x + y) / L.length, f = (x, d = 2) => x.toFixed(d);
const Q = (L, q) => [...L].sort((x, y) => x - y)[Math.floor(q * L.length)];
console.log(`${n} games, ${f((performance.now() - t0) / n)} ms each            NFL`);
for (const [k, v, r] of [
  ['points', `${f(avg(pts), 1)} sd ${f(sd(pts), 1)} p10 ${Q(pts, 0.1)} p90 ${Q(pts, 0.9)}`, '23.0 sd 9.9 p10 10 p90 36'], ['home margin', `${f(avg(margin), 1)} sd ${f(sd(margin), 1)}`, '2.0 sd 14.3'], ['within 3 / 7, 17 or more', `${f(margin.filter((m) => Math.abs(m) <= 3).length / n)} ${f(margin.filter((m) => Math.abs(m) <= 7).length / n)} ${f(margin.filter((m) => Math.abs(m) >= 17).length / n)}`, '0.25 0.51 0.28'],
  ['overtime, ties', `${f(ot / n, 3)} ${f(margin.filter((m) => !m).length / n, 3)}`, '0.055 0.002'], ['plays', f(a('plays'), 1), '60.8'], ['pass att', f(a('passAtt'), 1), '32.3'], ['cmp %', f(sum.comp / sum.passAtt, 3), '0.651'], ['yards / att', f(sum.passYds / sum.passAtt), '7.11'], ['pass yds sd', f(sd(py), 0), '71'], ['pass TD', f(a('passTD')), '1.49'], ['int', f(a('ints')), '0.71'], ['sacks', f(a('sacks')), '2.39'],
  ['rushes', f(a('rushes'), 1), '26.1'], ['yards / rush', f(sum.rushYds / sum.rushes), '4.56'], ['rush yds sd', f(sd(ry), 0), '51'], ['rush TD', f(a('rushTD')), '0.94'], ['scrambles', f(a('scrambles')), '1.98'], ['fumbles lost', f(a('fumblesLost')), '0.48'], ['FG made / att', `${f(a('fgm'))} ${f(a('fga'))}`, '1.72 2.02'], ['punts', f(a('punts')), '3.66'], ['third down', `${f(sum.thirdConv / sum.third, 3)} of ${f(a('third'), 1)}`, '0.396 of 12.6'], ['fourth down', `${f(sum.fourthConv / sum.fourth, 3)} of ${f(a('fourth'), 1)}`, '0.559 of 1.5'], ['red zone TD', `${f(sum.redTD / sum.red, 3)} of ${f(a('red'), 1)}`, '0.57 of 3.3'], ['first downs', f(a('first'), 1), '19.3 with penalties'], ['penalties', `${f(a('penalties'))} for ${f(a('penYds'), 0)}`, '6.4 for 52'], ['drives', f(nd / T, 1), '10.7'],
]) console.log(k.padEnd(26), v.padEnd(34), r);
console.log('drive ends', Object.entries(drives).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${f(v / nd, 3)}`).join('  '), '\n  NFL: punt .34 TD .229 FG .161 turnover .097+.011 end .074 downs .058 miss .028');
console.log('win share', Object.entries(win).map(([k, v]) => `${k} ${f(v[0] / v[1])}`).join('  '));
