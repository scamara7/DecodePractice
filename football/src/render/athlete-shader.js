// The athlete material: a MeshStandardMaterial whose vertex shader moves the body with the bone texture and whose
// fragment shader paints the uniform. Paint is computed from where a point sits on the undeformed body, so stripes,
// numerals and seams are sharp at any resolution and never swim, and there is no texture per team.
import * as THREE from 'three';
import { SLOT, PARTS } from './athlete-look.js';
import { f, v3, WHERE, PAINTERS, FEW, pick } from './athlete-parts.js';
import { clothPaint } from './athlete-cloth.js';
import { foldPaint } from './athlete-folds.js';
import { TEXELS } from './athlete-rig.js';
import { looseCloth } from './athlete-mesh.js';
import { headPaint, HAND } from './athlete-head.js';

/** Skinning, body type and part switches. shadow: what only throws a shadow needs neither a face nor folds nor fingers, and is drawn several times. */
const vertexHead = (paint, header, shadow = false) => /* glsl */`
attribute vec4 aBones, aWeights, aPaint, aLean, aHeavy;
attribute vec2 aWho;       // row of this person, how far he lets the light through 0..1
uniform highp sampler2D uBones, uLook, uHeads;
vec3 athNormal, athPosition, athBind, athTurn; float athSky = -1.0;      // athSky: open sky when it differs from the file
// How far the belly stands out at height y of the trunk
float bellyAt(float y) { return smoothstep(0.92, 1.09, y) * (1.0 - smoothstep(1.15, 1.40, y)); }
// Pushes p away from the line a-b by a share of its distance; keep = 0..1 fades it in and out along the line
vec3 thicken(vec3 p, vec3 a, vec3 b, float k) { vec3 d = b - a; vec3 r = p - (a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); return p + r * k; }
// A man's own build and face on top of the three body types, worked out on the undeformed body
void grow(inout vec3 p, inout vec3 n, int who, int part) {
  vec4 b = texelFetch(uLook, ivec2(${SLOT.build}, who), 0);
  float side = p.x < 0.0 ? -1.0 : 1.0; vec3 q = vec3(abs(p.x), p.yz);
  const vec3 A0 = ${v3(header.joints.arm[0])}, A1 = ${v3(header.joints.arm[1])}, A2 = ${v3(header.joints.arm[2])}, L0 = ${v3(header.joints.leg[0])}, L1 = ${v3(header.joints.leg[1])}, L2 = ${v3(header.joints.leg[2])};
  bool scalp = part == ${paint.HAIR}, head = scalp || part == ${paint.SKIN} && aPaint.y < -5000.0, trunk = part == ${paint.JERSEY} || part == ${paint.PANTS} || part == ${paint.BELT} || part == ${paint.SHIRT} || part == ${paint.SLACKS} || part == ${paint.TOWEL};
  if (trunk) {
    float inside = 1.0 - smoothstep(0.215, 0.27, q.x - max(1.12 - q.y, 0.0) * 0.6), front = smoothstep(-0.10, 0.07, p.z), g = bellyAt(p.y) * inside * b.x;
    vec2 d = normalize(vec2(p.x * 0.85, p.z + 0.045)); float far = mix(0.010, 0.040, front);
    float e = (bellyAt(p.y + 0.02) - bellyAt(p.y - 0.02)) * 25.0 * inside * b.x * far;
    p.xz += d * g * far; n = normalize(n - vec3(0.0, e, 0.0) * length(n.xz));
    float hip = smoothstep(0.78, 0.92, p.y) * (1.0 - smoothstep(0.96, 1.06, p.y));
    p.z -= hip * smoothstep(0.03, -0.08, p.z) * 0.010 * b.y; p.x += side * hip * smoothstep(0.08, 0.17, q.x) * 0.010 * b.y;
  }
  q = vec3(abs(p.x), p.yz);
  if (part == ${paint.PANTS} || part == ${paint.SLACKS} || part == ${paint.SOCK}) {
    vec3 t = q.y > L1.y ? thicken(q, L0, L1, 0.06 * b.y * (1.0 - smoothstep(0.80, 0.95, q.y)) * mix(0.5, 1.0, smoothstep(L1.y, L1.y + 0.16, q.y))) : thicken(q, L1, L2, b.y * 0.08 * smoothstep(0.16, 0.30, q.y) * mix(0.5, 1.0, smoothstep(L1.y, L1.y - 0.12, q.y)));
    p = vec3(side * t.x, t.yz);
  } else if (part == ${paint.JERSEY} && q.x > 0.19) {
    float along = dot(q - A0, normalize(A1 - A0)); vec3 t = thicken(q, A0, A1, 0.05 * b.y * smoothstep(0.03, 0.11, along)); p = vec3(side * t.x, t.yz);
  } else if (part == ${paint.SKIN} && !head) {
    float fore = dot(q - A1, normalize(A2 - A1)); vec3 t = fore < 0.0 ? thicken(q, A0, A1, 0.07 * b.y) : thicken(q, A1, A2, 0.08 * b.y * (1.0 - smoothstep(0.05, 0.21, fore)));
    p = vec3(side * t.x, t.yz);
  } else if (head || part == ${paint.EYE}) {
    // his own skull, nose, jaw and lips: see heads.webp in tools/model/face.py
    int man = int(texelFetch(uLook, ivec2(${SLOT.head}, who), 0).x + 0.5) * 2, k = head ? int(aPaint.z + 0.5) : p.x > 0.0 ? 0 : 1; bool shod = (int(texelFetch(uLook, ivec2(${SLOT.figure}, who), 0).z + 0.5) & ${PARTS.helmet}) != 0;
    vec3 d = (texelFetch(uHeads, ivec2(k, man), 0).rgb * 255.0 - 128.0) * ${f(0.032 / 127)};
    if (shod && head) d *= 1.0 - 0.6 * smoothstep(1.692, 1.672, p.y) * smoothstep(0.06, 0.09, p.z);         // the cup of the strap holds the chin
    bool cap = (int(texelFetch(uLook, ivec2(${SLOT.figure}, who), 0).z + 0.5) & ${PARTS.cap}) != 0; float under = cap && head ? smoothstep(1.785, 1.805, p.y + 0.10 * (p.z - 0.12)) : 0.0;
    p += d * (1.0 - under) - normalize(vec3(p.x, p.y - 1.76, p.z)) * 0.005 * under; ${shadow ? 'return;' : 'if (!head) return;'}      // one cap fits every skull
    n = normalize(texelFetch(uHeads, ivec2(k, man + 1), 0).rgb * 255.0 - 128.0); if (!shod) athSky = texelFetch(uHeads, ivec2(k, 24), 0).r;
    vec4 f = texelFetch(uLook, ivec2(${SLOT.face}, who), 0) * 0.5;
    float y = p.y, neck = smoothstep(1.47, 1.56, y) * (1.0 - smoothstep(1.64, 1.70, y)) * (1.0 - smoothstep(0.045, 0.075, p.z) * smoothstep(1.60, 1.635, y));
    p.xz += (p.xz - vec2(0.0, -0.012)) * vec2(0.26, 0.14) * b.z * neck;
    float face = smoothstep(-0.01, 0.05, p.z);
    p.x *= 1.0 + 0.085 * f.x * smoothstep(1.625, 1.66, y) * (1.0 - smoothstep(1.695, 1.745, y)) + 0.055 * f.w * smoothstep(1.67, 1.705, y) * (1.0 - smoothstep(1.735, 1.77, y)) * face;
    float nose = smoothstep(0.034, 0.010, q.x) * smoothstep(1.693, 1.708, y) * (1.0 - smoothstep(1.742, 1.762, y)) * smoothstep(0.075, 0.100, p.z);
    p.x *= 1.0 + 0.30 * f.y * nose; p.z += (0.004 - 0.0045 * f.y) * nose;
    float chin = smoothstep(1.682, 1.655, y) * smoothstep(0.035, 0.075, p.z);
    p.z += 0.0055 * f.z * chin; p.y -= 0.0060 * (f.z + 0.4 * f.w) * chin;
    p.y += (0.0022 + 0.0008 * f.w) * smoothstep(0.010, 0.026, q.x) * (1.0 - smoothstep(0.030, 0.046, q.x)) * smoothstep(1.680, 1.692, y) * (1.0 - smoothstep(1.697, 1.712, y)) * smoothstep(0.05, 0.08, p.z);      // the scans pull their mouths down
    p.z += 0.0035 * f.z * smoothstep(1.752, 1.766, y) * (1.0 - smoothstep(1.775, 1.795, y)) * smoothstep(0.07, 0.10, p.z);      // brow
    if ((int(texelFetch(uLook, ivec2(${SLOT.figure}, who), 0).z + 0.5) & ${PARTS.helmet | PARTS.cap}) == 0 && b.w > 0.0) {
      float line = mix(1.700, 1.836, smoothstep(-0.03, 0.095, athBind.z)), hair = smoothstep(line, line + 0.012 + b.w * 1.4, athBind.y) * (1.0 - smoothstep(0.074, 0.080, q.x) * (1.0 - smoothstep(1.785, 1.80, athBind.y)));
      float t = aPaint.y * 1e-4; p += normalize(vec3(p.x, (y - 1.76) * 1.05, p.z - 0.005)) * (scalp ? hair * b.w * mix(0.50, 1.15, t) + 0.0012 * t : hair * b.w * 0.55);      // the layers of the hair stand on what the head keeps of it
    }
  }
}
${shadow ? '' : looseCloth(paint) + HAND + `
// The skeleton bends all fingers alike and in two places. A hand at rest closes from the little finger on, and every finger bends at its last joint too.
void relax(inout vec3 p, inout vec3 n, int who) {
  float side = p.x < 0.0 ? -1.0 : 1.0; vec3 h = (vec3(abs(p.x), p.yz) - WRIST) * HAND_AXES; float t = clamp((h.x - 0.09) / 0.08, 0.0, 1.0); if (h.x < 0.096 || h.z > 0.066) return;
  float ring = step(mix(-0.021, -0.036, t), h.z), middle = step(mix(0.0005, -0.007, t), h.z), index = step(mix(0.0267, 0.0337, t), h.z);
  vec4 a = mix(vec4(0.1023, 0.1161, -0.0190, -0.0250), mix(vec4(0.1238, 0.1440, -0.0180, -0.0260), mix(vec4(0.1333, 0.1578, -0.0215, -0.0310), vec4(0.1227, 0.1430, -0.0220, -0.0310), index), middle), ring);      // both joints: along and up
  int hand = (side > 0.0 ? ${header.bones.indexOf('handL')} : ${header.bones.indexOf('handR')}) * 3, far = (side > 0.0 ? ${header.bones.indexOf('fingers2L')} : ${header.bones.indexOf('fingers2R')}) * 3; vec3 ax = HAND_AXES[0] * vec3(side, 1.0, 1.0), ay = HAND_AXES[1] * vec3(side, 1.0, 1.0); float closed = 0.0;
  for (int i = 0; i < 3; i++) closed -= dot(texelFetch(uBones, ivec2(far + i, who), 0).xyz, ax) * dot(texelFetch(uBones, ivec2(hand + i, who), 0).xyz, ay);
  float own = fract(texelFetch(uLook, ivec2(${SLOT.extra}, who), 0).y * 37.0 + side * 0.21), k = (0.50 - 0.13 * (ring + middle + index) + 0.16 * (own - 0.5)) * (1.0 - smoothstep(0.02, 0.45, closed));      // a hand around the ball needs no help
  vec3 m = vec3(n.x * side, n.yz) * HAND_AXES;
  for (int j = 1; j >= 0; j--) {
    float w = (j == 1 ? 0.75 : 1.0) * k * smoothstep(-0.006, 0.006, h.x - a[j]), c = cos(w), s = sin(w); vec2 o = vec2(a[j], a[j + 2]), q = h.xy - o; h.xy = o + vec2(q.x * c + q.y * s, q.y * c - q.x * s); m.xy = vec2(m.x * c + m.y * s, m.y * c - m.x * s);
  }
  p = HAND_AXES * h + WRIST; p.x *= side; n = HAND_AXES * m; n.x *= side;
}
// The strap of a helmet nobody plays in: undone on the left, it hangs from the right ear. Unrolled around the cup first, then dropped.
vec3 swing(vec3 v, vec3 a, float w) { return v * cos(w) + cross(a, v) * sin(w) + a * dot(a, v) * (1.0 - cos(w)); }
void unbutton(inout vec3 p, inout vec3 n) {
  const vec3 CUP = vec3(0.034, 1.660, 0.136), EAR = vec3(-0.090, 1.674, 0.102), UP = vec3(0.0, 1.0, 0.0), DROP = vec3(-0.306, 0.0, 0.952);
  float w = -1.75 * smoothstep(-0.004, 0.012, p.x - CUP.x); p = CUP + swing(p - CUP, UP, w); n = swing(n, UP, w);
  w = 1.35 * smoothstep(-0.012, 0.016, p.x - EAR.x + 0.4 * (p.z - EAR.z)); p = EAR + swing(p - EAR, DROP, -w); n = swing(n, DROP, -w);
}
`}
void athlete() {
  int who = int(aWho.x + 0.5);
  vec4 figure = texelFetch(uLook, ivec2(${SLOT.figure}, who), 0);
  int part = int(aPaint.x + 0.5), on = int(figure.z + 0.5);
  bool hidden = ((part == ${paint.SHELL} || part == ${paint.MASK} || part == ${paint.STRAP}) && (on & ${PARTS.helmet}) == 0)
    || (part == ${paint.VISOR} && (on & ${PARTS.visor}) == 0) || (part == ${paint.TOWEL} && (on & ${PARTS.towel}) == 0) || (part == ${paint.CAP} && (on & ${PARTS.cap}) == 0) || (part == ${paint.HEADSET} && (on & ${PARTS.headset}) == 0) || (part == ${paint.LOCKS} && aPaint.z > 9000.0 && (on & ${PARTS.helmet | PARTS.cap}) != 0) || (part == ${paint.BELT} && aPaint.y > 5000.0 && figure.w > 0.5)
    || (part == ${paint.MASK} && (int(aPaint.y * 0.01 + 0.5) & int(texelFetch(uLook, ivec2(${SLOT.head}, who), 0).y + 0.5)) == 0);      // wires of other cages
  athBind = position.xyz * ${f(header.reach)} + vec3(${header.centre.map(f).join(', ')});
  vec3 p = athBind + (aLean.xyz * figure.x + aHeavy.xyz * figure.y) * ${f(header.morph)}, n = normal;
  if (figure.w > 0.5 || part != ${paint.SHELL}) grow(p, n, who, part);
  ${shadow ? '' : `if (part == ${paint.STRAP} && (on & ${PARTS.open}) != 0) unbutton(p, n);`}
  if (part == ${paint.SHELL} || part == ${paint.MASK} || part == ${paint.STRAP} || part == ${paint.VISOR}) { const vec3 CHIN = vec3(0.0, 1.700, 0.085), SIZE = vec3(1.095, 1.075, 1.12); p = CHIN + (p - CHIN) * SIZE; n /= SIZE; }      // a real helmet is 26 centimetres wide and 31 long: it grows away from the chin, the paint stays where it is
  ${shadow ? '' : `loose(p, n, who, part); athTurn = n; if (part == ${paint.SKIN} && aPaint.y > -5000.0) relax(p, n, who);`}
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float w = aWeights[i];
    if (w > 0.0) {
      int b = int(aBones[i] + 0.5) * 3;
      r0 += texelFetch(uBones, ivec2(b, who), 0) * w; r1 += texelFetch(uBones, ivec2(b + 1, who), 0) * w; r2 += texelFetch(uBones, ivec2(b + 2, who), 0) * w;
    }
  }
  vec4 q = vec4(p, 1.0);
  athPosition = hidden ? vec3(0.0, -1000.0, 0.0) : vec3(dot(r0, q), dot(r1, q), dot(r2, q));
  athNormal = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
}
`;

