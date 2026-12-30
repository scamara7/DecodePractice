// A ball on the ground. How it gets there: a hit on the arm that carries it. And what everybody near it does then: they throw themselves
// on it, it slips away from under the first of them, and in the end one of them has it. Only a man with nobody near picks it up and runs.
import { clamp, clamp01, hypot2, lerp } from '../core/math.js';
import { setState } from './player.js';
import { makeBody, gather } from './tackle.js';
import { call } from './impact.js';
import { PART } from './body.js';

const R = (e, k, d = 65) => ((e.rt && e.rt[k]) ?? d) / 100;
/** Seconds after which a man who had it under him and lost it may try again, how near his chest or his arms have to come, and how long it may go on. */
const AGAIN = 0.35, REACH = 0.40, LONG = 2;
/** With an opponent two steps away: who would rather pick it up and run than fall on it. */
const SCOOP = { OT: 0.05, OG: 0.05, C: 0.05, DT: 0.12, DE: 0.3, QB: 0 };

/** Does the ball come out? Mostly not. nx nz: the way the hit goes. A hard one from the side of the arm that has the ball is the worst. */
export function loosen(sim, d, c, J, hard, strip, nx, nz) {
  if (!c.hasBall || sim.play.special === 'dead') return; const carry = c.carry ? c.carry.loose : 0.1, caught = sim.play.caught && sim.play.t - sim.play.caught.t < 0.35 && sim.play.caught.by === c.id;
  if (caught) { // still securing it: a hit now is a breakup, not a fumble
    const p = clamp01((J - 60) / 420) * (0.9 - 0.55 * R(c, 'contested')) * (hard ? 1.25 : 1); if (sim.rng.phys.chance(p)) spill(sim, c, d, J, 'jarred');
    return;
  }
  const left = -(nx * Math.cos(c.yaw) - nz * Math.sin(c.yaw)), arm = c.ai.ballArm === 'L' ? left : -left; // 1: he comes from the side where the ball is
  const p = (0.0022 + 0.062 * Math.pow(clamp01(J / 650), 2.5) + 0.014 * carry) * (1 + 0.7 * clamp(arm * 1.4, -0.6, 1)) * lerp(1.9, 0.45, R(c, 'carrying', 80)) * (hard ? 1.7 : strip ? 7 : 1) * (c.slot === 'QB' ? 2.4 : 1); // hands at the ball and not round the man: now and then it works, mostly he is gone
  if (sim.rng.phys.chance(p)) spill(sim, c, d, J, 'fumble');
}
export function spill(sim, c, d, J, how) {
  const b = sim.ball, r = sim.rng.phys, s = Math.min(5, 1.5 + J / 180); c.hasBall = false; b.holder = -1; b.t = 0; b.bounces = 0; b.touched = true; b.cd = 0.45; b.tumble = 9; b.spin = 4; b.from = c.id; b.to = -1;
  const a = r.range(0, Math.PI * 2); b.v.x = c.v.x * 0.55 + Math.sin(a) * s * 0.6; b.v.z = c.v.z * 0.55 + Math.cos(a) * s * 0.6; b.v.y = r.range(0.4, 2.6);
  if (how === 'jarred') { b.state = 'air'; b.kind = 'pass'; b.live = false; sim.play.caught = null; c.ai.runner = false; c.ai.triedAt = sim.t; sim.emit('breakup', { by: d ? d.id : c.id, on: c.id }); return; }
  b.v.x += Math.sin(a) * 0.9; b.v.z += Math.cos(a) * 0.9; b.v.y = r.range(1.4, 3.9);           // it pops up where everybody can see it, and hops away
  b.state = 'loose'; b.kind = 'fumble'; b.live = true; sim.play.out = sim.t; c.ai.grabAt = sim.t + 0.9; if (d) d.ai.grabAt = sim.t + 0.55; sim.emit('fumble', { by: c.id, forced: d ? d.id : -1 }); // neither of the two knows at once where it is
  if (d) call(sim, c.slot === 'QB' && !c.ai.runner ? 'Strip sack' : 'Ball out', d, c, { J }, clamp01(0.5 + J / 1600));
}

