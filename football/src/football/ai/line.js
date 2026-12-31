// Blocking brains: pass protection, run blocks, and anyone who becomes a blocker for a man with the ball.
import { clamp, hypot2, lerp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, hold, yawTo, eyes, intercept, skirt } from './common.js';
import { handOver } from '../../sim/blocks.js';
import { convoyBrain, claimed, marks } from './screens.js';

const _o = {}, _q = {};
export const LINEMEN = new Set(['LT', 'LG', 'C', 'RG', 'RT']);

export function lineBrain(sim, e, dt) { return sim.play.off.kind === 'run' || sim.play.off.option && e.ai.job ? runBlock(sim, e) : passBlock(sim, e); } // on a run-pass option they never learn that it was a pass

export function passBlock(sim, e) {
  if (e.ai.convoy && convoyBrain(sim, e)) return;
  const qb = sim.players[sim.play.qb], g = e.engaged; let r = e.ai.manId !== undefined ? sim.players[e.ai.manId] : null; if (r && r.state !== 'up') r = e.ai.manId = null;
  // half a man, or nobody: look for work. Whoever has come free and has not got past him yet is his
  if (!g || g.lead) { const mine = r && !g && !(r.engaged && r.engaged.o !== e); if (!mine || past(e, r, qb)) { const x = spare(sim, e, qb); if (x) return protect(sim, e, x, qb); } }
  if (!r && !g && e.slot === 'RB') { // a back who protects waits in front of the passer and takes whoever comes through
    const S = qb.ai.set || qb.p, t = nearestRusher(sim, e, qb), side = t ? Math.sign(t.p.x - S.x) || 1 : 1; seek(e, S.x + side * 1.1, Math.min(0, (qb.p.z - sim.play.losZ) * sim.play.dir + 2.6) * sim.play.dir + sim.play.losZ, 5, { stop: true, yaw: t ? yawTo(e, t.p.x, t.p.z) : null }); if (t) eyes(e, t.p.x, 1.4, t.p.z); return;
  }
  if (!r) r = g ? g.d : nearestRusher(sim, e, qb);
  if (!r) { hold(e, sim.play.dir > 0 ? 0 : Math.PI); return; }
  protect(sim, e, r, qb);
}
const past = (e, r, qb) => hypot2(e.p.x - qb.p.x, e.p.z - qb.p.z) > hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z) + 0.8;
/** A rusher nobody has a hand on, whose way to the passer leads past this man. */
export function spare(sim, e, qb, far = 5, alone = false) {
  let best = null, bd = far;
  for (const d of sim.defense()) {
    if (d.state !== 'up' || d.engaged || !d.assign || d.assign.do !== 'rush' || d.ai.left || past(e, d, qb) || alone && claimed(sim, e, d)) continue;
    const s = hypot2(d.p.x - e.p.x, d.p.z - e.p.z) + (claimed(sim, e, d) ? 2.2 : 0); if (s < bd) { bd = s; best = d; }
  }
  return best;
}
function protect(sim, e, r, qb) {
  e.block = { on: r.id, kind: 'pass', x: 0, z: 0 };
  // give ground first and stay between the rusher and the spot where the quarterback will stand: tackles kick back to
  // meet a wide man on his arc, guards and centre stay firmer. Once he is past, turn and run him by the pocket
  const play = sim.play, dir = play.dir, S = qb.ai.set || qb.p, sx = (S.x + qb.p.x) / 2, sz = (S.z + qb.p.z) / 2, late = hypot2(r.p.x - sx, r.p.z - sz) < hypot2(e.p.x - sx, e.p.z - sz) - 0.2;
  const ahead = late ? 0.42 : 0.26, rx = r.p.x + r.v.x * ahead, rz = r.p.z + r.v.z * ahead, dx = sx - rx, dz = sz - rz, d = hypot2(dx, dz) || 1, gap = Math.min(0.85, d * 0.4), x = rx + dx / d * gap, z = rz + dz / d * gap;
  const out = e.slot === 'LT' || e.slot === 'RT' ? clamp((Math.abs(r.p.x - play.ballX) / YD - 3.4) / 1.8, 0, 1) : 0, first = Math.min(1.0 + 1.3 * out, 0.9 + play.t * 3.4) * YD, fire = play.off.pa && play.t < 0.8 - 0.55 * out && !late, depth = fire ? -0.35 * YD : clamp((z - play.losZ) * dir, late ? -10 * YD : -(4.4 + 2.6 * out) * YD, -first); if (fire) e.cmd.low = 0.6; // a run fake: he comes off the ball first
  // somebody who is still on his way is met where he will cross that depth: the way he runs, and from far away the way to the passer. Out where he is now, he goes past on the inside
  const zz = play.losZ + dir * depth, far = (r.p.z - zz) * dir, xx = late || far < 0.4 ? x : lerp(r.p.x + r.v.x * Math.min(0.9, far / Math.max(2.5, -r.v.z * dir)), lerp(r.p.x, sx, clamp(far / Math.max(0.5, (r.p.z - sz) * dir), 0, 0.75)), clamp((far - 1.8) / 2.2, 0, 0.85));
  seek(e, xx, zz, late ? 99 : 4.9, { stop: !late, yaw: late ? null : yawTo(e, r.p.x, r.p.z) });
  eyes(e, r.p.x, 1.4, r.p.z);
}
function nearestRusher(sim, e, qb) {
  let best = null, bd = 6.5;
  for (const d of sim.defense()) {
    if (d.state !== 'up' || !d.assign || d.assign.do !== 'rush') continue;
    const q = hypot2(d.p.x - e.p.x, d.p.z - e.p.z) + (d.engaged ? 1.8 : 0) + (past(e, d, qb) ? 2 : 0);
    if (q < bd) { bd = q; best = d; }
  }
  return best;
}

