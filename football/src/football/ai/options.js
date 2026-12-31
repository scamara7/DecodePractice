// Plays on which the quarterback makes up his mind after the snap. The line blocks a run. One defender is left alone on
// purpose, the key, and whatever he does is wrong:
//   key 'end'      nobody blocks the end on the back side. He runs after the back: the quarterback keeps it and goes where he was
//   key 'backer'   nobody blocks the linebacker on the back side. He steps up for the run: the ball goes over his head, behind him
//   key 'slot'     the man across from the slot has the run and the bubble, and only two legs
//
//   play.key    id of that man          play.kept    seconds after the snap when the quarterback pulled it to run
//   play.ride   when the ball was in the back's belly         play.gave   when he let it go      play.pulled  when he pulled it to throw
import { hypot2, lerp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, hold, eyes, yawTo } from './common.js';
import { startAct } from '../../sim/player.js';
import { carryOf } from '../../sim/moves.js';
import { openness, beginThrow } from './qb.js';
import { fitBrain } from './fit.js';
import { rushBrain } from './rush.js';
import { coverBrain } from './coverage.js';

const RIDE = 0.22;             // how long both have their hands on the ball
const _q = {}, _m = {}, _w = {}, _k = {};

/** The moment in which it is still open who will have the ball. */
export function inMesh(sim) { const p = sim.play, q = sim.players[p.qb]; return !!(p.off && p.off.option && p.off.kind === 'run' && q && q.hasBall && !q.ai.runner && p.gave === undefined); }

/** He pulls it out and runs. The back goes on as if he had it. */
export function keep(sim) {
  const p = sim.play, qb = sim.players[p.qb], rb = sim.slot('RB'), side = Math.sign(p.holeU) || 1; if (!inMesh(sim) || !p.off.option.keep) return false;
  p.kept = p.t; p.wantKeep = false; qb.ai.runner = true; qb.ai.aim = -side * 5.0; carryOf(qb).side = carryOf(qb).want = side > 0 ? 'L' : 'R'; if (!(qb.act && qb.act.name === 'handoff')) startAct(qb, 'handoff', 0.3); if (rb) { startAct(rb, 'takeHandoff', 0.4); rb.ai.decoy = p.t; }
  sim.emit('keep', { by: qb.id, to: rb ? rb.id : -1 }); return true;
}
/** He pulls it out and throws. From here on it is a pass for everybody, only the line does not know it yet. */
export function pull(sim, to = null) {
  const p = sim.play, qb = sim.players[p.qb]; if (!inMesh(sim) || !p.reads.length) return false;
  p.pulled = p.t; p.off = { ...p.off, kind: 'pass', drop: 'three' }; qb.ai.set = { x: qb.p.x, z: qb.p.z - p.dir * 0.8 }; if (to) { p.focus = to.id; p.focusT = 0; } const rb = sim.slot('RB'); if (rb) { startAct(rb, 'takeHandoff', 0.4); rb.ai.decoy = p.t; }
  sim.emit('fake', { by: qb.id, to: rb ? rb.id : -1 }); return true;
}

/** What the key is doing, as it looks from behind the line: is he coming for the back? */
export function coming(sim, k) {
  const p = sim.play, o = p.off.option, q = sim.toPlay(k.p.x, k.p.z, _k), side = Math.sign(p.holeU) || 1, vu = -k.v.x * p.dir * side, vd = k.v.z * p.dir; if (k.state !== 'up') return false;
  return o.key === 'end' ? vu > 1.7 || q.u * side > -2.3 * YD : vd < -1.5 || q.d < 2.6 * YD;
}

/** The back has reached him. Returns true as long as the ball is in both their hands, or gone another way. */
export function ride(sim, rb, qb) {
  const p = sim.play, cpu = sim.settings.user !== qb.team || sim.settings.auto;
  if (p.ride === undefined) { p.ride = p.t; startAct(qb, 'handoff', 0.62); }
  const w = sim.toWorld(p.holeU * YD, 0.5 * YD, _m); seek(rb, w.x, w.z, 4.7); rb.cmd.low = 0.4; eyes(rb, w.x, 1.2, w.z + p.dir * 4);
  if (p.wantKeep && keep(sim)) return true;
  if (p.t - p.ride < RIDE) return true;
  if (cpu && p.key >= 0) {
    const k = sim.players[p.key], iq = (qb.rt.awareness ?? 70) / 100; let comes = coming(sim, k); if (sim.rng.ai.chance(lerp(0.36, 0.05, iq))) comes = !comes; // some of them he reads wrong
    if (comes && p.off.option.keep) return keep(sim);
    if (comes) for (const id of p.reads) { const r = sim.players[id], o = r.ai.legs ? openness(sim, qb, r, 0) : null; if (o && o.gap > -1.2 && o.value > 2.7 && (o.ready || o.gap > 1.5)) { pull(sim, r); beginThrow(sim, qb, r, 0.75); return true; } }
  }
  p.gave = p.t; return false;
}

