// Every throw of a play: who, route, how open at the throw and when the ball came down, what became of it.
//   node tools/throws.mjs verts c3sky [n]
import { scenario, runPlay } from '../src/football/scenario.js';
import { YD } from '../src/core/units.js';
const [off, defs = 'c3sky', n = 12] = process.argv.slice(2), tally = {};
for (const def of defs.split(',')) for (let k = 0; k < +n; k++) {
  const sim = scenario({ seed: k * 5 + 2, off, def, spot: 40, flip: k % 2 === 1 }), ev = []; let line = null, sepC = null, m = null;
  const sep = (s, e) => { let b = 99, w = null; for (const d of s.defense()) { const q = Math.hypot(d.p.x - e.p.x, d.p.z - e.p.z); if (q < b) { b = q; w = d; } } const p = s.toPlay(e.p.x, e.p.z, {}), q = s.toPlay(w.p.x, w.p.z, {}); return `${(b / YD).toFixed(1)}yd ${w.slot}${w.assign?.do === 'man' ? 'm' : w.assign?.zone ? ':' + w.assign.zone : ''} (${((q.u - p.u) / YD).toFixed(1)},${((q.d - p.d) / YD).toFixed(1)})`; };
  const r = runPlay(sim, { events: ev, each: (s) => { for (const e of ev.splice(0)) { if (e.type === 'throw' && e.to >= 0) { const t = s.players[e.to]; line = `${s.play.t.toFixed(2)} ${t.slot} ${t.ai.routeName} air ${(s.play.thrown.air / YD).toFixed(0)} at throw ${sep(s, t)}`; m = t; } if (['catch', 'intercept', 'breakup', 'drop', 'incomplete'].includes(e.type) && !sepC && m) sepC = `${s.play.t.toFixed(2)} ${e.type}${e.by !== undefined && e.by >= 0 ? ' ' + s.players[e.by].slot : ''} ${sep(s, m)} target ${(Math.hypot(s.ball.target.x - m.p.x, s.ball.target.z - m.p.z) / YD).toFixed(1)}`; } } });
  const key = m ? m.ai.routeName + (sepC ? ' ' + sepC.split(' ')[1] : '') : 'none'; tally[key] = (tally[key] || 0) + 1; console.log(def.padEnd(7), (line || 'no throw ' + r.why).padEnd(74), '|', sepC || '', '|', r.yards.toFixed(0));
}
console.log(tally);
