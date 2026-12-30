// How cloth lies and how it answers when a man moves. assets/models/folds.jpg holds the folds of a jersey and of a pair of
// pants that a cloth solver draped over the finished figure in several poses (tools/model/folds.py), unrolled around the
// trunk, the sleeve and the leg. This file loads the tiles, works out for every man how much of each pose he is in
// (stance, below) and has the shader functions that unroll in the same three ways and mix the tiles.
import * as THREE from 'three';
import { B } from '../anim/skeleton.js';
import { f, v3 } from './athlete-parts.js';
import { openPicture } from './pictures.js';

const TILE = { cols: 2, stand: 0, bend: 1, turn: 2, reach: 3, legs: 4, stride: 5, sleeve: 6, sleeveUp: 7 }, LAYERS = 8;
// The numbers of tools/model/folds.py. trunk: nominal radius, axis, where the dome of the shoulders begins, its radius, lowest point, height of the tile.
const TRUNK = { r: 0.17, z: -0.005, dome: 1.30, round: 0.26, low: 1.00, tall: 0.68 }, SLEEVE = [-0.05, 0.20], LEG = [-0.10, 0.66], KNEE = 0.10;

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
const part = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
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
  seen(q, O.hips, O.thighL, 0, -1, 0, _v); out[o + 4] = part(Math.atan2(_v[2], -_v[1]), 0.25, 1.40);
  seen(q, O.hips, O.thighR, 0, -1, 0, _v); out[o + 5] = part(Math.atan2(_v[2], -_v[1]), 0.25, 1.40);
  seen(q, O.thighL, O.shinL, 0, -1, 0, _v); out[o + 6] = part(Math.atan2(-_v[2], -_v[1]), 0.38, 1.62);
  seen(q, O.thighR, O.shinR, 0, -1, 0, _v); out[o + 7] = part(Math.atan2(-_v[2], -_v[1]), 0.38, 1.62);
}