// The same at all corners of a triangle, and still not "flat": with flat ones the browsers on Macs, iPhones and Windows take
// every draw call apart (they rewrite the index list or add a geometry shader), which costs more than everything else here.
const VARY = { vBind: 'vec3', vBindNormal: 'vec3', vPaint: 'vec4', vWho: 'vec2', vWork0: 'vec4', vWork1: 'vec4' };
// vPaint: two painting coordinates, open sky 0..1, inside of the garment 0..1; vWho: part, person (and how far he lets the light through, as a fraction); vWork: how he stands, see stance() in athlete-folds.js
const varyings = (used) => Object.entries(VARY).filter(([n]) => used.includes(n)).map(([n, t]) => `varying ${t} ${n};`).join('\n');

/** Everything a paint function may call. */
const library = (P, J, head) => /* glsl */`
ivec2 vId;                      // part, person
uniform highp sampler2D uLook, uBones;
uniform sampler2D uDigits, uNames, uLogos;
uniform highp sampler2DArray uFolds;
uniform float uPeople, uWet;
uniform highp sampler3D uNoise;
// slope: change of height from pixel to pixel, for folds that come as slopes; open: 0 at the bottom of a fold; turn: a normal of the head in the modelling pose instead of the mesh's own, or 0; coat: clear lacquer on top
struct Paint { vec3 color; float rough; float metal; float sheen; float skin; float height; vec2 slope; float open; vec3 turn; float coat; };

vec4 slot(int k) { return texelFetch(uLook, ivec2(k, vId.y), 0); }
float hash31(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
// Random numbers on a lattice, smooth in between, 0..1. They lie in a small picture: worked out here they were two thirds of what a man costs.
float noise3(vec3 p) { vec3 i = floor(p), u = p - i; u = u * u * (3.0 - 2.0 * u); return textureLod(uNoise, (i + u + 0.5) * ${f(1 / NOISE)}, 0.0).r; }
// 1 where x is above the edge, one pixel of softness
float above(float x, float edge) { float w = fwidth(x) * 0.75 + 1e-6; return smoothstep(-w, w, x - edge); }
float band(float x, float a, float b) { return above(x, a) * (1.0 - above(x, b)); }
// the same for a stripe that repeats, where x jumps: the softness w is measured on the unbroken coordinate
float stripe(float x, float w, float a, float b) { return smoothstep(-w, w, x - a) * (1.0 - smoothstep(-w, w, x - b)); }
${WHERE}

// Metres down the arm from the shoulder joint and down the leg from the hip joint, following the bend of the joint in
// the modelling pose. Second number for the leg: metres around it from the outer seam.
const vec3 ARM0 = ${v3(J.arm[0])}, ARM1 = ${v3(J.arm[1])}, ARM2 = ${v3(J.arm[2])}, LEG0 = ${v3(J.leg[0])}, LEG1 = ${v3(J.leg[1])}, LEG2 = ${v3(J.leg[2])};
// One measure passes into the other over a few centimetres: with a jump the stripes would wiggle there and the light would tear.
float armCoord(vec3 p) {
  vec3 e = p - ARM1; float s = dot(e, normalize(ARM1 - ARM0)), t = dot(e, normalize(ARM2 - ARM1));
  return distance(ARM0, ARM1) + mix(s, t, smoothstep(-0.06, 0.06, s + t));
}
vec2 legCoord(vec3 p) {
  float a = distance(LEG0, LEG1), b = distance(LEG1, LEG2); vec3 d0 = (LEG1 - LEG0) / a, d1 = (LEG2 - LEG1) / b, e = p - LEG1; float s = dot(e, d0), t = dot(e, d1), k = smoothstep(-0.08, 0.08, s + t), h = mix(s, t, k);
  vec3 r = e - mix(d0, d1, k) * min(h, b);
  h += a;
  float around = atan(r.z - 0.10 * r.x, r.x + 0.10 * r.z) * (0.100 - 0.026 * smoothstep(0.20, 0.44, h) - 0.022 * smoothstep(0.55, 0.85, h));      // by a round leg, not by the bumps of the pads: stripes and straps run smoothly
  return vec2(h, mix(around, p.z - 0.012, smoothstep(0.95, 1.01, p.y)));
}

// Tilts the normal by a height in metres given at every pixel (Mikkelsen, 'Bump mapping unparametrized surfaces').
vec3 tilt(vec3 n, vec3 at, float h, vec2 extra) {
  vec3 sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)) + extra;
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
}
${foldPaint(J)}
// From the modelling pose to the camera's view, for things that sit on the head.
vec3 withHead(vec3 n) { vec3 r; for (int k = 0; k < 3; k++) r[k] = dot(texelFetch(uBones, ivec2(${head} + k, vId.y), 0).xyz, n); return normalize(mat3(viewMatrix) * r); }
void bareLeg(inout Paint o, vec3 q, vec4 skin, float k);
${clothPaint(P, J)}
${headPaint(P, head)}
`;

