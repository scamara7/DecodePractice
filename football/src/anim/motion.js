// The animator: turns what the simulation says about a man (where he is, how fast, what he is doing) into a body.
//
//   await loadMotion(url)      once
//   p.anim = makeAnim(p)       per man
//   stepAnim(p, dt)            every tick, after he has moved
//   evalPose(p, pose)          his animated pose (what physics pulls the muscles toward, even while p.body is set)
//   poseWorld(p, W)            what to draw: the animated body, or a copy of p.body.W while physics owns him
//   calm(p, was, W)            after that, once a tick: nobody on the ground throws an arm or a leg about faster than a man can
//
// How it works. Every tick stepAnim mixes one frame (see library.js) from layers: gaits blended by speed and direction
// of travel, the standing pose, how he carries the ball, the block he is in, and the current action. Any sudden change
// of layer is absorbed as an offset that fades out, so nothing pops. Feet that are down are nailed to the turf in world
// space. poseWorld then builds the skeleton: trunk first, arms on the chest, legs by inverse kinematics to the feet.
// Pure and deterministic: no DOM, no clock, no randomness.
import { B, N, PARENT, OFFSET, REST, TIP, makeWorldPose, poseFromWorld } from './skeleton.js';
import { LEG, ARM, solveLimb, bulge, frameQuat } from './ik.js';
import { F, FRAME, QUATS, readLibrary, mirrorFrames } from './library.js';
import { ACTIONS, findClip } from './actions.js';
import { HOLDS, makeGrapple, stepBlockPose, stepApproach, restBlockPose, handHolds } from './grapple.js';
import { makeWait, takeStance, stepWait, lifted } from './waiting.js';
import { SAVE } from '../sim/balance.js';
import { fractions } from '../sim/player.js';
import { clamp, clamp01, headingOf, hypot2, hypot3, lerp, qAxis, qConj, qCopy, qMul, qNlerp, qNorm, qRot, smooth, smoothstep, tempo, toward, wrap, PI, TAU, DEG } from '../core/math.js';

const G = 9.81, BALL_Y = REST[B.toeL * 3 + 1];
let LIB = null;

/** Loads the motion library. source: URL or path of motion.bin, or its bytes. */
export async function loadMotion(source) {
  const { meta, data } = await readLibrary(source), flip = mirrorFrames(data);
  const gait = (name) => ({ name, ...meta.gaits[name] });
  const clips = {};
  for (const [name, c] of Object.entries(meta.actions)) clips[name] = { name, ...c, still: weights(c.still), move: weights(c.move) };
  LIB = {
    data, flip, clips, poses: meta.poses, K: meta.gaits.walk.n,
    fwd: ['creep', 'trot', 'stride', 'sprint'].map(gait), easy: ['walk', 'jog', 'run', 'stride', 'sprint'].map(gait), strut: [gait('strut')], back: ['backwalk', 'backpedal'].map(gait),
    side: ['sidestep', 'shuffle'].map(gait), chop: [gait('chop')], set: [gait('set')], pocket: [gait('hitch')], drop: [gait('drop')], burst: [gait('burst')], brake: [gait('brake')], drive: [gait('drive')],
  };
  return LIB;
}
const weights = (w) => Float64Array.of(w.root, w.pelvis, w.chest, w.head, w.armL, w.armR, w.legs);

// ---------------------------------------------------------------- state
const IDLES = ['stand', 'handsOnHips', 'stand', 'folded'];

/** A fresh animator state for one man. Everything a step needs lives here; nothing is allocated later. */
export function makeAnim(e) {
  if (!LIB) throw new Error('loadMotion() first');
  const a = {
    phase: ((e.id * 0.618) % 1 + 1) % 1, time: (e.id * 1.37) % 7, landed: 0,
    px: e.p.x, pz: e.p.z, yaw: e.yaw, turn: 0, owed: 0, turnRate: 10, vx: 0, vz: 0, ax: 0, az: 0, speed: 0, gaitV: 0,
    dx: 0, dz: 1, hip: 0, sideSign: 1, fam: Float64Array.of(1, 0, 0, 0, 0, 0, 0, 0, 0, 0), ahead: 0, M: 0, amp: 0,
    leanX: 0, leanZ: 0, drop: 0, sway: new Float64Array(6), slipX: 0, slipZ: 0, towX: 0, towZ: 0, low: 0, back: 0, sink: 0, tipX: 0, tipZ: 0, go: 0, cut: 0, pivot: 0, neck: Float64Array.of(0, 0, 0, 1), trunk: Float64Array.of(0, 0, 0, 1, 0, 0, 0, 1), free: 1, lain: 1, settle: 8, limp: new Float64Array(N * 4), limpHip: new Float64Array(3), air: 0,
    styleOf: 0, stride: 1, lift: 1, wide: 0, post: 0, roll: 0, still: '', wait: makeWait(), near: 'L', taker: false, act: null, tail: 0, pull: 1, cue: { name: '', t: 0, dur: 1 }, clip: null, mirrored: false, actT: 0, actKey: '', serial: 0, lying: '',
    carry: Float64Array.of(0, 0), qb: 0, engage: 0, clash: 0, shove: 0, strain: 0, easy: 0, loose: 'easy', strut: 0, crouch: 0, grab: 0, grabLow: 0, haul: 0, over: 0, head: 0, pinned: 0, churn: 0, brace: 0, save: 0, saveX: 0, saveZ: 1, jar: Float64Array.of(0, 0, 0, 0, 0, 0, 0, 0), jarN: 0, cover: 0, face: 0, guard: 0, lost: 0, rest: 0, mood: 'handsOnHips', ease: 0, bend: 0, mesh: 0, fend: 1, high: 0, rise: 0, bob: 0, bobV: 0, plate: new Float64Array(9), box: new Float64Array(12), room: new Float64Array(4), aside: 0, give: 0, rear: 0, up: 0,
    lookYaw: 0, lookPitch: 0, lookW: 0, lookTurn: 0,
    grapple: makeGrapple(),
    hand: new Float64Array(6), handW: Float64Array.of(0, 0),
    f: new Float32Array(FRAME), raw: new Float32Array(FRAME), off: new Float32Array(FRAME), offT: 0, offDur: 0,
    leg: new Float64Array(6), corr: new Float64Array(6), lock: new Float64Array(4), down: Uint8Array.of(0, 0), stepT: Float64Array.of(-1, -1), stepC: new Float64Array(4), track: new Float64Array(4), skim: Float64Array.of(0, 0),
    arm: new Float64Array(32), arm0: new Float64Array(32), leg0: new Float64Array(32), curl: new Float64Array(2), bodyW: makeWorldPose(), hadBody: false,
    idle: IDLES[Math.abs(Math.floor(e.id * 2.7)) % 4],
  };
  for (const o of [a, a.wait, a.grapple, a.cue]) fractions(o); e.anim = a;
  stepAnim(e, 0);
  return a;
}

// ---------------------------------------------------------------- mixing frames
/** out += w * row, with each quaternion flipped onto the hemisphere already in out. */
function accumulate(out, data, row, w, along, first) {
  const o = row * FRAME;
  if (first) { for (let k = 0; k < FRAME; k++) out[k] = data[o + k] * w; } else {
    for (let k = 0; k < FRAME; k++) out[k] += data[o + k] * w;
    for (let i = 0; i < QUATS.length; i++) {
      const q = QUATS[i], a = out[q] - data[o + q] * w, b = out[q + 1] - data[o + q + 1] * w, c = out[q + 2] - data[o + q + 2] * w, d = out[q + 3] - data[o + q + 3] * w;
      if (a * data[o + q] + b * data[o + q + 1] + c * data[o + q + 2] + d * data[o + q + 3] < 0) { out[q] = a - data[o + q] * w; out[q + 1] = b - data[o + q + 1] * w; out[q + 2] = c - data[o + q + 2] * w; out[q + 3] = d - data[o + q + 3] * w; }
    }
  }
  if (along !== 1) for (let s = 0; s < 2; s++) out[F.leg + s * F.legSize + 2] += data[o + F.leg + s * F.legSize + 2] * w * (along - 1);
}
function mixRange(out, src, o, k0, k1, w) { for (let k = k0; k < k1; k++) out[k] += (src[o + k] - out[k]) * w; }
function mixQuat(out, src, o, k, w) {
  const s = out[k] * src[o + k] + out[k + 1] * src[o + k + 1] + out[k + 2] * src[o + k + 2] + out[k + 3] * src[o + k + 3] < 0 ? -1 : 1;
  for (let j = k; j < k + 4; j++) out[j] += (s * src[o + j] - out[j]) * w;
  qNorm(out, k);
}
function mixArm(out, src, o, s, w) { const a = F.arm + s * F.armSize; for (let k = a; k < a + 16; k += 4) mixQuat(out, src, o, k, w); out[F.curl + s] += (src[o + F.curl + s] - out[F.curl + s]) * w; }
function mixLeg(out, src, o, s, w) { const l = F.leg + s * F.legSize; mixRange(out, src, o, l, l + 3, w); mixQuat(out, src, o, l + 3, w); mixRange(out, src, o, l + 7, l + 11, w); }
/** A whole layer over out. w: weights root pelvis chest head armL armR legs, all scaled by k; legs separately by kl. */
function mixLayer(out, src, o, w, k, kl) {
  if (w[0] * k > 0) mixRange(out, src, o, 0, 3, w[0] * k);
  if (w[1] * k > 0) mixQuat(out, src, o, F.pelvis, w[1] * k);
  if (w[2] * k > 0) mixQuat(out, src, o, F.chest, w[2] * k);
  if (w[3] * k > 0) mixQuat(out, src, o, F.head, w[3] * k);
  if (w[6] * k * kl > 0) { mixLeg(out, src, o, 0, w[6] * k * kl); mixLeg(out, src, o, 1, w[6] * k * kl); }
}
const POSE_ALL = Float64Array.of(1, 1, 1, 1, 1, 1, 1), POSE_BLOCK = Float64Array.of(0.9, 0.85, 0.95, 0.5, 1, 1, 0), POSE_HOLD = Float64Array.of(0.4, 0.5, 0.6, 0, 1, 1, 0);
const POSE_CROUCH = Float64Array.of(0.9, 0.9, 0.9, 0.4, 1, 1, 0), POSE_GRAB = Float64Array.of(1, 1, 1, 0.6, 1, 1, 0), POSE_FIGHT = Float64Array.of(0.8, 0.9, 0.9, 0.3, 1, 1, 0), POSE_MESH = Float64Array.of(0.5, 0.7, 0.8, 0, 1, 1, 0), POSE_BRACE = Float64Array.of(0.6, 0.85, 0.9, 0.5, 1, 1, 0), POSE_MOOD = Float64Array.of(0, 0.2, 0.8, 0.8, 0, 0, 0);
const MOODS = new Set(['handsOnHips', 'handsOnHead', 'dejected']);

const g = new Float32Array(FRAME), row = new Float32Array(FRAME), w7 = new Float64Array(7), found = { clip: '', mirrored: false }, tq = new Float64Array(16), tv = new Float64Array(6), nb = new Float64Array(4);

/** Rotates the lower body of frame f about the vertical, the way hips open toward the direction of travel. */
function openHips(f, yaw) {
  qAxis(tq, 0, 0, 1, 0, yaw);
  qMul(tq, 4, tq, 0, f, F.pelvis); qCopy(f, F.pelvis, tq, 4);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < 2; i++) {
    const l = F.leg + i * F.legSize; qMul(tq, 4, tq, 0, f, l + 3); qCopy(f, l + 3, tq, 4);
    const x = f[l + 7], z = f[l + 9]; f[l + 7] = x * c + z * s; f[l + 9] = z * c - x * s;
  }
  qAxis(tq, 0, 0, 1, 0, yaw * 0.3); qMul(tq, 4, tq, 0, f, F.chest); qCopy(f, F.chest, tq, 4);
}

/** Two neighbours of a gait family for this speed: fills pick. */
const pick = { i: 0, t: 0, stride: 1 };
function between(list, v) {
  let i = 0; while (i < list.length - 2 && v > list[i + 1].speed) i++;
  const p = list[i], n = list[Math.min(i + 1, list.length - 1)];
  pick.i = i; pick.t = n === p ? 0 : clamp01((v - p.speed) / (n.speed - p.speed)); pick.stride = p.stride + (n.stride - p.stride) * pick.t;
  return pick;
}

/** Adds one family into g and its neutral foot points into nb. */
function addFamily(list, v, phase, w, stretch, mirrored, first) {
  between(list, v);
  const data = mirrored ? LIB.flip : LIB.data, K = LIB.K, x = (mirrored ? phase + 0.5 : phase) % 1 * K, k0 = Math.floor(x) % K, k1 = (k0 + 1) % K, u = x - Math.floor(x), i = pick.i, t = pick.t;
  for (let j = 0; j < 2; j++) {
    const wj = w * (j ? t : 1 - t); if (wj < 1e-4) continue;
    const c = list[i + j]; // stride length beyond the fastest captured speed grows a little, the rest is cadence
    accumulate(g, data, c.at + k0, wj * (1 - u), stretch, first); first = false; accumulate(g, data, c.at + k1, wj * u, stretch, false);
    for (let s = 0; s < 2; s++) { const n = c.neutral[mirrored ? 1 - s : s]; nb[s * 2] += (mirrored ? -n[0] : n[0]) * wj; nb[s * 2 + 1] += n[1] * wj; }
  }
  return first;
}
const FAMILIES = ['fwd', 'back', 'side', 'chop', 'set', 'pocket', 'drop', 'burst', 'brake', 'drive'], KINDS = FAMILIES.length;
const stretchOf = (list, v) => { const top = list[list.length - 1].speed; return v > top ? Math.sqrt(v / top) : 1; };