/** Every tick as long as it lies there and counts. */
export function scramble(sim) {
  const b = sim.ball; if (b.kind === 'pass' || sim.play.dead || sim.t - (sim.play.out ?? -9) < 0.22) return; // an incompletion is dead, and so is the ball a man drops to celebrate; and nobody is that quick
  for (const e of sim.players) {
    if (!e.onField || sim.t < (e.ai.grabAt ?? 0)) continue;
    if (e.body) { // whoever lies there and gets an arm around it
      const X = e.body.X; let q = 9; for (const i of [PART.chest, PART.foreL, PART.foreR]) q = Math.min(q, Math.hypot(b.p.x - X[i * 3], b.p.y - X[i * 3 + 1], b.p.z - X[i * 3 + 2]));
      if (q < REACH && e.state === 'falling') { if (grab(sim, e, 0.24 + 0.36 * R(e, 'hands', 50))) return; } continue;
    }
    if (e.state !== 'up' || b.p.y > 1.2) continue; const x = b.p.x - e.p.x, z = b.p.z - e.p.z, D = hypot2(x, z) || 1e-3; if (D > 2.4) continue;
    let rival = 9; for (const o of sim.players) if (o.team !== e.team && o.onField && o.state !== 'down') rival = Math.min(rival, hypot2(o.p.x - b.p.x, o.p.z - b.p.z));
    if (rival > 3.2 || rival > 1.7 && (e.ai.scoop ??= sim.rng.phys.chance(SCOOP[e.pos] ?? 0.55))) { if (D < 0.6 && grab(sim, e, 0.62 + 0.3 * R(e, 'hands', 50))) return; continue; }
    const into = (e.v.x * x + e.v.z * z) / D; if (D < 0.75 + 0.17 * clamp(into, 0, 6)) pounce(sim, e, x / D, z / D, D);
  }
}
/** Chest first on top of it, with both arms: as fast as he has to be to come down on it and not two steps behind, whatever he ran with. D: how far off it is. */
function pounce(sim, e, x, z, D) {
  const b = makeBody(sim, e), rx = sim.ball.v.x, rz = sim.ball.v.z, t = 0.42, m = e.mass; setState(e, 'falling'); e.act = null; e.hurry = 1.1; gather(b);
  const vx = clamp(x * (D - 0.25) / t + rx, -5, 5) - e.v.x, vz = clamp(z * (D - 0.25) / t + rz, -5, 5) - e.v.z, turn = 1.9 * m;
  b.blow(vx * m + x * turn, -m * 0.7, vz * m + z * turn, e.p.x, 1.25 * e.ph.scale, e.p.z, 0.2); b.blow(-x * turn, 0, -z * turn, e.p.x, 0.25 * e.ph.scale, e.p.z, 0.3); e.ai.grabAt = sim.t + 0.12;
}
/** He has it, or it squirts out again. */
function grab(sim, e, p) {
  const b = sim.ball, r = sim.rng.phys; if (sim.t - (sim.play.out ?? sim.t) > LONG) p = 0.95;
  if (r.chance(p)) {
    let by = -1, q = 2.2; for (const o of sim.players) if (o.team !== e.team && o.onField) { const s = hypot2(o.p.x - e.p.x, o.p.z - e.p.z); if (s < q) { q = s; by = o.id; } }
    sim.giveBall(e); e.ai.runner = true; e.best = undefined; if (e.body && by >= 0) { e.touched = sim.t; e.touchedBy = by; e.body.down = null; } sim.emit('recover', { by: e.id }); return true;
  }
  const a = r.range(0, Math.PI * 2), s = r.range(1.3, 3.6); b.v.x = Math.sin(a) * s; b.v.z = Math.cos(a) * s; b.v.y = r.range(0.7, 2.4); b.p.y = Math.max(b.p.y, 0.15); b.tumble = 11; e.ai.grabAt = sim.t + AGAIN; sim.emit('squirt', { by: e.id, x: b.p.x, z: b.p.z }); return false;
}
