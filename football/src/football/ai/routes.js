// Running a route, and predicting where a man who is running one will be.
// The prediction is honest: a shadow of the receiver runs the same code with the same legs.
import { clamp, hypot2, wrap, headingOf } from '../../core/math.js';
import { stepMove, copyMotion } from '../../sim/move.js';
import { FIELD } from '../../core/units.js';

/** Speed a man can carry through a cut of angle a (radians): gentle bends cost nothing, a dig costs a lot. */
export function cutSpeed(e, a) {
  if (a < 0.45) return 99;
  const grip = e.ph.alat;                                  // sharper men carry more speed through the same break
  return clamp(Math.sqrt(grip * 1.15 / Math.max(0.25, Math.sin(Math.min(a, 1.9) / 2))), 2.4, 9);
}

/**
 * One tick of route running. st = { leg, t }, legs = world points { x, z, how }.
 * Writes e.cmd. Returns 'run', 'sit' or 'done'. Nobody runs through the lines: he slows down in time to stay on the grass, and what
 * is left of his speed takes him along the line.
 */
export function runRoute(e, legs, st, faceX, faceZ) {
  const how = follow(e, legs, st, faceX, faceZ), c = e.cmd, back = FIELD.END_Z - 1.1 - Math.abs(e.p.z), wide = FIELD.HALF_W - 1 - Math.abs(e.p.x), stop = 1.35 * e.ph.brake;
  if (c.z * e.p.z > 0 && back < 6) { const top = Math.sqrt(stop * Math.max(0, back)); if (Math.abs(c.z) > top) { c.z = Math.sign(c.z) * top; if (back < 1 && Math.abs(c.x) < 2) { c.x = Math.abs(e.p.x) > 3 ? -Math.sign(e.p.x) * 2.2 : 0; c.yaw = headingOf(faceX - e.p.x, faceZ - e.p.z); } } }
  if (c.x * e.p.x > 0 && wide < 6) { const top = Math.sqrt(stop * Math.max(0, wide)); if (Math.abs(c.x) > top) { c.x = Math.sign(c.x) * top; if (wide < 0.6 && Math.abs(c.z) < 2) c.yaw = headingOf(faceX - e.p.x, faceZ - e.p.z); } }
  return how;
}
function follow(e, legs, st, faceX, faceZ) {
  let i = st.leg;
  if (i >= legs.length) { // past the last point: keep going the way he was going
    const n = legs.length, a = legs[Math.max(0, n - 2)], b = legs[n - 1];
    const dx = b.x - (n > 1 ? a.x : e.p.x), dz = b.z - (n > 1 ? a.z : e.p.z), m = hypot2(dx, dz) || 1;
    e.cmd.x = dx / m * e.ph.vmax * 0.9; e.cmd.z = dz / m * e.ph.vmax * 0.9; e.cmd.yaw = null; e.cmd.sprint = 1; return 'done';
  }
  const L = legs[i], dx = L.x - e.p.x, dz = L.z - e.p.z, d = hypot2(dx, dz), v = hypot2(e.v.x, e.v.z);
  if (L.how === 'sit') {
    const s = Math.min(e.ph.vmax, Math.sqrt(2 * e.ph.brake * 0.75 * d));
    if (d > 0.12) { e.cmd.x = dx / d * s; e.cmd.z = dz / d * s; } else { e.cmd.x = e.cmd.z = 0; }
    e.cmd.yaw = headingOf(faceX - e.p.x, faceZ - e.p.z); e.cmd.sprint = 1;
    return 'sit';
  }
  const N = legs[i + 1];
  let limit = 99;
  if (N) {
    const a = Math.abs(wrap(headingOf(N.x - L.x, N.z - L.z) - headingOf(dx, dz)));
    const vc = L.how === 'cut' ? cutSpeed(e, a) : 99;
    limit = Math.sqrt(vc * vc + 2 * e.ph.brake * 0.72 * Math.max(0, d - 0.35));
    const lead = L.how === 'cut' ? 0.4 + v * 0.02 : 0.45 + v * 0.16;
    if (d < lead || (st.near !== undefined && d > st.near + 0.02 && d < 1.6)) { st.leg++; st.near = undefined; st.cutT = 0; return follow(e, legs, st, faceX, faceZ); }
    st.near = Math.min(st.near ?? 1e9, d);
  } else if (d < 0.6 + v * 0.1) st.leg++;
  const s = Math.min(e.ph.vmax, limit, L.how === 'ease' ? 4 : 99);
  e.cmd.x = dx / (d || 1) * s; e.cmd.z = dz / (d || 1) * s; e.cmd.yaw = null; e.cmd.sprint = 1;
  return 'run';
}

const ghost = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, a: { x: 0, z: 0 }, yaw: 0, yawRate: 0, cmd: { x: 0, z: 0, yaw: null, sprint: 1 }, stamina: 1, hasBall: false, state: 'up', ph: null, rt: null };
const gst = { leg: 0 };

function shadow(e) {
  const g = ghost;
  g.p.x = e.p.x; g.p.y = 0; g.p.z = e.p.z; g.v.x = e.v.x; g.v.y = 0; g.v.z = e.v.z; g.yaw = e.yaw; g.ph = e.ph; g.rt = e.rt; g.stamina = e.stamina; copyMotion(g, e);
  gst.leg = e.ai.route ? e.ai.route.leg : 0; gst.near = undefined; return g;
}

/** Where e will be in T seconds if nobody touches him. out {x, z, vx, vz}. */
export function predictMan(sim, e, T, out = {}) {
  const g = shadow(e), legs = e.ai.legs, h = 1 / 20; let t = 0;
  while (t < T - 1e-6) {
    const dt = Math.min(h, T - t);
    if (legs && e.ai.route) runRoute(g, legs, gst, e.p.x, sim.play.losZ);
    else { g.cmd.x = e.cmd.x; g.cmd.z = e.cmd.z; g.cmd.yaw = null; }
    stepMove(g, dt, sim.env); t += dt;
  }
  out.x = g.p.x; out.z = g.p.z; out.vx = g.v.x; out.vz = g.v.z;
  return out;
}

/**
 * How long until he comes out of his break (0 when he already has), and where he is `more` seconds after that. This is what
 * passer and receiver have practised together: the same route, the same legs, nobody in the way.
 */
export function untilBreak(sim, e, more = 0, out = {}) {
  const g = shadow(e), legs = e.ai.legs, last = Math.min(e.ai.open ?? 0, legs.length - 1), h = 1 / 20; let t = 0, at = -1;
  while (t < 5) { if (at < 0 && gst.leg > last) at = t; if (at >= 0 && t >= at + more) break; runRoute(g, legs, gst, e.p.x, sim.play.losZ); stepMove(g, h, sim.env); t += h; }
  out.t = at < 0 ? 5 : at; out.x = g.p.x; out.z = g.p.z; return out;
}
