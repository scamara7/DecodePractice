// Receivers: running the route, and going to get the ball once it is thrown.
import { hypot2, clamp, headingOf, wrap } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { runRoute } from './routes.js';
import { LINEMEN, blockFor, passBlock, stalk, spare } from './line.js';
import { lure, convoyBrain } from './screens.js';
import { timeToCover } from '../../sim/move.js';
import { speedOf } from '../../sim/player.js';
import { predictBall } from '../../sim/ball.js';

const _b = { x: 0, y: 0, z: 0 };

export function routeBrain(sim, e) {
  const qb = sim.players[sim.play.qb];
  if (!e.ai.legs) return hold(e, yawTo(e, qb.p.x, qb.p.z));
  if (e.ai.wait && sim.play.t < (sim.play.faked ?? 0) + e.ai.wait) return e.ai.kind === 'screen' ? lure(sim, e) : passBlock(sim, e); // he blocks first, or acts as if
  // a back who checks the rush first and finds a man nobody has: he stays, and the passer has one receiver less
  if (e.ai.wait && !e.ai.route && e.slot === 'RB' && e.ai.kind !== 'screen' && (e.engaged || spare(sim, e, qb, 7, true))) { e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; return passBlock(sim, e); }
  if (!e.ai.route) e.ai.route = { leg: 0 };
  if (e.ai.loose || broken(sim, e, qb)) return getOpen(sim, e, qb);
  if (e.ai.option && !e.ai.chosen) choose(sim, e, qb);
  settle(sim, e, qb);
  const s = runRoute(e, e.ai.legs, e.ai.route, qb.p.x, qb.p.z);
  if (sells(e, e.ai.legs, e.ai.route.leg)) return;
  if (s !== 'run' || e.ai.route.leg > 0) eyes(e, qb.p.x, 1.7, qb.p.z, 0.8);
  else eyes(e, e.p.x + e.v.x * 3, 1.6, e.p.z + e.v.z * 3, 0.6);
}

/** The last strides before a hard break: head and shoulders go the wrong way first. */
function sells(e, legs, i) {
  const L = legs[i], N = legs[i + 1], v = hypot2(e.v.x, e.v.z); if (!N || L.how !== 'cut' || N.how === 'sit' || v < 3 || hypot2(L.x - e.p.x, L.z - e.p.z) > 0.4 + 0.38 * v) return false;
  const h = headingOf(e.v.x, e.v.z), a = wrap(headingOf(N.x - L.x, N.z - L.z) - h); if (Math.abs(a) < 0.35) return false;
  const to = h - Math.sign(a) * 0.9; eyes(e, e.p.x + 8 * Math.sin(to), 1.5, e.p.z + 8 * Math.cos(to), 1, 0.32); return true;
}

/** The play has broken down: he has run his route, and the man with the ball is out of the pocket or has stood there longer than anybody planned. */
function broken(sim, e, qb) {
  const p = sim.play, a = e.ai; if (!qb.hasBall || qb.ai.runner || p.off.screen || a.kind === 'screen' || p.t < 2.3 || a.route.leg <= (a.open ?? 0) && a.legs[a.route.leg]?.how !== 'sit') return false;
  return p.t > (p.off.drop === 'three' ? 3.4 : 4.1) + (p.faked ? 0.6 : 0) || Math.abs(qb.p.x - (p.off.boot && qb.ai.set ? qb.ai.set.x : p.ballX)) > 5.5;
}
/**
 * Then everybody finds his own way to the ball. Who is deep comes back to it, who is short goes past his man, the others run along at the depth
 * they have, to the side the passer runs to, and each of them where nobody stands. It is written as a route, so the passer knows where he will be.
 */
