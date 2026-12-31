// Tackling. Nobody rolls dice for a tackle here. A tackler commits his weight along a line, arrives or does not, and gets
// as much of the runner as geometry allows. What he has hold of can carry a certain force. The runner's momentum and legs
// pull against it. Whoever loses his feet goes down, and from that moment both are physical bodies (body.js).
//
// A hold: { d, c, t, q 0..1 how good, h height on the runner, slip s, cap N } lives on both men: d.hold, c.holds[].
import { clamp, clamp01, hypot2, headingOf, lerp, smoothstep, wrap } from '../core/math.js';
import { YD } from '../core/units.js';
import { setState, startAct } from './player.js';
import { COM_Y, balanceOf, clearBalance, footing, jar, offFeet, shove, stepBalance } from './balance.js';
import { Body, Ghost, PART, JOINT, stepBodies } from './body.js';
import { giveWay } from './blocks.js';
import { loosen } from './loose.js';
import { lying, startRise } from './rise.js';
import { beaten, lost, slipped } from './timing.js';
import { nameHit, nameTruck, nameFlip, nameStop, nameArm, pounds } from './impact.js';
import { makeWorldPose, fk, makePose, B } from '../anim/skeleton.js';
import { qAxis } from '../core/math.js';

const PULL = 1900;                // newtons: more than that nobody can pull at a runner without losing him
const ARM = 1.02;                 // metres from his spine to where his hands still hold something
const CHEST = 0.62;               // pads on pads
// the men who join in once he is falling: how many bodies may lie there, from how far they come and how fast, how hard they hold,
// how long a man may be held up before he is stopped, and how close the others come
const PILE = { men: 4, far: 1.9, grip: 0.75, up: 0.95, stall: 0.5, room: 0.62 };
/** Whoever is hit harder than this (newton seconds) lies there a moment longer, and somebody comes for him. */
export const BEATEN = 480;
const _n = { x: 0, y: 0, z: 0 };
const R = (e, k, d = 65) => ((e.rt && e.rt[k]) ?? d) / 100;

export function stepTackles(sim, dt) {
  const c = sim.carrier(), live = sim.play.snapped && !sim.play.dead;
  for (const d of sim.players) if (d.lunge) { if (d.lunge.pile) dropOn(sim, d, dt); else if (live) lunge(sim, d, c, dt); }
  if (live && c && c.state === 'up' && !c.body) {
    for (const d of sim.players) {
      if (d.team === c.team || !d.onField || d.state !== 'up' || d.body || d.lunge || d.hold || (d.ai.missUntil ?? 0) > sim.t) continue;
      const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, dist = hypot2(dx, dz); if (dist > 3) continue;
      if (d.engaged) { if (dist < 0.86 && c.p.y < 0.4 && !d.ai.reached) { d.ai.reached = true; take(sim, d, c, 0.24 * (0.5 + 0.6 * R(d, 'blockShed')), 0); if (d.hold) d.hold.arm = true; } continue; } // an arm out of a block
      const closing = -((c.v.x - d.v.x) * dx + (c.v.z - d.v.z) * dz) / (dist || 1);
      if (d.tackle || dist < 0.95) if (dist < (d.tackle && d.tackle.style === 'dive' ? 1.5 : d.tackle && d.tackle.now ? 1.3 : 0.85) + 0.15 * clamp(closing, 0, 9)) commit(sim, d, c, d.tackle ? d.tackle.style : 'wrap', dist, closing);
    }
  }
  if (live && c && c.state === 'air' && !c.body && c.p.y > 0.12 && c.mv?.name === 'hurdle') for (const d of sim.players) { // he has jumped at somebody who did not go low: that one takes him out of the air
    if (d.team === c.team || !d.onField || d.state !== 'up' || d.body || d.lunge || d.hold || d.engaged || (d.ai.missUntil ?? 0) > sim.t || lost(sim, d, c)) continue; const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, dist = hypot2(dx, dz) || 1, closing = ((d.v.x - c.v.x) * dx + (d.v.z - c.v.z) * dz) / dist; if (closing < 1 || dist > CHEST + 0.06 + 0.02 * closing) continue;
    arrive(sim, d, c, { style: 'wrap', x: dx / dist, z: dz / dist }, dx, dz, dist); break;
  }
  if (live && c) sinkIn(sim, c);
  if (c && c.body) pile(sim, c, live, dt);
  if (c && sim.play.dead && sim.game.result?.why === 'out') shoveOut(sim, c, dt);
  for (const e of sim.players) if (e.holds && e.holds.length) held(sim, e, dt);
  // a man who left his feet for a tackle and got nothing lands on his chest
  if (live) for (const d of sim.players) if (d.act && d.act.name === 'tackleDive' && d.act.t > 0.24 && d.p.y <= 0 && !d.hold && !d.body && d.state === 'up') { d.lunge = null; fall(sim, d); beaten(sim, d, true); }
  // so does one who has thrown himself after a pass, with the ball in his hands or without it, and one who dives with it
  for (const e of sim.players) if (e.belly) { e.belly = false; if (!e.body && e.onField) land(sim, e, 0.25); }
  // everyone on his feet has to stay there
  for (const e of sim.players) if (e.onField && !e.body && e.state !== 'down' && e.p.y <= 0) { if (stepBalance(e, dt, sim.env)) fall(sim, e); else if (e.save && e.save.t === 0) sim.emit('save', { by: e.id }); }
  bodies(sim, dt);
}

/** The nearer the contact the lower they get, the runner as well. For the eye: the pads that count are padLevel. */
function sinkIn(sim, c) {
  const passer = c.slot === 'QB' && !c.ai.runner && !c.act && !c.body, sc = hypot2(c.v.x, c.v.z), fx = sc > 1 ? c.v.x / sc : 0, fz = sc > 1 ? c.v.z / sc : 0; let first = 9, crowd = 0; for (const d of sim.players) {
    if (d === c || !d.onField || d.state !== 'up') continue; if (Math.abs(d.p.x - c.p.x) + Math.abs(d.p.z - c.p.z) < 2.6) crowd++;
    if (d.team === c.team || d.body || d.engaged) continue; const x = c.p.x - d.p.x, z = c.p.z - d.p.z; if (Math.abs(x) > 3.6 || Math.abs(z) > 3.6) continue;
    if (passer) { const q = hypot2(x, z), v = (x * d.v.x + z * d.v.z) / q; if (v > 1.5 && x * Math.sin(c.yaw) + z * Math.cos(c.yaw) < 0.3 * q) c.crouch = Math.max(c.crouch, clamp01((0.62 - (q - 0.8) / v) / 0.25)); } // he sees him coming and it is too late to throw: he curls up round the ball
    const q = hypot2(x, z), near = q + 1.4 * clamp01(0.3 + (x * fx + z * fz) / (q || 1)); if (near < first) first = near; d.crouch = Math.max(d.crouch, clamp01((3.4 - q) / 1.9)); // (somebody behind him is no reason to go low)
  }
  if (!c.body && c.ai.runner) c.crouch = Math.max(clamp01((3.3 - first) / 1.5), 0.22 * Math.min(3, crowd - 1));   // in the hole he is small as well
}

/** He picks his line and throws his weight along it. From here on he can hardly change his mind. */
function commit(sim, d, c, style, dist, closing) {
  // where the runner will be when he gets there, as well as he can read it
  const T = clamp((dist - CHEST) / Math.max(3, closing), 0.02, 0.45), read = 0.55 + 0.4 * R(d, 'tackle'), x = c.p.x + c.v.x * T * read, z = c.p.z + c.v.z * T * read;
  let nx = x - d.p.x, nz = z - d.p.z; const l = hypot2(nx, nz) || 1; nx /= l; nz /= l;
  const hard = style === 'hit', low = style === 'dive' || style === 'ankle', s = Math.max(hypot2(d.v.x, d.v.z), 2.2) + (hard ? 1.1 : low ? 0.9 : 0.4);
  // a trained man does not leave his feet for somebody he cannot get to: he keeps running. The user may try it anyway
  if (!d.tackle || !d.tackle.asked) { const rx = c.p.x - d.p.x, rz = c.p.z - d.p.z, vx = c.v.x - nx * s, vz = c.v.z - nz * s, vv = vx * vx + vz * vz || 1, tm = clamp(-(rx * vx + rz * vz) / vv, 0, low ? 0.5 : 0.42); if (hypot2(rx + vx * tm, rz + vz * tm) > ARM * 0.80) return; }
  // a light man does not meet a heavy one chest to chest when there is speed in it: he goes for the thighs
  const legs = !low && !lost(sim, d, c) && style === 'wrap' && closing > 4.2 && c.p.y < 0.1 && sim.rng.phys.chance(0.05 + 0.032 * clamp(c.mass - d.mass, 0, 18) + 0.05 * clamp(closing - 5, 0, 4));
  d.lunge = { t: 0, on: c.id, x: nx, z: nz, s: Math.min(s, d.ph.vmax + 0.6), style, legs, best: dist, dur: low ? 0.5 : 0.42 };
  d.tackle = null; d.padLevel = legs ? 1 : Math.max(d.padLevel ?? 0.3, 0.45 + 0.5 * R(d, 'tackle')); // the last step sinks his hips
  startAct(d, low ? 'tackleDive' : hard ? 'hitstick' : 'tackle', low ? 0.85 : 0.6);
  if (low) { d.v.y = 1.1; d.p.y = 0.001; setState(d, 'air'); }
}

