// Blocks: two or three men fighting through their hands and pads.
//
// A blocker asks for a man with e.block = { on, kind: 'pass'|'drive', x, z }; (x, z) is the way he wants to move him on
// a run. The defender only asks to get somewhere, with his cmd. There is no timer that ends a block. Legs push against
// legs, the lower man pushes harder, hands grab and lose their grip, and the block is over when the defender's shoulder
// is past the blocker's, when somebody falls, or when the blocker lets go.
//
// An engagement: { o, d, t, pass, grip 0..1, edge, next, burst, side, help, lead } on both men as e.engaged.
// The second man of a double team carries his own record whose `lead` is the first one, and `past`, the side of that man on which his helmet goes.
import { hypot2, headingOf, clamp, clamp01, lerp, wrap } from '../core/math.js';
import { setState, startAct } from './player.js';
import { shove, jar } from './balance.js';
import { makeBody } from './tackle.js';
import { namePancake } from './impact.js';

export const GAP = 0.74, ARMS = 0.90;           // from man to man, metres: pad on pad in a run, on a pass he keeps him off with his arms
const R = (e, k, d = 65) => ((e.rt && e.rt[k]) ?? d) / 100;
/** What a man's legs can push with, in newtons, when he is set and low. About body weight for the strongest. */
export const legs = (e) => e.mass * 9.81 * (0.50 + 0.52 * R(e, 'strength', 72)) * (0.78 + 0.22 * clamp01((e.stamina ?? 1) * 1.5));
const blockSkill = (o, pass) => R(o, pass ? 'passBlock' : 'runBlock', o.pos === 'WR' ? 42 : 52);
const rushSkill = (d, pass) => (pass ? Math.max(R(d, 'passRushPower', 55), R(d, 'passRushFinesse', 55)) : R(d, 'blockShed', 58));

export function stepBlocks(sim, dt) {
  for (const o of sim.players) if (o.block && !o.engaged) join(sim, o);
  for (const o of sim.players) { const g = o.engaged; if (g && g.o === o && !g.lead) fight(sim, g, dt); }
}

