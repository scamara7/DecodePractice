// Moves captured motion from a source skeleton onto ours.
//
// Both skeletons rest in a T-pose with identity rotations, so a source bone's world rotation IS its
// change from its own T-pose. Limbs that rest at a different angle (CMU legs are splayed 20 degrees)
// get a fixed correction that lines the two bones up first. Feet are calibrated from the capture
// itself: whatever angle a foot has while it stands still on the floor becomes our flat foot.
import { N, B, REST, OFFSET, PARENT, makePose, makeWorldPose, fk } from '../../src/anim/skeleton.js';
import { qMul, qRot, qConj, qNorm, qFromTo, qNlerp, qAxis } from '../../src/core/math.js';
import { sourceFk } from './glb.mjs';

const CMU = {
  hips: 'root', spine1: 'lowerback', spine2: 'upperback', chest: 'thorax', neck: 'upperneck', head: 'head',
  clavicleL: 'lclavicle', upperArmL: 'lhumerus', forearmL: 'lradius', handL: 'lhand',
  clavicleR: 'rclavicle', upperArmR: 'rhumerus', forearmR: 'rradius', handR: 'rhand',
  thighL: 'lfemur', shinL: 'ltibia', footL: 'lfoot', toeL: 'ltoes',
  thighR: 'rfemur', shinR: 'rtibia', footR: 'rfoot', toeR: 'rtoes',
};
const STYLE = {
  hips: 'Hips', spine1: 'Chest', spine2: 'Chest2', chest: 'Chest4', neck: 'Neck', head: 'Head',
  clavicleL: 'LeftCollar', upperArmL: 'LeftShoulder', forearmL: 'LeftElbow', handL: 'LeftWrist',
  clavicleR: 'RightCollar', upperArmR: 'RightShoulder', forearmR: 'RightElbow', handR: 'RightWrist',
  thighL: 'LeftHip', shinL: 'LeftKnee', footL: 'LeftAnkle', toeL: 'LeftToe',
  thighR: 'RightHip', shinR: 'RightKnee', footR: 'RightAnkle', toeR: 'RightToe',
};
export const MAPS = { cmu: CMU, style: STYLE };

const dir = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const LIMBS = [['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['shinR', 'footR'],
  ['upperArmL', 'forearmL'], ['forearmL', 'handL'], ['upperArmR', 'forearmR'], ['forearmR', 'handR']];

/** Median of a list (list is reordered). */
const median = (a) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };

/**
 * Returns { frames, fps, root: Float32Array(frames*3) hips position, q: Float32Array(frames*N*4) pose rotations }.
 * options.foot: { L:[pitch, roll], R:[...] , ankle } overrides the measured foot calibration.
 */
export function retarget(src, lib, options = {}) {
  const map = MAPS[lib];
  const index = Object.fromEntries(src.names.map((n, i) => [n, i]));
  const from = new Int32Array(N).fill(-1);
  for (const [ours, theirs] of Object.entries(map)) from[B[ours]] = index[theirs];

  const align = new Float64Array(N * 4);
  for (let i = 0; i < N; i++) align[i * 4 + 3] = 1;
  for (const [bone, child] of LIMBS) {
    const o = B[child] * 3;
    const a = dir(OFFSET[o], OFFSET[o + 1], OFFSET[o + 2]);
    // The source may put several joints between two of ours: sum the offsets on the way.
    let x = 0, y = 0, z = 0;
    for (let j = from[B[child]]; j !== from[B[bone]]; j = src.parent[j]) { x += src.offset[j * 3]; y += src.offset[j * 3 + 1]; z += src.offset[j * 3 + 2]; }
    const b = dir(x, y, z);
    qFromTo(align, B[bone] * 4, a[0], a[1], a[2], b[0], b[1], b[2]);
  }

  const { frames, fps } = src;
  const SQ = new Float64Array(src.n * 4), SP = new Float64Array(src.n * 3);
  const allQ = new Float64Array(frames * src.n * 4), allP = new Float64Array(frames * src.n * 3);
  for (let f = 0; f < frames; f++) {
    sourceFk(src, f, SQ, SP);
    allQ.set(SQ, f * src.n * 4); allP.set(SP, f * src.n * 3);
  }
  const P = (f, j, k) => allP[(f * src.n + j) * 3 + k];

  const cal = options.foot || calibrateFeet(src, allQ, allP, from, fps);
  for (const [side, s] of [['L', cal.L], ['R', cal.R]]) {
    // Undo the pitch and roll the source foot shows when it stands flat.
    const a = new Float64Array(8);
    qAxis(a, 0, 0, 0, 1, s[1]); qAxis(a, 4, 1, 0, 0, s[0]);
    const flat = new Float64Array(4); qMul(flat, 0, a, 4, a, 0);
    qConj(align, B[`foot${side}`] * 4, flat, 0);
    qConj(align, B[`toe${side}`] * 4, flat, 0);
  }

  const len = (a, b) => { let s = 0; for (let j = b; j !== a; j = src.parent[j]) s += Math.hypot(src.offset[j * 3], src.offset[j * 3 + 1], src.offset[j * 3 + 2]); return s; };
  const srcLeg = (len(from[B.thighL], from[B.footL]) + len(from[B.thighR], from[B.footR])) / 2;
  const ourLeg = Math.hypot(...OFFSET.subarray(B.shinL * 3, B.shinL * 3 + 3)) + Math.hypot(...OFFSET.subarray(B.footL * 3, B.footL * 3 + 3));
  const scale = ourLeg / srcLeg;
  const ankleY = REST[B.footL * 3 + 1];

  const root = new Float32Array(frames * 3), q = new Float32Array(frames * N * 4);
  const W = makeWorldPose(), pose = makePose(), t = new Float64Array(12);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) {
      if (from[i] < 0) continue;
      qMul(W.q, i * 4, allQ, (f * src.n + from[i]) * 4, align, i * 4);
      qNorm(W.q, i * 4);
    }
    // The neck has two joints in CMU and one here: meet half way between chest and upper neck.
    if (lib === 'cmu') { qNlerp(t, 0, W.q, B.chest * 4, W.q, B.neck * 4, 0.75); for (let k = 0; k < 4; k++) W.q[B.neck * 4 + k] = t[k]; }
    for (const s of ['L', 'R']) shareForearmTwist(W.q, s, t);
    for (const s of ['L', 'R']) for (const b of ['fingers', 'fingers2', 'thumb']) for (let k = 0; k < 4; k++) W.q[B[b + s] * 4 + k] = W.q[B[`hand${s}`] * 4 + k];

    pose.q.set(W.q.subarray(0, 4), 0);
    for (let i = 1; i < N; i++) { qConj(t, 0, W.q, PARENT[i] * 4); qMul(pose.q, i * 4, t, 0, W.q, i * 4); qNorm(pose.q, i * 4); }
    // Put the middle of our hip joints where the scaled source has it.
    const l = from[B.thighL], r = from[B.thighR];
    qRot(t, 0, pose.q, 0, 0, OFFSET[B.thighL * 3 + 1], OFFSET[B.thighL * 3 + 2]);
    root[f * 3] = scale * (P(f, l, 0) + P(f, r, 0)) / 2 - t[0];
    root[f * 3 + 1] = scale * ((P(f, l, 1) + P(f, r, 1)) / 2 - cal.ankle) + ankleY - t[1];
    root[f * 3 + 2] = scale * (P(f, l, 2) + P(f, r, 2)) / 2 - t[2];
    q.set(pose.q, f * N * 4);
  }
  return { frames, fps, root, q, scale, cal };
}