function lunge(sim, d, c, dt) {
  const L = d.lunge; L.t += dt;
  if (!c || c.id !== L.on || d.body || d.hold) { d.lunge = null; return; }
  const dupe = slipped(sim, d, c);                              // the runner's move has fooled him: he goes where he had thrown himself, and his arms close on little
  if (d.state === 'up' && L.t < 0.26 && !dupe && !L.blind) { // the last steps still follow the man a little, the better he has broken down the more
    const x = c.p.x + c.v.x * 0.1 - d.p.x, z = c.p.z + c.v.z * 0.1 - d.p.z, l = hypot2(x, z) || 1, side = (L.x * z - L.z * x) / l, a = clamp(side, -1, 1) * (2.0 + 4.0 * R(d, 'tackle')) * clamp(1.5 - hypot2(c.v.x, c.v.z) / 6.5, 0.2, 1) * dt; const nx = L.x - L.z * a, nz = L.z + L.x * a, m = hypot2(nx, nz); L.x = nx / m; L.z = nz / m;
  }
  if (d.state === 'up') { const k = Math.min(1, dt * 9); d.v.x += (L.x * L.s - d.v.x) * k; d.v.z += (L.z * L.s - d.v.z) * k; d.cmd.x = L.x * L.s; d.cmd.z = L.z * L.s; d.cmd.yaw = null; d.cmd.sprint = 1; }
  const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, dist = hypot2(dx, dz), leaving = dist > L.best + 0.004; L.best = Math.min(L.best, dist);
  const reach = ARM * (0.9 + 0.1 * d.ph.scale) * (1 - 0.18 * clamp01(c.spinT > 0 ? 1 : 0)) * (dupe ? 0.72 - 0.12 * dupe : 1);
  if ((dist < CHEST + 0.05 - 0.1 * dupe) || (leaving && dist < reach)) { d.lunge = null; arrive(sim, d, c, L, dx, dz, dist); return; }
  if (L.t > L.dur && dist < reach) { d.lunge = null; arrive(sim, d, c, L, dx, dz, dist); return; }
  if (leaving && dist > reach || L.t > L.dur) { d.lunge = null; whiff(sim, d, L); }
}

/** Nothing but air. How long it costs him depends on how much he had thrown into it. */
function whiff(sim, d, L) {
  sim.emit('miss', { by: d.id }); const s = hypot2(d.v.x, d.v.z), all = L && L.style === 'hit'; if (all && L.blind && !d.fooled) sim.emit('timing', { by: d.id, on: L.on, move: 'hitstick', how: 'early' });
  const f = d.fooled, under = f && f.move === 'hurdle' && L && L.style === 'dive'; if (under) sim.players[f.by].over = d.id; // he goes over him, and does not trip on him where he comes down
  d.ai.missUntil = sim.t + 0.55 + 0.07 * s; if (under || all && s > 4.5) { fall(sim, d); beaten(sim, d, true); return; } startAct(d, 'stumble', 0.8); balanceOf(d); d.tipV.x += d.v.x * 0.16; d.tipV.z += d.v.z * 0.16; d.v.x *= 0.72; d.v.z *= 0.72; beaten(sim, d);
}

// ---------------------------------------------------------------- the second and the third man
const TRUNK = [PART.chest, PART.pelvis, PART.thighL, PART.thighR], AIM = { part: 0, d: 0, x: 0, z: 0 };
/** What of him is nearest to d, the higher parts first: a man on his feet goes for the pads, not for the shoes. */
function nearest(b, d) {
  AIM.d = 9; for (const i of TRUNK) { const x = b.X[i * 3] - d.p.x, z = b.X[i * 3 + 2] - d.p.z, q = hypot2(x, z), w = q - 0.3 * Math.min(1, b.X[i * 3 + 1]); if (i === PART.chest || w < AIM.w) { AIM.w = w; AIM.part = i; AIM.d = q; AIM.x = x / (q || 1); AIM.z = z / (q || 1); } }
  return AIM;
}
/** The runner is on his way down. Whoever is close lowers his shoulder and falls on what is left of him; the others pull up. */
function pile(sim, c, live, dt) {
  const b = c.body; let n = 0; for (const d of sim.players) if (d.team !== c.team && (d.lunge && d.lunge.pile || d.body && hypot2(d.body.com.x - b.com.x, d.body.com.z - b.com.z) < 1.5)) n++;
  for (const d of sim.players) {
    if (d === c || !d.onField || d.body || d.lunge || d.hold || d.state !== 'up' || d.p.y > 0) continue;
    if (Math.abs(b.com.x - d.p.x) > 2.6 || Math.abs(b.com.z - d.p.z) > 2.6) continue;
    const A = nearest(b, d), D = A.d, vn = (d.v.x - b.vel.x) * A.x + (d.v.z - b.vel.z) * A.z;
    if (live && d.team !== c.team && n < PILE.men && D < PILE.far && b.t < 0.7 && (d.ai.missUntil ?? 0) < sim.t && (d.engaged ? D < 0.95 && !d.ai.reached : D < 1.05 || vn > 1.2 && D < 0.7 + 0.24 * vn)) {
      if (d.engaged) { d.ai.reached = true; release(d); }
      n++; d.lunge = { t: 0, on: c.id, x: A.x, z: A.z, s: clamp(hypot2(d.v.x, d.v.z) + 0.6, 2.4, 6), style: 'wrap', best: D, dur: 0.32, pile: true }; d.tackle = null; d.padLevel = Math.max(d.padLevel ?? 0.3, 0.75); startAct(d, 'tackle', 0.6); continue;
    }
    if (d.engaged) continue;
    // room for the pile: nobody runs into it on his feet
    const cap = Math.max(0, (D - PILE.room - 0.06 * (d.id % 4)) * 3.2); if (vn > cap) { const k = (vn - cap) * Math.min(1, dt * 14); d.v.x -= A.x * k; d.v.z -= A.z * k; }
  }
}
/** The runner is over the line, and the man at full speed beside him cannot stop any more: both hands into his shoulder, and he flies toward the benches. */
function shoveOut(sim, c, dt) {
  const P = sim.play, out = Math.sign(c.p.x); let S = P.shove;
  if (!S) {
    S = P.shove = { d: null, t: 0 }; let near = 1.75; if (c.body || c.p.y > 0.2) return; if (c.holds && c.holds.length) return drop(sim, c, 'wrapped'); if (hypot2(c.v.x, c.v.z) < 3.2) return; // (whoever has him goes over the line with him)
    for (const d of sim.players) { if (d.team === c.team || !d.onField || d.state !== 'up' || d.body || d.engaged || d.p.y > 0) continue; const x = c.p.x - d.p.x, z = c.p.z - d.p.z, D = hypot2(x, z), v = hypot2(d.v.x, d.v.z); if (D < near && v > 3 && (d.v.x * x + d.v.z * z) > 0.2 * v * D && x * out > -0.4) { near = D; S.d = d; } }
  }
  const d = S.d; S.t += dt; if (!d || S.t > 0.5 || c.body || d.body) { if (d) d.hands.L.w = d.hands.R.w = 0; S.d = null; return; }
  const x = c.p.x - d.p.x, z = c.p.z - d.p.z, D = hypot2(x, z) || 1, nx = x / D, nz = z / D, run = hypot2(c.v.x, c.v.z) + 2.3, k = Math.min(1, dt * 10); d.v.x += (nx * run - d.v.x) * k; d.v.z += (nz * run - d.v.z) * k; d.lunge = null; d.cmd.x = d.v.x; d.cmd.z = d.v.z; d.cmd.yaw = null; d.cmd.sprint = 1;
  for (let i = 1; i > -2; i -= 2) { const H = i > 0 ? d.hands.L : d.hands.R; H.x = c.p.x - nx * 0.15 + nz * 0.16 * i; H.z = c.p.z - nz * 0.15 - nx * 0.16 * i; H.y = 1.22 * c.ph.scale; H.w = clamp01(S.t / 0.1); }
  if (D > 0.95) return; const closing = Math.max(0, (d.v.x - c.v.x) * nx + (d.v.z - c.v.z) * nz), J = 110 + 110 * R(d, 'strength') + c.mass * d.mass / (c.mass + d.mass) * closing * 1.12, px = nx * 0.7 + out * 0.3, pz = nz * 0.7, l = hypot2(px, pz) || 1;
  c.v.x *= 0.72; c.v.z *= 0.88; fall(sim, c); c.body.blow(px / l * J, J * 0.05, pz / l * J, c.p.x - nx * 0.14, 1.25 * c.ph.scale, c.p.z - nz * 0.14, 0.7); shove(d, -nx * J * 0.5, -nz * J * 0.5, 1.2); sim.emit('hit', { a: d.id, b: c.id, impulse: J, force: pounds(J), x: c.p.x - nx * 0.2, y: 1.2, z: c.p.z - nz * 0.2, big: J > 330 }); S.t = 0.3;
}
/** Low, arms out, and then the whole of him on top. From the first touch on he is a physical body like the others. */
function dropOn(sim, d, dt) {
  const L = d.lunge, c = sim.players[L.on], b = c.body; L.t += dt; if (!b || d.body || d.state !== 'up') { d.lunge = null; return; }
  const A = nearest(b, d), k = Math.min(1, dt * 10); d.v.x += (A.x * L.s + b.vel.x * 0.5 - d.v.x) * k; d.v.z += (A.z * L.s + b.vel.z * 0.5 - d.v.z) * k; d.cmd.x = A.x * L.s; d.cmd.z = A.z * L.s; d.cmd.yaw = null; d.cmd.sprint = 1;
  if (A.d > 0.7 && L.t < L.dur) return; d.lunge = null; if (A.d > 1.0) return;
  balanceOf(d); d.tipV.x += A.x * 1.1; d.tipV.z += A.z * 1.1; const a = makeBody(sim, d); setState(d, 'falling'); wrapUp(a, d); d.hurry = 0; b.point(A.part, ...REACH[A.part], _n); clasp(a, b, A.part, A.x, A.z, PILE.grip * (900 + 1500 * R(d, 'strength')), 0.75);
}