/** Everything except actions: locomotion over the standing pose, ball, block. Writes out. */
function composeBase(a, out) {
  const L = LIB, w = a.wait, own = w.other ? L.flip : L.data, o = L.poses[a.still] * FRAME;
  for (let k = 0; k < FRAME; k++) out[k] = own[o + k];
  if (a.M < 0.999) wait(a, w, own, out);
  if (a.M > 0.001) {
    let first = true; nb.fill(0);
    const calm = a.fam[0] * a.easy; if (calm > 0.002) first = addFamily(L[a.loose], a.gaitV, a.phase, calm, stretchOf(L[a.loose], a.gaitV), false, first);
    for (let i = 0; i < KINDS; i++) if (a.fam[i] - (i ? 0 : calm) > 0.002) first = addFamily(L[FAMILIES[i]], a.gaitV, a.phase, a.fam[i] - (i ? 0 : calm), stretchOf(L[FAMILIES[i]], a.gaitV), i === 2 && a.sideSign < 0 || i === 4 && w.near < 0, first);
    for (let i = 0; i < QUATS.length; i++) qNorm(g, QUATS[i]);
    if (a.hip !== 0) openHips(g, a.hip);
    const c = Math.cos(a.hip), sn = Math.sin(a.hip);
    for (let s = 0; s < 2; s++) {
      const l = F.leg + s * F.legSize, across = g[l], along = g[l + 2] * a.amp / Math.max(a.M, 0.001), nx = nb[s * 2], nz = nb[s * 2 + 1];
      g[l] = nx * c + nz * sn + across * a.dz + along * a.dx + (s ? -a.wide : a.wide); if (g[l + 1] > BALL_Y) g[l + 1] = BALL_Y + (g[l + 1] - BALL_Y) * (1 + (a.lift - 1) * a.go); g[l + 2] = nz * c - nx * sn + along * a.dz - across * a.dx;
    }
    mixLayer(out, g, 0, POSE_ALL, a.M, 1); mixArm(out, g, 0, 0, a.M); mixArm(out, g, 0, 1, a.M);
    // Even in the slowest walk the stride decides which foot is down.
    if (a.M > 0.12) for (let l = F.leg + 10; l < FRAME; l += F.legSize) out[l] = g[l];
  }
  const idle = a.ease * a.M * (1 - a.fam[0]); if (idle > 0.001) { const p = L.poses.stand * FRAME; mixLayer(out, L.data, p, POSE_CROUCH, idle, 0); for (let s = 0; s < 2; s++) mixArm(out, L.data, p, s, idle * 0.8); } // with time on his hands he goes upright, sideways and backwards too
  if (a.rest > 0.001) { const p = L.poses[a.mood] * FRAME; for (let s = 0; s < 2; s++) mixArm(out, L.data, p, s, a.rest); if (a.mood !== 'handsOnHips') mixLayer(out, L.data, p, POSE_MOOD, a.rest, 0); } // walks with his hands on his hips or on his helmet, or with his head down
  if (a.bend > 0.001) { const p = L.poses.bend * FRAME; mixLayer(out, L.data, p, POSE_CROUCH, a.bend, 1 - a.M); mixArm(out, L.data, p, 0, a.bend); mixArm(out, L.data, p, 1, a.bend); }
  // Closing in on a man: the faster he still runs, the less of it, but he always comes down to him.
  if (a.crouch > 0.001) { const p = L.poses.crouch * FRAME, k = a.crouch * (1 - 0.45 * a.go); mixLayer(out, L.data, p, POSE_CROUCH, k, 0); mixArm(out, L.data, p, 0, k * (1 - 0.4 * a.go)); mixArm(out, L.data, p, 1, k * (1 - 0.4 * a.go)); }
  if (a.brace > 0.001) { // with the ball, and somebody waiting for him: he makes himself small
    const l = a.carry[0] > a.carry[1], p = (l ? L.poses.braceL : L.poses.braceR) * FRAME; mixLayer(out, L.data, p, POSE_BRACE, a.brace, 0); mixArm(out, L.data, p, l ? 1 : 0, a.brace);
    const k = a.brace * a.brace; out[1] -= 0.10 * k; pitch(out, F.pelvis, 0.15 * k); pitch(out, F.chest, 0.24 * k); pitch(out, F.head, -0.34 * k); // the last step: pads under the other's, eyes up
  }
  if (a.guard > 0.001) for (let j = 0; j < 2; j++) { const p = (j ? L.poses.guardB : L.poses.guard) * FRAME, src = w.near < 0 ? L.flip : L.data, k = a.guard * (j ? w.mix : 1); mixLayer(out, src, p, POSE_CROUCH, k, 0); mixArm(out, src, p, 0, k); mixArm(out, src, p, 1, k); }
  if (a.engage > 0.001) {
    const b = a.grapple; let over = 0;                         // one pose after the other, each over what is left of the ones before it
    for (let j = 0; j < HOLDS.length; j++) {
      const wj = b.w[j]; over += wj; if (wj < 0.004) continue; const k = a.engage * wj / over, src = j === 1 && b.side < 0 ? L.flip : L.data, p = L.poses[HOLDS[j]] * FRAME; mixLayer(out, src, p, POSE_BLOCK, k, 0); mixArm(out, src, p, 0, k); mixArm(out, src, p, 1, k);
    }
    // His weight goes from foot to foot, and in turns they shove: hips and chest go through the other man, who straightens and sinks onto his heels.
    const beat = TAU * a.phase, legs = a.engage * a.M, over1 = Math.cos(beat - 1.75), hit = a.shove * a.engage; out[0] += 0.035 * over1 * legs + b.x * a.engage; out[1] += (hit > 0 ? 0.015 : 0.055) * hit - 0.020 * Math.cos(2 * beat - 3.4) * legs; out[2] += 0.06 * hit;
    if (hit !== 0) { qAxis(tq, 0, 1, 0, 0, 0.07 * hit); qMul(tq, 4, tq, 0, out, F.pelvis); qCopy(out, F.pelvis, tq, 4); }
    qAxis(tq, 0, 0, 1, 0, (b.yaw * 1.4 + b.turn - 0.05 * Math.sin(beat)) * a.engage); qAxis(tq, 4, 1, 0, 0, (b.pitch * 1.4 + 0.045 * Math.sin(2 * beat) * a.M + 0.15 * a.shove) * a.engage); qAxis(tq, 8, 0, 0, 1, (b.roll * 1.4 + b.tilt - 0.05 * over1 * a.M) * a.engage); qMul(tq, 12, tq, 0, tq, 4); qMul(tq, 0, tq, 12, tq, 8); qMul(tq, 4, tq, 0, out, F.chest); qCopy(out, F.chest, tq, 4); if (b.nod !== 0) pitch(out, F.head, b.nod * a.engage);
    for (let i = 0; i < 2; i++) { // he pushes off his toes, the back foot most
      const l = F.leg + i * F.legSize, heel = a.engage * clamp01(b.w[2] * 0.42 + b.w[1] * 0.25 + ((i === 0) === (b.side > 0) ? -0.1 : 0.22) * (b.w[1] + b.w[2])); if (heel > 0.004) { qAxis(tq, 0, 1, 0, 0, heel); qMul(tq, 4, tq, 0, out, l + 3); qCopy(out, l + 3, tq, 4); }
    }
  }
  if (a.qb > 0.001) { const p = L.poses.hold * FRAME; mixLayer(out, L.data, p, POSE_HOLD, a.qb * (1 - a.fam[5] - a.fam[6]), 0); mixArm(out, L.data, p, 0, a.qb * 0.97); mixArm(out, L.data, p, 1, a.qb * 0.97); }
  if (a.cover > 0.001) { const p = L.poses.cover * FRAME; mixLayer(out, L.data, p, POSE_BRACE, a.cover, 0); mixArm(out, L.data, p, 0, a.cover); mixArm(out, L.data, p, 1, a.cover); }
  if (a.mesh > 0.001) { // the ball is about to change hands: he reaches out with it, or opens a pocket on the side it comes from
    const p = (a.taker ? L.poses.pocket : L.poses.give) * FRAME, src = a.taker && a.near === 'R' ? L.flip : L.data; mixLayer(out, src, p, POSE_MESH, a.mesh, 0); mixArm(out, src, p, 0, a.mesh); mixArm(out, src, p, 1, a.mesh);
  }
  if (a.air > 0.001) { const p = L.poses.air * FRAME; mixLayer(out, L.data, p, POSE_ALL, a.air, 1); }
  for (let s = 0; s < 2; s++) if (a.carry[s] > 0.001) { mixArm(out, L.data, (s ? L.poses.carryR : L.poses.carryL) * FRAME, s, a.carry[s] * 0.93); if (a.strut > 0.001) mixArm(out, L.data, (s ? L.poses.flauntR : L.poses.flauntL) * FRAME, s, a.carry[s] * a.strut); }
  if (a.pinned > 0.001) { const p = (a.carry[0] > a.carry[1] ? L.poses.fightL : L.poses.fightR) * FRAME; mixLayer(out, L.data, p, POSE_FIGHT, a.pinned, 0); mixArm(out, L.data, p, 0, a.pinned); mixArm(out, L.data, p, 1, a.pinned);
    // and he fights: hips down, chest over the knee that drives, the shoulders tear from side to side against the arms around him
    const k = a.pinned * a.churn, beat = TAU * a.phase, over1 = Math.cos(beat - 1.75); out[0] += 0.03 * over1 * k; out[1] -= 0.055 * k; out[2] += 0.05 * k;
    qAxis(tq, 0, 1, 0, 0, 0.16 * k); qMul(tq, 4, tq, 0, out, F.pelvis); qCopy(out, F.pelvis, tq, 4); qAxis(tq, 0, 0, 1, 0, 0.26 * Math.sin(beat) * k); qAxis(tq, 4, 1, 0, 0, (0.10 + 0.07 * Math.sin(2 * beat)) * k); qMul(tq, 8, tq, 0, tq, 4); qMul(tq, 12, tq, 8, out, F.chest); qCopy(out, F.chest, tq, 12);
  }
  if (a.save > 0.001) { // all but down: hips low, chest over the hand that is on the turf, eyes up, and the legs run on
    const k = a.save; out[1] -= 0.24 * k; qAxis(tq, 0, a.saveZ, 0, -a.saveX, 0.40 * k); qMul(tq, 4, tq, 0, out, F.pelvis); qCopy(out, F.pelvis, tq, 4);
    qAxis(tq, 0, a.saveZ, 0, -a.saveX, 0.34 * k); qMul(tq, 4, tq, 0, out, F.chest); qCopy(out, F.chest, tq, 4); qAxis(tq, 0, 1, 0, 0, -0.55 * k); qMul(tq, 4, tq, 0, out, F.head); qCopy(out, F.head, tq, 4);
  }
  if (a.grab > 0.001) for (let j = 0; j < 2; j++) { // hanging on: high round the waist or low round the thighs
    const k = j ? a.grab * a.grabLow : a.grab, p = (j ? L.poses.clinchLow : L.poses.clinch) * FRAME; if (k < 0.001) continue; mixLayer(out, L.data, p, POSE_GRAB, k, 0); mixArm(out, L.data, p, 0, k); mixArm(out, L.data, p, 1, k);
  }
}

/** Bends one part of a pose forward by so much. */
const pitch = (out, part, a) => { qAxis(tq, 0, 1, 0, 0, a); qMul(tq, 4, tq, 0, out, part); qCopy(out, part, tq, 4); };

/** What waiting makes of the stance: some of its second version, wandering hips, a bounce, turned heads, busy hands, feet that stamp or take half a step. */
function wait(a, w, own, out) {
  const L = LIB, second = L.poses[a.still + 'B'];
  if (second !== undefined && w.mix > 0.002) { mixLayer(out, own, second * FRAME, POSE_ALL, w.mix, 1); mixArm(out, own, second * FRAME, 0, w.mix); mixArm(out, own, second * FRAME, 1, w.mix); }
  if (w.k === 0) return;
  out[0] += (w.x + (w.at[0] + w.at[2]) * 0.5) * w.k; out[1] += w.y * w.k; out[2] += (w.z + (w.at[1] + w.at[3]) * 0.5) * w.k;
  for (let i = 0; i < 2; i++) { const l = F.leg + i * F.legSize; out[l] += w.at[i * 2] * w.k; out[l + 2] += w.at[i * 2 + 1] * w.k; if (w.heel > 0.004) { qAxis(tq, 0, 1, 0, 0, w.heel * w.k); qMul(tq, 4, tq, 0, out, l + 3); qCopy(out, l + 3, tq, 4); } }
  if (w.arm) {
    const p = L.poses[w.arm] * FRAME, src = w.armSide ? L.data : L.flip, k = w.armK * w.k, q = L.poses[w.arm + 'B'];
    for (let s = 0; s < 2; s++) if (w.arm !== 'point' || s === w.armSide) { mixArm(out, src, p, s, k); if (q !== undefined) mixArm(out, src, q * FRAME, s, k * w.clap); }
  }
  const up = lifted(w); if (up > 0) { const l = F.leg + w.foot * F.legSize; out[l + 1] += up; if (!w.goes) out[l + 2] += up * 0.25; if (up > 0.006) out[l + 10] = 0; }
  if (Math.abs(w.yaw) + Math.abs(w.tilt) + Math.abs(w.nod) > 0.002) {
    const y = w.yaw * w.k; qAxis(tq, 0, 0, 1, 0, y); qMul(tq, 4, tq, 0, out, F.head); qAxis(tq, 0, 1, 0, 0, (w.tilt + w.nod) * w.k); qMul(tq, 8, tq, 4, tq, 0); qCopy(out, F.head, tq, 8);
    qAxis(tq, 0, 0, 1, 0, y * 0.14); qMul(tq, 4, tq, 0, out, F.chest); qCopy(out, F.chest, tq, 4);
  }
}

/** The current action over the base. */
function composeAction(a, out, ballSide) {
  const c = a.clip; if (!c) return;
  const x = clamp01(a.actT / c.dur) * (c.n - 1), k = Math.min(c.n - 2, Math.floor(x)), u = x - k, m = a.go, kl = c.legs ? c.legs[k] + (c.legs[k + 1] - c.legs[k]) * u : 1;
  const src = a.mirrored ? LIB.flip : LIB.data, o = (c.at + k) * FRAME;
  for (let i = 0; i < 7; i++) w7[i] = (c.still[i] + (c.move[i] - c.still[i]) * m) * a.fend;
  for (let j = 0; j < FRAME; j++) row[j] = src[o + j] + (src[o + FRAME + j] - src[o + j]) * u;
  // A runner's action: the authored free arm always goes to the arm without the ball.
  const armsFlip = ballSide >= 0 && c.move[5] === 0 ? ballSide === 0 : a.mirrored;
  mixLayer(out, row, 0, w7, 1, kl);
  const as = armsFlip ? LIB.flip : LIB.data;
  if (as !== src) for (let j = F.arm; j < F.leg; j++) row[j] = as[o + j] + (as[o + FRAME + j] - as[o + j]) * u;
  for (let s = 0; s < 2; s++) { const w = w7[4 + (armsFlip ? 1 - s : s)]; if (w > 0) mixArm(out, row, 0, s, w); }
}

