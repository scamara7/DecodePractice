// One runner, one (or two) tacklers in the open field, the way it is after a catch.  node tools/drill.mjs [reps] [mode]
import { scenario } from '../src/football/scenario.js';
import { YD } from '../src/core/units.js';
if (process.env.SET) for (const [k, v] of Object.entries(JSON.parse(process.env.SET))) Object.assign(globalThis[k], v);
const reps = +(process.argv[2] || 12), only = process.argv[3];
// runner: where (u,d), speed (across, up) in yards/s; tacklers: the same, relative to the runner
const CASES = {
  'sits, man 4 above        ': { c: [0, 5, 0, -0.5], d: [['MLB', 0, 4, 0, -2]] },
  'sits, man 4 above 3 wide ': { c: [0, 5, 0, -0.5], d: [['MLB', 3, 4, -2, -2]] },
  'sits, man 6 above        ': { c: [0, 5, 0, -0.5], d: [['MLB', 0, 6, 0, -3]] },
  'flat, man 4 in 2 above   ': { c: [-14, 3, -7.5, 0], d: [['WLB', 4, 2, -6, 0]] },
  'flat, corner 5 above     ': { c: [-14, 3, -7.5, 0], d: [['CB1', -2, 5, 0, -2]] },
  'flat, corner 8 above     ': { c: [-14, 3, -7.5, 0], d: [['CB1', -3, 8, 0, 0]] },
  'cross, man ahead 4 abv 3 ': { c: [-6, 5, 7.5, 0], d: [['MLB', 4, 3, 2, -1]] },
  'cross, man ahead 7 abv 4 ': { c: [-6, 5, 7.5, 0], d: [['MLB', 7, 4, 0, 0]] },
  'cross, man trails 2      ': { c: [-6, 5, 7.5, 0], d: [['CB1', -2, 0.3, 7.5, 0]] },
  'cross, man over top 3    ': { c: [-6, 5, 7.5, 0], d: [['SS', 0, 3, 7, 0]] },
  'slant, safety 8 above    ': { c: [6, 8, -6, 4.5], d: [['FS', -5, 8, 0, 0]] },
  'dig, safety 6 above      ': { c: [8, 13, -7, 0], d: [['SS', -3, 6, 0, -1]] },
  'open field, last man 12  ': { c: [0, 15, 0, 8.5], d: [['FS', 2, 12, 0, 1]] },
  'sideline, last man 10    ': { c: [-20, 12, 0, 8], d: [['FS', 7, 10, -2, 0]] },
  'two men 5 above, 4 apart ': { c: [0, 5, 2, -0.5], d: [['MLB', -2, 5, 0, -1], ['WLB', 2.5, 5, 0, -1]] },
};
const one = (C, seed) => {
  const s = scenario({ seed, off: 'stick', def: 'c3sky', spot: 40, flip: false }); s.game.snap(); s.step(); s.takeEvents(); const p = s.play, dir = p.dir, r = s.slot('H');
  for (const e of s.players) if (e !== r && !C.d.some((q) => q[0] === e.slot)) { e.onField = false; e.p.x = 40; e.p.z = 70; if (e.engaged) { e.engaged = null; } }
  const put = (e, u, d, vu, vd) => { const w = s.toWorld(u * YD, d * YD, {}); e.p.x = w.x; e.p.z = w.z; e.v.x = -vu * dir * YD; e.v.z = vd * dir * YD; e.yaw = Math.abs(vu) + Math.abs(vd) > 2 ? Math.atan2(e.v.x, e.v.z) : (dir > 0 ? Math.PI : 0); e.engaged = null; };
  put(r, C.c[0], C.c[1], C.c[2], C.c[3]); const T = C.d.map(([k, u, d, vu, vd]) => { const e = s.slot(k); put(e, C.c[0] + u, C.c[1] + d, vu, vd); e.ai.missUntil = 0; return e; });
  s.giveBall(r); r.ai.runner = true; p.thrown = { t: p.t, air: 5, to: r.id }; p.caught = { t: p.t, x: r.p.x, z: r.p.z }; const z0 = r.p.z, t0 = p.t; let t = 0, miss = 0, touch = null;
  while (s.game.phase === 'live' && t < 8) { s.step(); t += 1 / 60; for (const e of s.takeEvents()) { if (e.type === 'miss' || e.type === 'breakTackle') miss++; } if (touch === null && r.touched !== undefined) touch = (r.p.z - z0) * dir / YD; }
  return { y: ((s.game.result ? s.game.result.yards : 0) - C.c[1]), t, miss, touch };
};
const avg = (v) => v.reduce((a, b) => a + b, 0) / (v.length || 1);
let sum = 0; for (const [name, C] of Object.entries(CASES)) { if (only && !name.includes(only)) continue; const R = Array.from({ length: reps }, (_, i) => one(C, 100 + i * 7)), y = R.map((r) => r.y).sort((a, b) => a - b); sum += avg(y); console.log(name, 'yards', avg(y).toFixed(1).padStart(5), 'median', y[Math.floor(y.length / 2)].toFixed(1).padStart(5), 'worst', y[y.length - 1].toFixed(1).padStart(5), 'first touch at', avg(R.filter((r) => r.touch !== null).map((r) => r.touch)).toFixed(1).padStart(5), 'missed/broken per play', avg(R.map((r) => r.miss)).toFixed(2), 'time', avg(R.map((r) => r.t)).toFixed(1)); }
console.log('sum', sum.toFixed(1));