/** Pads meet. Impulse from the closing speed, height from who is lower, grip from what the arms can get around. */
function arrive(sim, d, c, L, dx, dz, dist) {
  const l = dist || 1, nx = dx / l, nz = dz / l, ux = d.v.x - c.v.x, uz = d.v.z - c.v.z, closing = Math.max(0, ux * nx + uz * nz);
  const side = dx * L.z - dz * L.x, off = Math.abs(side), flush = clamp01(1.18 - off / 0.62), low = L.style === 'dive' || L.style === 'ankle', hard = L.style === 'hit';
  // heights: a man's shoulder comes down with his pads; the contact lies between the two shoulders
  const shD = d.height * (0.80 - 0.26 * clamp01(d.padLevel ?? 0.4)), shC = c.height * (0.80 - 0.26 * clamp01(c.padLevel ?? 0.3)), h = low ? 0.42 + 0.25 * R(d, 'tackle') : L.legs ? 0.44 + 0.14 * R(d, 'tackle') : clamp((shD + Math.min(shC, shD + 0.12)) / 2, 0.55, 1.45);
  let q = lerp(0.20, 1.0, flush) * lerp(0.62, 1.04, R(d, 'tackle')) * (hard ? (L.full ? 1 : 0.7) : L.style === 'strip' ? 0.55 : (d.ai.sure ?? 0) > sim.t ? 1.22 : 1) * (dist < 0.8 ? 1 : lerp(1, 0.55, clamp01((dist - 0.8) / 0.3)));
  // the free arm: he meets it before he meets the man. Who has seen a move coming from far away (timing.js) knocks the arm down, waits for the spin to end and gets under the pads
  const dupe = lost(sim, d, c), move = dupe ? d.fooled.move : '', seen = (d.ai.wary ?? 0) > sim.t, g = c.guard, arm = g && g.push > 0.3 && (g.x * -nx + g.z * -nz) > 0.55 ? Math.min(1.1, g.push * R(c, 'stiffArm', 70) * (move === 'stiffarm' ? 1 + 0.28 * dupe : seen ? 0.35 : 1)) : 0, glance = slipped(sim, d, c) ? (dupe > 1 ? 0.25 : 0.5) : 1; q *= glance;
  if (arm > 0) { const j = 85 + 130 * arm; shove(d, -nx * j, -nz * j, 1.35); shove(c, nx * j * 0.6, nz * j * 0.6, 1.2); q *= 1 - 0.78 * arm; sim.emit('stiffarm', { by: c.id, on: d.id }); }
  if (c.spinT > 0.12 && c.spinT < 0.85) q *= seen ? 0.8 : 0.42;
  if (c.p.y > 0.45 && !low) q *= 0.5; else if (c.p.y > 0.35 && low) return whiff(sim, d, L);
  const mu = c.mass * d.mass / (c.mass + d.mass), pad = 0.42 + 0.58 * flush, J = mu * closing * (L.full ? 1.38 : hard ? 0.95 + 0.45 * R(d, 'hitPower') : 1.12) * pad * (1 - 0.5 * arm) * glance; // at the right moment the hips go through with it
  const x = d.p.x + nx * l * 0.55, z = d.p.z + nz * l * 0.55, big = J > 330;
  if (J > 45) sim.emit('hit', { a: d.id, b: c.id, impulse: J, force: pounds(J), x, y: h, z, big });
  loosen(sim, d, c, J, hard, L.style === 'strip', nx, nz);
  c.touched = sim.t; c.touchedBy = d.id;
  // whose hit is it? the momentum both bring along the line between them, and whose pads are under the other's
  const pd = Math.max(0, d.v.x * nx + d.v.z * nz) * d.mass, pc = -(c.v.x * nx + c.v.z * nz) * c.mass, edge = clamp((pd - pc) / (pd + Math.abs(pc) + 80) + 0.8 * (shC - shD) + (c.mv && c.mv.name === 'truck' ? (seen ? -0.1 : -0.35) - (move === 'truck' ? 0.12 * dupe : 0) : 0), -1, 1);
  const H = { J, closing, x, z, nx, nz, h, q, edge, side: clamp(side, -0.45, 0.45), lx: L.z, lz: -L.x, lift: clamp(0.95 + 1.4 * (shC - shD), 0.5, 1.4), low: low || !!L.legs };
  // would this take him off his feet at once? then let the bodies collide for real. Hit in the legs his feet stop and the rest of him goes on
  const wc = J / c.mass, share = clamp(0.5 + (h / (0.56 * c.height) - 1) * 0.95, -0.35, 1), stay = footing(c), jolt = offFeet2(c, nx * wc * share, nz * wc * share) / stay / (move === 'truck' ? 1 + 0.3 * dupe : 1);
  if (edge < TRUCK.edge && J > TRUCK.J && jolt < TRUCK.jolt && !H.low && c.p.y < 0.2 && !(c.holds && c.holds.length)) return trample(sim, d, c, H);
  if (J > 120 && (jolt > 1 || (low || L.legs && J > 280) && q > 0.35 || c.p.y > 0.3)) return blast(sim, d, c, H);
  shove(c, nx * J, nz * J, h); shove(d, -nx * J * 0.8, -nz * J * 0.8, Math.min(h + 0.12, shD)); rattle(sim, c, d, H, low ? 0.5 : 1);
  if (q < 0.13) { if (arm > 0) nameArm(sim, c, d, J + 85 + 130 * arm); sim.emit('breakTackle', { by: c.id, from: d.id }); return whiff(sim, d, L); }
  hold(sim, d, c, q, h).arms = arm > 0 ? J + 85 + 130 * arm : 0; if (!H.low && q > 0.35) nameStop(sim, d, c, H);
}
/** Both feel it, whoever stays on his feet: the shoulder that was hit goes back. */
function rattle(sim, c, d, H, k = 1) {
  const s = (0.6 + 0.4 * sizeOf(sim)) * H.J * k, a = H.side * 0.55, x = -H.lx * a, z = -H.lz * a, lever = z * H.nx - x * H.nz; // the contact lies beside his middle: that turns him
  if (!c.body) jar(c, H.nx * s / c.mass, H.nz * s / c.mass, lever); if (!d.body) jar(d, -H.nx * s * 0.8 / d.mass, -H.nz * s * 0.8 / d.mass, lever);
}
/** How far from his feet a push would bring him, in steps he can still make: above 1 he falls. */
const jolted = (e, jx, jz, h) => { const k = clamp(0.5 + (h / (COM_Y * e.height) - 1) * 0.95, -0.35, 1) / e.mass; return offFeet2(e, jx * k, jz * k) / footing(e); };
const offFeet2 = (e, vx, vz) => { balanceOf(e); e.tipV.x += vx; e.tipV.z += vz; const o = offFeet(e); e.tipV.x -= vx; e.tipV.z -= vz; return o; };