// ---------------------------------------------------------------- how this man runs
const frac = (x) => x - Math.floor(x);
/** Big men take short, wide steps and sit upright; small ones lift their knees; and no two are quite alike. */
function style(e, a) {
  const key = e.mass * 3.1 + e.height * 57 + e.id; if (a.styleOf === key) return; a.styleOf = key;
  const big = clamp01((e.mass - 98) / 42), small = clamp01((92 - e.mass) / 12), tall = clamp01((e.height - 1.86) / 0.12) * (1 - big), r1 = frac(key * 0.7548), r2 = frac(key * 0.5698), r3 = frac(key * 0.3247);
  a.stride = 1 - 0.13 * big - 0.05 * small + 0.05 * tall + (r1 - 0.5) * 0.06;      // of the captured stride; the rest is cadence
  a.lift = 1 - 0.26 * big + 0.20 * small + (r2 - 0.5) * 0.30;                       // how high the free foot comes
  a.wide = 0.035 * big + (r3 - 0.5) * 0.012;                                        // feet further apart
  a.post = (0.075 * (r3 - 0.5) - 0.035 * big + 0.03 * small) * 1.4;                 // trunk forward or upright
  a.roll = 0.05 * big + 0.018 * r1;                                                 // shoulders over the standing foot
}

// ---------------------------------------------------------------- one tick
const want = new Float64Array(32), wantLeg = new Float64Array(32);
/** How much of the coil of a stance is still in the trunk as he fires out of it. */
const COILED = { three: 1, end: 1, four: 1, te: 1, center: 0.9, two: 0.6, back: 0.55, lb: 0.5, slot: 0.5, wr: 0.45, db: 0.4 };
const ux0 = (e, v) => (v > 0.3 ? e.v.x / v : 0), uz0 = (e, v) => (v > 0.3 ? e.v.z / v : 0);
/** Moves s[i] toward `to` like a mass on a spring that never swings over; s[i + 1] is its speed. */
function glide(s, i, to, w, dt) { const x = s[i] - to, e = Math.exp(-w * dt), t = (s[i + 1] + w * x) * dt; s[i + 1] = (s[i + 1] - w * t) * e; return s[i] = to + (x + t) * e; }
const MAX_TURN = 0.19; // radians a tick the drawn body may turn; anything faster is caught up over the next ticks

