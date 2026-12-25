// Prints the commentary of whole simulated games, to be read from start to end.   node tools/audio/talk.mjs [seed] [quarter seconds] [--count]
import { Sim } from '../../src/sim/sim.js';
import { Booth, saying } from '../../src/audio/booth.js';
const seed = +(process.argv[2] || 1), len = +(process.argv[3] || 300), show = !process.argv.includes('--count');
const sim = new Sim({ seed, settings: { fast: true, quarterLen: len, auto: true } }), b = new Booth(seed + 7); b.log = {}; let free = 0, words = 0, plays = 0, t = 0, gone = 0, goneTd = 0, isGone = false; const seen = new Map();
const NTH = ['', '1st', '2nd', '3rd', '4th'];
while (sim.game.phase !== 'final' || b.queue.length) {
  const ph = sim.game.phase; sim.step(); const ev = sim.takeEvents(); b.tick(sim, ev); b.clock(1 / 60); t += 1 / 60; if (t > 2e4) break; const g = sim.game;
  if (ph !== 'live' && g.phase === 'live') { plays++; isGone = false; if (show) console.log(`\n${plays}. Q${g.quarter} ${Math.floor(g.clock / 60)}:${String(Math.floor(g.clock % 60)).padStart(2, '0')} ${sim.teams[sim.play.offTeam].abbr} ${sim.play.special ? sim.play.special.kind : `${NTH[g.down]} & ${g.toGoYards().toFixed(1)}`} ${sim.play.off?.name || ''} vs ${sim.play.def?.name || ''}`); }
  if (ph === 'live' && g.phase !== 'live' && show && g.result) console.log(`     [${g.result.why} ${g.result.yards?.toFixed(1)}${g.result.turnover ? ' TURNOVER' : ''}]`);
  // the fast clock has no pause between plays: everything the booth queued is printed when it is due
  const flush = g.phase !== 'live'; if (flush) b.t += 0; let it; const hold = b.t;
  if (flush && b.queue.length) { b.queue.sort((x, y) => x.at - y.at); for (const q of b.queue.splice(0)) out(q); } while ((it = b.next(0))) out(it); b.t = hold;
  if (ph === 'live' && g.phase !== 'live' && isGone && g.result?.why === 'touchdown') goneTd++;
}
function out(q) { if (b.live.gone && q.pri === 3 && !isGone) { isGone = true; gone++; } words += saying(q.text); seen.set(q.text, (seen.get(q.text) || 0) + 1); if (show) console.log(`   ${q.who}${q.pri === 3 ? '!' : ' '} ${q.text}`); }
const n = [...seen.values()].reduce((a, x) => a + x, 0), twice = [...seen].filter(([, k]) => k > 1);
console.log(`\n${plays} plays, ${n} sentences, ${(words / plays).toFixed(1)} s of talk per play, ${b.said.size} patterns used, ${twice.length} sentences heard more than once${twice.length ? ': ' + twice.slice(0, 8).map(([s, k]) => `"${s}" ${k}x`).join(' ') : ''}; "gone" called ${gone}, touchdown ${goneTd}`);