/** How much larger than life a hit may be. The masses and speeds always decide who flies and where to; this is only how far. */
const SIZE = { big: 1, real: 0.45 }, sizeOf = (sim) => SIZE[sim.settings.hits] ?? 1;
/** When the runner goes through a man: his must be the momentum by so much, the hit so hard, and it may not cost him his own feet. */
const TRUCK = { edge: -0.38, J: 220, jolt: 1.35, keep: 0.42 };
/**
 * A hit that takes the runner off his feet. Both men become bodies and get what the collision is worth: a push at the height of the
 * shoulders that met, more of it for the one who loses, because the other drives on through him, and a lift when the pads came from
 * below. What the arms still hold after that they hold; two men who fly apart hold nothing.
 */
const FLY = 5.2; // m/s: nobody is thrown back faster than this, however hard it was
const DRIVE = { legs: 0.25, under: 0.26 }; // what the legs of the one who wins the hit take of it, and how far under his middle (metres) the rest goes through him
function blast(sim, d, c, H) {
  const size = sizeOf(sim), k = clamp01((H.J - 200) / 380), win = smoothstep(-0.4, 0.2, H.edge), more = (0.06 + 0.36 * k + 0.34 * k * win) * size, push = Math.min(H.J * (1 + more * win), c.mass * (FLY - c.v.x * H.nx - c.v.z * H.nz)), back = H.J * (H.low ? 1 : 0.84 + (more + 0.16) * (1 - win)), up = H.J * (0.08 + 0.26 * k) * size * H.lift * (H.low ? 1 : 0.35 + 0.65 * win); // (hit in the legs his own speed carries him up and over)
  const apart = push / c.mass + back / d.mass - H.J / 1.12 * (1 / c.mass + 1 / d.mass) > 0.9 && !H.low, vc = c.v.x * H.nx + c.v.z * H.nz, vd = d.v.x * H.nx + d.v.z * H.nz;
  const one = c.mass + (apart ? 0 : d.mass), hung = (c.holds || []).reduce((m, q) => m + (q.d === d ? 0 : q.d.mass), 0); // who hangs on him already comes along
  const fly = (H.low ? 0.25 * hypot2(c.v.x, c.v.z) : apart ? vc + push / c.mass : (c.mass * vc + d.mass * vd) / one) * one / (one + hung); // how fast he leaves the place; hit in the legs he goes on, over the man
  // the one whose hit it was may well keep his feet, and then he stands over the man
  const stands = apart && H.edge > 0.1 && d.p.y <= 0 && !d.engaged && jolted(d, -H.nx * back, -H.nz * back, H.h) < 0.85;
  if (stands) { d.over = c.id; d.lunge = null; shove(d, -H.nx * back, -H.nz * back, H.h); jar(d, -H.nx * back / d.mass * 0.7, -H.nz * back / d.mass * 0.7); } else hold(sim, d, c, H.q, H.h);
  drop(sim, c, 'hit', apart ? d : null); knock(c, H, 1, push, up, H.h - 0.5 * (1 - win));
  // the one whose hit it was leans into it with his legs under him: what comes back goes through his hips into the grass. It takes his speed, not his feet, and he goes on over the man; whoever loses the collision gets it in the chest
  const mine = H.low ? 0 : win; if (!stands) knock(d, H, -1, back * (1 - DRIVE.legs * mine), H.J * 0.08 * (1 - win), lerp(H.h, COM_Y * d.height - DRIVE.under, mine)); nameHit(sim, d, c, H, up / c.mass, fly);
}
/**
 * The push of a collision on one of the two: dir 1 the runner, -1 the tackler. Off his middle it turns him about himself as well; a
 * runner who is stronger than the man in front of him is stopped at the thighs by him and goes over the top.
 */
function knock(e, H, dir, push, up, h) {
  const s = e.ph.scale, off = H.side * 0.55 * dir; return e.body.blow(H.nx * push * dir, up, H.nz * push * dir, e.p.x - H.nx * 0.14 * s * dir - H.lx * off, Math.max(h, 0.45), e.p.z - H.nz * 0.14 * s * dir - H.lz * off, 0.7);
}
/** What he was leaning on is gone all at once: his feet are late, the rest of him goes on, and he stumbles the way he was going. What the trunk gets the feet lose. */
function lurch(c, v) { balanceOf(c); const s = hypot2(c.v.x, c.v.z); if (s < 0.8) return; const k = Math.min(v, 0.45 * s) / s, x = c.v.x * k, z = c.v.z * k; c.tipV.x += x; c.tipV.z += z; c.v.x -= x; c.v.z -= z; }
/** The runner's own momentum was the greater one: he goes through the man, who lands on his back beside him, and staggers on. */
function trample(sim, d, c, H) {
  const size = sizeOf(sim), k = clamp01((H.J - 200) / 380); if (d.engaged) release(d); makeBody(sim, d); setState(d, 'falling'); d.hurry = 1.1; d.body.relax(0.12); d.body.daze = 0.3; knock(d, H, -1, H.J * (1 + (0.1 + 0.4 * k) * size), H.J * (0.08 + 0.16 * k) * size, H.h);
  rattle(sim, c, d, H, 0.6); c.v.x += H.nx * H.J * TRUCK.keep / c.mass; c.v.z += H.nz * H.J * TRUCK.keep / c.mass; lurch(c, 0.40 * H.J / c.mass); c.over = d.id; if (!c.mv) { startAct(c, 'truck', 0.55); c.act.t = 0.15; }
  sim.emit('breakTackle', { by: c.id, from: d.id, how: 'truck' }); nameTruck(sim, c, d, H); beaten(sim, d, true);
}

function take(sim, d, c, q, h) { c.touched = sim.t; c.touchedBy = d.id; hold(sim, d, c, q, h || 1.0); }
function hold(sim, d, c, q, h) {
  balanceOf(c); balanceOf(d); if (d.engaged) release(d);
  const H = { d, c, t: 0, q, h, slip: 0, cap: 0, pull: 0 }; d.hold = H; (c.holds ||= []).push(H); d.lunge = null; setState(d, 'contact'); if (!d.act || d.act.name !== 'tackle') startAct(d, 'tackle', 0.6); d.act.t = Math.max(d.act.t, 0.2); return H;
}
function release(d) { const g = d.engaged; if (g) { g.o.engaged = null; g.d.engaged = null; } }
/** The hands come off. */
export function letGo(sim, H, broke) {
  const { d, c } = H, i = c.holds.indexOf(H); if (i >= 0) c.holds.splice(i, 1); d.hold = null; d.hands.L.w = d.hands.R.w = 0; if (d.state === 'contact') setState(d, 'up');
  if (H.hang && d.body) { const b = d.body; b.grips = b.grips.filter((g) => g.other !== c.ghost); b.work = null; b.t = 0.3; d.hurry = 0.9; brace(b, d); if (broke) { beaten(sim, d, true); if (H.arms) nameArm(sim, c, d, H.arms); sim.emit('breakTackle', { by: c.id, from: d.id }); lurch(c, 0.8 + 0.9 * H.q); } return; } // he lies where he lost him
  if (broke && !H.arm) lurch(c, (H.h < 0.75 ? 1.7 : 0.9) * (0.5 + 0.8 * H.q)); // the hands on his legs trip him most
  if (broke) { beaten(sim, d); if (H.arms) nameArm(sim, c, d, H.arms); sim.emit('breakTackle', { by: c.id, from: d.id }); d.ai.missUntil = sim.t + 0.85; startAct(d, 'stumble', 0.8); balanceOf(d); d.tipV.x += (c.v.x - d.v.x) * 0.35; d.tipV.z += (c.v.z - d.v.z) * 0.35; }
}

