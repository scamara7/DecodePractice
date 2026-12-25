// How runs really unfold: the back's speed and depth over time, and how long blocks last. node tools/runshape.mjs izr [n]
import { scenario, runPlay } from '../src/football/scenario.js';
import { YD } from '../src/core/units.js';
const id = process.argv[2] || 'izr', n = +(process.argv[3] || 40), T = {}, blk = [], defs = ['c1', 'c3sky', 'c2', 'c4'], beat = {}; let sim = null, rows = 0;
for (let k = 0; k < n; k++) {
  sim = scenario({ seed: k * 3 + 1, off: id, def: defs[k % 4], spot: 40, flip: k % 2 === 1, sim: k % 8 ? sim : null }); const on = new Map(); let seen = false;
  runPlay(sim, { each: (s) => {
    const t = Math.round(s.play.t * 60); const rb = s.slot('RB');
    if (t % 15 === 0 && !(rb.touched !== undefined)) { const r = T[t / 60] || (T[t / 60] = { n: 0, d: 0, v: 0, eng: 0, free: 0 }); r.n++; r.d += s.toPlay(rb.p.x, rb.p.z, {}).d / YD; r.v += Math.hypot(rb.v.x, rb.v.z); for (const d of s.defense()) if (/^D[ET]/.test(d.slot)) { if (d.engaged) r.eng++; else r.free++; } }
    for (const d of s.defense()) { if (d.engaged && !on.has(d.id)) on.set(d.id, s.play.t); else if (!d.engaged && on.has(d.id)) { if (/^D[ET]/.test(d.slot)) { blk.push(s.play.t - on.get(d.id)); if (!seen) { beat[d.slot] = (beat[d.slot] || 0) + 1; } } on.delete(d.id); } }
  } }); rows++;
}
for (const t of Object.keys(T).map(Number).sort((a, b) => a - b)) { const r = T[t]; if (r.n >= n * 0.15) console.log(t.toFixed(2), 'n', String(r.n).padStart(3), 'depth', (r.d / r.n).toFixed(1).padStart(5), 'speed', (r.v / r.n).toFixed(1), 'linemen blocked', (r.eng / r.n).toFixed(1), 'free', (r.free / r.n).toFixed(1)); }
blk.sort((a, b) => a - b); const q = (p) => blk[Math.floor(blk.length * p)]?.toFixed(2); console.log('block length: 10%', q(0.1), '50%', q(0.5), '90%', q(0.9), 'count per play', (blk.length / rows).toFixed(1), beat);