function getOpen(sim, e, qb) {
  const p = sim.play, a = e.ai, dir = p.dir; if (!a.loose || sim.t > a.loose) {
    a.loose = sim.t + 0.35; const roll = Math.abs(qb.v.x) > 1.5 ? Math.sign(qb.v.x) : Math.abs(qb.p.x - p.ballX) > 4 ? Math.sign(qb.p.x - p.ballX) : 0, d = (e.p.z - p.losZ) * dir / YD, wish = d > 17 ? d - 6 : d < 6 ? d + 8 : d; let best = -1e9, bx = e.p.x, bz = e.p.z;
    for (let i = -3; i <= 3; i++) for (let k = -1; k <= 1; k++) {
      const x = clamp(e.p.x + (i * 2.2 + roll * 2) * YD, -FIELD.HALF_W + 1.2, FIELD.HALF_W - 1.2), z = clamp(p.losZ + dir * (wish + k * 3) * YD, -FIELD.END_Z + 1.2, FIELD.END_Z - 1.2); let room = 7, crowd = 0;
      for (const q of sim.players) { if (q === e || !q.onField || q.state !== 'up' || LINEMEN.has(q.slot)) continue; const s = hypot2(q.p.x + q.v.x * 0.4 - x, q.p.z + q.v.z * 0.4 - z) / YD; if (q.team !== e.team) room = Math.min(room, s); else if (q !== qb && s < 6) crowd += (6 - s) * 0.3; }
      const v = room - crowd - 0.16 * hypot2(x - e.p.x, z - e.p.z) - 0.10 * Math.max(0, hypot2(x - qb.p.x, z - qb.p.z) / YD - 22); if (v > best) { best = v; bx = x; bz = z; }
    }
    a.legs = [{ x: bx, z: bz, how: 'sit' }]; a.route = { leg: 0 }; a.open = 0; if (a.kind === 'deep' && d < 20) a.kind = 'mid';
  }
  runRoute(e, a.legs, a.route, qb.p.x, qb.p.z); eyes(e, qb.p.x, 1.7, qb.p.z);
}

/**
 * An option route: at the top of it he looks at the man closest to him. Somebody tight on him: break away from the side he
 * is on. Nobody tight: sit down where the space is. The passer reads the same thing, so both know where the ball goes.
 */
function choose(sim, e, qb) {
  const a = e.ai, L = a.legs[0], D = hypot2(L.x - e.p.x, L.z - e.p.z); if (D > 1.9 * YD || a.route.leg > 0) return; a.chosen = true;
  if (a.option === 'flat') { // to the corner: with somebody waiting deep over it he runs it flatter and stays in front of him, with nobody there he keeps climbing
    const o = a.outward, dir = sim.play.dir, to = (x, z) => ({ x: clamp(L.x + o * x * YD, -FIELD.HALF_W + 0.9, FIELD.HALF_W - 0.9), z: L.z + dir * z * YD, how: 'run' });
    for (const d of sim.defense()) { const w = (d.p.x - e.p.x) * o / YD; if (d.state === 'up' && (d.p.z - e.p.z) * dir > 4.5 * YD && w > -4 && w < 14) { a.legs[1] = to(9, 5.5); a.legs[2] = to(19, 8.5); return; } }
    return;
  }
  let near = 4.6, m = null; for (const d of sim.defense()) { if (d.state !== 'up' || d.engaged || (d.p.z - e.p.z) * sim.play.dir < -1.5) continue; const q = hypot2(d.p.x + d.v.x * 0.25 - e.p.x, d.p.z + d.v.z * 0.25 - e.p.z); if (q < near) { near = q; m = d; } }
  if (!m) return; const out = a.outward || 1, side = (m.p.x + m.v.x * 0.2 - e.p.x) * out, dir = sim.play.dir;          // > 0: he stands between him and the sideline
  const go = side > 0 ? -out : out, wide = go === out ? 11 : 14; a.legs[1] = { x: clamp(L.x + go * wide * YD, -FIELD.HALF_W + 0.9, FIELD.HALF_W - 0.9), z: L.z + dir * 0.5 * YD, how: 'run' }; void qb;
}

/**
 * A route that stops does not stop on a spot, it stops in a window: he looks who stands between him and the passer and
 * slides to the side where the ball can get to him. Against a man on his back there is nothing to slide to.
 */