/** Every tick a runner is being held: forces both ways, his legs against theirs. */
function held(sim, c, dt) {
  if (c.body || sim.play.dead) { return; }
  if (!c.hasBall) { while (c.holds.length) letGo(sim, c.holds[0], false); c.free = 1; return; }
  let legs = 1, grip = 0, weight = 0; const strong = R(c, 'trucking', 65) * 0.5 + R(c, 'strength', 65) * 0.5;
  for (const H of [...c.holds]) {
    const d = H.d; H.t += dt; if (d.state === 'down' || d.body && H.arm) { letGo(sim, H, false); continue; } if (d.body && !H.hang) { hangOn(sim, H); continue; } // off his feet himself, and he still has him
    const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, dist = hypot2(dx, dz) || 1, nx = dx / dist, nz = dz / dist, settle = clamp01(H.t / 0.22);
    if (H.hang) { // all of him pulls: how much, the bodies have worked out (bodies() below). Here is what it does to the legs
      let hands = 0; for (const g of d.body.grips) if (g.other === c.ghost && !g.gone) { hands++; g.force = clasping(H) * (c.mv && c.mv.name === 'spin' ? 0.5 : 1); } if (!hands) { letGo(sim, H, true); continue; }
      const q = H.q * (0.55 + 0.45 * settle); legs *= 1 - q * (H.h < 0.75 ? 0.8 : 0.45); grip += 0.6 * q; weight += q; continue;
    }
    if (!H.arm && H.t > 0.05 && (c.v.x * nx + c.v.z * nz > 0.9 || H.h < 0.72 || (H.tow || 0) > 0.3)) { hangOn(sim, H); continue; }
    H.cap = H.q * (0.42 + 0.58 * settle) * (1150 + 1800 * R(d, 'strength')) * (c.mv && c.mv.name === 'spin' ? 0.62 : 1);
    // what it would take to move as one, and what the arms can carry
    const ux = c.v.x + c.tipV.x - d.v.x, uz = c.v.z + c.tipV.z - d.v.z, mu = c.mass * d.mass / (c.mass + d.mass), want = CHEST - 0.04, k = 5200 * (dist - want);
    let fx = mu * ux / 0.09 + nx * k, fz = mu * uz / 0.09 + nz * k; const f = Math.sqrt(fx * fx + fz * fz); H.pull = f;
    if (f > H.cap) { fx *= H.cap / f; fz *= H.cap / f; H.slip += dt * clamp(f / H.cap - 1, 0, 2.2) * 0.5; } else H.slip = Math.max(0, H.slip - dt * 0.7);
    // the hands slide down a man they cannot stop
    H.h = Math.max(0.35, H.h - dt * (0.35 + 0.8 * clamp01(H.slip * 4)));
    c.v.x -= fx * dt / c.mass * 0.62; c.v.z -= fz * dt / c.mass * 0.62; c.tipV.x -= fx * dt / c.mass * 0.38 * (H.h - 0.3); c.tipV.z -= fz * dt / c.mass * 0.38 * (H.h - 0.3);
    d.v.x += fx * dt / d.mass; d.v.z += fz * dt / d.mass;
    // he drives his own legs against the run, and hangs his weight on the man
    const down = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir, square = clamp01((d.p.z - c.p.z) * down / dist), drive = (340 + 760 * R(d, 'strength')) * settle * square * clamp01(1.2 - H.slip * 2); d.v.z -= down * drive * dt / d.mass;
    const hang = 0.34 * H.q * settle * d.mass * 9.81; c.tipV.x -= nx * hang * 0.30 / (c.mass * 1.05) * dt; c.tipV.z -= nz * hang * 0.30 / (c.mass * 1.05) * dt;
    legs *= 1 - H.q * settle * (H.h < 0.75 ? 0.85 : H.h < 0.95 ? 0.45 : 0.28); grip += H.q * settle;
    const plough = 1 - (0.9 + 2.4 * H.q * settle) * dt; d.v.x *= plough; d.v.z *= plough; d.p.x += d.v.x * dt; d.p.z += d.v.z * dt; d.yaw = headingOf(dx, dz);
    if (dist < want) { const push = (want - dist) * 0.5; d.p.x -= nx * push; d.p.z -= nz * push; }
    // a man who is being carried along backwards loses his own feet, and from then on all of him hangs on the runner
    const tow = hypot2(d.v.x, d.v.z); H.tow = Math.max(0, (H.tow || 0) + dt * (tow > 2 ? Math.min(2.2, tow / 3.6) * (0.4 + 0.6 * H.q) : -0.4)); if (H.tow > 0.34) { weight += H.q * settle; legs *= 1 - 0.5 * H.q; }
    hands(d, c, H);
    if (dist > ARM + 0.10 + 0.45 * H.q || H.slip > (0.40 + 0.50 * R(d, 'tackle')) * (0.7 + 0.65 * H.q)) letGo(sim, H, !H.arm); // an arm out of a block that comes off is not a broken tackle
  }
  c.free = Math.max(0.12, legs); c.gripped = grip;
  if (!c.holds.length) { c.free = 1; c.gripped = 0; c.stuck = 0; c.towing = 0; return; }
  // at speed he cannot bring his legs through with a man hanging on them: his weight runs away from his feet
  const s0 = hypot2(c.v.x, c.v.z); if (s0 > 2.5) { const a = (1.55 - 0.5 * strong) * Math.min(1, grip) * (s0 - 2.5) * dt / s0; c.tipV.x += c.v.x * a; c.tipV.z += c.v.z * a; }
  // legs under load: he is slower the more he drags
  const s = hypot2(c.v.x, c.v.z), top = lerp(5.6, 1.2, clamp01(grip / (1.05 + 0.6 * strong))); if (s > top) { const k = 1 - Math.min(1, dt * 5) * (1 - top / s); c.v.x *= k; c.v.z *= k; }
  // his own legs keep driving forward as long as somebody has not taken them away
  const ahead = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir, prog = c.p.z * ahead; c.v.z += ahead * (430 + 680 * strong) * c.free * (1 - (0.72 - 0.34 * strong) * clamp01(grip)) * (1 - 0.5 * clamp01(grip - 1)) * dt / c.mass; // both arms around him leave the legs little room
  const more = heave(sim, c, ahead, dt);
  c.best = c.best === undefined ? prog : Math.max(c.best, prog); c.stuck = s < 1.5 || prog < c.best - 0.2 ? (c.stuck || 0) + dt * (0.8 + 0.9 * grip) : Math.max(0, (c.stuck || 0) - dt);
  c.towing = weight > 0.2 ? (c.towing || 0) + dt * (0.6 + 0.6 * weight) : 0;
  if (c.stuck > 0.20 + 0.36 * strong + 0.3 * more || grip > 1.6 + 0.5 * more && c.holds[0].t > 0.25 || c.towing > (0.10 + 0.42 * strong) * (1 + 0.7 * more)) drop(sim, c, 'wrapped');
}
/** Team mates with their shoulders in his back: the pile goes on as long as they push. Returns how much help that is, 0 to 2 men. */
function heave(sim, c, ahead, dt) {
  let n = 0; for (const e of sim.players) {
    if (e.ai.heave !== c.id || e === c || !e.onField || e.state !== 'up' || e.body || e.engaged) continue; const x = c.p.x - e.p.x, z = c.p.z - e.p.z, D = hypot2(x, z); if (D > 1.0 || z * ahead < 0.15) continue;
    const f = (420 + 520 * R(e, 'strength')) * dt; c.v.z += ahead * f / c.mass; e.v.z -= ahead * f * 0.35 / e.mass; n++; e.crouch = 1;
    const s = Math.sin(e.yaw), k = Math.cos(e.yaw), y = 1.12 * c.ph.scale; for (let i = 1; i > -2; i -= 2) { const H = i > 0 ? e.hands.L : e.hands.R; H.x = c.p.x - x / D * 0.17 + k * 0.17 * i; H.z = c.p.z - z / D * 0.17 - s * 0.17 * i; H.y = y; H.w = 0.95; }
  }
  return Math.min(2, n);
}
/** Newtons in each hand of a man who holds on. */
const clasping = (H) => H.q * (900 + 1500 * R(H.d, 'strength')) * 1.25;
/** The runner gets away from the feet of the man who has him: from now on that one hangs on him with all his weight, and his legs trail over the grass. */
function hangOn(sim, H) {
  const { d, c } = H, g = shadow(sim, c), a = makeBody(sim, d); setState(d, 'falling'); wrapUp(a); d.act = null; H.hang = true;
  const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, l = hypot2(dx, dz) || 1, part = partAt(H, c, dx, dz); g.point(part, ...REACH[part], _n); clasp(a, g, part, dx / l, dz / l, clasping(H), 0.8);
  a.work = { x: dx / l, z: dz / l, push: 2.0 + 3.0 * R(d, 'tackle'), dur: 0.5, phase: d.id * 0.37 };
}
/** What of the runner he has: the pads, the hips or the nearer thigh. */
const partAt = (H, c, dx, dz) => (H.h > 1.12 ? PART.chest : H.h > 0.72 ? PART.pelvis : (dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)) > 0 ? PART.thighR : PART.thighL);
/** The runner as something to hold on to while he is still on his feet. */
function shadow(sim, c) {
  if (c.ghost) return c.ghost; const g = c.ghost = c.ghostStore || (c.ghostStore = new Ghost()); drawn(sim, c, _w1); g.follow(c, _w1, 1 / 60, true); g.new = true; return g;
}
/** Tackler's hands reach around the runner at the height he has him. */
function hands(d, c, H) {
  const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, l = hypot2(dx, dz) || 1, nx = dx / l, nz = dz / l, y = clamp(H.h, 0.45, 1.3), out = lerp(0.22, 0.29, clamp01((y - 0.7) / 0.5)), deep = 0.02, k = clamp01(H.t / 0.12); // round him, not through him
  // his left hand goes round the runner's side that is on his own left: left of facing n is (nz, -nx)
  d.hands.L.x = c.p.x + nz * out + nx * deep + c.tip.x * y; d.hands.L.z = c.p.z - nx * out + nz * deep + c.tip.z * y; d.hands.L.y = y; d.hands.L.w = k;
  d.hands.R.x = c.p.x - nz * out + nx * deep + c.tip.x * y; d.hands.R.z = c.p.z + nx * out + nz * deep + c.tip.z * y; d.hands.R.y = y - 0.05; d.hands.R.w = k;
}

