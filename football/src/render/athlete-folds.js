// How cloth lies and how it answers when a man moves. assets/models/folds.jpg holds the folds of a jersey and of a pair of
// pants that a cloth solver draped over the finished figure in several poses (tools/model/folds.py), unrolled around the
// trunk, the sleeve and the leg. This file loads the tiles, works out for every man how much of each pose he is in
// (stance, below) and gives the measures by which athlete-cloth.js unrolls in the same three ways and mixes the tiles.
import * as THREE from 'three';
import { B } from '../anim/skeleton.js';
import { openPicture } from './pictures.js';

export const TILE = { cols: 2, stand: 0, bend: 1, turn: 2, reach: 3, legs: 4, stride: 5, sleeve: 6, sleeveUp: 7 }, LAYERS = 8;
// The numbers of tools/model/folds.py. trunk: nominal radius, axis, where the dome of the shoulders begins, its radius, lowest point, height of the tile.
export const TRUNK = { r: 0.17, z: -0.005, dome: 1.30, round: 0.26, low: 1.00, tall: 0.68 }, SLEEVE = [-0.05, 0.20];
export const LEG = [-0.10, 0.66];

/** The tiles as one texture with a layer for each: every tile wraps around the body and has its own small versions. Half the size at the start and on phones. */
export async function loadFolds(renderer, base, size = '') {
  const { image } = await openPicture(new URL(`folds${size}.jpg`, base)), w = image.width / TILE.cols, h = image.height / LAYERS * TILE.cols, t = new THREE.DataArrayTexture(null, w, h, LAYERS);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.source.dataReady = false; t.needsUpdate = true;
  renderer.initTexture(t);                                    // room for all of them, then one after the other
  const sheet = new THREE.Texture(image), from = new THREE.Box2(), to = new THREE.Vector3(); sheet.flipY = false;
  for (let i = 0; i < LAYERS; i++) { from.min.set(i % TILE.cols * w, Math.floor(i / TILE.cols) * h); from.max.set(from.min.x + w, from.min.y + h); t.generateMipmaps = i === LAYERS - 1; renderer.copyTextureToTexture(sheet, t, from, to.set(0, 0, i)); }
  image.close?.(); return t;
}

/** Numbers per man: bend and turn of the trunk, left and right arm raised, left and right hip bent, left and right knee bent. */
export const STANCE = 8;
const part = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a))), far = (x, a, b) => Math.max(0, Math.min(2.15, (x < -1.6 ? x + 2 * Math.PI : x) - a) / (b - a));      // a hip bends further than the tile was draped: the crouch goes on, see aSquat
/** v turned by conj(a) * b, for a unit vector along one axis: component k of the result. a, b: offsets of world rotations in q. */
function seen(q, a, b, vx, vy, vz, out) {
  let x = q[b], y = q[b + 1], z = q[b + 2], w = q[b + 3], tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  const X = vx + w * tx + y * tz - z * ty, Y = vy + w * ty + z * tx - x * tz, Z = vz + w * tz + x * ty - y * tx;
  x = -q[a]; y = -q[a + 1]; z = -q[a + 2]; w = q[a + 3]; tx = 2 * (y * Z - z * Y); ty = 2 * (z * X - x * Z); tz = 2 * (x * Y - y * X);
  out[0] = X + w * tx + y * tz - z * ty; out[1] = Y + w * ty + z * tx - x * tz; out[2] = Z + w * tz + x * ty - y * tx;
}
const _v = [0, 0, 0], O = Object.fromEntries(Object.entries(B).map(([k, i]) => [k, i * 4]));
/** Writes STANCE numbers for a world pose W into out at o. The ranges run from the modelling pose to the pose a tile was draped in. */
export function stance(W, out, o) {
  const q = W.q;
  seen(q, O.hips, O.chest, 0, 1, 0, _v); out[o] = part(Math.atan2(_v[2], _v[1]), 0.06, 0.90);
  seen(q, O.hips, O.chest, 0, 0, 1, _v); out[o + 1] = Math.max(-1, Math.min(1, Math.atan2(_v[0], _v[2]) / 0.62));
  seen(q, O.chest, O.upperArmL, 1, 0, 0, _v); out[o + 2] = part(Math.asin(Math.max(-1, Math.min(1, _v[1]))), -0.80, 0.95);
  seen(q, O.chest, O.upperArmR, -1, 0, 0, _v); out[o + 3] = part(Math.asin(Math.max(-1, Math.min(1, _v[1]))), -0.80, 0.95);
  seen(q, O.hips, O.thighL, 0, -1, 0, _v); out[o + 4] = far(Math.atan2(_v[2], -_v[1]), 0.25, 1.40);
  seen(q, O.hips, O.thighR, 0, -1, 0, _v); out[o + 5] = far(Math.atan2(_v[2], -_v[1]), 0.25, 1.40);
  seen(q, O.thighL, O.shinL, 0, -1, 0, _v); out[o + 6] = part(Math.atan2(-_v[2], -_v[1]), 0.38, 1.62);
  seen(q, O.thighR, O.shinR, 0, -1, 0, _v); out[o + 7] = part(Math.atan2(-_v[2], -_v[1]), 0.38, 1.62);
}

const sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(...a), norm = (a) => a.map((x) => x / len(a)), add = (a, b) => a.map((x, i) => x + b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
/** Directions of the bones in the modelling pose: upper arm; the two of the leg, the middle one n and what is left m, how much of the thigh goes along either, its length. */
export function limbLines(J) {
  const arm = norm(sub(J.arm[1], J.arm[0])), d1 = norm(sub(J.leg[1], J.leg[0])), d2 = norm(sub(J.leg[2], J.leg[1])), n = norm(add(d1, d2)), m = norm(sub(d1, d2)); return { arm, d1, d2, n, m, dn: dot(d1, n), dm: dot(d1, m), fore: len(sub(J.leg[1], J.leg[0])) };
}