/** Pads meet. Whether it becomes a block depends on whether he is square to his man when he gets there. */
function join(sim, o) {
  if (o.state !== 'up' || o.body) return;
  const d = sim.players[o.block.on]; if (!d || d.state !== 'up' || d.body || d.lunge || d.hold || !d.onField) return;
  const dx = d.p.x - o.p.x, dz = d.p.z - o.p.z, dist = hypot2(dx, dz) || 1e-6; if (dist > 3.2) return; const nx = dx / dist, nz = dz / dist, face = Math.sin(o.yaw) * nx + Math.cos(o.yaw) * nz, back = Math.sin(d.yaw) * nx + Math.cos(d.yaw) * nz;
  // each sees the other coming, also when the last clash went wrong and they still stand in front of each other: the hands go up before the pads meet
  if (face > 0.25 && back < 0.2) { sees(o, d, dist, nx, nz); if (!d.engaged) sees(d, o, dist, -nx, -nz); }
  if ((o.ai.beatUntil ?? 0) > sim.t) return;
  if (dist < 2.4) { const k = clamp01((2.4 - dist) / 1.2); o.crouch = k; if (!d.engaged) d.crouch = Math.max(d.crouch, 0.8 * k); } if (dist > 1.8) return;
  if (face < 0.1 || back > 0.55) return;         // not in front of him, or it would be a block in the back
  { const k = clamp01((1.8 - dist) / 0.6), g = d.engaged; o.meet = g && g.o !== o ? k * past(o, g.o) : k; d.meet = Math.max(d.meet, k); } const pass = o.block.kind === 'pass'; if (dist > (pass || d.engaged ? 1.0 : 1.12)) return; // on a run he reaches for a man who is on his way past him
  if (d.engaged) { const g = d.engaged; if (g.o !== o && !g.help && !g.lead) { g.help = o; o.engaged = { o, d, t: 0, pass, lead: g, grip: 0.5, past: past(o, g.o) }; } return; }
  if ((d.ai.freeUntil ?? 0) > sim.t) return;
  const rx = d.v.x - o.v.x, rz = d.v.z - o.v.z, closing = Math.max(0, -(rx * nx + rz * nz)), across = Math.abs(rx * -nz + rz * nx), rng = sim.rng.phys;
  if (pass && closing > 2.6 && d.mass > o.mass + 9 && !d.ai.cut && rng.chance(0.4)) return cut(sim, o, d, nx, nz);
  const mu = o.mass * d.mass / (o.mass + d.mass), J = mu * closing;
  o.v.x -= nx * J / o.mass; o.v.z -= nz * J / o.mass; d.v.x += nx * J / d.mass; d.v.z += nz * J / d.mass;
  if (J > 90) { jar(o, -nx * J * 0.9 / o.mass, -nz * J * 0.9 / o.mass); jar(d, nx * J * 0.9 / d.mass, nz * J * 0.9 / d.mass); sim.emit('pads', { a: o.id, b: d.id, impulse: J, x: (o.p.x + d.p.x) / 2, y: 1.2, z: (o.p.z + d.p.z) / 2 }); const low = (o.padLevel ?? 0.4) - (d.padLevel ?? 0.4); shove(o, -nx * J * 0.22 * (1 - low), -nz * J * 0.22 * (1 - low), 1.25); shove(d, nx * J * 0.22 * (1 + low), nz * J * 0.22 * (1 + low), 1.25); }
  const so = blockSkill(o, pass), sd = rushSkill(d, pass), grip = clamp(0.66 + 0.5 * (so - sd) - (pass ? 0.085 : 0.12) * across - 0.22 * (1 - face) + rng.normal(0, pass ? 0.12 : 0.17), 0, 1);
  // he only got a piece of him: all that weight goes past the man, and somebody who had thrown himself into it may well end up on his face
  if (grip < 0.2) { const j = o.mass * (0.8 + 0.7 * closing) * rng.range(0.3, 1.3); shove(o, nx * j, nz * j, 1.2); d.ai.freeUntil = sim.t + (pass ? 0.22 : 0.35); o.ai.beatUntil = sim.t + (pass ? 0.3 : 0.55); return; }
  o.engaged = d.engaged = { o, d, t: 0, pass, grip, edge: rng.normal(0, pass ? 0.07 : 0.30), next: pass ? rng.range(0.5, 0.85) : rng.range(0.08, 0.24), fresh: !pass, burst: 0, side: 0, help: null, lead: null, vx: (o.v.x * o.mass + d.v.x * d.mass) / (o.mass + d.mass), vz: (o.v.z * o.mass + d.v.z * d.mass) / (o.mass + d.mass) };
}

/** e has o in front of him: so many seconds until their pads meet, at the speed they come together (out of a stance they are only starting). Nothing here goes by it, it is for the eye. */
function sees(e, o, dist, nx, nz) { const t = (dist - 1.06) / Math.max(1.5, (e.v.x - o.v.x) * nx + (e.v.z - o.v.z) * nz + 0.8); if (t < 0.5 && (!e.foe || t < e.foeT)) { e.foe = o; e.foeT = t; } }

/** On which side of the first blocker the second man of a double team stands, 1 his left, -1 his right: there his helmet goes, on the outside of the man they both have. */
const past = (e, o) => ((e.p.x - o.p.x) * Math.cos(e.yaw) - (e.p.z - o.p.z) * Math.sin(e.yaw) < 0 ? -1 : 1);

/** A back in front of a man who is much heavier than he is throws himself at his thighs. */
function cut(sim, o, d, nx, nz) {
  d.ai.cut = true; startAct(o, 'cutblock', 0.7); const v = Math.max(3.2, hypot2(o.v.x, o.v.z) + 1.4); o.v.x = nx * v; o.v.z = nz * v; o.v.y = 0.2; makeBody(sim, o); setState(o, 'falling'); o.hurry = 0.9;
  o.body.blow(nx * o.mass * 1.6, -o.mass * 0.9, nz * o.mass * 1.6, o.p.x, 1.2, o.p.z, 0.2); const J = o.mass * 2.1; shove(d, -nx * J, -nz * J, 0.42); d.v.x *= 0.45; d.v.z *= 0.45; d.ai.freeUntil = sim.t + 0.6; o.ai.beatUntil = sim.t + 1.5;
  sim.emit('pads', { a: o.id, b: d.id, impulse: J, x: (o.p.x + d.p.x) / 2, y: 0.7, z: (o.p.z + d.p.z) / 2 });
}