// ---------------------------------------------------------------- off their feet
const spare = makePose();
/** A pose to start from when nothing animates the men: upright, arms bent, one leg forward. */
function plainPose(e, W) {
  const q = spare.q; for (let i = 0; i < q.length; i += 4) { q[i] = q[i + 1] = q[i + 2] = 0; q[i + 3] = 1; }
  qAxis(q, B.upperArmL * 4, 0, 0, 1, -1.15); qAxis(q, B.upperArmR * 4, 0, 0, 1, 1.15); qAxis(q, B.forearmL * 4, 0, -1, 0, 1.2); qAxis(q, B.forearmR * 4, 0, 1, 0, 1.2); qAxis(q, B.thighL * 4, 1, 0, 0, -0.55); qAxis(q, B.shinL * 4, 1, 0, 0, 0.5); qAxis(q, B.thighR * 4, 1, 0, 0, 0.25); qAxis(q, B.shinR * 4, 1, 0, 0, 0.5);
  qAxis(q, 0, 0, 1, 0, e.yaw); spare.root[0] = e.p.x; spare.root[1] = 0.955 * e.ph.scale + e.p.y; spare.root[2] = e.p.z; return fk(spare, e.ph.scale, W);
}
const _w1 = makeWorldPose();
/** The pose he has right now. The tilt of a man off his balance the animator already shows; the plain pose is turned about the ground under him. */
export function drawn(sim, e, W) { balanceOf(e); if (sim.animate && e.anim) sim.animate.poseWorld(e, W); else { plainPose(e, W); lean(W, e); } }
export function makeBody(sim, e) {
  if (e.body) return e.body; const b = e.bodyStore || (e.bodyStore = new Body()); drawn(sim, e, _w1);
  if (sim.animate && e.anim) { const dx = clamp(e.p.x - e.anim.px, -0.3, 0.3), dz = clamp(e.p.z - e.anim.pz, -0.3, 0.3); for (let i = 0; i < _w1.p.length; i += 3) { _w1.p[i] -= dx; _w1.p[i + 2] -= dz; } } // (his legs have carried him through this tick already, and now his body does it once more)
  b.start(e, _w1, e.v);
  const h = 0.56 * e.height; for (let i = 0; i < 13; i++) { const y = b.X[i * 3 + 1] / h; b.V[i * 3] += e.tipV.x * y; b.V[i * 3 + 2] += e.tipV.z * y; b.O[i * 3] += e.tipV.z / h; b.O[i * 3 + 2] -= e.tipV.x / h; }
  e.body = b; e.flat = e.belly = false; e.hands.L.w = e.hands.R.w = 0; e.lunge = null; e.mv = null; e.guard = null; if (e.engaged) release(e); return b;
}
function lean(W, e) {
  const x = e.tip.x, z = e.tip.z, l = hypot2(x, z); if (l < 0.02) return; const a = Math.atan2(l, 0.56 * e.height), s = Math.sin(a), c = Math.cos(a), nx = x / l, nz = z / l;
  for (let i = 0; i < W.p.length; i += 3) { const px = W.p[i] - e.p.x, py = W.p[i + 1], pz = W.p[i + 2] - e.p.z, d = px * nx + pz * nz, nd = d * c + py * s; W.p[i] += nx * (nd - d); W.p[i + 2] += nz * (nd - d); W.p[i + 1] = py * c - d * s; }
  const ax = nz * Math.sin(a / 2), az = -nx * Math.sin(a / 2), aw = Math.cos(a / 2); // rotation about the axis up x n
  for (let i = 0; i < W.q.length; i += 4) { const bx = W.q[i], by = W.q[i + 1], bz = W.q[i + 2], bw = W.q[i + 3]; W.q[i] = aw * bx + ax * bw - az * by; W.q[i + 1] = aw * by - ax * bz + az * bx; W.q[i + 2] = aw * bz + az * bw + ax * by; W.q[i + 3] = aw * bw - ax * bx - az * bz; }
}

/** Laid out flat and coming down: chest, elbows and knees take the ground, pads and facemask dig into it. */
function land(sim, e, fell) {
  makeBody(sim, e); const b = e.body, v = Math.sqrt(2 * 9.81 * fell); for (let i = 0; i < 13; i++) { b.V[i * 3] = e.v.x; b.V[i * 3 + 1] = -v; b.V[i * 3 + 2] = e.v.z; b.O[i * 3] = b.O[i * 3 + 1] = b.O[i * 3 + 2] = 0; }
  b.rub = 2.4; b.flat = true; setState(e, 'falling'); e.hurry = 1.0; brace(b, e);
}
/** Lost his balance with nobody holding him. */
function fall(sim, e) {
  if (e.hasBall && e.holds && e.holds.length) return drop(sim, e, 'balance');
  if (e.engaged) giveWay(sim, e);
  makeBody(sim, e); setState(e, 'falling'); e.hurry = 0.9; brace(e.body, e);
}

/** The runner goes down, and everyone who has hold of him goes with him, still holding; loose: the one man whose arms do not close. */
export function drop(sim, c, why, loose = null) {
  const holds = c.holds ? [...c.holds] : [], b = makeBody(sim, c), hit = why === 'hit'; setState(c, 'falling'); c.fellBy = holds[0] ? holds[0].d.id : c.touchedBy ?? -1; brace(b, c); if (hit) { b.relax(0.12); b.bend(JOINT.kneeL, 1.2, 0.5); b.bend(JOINT.kneeR, 0.9, 0.5); grasp(b, c); b.daze = 0.24; }
  const go = hypot2(c.v.x, c.v.z), ahead = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir; if (!hit) { const x = c.v.x * 0.5, z = c.v.z * 0.5 + ahead * 1.4, l = hypot2(x, z) || 1; b.work = { x: x / l, z: z / l, push: 3.2 + 4.2 * R(c, 'strength'), dur: 0.6 + 0.02 * go, phase: c.id * 0.37 }; }
  for (const H of holds) {
    const d = H.d, a = makeBody(sim, d); setState(d, 'falling'); wrapUp(a, d);
    const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, l = hypot2(dx, dz) || 1, nx = dx / l, nz = dz / l, part = partAt(H, c, dx, dz);
    if (H.hang) { for (const g of a.grips) if (g.other === c.ghost) g.other = b; } // he keeps what he has in his hands
    else if (d !== loose) { b.point(part, ...REACH[part], _n); clasp(a, b, part, nx, nz, clasping(H), 0.6); }
    a.work = { x: nx, z: nz, push: 3.0 + 5.0 * R(d, 'tackle') * clamp01(1 - 0.4 * H.slip), dur: 0.62, phase: d.id * 0.37 };
    d.hold = null;
  }
  if (c.holds) c.holds.length = 0; c.ghost = null; c.free = 1; c.gripped = 0; c.stuck = 0; c.towing = 0;
}
/** Each hand of a goes to the far side of the part of b whose middle is in _n; n = the way a faces it. What is out of reach is not held. */
function clasp(a, b, part, nx, nz, force, far) {
  for (const s of [1, -1]) {
    const out = part >= PART.thighL ? 0.07 : 0.16, gx = _n.x + nz * out * s + nx * 0.05, gz = _n.z - nx * out * s + nz * 0.05, L = b.localOf(part, gx, _n.y + 0.03 * s, gz), hand = s > 0 ? PART.foreL : PART.foreR, x = s > 0 ? 0.86 : -0.86;
    a.point(hand, x, 1.51, -0.01, HAND); if (Math.hypot(HAND.x - gx, HAND.y - _n.y, HAND.z - gz) < far) a.grip(hand, ...a.localOf(hand, HAND.x, HAND.y, HAND.z), b, part, ...L, force, 0.05);
  }
}
const HAND = { x: 0, y: 0, z: 0 }, REACH = { [PART.chest]: [0, 1.32, 0], [PART.pelvis]: [0, 1.02, 0], [PART.thighL]: [0.096, 0.72, 0], [PART.thighR]: [-0.096, 0.72, 0] };