/** Half of the pronation belongs in the forearm bone, or the wrist wrings like a towel. */
function shareForearmTwist(q, side, t) {
  const fo = B[`forearm${side}`] * 4, h = B[`hand${side}`] * 4;
  qConj(t, 0, q, fo); qMul(t, 4, t, 0, q, h);
  // Twist about the bone axis (x for arms).
  const half = Math.atan2(t[4], t[7]) * 0.5;
  const w = half > Math.PI / 2 ? half - Math.PI : half < -Math.PI / 2 ? half + Math.PI : half;
  qAxis(t, 8, 1, 0, 0, w);
  qMul(t, 0, q, fo, t, 8);
  for (let k = 0; k < 4; k++) q[fo + k] = t[k];
}

/** Pitch and roll of each foot, and the ankle height, while it stands still on the floor. */
function calibrateFeet(src, allQ, allP, from, fps) {
  const out = { ankle: 0 };
  const ankles = [];
  for (const side of ['L', 'R']) {
    const foot = from[B[`foot${side}`]], toe = from[B[`toe${side}`]];
    const pitch = [], roll = [], rows = [];
    const v = new Float64Array(6);
    for (let f = 2; f < src.frames - 2; f++) {
      const at = (g, j, k) => allP[(g * src.n + j) * 3 + k];
      const speed = (j) => Math.hypot(at(f + 2, j, 0) - at(f - 2, j, 0), at(f + 2, j, 1) - at(f - 2, j, 1), at(f + 2, j, 2) - at(f - 2, j, 2)) * fps / 4;
      const s = Math.max(speed(foot), speed(toe));
      const q = allQ, o = (f * src.n + foot) * 4;
      qRot(v, 0, q, o, 0, 0, 1); qRot(v, 3, q, o, 1, 0, 0);
      rows.push({ s, y: at(f, foot, 1), pitch: Math.asin(Math.max(-1, Math.min(1, -v[1]))), roll: Math.asin(Math.max(-1, Math.min(1, v[4]))) });
    }
    // Slow frames first; a run may only have a handful, so take the slowest tenth if need be.
    rows.sort((a, b) => a.s - b.s);
    let still = rows.filter((r) => r.s < 0.25);
    if (still.length < 6) still = rows.slice(0, Math.max(6, Math.floor(rows.length * 0.08)));
    const low = median(still.map((r) => r.y));
    still = still.filter((r) => r.y < low + 0.03);
    for (const r of still) { pitch.push(r.pitch); roll.push(r.roll); ankles.push(r.y); }
    out[side] = [median(pitch), median(roll)];
  }
  out.ankle = median(ankles);
  return out;
}

/** Forward kinematics of one frame of a clip. */
export function clipFk(clip, f, W, scale = 1) {
  const pose = { root: clip.root.subarray(f * 3, f * 3 + 3), q: clip.q.subarray(f * N * 4, (f + 1) * N * 4) };
  return fk(pose, scale, W);
}
