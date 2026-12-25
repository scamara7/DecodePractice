// Draws moments of one play from above as text. node tools/plot.mjs izr c3sky seed t1,t2,... [--half 9]
import { scenario, runPlay } from '../src/football/scenario.js';
import { YD } from '../src/core/units.js';
const a = process.argv.slice(2), at = (a[3] || '1.5,1.75,2,2.25').split(',').map(Number), sim = scenario({ seed: +(a[2] || 1), off: a[0], def: a[1], spot: 40, flip: a.includes('--flip') }), W = 9, i0 = { v: 0 }, name = { LT: 'T', LG: 'G', C: 'C', RG: 'G', RT: 'T', QB: 'Q', RB: 'R', H: 'H', Y: 'Y', X: 'X', Z: 'Z', DE1: 'e', DE2: 'e', DT1: 't', DT2: 't', MLB: 'm', WLB: 'w', SS: 's', FS: 'f', NB: 'n', CB1: 'c', CB2: 'c' };
runPlay(sim, { each: (s) => {
  if (i0.v >= at.length || s.play.t < at[i0.v]) return; i0.v++;
  const rb = s.carrier() || s.slot('RB'), c = s.toPlay(rb.p.x, rb.p.z, {}), g = Array.from({ length: 23 }, () => Array(W * 8 + 1).fill(' ')), row = (d) => Math.round((7 - d) * 1.6), col = (u) => Math.round((u - c.u / YD + W) * 4);
  for (let k = 0; k <= W * 8; k++) { const r = row(0); if (g[r]) g[r][k] = '-'; const q = row(5); if (g[q]) g[q][k] = '.'; }
  for (const e of s.players) { const q = s.toPlay(e.p.x, e.p.z, {}), r = row(q.d / YD), k = col(q.u / YD); if (g[r] && g[r][k] !== undefined) { g[r][k] = name[e.slot] || '?'; if (e.engaged && g[r][k + 1] !== undefined) g[r][k + 1] = "'"; if (e.hold) g[r][k + 1] = '#'; } }
  console.log(`t=${s.play.t.toFixed(2)} carrier at ${(c.u / YD).toFixed(1)},${(c.d / YD).toFixed(1)} v ${Math.hypot(rb.v.x, rb.v.z).toFixed(1)} heading ${(rb.ai.h ?? 0).toFixed(2)} free ${(rb.ai.free ?? 0).toFixed(1)} wall ${rb.ai.wall?.slot || '-'} holds ${rb.holds?.length || 0}`); console.log(g.map((r) => '|' + r.join('') + '|').join('\n'));
} }); console.log('RESULT', sim.game.result.yards.toFixed(1));