/** What a falling man does with his muscles: gathers the ball, folds, reaches for the ground with the free arm. */
function brace(b, e) {
  b.bend(JOINT.kneeL, 0.95, 0.42); b.bend(JOINT.kneeR, 0.8, 0.42);
  b.aim(JOINT.hipL, -0.36, 0.04, 0.05, 0.93, 0.34); b.aim(JOINT.hipR, -0.2, -0.04, -0.05, 0.98, 0.34); b.aim(JOINT.waist, 0.14, 0, 0, 0.99, 0.5); b.aim(JOINT.neck, -0.06, 0, 0, 1, 0.9);
  const reach = (s, el, side) => { b.aim(s, 0, -0.52 * side, -0.22 * side, 0.82, 0.55); b.bend(el, 0.5, 0.5); }; reach(JOINT.shoulderL, JOINT.elbowL, 1); reach(JOINT.shoulderR, JOINT.elbowR, -1); grasp(b, e);
}
/** Whatever happens to him, the arm with the ball stays closed. */
function grasp(b, e) {
  if (!e.hasBall) return; const l = e.ai && e.ai.ballArm === 'L', side = l ? 1 : -1; b.aim(l ? JOINT.shoulderL : JOINT.shoulderR, 0.12, -0.30 * side, -0.52 * side, 0.79, 1.3); b.bend(l ? JOINT.elbowL : JOINT.elbowR, 1.75, 1.5);
}
function wrapUp(b) { // the tackler hugs what he has and lets his legs trail
  b.aim(JOINT.shoulderL, 0, -0.60, -0.10, 0.79, 1.0); b.aim(JOINT.shoulderR, 0, 0.60, 0.10, 0.79, 1.0); b.bend(JOINT.elbowL, 1.0, 0.9); b.bend(JOINT.elbowR, 1.0, 0.9);
  b.bend(JOINT.kneeL, 0.45, 0.35); b.bend(JOINT.kneeR, 0.7, 0.35); b.aim(JOINT.hipL, -0.12, 0, 0.05, 0.99, 0.3); b.aim(JOINT.hipR, -0.22, 0, -0.05, 0.97, 0.3); b.aim(JOINT.neck, -0.12, 0, 0, 0.99, 0.8);
}

/** Both arms under his chest, knees drawn up: he wants to have something under him. */
export function gather(b) { wrapUp(b); b.bend(JOINT.elbowL, 1.5, 0.9); b.bend(JOINT.elbowR, 1.5, 0.9); b.aim(JOINT.waist, 0.22, 0, 0, 0.97, 0.6); b.bend(JOINT.kneeL, 1.0, 0.4); b.bend(JOINT.kneeR, 1.0, 0.4); }

/**
 * Between the grip and the grass both still use their legs: the runner churns on, the man on him drives through him. As long as a
 * shoe finds the ground that pushes his hips along; the knees give way more and more, and what is left is a fall.
 */
function struggle(sim, e, b, dt) {
  const w = b.work; if (!w) return; if (b.down || b.t > w.dur || sim.play.dead) { b.work = null; for (const j of [JOINT.kneeL, JOINT.kneeR, JOINT.hipL, JOINT.hipR]) b.want[j] = Math.min(b.want[j], 0.3); return; }
  const k = 1 - b.t / w.dur, on = 0.35 + 0.65 * k; w.phase += dt * (2.2 + 0.35 * Math.min(6, hypot2(b.vel.x, b.vel.z)));
  for (let i = 0; i < 2; i++) { // one knee comes up while the other leg pushes off behind him
    const s = Math.sin((w.phase + i * 0.5) * Math.PI * 2), hip = 0.42 + 0.62 * s, knee = 0.62 + 0.55 * Math.max(0, s) + 0.25 * (1 - k); b.aim(i ? JOINT.hipR : JOINT.hipL, -Math.sin(hip / 2), 0, i ? -0.05 : 0.05, Math.cos(hip / 2), 0.75 * on); b.bend(i ? JOINT.kneeR : JOINT.kneeL, knee, 0.95 * on);
  }
  if (!b.feet || b.com.y < 0.45) return; const a = w.push * on * dt; for (const i of [PART.pelvis, PART.chest, PART.thighL, PART.thighR]) { b.V[i * 3] += w.x * a; b.V[i * 3 + 2] += w.z * a; }
}

/** Nobody holds his arms up in the air when he has hit the ground: they drop where they are. The one with the ball stays closed. */
function limpArms(b, e) {
  for (const j of [JOINT.shoulderL, JOINT.shoulderR, JOINT.elbowL, JOINT.elbowR]) { const mine = e.hasBall && (j === JOINT.shoulderL || j === JOINT.elbowL) === (e.ai.ballArm === 'L'); if (!mine) b.want[j] = b.grips.length ? 0.22 : 0.05; }
}

const LEGS = [PART.pelvis, PART.thighL, PART.thighR, PART.shinL, PART.shinR], FOLD = [JOINT.waist, JOINT.hipL, JOINT.hipR];
/**
 * Nobody balances on his helmet or his shoulders, on the grass or on another man: his back and his hips give way, and he goes over
 * on the side to which his legs were swinging. In the air nothing helps him.
 */
function topple(b, dt) {
  const { X, V } = b, up = X[1] - X[4]; b.borne = b.vel.y - b.vy > -4 * dt ? 0.08 : b.borne - dt; b.vy = b.vel.y; if (up < 0) b.goes = null; if (up < 0.1 || b.borne <= 0) return;
  if (!b.goes) { const x = 2 * (X[0] - X[3]) + 0.3 * (V[0] - V[3]), z = 2 * (X[2] - X[5]) + 0.3 * (V[2] - V[5]), l = hypot2(x, z) || 1; b.goes = { x: x / l, z: z / l }; }
  for (const i of LEGS) { V[i * 3] += b.goes.x * 14 * dt; V[i * 3 + 2] += b.goes.z * 14 * dt; } for (const j of FOLD) b.want[j] = Math.min(b.want[j], 0.12);
}

