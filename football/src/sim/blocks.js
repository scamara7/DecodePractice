// Blocks: two (or three) men fighting through their hands and pads.
import { hypot2, headingOf } from '../core/math.js';

/**
 * A blocker asks for a man with e.block = { on, kind: 'pass'|'drive', x, z } where (x, z) is the point he protects
 * (pass) or the direction he drives (run). The defender asks to get somewhere with his cmd.
 */
export function stepBlocks(sim, dt) {
  const ps = sim.players, rng = sim.rng.phys;
  for (const o of ps) {
    if (!o.block || o.engaged || o.state !== 'up') continue;
    const d = ps[o.block.on];
    if (!d || d.state !== 'up' || d.engaged || (d.ai.freeUntil ?? 0) > sim.t) continue;
    const dist = Math.hypot(d.p.x - o.p.x, d.p.z - o.p.z);
    if (dist > 1.0) continue;
    const pass = o.block.kind === 'pass';
    const edge = pass
      ? Math.max(d.rt.passRushPower ?? 60, d.rt.passRushFinesse ?? 60) - (o.rt.passBlock ?? 60)
      : (d.rt.blockShed ?? 60) - (o.rt.runBlock ?? 60);
    const mean = pass ? 3.1 : 2.1;
    const eng = { o, d, t: 0, shed: Math.max(0.5, rng.normal(mean - edge * 0.035, 0.95)), pass };
    o.engaged = d.engaged = eng;
  }
  for (const o of ps) {
    const eng = o.engaged; if (!eng || eng.o !== o) continue;
    const d = eng.d; eng.t += dt;
    if (eng.t > eng.shed || o.state !== 'up' || d.state !== 'up' || !o.block) {
      o.engaged = d.engaged = null; d.ai.freeUntil = sim.t + 0.7;
      continue;
    }
    let nx = d.p.x - o.p.x, nz = d.p.z - o.p.z; const L = hypot2(nx, nz) || 1; nx /= L; nz /= L;
    // forces along each man's intention, traded through the pads
    const want = hypot2(d.cmd.x, d.cmd.z) || 1;
    const fd = 380 + 5.2 * (d.rt.strength ?? 70), fo = (eng.pass ? 400 : 470) + 5.4 * (o.rt.strength ?? 70);
    let bx, bz;
    if (eng.pass) { bx = nx; bz = nz; } else { const m = hypot2(o.block.x, o.block.z) || 1; bx = o.block.x / m; bz = o.block.z / m; }
    const fx = (d.cmd.x / want) * fd + bx * fo, fz = (d.cmd.z / want) * fd + bz * fo, M = o.mass + d.mass;
    const vx = (o.v.x * o.mass + d.v.x * d.mass) / M + (fx / M) * dt, vz = (o.v.z * o.mass + d.v.z * d.mass) / M + (fz / M) * dt;
    const drag = Math.exp(-2.6 * dt);
    o.v.x = d.v.x = vx * drag; o.v.z = d.v.z = vz * drag;
    // the rusher works an edge: slide around the block
    const tx = -nz, tz = nx, side = Math.sign((d.cmd.x * tx + d.cmd.z * tz) || 1), slide = 0.55 * (eng.t / eng.shed);
    d.p.x += tx * side * slide * dt; d.p.z += tz * side * slide * dt;
    o.p.x += o.v.x * dt; o.p.z += o.v.z * dt; d.p.x += d.v.x * dt; d.p.z += d.v.z * dt;
    const gap = 0.78, e = (Math.hypot(d.p.x - o.p.x, d.p.z - o.p.z) - gap) * 0.5;
    o.p.x += nx * e; o.p.z += nz * e; d.p.x -= nx * e; d.p.z -= nz * e;
    o.yaw = headingOf(nx, nz); d.yaw = headingOf(-nx, -nz);
  }
}