export function stepAnim(e, dt) {
  tempo(dt);
  const a = e.anim, sc = e.ph.scale || 1, inv = 1 / sc;
  a.time += dt; a.landed = 0; style(e, a);

  // ---- where he went since the last tick
  const mx = e.p.x - a.px, mz = e.p.z - a.pz, jumped = mx * mx + mz * mz > 1 || dt === 0 || e.cut === true; e.cut = false;
  a.px = e.p.x; a.pz = e.p.z;
  // Where two men meet the simulation sets them apart from one tick to the next. His body follows within a tenth of a second, his feet stay where they are.
  // (Being moved along steadily, like a kicker to his ball, is no jolt: only what differs from the ticks before counts.)
  if (jumped || e.body || a.hadBody) a.slipX = a.slipZ = a.towX = a.towZ = 0; else {
    const x = mx - e.v.x * dt, z = mz - e.v.z * dt, ux = x - a.towX, uz = z - a.towZ, u = hypot2(ux, uz), k = u > 0.01 ? 1 - 0.01 / u : 0, d = Math.exp(-10 * dt); a.towX += ux * 0.2; a.towZ += uz * 0.2;
    a.slipX = (a.slipX - ux * k) * d; a.slipZ = (a.slipZ - uz * k) * d; const s = hypot2(a.slipX, a.slipZ); if (s > 0.25) { a.slipX *= 0.25 / s; a.slipZ *= 0.25 / s; }
  }
  // In a spin the simulation may turn him itself (e.spinT set); then he follows it and adds nothing of his own.
  const led = e.spinT !== undefined && e.spinT !== null, stands = e.act || e.body ? 0 : 1 - smoothstep(1, 2.8, hypot2(e.v.x, e.v.z)), most = led ? 0.3 : e.engaged ? 0.05 : lerp(MAX_TURN, 0.105, stands), dy = wrap(e.yaw - a.yaw); a.yaw = e.yaw; // (who hardly moves has to turn with small steps: 90 degrees take him a quarter of a second)
  if (jumped) { a.turn = 0; a.offT = a.offDur = 0; a.down[0] = a.down[1] = 0; a.corr.fill(0); a.stepT.fill(-1); a.vx = e.v.x; a.vz = e.v.z; a.ax = a.az = 0; a.lying = ''; a.handW.fill(0); a.leanX = a.leanZ = a.drop = a.sink = a.tipX = a.tipZ = a.crouch = a.grab = a.pinned = a.haul = a.over = a.back = a.guard = a.brace = a.save = a.cover = a.face = a.lost = a.churn = a.shove = a.engage = a.mesh = a.bend = a.rest = a.air = 0; a.sway.fill(0); a.hadBody = false; }
  else {
    if (Math.abs(dy) > most) a.turn -= dy - Math.sign(dy) * most;
    const k = 1 - Math.exp(-20 * dt), lim = 11;
    a.ax += (clamp((e.v.x - a.vx) / dt, -40, 40) - a.ax) * k; a.az += (clamp((e.v.z - a.vz) / dt, -40, 40) - a.az) * k;
    const m = hypot2(a.ax, a.az); if (m > lim) { a.ax *= lim / m; a.az *= lim / m; }
    a.vx = e.v.x; a.vz = e.v.z;
  }

  // ---- which action plays: the simulation's, or the fall and the get-up when it only names the state
  const before = a.actKey;
  chooseAction(e, a, dt);
  const spinning = a.clip && a.clip.spin && a.act && e.spinT === undefined;
  if (spinning) { a.owed = (a.actKey === before ? a.owed : wrap(a.turn)) * Math.exp(-a.turnRate * dt); a.turn = (a.mirrored ? -1 : 1) * TAU * smooth(a.actT / a.clip.dur) + a.owed; } // (what he still had to turn goes on into the spin)
  else { const t = wrap(a.turn), fade = t * (1 - Math.exp(-a.turnRate * dt)); const rest = Math.max(0, lerp(0.27, 0.115, stands) - Math.min(Math.abs(dy), most)); a.turn = t - clamp(fade, -rest, rest); }
  const yaw = e.yaw + a.turn, sy = Math.sin(yaw), cy = Math.cos(yaw);

  // ---- speed and direction in his own frame
  const v = hypot2(e.v.x, e.v.z), sp = v * inv, onGround = e.p.y < 0.03 && e.state !== 'air';
  const wasStill = a.speed < 0.12; a.speed = sp;
  const calm = !!e.ai && !!e.ai.calm, winds = calm || !!e.ai && e.ai.run !== undefined, /* the play is over for him: he runs it out tall and easy */ k14 = 1 - Math.exp(-14 * dt), engaged = !!e.engaged && !e.body, holding = e.hasBall && e.slot === 'QB' && !e.ai.runner;
  if (sp > 0.12) {
    const ux = e.v.x / v, uz = e.v.z / v, lx = ux * cy - uz * sy, lz = ux * sy + uz * cy, f = wasStill || jumped ? 1 : k14;
    a.dx += (lx - a.dx) * f; a.dz += (lz - a.dz) * f; const l = hypot2(a.dx, a.dz) || 1; if (l < 0.05) { a.dx = lx; a.dz = lz; } else { a.dx /= l; a.dz /= l; }
    // From a standstill the trailing foot moves first.
    if (wasStill && a.fam[3] < 0.3) { const l0 = F.leg, l1 = l0 + F.legSize; a.phase = a.f[l0] * lx + a.f[l0 + 2] * lz < a.f[l1] * lx + a.f[l1 + 2] * lz ? 0.55 : 0.05; }
  }
  const rel = Math.atan2(a.dx, a.dz), ar = Math.abs(rel), quick = smoothstep(2, 4, sp);
  // Up to where he can still run with opened hips; from where he backs up; in between he shuffles.
  const runTo = (62 + 40 * quick) * DEG, backFrom = (118 + 6 * quick) * DEG;
  const set = !engaged && !e.body && e.state === 'up' && !!e.block && e.block.kind === 'pass', sits = set || engaged && e.engaged.pass && e.engaged.d !== e; // a pass blocker: with a man on him or still waiting for one
  const grabs = !!e.hold && !e.body, pinned = !e.body && !!e.holds && e.holds.length > 0, busyFeet = engaged || grabs || pinned; // legs that push: short steps, never still
  // A passer faces up the field with his shoulder: he runs back sideways, crossing over, and bounces in the pocket. Only on the move he turns his chest to the field.
  const passes = holding && !busyFeet && !calm && !(e.ai.mesh > 0) && Math.cos(yaw - a.ahead) > 0.3 && !(ar < runTo && sp > 3);
  // Turning on the spot is done with the feet, not on a turntable: small quick steps.
  a.pivot = jumped || engaged || sp > 1.2 || e.state !== 'up' ? 0 : toward(a.pivot, smoothstep(1.2, 3.5, Math.abs(dy) / Math.max(dt, 1e-3)), 14); const pivots = a.pivot > 0.2 && !busyFeet && !sits && !a.clip, digs = pinned && e.hasBall;
  const pushes = engaged && !sits && a.grapple.w[2] > (a.fam[9] > 0.5 ? 0.3 : 0.45); // he moves his man, or tries to
  const kind = pivots ? 2 : sits && sp < 3.6 ? 4 : digs ? 0 : pushes && sp < 3.6 ? 9 : busyFeet && sp < 2.4 ? 3 : passes ? ar > 1.9 && sp > (a.ax * e.v.x + a.az * e.v.z < -2 * v ? 3.2 : 1.5) ? 6 : 5 : ar < runTo ? 0 : ar > backFrom ? 1 : 2;
  const pocket = e.act || calm || passes ? 0 : holding ? 0.55 * (1 - smoothstep(0.6, 1.8, sp)) : e.hasBall && e.ai.runner ? 0.7 * (1 - smoothstep(1.8, 3.6, sp)) * smoothstep(1.5, 4, hypot2(a.ax, a.az)) : 0; // a runner picking his way keeps his feet alive
  // Along his path: digging out of a start (dig) or slamming on the brakes (stop), both in m/s2. They have steps of their own.
  const along = onGround && !jumped ? (a.ax * e.v.x + a.az * e.v.z) / Math.max(v, 0.3) : 0, dig = clamp(along, 0, 9) * (1 - smoothstep(4, 7, sp)), free = !busyFeet && !passes && !sits;
  const cutting = free && e.plant ? clamp01(Math.abs(a.ax * uz0(e, v) - a.az * ux0(e, v)) / 7) : 0; a.cut = jumped ? 0 : toward(a.cut, winds ? 0 : cutting, cutting > a.cut ? 22 : 8);
  const burst = free ? smoothstep(3.5, 7, dig) * (1 - smoothstep(3.4, 5.6, sp)) : 0, brake = free ? smoothstep(2.5, 6, -along) * smoothstep(0.4, 1.6, sp) * (winds ? 0.3 : 1) : 0, own = digs ? 1 - 0.8 * smoothstep(3.5, 5.5, sp) : kind === 0 ? Math.max(burst, brake, 0.55 * a.cut * smoothstep(3, 5, sp)) : 0;
  for (let i = 0; i < KINDS; i++) {
    const t = i === 7 || i === 8 ? (i === (!digs && (brake > burst || a.cut > burst) ? 8 : 7) ? own : 0) : ((i === kind ? 1 - (i > 2 ? 0 : pocket) : 0) + (i === 3 && kind !== 3 ? pocket : 0)) * (i === 0 ? 1 - own : 1);
    a.fam[i] = jumped ? t : toward(a.fam[i], t, own > 0 || i === 7 || i === 8 ? 16 : kind > 2 && (busyFeet || sits) ? 7 : 10); if (a.fam[i] < 0.002) a.fam[i] = 0;
  }
  let sum = 0; for (let i = 0; i < KINDS; i++) sum += a.fam[i]; for (let i = 0; i < KINDS; i++) a.fam[i] /= sum;
  // Sides change only while the shuffle has no weight, or slowly enough to pass through zero speed.
  if (a.fam[2] < 0.05 || sp < 0.5) a.sideSign = a.dx >= 0 ? 1 : -1;
  const open = kind === 0 ? clamp(rel, -72 * DEG, 72 * DEG) : kind === 1 ? clamp(rel - Math.sign(rel) * PI, -55 * DEG, 55 * DEG) : kind === 5 || kind === 6 ? clamp(wrap(a.ahead - yaw) * (kind === 6 ? 0.85 : 0.6), -65 * DEG, 65 * DEG) : 0; // (his eyes follow the read, a passer's legs stay with the drop)
  a.face = toward(a.face, kind === 5 || kind === 6 ? clamp(wrap(a.ahead - yaw) * (kind === 6 ? 0.62 : 0.4), -0.9, 0.9) : 0, 9); // and his chest does not turn all the way to a man he only looks at
  a.hip = jumped ? 0 : toward(a.hip, open * (kind > 4 ? 1 : smoothstep(0.4, 2.2, sp)), 9); if (Math.abs(a.hip) < 1e-4) a.hip = 0;

  // ---- phase: distance covered over stride length, with a minimum rhythm for busy feet
  // Digging out of a start he already runs like a faster man, with short quick steps.
  a.gaitV = sp + (jumped ? 0 : toward(a.gaitV - sp, dig * 0.36, 25));
  // With the ball alive he digs; when nothing is on (or for the men in stripes) he runs like anybody, and with nobody near on the last yards he prances.
  const struts = e.hasBall && !!e.ai && !!e.ai.strut && !e.body, easy = calm || struts || !e.side || winds && sp < 4.5 ? 1 : 0; if (a.easy < 0.02 || a.M < 0.05 || jumped) a.loose = struts ? 'strut' : 'easy'; a.easy = jumped ? easy : toward(a.easy, easy, struts ? 9 : 4); if (a.easy < 0.004) a.easy = 0;
  a.strut = toward(a.strut, struts && !e.act ? 1 : 0, 8); const loose = LIB[a.loose];
  let S = 0; for (let i = 0; i < KINDS; i++) if (a.fam[i] > 0) { const list = LIB[FAMILIES[i]]; between(list, a.gaitV); S += a.fam[i] * (i ? 1 : 1 - a.easy) * pick.stride * stretchOf(list, a.gaitV); }
  if (a.fam[0] * a.easy > 0) { between(loose, a.gaitV); S += a.fam[0] * a.easy * pick.stride * stretchOf(loose, a.gaitV); }
  // A hit can give him three metres a second in one tick; his legs need a few to catch up with it.
  const go = smoothstep(0.6, 2.6, sp); a.go = jumped ? go : a.go + clamp(go - a.go, -0.12, 0.12);
  const walk = lerp(LIB.fwd[0].speed, LIB.easy[0].speed, a.easy), busy = a.fam[3] + a.fam[4] + a.fam[5] + a.fam[9], legs = a.clip ? a.clip.still[6] + (a.clip.move[6] - a.clip.still[6]) * a.go : 0;
  let rate = Math.max(Math.max(sp, sp > 0.05 ? walk : 0) / (S * a.stride), a.churn * (1.9 + 0.30 * sp), busy * (busyFeet ? 2.1 + 0.5 * sp : sits ? 1.5 + 0.45 * sp : passes ? 1.45 + 0.35 * sp : 1.6), sp > 0.05 ? Math.min(1.9, dig * 0.24) : 0, pivots ? 2.0 * a.pivot : 0);
  const M = clamp01(Math.max(a.gaitV / walk * Math.min(1, 0.4 + sp), 1.2 * a.churn, busy * (busyFeet || sits || passes ? 1 : 0.55), pivots ? 0.8 * a.pivot : 0)); a.M = jumped ? M : a.M + clamp(M - a.M, -0.2, 0.2);
  // The simulation counts his steps too: which foot is down decides how hard he can cut. The drawn feet keep step with it, so the plant he is
  // seen to make is the one that turns him; a.amp makes up for the difference in rhythm, no foot slides.
  const G0 = e.gait, runs = a.fam[0] + a.fam[7] + a.fam[8];
  if (G0 && free && runs > 0.6 && sp > 1 && !jumped) { let err = (G0.foot > 0 ? 0 : 0.5) + G0.phase * 0.5 - a.phase; err -= Math.floor(err + 0.4); // rather a quick short step than a long slow one
    const hard = clamp01((Math.abs(a.ax * uz0(e, v) - a.az * ux0(e, v)) - 3.5) / 2.5) * (e.plant ? 1 : 0.6), want = clamp(1 + err * (2.5 + 2.5 * hard), 0.88 - 0.08 * hard, 1.15 + 0.25 * hard); a.pull += (want - a.pull) * (1 - Math.exp(-(16 + 14 * hard) * dt)); rate *= a.pull; // (in a real cut his feet hurry to be the ones he cuts off; while he just runs his rhythm is as steady as a runner's)
  } else a.pull = 1;
  // Stopped by another man he does not pull in the leg that is in the air from one tick to the next.
  const amp = sp / (Math.max(rate, walk / (S * a.stride)) * S); a.amp = jumped ? amp : a.amp + clamp(amp - a.amp, -0.06, 0.06); const old = a.phase; a.phase = (a.phase + Math.min(rate * (1 + clamp(a.strain / (HOLD * sc) - 0.45, 0, 1) * 0.9), Math.max(rate, 3.1)) * dt) % 1;
  if (onGround && a.M > 0.4 && legs < 0.5) { if (a.phase < old) a.landed |= 1; if (old < 0.5 && a.phase >= 0.5) a.landed |= 2; }

  // ---- slow drivers
  const passive = a.clip ? a.clip.still[1] * a.clip.move[1] : 0;
  const side = e.hasBall && !holding ? (e.ai.ballArm === 'L' ? 0 : 1) : -1;
  for (let s = 0; s < 2; s++) a.carry[s] = jumped ? +(side === s) : toward(a.carry[s], +(side === s), 12);
  // Two men about to clash take the shape of it before their pads meet: hips under them, hands up. (clash: how near it is)
  const foe = !engaged && !grabs && !pinned && !e.body && onGround && e.state === 'up' && !slips(a) && !e.hasBall ? e.foe : null, nigh = foe ? 1 - smoothstep(0.08, 0.46, e.foeT) : 0; a.clash = jumped ? 0 : toward(a.clash, nigh, nigh > a.clash ? 30 : 9);
  a.qb = jumped ? +holding : toward(a.qb, +holding, 12); a.engage = toward(a.engage, engaged ? 1 : 0.92 * nigh, engaged ? 13 : nigh > a.engage ? 24 : 8); a.air = toward(a.air, onGround ? 0 : 1, 14);
  const fx = a.ax * cy - a.az * sy, fz = a.ax * sy + a.az * cy, up = onGround && !e.body ? 1 - passive * 0.85 : 0; // his own left and ahead
  // What slows a runner who is being held is the man on him, not his own feet: he does not sit back into it, he throws his weight the way he wants to go.
  let lx = Math.atan(fx / G) * (0.62 + 0.16 * a.cut - 0.2 * a.fam[2]), lz = Math.atan(fz / G) * (passes ? (fz > 0 ? 0.13 : 0.24) : fz > 0 ? 0.52 - 0.26 * a.fam[7] : 0.42 - 0.22 * a.fam[8]); // (the steps of a start and of a stop have most of it in them)
  if (a.churn > 0.001) { const want = hypot2(e.cmd.x, e.cmd.z), wx = want > 0.3 ? e.cmd.x / want : Math.sin(yaw), wz = want > 0.3 ? e.cmd.z / want : Math.cos(yaw), k = 0.40 + 0.12 * Math.min(1, e.gripped || 0); lx += (clamp((wx * cy - wz * sy) * k, -0.24, 0.24) - lx) * a.churn; lz += (Math.max(0.32, (wx * sy + wz * cy) * k) - lz) * a.churn; }
  if (a.clash > 0.01) { lx *= 1 - 0.6 * a.clash; lz *= 1 - 0.75 * a.clash; }
  a.leanX = glide(a.sway, 0, lx * up, 25, dt); a.leanZ = glide(a.sway, 2, lz * up, 29, dt);
  // Knocked off balance his whole body hangs over his feet; the legs then run after it.
  const tip = onGround && !e.body ? e.tip : null, tk = 1 / ((0.56 * (e.height || 1.88))), wx = tip ? tip.x * tk : 0, wz = tip ? tip.z * tk : 0;
  a.tipX = toward(a.tipX, clamp(wx * cy - wz * sy, -0.6, 0.6), 30); a.tipZ = toward(a.tipZ, clamp(wx * sy + wz * cy, -0.6, 0.6), 30);
  // Sit into a stop, drop into a hard cut, and lowest where he turns round and stands still for a moment.
  a.drop = glide(a.sway, 4, (winds ? 0.4 : 1) * up * (0.017 * (1 - a.churn) * (1 - 0.75 * a.fam[8]) * Math.max(0, -fz) + (0.016 + 0.012 * a.cut) * Math.abs(fx) + (a.fam[3] > 0.5 ? 0 : 0.002 * Math.max(0, fz))) * smoothstep(0.3, 2, Math.max(sp, 0.28 * Math.abs(fx), -0.28 * fz)), 28, dt);
  // Two leaning men need more room between their hips than the simulation leaves: each sits back a little and
  // slides to his own left, so that the pads meet and the helmets pass ear to ear.
  const back = grabs ? grip(e, a, sy, cy, dt) : engaged ? stepBlockPose(e, a, dt, slips(a), a.clip !== null && a.clip.name === 'rip') : foe ? stepApproach(e, a, foe, e.foeT, dt) : 0; if (engaged) a.shove = toward(a.shove, a.grapple.push, 26); else { if (!foe) restBlockPose(a, dt); a.shove = toward(a.shove, 0, 10); } if (!grabs) a.haul = toward(a.haul, 0, 8);
  a.guard = toward(a.guard, set ? 1 : 0, 9);
  a.grab = toward(a.grab, +grabs, grabs ? 14 : 7); a.pinned = toward(a.pinned, pinned ? 1 : 0, 9); a.churn = toward(a.churn, digs ? 1 : 0, digs ? 16 : 6); if (engaged) a.lost = a.grapple.win < 0 ? 0.9 : 0; else a.lost = Math.max(0, a.lost - dt); // whoever has just been beaten stays low and grabs after his man
  const sv = e.save && !e.body ? (e.save.deep ?? 1) * smoothstep(0, 0.09, e.save.t) * (1 - smoothstep(SAVE.dur - 0.1, SAVE.dur + 0.24, e.save.t)) : 0; a.save = toward(a.save, sv, 26); if (sv > 0) { a.saveX = e.save.x * cy - e.save.z * sy; a.saveZ = e.save.x * sy + e.save.z * cy; }
  const runs1 = e.hasBall && !!e.ai && !!e.ai.runner && !e.act; a.brace = toward(a.brace, runs1 && !pinned && !e.body ? up * smoothstep(0, 0.6, e.crouch || 0) : 0, runs1 ? 10 : 6);
  a.cover = toward(a.cover, passes && !e.act ? up * (e.crouch || 0) : 0, passes && !e.act ? 13 : 9);
  const low = engaged || grabs || set || e.hasBall ? 0 : up * Math.max(e.crouch || 0, Math.min(0.8, a.lost * 2)); a.bend = toward(a.bend, e.ai && e.ai.bend || 0, 6); const m = e.ai && !e.body && !e.act && e.ai.mesh || 0; if (m > 0 && a.mesh < 0.02) { a.taker = e.slot !== 'QB'; a.near = e.ai.near; } a.mesh = toward(a.mesh, m, 13); a.fend = toward(a.fend, !e.act || !e.act.name.startsWith('stiff') || e.act.t < 0.16 || e.ai && e.ai.palm ? 1 : 0, 9); a.crouch = toward(a.crouch, low, low > a.crouch ? 9 : 4);
  a.back = toward(a.back, back, engaged || foe ? 16 : 8); const meet = grabs || e.body ? 0 : e.meet || 0; a.over = toward(a.over, grabs ? a.head * (0.17 + 0.12 * a.grabLow) : engaged ? (0.20 - 0.05 * Math.abs(a.grapple.win)) * (e.engaged.past || 1) : 0.21 * meet, meet ? 16 : engaged || grabs ? 8 : 4); // the helmets go past each other ear to ear, and they are on their way there before the pads meet; let go of, he does not swing back into the other man's face
  look(e, a, yaw, dt, jumped);
  reachFor(e, a, sy, cy, sc, dt, engaged, foe, jumped, mx, mz);

  // ---- the standing pose under it all
  a.ease = toward(a.ease, +calm, 5); if (a.rest < 0.02 && MOODS.has(e.ai?.idle)) a.mood = e.ai.idle; a.rest = toward(a.rest, calm && e.ai.idle === a.mood && !e.act && sp < 1.9 && !e.hasBall ? 1 : 0, 5); // after the whistle nobody stands ready
  const still = e.stance && LIB.poses[e.stance] !== undefined ? e.stance === 'three' && e.side === 'D' ? 'end' : e.stance : !e.side ? (e.kind === 'official' ? 'stand' : a.idle) : calm ? e.ai.idle || a.idle : e.slot === 'QB' && !e.hasBall ? 'stand' : 'ready'; // the passer straightens up and looks after his ball
  let changed = a.actKey !== before, released = false;
  if (still !== a.still) { if (a.M < 0.98) changed = true; if (!jumped) a.low = COILED[a.still] || 0; a.still = still; takeStance(e, a.wait, still); if (still === 'qbGun' || still === 'qbUnder') a.ahead = yaw; }
  stepWait(e, a.wait, a.time, dt, a.lookW > 0.4);
  a.low = toward(a.low, 0, foe ? 14 : 3); // (no room to stay low when there is a man right in front of him)

  // ---- compose, and absorb whatever jumped
  composeBase(a, a.raw); composeAction(a, a.raw, side); shaken(e, a, sy, cy, dt, jumped);
  if (a.hadBody && !e.body) { worldToFrame(a.bodyW, e, yaw, a.f); changed = released = true; }
  if (e.body) { copyWorld(a.bodyW, e.body.W); a.hadBody = true; } else if (a.hadBody) { a.hadBody = false; a.down[0] = a.down[1] = 0; a.corr.fill(0); }
  if (jumped) a.offDur = 0; else if (changed) absorb(a, Math.max(a.clip && a.actKey !== before ? a.clip.blend : 0.2, a.free < 1 || released ? LET_GO : 0, a.tail)); a.tail = 0; // (tail: from the last of a get-up he straightens without hurry, and a throw he has called off is no fake: the arm comes down quietly)
  // as long as he stays down he lies the way he fell; only when he gets up his limbs find their way from there into the movement
  const lies = !jumped && !released && a.free < 1 && e.state === 'down'; if (!lies) a.offT += dt; if (!released) { a.lain = jumped ? 1 : Math.min(1, a.lain + dt / LET_GO); if (!lies) a.free = jumped ? 1 : Math.min(1, a.free + dt / LET_GO); }
  if (a.offT < a.offDur) {
    const k = 1 - smooth(a.offT / a.offDur);
    for (let j = 0; j < FRAME; j++) a.f[j] = a.raw[j] + a.off[j] * k;
    for (let l = F.leg + 1; l < FRAME; l += F.legSize) if (a.off[l] < 0) a.f[l] = a.raw[l] + a.off[l] * k * k * k; // a foot that has to go somewhere comes off the turf first
    for (let i = 0; i < QUATS.length; i++) qNorm(a.f, QUATS[i]);
  } else a.f.set(a.raw);
  for (let k = 0; k < 8; k += 4) { if (!jumped && !released) hold(a.f, k ? F.chest : F.pelvis, a.trunk, k, 0.33); qCopy(a.trunk, k, a.f, k ? F.chest : F.pelvis); } // hips that change their mind turn as fast as hips can

  plant(e, a, sc, sy, cy, dt, onGround && passive < 0.95 || !!(a.clip && a.clip.move[6] < 0.5 && onGround));
  finish(e, a, jumped || released, dt); if (released) goLimp(e, a);
}