const PAINT = { SKIN: 'Skin', JERSEY: 'Jersey', PANTS: 'Pants', SLACKS: 'Pants', SOCK: 'Sock', SHOE: 'Cleat', SHELL: 'Shell', MASK: 'Mask', STRAP: 'Strap', VISOR: 'Visor', BELT: 'Belt', EYE: 'Eye', TOWEL: 'Towel', CAP: 'Cap', SHIRT: 'Shirt', HEADSET: 'Headset', HAIR: 'Hair', LOCKS: 'Locks' };
/** The paint of one program: where on the man the pixel lies, the paint of its part, then dirt and rain.
 *  px: metres of him under a pixel, or 0 to measure it. up: 1 where he faces the sky. A man who is not close has no stitches, and his folds are the only thing on him with a depth. */
const uniformPaint = (P, parts, px) => /* glsl */`
void uniformPaint(inout Paint o, float up) {
  vId = ivec2(vWho + 0.5); ${parts.length > 1 ? 'int part = vId.x;' : `const int part = ${P[parts[0]]};`}
  vec3 p = vBind, bn = normalize(vBindNormal);
  float u = vPaint.x, v = vPaint.y, side = sign(p.x), ax = abs(p.x), seed = slot(${SLOT.extra}).y;
  ${px ? `const float px = ${f(px)}, near = 0.0;` : 'float px = length(fwidth(p)), near = clamp(1.25 - px * 900.0, 0.0, 1.0);'}      // near: 1 when a millimetre covers a pixel
  vec3 q0 = vec3(ax, p.yz);
  vec4 skin = slot(${SLOT.skin});
  vec4 gear = slot(${SLOT.gear}), wear = slot(${SLOT.wear});
  int bits = int(wear.a + 0.5);

  Where w = Where(p, bn, q0, u, v, side, ax, seed, near, px, 0.0, 0.0, skin, gear, wear, part, bits, bits & 7, (bits >> 3) & 7);
  ${parts.map((n, i) => (i < parts.length - 1 ? `if (part == ${P[n]}) ` : '') + `paint${PAINT[n]}(o, w);`).join(' else ')}
  if (o.sheen > 0.0) o.color *= 1.0 - 0.22 * dot(o.color, vec3(0.30, 0.59, 0.11));      // white cloth throws back three quarters of the light, not all of it: only its folds towards the lamps are white in the picture
  float soil = w.soil, spot = w.spot;

  // grass and mud: caught on the parts that hit the ground first, more with every fall
  if (soil > 0.0 && wear.x + wear.y > 0.0) {
    float n = noise3(p * 11.0 + seed * 40.0) * 0.55 + noise3(p * vec3(60.0, 18.0, 60.0) + seed * 9.0) * 0.45, where = soil * (0.30 + 0.90 * spot);
    vec2 k = wear.xy * where, on = min(k * 7.0, 1.0); float green = on.x * smoothstep(0.92 - k.x, 1.24 - k.x, n + 0.30), brown = on.y * smoothstep(0.94 - k.y, 1.12 - k.y, 1.10 - n + 0.10 * noise3(p * 90.0));
    o.color = mix(o.color, uWet < 0.0 ? vec3(0.62, 0.65, 0.69) : o.color * vec3(0.42, 0.52, 0.20) + vec3(0.010, 0.018, 0.003), green * 0.80);      // he gets up white from a field of snow
    o.color = mix(o.color, vec3(0.085, 0.052, 0.028) * (0.7 + 0.6 * noise3(p * 70.0)), brown * 0.85); o.rough = mix(o.rough, 0.92, max(green * 0.5, brown)); o.metal *= 1.0 - brown;
  }
  // rain: soaked cloth is darker and shines a little, skin and shells run with water. Below 0: snow, which wets a man less
  if (uWet != 0.0) {
    float cloth = o.sheen > 0.0 ? 1.0 : 0.0, soak = max(uWet, -0.35 * uWet) * (0.65 + 0.5 * smoothstep(0.35, 0.65, noise3(p * 7.0 + seed * 20.0)));
    o.color *= 1.0 - 0.36 * soak * cloth; o.rough = mix(o.rough, mix(0.12, 0.40, cloth), min(soak, 1.0) * 0.75); o.sheen *= 1.0 - 0.7 * soak;
    if (cloth < 0.5) o.height += uDetail * near * soak * smoothstep(0.62, 0.72, noise3(p * 260.0)) * 0.0010;
    if (uWet < 0.0) {   // a dusting where it falls from above: on shoulders, on the back of a man in his stance, a little on the shell; on skin it melts
      float lies = smoothstep(0.74, 1.12, up + 0.6 * noise3(p * 24.0 + seed * 5.0) - 0.30) * (0.35 + 0.65 * smoothstep(0.25, 0.80, noise3(p * 95.0 + seed * 30.0))) * mix(0.30, 0.62, cloth) * (1.0 - o.skin) * -uWet;
      o.color = mix(o.color, vec3(0.62, 0.65, 0.69), lies); o.rough = mix(o.rough, 0.85, lies); o.metal *= 1.0 - lies; o.coat *= 1.0 - lies;
    }
  }
}
`;

