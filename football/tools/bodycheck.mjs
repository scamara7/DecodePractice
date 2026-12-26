// What the eye complains about, as numbers: standing scrums, men who pass through each other, feet that slide, bodies in the ground.
//   node tools/bodycheck.mjs [plays] [--seed 1] [--only run|pass] [--after 3] [--worst 5] [--json file] [--cost]
// Every man is posed every tick exactly as he would be drawn. The seeds are the ones tools/closeup.mjs uses, so --worst names plays to look at.
import { scenario } from '../src/football/scenario.js';
import * as motion from '../src/anim/motion.js';
import { B, REST, makeWorldPose } from '../src/anim/skeleton.js';
import { writeFileSync } from 'node:fs';
await motion.loadMotion(new URL('../assets/anim/motion.bin', import.meta.url).href);
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, N = +(A[0] && !A[0].startsWith('--') ? A[0] : 40), seed0 = +opt('seed', 1), only = opt('only', ''), after = +opt('after', 3), COST = A.includes('--cost');
const RUNS = 'izr,ozr,split,duo,powero,counter,iso,stretch,toss,draw'.split(','), PASS = 'stick,slantflat,spacing,curlflat,levels,mesh,drive,texas,rbscreen,bubble,flood,dagger'.split(','), DEFS = 'c3sky,c1,c4,c2,fire3,c6,mike,c3buzz,tampa2,palms'.split(',');
const offs = only === 'run' ? RUNS : only === 'pass' ? PASS : RUNS.flatMap((r, i) => [r, PASS[i]]);
// one capsule per part: bone, two ends at rest, radius (the same shapes src/sim/body.js collides with, a little slimmer: cloth gives; a foot ends at the ball, toes bend)
const CAP = [
  [B.hips, [-0.075, 1.0, 0], [0.075, 1.0, 0], 0.135], [B.chest, [-0.15, 1.42, -0.01], [0.15, 1.42, -0.01], 0.145], [B.head, [0, 1.745, 0.02], [0, 1.775, 0.02], 0.15],
  [B.upperArmL, [0.23, 1.515, -0.02], [0.49, 1.515, -0.02], 0.062], [B.forearmL, [0.52, 1.515, -0.02], [0.84, 1.51, -0.012], 0.05], [B.upperArmR, [-0.23, 1.515, -0.02], [-0.49, 1.515, -0.02], 0.062], [B.forearmR, [-0.52, 1.515, -0.02], [-0.84, 1.51, -0.012], 0.05],
  [B.thighL, [0.095, 0.92, 0], [0.097, 0.53, 0.01], 0.085], [B.shinL, [0.097, 0.5, 0.012], [0.097, 0.11, -0.02], 0.062], [B.footL, [0.098, 0.047, -0.055], [0.1, 0.034, 0.125], 0.034],
  [B.thighR, [-0.095, 0.92, 0], [-0.097, 0.53, 0.01], 0.085], [B.shinR, [-0.097, 0.5, 0.012], [-0.097, 0.11, -0.02], 0.062], [B.footR, [-0.098, 0.047, -0.055], [-0.1, 0.034, 0.125], 0.034],
], NAMES = ['pelvis', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'], NC = CAP.length;
const ends = () => new Float64Array(NC * 6), W = Array.from({ length: 22 }, makeWorldPose), E = Array.from({ length: 22 }, ends);
function capsules(w, out) {
  for (let i = 0; i < NC; i++) for (let k = 0; k < 2; k++) { const c = CAP[i], b = c[0], p = c[1 + k], s = w.scale || 1, x = (p[0] - REST[b * 3]) * s, y = (p[1] - REST[b * 3 + 1]) * s, z = (p[2] - REST[b * 3 + 2]) * s, a = w.q[b * 4], d = w.q[b * 4 + 1], e = w.q[b * 4 + 2], v = w.q[b * 4 + 3], tx = 2 * (d * z - e * y), ty = 2 * (e * x - a * z), tz = 2 * (a * y - d * x), o = i * 6 + k * 3; out[o] = w.p[b * 3] + x + v * tx + d * tz - e * ty; out[o + 1] = w.p[b * 3 + 1] + y + v * ty + e * tx - a * tz; out[o + 2] = w.p[b * 3 + 2] + z + v * tz + a * ty - d * tx; }
}
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function gap(P, i, Q, j) { // distance between two segments
  const a0 = i * 6, b0 = j * 6, dx = P[a0 + 3] - P[a0], dy = P[a0 + 4] - P[a0 + 1], dz = P[a0 + 5] - P[a0 + 2], ex = Q[b0 + 3] - Q[b0], ey = Q[b0 + 4] - Q[b0 + 1], ez = Q[b0 + 5] - Q[b0 + 2], rx = P[a0] - Q[b0], ry = P[a0 + 1] - Q[b0 + 1], rz = P[a0 + 2] - Q[b0 + 2];
  const a = dx * dx + dy * dy + dz * dz + 1e-9, e = ex * ex + ey * ey + ez * ez + 1e-9, f = ex * rx + ey * ry + ez * rz, c = dx * rx + dy * ry + dz * rz, b = dx * ex + dy * ey + dz * ez, den = a * e - b * b; let u = den > 1e-9 ? clamp((b * f - c * e) / den) : 0.5, v = (b * u + f) / e; if (v < 0) { v = 0; u = clamp(-c / a); } else if (v > 1) { v = 1; u = clamp((b - c) / a); }
  return Math.hypot(rx + dx * u - ex * v, ry + dy * u - ey * v, rz + dz * u - ez * v);
}
const pitchOf = (w) => { const q = w.q, o = B.chest * 4, x = q[o], y = q[o + 1], z = q[o + 2], v = q[o + 3], uy = 1 - 2 * (x * x + z * z); return Math.acos(Math.max(-1, Math.min(1, uy))) * 57.3; }, knee = (w, t, s, f) => { const p = w.p, a = [0, 1, 2].map((k) => p[t * 3 + k] - p[s * 3 + k]), b = [0, 1, 2].map((k) => p[f * 3 + k] - p[s * 3 + k]), d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)); return 180 - Math.acos(Math.max(-1, Math.min(1, d))) * 57.3; };
const S = {}, add = (k, v) => (S[k] ||= []).push(v), rows = [], avg = (v) => (v && v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN), q = (v, p) => { if (!v || !v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }, share = (v, t) => (v && v.length ? 100 * v.filter((x) => x > t).length / v.length : NaN);
const deep = {}, under = {}; let cost = 0, ticks = 0, costPose = 0; const bodiesCost = {};
for (let n = 0; n < N; n++) {
  const i = n, seed = seed0 + i, o = { seed, off: offs[i % offs.length], def: DEFS[(i * 3 + (i / 10 | 0)) % DEFS.length], flip: i % 2 === 1, spot: 30 + (i * 13) % 40, hash: ((i % 3) - 1) * 2.5 };
  const sim = scenario({ ...o, animate: motion, settings: { fast: false, user: null, auto: true, quarterLen: 900, difficulty: 'pro' } }), g = sim.game; for (let k = 0; k < 40; k++) sim.step(); g.snap(); sim.takeEvents();
  const R = { seed, off: o.off, def: o.def, held: 0, held2: 0, scrum: 0, longest: 0, fall: 0, joined: 0, upright: 0, firstHold: -1, whistle: -1, deep: 0, sink: 0, slide: 0 }, foot = Array.from({ length: 44 }, () => null); let run = 0, dead = -1, t = 0, tackle = null;
  for (let k = 0; k < 1500; k++) {
    const c0 = performance.now(); sim.step(); const c1 = performance.now(); const ps = sim.players; for (let m = 0; m < 22; m++) if (ps[m].onField) motion.poseWorld(ps[m], W[m]); const c2 = performance.now(); { const nb = ps.reduce((a, e) => a + (e.body ? 1 : 0), 0); if (k > 20) { cost += c1 - c0; costPose += c2 - c1; ticks++; (bodiesCost[Math.min(nb, 8)] ||= []).push(c1 - c0); } }
    for (const e of sim.takeEvents()) if (e.type === 'tackle') tackle = e; const live = g.phase === 'live'; if (!live && dead < 0) { dead = k; R.whistle = k / 60; if (tackle) { const c = ps[tackle.on]; R.joined = ps.filter((d) => d.team !== c.team && d.body && Math.hypot(d.p.x - c.p.x, d.p.z - c.p.z) < 1.7).length; } }
    if (dead >= 0 && (k - dead) / 60 > after || dead >= 0 && g.phase !== 'dead') break; if (COST) continue; t = k / 60; const c = live ? sim.carrier() : null;
    if (c) { const h = c.holds ? c.holds.length : 0; if (h && !c.body) { R.held += 1 / 60; if (R.firstHold < 0) R.firstHold = t; } if (h > 1 && !c.body) R.held2 += 1 / 60; if (c.body) R.fall += 1 / 60; const close = ps.filter((d) => d !== c && d.onField && !d.body && Math.hypot(d.p.x - c.p.x, d.p.z - c.p.z) < 1.15).length, sp = Math.hypot(c.v.x, c.v.z); if (!c.body && close >= 3 && sp < 1.6 && t > 0.8) { R.scrum += 1 / 60; run += 1 / 60; R.longest = Math.max(R.longest, run); } else run = 0; }
    for (let m = 0; m < 22; m++) if (ps[m].onField) capsules(W[m], E[m]);
    for (let m = 0; m < 22; m++) { // the ground, the feet, the posture
      const e = ps[m]; if (!e.onField) continue; const w = W[m], s = w.scale || 1, state = e.body ? 'body' : e.state === 'getup' || e.state === 'down' ? 'ground' : e.engaged ? 'block' : e.hold ? 'hold' : e.holds && e.holds.length ? 'held' : !live ? 'after' : 'free'; let low = 0;
      let part = 0; for (let j = 0; j < NC; j++) for (let u = 0; u < 2; u++) { const y = E[m][j * 6 + u * 3 + 1] - CAP[j][3] * s; if (y < low) { low = y; part = j; } } add('sink.' + state, -low); if (low < -0.03) { const D = under[state] ||= {}; D[NAMES[part]] = (D[NAMES[part]] || 0) + 1; } if (-low > R.sink) R.sink = -low;
      if (state === 'block') { const L = e.engaged.o === e || e.engaged.help === e ? 'blocker' : 'rusher', kind = e.engaged.pass ? 'pass' : 'run'; if ((e.engaged.t ?? 1) > 0.25) { add(`hip.${kind}.${L}`, w.p[1] / s); add(`pitch.${kind}.${L}`, pitchOf(w)); add(`knee.${kind}.${L}`, (knee(w, B.thighL, B.shinL, B.footL) + knee(w, B.thighR, B.shinR, B.footR)) / 2); } }
      if (state === 'hold') { add('hip.hold', w.p[1] / s); add('pitch.hold', pitchOf(w)); }
      for (let f = 0; f < 2; f++) { const toe = f ? B.toeR : B.toeL, x = w.p[toe * 3], y = w.p[toe * 3 + 1], z = w.p[toe * 3 + 2], F = foot[m * 2 + f], down = y < REST[B.toeL * 3 + 1] * s + 0.012 && !e.body && state !== 'ground'; if (!down) { if (F && F.n > 4) add('slide.' + F.state, F.far); foot[m * 2 + f] = null; } else if (!F || F.state !== state) foot[m * 2 + f] = { x, z, far: 0, n: 1, state }; else { F.n++; F.far = Math.max(F.far, Math.hypot(x - F.x, z - F.z)); if (F.far > R.slide && state !== 'free') R.slide = F.far; } }
    }
    if (k % 3 === 0) for (let m = 0; m < 22; m++) for (let u = m + 1; u < 22; u++) { // men through men
      const a = ps[m], b = ps[u]; if (!a.onField || !b.onField || Math.hypot(W[m].p[0] - W[u].p[0], W[m].p[2] - W[u].p[2]) > 1.7) continue; let d = 0, what = ''; for (let x = 0; x < NC; x++) for (let y = 0; y < NC; y++) { const r = (CAP[x][3] + CAP[y][3]) * 0.92, l = r - gap(E[m], x, E[u], y); if (l > d) { d = l; what = NAMES[x] + '-' + NAMES[y]; } }
      const ka = a.body ? 1 : 0, kb = b.body ? 1 : 0, cl = ka && kb ? 'pile' : ka || kb ? 'stander in pile' : a.engaged && b.engaged && (a.engaged === b.engaged || a.engaged.lead === b.engaged || b.engaged.lead === a.engaged) ? 'block' : a.hold && a.hold.c === b || b.hold && b.hold.c === a ? 'hold' : live ? 'others' : 'after'; if (Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) < 1.5) { add('deep.' + cl, d); if (d > 0.08) { const z = deep[cl] ||= {}; z[what] = (z[what] || 0) + 1; } } if (d > R.deep) { R.deep = d; R.deepAt = `${t.toFixed(2)} ${a.slot}/${b.slot} ${what} (${cl})`; }
    }
  }
  if (dead > 0) for (const e of sim.players) if (tackle && e.onField && !e.body && e.state === 'up' && Math.hypot(e.p.x - sim.players[tackle.on].p.x, e.p.z - sim.players[tackle.on].p.z) < 1.5) R.upright++;
  if (tackle) rows.push(R);
}
const F = (x, w = 6, k = 1) => (Number.isFinite(x) ? x.toFixed(k) : '-').padStart(w);
if (COST) { console.log(`tick ${F(cost / ticks * 1000, 7, 0)} us simulation with animation, ${F(costPose / ticks * 1000, 6, 0)} us poses, ${ticks} ticks; by men on the ground: ${Object.entries(bodiesCost).map(([k, v]) => k + ': ' + F(avg(v) * 1000, 4, 0)).join('  ')}`); process.exit(0); }
console.log(`${rows.length} tackled plays`); const C = (k) => rows.map((r) => r[k]);
console.log(`runner held on his feet    mean ${F(avg(C('held')), 5, 2)} s   p90 ${F(q(C('held'), 0.9), 5, 2)}   by two or more: mean ${F(avg(C('held2')), 5, 2)} p90 ${F(q(C('held2'), 0.9), 5, 2)} longest ${F(Math.max(...C('held2')), 5, 2)}`);
console.log(`standing scrum (3+ men within 1.15 m, runner upright and slow)  mean ${F(avg(C('scrum')), 5, 2)} s  p90 ${F(q(C('scrum'), 0.9), 5, 2)}  longest ${F(Math.max(...C('longest')), 5, 2)}   plays above 1 s ${C('longest').filter((x) => x > 1).length}`);
console.log(`falling until the whistle  mean ${F(avg(C('fall')), 5, 2)} s   defenders on the ground with him ${F(avg(C('joined')), 5, 2)}   1/2/3+ men ${[1, 2, 3].map((k) => C('joined').filter((x) => (k === 3 ? x >= 3 : x === k)).length).join('/')}`);
const T = (title, pre, f) => { console.log(title); for (const k of Object.keys(S).filter((k) => k.startsWith(pre)).sort()) console.log('  ', k.slice(pre.length).padEnd(18), f(S[k], k.slice(pre.length))); };
T('deepest overlap of two men who are close (cm)', 'deep.', (v, k) => `mean ${F(avg(v) * 100)}  p90 ${F(q(v, 0.9) * 100)}  max ${F(Math.max(...v) * 100)}   over 8 cm ${F(share(v, 0.08))} %   ${Object.entries(deep[k] || {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a, b]) => a + ' ' + b).join(', ')}`);
T('feet on the ground: how far one step slides (cm)', 'slide.', (v) => `mean ${F(avg(v) * 100)}  p90 ${F(q(v, 0.9) * 100)}  p99 ${F(q(v, 0.99) * 100)}   over 5 cm ${F(share(v, 0.05))} %  of ${v.length}`);
T('deepest part below the turf (cm)', 'sink.', (v, k) => `mean ${F(avg(v) * 100)}  p99 ${F(q(v, 0.99) * 100)}  max ${F(v.reduce((a, b) => Math.max(a, b), 0) * 100)}   over 3 cm ${F(share(v, 0.03))} %   ${Object.entries(under[k] || {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => p + ' ' + n).join(', ')}`);
T('hips above the ground (m, man of 1.88)', 'hip.', (v) => `mean ${F(avg(v), 5, 2)}  p10 ${F(q(v, 0.1), 5, 2)}  p90 ${F(q(v, 0.9), 5, 2)}`); T('trunk away from upright (degrees)', 'pitch.', (v) => `mean ${F(avg(v), 5, 0)}  p10 ${F(q(v, 0.1), 5, 0)}  p90 ${F(q(v, 0.9), 5, 0)}`); T('knees bent (degrees)', 'knee.', (v) => `mean ${F(avg(v), 5, 0)}  p10 ${F(q(v, 0.1), 5, 0)}  p90 ${F(q(v, 0.9), 5, 0)}`);
const worst = +opt('worst', 0); if (worst) for (const [nm, k] of [['longest scrum', 'longest'], ['deepest overlap', 'deep'], ['longest held by two', 'held2']]) console.log(nm, [...rows].sort((a, b) => b[k] - a[k]).slice(0, worst).map((r) => `seed ${r.seed} ${r.off}/${r.def} ${r[k].toFixed(2)}${k === 'deep' ? ' at ' + r.deepAt : ''}`).join(' | '));
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify({ rows, S }));