/**
 * A blow he takes on his feet (balance.js: jar): his shoulders are thrown back and turned, the hips a little after them, and the head stays
 * behind and then whips. Three springs, jar = [lean to his left, lean ahead, turn, and how fast each], and where the head has got to.
 */
const JAR = { w: 15, damp: 0.4, lean: 5, turn: 75, most: 0.75 };
function shaken(e, a, sy, cy, dt, jumped) {
  const s = a.jar, j = e.jar; if (jumped || e.body) { s.fill(0); a.jarN = j ? j.n : 0; return; }
  if (j && j.n !== a.jarN) { s[3] += (j.x * cy - j.z * sy) * JAR.lean; s[4] += (j.x * sy + j.z * cy) * JAR.lean; s[5] += j.turn * JAR.turn; } a.jarN = j ? j.n : 0;
  if (s[0] === 0 && s[1] === 0 && s[2] === 0 && s[3] === 0 && s[4] === 0 && s[5] === 0) return;
  let still = true; for (let i = 0; i < 3; i++) { s[i + 3] += (-JAR.w * JAR.w * s[i] - 2 * JAR.damp * JAR.w * s[i + 3]) * dt; s[i] = clamp(s[i] + s[i + 3] * dt, -JAR.most, JAR.most); if (Math.abs(s[i]) + Math.abs(s[i + 3]) * 0.05 > 0.004) still = false; }
  if (still) { s.fill(0); return; }
  s[6] = toward(s[6], s[0], 13); s[7] = toward(s[7], s[1], 13); const r = a.raw; r[0] += 0.10 * s[0]; r[2] += 0.10 * s[1];
  tilt(r, F.pelvis, s[1] * 0.3, s[2] * 0.4, -s[0] * 0.3); tilt(r, F.chest, s[1] * 0.75, s[2] * 0.7, -s[0] * 0.75); tilt(r, F.head, (s[7] - s[1]) * 1.3 - 0.3 * s[1], -s[2] * 0.7, -(s[6] - s[0]) * 1.3 + 0.3 * s[0]);
}
/** Turns one part of a pose by a small rotation (x: nods ahead, y: to his left, z: leans to his right). */
function tilt(out, part, x, y, z) { const l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-5) return; qAxis(tq, 0, x / l, y / l, z / l, l); qMul(tq, 4, tq, 0, out, part); qCopy(out, part, tq, 4); }

const MAX_ARM = 21 * DEG, MAX_LEG = 22 * DEG; // the most a joint may turn in one tick
/** Moves quaternion o of want back toward last until the step is no larger than max. True when it had to. */
function hold(want, o, last, lo, max) {
  const d = want[o] * last[lo] + want[o + 1] * last[lo + 1] + want[o + 2] * last[lo + 2] + want[o + 3] * last[lo + 3], c = Math.abs(d);
  if (c > 0.99) return false; // under 16 degrees
  const h = Math.acos(Math.min(1, c)); if (2 * h <= max) return false;
  const t = max / (2 * h), sh = Math.sin(h), p = Math.sin((1 - t) * h) / sh, n = Math.sin(t * h) / sh * (d < 0 ? -1 : 1);
  for (let k = 0; k < 4; k++) want[o + k] = last[lo + k] * p + want[o + k] * n; return true;
}
const localOf = (W, b, out, o) => { qConj(tq, 0, W.q, PARENT[b] * 4); qMul(out, o, tq, 0, W.q, b * 4); qNorm(out, o); };

/**
 * No two men in one place. Whoever has another man's helmet in his way leans his trunk aside, both of them half of what is missing; men who meet
 * face to face go past each other ear to ear, each to his own left. And where trunk would stand in trunk the hips give way over the feet, half of it each.
 * Reckons with where both will be in a moment if nobody gives way, so nothing trembles.
 */
const HELM = 0.36, SOON = 0.05, YIELD = 0.18, leans = (e) => !e.body && e.state === 'up', give = (a, v) => { if (Math.abs(v) > Math.abs(a.give)) a.give = v; };
export function apart(men, dt) {
  tempo(dt);
  for (const e of men) { const a = e.anim; a.give = a.up = a.room[2] = a.room[3] = 0; }
  for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) {
    let e = men[i], o = men[j]; const dx = e.p.x - o.p.x, dz = e.p.z - o.p.z; if (dx * dx + dz * dz > 2.9 || !e.onField || !o.onField) continue; if (!leans(e)) { e = o; o = men[i]; } if (!leans(e)) continue;
    if (leans(o) && !(e.hold && e.hold.c === o) && !(o.hold && o.hold.c === e)) trunks(e, o);
    const a = e.anim, b = o.anim, A = a.box, B = b.box, h = e.yaw + a.turn, k = o.yaw + b.turn, c = Math.cos(h), s = Math.sin(h), C = Math.cos(k), S = Math.sin(k), x = A[6] - B[6] - a.room[0] + b.room[0] - c * a.aside + C * b.aside + (e.v.x - o.v.x) * SOON, y = A[7] - B[7], z = A[8] - B[8] - a.room[1] + b.room[1] + s * a.aside - S * b.aside + (e.v.z - o.v.z) * SOON;
    const left = x * c - z * s, ahead = x * s + z * c, room = HELM * HELM - y * y - ahead * ahead; if (room <= 0) continue; const side = Math.abs(left) > (Math.abs(a.aside) > 0.03 ? 0.16 : 0.04) ? Math.sign(left) : a.aside < 0 ? -1 : 1, need = Math.sqrt(room) - left * side; if (need <= 0) continue; // (once he leans to one side he stays on it)
    const along = leans(o) ? -(c * C + s * S) : 0, v = need / (1 + Math.abs(along)) * side; give(a, v); give(b, v * along); if (ahead < 0) a.up = Math.max(a.up, need * 0.5); if (leans(o) && x * S + z * C > 0) b.up = Math.max(b.up, need * 0.5); // (along: how far the other man's sideways is his own the other way round)
  }
  for (const e of men) {
    const a = e.anim, R = a.room, l = hypot2(R[2], R[3]), k = l > YIELD ? YIELD / l : 1, q = 1 - Math.exp(-18 * dt); R[0] += (R[2] * k - R[0]) * q; R[1] += (R[3] * k - R[1]) * q;
    a.aside = toward(a.aside, clamp(a.give, -0.24, 0.24), 18); a.rear = toward(a.rear, Math.min(0.16, a.up), 18);
  }
}
/** The parts of two trunks that can stand in each other: [part of one, part of the other, how near their middles may come]. A part is where it begins in a.box: chest 0, helmet 6, hips 9. */
const PARTS = [[0, 0, 0.33], [0, 6, 0.31], [6, 0, 0.31], [0, 9, 0.31], [9, 0, 0.31], [9, 9, 0.30]];
function trunks(e, o) {
  const A = e.anim.box, B = o.anim.box, R = e.anim.room, S = o.anim.room, mx = S[0] - R[0] + (e.v.x - o.v.x) * SOON, mz = S[1] - R[1] + (e.v.z - o.v.z) * SOON; let deep = 0, nx = 0, nz = 0;
  for (let k = 0; k < PARTS.length; k++) {
    const i = PARTS[k][0], j = PARTS[k][1], far = PARTS[k][2], u = i ? 0 : 1, v = j ? 0 : 1, ux = A[3] * u, uy = A[4] * u, uz = A[5] * u, vx = B[3] * v, vy = B[4] * v, vz = B[5] * v, x = A[i] - B[j] + mx, y = A[i + 1] - B[j + 1], z = A[i + 2] - B[j + 2];
    if (x * x + z * z > 0.6) continue;
    const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = ux * x + uy * y + uz * z, d = vx * vx + vy * vy + vz * vz, f = vx * x + vy * y + vz * z, den = a * d - b * b; // the nearest points of two bars, one across each chest
    let s = u && v && den > 1e-7 ? clamp((b * f - c * d) / den, -1, 1) : 0, t = v ? clamp((b * s + f) / d, -1, 1) : 0; if (u) s = clamp((b * t - c) / a, -1, 1);
    const px = x + ux * s - vx * t, py = y + uy * s - vy * t, pz = z + uz * s - vz * t, l = Math.sqrt(px * px + pz * pz), need = Math.sqrt(Math.max(0, far * far - py * py)) - l; if (need <= deep) continue;
    deep = need; if (l > 0.04) { nx = px / l; nz = pz / l; } else { const dx = e.p.x - o.p.x, dz = e.p.z - o.p.z, D = Math.sqrt(dx * dx + dz * dz) || 1; nx = dx / D; nz = dz / D; }
  }
  if (deep > 0) { nx *= deep * 0.5; nz *= deep * 0.5; R[2] += nx; R[3] += nz; S[2] -= nx; S[3] -= nz; }
}

/**
 * The pads sit loose on his shoulders: every hard step throws them up and lets them drop, a heavy man's further and slower. A
 * spring that hangs from his hips; the shoulder blades follow it, and with them pads, sleeves and arms.
 */
function bounce(e, a, jumped, dt) {
  const y = V.p[1], v = jumped || dt <= 0 ? 0 : clamp((y - a.high) / dt, -4, 4), heavy = clamp01((e.ph.mass - 85) / 55), w = 36 - 7 * heavy; a.high = y;
  if (jumped || dt <= 0) { a.rise = a.bob = a.bobV = 0; return; }
  const push = clamp((v - a.rise) / dt, -45, 45); a.rise = v; a.bobV += (-w * w * a.bob - 0.75 * w * a.bobV - push * (0.6 - 0.1 * heavy)) * dt; a.bob = clamp(a.bob + a.bobV * dt, -0.03, 0.03);
  for (let i = 0; i < 2; i++) { const k = a.bob * 5.5 * (1 - Math.min(1, a.handW[i])); if (Math.abs(k) < 1e-4) continue; qAxis(q, 0, 0, 0, 1, i ? -k : k); qMul(q, 4, q, 0, want, i * 16); qCopy(want, i * 16, q, 4); }
}

/**
 * The last word on arms and legs: reaches for hand targets, then holds every joint to a speed a real one can have.
 * This is what makes a flipped elbow, a target that teleports or an impossible change of mind look like a fast move.
 */
function finish(e, a, jumped, dt) {
  for (let k = 0; k < 32; k++) want[k] = a.arm[k] = a.f[F.arm + k];
  build(e, V, jumped ? -1 : dt);
  { const c = B.chest, P = a.plate, s = V.scale, cy = REST[c * 3 + 1], cz = REST[c * 3 + 2]; qRot(P, 0, V.q, c * 4, 0, (1.28 - cy) * s, (0.165 - cz) * s); qRot(P, 3, V.q, c * 4, s, 0, 0); qRot(P, 6, V.q, c * 4, 0, (1.50 - cy) * s, (0.12 - cz) * s); for (let k = 0; k < 3; k++) { P[k] += V.p[c * 3 + k]; P[6 + k] += V.p[c * 3 + k]; } } // where the other man's hands go: his breastplate, his left, the front of his shoulder pads
  { const c = B.chest, s = V.scale, H = a.box, cy = REST[c * 3 + 1], cz = REST[c * 3 + 2], n = B.head; qRot(H, 0, V.q, c * 4, 0, (1.42 - cy) * s, (0.01 - cz) * s); qRot(H, 6, V.q, n * 4, 0, (1.76 - REST[n * 3 + 1]) * s, (0.02 - REST[n * 3 + 2]) * s); for (let k = 0; k < 3; k++) { H[k] += V.p[c * 3 + k]; H[3 + k] = a.plate[3 + k] * 0.15; H[6 + k] += V.p[n * 3 + k]; H[9 + k] = V.p[k]; } } // where his trunk is: the middle of his chest and half its width, the middle of his helmet, his hips
  const yaw = e.yaw + a.turn;
  for (let i = 0; i < 2; i++) {
    if (a.handW[i] > 0) { reachArm(V, a, i, V.scale, Math.sin(yaw), Math.cos(yaw), e.ai && e.ai.mesh > 0 || a.ease > 0.3 && !e.engaged && a.hand[i * 3 + 1] < 1.25); for (let j = 0; j < 3; j++) localOf(V, ARM[i].upper + j, want, i * 16 + 4 + j * 4); }
    for (let j = 0; j < 4; j++) localOf(V, LEG[i].upper + j, wantLeg, i * 16 + j * 4);
    a.curl[i] = jumped ? a.f[F.curl + i] : a.curl[i] + clamp(a.f[F.curl + i] - a.curl[i], -0.14, 0.14);
  }
  bounce(e, a, jumped, dt);
  const leg = a.clip && (a.clip.name === 'kick' || a.clip.name === 'punt') ? MAX_LEG * 1.5 : a.free < 1 ? MAX_LEG * 0.6 : MAX_LEG; // nothing a man does is as fast as a kick; one who has just hit the ground moves slowly
  let late = 0; if (!jumped) for (let o = 0; o < 32; o += 4) { hold(want, o, a.arm0, o, a.free < 1 ? MAX_ARM * 0.6 : MAX_ARM); if (hold(wantLeg, o, a.leg0, o, leg)) late |= o < 16 ? 1 : 2; }
  if (late && !e.body) for (let i = 0; i < 2; i++) if (late & 1 << i) { // a leg that cannot follow in time goes over the turf, not the short way through it
    const L = LEG[i]; for (let j = 0; j < 4; j++) { const b = L.upper + j; qMul(V.q, b * 4, V.q, PARENT[b] * 4, wantLeg, i * 16 + j * 4); place(V, b, V.scale); }
    lift(V, L.upper, 4, 0, L.end + 1, BALL_Y * V.scale * 0.8, 1, null, 0.12); localOf(V, L.upper, wantLeg, i * 16);
  }
  a.arm.set(want); a.arm0.set(want); a.leg0.set(wantLeg);
}