/** One of the two in a block is going down: the other one was leaning on him with all he had. */
export function giveWay(sim, e) {
  const g = e.engaged.lead || e.engaged, up = g.o === e ? g.d : g.d === e ? g.o : null; if (!up || up.body || up.state !== 'up') return;
  let x = e.p.x - up.p.x, z = e.p.z - up.p.z; const l = hypot2(x, z) || 1; x /= l; z /= l; const m = Math.max(0, (g.vx || 0) * x + (g.vz || 0) * z), j = up.mass * (1.2 + 1.7 * m) * sim.rng.phys.range(0.6, 1.7); shove(up, x * j, z * j, 1.15);
  if (up === g.o && m > 0.8) { sim.emit('pancake', { by: up.id, on: e.id }); if (m > 1.7) namePancake(sim, up, e, j); }
}

export function part(g) {
  const { o, d, help } = g; if (o.engaged === g) o.engaged = null; if (d.engaged === g) d.engaged = null;
  if (help && help.engaged && help.engaged.lead === g) { help.engaged = null; if (d.state === 'up' && !d.engaged && help.state === 'up' && help.block && help.block.on === d.id) help.engaged = d.engaged = { o: help, d, t: 0.3, pass: g.pass, grip: 0.45, edge: 0, next: 0.4, burst: 0, side: 0, help: null, lead: null, vx: g.vx, vz: g.vz }; }
  o.hands.L.w = o.hands.R.w = d.hands.L.w = d.hands.R.w = 0; o.free = d.free = 1;
}

/** Double team: the partner takes the man over, so that this one can climb to the next level. */
export function handOver(g) {
  const n = g.help; if (!n || n.state !== 'up') return false; g.help = null; g.o.engaged = null; g.o.hands.L.w = g.o.hands.R.w = 0;
  g.o = n; n.engaged = g; g.grip = Math.min(g.grip, 0.62); g.side = 0; return true;
}