function settle(sim, e, qb) {
  const a = e.ai, legs = a.legs, i = legs.length - 1, L = legs[i]; if (L.how !== 'sit' || a.route.leg < i - 1 || sim.t < (a.settleAt ?? 0)) return;
  const D = hypot2(L.x - e.p.x, L.z - e.p.z); if (a.route.leg < i && D > 3.5 * YD) return; a.settleAt = sim.t + 0.2; if (!a.sit) a.sit = { x: L.x, z: L.z };
  const read = 0.5 + 0.5 * ((e.rt.route ?? 75) / 100); let best = -1e9, bx = L.x;
  for (let k = -3; k <= 3; k++) {
    const x = clamp(a.sit.x + k * 0.9 * YD, -FIELD.HALF_W + 1.5, FIELD.HALF_W - 1.5), dx = x - qb.p.x, dz = L.z - qb.p.z, l = hypot2(dx, dz) || 1; let near = 4.2;
    for (const d of sim.defense()) {
      if (d.state !== 'up' || d.engaged) continue; const ox = d.p.x + d.v.x * 0.3 - qb.p.x, oz = d.p.z + d.v.z * 0.3 - qb.p.z, al = clamp((ox * dx + oz * dz) / l, l * 0.6, l), q = hypot2(ox - dx / l * al, oz - dz / l * al); if (q < near) near = q;
    }
    const v = near * read - Math.abs(k) * 0.22 - Math.abs(x - L.x) * 0.12; if (v > best) { best = v; bx = x; }
  }
  L.x = bx;
}

export function ballInAirOffense(sim, e) {
  const b = sim.ball, me = b.to === e.id; if (b.touched && tipped(sim, e)) return;
  if (!me) { // everyone else turns into a blocker near the catch
    const r = b.to >= 0 ? sim.players[b.to] : null;
    if (e.ai.stalk) return stalk(sim, e);
    if (e.ai.convoy && convoyBrain(sim, e)) return;
    if (r && !LINEMEN.has(e.slot)) return blockFor(sim, e, r);
    return hold(e, yawTo(e, b.p.x, b.p.z));
  }
  if (e.ai.kind === 'screen') { const d = hypot2(b.target.x - e.p.x, b.target.z - e.p.z), left = Math.max(0.1, b.flight - b.t); seek(e, b.target.x, b.target.z, Math.max(d / left, 1.2)); return eyes(e, b.p.x, b.p.y, b.p.z); } // it is thrown soft to a spot: be there when it comes, not before
  playBall(sim, e);
}

/** Somebody has had a hand on it and it is still in the air: whoever is close goes for it, from both sides. */
export function tipped(sim, e) { const b = sim.ball; if (hypot2(b.p.x - e.p.x, b.p.z - e.p.z) > 4.5) return false; playBall(sim, e); return true; }

/** Go to where the ball can be caught. Used by both sides. Returns the time he gets there minus the ball's. */
export function playBall(sim, e) {
  const b = sim.ball, reach = e.ph.reach - 0.15;
  // first point on the path low enough to touch that he can get to in time; else the best chance
  let best = null, bestSlack = -1e9;
  // the man it is meant for runs to the place it was thrown to, as long as he can get there at all: that is where they have met a thousand times
  if (b.to === e.id && !b.touched && b.flight - b.t > 0.05) {
    const T = b.flight - b.t, d = Math.max(0, hypot2(b.target.x - e.p.x, b.target.z - e.p.z) - 0.45), ux = (b.target.x - e.p.x) / (d + 0.45), uz = (b.target.z - e.p.z) / (d + 0.45), slack = T - timeToCover(e, d, Math.max(0, e.v.x * ux + e.v.z * uz));
    if (slack > -0.16) { bestSlack = slack; best = { x: b.target.x, y: b.target.y, z: b.target.z, t: T }; }
  }
  if (!best) for (let t = 0.05; t < 4; t += 0.1) {
    predictBall(b, t, _b);
    if (_b.y < 0.3) break;
    if (_b.y > reach) continue;
    const d = Math.max(0, hypot2(_b.x - e.p.x, _b.z - e.p.z) - 0.35), slack = t - timeToCover(e, d, speedOf(e) * 0.8);
    if (slack > bestSlack) { bestSlack = slack; best = { x: _b.x, y: _b.y, z: _b.z, t }; }
    if (slack > 0.05) break;
  }
  if (!best) { hold(e, yawTo(e, b.p.x, b.p.z)); return -9; }
  const d = hypot2(best.x - e.p.x, best.z - e.p.z);
  const v = bestSlack < 0.3 ? 99 : Math.min(e.ph.vmax, d / Math.max(0.1, best.t - 0.12)); // no time to spare: run
  seek(e, best.x, best.z, Math.max(v, Math.min(d * 6, 3)), { yaw: d < 2.5 && speedOf(e) < 4 ? yawTo(e, b.p.x, b.p.z) : null });
  eyes(e, b.p.x, b.p.y, b.p.z);
  return bestSlack;
}