/** Works out a.clip, a.actT and whether it is mirrored. a.actKey names the current choice, so a change can be noticed. */
function chooseAction(e, a, dt) {
  const lies = e.state === 'down' || e.state === 'falling', rises = e.state === 'getup', q = a.cue;
  if (e.cue) { q.name = e.cue; q.t = -dt; q.dur = ACTIONS[e.cue].dur; e.cue = ''; a.act = null; } // small things the simulation only hints at
  if (q.name && ((q.t += dt) >= q.dur || e.act || e.state !== 'up' || e.body || q.name === 'take' && !e.hasBall)) q.name = '';
  const act = e.act || (q.name ? q : null);
  if (act && !(lies && !act.name.startsWith('getup') && a.lying) && !(act.name === 'bull' && !e.engaged && a.act === act)) { // (nobody bull rushes the air)
    findClip(act, e.id, found);
    if (found.clip) {
      const c = LIB.clips[found.clip], fresh = a.act !== act;
      a.act = act; a.clip = c; a.mirrored = found.mirrored;
      a.actT = c.loop && act.dur > c.dur * 1.25 ? act.t % c.dur : c.ends ? Math.min(act.t, c.dur) : act.t * c.dur / act.dur;
      if (fresh) { a.actKey = `${found.clip}${(a.serial = (a.serial + 1) % 1000)}`; a.lying = ''; }
      if (c.ends === 'down' && a.actT > c.dur * 0.45) a.lying = c.name === 'slide' ? 'back' : 'front';
      return;
    }
  }
  if (lies || rises) {
    const want = lies ? 'fall' : 'rise';
    if (lies && a.hadBody && !e.body) { // physics is done with him and he stays down: he goes on lying the way he lies
      const front = faceDown(a.bodyW); a.clip = LIB.clips[front ? 'fallFront' : 'fallBack']; a.lying = front ? 'front' : 'back'; a.act = a.actKey = want; a.mirrored = false; a.actT = a.clip.dur;
      face(a, e, front); a.turnRate = 0; return;
    }
    if (a.act !== want) {
      if (lies && a.lying && a.clip) { a.act = want; return; } // already on the ground: stay as he landed
      if (lies) { const f = e.v.x * Math.sin(e.yaw) + e.v.z * Math.cos(e.yaw); a.clip = LIB.clips[f > -0.6 ? 'fallFront' : 'fallBack']; a.lying = f > -0.6 ? 'front' : 'back'; }
      else { const R = e.rise, front = R ? R.belly : a.hadBody ? faceDown(a.bodyW) : a.lying !== 'back'; a.clip = LIB.clips[R ? R.clip : front ? 'getupFront' : 'getupBack']; face(a, e, front); a.lying = ''; }
      a.act = want; a.mirrored = rises && !!e.rise && e.rise.mirrored; a.actT = lies ? 0 : Math.min(e.stateT, a.clip.dur / 2); a.actKey = want;
    } else a.actT = Math.min(a.clip.dur, a.actT + dt);
    if (rises && e.rise) a.actT = e.rise.t; // (the simulation walks him along the same movement)
    return;
  }
  if (a.clip) { a.tail = a.act === 'rise' ? 0.45 : a.act?.wait ? 0.5 : 0; a.clip = null; a.act = null; a.actKey = ''; a.turnRate = 10; }
  a.lying = '';
}
const faceDown = (W) => { qRot(tv, 0, W.q, B.chest * 4, 0, 0, 1); return tv[1] < 0; };
/** He gets up the way he lies: the get-up starts turned to the body's own heading and comes round to his yaw. */
function face(a, e, front) {
  a.turnRate = 3.2; if (!a.hadBody) return;
  const P = a.bodyW.p, c = B.chest * 3, x = P[c] - P[0], z = P[c + 2] - P[2];
  a.turn = wrap((front ? headingOf(x, z) : headingOf(-x, -z)) - e.yaw);
}

/** The difference between what was shown and what comes next becomes an offset that fades. */
function absorb(a, dur) {
  let far = 0;
  for (let k = 0; k < FRAME; k++) a.off[k] = a.f[k] - a.raw[k];
  for (let i = 0; i < QUATS.length; i++) {
    const q = QUATS[i]; let d = 0; for (let k = q; k < q + 4; k++) d += a.f[k] * a.raw[k];
    if (d < 0) for (let k = q; k < q + 4; k++) a.off[k] = -a.f[k] - a.raw[k];
    far = Math.max(far, 2 * Math.acos(Math.min(1, Math.abs(d))));
  }
  for (let s = 0; s < 2; s++) { const l = F.leg + s * F.legSize; far = Math.max(far, 1.6 * hypot3(a.off[l], a.off[l + 1], a.off[l + 2])); }
  far = Math.max(far, 2 * hypot3(a.off[0], a.off[1], a.off[2]));
  // At most about 20 degrees a tick from the fade itself.
  a.offDur = Math.max(dur, Math.min(0.6, far / (15 * DEG) / 60 * 1.5)); a.offT = 0;
}

/** Eyes and head, relative to the way the body faces. */
function look(e, a, yaw, dt, jumped) {
  const L = e.look, x = L.x - e.p.x, z = L.z - e.p.z, d = hypot2(x, z);
  let w = clamp01(L.w); if (d < 0.4 || a.clip && a.clip.ends === 'down' && a.clip.name !== 'diveCatch' || e.state === 'down' || e.state === 'getup') w = 0;
  if (w > 0) {
    let y = wrap(headingOf(x, z) - yaw); const p = clamp(-Math.atan2(L.y - e.p.y - 1.68 * (e.ph.scale || 1), d), -0.9, 0.7);
    if (Math.abs(y) > 2.2) { w *= clamp01((PI - Math.abs(y)) / 0.94); } y = clamp(y, -1.25, 1.25);
    if (jumped || a.lookW < 0.02) { a.lookYaw = y; a.lookPitch = p; } else { a.lookYaw += clamp((y - a.lookYaw) * (1 - Math.exp(-11 * dt)), -0.2, 0.2); a.lookPitch += (p - a.lookPitch) * (1 - Math.exp(-11 * dt)); }
  }
  a.lookW = jumped ? w : toward(a.lookW, w, 8); a.lookTurn = jumped ? 0 : toward(a.lookTurn, w > 0 ? L.turn : 0, 12);
}

/** Holding on to a runner: how low he has him, whether he is being dragged along, and on which side of him his head is. */
function grip(e, a, sy, cy, dt) {
  const H = e.hold, c = H.c, along = c.v.x * sy + c.v.z * cy, across = c.v.x * cy - c.v.z * sy;
  if (a.grab < 0.05) a.head = Math.abs(across) > 0.8 ? Math.sign(across) : e.id % 2 ? 1 : -1;
  a.grabLow = toward(a.grabLow, clamp01((1.08 - H.h) / 0.42), a.grab < 0.05 ? 60 : 7); a.haul = toward(a.haul, clamp(along / 3, -0.6, 1), 7);
  return 0.23 + 0.10 * a.haul;
}

const opponent = (e) => { const g0 = e.engaged, o = g0.o === e ? g0.d : g0.o; return o && o.p ? o : null; };
/** In the middle of a swim or a rip: moves made with the arms, so the hands are off the other man and the feet under him. */
const slips = (a) => a.clip !== null && (a.clip.name === 'swimL' || a.clip.name === 'rip' || a.clip.spin) && a.actT < a.clip.dur * 0.75;

/** Hands on something in the world: what the simulation asks for, or the other man's chest in a block. */
function reachFor(e, a, sy, cy, sc, dt, engaged, foe, jumped, mx, mz) {
  const H = a.hand, free = engaged && slips(a), f = a.f, p = F.pelvis, up = 0.45 * sc, sh = f[1] * sc + up * (1 - 2 * (f[p] * f[p] + f[p + 2] * f[p + 2])), fore = f[2] * sc + up * 2 * (f[p + 1] * f[p + 2] + f[p + 3] * f[p]); // where his shoulders are: he may be bent or sit on the ground
  for (let s = 0; s < 2; s++) {
    const t = s ? e.hands.R : e.hands.L, sign = s ? -1 : 1; let w = clamp01(t.w), x = t.x, y = t.y, z = t.z;
    if ((engaged || foe) && w < 0.05 && !free) {
      const o = engaged ? opponent(e) : foe, oa = o && o.anim;
      if (oa) { // palms on his breastplate; whoever is losing gets no further inside than the shoulder pads
        // (each stands half a man to his own left, so it is the left hand that comes to his middle)
        const P = oa.plate, u = a.grapple.outer, out = s ? lerp(0.15, 0.24, u) : lerp(0.02, -0.15, u); x = lerp(P[0], P[6], u) + P[3] * out; y = lerp(P[1], P[7], u) + P[4] * out; z = lerp(P[2], P[8], u) + P[5] * out; w = engaged ? hypot2(o.p.x - e.p.x, o.p.z - e.p.z) < 1.25 ? 0.92 * handHolds(a, s) : 0 : Math.min(1, 1.3 * a.clash);
        const b = a.grapple, k = b.arm[s]; if (k > 0.004) { const i = s * 3, lx = b.at[i] * sc, lz = fore + b.at[i + 2] * sc; x = lerp(x, e.p.x + lx * cy + lz * sy, k); y = lerp(y, e.p.y + sh + b.at[i + 1] * sc, k); z = lerp(z, e.p.z + lz * cy - lx * sy, k); w = lerp(w, 0.95, k); } // the hand is on its way back or chops
      }
    }
    if (a.save > 0.05 && (s === 0) === (e.ai.ballArm !== 'L')) { const dx = a.saveX * cy + a.saveZ * sy, dz = a.saveZ * cy - a.saveX * sy, k = 0.24 * sign; x = e.p.x + (dx * 0.46 + cy * k) * sc; z = e.p.z + (dz * 0.46 - sy * k) * sc; y = e.p.y + 0.06; w = Math.min(1, a.save * 1.4); } // the free hand goes to the turf
    else if (w > 0.01) {
      // Arms do not reach through the back or across the field: what is out of range is let go.
      const rx = x - e.p.x, rz = z - e.p.z, ahead = rx * sy + rz * cy, far = hypot3(rx - fore * sy, rz - fore * cy, y - e.p.y - sh);
      w *= smoothstep(-0.12, 0.2, ahead) * (1 - smoothstep(0.95, 1.3, far / sc));
    }
    if (w > 0.01) {
      if (a.handW[s] < 0.03 || jumped) { H[s * 3] = x; H[s * 3 + 1] = y; H[s * 3 + 2] = z; }
      else { const k = 1 - Math.exp(-22 * dt); H[s * 3] += mx; H[s * 3 + 2] += mz; H[s * 3] += (x - H[s * 3]) * k; H[s * 3 + 1] += (y - H[s * 3 + 1]) * k; H[s * 3 + 2] += (z - H[s * 3 + 2]) * k; }
    } else { H[s * 3] += mx; H[s * 3 + 2] += mz; }
    a.handW[s] = toward(a.handW[s], w, free || foe || a.clash > 0.05 ? 28 : 12); if (a.handW[s] < 0.004) a.handW[s] = 0;
  }
}