/** Run blocking: his job comes from playbook/blocking.js. Pull, double, climb, then drive his man out of the way. */
export function runBlock(sim, e) {
  const job = e.ai.job, play = sim.play, t = play.t, c = sim.carrier(), run = c && c.ai.runner && (c.p.z - play.losZ) * play.dir > 1.5;
  if (!job) return e.pos === 'WR' ? stalk(sim, e) : blockFor(sim, e, c || sim.players[play.qb]);
  if (play.off.scheme === 'draw' && t < 1.1) return passBlock(sim, e); // they are to come up the field: he shows them a pass until the back has the ball
  if (job.pull && job.pull.length) {
    const p = job.pull[0], w = sim.toWorld(p.u * YD, p.d * YD, _q), m = job.man !== undefined ? sim.players[job.man] : null;
    if (m && hypot2(m.p.x - e.p.x, m.p.z - e.p.z) < 1.8) job.pull.length = 0;
    else { if (seek(e, w.x, w.z, 99, { yaw: job.pull.length > 1 ? null : play.dir > 0 ? 0 : Math.PI }) < 0.9) job.pull.shift(); return; }
  }
  let d = job.man !== undefined ? sim.players[job.man] : null; if (d && (d.state !== 'up' || run && behind(sim, e, d, c))) { d = null; job.man = undefined; }
  // The double team first. Both have their eyes on the linebacker: when he comes down it is over, and the one he comes to takes him
  if (job.help !== undefined) {
    const h = sim.players[job.help], way = (o) => hypot2(d.p.x + d.v.x * 0.4 - o.p.x, d.p.z + d.v.z * 0.4 - o.p.z), near = d ? way(e) : 99, soon = d && d.v.z * play.dir < -1.5 ? 3.3 : 2.6, G = e.engaged, mate = d && G && G.d === h ? (G.lead ? G.lead.o : G.help) : null, J = mate && mate.ai.job;
    if (J && J.man === h.id && way(mate) < Math.min(soon, near - 0.25)) { J.man = job.man; J.help = undefined; J.until = Math.max(0.01, t); job.man = h.id; job.help = undefined; d = h; }
    else if (h.state === 'up' && t < job.until && near > soon) d = h; else { job.help = undefined; job.until = Math.min(job.until, t); }
  }
  let g = e.engaged; if (g && !g.lead && g.help && job.man !== undefined && job.man !== g.d.id && t >= (job.until || 0.55) && handOver(g)) g = null; // the partner has him now
  if (g && !g.lead) d = g.d;                       // hands on a man: finish him
  if (!d) d = g ? g.d : nextMan(sim, e, c);
  if (!d) return seek(e, e.p.x, e.p.z + play.dir * 3, 4);
  const p = sim.toPlay(d.p.x, d.p.z, _q), man = d.id === job.man || d.id === job.help;
  let pu = job.push.u, pd = job.push.d;
  if (!man || p.d > 2.5 * YD) { const s = Math.sign(p.u - play.holeU * YD) || 1; pu = s * 0.7; pd = 0.7; }
  const w = -play.dir * pu, z = play.dir * pd; e.block = { on: d.id, kind: 'drive', x: w, z };
  if (e.engaged) return;
  // get between him and the hole: aim at the shoulder on the side the ball is going
  const i = intercept(e, d, _o), far = hypot2(d.p.x - e.p.x, d.p.z - e.p.z); i.x -= w * Math.min(0.5, far * 0.3); i.z -= z * 0.2; if (far > 1.6) skirt(sim, e, i, d.id, 0.7); seek(e, i.x, i.z, 99, { yaw: yawTo(e, d.p.x, d.p.z) }); e.cmd.low = 0.6;
  eyes(e, d.p.x, 1.3, d.p.z);
}
const behind = (sim, e, d, c) => (d.p.z - c.p.z) * sim.play.dir < -1.5;
/** Nobody left on his card: the most dangerous free man near the hole. */
function nextMan(sim, e, c) {
  let best = null, bd = 9; const hole = sim.toWorld(sim.play.holeU * YD, 4 * YD, _q), x = c && c.ai.runner ? c.p.x : hole.x, z = c && c.ai.runner ? c.p.z + sim.play.dir * 3 : hole.z;
  for (const q of sim.defense()) {
    if (q.state !== 'up' || q.engaged || (q.p.z - e.p.z) * sim.play.dir < -1.2) continue;
    const s = hypot2(q.p.x - e.p.x, q.p.z - e.p.z) + 0.5 * hypot2(q.p.x - x, q.p.z - z); if (s < bd) { bd = s; best = q; }
  }
  return best;
}
/** What a receiver on a run stands in front of: the hole, or on the back side of an option the way the quarterback would come, and then the man with the ball himself. */
function shield(sim, e, h) {
  const p = sim.play, s = Math.sign(p.holeU) || 1, r = sim.carrier(), o = p.off.option; if (o && o.keep && p.gave === undefined && sim.toPlay(e.p.x, e.p.z, _o).u * s < 0) sim.toWorld(-s * 5 * YD, 1.5 * YD, h);
  if (!r || !r.ai.runner || r.team !== e.team || (r.p.z - p.losZ) * p.dir < -3.2) return; h.x = r.p.x + r.v.x * 0.45; h.z = r.p.z + r.v.z * 0.45 + p.dir * 0.8;
}
/** Receivers on a run or a screen: get in the way of the nearest defensive back and stay there. */
export function stalk(sim, e) {
  let best = e.engaged ? e.engaged.d : null, bd = best ? 0.8 : 14; const mark = sim.play.off.screen ? marks(sim).on.get(e.id) : undefined;
  if (!best && mark !== undefined) { const q = sim.players[mark]; if (q.state === 'up' && !q.engaged) { best = q; bd = hypot2(q.p.x - e.p.x, q.p.z - e.p.z); } }
  if (!best) for (const q of sim.defense()) { if (q.state !== 'up' || q.engaged || (q.p.z - sim.play.losZ) * sim.play.dir < 1.5) continue; const s = hypot2(q.p.x - e.p.x, q.p.z - e.p.z) + (claimed(sim, e, q) ? 5 : 0); if (s < bd) { bd = s; best = q; } }
  if (!best) return hold(e); const c = mark !== undefined ? sim.players[sim.play.reads[0]] : null, h = sim.toWorld(sim.play.holeU * YD, 5 * YD, _q); if (c) { h.x = c.p.x + c.v.x * 0.35 + (h.x - c.p.x) * 0.25; h.z = c.p.z + c.v.z * 0.35; } else shield(sim, e, h);
  // to where the man will be: one who has already left for the ball is not blocked by running after him
  const go = hypot2(best.v.x, best.v.z), lead = e.engaged ? 0 : clamp(bd / 8, 0, 0.8), bx = best.p.x + best.v.x * lead, bz = best.p.z + best.v.z * lead, dx = h.x - bx, dz = h.z - bz, m = hypot2(dx, dz) || 1;
  e.block = { on: best.id, kind: 'drive', x: -dx / m, z: -dz / m }; const g = Math.min(1.1, bd * 0.4); seek(e, bx + dx / m * g, bz + dz / m * g, bd > 5 || go > 2.6 && bd > 1.3 ? 99 : 4.5, { yaw: yawTo(e, best.p.x, best.p.z) }); eyes(e, best.p.x, 1.4, best.p.z);
}

