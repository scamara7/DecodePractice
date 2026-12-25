// Plays whole games headless and prints league-style numbers.  node tools/simulate.mjs [games] [seed]
import { Sim } from '../src/sim/sim.js';
const games = Number(process.argv[2] || 4), seed0 = Number(process.argv[3] || 1);
const S = {}, add = (k, v) => { S[k] = (S[k] || 0) + v; };
const rows = []; let ticks = 0; const t0 = performance.now(); let pts = 0; const results = {};
for (let g = 0; g < games; g++) {
  const sim = new Sim({ seed: seed0 + g, settings: { fast: true, quarterLen: 900, auto: true } });
  let guard = 0;
  while (sim.game.phase !== 'final' && guard++ < 3e6) { sim.step(); sim.takeEvents(); ticks++; }
  for (const t of sim.game.box.team) for (const k in t) add(k, t[k]);
  rows.push(...sim.game.box.plays); pts += sim.game.score[0] + sim.game.score[1];
  for (const d of sim.game.box.drives) results[d.result || 'END'] = (results[d.result || 'END'] || 0) + 1;
}
const ms = performance.now() - t0, f = (x, d = 1) => x.toFixed(d), pc = (a, b) => f(100 * a / b) + '%';
const db = S.passAtt + S.sacks + S.scrambles;
console.log(`${games} games, ${S.plays} plays, ${f(S.plays / games)} plays/game, ${f(pts / games)} points/game, ${f(ms / ticks * 1000)} us/tick, ${f(ticks / 60 / (ms / 1000), 0)}x real time`);
console.log(`PASS comp ${pc(S.comp, S.passAtt)}  Y/A ${f(S.passYds / S.passAtt, 2)}  Y/C ${f(S.passYds / S.comp)}  aDOT ${f(S.airYds / (S.passAtt - S.throwaways))}  YAC/C ${f(S.yac / S.comp)}  INT ${pc(S.ints, S.passAtt)}  sack ${pc(S.sacks, db)}  scramble ${pc(S.scrambles, db)}  TTT ${f(S.ttt / S.throws, 2)}s  throwaway ${pc(S.throwaways, S.passAtt)}`);
console.log(`RUN  YPC ${f((S.rushYds) / S.rushes, 2)}   3rd ${pc(S.thirdConv, S.third)}   drives ${JSON.stringify(results)}`);
const by = {}; for (const r of rows) { const k = r.off; (by[k] ||= { n: 0, y: 0, c: 0, a: 0, i: 0, s: 0 }); by[k].n++; by[k].y += r.yards; if (r.ttt) { by[k].a++; if (r.res === 'comp') by[k].c++; if (r.res === 'int') by[k].i++; } if (r.res === 'sack') by[k].s++; }
for (const k in by) { const b = by[k]; console.log(`  ${k.padEnd(10)} n ${String(b.n).padStart(4)}  yds/play ${f(b.y / b.n, 2).padStart(6)}  ${b.a ? `comp ${pc(b.c, b.a)} int ${b.i} sack ${b.s}` : ''}`); }
const why = {}; for (const r of rows) why[r.why] = (why[r.why] || 0) + 1; console.log('ends', JSON.stringify(why));