/** Final foot targets in his frame (metres for his size): lean, then hold every planted foot where it landed. */
const REACH = 0.66, HOLD = 0.17; // how far from under his hips he sets a foot; how far the body may pull away from a planted foot before the foot has to move
function plant(e, a, sc, sy, cy, dt, active) {
  a.strain = 0;                                                  // how far the worst foot is from where it would like to be: the next step comes sooner
  // Leaning into a turn he sets the outside foot well out and the inside one under him.
  const lx = Math.sin(a.leanX) * 0.9 * 0.62, out = smoothstep(0.1, 0.4, Math.abs(a.leanX)) * (a.fam[0] + a.fam[7] + a.fam[8]), lz = Math.sin(a.leanZ) * 0.9 * 0.62, hx = a.f[0] + Math.sin(a.leanX) * 0.34 + a.over, hz = a.f[2] + Math.sin(a.leanZ) * 0.34 - a.back; // (hx, hz: where his hips are)
  for (let s = 0; s < 2; s++) {
    const l = F.leg + s * F.legSize, i = s * 3;
    let x = a.f[l] - lx * (1 + (a.leanX > 0 === (s === 1) ? 0.6 : -0.45) * out) + a.over + (s ? -a.grapple.wide : a.grapple.wide), z = a.f[l + 2] - lz - a.back + a.grapple.feet + ((s === 0) === (a.grapple.side > 0) ? a.grapple.split : -a.grapple.split);
    { // beside him and in front of him a foot stands no further out than a bent leg reaches, or it would pull him down to the grass
      const u = x - hx, w = Math.max(0, z - hz), r = hypot2(u, w), R = Math.max(REACH, hypot2(a.f[l] - a.f[0], Math.max(0, a.f[l + 2] - a.f[2])));
      if (r > R) { const k = 1 - (1 - R / r) * (1 - smoothstep(0.03, 0.2, a.f[l + 1] - BALL_Y)); x = hx + u * k; if (w > 0) z = hz + w * k; }
    }
    x *= sc; z *= sc; const wx = e.p.x + a.slipX + x * cy + z * sy, wz = e.p.z + a.slipZ + z * cy - x * sy;
    a.leg[i] = x; a.leg[i + 1] = a.f[l + 1] * sc; a.leg[i + 2] = z;
    if (active && (a.f[l + 10] > 0.5 || a.speed < 0.15 && a.f[l + 1] < BALL_Y + 0.02)) { // (coming to a stop, a foot near the turf is a foot on it)
      if (a.stepT[s] >= 0) { // a small corrective step: unhurried while standing, quick on the move
        a.stepT[s] += dt; const u = Math.min(1, a.stepT[s] / (a.M < 0.35 && hypot2(a.stepC[s * 2], a.stepC[s * 2 + 1]) < 0.14 ? 0.24 : 0.14)), k = 1 - smooth(u);
        a.corr[i] = a.stepC[s * 2] * k; a.corr[i + 2] = a.stepC[s * 2 + 1] * k; a.corr[i + 1] = 0.055 * Math.sin(PI * u);
        if (u >= 1) { a.stepT[s] = -1; a.down[s] = 0; a.corr[i + 1] = 0; }
        continue;
      }
      if (!a.down[s]) { a.down[s] = 1; a.lock[s * 2] = wx + a.corr[i]; a.lock[s * 2 + 1] = wz + a.corr[i + 2]; }
      let cx = a.lock[s * 2] - wx, cz = a.lock[s * 2 + 1] - wz; const d = hypot2(cx, cz), free = a.stepT[1 - s] < 0, lim = (free ? HOLD : a.M < 0.35 ? HOLD * 2.6 : HOLD * 1.8) * sc;
      // Pulled too far, a foot is picked up and set down again; it only drags when the other one is in the air too.
      if (d > lim && free) { a.stepT[s] = 0; a.stepC[s * 2] = cx; a.stepC[s * 2 + 1] = cz; }
      else if (d > lim) { cx *= lim / d; cz *= lim / d; a.lock[s * 2] = wx + cx; a.lock[s * 2 + 1] = wz + cz; }
      a.corr[i] = cx; a.corr[i + 2] = cz; if (d > a.strain) a.strain = d;
      if (a.M < 0.35 && d > 0.06 * sc && a.stepT[s] < 0 && free && a.offT >= a.offDur * 0.4) { a.stepT[s] = 0; a.stepC[s * 2] = cx; a.stepC[s * 2 + 1] = cz; }
    } else {
      a.down[s] = 0; a.stepT[s] = -1; const k = Math.exp(-(1.5 + 17 * smoothstep(0.006, 0.035, a.f[l + 1] - BALL_Y)) * dt); a.corr[i] *= k; a.corr[i + 1] *= k; a.corr[i + 2] *= k;
    }
  }
  // Whatever moves a foot (a new stance, a gait that begins, two feet pulled at once): as long as it travels it is off the grass.
  for (let s = 0; s < 2; s++) {
    const i = s * 3, x = e.p.x + a.slipX + a.leg[i] * cy + a.leg[i + 2] * sy + a.corr[i], z = e.p.z + a.slipZ + a.leg[i + 2] * cy - a.leg[i] * sy + a.corr[i + 2], v = dt > 0 ? hypot2(x - a.track[s * 2], z - a.track[s * 2 + 1]) / dt : 0;
    a.track[s * 2] = x; a.track[s * 2 + 1] = z; a.skim[s] = active && v < 20 ? a.skim[s] + clamp(0.06 * smoothstep(0.25, 1.4, v) * (1 - smoothstep(0.012, 0.04, a.leg[i + 1] / sc - BALL_Y)) - a.skim[s], -0.015, 0.024) : 0;
    a.leg[i + 1] = Math.max(a.leg[i + 1], (BALL_Y + a.skim[s]) * sc - a.corr[i + 1]);
  }
}

// ---------------------------------------------------------------- building the body
const V = makeWorldPose(), q = new Float64Array(64), armRest = [new Float64Array(4), new Float64Array(4)], fkArm = new Float64Array(24);
for (let s = 0; s < 2; s++) { frameQuat(q, 0, s ? -1 : 1, 0, 0, 0, -1, 0); qConj(armRest[s], 0, q, 0); }
const PALM = [TIP.palmL.off, TIP.palmR.off];

function place(W, i, s) { const p = PARENT[i] * 3, i3 = i * 3; qRot(W.p, i3, W.q, PARENT[i] * 4, OFFSET[i3] * s, OFFSET[i3 + 1] * s, OFFSET[i3 + 2] * s); W.p[i3] += W.p[p]; W.p[i3 + 1] += W.p[p + 1]; W.p[i3 + 2] += W.p[p + 2]; }
/** out = the rotation r (at ro) scaled to fraction t of itself; r must have w >= 0. */
function part(out, o, r, ro, t) { out[o] = r[ro] * t; out[o + 1] = r[ro + 1] * t; out[o + 2] = r[ro + 2] * t; out[o + 3] = 1 - t + r[ro + 3] * t; qNorm(out, o); }

/**
 * The animated body in world space. dt: 0 only draws, with the legs finish() settled on; a tick moves the few things that have a
 * speed of their own along, a negative one sets them at once. A tick needs no fingers and only the arms that reach.
 */
function build(e, W, dt = 0) {
  const a = e.anim, f = a.f, s = e.ph.scale || 1, yaw = e.yaw + a.turn, sy = Math.sin(yaw), cy = Math.cos(yaw), P = W.p, Q = W.q;
  W.scale = s;
  const calm = (1 - a.M) * (a.clip ? 0.3 : 1), breath = Math.sin(a.time * (1.5 + 1.6 * (1 - e.stamina)));
  // q0: heading, q4: lean as a small rotation in his own frame
  qAxis(q, 0, 0, 1, 0, yaw);
  const coil = a.low * a.M * (a.fam[0] + a.fam[7]), run = a.go * (1 - (a.clip ? 0.7 : 0)) * a.fam[0], pitch = a.leanZ + coil * 0.5 + a.tipZ + a.post * run + a.haul * a.grab * 0.22, roll = a.leanX + a.tipX + a.roll * Math.cos(TAU * (a.phase - 0.15)) * run;
  // On a hard plant the hips go with the turn and the shoulders stay behind, over the foot that pushes.
  q[4] = pitch * 0.5; q[5] = 0; q[6] = -roll * 0.5; q[7] = 1; qNorm(q, 4); part(q, 8, q, 4, 0.72); part(q, 12, q, 4, 0.3); q[6] += a.leanX * 0.3 * a.cut; qNorm(q, 4);
  // pelvis
  qMul(q, 16, q, 0, q, 8); qMul(Q, 0, q, 16, f, F.pelvis); qNorm(Q, 0);
  // chest
  qMul(q, 16, q, 0, q, 4); qMul(q, 20, q, 16, f, F.chest);
  const twist = a.lookYaw * a.lookW * (0.16 + a.lookTurn) * (a.clip ? 0 : 1) + a.face;
  if (twist !== 0) { qAxis(q, 24, 0, 1, 0, twist); qMul(q, 28, q, 24, q, 20); qCopy(q, 20, q, 28); }
  if (Math.abs(a.aside) + a.rear > 0.002) { qRot(tv, 0, q, 20, 0, 1, 0); const X = a.aside * cy - a.rear * sy, Z = -a.aside * sy - a.rear * cy, x = tv[1] * Z, y = tv[2] * X - tv[0] * Z, z = -tv[1] * X, l = Math.sqrt(x * x + y * y + z * z); if (l > 1e-4) { qAxis(q, 24, x / l, y / l, z / l, l * 1.7); qMul(q, 28, q, 24, q, 20); qCopy(q, 20, q, 28); } } // another man's helmet is in his way
  if (calm > 0.01) { qAxis(q, 24, 1, 0, 0, breath * (0.014 + 0.03 * (1 - e.stamina)) * calm); qMul(q, 28, q, 20, q, 24); qCopy(q, 20, q, 28); }
  qNorm(q, 20);
  // head: animated, or toward what he watches, kept upright against the lean
  qMul(q, 16, q, 0, q, 12); qMul(q, 32, q, 16, f, F.head);
  if (a.lookW > 0.01) { qAxis(q, 36, 0, 1, 0, yaw + a.lookYaw); qAxis(q, 40, 1, 0, 0, a.lookPitch); qMul(q, 44, q, 36, q, 40); qNlerp(q, 32, q, 32, q, 44, a.lookW * (a.clip ? 1 - 0.5 * a.clip.move[3] : 0.95)); }
  qNorm(q, 32);

  // hips over his ground point
  const sinX = Math.sin(a.leanX), sinZ = Math.sin(a.leanZ);
  const rx = (f[0] + sinX * 0.34 + a.tipX * 0.86 + a.over) * s, rz = (f[2] + sinZ * 0.34 + a.tipZ * 0.86 - a.back) * s;
  let ry = f[1] - a.drop - coil * 0.17; const seat = Math.min(f[1], 0.66); if (ry < seat) ry = seat - (seat - ry) * 0.35; // braking and cutting he sits low, but he does not sit down
  ry = (ry - (a.tipX * a.tipX + a.tipZ * a.tipZ) * 0.5 + breath * 0.004 * calm) * s;
  const bx = e.p.x + a.slipX, bz = e.p.z + a.slipZ; P[0] = bx + rx * cy + rz * sy + a.room[0]; P[2] = bz + rz * cy - rx * sy + a.room[1];
  // A planted leg is never longer than it is: sink until both reach.
  let sink = 0; const give = 0.985 - 0.065 * smoothstep(0.12, 0.34, Math.abs(a.leanX)) * (1 - smoothstep(4, 7, a.speed)); // (and in a hard change of direction he keeps some bend in the knee that pushes)
  if (dt !== 0) for (let i = 0; i < 2; i++) {
    const L = LEG[i], foot = L.end, l = F.leg + i * F.legSize, o = i * 3, fx = a.leg[o], fz = a.leg[o + 2];
    qMul(Q, foot * 4, q, 0, f, l + 3); qNorm(Q, foot * 4);
    const tx = bx + fx * cy + fz * sy + a.corr[o], tz = bz + fz * cy - fx * sy + a.corr[o + 2], ty = e.p.y + Math.max(BALL_Y * s, a.leg[o + 1] + a.corr[o + 1]);
    const t3 = (foot + 1) * 3; qRot(tv, 0, Q, foot * 4, OFFSET[t3] * s, OFFSET[t3 + 1] * s, OFFSET[t3 + 2] * s);
    P[foot * 3] = tx - tv[0]; P[foot * 3 + 1] = ty - tv[1]; P[foot * 3 + 2] = tz - tv[2];
    const h3 = L.upper * 3; qRot(tv, 0, Q, 0, OFFSET[h3] * s, OFFSET[h3 + 1] * s, OFFSET[h3 + 2] * s);
    const hx = P[0] + tv[0] - P[foot * 3], hz = P[2] + tv[2] - P[foot * 3 + 2], len = (L.l1 + L.l2) * s * give, top = Math.sqrt(Math.max(0, len * len - hx * hx - hz * hz));
    const over = e.p.y + ry + tv[1] - P[foot * 3 + 1] - top;
    // (the leg that pushes off behind him lets go of the grass when it is straight, it does not pull him down)
    if (over > 0) sink = Math.max(sink, Math.min(over, 0.16) * clamp01(f[l + 10]) * (1 - smoothstep(1.5, 2.5, a.speed) * smoothstep(0.30, 0.50, (hx * a.vx + hz * a.vz) / (a.speed * s * s + 1e-6))));
  }
  // The hips give and come back at the speed of a man's hips, also when the foot that held them down lets go.
  if (dt !== 0) a.sink = dt < 0 ? sink : clamp(sink, a.sink - 0.02, a.sink + 0.045);
  P[1] = e.p.y + ry - a.sink;

  // spine: the turn from pelvis to chest shared over three joints
  qConj(q, 36, Q, 0); qMul(q, 40, q, 36, q, 20); if (q[43] < 0) for (let k = 40; k < 44; k++) q[k] = -q[k];
  part(q, 44, q, 40, 0.3); qMul(Q, B.spine1 * 4, Q, 0, q, 44); part(q, 44, q, 40, 0.65); qMul(Q, B.spine2 * 4, Q, 0, q, 44); qCopy(Q, B.chest * 4, q, 20);
  place(W, B.spine1, s); place(W, B.spine2, s); place(W, B.chest, s);
  // neck and head, never further round than a neck goes
  qConj(q, 36, q, 20); qMul(q, 40, q, 36, q, 32); if (q[43] < 0) for (let k = 40; k < 44; k++) q[k] = -q[k];
  const bend = 2 * Math.acos(Math.min(1, q[43])); if (bend > 1.35) { part(q, 44, q, 40, 1.35 / bend); qCopy(q, 40, q, 44); }
  if (dt === 0) qCopy(q, 40, a.neck, 0); else { if (dt > 0) hold(q, 40, a.neck, 0, 0.3); if (q[43] < 0) for (let k = 40; k < 44; k++) q[k] = -q[k]; qCopy(a.neck, 0, q, 40); }
  part(q, 44, q, 40, 0.45); qMul(Q, B.neck * 4, q, 20, q, 44); qMul(Q, B.head * 4, q, 20, q, 40); place(W, B.neck, s); place(W, B.head, s);

  // arms
  for (let i = 0; i < 2; i++) {
    if (dt !== 0 && a.handW[i] <= 0) continue; const first = i ? B.clavicleR : B.clavicleL;
    for (let j = 0; j < 4; j++) { const b = first + j; qMul(Q, b * 4, Q, PARENT[b] * 4, a.arm, i * 16 + j * 4); qNorm(Q, b * 4); place(W, b, s); }
    if (dt === 0) fingers(W, i, a.curl[i], s);
  }
  // legs
  for (let i = 0; i < 2; i++) {
    const L = LEG[i], foot = L.end, l = F.leg + i * F.legSize, kx = f[l + 7], kz = f[l + 9];
    place(W, L.upper, s);
    if (dt === 0) { for (let j = 0; j < 4; j++) { const b = L.upper + j; qMul(Q, b * 4, Q, PARENT[b] * 4, a.leg0, i * 16 + j * 4); place(W, b, s); } continue; }
    const fx = P[foot * 3], fy = P[foot * 3 + 1], fz = P[foot * 3 + 2];
    solveLimb(W, L, fx, fy, fz, kx * cy + kz * sy, f[l + 8], kz * cy - kx * sy);
    // toes stay flat while the heel comes up
    qRot(tv, 0, Q, foot * 4, 0, 0, 1);
    const toe = foot + 1, bendToe = clamp(Math.asin(clamp(-tv[1], -1, 1)), 0, 1.05) * clamp01(1 - (f[l + 1] - BALL_Y) / 0.06);
    qAxis(q, 36, 1, 0, 0, -bendToe); qMul(Q, toe * 4, Q, foot * 4, q, 36); place(W, toe, s);
  }
  return W;
}