const skinned = {
  '#include <beginnormal_vertex>': 'athlete(); vec3 objectNormal = athNormal;',
  '#include <begin_vertex>': 'vec3 transformed = athPosition;',
};
const swap = (source, table) => Object.entries(table).reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error(`three.js shader has no ${a}`); return s.replace(a, b); }, source);

const NOISE = 32;
/** The random numbers of noise3 in the shader: a block of 32 x 32 x 32 that repeats. */
export function noiseBlock() {
  const d = new Uint8Array(NOISE ** 3); let a = 77; for (let i = 0; i < d.length; i++) { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; d[i] = (t ^ (t >>> 14)) & 255; }
  const t = new THREE.Data3DTexture(d, NOISE, NOISE, NOISE); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

// The people stand where their bones say, so the matrices of the mesh are those of the camera, and of the camera only the numbers that
// are not zero are read. What does not fit into the registers of a phone comes from memory at every corner: that was two thirds of the work there.
const STILL = '#define modelMatrix mat4(1.0)\n#define modelViewMatrix viewMatrix\n#define normalMatrix mat3(viewMatrix)\n';
const seen = (...rows) => `vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = vec4(${rows.join(', ')});`.replace(/P(\d)(\d)/g, 'projectionMatrix[$1][$2]');
const LENS = seen('P00 * mvPosition.x + P20 * mvPosition.z', 'P11 * mvPosition.y + P21 * mvPosition.z', 'P22 * mvPosition.z + P32', '-mvPosition.z'), LAMP = seen('P00 * mvPosition.x + P30', 'P11 * mvPosition.y + P31', 'P22 * mvPosition.z + P32', '1.0');
/** Questions about the part whose answer is known in this program. */
const answered = (text, P, parts) => { const has = new Set(parts.map((n) => P[n])); return text.replace(/\bpart (==|!=) (\d+)/g, (m, op, n) => (has.has(+n) ? (parts.length > 1 ? m : String(op === '==')) : String(op === '!='))); };
// A man who stands in the lens is drawn in dots.
const DOTS = 'if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < (fract(vWho.y + 0.02) - 0.02) / 0.45) discard;';
const texts = new Map();
/** The text of one program, written once however many meshes it paints. */
function write(header, s, { parts, px, detail, thin, name }) {
  const P = header.paint; if (texts.has(name)) return texts.get(name);
  const hair = parts.includes('HAIR'), all = library(P, header.joints, header.bones.indexOf('head') * 3), veil = thin ? DOTS : '';
  const table = {
    '#include <color_fragment>': `
        // The inside of a sleeve, of a hem, of the shell: seen in a few pixels, and soon done. Thinned meshes have folded slivers: a side counts as the inside only when the smooth normal says so too.
        if (!gl_FrontFacing && dot(normalize(vNormal), normalize(vViewPosition)) < -0.12) {${hair ? ' discard; }' : `
          vId = ivec2(vWho + 0.5); int part = vId.x; vec3 light = ambientLightColor, back = -normalize(vNormal), lining = part == ${P.SHELL} || part == ${P.MASK} || part == ${P.STRAP} || part == ${P.VISOR} || part == ${P.HEADSET} ? vec3(0.02) : part == ${P.TOWEL} ? vec3(0.7)
            : slot(part == ${P.JERSEY} || part == ${P.SHIRT} ? ${SLOT.jersey} : part == ${P.SOCK} ? ${SLOT.sock} : part == ${P.SHOE} ? ${SLOT.shoe} : part == ${P.CAP} ? ${SLOT.shell} : part == ${P.SKIN} || part == ${P.EYE} ? ${SLOT.skin} : part == ${P.HAIR} || part == ${P.LOCKS} ? ${SLOT.hair} : ${SLOT.pants}).rgb;
          #if NUM_HEMI_LIGHTS > 0
          light += getHemisphereLightIrradiance(hemisphereLights[0], back);
          #endif
          #ifdef USE_ENVMAP
          light += getIBLIrradiance(back);
          #endif
          gl_FragColor = vec4(lining * light * (0.35 * RECIPROCAL_PI) * mix(clamp(vPaint.z, 0.0, 1.0), 1.0, 0.10), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          ${veil} return;
        }`}
        Paint pt = Paint(vec3(1.0), 0.8, 0.0, 0.0, 0.0, 0.0, vec2(0.0), 1.0, vec3(0.0), 0.0); uniformPaint(pt, dot(normalize(vNormal), viewMatrix[1].xyz)); diffuseColor.rgb = pt.color;`,
    // the soft edge of a shadow without the library's noise, which shows as dots on white cloth
    '#include <shadowmap_pars_fragment>': THREE.ShaderChunk.shadowmap_pars_fragment.replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.6'),
    // last of all, so that the slopes of what is painted are still those of a whole surface
    '#include <dithering_fragment>': `#include <dithering_fragment>\n${veil}`,
    '#include <roughnessmap_fragment>': 'float roughnessFactor = clamp(pt.rough, 0.04, 1.0);',
    '#include <metalnessmap_fragment>': 'float metalnessFactor = pt.metal;',
    '#include <normal_fragment_begin>': `vec3 normal = normalize(vNormal);
        if (dot(pt.turn, pt.turn) > 0.1) normal = withHead(pt.turn);
        vec3 nonPerturbedNormal = normal;`,
    '#include <normal_fragment_maps>': detail ? 'normal = tilt(normal, -vViewPosition, pt.height, pt.slope);' : '',
    '#include <lights_fragment_end>': `#include <lights_fragment_end>
        float sky = clamp(vPaint.z, 0.0, 1.0) * pt.open;      // at the rim of a triangle the four samples of a pixel reach past its corners
        reflectedLight.indirectDiffuse *= mix(sky, 1.0, 0.10); reflectedLight.indirectSpecular *= sky * sky; reflectedLight.directDiffuse *= mix(1.0, sky, 0.45); reflectedLight.directSpecular *= mix(1.0, sky, 0.6);
        // lacquer over metal flakes: a second, sharp reflection of the lamps and the bowl
        #ifdef USE_ENVMAP
        if (pt.coat > 0.0) { vec3 smooth_ = normalize(mix(normalize(vNormal), normal, 0.35)); reflectedLight.indirectSpecular += getIBLRadiance(geometryViewDir, smooth_, 0.05) * (0.04 + 0.96 * pow(1.0 - saturate(dot(smooth_, geometryViewDir)), 5.0)) * pt.coat * sky; }
        #endif
        // what the grass throws back is green, but a white leg stays white in its shade
        const vec3 EYE = vec3(0.30, 0.59, 0.11); reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, diffuseColor.rgb * dot(reflectedLight.indirectDiffuse, EYE) / max(dot(diffuseColor.rgb, EYE), 1e-3), 0.6);
        float facing = saturate(dot(normal, geometryViewDir)), rim = pow(1.0 - facing, 3.0);
        // cloth fibres catch light at a glancing angle; skin lets a little red through where light falls off
        reflectedLight.indirectDiffuse += (reflectedLight.directDiffuse * 0.8 + reflectedLight.indirectDiffuse) * rim * pt.sheen;
        reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * vec3(0.16, 0.04, 0.02) * pt.skin;
        ${hair ? 'reflectedLight.directSpecular *= 0.30; reflectedLight.indirectSpecular *= 0.40;      // hairs shade each other' : ''}
        #if NUM_DIR_LIGHTS > 0
        if (pt.skin > 0.0) for (int i = 0; i < NUM_DIR_LIGHTS; i++) {      // light wanders through skin: past the edge of the shadow it is still there, and red
          float l = dot(normal, directionalLights[i].direction); vec3 far = vec3(0.25, 0.11, 0.07);
          reflectedLight.directDiffuse += (saturate((l + far) / (1.0 + far)) - saturate(l)) * directionalLights[i].color * BRDF_Lambert(material.diffuseContribution) * pt.skin * sky;
        }
        #endif`,
  };
  const main = uniformPaint(P, parts, px), asked = pick(all, main + Object.values(table).join('\n')), head = `const float uDetail = ${f(detail)};\n${answered(`${asked}\n${main}`, P, parts)}`, whole = head + Object.values(table).join('\n'), used = Object.keys(VARY).filter((n) => whole.includes(n));
  const out = {
    fragmentShader: swap(s.fragmentShader, { '#include <common>': `#include <common>\n${varyings(used)}\n${head}`, ...table }),
    vertexShader: swap(s.vertexShader, {
      '#include <common>': `#include <common>\n${STILL}${answered(vertexHead(P, header), P, parts)}\n${varyings(used)}`, ...skinned,
      '#include <project_vertex>': `${LENS}\n ${used.map((n) => `${n} = ${CORNER[n]};`).join(' ')}`,
    }),
  };
  texts.set(name, out); return out;
}
const CORNER = {
  vBind: 'athBind', vBindNormal: 'athTurn', vPaint: 'vec4(aPaint.yz * 1e-4, athSky < 0.0 ? mod(aPaint.w, 256.0) / 255.0 : athSky, floor(aPaint.w / 256.0) * 0.01)', vWho: 'vec2(aPaint.x, aWho.x + aWho.y * 0.45)',
  vWork0: `texelFetch(uBones, ivec2(${TEXELS}, int(aWho.x + 0.5)), 0)`, vWork1: `texelFetch(uBones, ivec2(${TEXELS + 1}, int(aWho.x + 0.5)), 0)`,
};

/** One program for some parts of a man, see uniformPaint(). uniforms is shared by all of them. thin: he stands in the lens and is drawn in dots. */
function material(header, uniforms, o) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide }); m.name = o.name;      // both sides: a lifted arm shows the inside of the jersey
  m.customProgramCacheKey = () => o.name; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); Object.assign(s, write(header, s, o)); }; return m;
}
/** The materials of a level of detail, one for each program, in the order of drawing. how: 'close', 'near', 'far' (see PAINTERS and FEW), 'thin'. */
export function athleteMaterials(header, uniforms, how) {
  const px = { close: 0, near: 0.01, thin: 0.02, far: 0.02 }[how], few = how === 'far' || how === 'thin', sets = few ? FEW.map((l) => l.flatMap((k) => PAINTERS[k])) : PAINTERS;
  return sets.map((parts) => material(header, uniforms, { parts, px, detail: how === 'far' ? 0 : 1, thin: how === 'thin', name: `men ${how} ${parts[0].toLowerCase()}` }));
}
export const hairMaterial = (header, uniforms) => material(header, uniforms, { parts: ['HAIR', 'LOCKS'], px: 0, detail: 1, thin: false, name: 'men hair' });

/** Material for shadow maps: the same body, no paint. OWN_CAMERA: somebody borrows it for a picture of his own (shade.js, motion.js). */
export function athleteDepthMaterial(header, uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBones: uniforms.uBones, uLook: uniforms.uLook, uHeads: uniforms.uHeads });
    s.vertexShader = swap(s.vertexShader, {
      '#include <common>': `#include <common>\n${STILL}${vertexHead(header.paint, header, true)}`, '#include <begin_vertex>': 'athlete(); vec3 transformed = athPosition - normalize(athNormal) * 0.006;',      // a little thinner than the man, so he does not speckle himself
      '#include <project_vertex>': `#ifdef OWN_CAMERA\n#include <project_vertex>\n#else\n${LAMP}\n#endif`, 'varying vec2 vHighPrecisionZW;': '', 'vHighPrecisionZW = gl_Position.zw;': '',
    });
    s.fragmentShader = 'void main() { gl_FragColor = vec4(1.0); }';      // the depth is all that counts, but the browser insists on a colour
  };
  return m;
}