export function blockFor(sim, e, c) {
  let best = e.engaged ? e.engaged.d : null, bd = 12;
  if (!best) for (const q of sim.defense()) {
    if (q.state !== 'up' || q.engaged) continue;
    const a = hypot2(q.p.x - e.p.x, q.p.z - e.p.z), b = hypot2(q.p.x - c.p.x, q.p.z - c.p.z), s = a + 0.35 * b + (claimed(sim, e, q) ? 4 : 0) + ((q.p.z - c.p.z) * sim.play.dir < -1.5 ? 6 : 0); // a man the ball has passed is not worth a block
    if (s < bd) { bd = s; best = q; }
  }
  if (!best) return seek(e, c.p.x, c.p.z + sim.play.dir * 6, 6);
  const dx = best.p.x - c.p.x, dz = best.p.z - c.p.z, m = hypot2(dx, dz) || 1;
  e.block = { on: best.id, kind: 'drive', x: dx / m, z: dz / m };
  const i = intercept(e, best, _o);
  seek(e, i.x - dx / m * 0.5, i.z - dz / m * 0.5);
}

/** The runner is held up in front of him, and he has nobody to block: he gets behind him and puts his shoulder into his back (tackle.js: heave). */
export function pushPile(sim, e, c) {
  const dir = sim.play.dir, x = c.p.x - e.p.x, z = c.p.z - e.p.z; e.ai.heave = -1; if (e.engaged || !c.holds || !c.holds.length || x * x + z * z > 9 || z * dir < 0.1) return false;
  e.ai.heave = c.id; seek(e, c.p.x - x * 0.25, c.p.z - dir * 0.58, 5.5, { yaw: yawTo(e, c.p.x, c.p.z) }); eyes(e, c.p.x, 1.1, c.p.z); return true;
}