/** GLSL. Needs uFolds, ARM0.., LEG0.. and the varyings vWork0 (bend, turn, arms) and vWork1 (hips, knees). */
export const foldPaint = (J) => {
  const sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(...a), norm = (a) => a.map((x) => x / len(a)), add = (a, b) => a.map((x, i) => x + b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const arm = norm(sub(J.arm[1], J.arm[0])), d1 = norm(sub(J.leg[1], J.leg[0])), d2 = norm(sub(J.leg[2], J.leg[1])), n = norm(add(d1, d2)), m = norm(sub(d1, d2)), fore = len(sub(J.leg[1], J.leg[0]));
  return /* glsl */`
// A place on the unrolled cloth, 0..1, and how its metres around and down change from pixel to pixel.
struct Cloth { vec2 at, around, down; };
vec3 foldTile(Cloth c, float layer, float tall) {
  float turn = ${f(1 / (2 * Math.PI * TRUNK.r))};
  return textureGrad(uFolds, vec3(c.at, layer), 0.62 * vec2(c.around.x * turn, c.down.x / tall), 0.62 * vec2(c.around.y * turn, c.down.y / tall)).rgb * 2.0 - 1.0;      // a little sharper than the rule: far away the small versions of a tile are flat
}
// The mixed tile bends the light (o.slope) and closes the hollows (o.open).
void lay(inout Paint o, Cloth c, vec3 t, float strength) {
  vec2 s = t.xy / sqrt(max(1.0 - dot(t.xy, t.xy), 0.12)); float far = 1.0 + 1.1 * smoothstep(0.0025, 0.0130, length(c.down));      // from the stands only the big folds are left, and they must still show
  o.slope += strength * far * (s.x * c.around + s.y * c.down);
  o.open *= max(1.0 - (0.5 - 0.5 * t.z) * min(strength, 1.0) * (0.75 + 0.25 * far), 0.42);      // ... but a hollow must not turn into a stain
}
Cloth trunkCloth(vec3 p) {
  Cloth c; vec2 q = vec2(p.x, p.z - ${f(TRUNK.z)}); float rr = max(dot(q, q), 1e-4), r = sqrt(rr), up = p.y - ${f(TRUNK.dome)};
  vec2 X = vec2(dFdx(p.x), dFdy(p.x)), Y = vec2(dFdx(p.y), dFdy(p.y)), Z = vec2(dFdx(p.z), dFdy(p.z));
  c.around = ${f(TRUNK.r)} * (q.y * X - q.x * Z) / rr;
  c.down = up > 0.0 ? ${f(TRUNK.round)} * (r * Y - up * (q.x * X + q.y * Z) / r) / (rr + up * up) : Y;
  c.at = vec2(atan(q.x, q.y) * ${f(1 / (2 * Math.PI))} + 0.5, ((up > 0.0 ? ${f(TRUNK.dome)} + ${f(TRUNK.round)} * atan(up, r) : p.y) - ${f(TRUNK.low)}) / ${f(TRUNK.tall)});
  return c;
}
Cloth wrapped(float across, float out_, float along, float start, float tall) {
  Cloth c; float a = max(across * across + out_ * out_, 1.2e-3);      // near the axis the tile would shrink to a point
  c.around = ${f(TRUNK.r)} * (out_ * vec2(dFdx(across), dFdy(across)) - across * vec2(dFdx(out_), dFdy(out_))) / a;
  c.down = vec2(dFdx(along), dFdy(along)); c.at = vec2(atan(across, out_) * ${f(1 / (2 * Math.PI))} + 0.5, (along - start) / tall);
  return c;
}
void jerseyFolds(inout Paint o, vec3 p, float strength) {
  vec3 q0 = vec3(abs(p.x), p.yz), q = q0 - ARM0; float along = dot(q, ${v3(arm)}), ribs = dot(q, ${v3([arm[1], -arm[0], 0])});
  float up = p.x > 0.0 ? vWork0.z : vWork0.w, cap = smoothstep(0.020, 0.055, along) * smoothstep(0.100, 0.070, ribs) * step(0.16, q0.x);
  if (cap < 0.995) {
    Cloth c = trunkCloth(p); float bend = vWork0.x, turn = abs(vWork0.y), reach = up * smoothstep(0.02, 0.10, q0.x), rest = max(0.15, 1.0 - bend - turn - reach), all_ = 1.0 / (rest + bend + turn + reach);
    vec3 t = foldTile(c, ${f(TILE.stand)}, ${f(TRUNK.tall)}) * rest;
    if (bend > 0.02) t += foldTile(c, ${f(TILE.bend)}, ${f(TRUNK.tall)}) * bend;
    if (turn > 0.02) { Cloth k = c; float s = sign(vWork0.y); k.at.x = 0.5 + s * (c.at.x - 0.5); t += foldTile(k, ${f(TILE.turn)}, ${f(TRUNK.tall)}) * vec3(s, 1.0, 1.0) * turn; }
    if (reach > 0.02) t += foldTile(c, ${f(TILE.reach)}, ${f(TRUNK.tall)}) * reach;
    lay(o, c, t * all_, strength * (1.0 - cap));
  }
  if (cap > 0.005) {
    vec3 r = q - along * ${v3(arm)}; Cloth c = wrapped(r.z, -ribs, along, ${f(SLEEVE[0])}, ${f(SLEEVE[1])});
    lay(o, c, mix(foldTile(c, ${f(TILE.sleeve)}, ${f(SLEEVE[1])}), foldTile(c, ${f(TILE.sleeveUp)}, ${f(SLEEVE[1])}), up), 0.66 * strength * cap * smoothstep(0.018, 0.050, length(vec2(r.z, ribs))) * smoothstep(0.99, 0.93, c.at.y));      // a sleeve is tight on the pad, in the armpit it is pressed flat; past the end of a tile its last row would be smeared
  }
}
void pantsFolds(inout Paint o, vec3 p, float strength) {
  vec3 q = vec3(abs(p.x), p.yz) - LEG1; float along = dot(q, ${v3(n)}), k = clamp(along / ${f(KNEE)}, -1.0, 1.0), u = ${f(fore)} + along * ${f(dot(d1, n))} - dot(q, ${v3(m)}) * ${f(dot(d1, m))} * k;
  vec3 d = normalize(mix(${v3(d1)}, ${v3(d2)}, 0.5 + 0.5 * k)), r = q - dot(q, d) * d;
  Cloth c = wrapped(r.z - 0.10 * r.x, r.x + 0.10 * r.z, u, ${f(LEG[0])}, ${f(LEG[1])});
  float left = step(0.0, p.x), bent = mix(mix(vWork1.y, vWork1.x, left), mix(vWork1.w, vWork1.z, left), smoothstep(0.17, 0.33, u));
  vec3 t = foldTile(c, ${f(TILE.legs)}, ${f(LEG[1])}); if (bent > 0.02) t = mix(t, foldTile(c, ${f(TILE.stride)}, ${f(LEG[1])}), bent);
  lay(o, c, t, strength * smoothstep(0.995, 0.965, c.at.y));
}
`;
};