/** The quarterback until the back is there: feet still, eyes on the one man nobody blocks. */
export function optionPasser(sim, e) {
  const p = sim.play, k = sim.players[p.key], rb = sim.slot('RB'), yaw = k ? lerpYaw(e, k, p) : null; if (p.ride !== undefined && p.off.option.keep) { const w = sim.toWorld(-(Math.sign(p.holeU) || 1), 0, _w); seek(e, e.p.x + Math.sign(w.x - p.ballX) * 3, e.p.z, 2.1, { yaw }); } else hold(e, yaw); // with the ball in the back's belly his weight already goes the other way if (k) eyes(e, k.p.x, 1.2, k.p.z); if (!rb || p.t > 2.2) e.ai.runner = true; // the back never came
}
function lerpYaw(e, k, p) { const ahead = p.dir > 0 ? 0 : Math.PI, y = yawTo(e, k.p.x, k.p.z), d = Math.atan2(Math.sin(y - ahead), Math.cos(y - ahead)); return ahead + d * 0.55; }

/** He has kept it: behind the man who chases the back, then straight up through the place that man came from. */
export function keepPath(sim, e) {
  const p = sim.play, side = Math.sign(p.holeU) || 1, q = sim.toPlay(e.p.x, e.p.z, _q), out = -q.u * side / YD, k = sim.players[p.key]; if (!k || p.t > p.kept + 1.1 || q.d > -0.8 * YD) return false;
  const m = sim.toPlay(k.p.x + k.v.x * 0.25, k.p.z + k.v.z * 0.25, _m), wide = -m.u * side / YD, waits = !coming(sim, k) && wide > out + 0.8, clear = out > wide + 1.1 && out > 1.6; if (waits || clear) return false; // nobody left to go round: from here he reads the field like any runner
  const w = sim.toWorld(-side * (out + 3.4) * YD, (Math.max(-5, q.d / YD) + 0.9) * YD, _w); seek(e, w.x, w.z, 99); eyes(e, w.x, 1.4, w.z + p.dir * 9); e.cmd.sprint = 1; return true;
}

/** The back without the ball: into the hole with both arms closed, for as long as anybody believes it. */
export function decoy(sim, e) {
  const p = sim.play, since = e.ai.decoy === undefined ? 9 : p.t - e.ai.decoy; if (since > 0.75) return false;
  const w = sim.toWorld(p.holeU * YD, 2 * YD, _m); seek(e, w.x, w.z, 6); e.cmd.low = 0.6; return true;
}

/** The man they left alone. Whether he goes for the back or waits is a gamble, and a good one does not show it before he has to. */
export function keyBrain(sim, e, dt) {
  const p = sim.play, o = p.off.option, a = e.ai, qb = sim.players[p.qb], rb = sim.slot('RB'); if (!o || e.id !== p.key || !rb) return false;
  if (a.crash === undefined) a.crash = sim.rng.ai.chance(o.key === 'end' ? 0.56 : 0.5);
  const open = p.kept === undefined && p.pulled === undefined && p.gave === undefined;
  if (o.key === 'end') {
    if (!open && !(a.crash && p.kept !== undefined && p.t < p.kept + 0.22)) return false;
    if (p.t < 0.24) { rushBrain(sim, e, dt); return true; }
    if (a.crash) { seek(e, rb.p.x + rb.v.x * 0.3, Math.abs(rb.p.z - p.losZ) > 1.2 ? rb.p.z + p.dir * 0.9 : rb.p.z); eyes(e, rb.p.x, 1.1, rb.p.z); if (p.gave !== undefined && hypot2(rb.p.x - e.p.x, rb.p.z - e.p.z) < 1.6) e.tackle = { on: rb.id, style: 'wrap' }; return true; }
    const s = Math.sign(e.p.x - p.ballX) || 1; seek(e, p.ballX + s * 5.0 * YD, p.losZ - p.dir * 0.5, 3.0, { stop: true, yaw: yawTo(e, qb.p.x, qb.p.z) }); eyes(e, qb.p.x, 1.2, qb.p.z); return true;
  }
  if (!open || p.t < 0.30) return false;
  if (a.crash) { fitBrain(sim, e, rb); e.tackle = null; } else coverBrain(sim, e, dt); return true;
}

/** Everybody else sees a run, and goes on seeing it until the ball comes out from behind the back: most of a second. */
export function fooled(sim, e) {
  const p = sim.play, since = p.kept ?? p.pulled; if (since === undefined) return false; const a = e.ai;
  if (a.late === undefined) { const deep = (sim.players[p.qb].p.z - e.p.z) * p.dir < -12; a.late = e.id === p.key ? (a.crash ? 0.3 : 0) : Math.max(0.1, lerp(1.45, 0.7, (e.rt.playRec ?? 70) / 100) + sim.rng.ai.normal(0, 0.14)) * (deep ? 0.7 : 1); }
  return p.t < since + a.late;
}