const active = [], ghosts = [], SHINS = [PART.shinL * 3 + 1, PART.shinR * 3 + 1];
function bodies(sim, dt) {
  active.length = ghosts.length = 0; for (const e of sim.players) if (e.body && e.onField) active.push(e.body);
  if (!active.length) return;
  for (const e of sim.players) if (e.ghost) { // a man on his feet with somebody hanging on him
    if (e.body || !e.holds || !e.holds.some((H) => H.hang)) { e.ghost = null; continue; } if (e.ghost.new) e.ghost.new = false; else { drawn(sim, e, _w1); e.ghost.follow(e, _w1, dt, false); } ghosts.push(e.ghost);
  }
  stepBodies(active, dt, sim.env, (a, b, J) => { if (J > 150 && !sim.play.dead && a.e.team !== b.e.team && !(a.said > sim.t)) { a.said = b.said = sim.t + 0.5; } }, ghosts);
  for (const g of ghosts) { const J = g.J, l = hypot2(J.x, J.z), k = l > PULL * dt ? PULL * dt / l : 1; shove(g.e, J.x * k, J.z * k, clamp(g.at, 0.3, 1.3)); }
  for (const b of active) {
    const e = b.e; b.where(e.p); e.v.x = b.vel.x; e.v.z = b.vel.z; e.v.y = 0;
    if (b.work) struggle(sim, e, b, dt);
    if (!b.over && b.X[1] - b.X[4] > 0.18 && b.com.y > 0.45) { const X = b.X; if (X[1] - X[4] > 0.27 || Math.min(X[SHINS[0]], X[SHINS[1]]) > X[4] + 0.35) { b.over = true; nameFlip(sim, e); } }   // his hips are over his chest and his legs over both: he stands on his head in the air
    if (b.daze > 0 && (b.daze -= dt) <= 0) { if (b.down) b.sorted = false; else brace(b, e); } // for a moment he is a doll, then he remembers the ground
    if (!b.sorted && b.down) { b.sorted = true; b.relax(0.32); limpArms(b, e); }          // the ground took over
    topple(b, dt);
    if (e.hasBall && !sim.play.dead) {
      const at = e.p.z * (e.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir); if (e.best === undefined || at > e.best) e.best = at; e.stall = at < e.best - 0.15 ? (e.stall || 0) + dt : 0;
      // on the grass, or held up by so many men that nothing goes forward any more
      if (b.down) groundedCarrier(sim, e, b); else if (e.fellBy >= 0 && (b.t > PILE.up || e.stall > PILE.stall)) groundedCarrier(sim, e, b);
    }
    if (b.t > 0.5 && b.tone > 0.35) b.tone = Math.max(0.35, b.tone - dt * 0.8);
    if (b.asleep) b.t += dt; const settled = b.asleep || b.still > 0.12 || b.t > 2.6 || (sim.game?.sinceWhistle ?? 0) > 0.2 && sim.play.dead && b.com.y < 0.3 && hypot2(b.vel.x, b.vel.z) < 0.8; if (e.hold) continue; const S = sim.play.struck, sore = S && S.on === e.id && S.J > BEATEN ? 1.1 : 0; if (!sim.play.dead ? settled && b.t > (e.hurry || 0.8) + sore : b.t > 0.8 + sore && !b.under && (sim.play.honour?.by === e.id || !b.on && (settled || b.t > 1.4 + sore)) || b.t > 6) rise(sim, e, b); // (the man of the play is up first, and does not wait until the others under him have sorted themselves out)
  }
  fences(sim); if (sim.play.dead) untangle(sim, dt);
}
const LIES = [PART.pelvis, PART.chest, PART.head, PART.thighL, PART.thighR];
/** a lies across b: some of his trunk is right above some of the other's. */
function across(a, b) {
  if (Math.abs(a.com.x - b.com.x) > 1.5 || Math.abs(a.com.z - b.com.z) > 1.5) return false;
  for (const i of LIES) for (const j of LIES) { const x = a.X[i * 3] - b.X[j * 3], z = a.X[i * 3 + 2] - b.X[j * 3 + 2], y = a.X[i * 3 + 1] - b.X[j * 3 + 1]; if (y > 0.07 && y < 0.55 && x * x + z * z < 0.075) return true; }
  return false;
}
/**
 * The ball is dead: hands off, and the pile comes apart from the top. A man who lies on others rolls off to the side he already
 * hangs over; nobody gets up as long as somebody lies on him.
 */
function untangle(sim, dt) {
  const since = sim.game?.sinceWhistle ?? 1; for (const b of active) { b.on = null; b.under = false; }
  for (const b of active) for (const o of active) if (o !== b && b.com.y > o.com.y && across(b, o)) { b.on = o; o.under = true; }
  if (since >= 0.3) for (const b of active) {
    if (b.grips.length) b.grips.length = 0;
    if (!b.on || b.under) { if (!b.on) b.away = null; continue; }                      // first the ones on top
    const o = b.on; if (!b.away) { let x = b.com.x - o.com.x, z = b.com.z - o.com.z; const ax = o.X[3] - o.X[0], az = o.X[5] - o.X[2], l = hypot2(ax, az), d = hypot2(x, z) || 1; /* the short way: across the man under him, not along him */ if (l > 0.15 || d < 0.12) { const s = ((x * az - z * ax || b.e.id % 2 - 0.5) > 0 ? 1 : -1) / (l || 1); x = az * s; z = -ax * s; } else { x /= d; z /= d; } b.away = { x, z, t: 0, px: b.com.x, pz: b.com.z }; b.asleep = false; b.relax(0.5); }
    // elbows and knees: he pushes himself off, and turns over the side of the man under him as he goes
    const A = b.away; if ((A.t += dt) > 0.3) { if (hypot2(b.com.x - A.px, b.com.z - A.pz) < 0.12) { const s = b.e.id % 2 ? 1 : -1, x = A.x; A.x = -A.z * s; A.z = x * s; } A.t = 0; A.px = b.com.x; A.pz = b.com.z; } // somebody is in his way there: round the other way
    const bx = b.X[3] - b.X[0], bz = b.X[5] - b.X[2], l = hypot2(bx, bz) || 1, side = (A.x * bz - A.z * bx) / l, k = Math.min(1, dt * 16);
    for (const i of LIES) { const i3 = i * 3; b.V[i3] += (A.x * 1.3 - b.V[i3]) * k; b.V[i3 + 2] += (A.z * 1.3 - b.V[i3 + 2]) * k; b.V[i3 + 1] += 6 * dt; }
    for (const i of [PART.pelvis, PART.chest]) { const w = 2.6 * side; b.O[i * 3] += (bx / l * w - b.O[i * 3]) * k * 0.6; b.O[i * 3 + 2] += (bz / l * w - b.O[i * 3 + 2]) * k * 0.6; }
    b.still = 0;
  }
}
/** Knee, elbow, back or helmet on the grass with the ball in his hands. */
function groundedCarrier(sim, e, b) {
  const touched = e.fellBy >= 0 || (e.touched !== undefined && sim.t - e.touched < 1.2) || b.flat || b.t > 0.7; if (!touched) return; // (whoever throws himself down with the ball is down where he lands)
  setState(e, 'down'); const by = e.fellBy >= 0 ? e.fellBy : e.touchedBy ?? -1, ahead = e.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir;
  // forward progress: the spot is as far as he got before they drove him back
  const arm = b.X[(e.ai.ballArm === 'L' ? PART.foreL : PART.foreR) * 3 + 2] * ahead + 0.12, at = Math.max(e.p.z * ahead, Math.min(arm, e.p.z * ahead + 0.9)); // the ball counts, not his belt
  const z = (e.best !== undefined && e.best > at ? e.best : at) * ahead; sim.emit('tackle', { by, on: e.id, big: false, spot: z });
}
/** Physics lets go: he gets up from exactly the way he lies. */
function rise(sim, e, b) {
  const k = 1 / (e.ph.scale || 1), L = lying(b.Q, PART.chest * 4, b.X[1] * k, b.X[4] * k), s = L.front < 0 ? 1 : -1, was = e.yaw;
  e.lies = L; e.ai.prone = L.front < 0; e.yaw = headingOf((b.X[3] - b.X[0]) * s, (b.X[5] - b.X[2]) * s); // he comes up facing the way he lies: toward his feet from his back, ahead from his belly
  for (const o of sim.players) if (o.body) o.body.grips = o.body.grips.filter((g) => g.other !== b);
  e.p.x = b.X[0]; e.p.z = b.X[2]; e.body = null; e.p.y = 0; e.v.x = e.v.z = 0; clearBalance(e); e.hurry = 0; e.fellBy = -1; b.reset(); e.act = null; const waits = sim.play.dead ? sim.play.lift?.some((q) => q.on === e.id && !q.done) : e.hasBall; e.rise = null; setState(e, waits ? 'down' : 'getup'); // (somebody is coming to pull him up: he waits for the hand)
  if (!waits) { startRise(sim, e); if (!sim.play.dead) e.rise.turn = clamp(wrap(was - e.yaw), -1.5, 1.5); } // (in the middle of a play he comes round to it as soon as he has his feet under him)
}
/** Men on their feet do not stand inside men on the ground: they are pushed off, and may trip. */
function fences(sim) {
  for (const b of active) for (const e of sim.players) {
    if (e.body || !e.onField || e.state === 'down' || e.state === 'getup' && sim.play.dead || e.p.y > 0.35 || e.over === b.e.id && b.t < 0.9 || b.e.hold && b.e.hold.c === e) continue; const dx0 = e.p.x - b.com.x, dz0 = e.p.z - b.com.z; if (dx0 * dx0 + dz0 * dz0 > 2.2) continue;
    for (const i of [PART.pelvis, PART.chest, PART.head, PART.thighL, PART.thighR]) {
      const dx = e.p.x - b.X[i * 3], dz = e.p.z - b.X[i * 3 + 2], d = Math.sqrt(dx * dx + dz * dz), r = 0.36; if (d >= r || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, vn = (b.V[i * 3] - e.v.x) * nx + (b.V[i * 3 + 2] - e.v.z) * nz, m = Math.min(30, b.m[i] * 2), k = (r - d) * (e.state === 'getup' ? 0.06 : 0.35); e.p.x += nx * k; e.p.z += nz * k;
      if (vn > 0.4 && e.state !== 'getup') { const j = Math.min(90, vn * m * 0.6); shove(e, nx * j, nz * j, clamp(b.X[i * 3 + 1], 0.1, 1.2)); b.V[i * 3] -= nx * j / b.m[i] * 0.5; b.V[i * 3 + 2] -= nz * j / b.m[i] * 0.5; }
    }
  }
}
export const yardsOf = (m) => m / YD;