function fight(sim, g, dt) {
  const { o, d } = g, rng = sim.rng.phys; g.t += dt; g.next -= dt; g.burst = Math.max(0, g.burst - dt);
  if (o.state !== 'up' || d.state !== 'up' || o.body || d.body || d.lunge || d.hold || !o.block || (o.block.on !== d.id && g.t > 0.3)) return part(g);
  let nx = d.p.x - o.p.x, nz = d.p.z - o.p.z; const L = hypot2(nx, nz) || 1; nx /= L; nz /= L; if (L > 1.25) return part(g);
  const tx = -nz, tz = nx, w = hypot2(d.cmd.x, d.cmd.z), ux = w > 0.2 ? d.cmd.x / w : -nx, uz = w > 0.2 ? d.cmd.z / w : -nz;
  const front = -(ux * nx + uz * nz), so = blockSkill(o, g.pass), sd = rushSkill(d, g.pass), help = g.help && g.help.state === 'up' && g.help.block && g.help.block.on === d.id ? g.help : null;
  if (g.help && !help) { g.help.engaged = null; g.help = null; }
  // the way round: whichever side he is already on, or the side his job sends him
  const lat = ux * tx + uz * tz; if (!g.side || Math.abs(lat) > 0.25) g.side = Math.sign(lat || (rng.chance(0.5) ? 1 : -1));
  // whoever is walked backwards has little left under him to catch himself with
  { const go = g.vx * nx + g.vz * nz; d.free = 1 - 0.36 * clamp01(go / 1.6); o.free = 1 - 0.55 * clamp01(-go / 1.6); }
  // hands. Nobody holds up a rusher for ever: from three seconds on he wins more and more of the clashes
  if (g.next <= 0) {
    const c = sim.carrier(), near = c && (g.pass || g.fresh ? true : hypot2(c.p.x - d.p.x, c.p.z - d.p.z) < 5.5 || g.t > 1.3), first = g.fresh ? -0.24 + (d.ai.shoot ? 0.85 : 0) : 0; g.fresh = false; // the first clash of hands on a run
    if (!near) g.next = 0.2;
    else {
      g.next = rng.range(0.6, 0.95); g.clash = g.t; const z = rng.normal((g.pass ? -1.6 + 1.5 * clamp(sim.play.t - 2.45, 0, 3) : -1.05) + first + 3.6 * (sd - so) - (help ? 0.8 : 0) - 0.7 * (g.grip - 0.6) + (g.push || 0), 1), power = R(d, 'passRushPower', 55) >= R(d, 'passRushFinesse', 55), name = power ? (rng.chance(0.55) ? 'bull' : 'rip') : (rng.chance(0.55) ? (g.side > 0 ? 'swimR' : 'swimL') : g.pass && g.t > 0.5 && rng.chance(0.4) ? (g.side > 0 ? 'spinL' : 'spinR') : 'rip');
      g.push = 0; if (z > -0.7) startAct(d, name, name === 'bull' ? 0.8 : name.startsWith('spin') ? 0.62 : 0.55, name === 'rip' ? { side: g.side > 0 ? 'R' : 'L' } : undefined); // the arm next to the blocker rips
      if (z > 0) { g.grip = Math.min(g.grip, 0.12); g.burst = 0.5; g.won = name; const J = (name === 'bull' ? 1.5 + 0.7 * Math.min(2, z) : 1.5 + 0.8 * Math.min(2, z)) * d.mass; shove(o, (name === 'bull' ? -nx : tx * -g.side) * J, (name === 'bull' ? -nz : tz * -g.side) * J, 1.25); if (g.pass) sim.emit('beat', { by: d.id, on: o.id, move: name }); }
      else if (z > -0.7) { g.grip = Math.max(0.2, g.grip - 0.22); g.burst = 0.18; }
      else if (z < -2.2) { // the blocker gets under him: with the legs already going he is run over
        g.grip = Math.min(1, g.grip + 0.25); const go = Math.max(0, g.vx * nx + g.vz * nz), J = o.mass * (0.55 + 1.1 * go + (help ? 0.5 : 0)) * Math.min(1.7, -z / 2.2); shove(d, nx * J, nz * J, 1.3);
      }
    }
  }
  if (g.burst <= 0) g.grip = Math.min(0.85, g.grip + dt * 0.18 * so);
  // on a run the blocker has inside hands on him: going sideways does not free him, it only wears the grip down
  if (g.pass) { if (front < 0.12) g.grip -= dt * 2.4; } else if (front < 0.35) g.grip -= dt * (0.42 + 0.45 * sd - 0.35 * so) * (1.2 - 0.75 * front) * (help ? 0.6 : 1);
  if (g.pass ? front < 0.02 : front < 0.25 && g.grip < 0.18 || g.grip <= 0.02) { d.ai.freeUntil = sim.t + (g.pass ? 0.8 : 0.5); o.ai.beatUntil = sim.t + 0.45; return part(g); }
  // legs
  const most = g.pass ? 0.22 : 0.46, lev = clamp((sd - so) * 0.28 + g.edge, -most, most), Fd = legs(d) * (1 + lev) * clamp01(w) * (g.won === 'bull' && g.burst > 0 ? 1.35 : 1), Fo = legs(o) * (1 - lev) * (g.pass ? 0.98 : 1.22), M = o.mass + d.mass + (help ? help.mass * 0.6 : 0);
  let vx = g.vx, vz = g.vz, fx, fz;            // how the pair travels as one; working round each other is not part of it
  if (g.pass) { const vn = vx * nx + vz * nz, Fn = Fo * (vn > 0.25 ? 0 : 1); fx = nx * (Fn - Fd * Math.max(0, front)); fz = nz * (Fn - Fd * Math.max(0, front)); }
  else { const m = hypot2(o.block.x, o.block.z) || 1, bx = o.block.x / m, bz = o.block.z / m; // part of the push goes into keeping him from crossing the blocker's face
    const wall = 0.55 * g.grip + 0.15, fd = Fd * (0.55 + 0.4 * Math.max(0, front)); fx = (bx * 0.85 - ux * wall) * Fo + ux * fd; fz = (bz * 0.85 - uz * wall) * Fo + uz * fd; if (help) { const F = legs(help) * 0.8; fx += bx * F; fz += bz * F; } }
  const drag = Math.exp(-2.5 * dt); vx = (vx + fx / M * dt) * drag; vz = (vz + fz / M * dt) * drag; const s = hypot2(vx, vz), cap = g.pass ? 2.6 : 2.2; if (s > cap) { const k = 1 - Math.min(1, dt * 9) * (1 - cap / s); vx *= k; vz *= k; } g.vx = vx; g.vz = vz;
  // feet: he works round, the blocker mirrors him
  // a second man on that side of him shuts the way round there
  const shut = help && ((help.p.x - o.p.x) * tx + (help.p.z - o.p.z) * tz) * g.side > 0 ? 0.35 : 1, round = shut * (g.pass ? 1 : 0.62) * g.side * (g.burst > 0 && g.won ? 1.35 : 1) * (0.45 + 1.55 * sd) * (1.05 - 0.9 * g.grip) + (g.burst > 0 ? g.side * 0.9 : 0), quick = (0.35 + 1.45 * so) * (0.55 + 0.45 * g.grip) * (g.burst > 0 && g.won ? 0.45 : 1), mirror = clamp(round, -quick, quick) * (front > 0.97 ? 0.8 : 1);
  d.p.x += tx * round * dt; d.p.z += tz * round * dt; o.p.x += tx * mirror * dt; o.p.z += tz * mirror * dt;
  o.p.x += vx * dt; o.p.z += vz * dt; d.p.x += vx * dt; d.p.z += vz * dt;
  o.v.x = vx + tx * mirror; o.v.z = vz + tz * mirror; d.v.x = vx + tx * round; d.v.z = vz + tz * round;
  let mx = d.p.x - o.p.x, mz = d.p.z - o.p.z; const D = hypot2(mx, mz) || 1; mx /= D; mz /= D; const e = (D - (g.pass ? ARMS : GAP)) * Math.min(1, dt * 14) * 0.5; o.p.x += mx * e; o.p.z += mz * e; d.p.x -= mx * e; d.p.z -= mz * e;
  turn(o, headingOf(mx, mz), 7 * dt); turn(d, headingOf(-mx * 0.7 + ux * 0.3, -mz * 0.7 + uz * 0.3), 7 * dt);
  o.padLevel = lerp(o.padLevel ?? 0.4, 0.55 + 0.2 * so, dt * 5); d.padLevel = lerp(d.padLevel ?? 0.4, 0.5 + 0.2 * sd, dt * 5); o.stamina = Math.max(0, o.stamina - dt * 0.003); d.stamina = Math.max(0, d.stamina - dt * 0.007);
  if (help) second(sim, g, help, vx, vz, dt);
}
/** The other half of a double team: hip to hip with his partner, on the man's far shoulder. */
function second(sim, g, e, vx, vz, dt) {
  const { o, d } = g, far = g.pass ? ARMS : GAP, dx = d.p.x - o.p.x, dz = d.p.z - o.p.z, l = hypot2(dx, dz) || 1, nx = dx / l, nz = dz / l, s = Math.sign((e.p.x - o.p.x) * -nz + (e.p.z - o.p.z) * nx) || 1, a = 0.95 * s;
  const gx = d.p.x - (nx * Math.cos(a) + nz * Math.sin(a)) * far, gz = d.p.z - (nz * Math.cos(a) - nx * Math.sin(a)) * far;
  // stand on the side he came from: of the two mirror positions take the nearer one
  const hx = d.p.x - (nx * Math.cos(a) - nz * Math.sin(a)) * far, hz = d.p.z - (nz * Math.cos(a) + nx * Math.sin(a)) * far, near = Math.hypot(gx - e.p.x, gz - e.p.z) < Math.hypot(hx - e.p.x, hz - e.p.z), px = near ? gx : hx, pz = near ? gz : hz;
  const ex = px - e.p.x, ez = pz - e.p.z, q = hypot2(ex, ez), v = Math.min(3.2, q * 7), k = q > 1e-4 ? v / q : 0; e.v.x = vx + ex * k; e.v.z = vz + ez * k; e.p.x += e.v.x * dt; e.p.z += e.v.z * dt; turn(e, headingOf(d.p.x - e.p.x, d.p.z - e.p.z), 8 * dt); e.engaged.t += dt;
}
function turn(e, h, most) { const a = wrap(h - e.yaw); e.yaw = wrap(e.yaw + clamp(a, -most, most)); }