/** Arm by inverse kinematics to a world point for the palm, laid over the animated arm by weight. */
function reachArm(W, a, i, s, sy, cy, calm) {
  const L = ARM[i], P = W.p, Q = W.q, w = Math.min(1, a.handW[i]), u = L.upper, sign = i ? -1 : 1, tx = a.hand[i * 3], ty = a.hand[i * 3 + 1], tz = a.hand[i * 3 + 2];
  for (let j = 0; j < 12; j++) fkArm[j] = Q[u * 4 + j];
  let dx = tx - P[u * 3], dy = ty - P[u * 3 + 1], dz = tz - P[u * 3 + 2]; const d = hypot3(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
  // Open palm toward the target, fingers up and over; blended with how the animation holds the hand.
  if (a.grab > 0.5) { // round him: fingers across his back, palm toward the man who holds
    const fx = -sign * 0.9 * cy + 0.3 * sy, fz = sign * 0.9 * sy + 0.3 * cy, px = -sign * 0.35 * cy - 0.9 * sy, pz = sign * 0.35 * sy - 0.9 * cy; frameQuat(q, 48, fx, 0, fz, px, 0, pz);
  } else if (calm) { frameQuat(q, 48, dx, dy, dz, -sign * cy, 0, sign * sy); // a hand held out: fingers toward the other hand, palm in
  } else { const fx = dx * 0.35, fy = 1 + dy * 0.2, fz = dz * 0.35, fl = hypot3(fx, fy, fz); frameQuat(q, 48, fx / fl, fy / fl, fz / fl, dx, dy, dz); }
  qMul(q, 52, q, 48, armRest[i], 0); qNlerp(q, 56, fkArm, 8, q, 52, 0.7);
  qRot(tv, 0, q, 56, PALM[i][0] * s, PALM[i][1] * s, PALM[i][2] * s);
  // Elbow out and down, further out the higher the hand goes.
  const high = clamp01(dy + 0.2), k = a.grab, n = a.engage, wide = lerp(0.55 + 0.6 * high, 0.6 + 0.6 * a.grapple.outer, n), ox = sign * (wide * (1 - k) + 1.2 * k), oy = lerp(-0.9 + 0.8 * high, -1 + 1.1 * a.grapple.outer, n) * (1 - k) - 0.2 * k, oz = (-0.35 + 0.35 * high) * (1 - k);
  solveLimb(W, L, tx - tv[0], ty - tv[1], tz - tv[2], ox * cy + oz * sy, oy, oz * cy - ox * sy);
  qCopy(Q, L.end * 4, q, 56);
  if (w < 0.999) for (let j = 0; j < 3; j++) qNlerp(Q, (u + j) * 4, fkArm, j * 4, Q, (u + j) * 4, w);
  place(W, L.lower, s); place(W, L.end, s);
}

function fingers(W, i, c, s) {
  const hand = i ? B.handR : B.handL, a = i ? B.fingersR : B.fingersL, k = i ? 1 : -1, Q = W.q; c = clamp01(c);
  qAxis(q, 36, 0, 0, 1, k * c * 1.25); qMul(Q, a * 4, Q, hand * 4, q, 36);
  qAxis(q, 36, 0, 0, 1, k * c * 1.65); qMul(Q, a * 4 + 4, Q, a * 4, q, 36);
  qAxis(q, 36, 0, 1, 0, -k * (0.15 + c * 0.35)); qAxis(q, 40, 1, 0, 0, 0.35 + c * 0.75); qMul(q, 44, q, 40, q, 36); qMul(Q, a * 4 + 8, Q, hand * 4, q, 44);
  place(W, a, s); place(W, a + 1, s); place(W, a + 2, s);
}

/** A body in the world back to a frame, so that animation can take over from physics without a jump. */
function worldToFrame(W, e, yaw, out) {
  const s = W.scale || 1, sy = Math.sin(yaw), cy = Math.cos(yaw);
  const local = (o, b) => { const x = (W.p[b * 3] - e.p.x) / s, z = (W.p[b * 3 + 2] - e.p.z) / s; out[o] = x * cy - z * sy; out[o + 1] = (W.p[b * 3 + 1] - e.p.y) / s; out[o + 2] = x * sy + z * cy; };
  qAxis(q, 0, 0, 1, 0, -yaw); local(0, 0);
  qMul(out, F.pelvis, q, 0, W.q, 0); qMul(out, F.chest, q, 0, W.q, B.chest * 4); qMul(out, F.head, q, 0, W.q, B.head * 4);
  for (let i = 0; i < 2; i++) {
    const first = i ? B.clavicleR : B.clavicleL, a = F.arm + i * F.armSize, l = F.leg + i * F.legSize, foot = LEG[i].end;
    for (let j = 0; j < 4; j++) { qConj(q, 4, W.q, PARENT[first + j] * 4); qMul(out, a + j * 4, q, 4, W.q, (first + j) * 4); qNorm(out, a + j * 4); }
    out[F.curl + i] = 0.35; local(l, foot + 1); qMul(out, l + 3, q, 0, W.q, foot * 4);
    bulge(W, LEG[i], tv); qRot(tv, 3, W.q, LEG[i].upper * 4, 0, 0, 1); let x = tv[0] / s + tv[3] * 0.03, y = tv[1] / s + tv[4] * 0.03, z = tv[2] / s + tv[5] * 0.03; const n = hypot3(x, y, z) || 1; x /= n; y /= n; z /= n;
    out[l + 7] = x * cy - z * sy; out[l + 8] = y; out[l + 9] = x * sy + z * cy; out[l + 10] = 0;
  }
}
function copyWorld(out, W) { out.p.set(W.p); out.q.set(W.q); out.scale = W.scale; }

// ---------------------------------------------------------------- out of the physics
const LET_GO = 0.5; // seconds in which the pose physics left him in melts into the animation, joint by joint
/** Remembers, joint by joint, how far the animation is from the body physics let go of. */
function goLimp(e, a) {
  const W = a.bodyW, A = build(e, V), D = a.limp; a.free = a.lain = 0; let deep = 0; for (let b = 0; b < N; b++) deep = Math.max(deep, -W.p[b * 3 + 1]); a.settle = Math.max(1, 8 / (1 + 40 * deep)); // the deeper he lay in it, the gentler he comes out
  for (let k = 0; k < 3; k++) a.limpHip[k] = W.p[k] - A.p[k];
  for (let b = 0; b < N; b++) {
    if (b) { localOf(W, b, tq, 8); localOf(A, b, tq, 4); } else { qCopy(tq, 8, W.q, 0); qCopy(tq, 4, A.q, 0); }
    qConj(tq, 0, tq, 4); qMul(D, b * 4, tq, 8, tq, 0); qNorm(D, b * 4); if (D[b * 4 + 3] < 0) for (let k = 0; k < 4; k++) D[b * 4 + k] *= -1;
  }
}
/** Lays what is left of that difference over the animated body. A fixed difference cannot flip to the other way round. */
function settle(a, W) {
  if (a.free >= 1) return W;
  const left = 1 - smooth(a.free), P = W.p, Q = W.q, D = a.limp; animated.set(Q);
  for (let i = 0; i < 3; i++) P[i] += a.limpHip[i] * left;
  for (let b = 0; b < N; b++) {
    const o = b * 4, h = Math.acos(Math.min(1, D[o + 3])), k = h < 1e-3 ? left : Math.sin(h * left) / Math.sin(h);
    tq[8] = D[o] * k; tq[9] = D[o + 1] * k; tq[10] = D[o + 2] * k; tq[11] = Math.cos(h * left);
    if (!b) { qMul(Q, 0, tq, 8, animated, 0); continue; }
    qConj(tq, 0, animated, PARENT[b] * 4); qMul(tq, 4, tq, 0, animated, o); qMul(tq, 0, tq, 8, tq, 4);
    qMul(Q, o, Q, PARENT[b] * 4, tq, 0); qNorm(Q, o); place(W, b, W.scale);
  }
  return W;
}
const animated = new Float64Array(N * 4), tw = new Float64Array(8);

// what would sink into the turf first: bone, point at rest seen from it, radius
const SOLID = [[B.hips, -0.075, 0, 0, 0.13], [B.hips, 0.075, 0, 0, 0.13], [B.chest, -0.15, 1.42 - REST[B.chest * 3 + 1], -0.01, 0.14], [B.chest, 0.15, 1.42 - REST[B.chest * 3 + 1], -0.01, 0.14], [B.head, 0, 1.76 - REST[B.head * 3 + 1], 0.02 - REST[B.head * 3 + 2], 0.145]].map((p) => [p[0], p[1] - (p[0] === B.chest ? REST[B.chest * 3] : 0), p[2], p[3], p[4]]);
/**
 * Turns bone b and the n - 1 after it (and the fingers) about b's own joint, up only, until joint k is y above the turf. ease below 1:
 * he has just come out of the physics. A leg turns that far on its way (from: null), an arm goes no deeper than physics left it (from).
 */
function lift(W, b, n, fingers, k, y, ease, from, most = 1.2) {
  const P = W.p, Q = W.q, o = b * 3, c = k * 3, was = from ? from[c + 1] : y; if (ease < 1 && was < y) y = was + (y - was) * ease; const d = y - P[c + 1]; if (d <= 0) return;
  const vx = P[c] - P[o], rise = P[c + 1] - P[o + 1], vz = P[c + 2] - P[o + 2], l = hypot3(vx, rise, vz) || 1, ox = P[o] - P[0], oz = P[o + 2] - P[2], steep = 1 - hypot2(vx, vz) / l, ol = 0.12 * (from ? steep * steep : 1) / (hypot2(ox, oz) || 1), x = vx + ox * ol, z = vz + oz * ol, h = hypot2(x, z) || 1e-6; // the way it points; when that is straight down, away from the body
  const a = Math.min(most, Math.asin(clamp((rise + d) / l, -1, 1)) - Math.asin(clamp(rise / l, -1, 1))) * (from ? 1 : ease); if (a < 1e-3) return; qAxis(tq, 0, -z / h, 0, x / h, a);
  for (let j = 0; j < n + (fingers ? 3 : 0); j++) { const t = j < n ? b + j : fingers + j - n; qMul(tq, 4, tq, 0, Q, t * 4); qCopy(Q, t * 4, tq, 4); if (j) place(W, t, W.scale); }
}
/** A man on the ground, or on his way up from it, lies on the grass and not in it: the trunk is lifted onto it, then elbows and hands, knees and feet. */
function onTurf(e, W) {
  const a = e.anim, P = W.p, s = W.scale; if (a.free >= 1 && e.state !== 'getup' && e.state !== 'down' && e.state !== 'falling') return W;
  const ease = smooth(clamp01(a.lain * a.settle)), was = a.bodyW.p; if (ease === 0) return W; // the first moment is still exactly what physics left
  let up = 0; for (const [b, x, y, z, r] of SOLID) { qRot(tv, 0, W.q, b * 4, x * s, y * s, z * s); up = Math.max(up, r * s - P[b * 3 + 1] - tv[1]); }
  up *= ease; if (up > 0) for (let i = 1; i < P.length; i += 3) P[i] += up;
  for (let i = 0; i < 2; i++) {
    const L = LEG[i], H = ARM[i], c = i ? B.fingersR : B.fingersL; lift(W, L.upper, 4, 0, L.lower, 0.07 * s, ease, null); lift(W, L.lower, 3, 0, L.end, 0.05 * s, ease, null); lift(W, L.end, 2, 0, L.end + 1, BALL_Y * s, ease, null);
    lift(W, H.upper, 3, c, H.lower, 0.055 * s, ease, was); lift(W, H.lower, 2, c, H.end, 0.05 * s, ease, was); lift(W, H.end, 1, c, c + 1, 0.03 * s, ease, was, 0.4);
  }
  return W;
}

const FLING = Math.cos(16 / 60 / 2); // nobody who lies there or gets up turns an arm or a leg faster than 16 radians a second
/** The last word before a tick is drawn. was: how he was drawn a tick ago. When an elbow or a knee has to change sides on the grass, it takes the time a man needs for it. */
export function calm(e, was, W) {
  if (e.body || !e.anim || e.state !== 'down' && e.state !== 'getup') return;
  for (let i = 0; i < 4; i++) {
    const L = i < 2 ? ARM[i] : LEG[i - 2], tail = i < 2 ? (i ? B.fingersR : B.fingersL) : L.end + 1, n = i < 2 ? 3 : 1; let late = false;
    for (let j = 0; j < 3; j++) {
      const b = j === 0 ? L.upper : j === 1 ? L.lower : L.end, o = b * 4, Q = W.q, d = Math.abs(was.q[o] * Q[o] + was.q[o + 1] * Q[o + 1] + was.q[o + 2] * Q[o + 2] + was.q[o + 3] * Q[o + 3]); if (late) place(W, b, W.scale); if (d >= FLING) continue;
      if (j === 2) qCopy(tw, 0, Q, o); const t = Math.acos(FLING) / Math.acos(Math.min(1, d)); qNlerp(Q, o, was.q, o, Q, o, t); late = true;
      if (j === 2) { qConj(tw, 0, tw, 0); qMul(tw, 0, Q, o, tw, 0); for (let m = 0; m < n; m++) { qMul(tw, 4, tw, 0, Q, (tail + m) * 4); qCopy(Q, (tail + m) * 4, tw, 4); } }
    }
    if (late) { for (let m = 0; m < n; m++) place(W, tail + m, W.scale); if (i < 2) { lift(W, L.upper, 3, tail, L.lower, 0.03 * W.scale, 1, was.p, 0.25); lift(W, L.lower, 2, tail, L.end, 0.03 * W.scale, 1, was.p); } }
  }
}

/** The animated pose: world hips, local rotations. Ignores p.body, so physics can use it as the target of the muscles. */
export function evalPose(e, pose) { return poseFromWorld(onTurf(e, settle(e.anim, build(e, V))), pose); }

/** What to draw: every joint in the world. */
export function poseWorld(e, W) {
  if (e.body && e.body.W) { copyWorld(W, e.body.W); return W; }
  return onTurf(e, settle(e.anim, build(e, W)));
}
