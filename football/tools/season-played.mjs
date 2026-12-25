// The game on the field next to the quick simulator: the same season games, the same men, both ways.
//   node tools/season-played.mjs [games] [minutes] [seed]
import { Sim } from '../src/sim/sim.js';
import * as S from '../src/football/season.js';
import { TEAM } from '../src/football/teams.js';
import { makePrep } from '../src/football/gameplan.js';
import { unpackTeam } from '../src/football/ledger.js';
let animate = null; try { const m = await import('../src/anim/motion.js'); await m.loadMotion(new URL('../assets/anim/motion.bin', import.meta.url)); animate = m; } catch { /* without motion */ }
const n = +process.argv[2] || 8, minutes = +process.argv[3] || 5, seed = +process.argv[4] || 1, L = S.newLeague({ seed, user: 'POR', minutes }), A = {}, B = {}, KEYS = ['pts', 'plays', 'passAtt', 'comp', 'passYds', 'passTD', 'ints', 'sacks', 'sackYds', 'rushes', 'rushYds', 'rushTD', 'first', 'third', 'thirdConv', 'fourth', 'red', 'redTD', 'fumblesLost', 'fga', 'fgm', 'punts', 'penalties', 'penYds', 'poss'];
const t0 = performance.now(), line = []; let ex = 0;
for (let i = 0; i < n; i++) {
  const g = L.games[i % 56], s = S.gameSetup(L, g), sim = new Sim({ seed: s.seed + (i / 56 | 0), animate, teams: [TEAM[g.h], TEAM[g.a]], rosters: s.rosters, prep: makePrep(s.plans), settings: { user: null, auto: true, fast: true, quarterLen: minutes * 60, difficulty: 'pro' } });
  let k = 0; while (sim.game.phase !== 'final' && k++ < 3e6) { sim.step(); sim.takeEvents(); }
  sim.game.box.team.forEach((t, j) => { for (const key of KEYS) A[key] = (A[key] || 0) + (key === 'pts' ? sim.game.score[j] : t[key] || 0); }); line.push(`${g.a} ${sim.game.score[1]}-${sim.game.score[0]} ${g.h}`); ex += (S.forecast(L, g).margin) * (sim.game.score[0] - sim.game.score[1]);
}
const m = 40; for (let j = 0; j < n * m; j++) { const g = L.games[j % Math.min(n, 56)], r = S.simulate(L, { ...g, seed: j + 1 }); r.team.forEach((t, i) => { for (const key of KEYS) B[key] = (B[key] || 0) + (key === 'pts' ? r.s[i] : t[key] || 0); }); }
const a = (k) => A[k] / n / 2, b = (k) => B[k] / n / m / 2, row = (name, f, d = 1) => console.log(name.padEnd(22), f(a).toFixed(d).padStart(8), f(b).toFixed(d).padStart(8));
console.log(`${n} games of ${minutes}-minute quarters, ${((performance.now() - t0) / 1000).toFixed(0)} s: ${line.join('  ')}\n${''.padEnd(22)}    field    quick   per team and game`);
for (const [name, f, d] of [['points', (x) => x('pts')], ['plays', (x) => x('plays')], ['passes', (x) => x('passAtt')], ['completed, %', (x) => x('comp') / x('passAtt') * 100], ['yards a pass', (x) => x('passYds') / x('passAtt'), 2], ['touchdown passes', (x) => x('passTD'), 2], ['interceptions', (x) => x('ints'), 2], ['sacks', (x) => x('sacks'), 2], ['runs', (x) => x('rushes')], ['yards a run', (x) => x('rushYds') / x('rushes'), 2], ['touchdown runs', (x) => x('rushTD'), 2], ['first downs', (x) => x('first')], ['third downs, %', (x) => x('thirdConv') / x('third') * 100], ['fourth downs tried', (x) => x('fourth'), 2], ['red zone trips', (x) => x('red'), 2], ['fumbles lost', (x) => x('fumblesLost'), 2], ['field goals', (x) => x('fgm'), 2], ['punts', (x) => x('punts'), 2], ['penalties', (x) => x('penalties'), 2]]) row(name, f, d);
console.log('forecast times result', (ex / n).toFixed(1));
void unpackTeam;
