// The athlete material: a MeshStandardMaterial whose vertex shader moves the body with the bone texture and whose
// fragment shader paints the uniform. Paint is computed from where a point sits on the undeformed body, so stripes,
// numerals and seams are sharp at any resolution and never swim, and there is no texture per team.
import * as THREE from 'three';
import { SLOT, PARTS } from './athlete-look.js';
import { f, v3, WHERE } from './athlete-parts.js';
import { clothPaint } from './athlete-cloth.js';
import { foldPaint } from './athlete-folds.js';
import { TEXELS } from './athlete-rig.js';
import { looseCloth } from './athlete-mesh.js';
import { headPaint, HAND } from './athlete-head.js';


/** Skinning, body type and part switches. Shared by the visible material and the shadow material. */
const vertexHead = (paint, header) => /* glsl */`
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
    p += d * (1.0 - under) - normalize(vec3(p.x, p.y - 1.76, p.z)) * 0.005 * under; if (!head) return;      // one cap fits every skull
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
${looseCloth(paint)}
${HAND}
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
  if (part == ${paint.STRAP} && (on & ${PARTS.open}) != 0) unbutton(p, n);
  if (part == ${paint.SHELL} || part == ${paint.MASK} || part == ${paint.STRAP} || part == ${paint.VISOR}) { const vec3 CHIN = vec3(0.0, 1.700, 0.085), SIZE = vec3(1.095, 1.075, 1.12); p = CHIN + (p - CHIN) * SIZE; n /= SIZE; }      // a real helmet is 26 centimetres wide and 31 long: it grows away from the chin, the paint stays where it is
  loose(p, n, who, part);
  athTurn = n; if (part == ${paint.SKIN} && aPaint.y > -5000.0) relax(p, n, who);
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

const vertexVaryings = /* glsl */`
varying vec3 vBind, vBindNormal;
varying vec4 vPaint;            // two painting coordinates, open sky 0..1, inside of the garment 0..1
// The same at all corners of a triangle, and still not "flat": with flat ones the browsers on Macs, iPhones and Windows take
// every draw call apart (they rewrite the index list or add a geometry shader), which costs more than everything else here.
varying vec2 vWho;              // part, person (and how far he lets the light through, as a fraction)
varying vec4 vWork0, vWork1;    // how he stands, see stance() in athlete-folds.js
`;

const fragmentHead = (P, J, head) => /* glsl */`
varying vec3 vBind, vBindNormal;
varying vec4 vPaint;
varying vec2 vWho;
varying vec4 vWork0, vWork1;
ivec2 vId;                      // part, person
uniform highp sampler2D uLook, uBones;
uniform sampler2D uDigits, uNames, uLogos;
uniform highp sampler2DArray uFolds;
uniform float uPeople, uDetail, uWet;
// slope: change of height from pixel to pixel, for folds that come as slopes; open: 0 at the bottom of a fold; turn: a normal of the head in the modelling pose instead of the mesh's own, or 0; coat: clear lacquer on top
struct Paint { vec3 color; float rough; float metal; float sheen; float skin; float height; vec2 slope; float open; vec3 turn; float coat; };

vec4 slot(int k) { return texelFetch(uLook, ivec2(k, vId.y), 0); }
float hash31(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), u.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), u.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
// 1 where x is above the edge, one pixel of softness
float above(float x, float edge) { float w = fwidth(x) * 0.75 + 1e-6; return smoothstep(-w, w, x - edge); }
float band(float x, float a, float b) { return above(x, a) * (1.0 - above(x, b)); }
// the same for a stripe that repeats, where x jumps: the softness w is measured on the unbroken coordinate
float stripe(float x, float w, float a, float b) { return smoothstep(-w, w, x - a) * (1.0 - smoothstep(-w, w, x - b)); }
${WHERE}

// Metres down the arm from the shoulder joint and down the leg from the hip joint, following the bend of the joint in
// the modelling pose. Second number for the leg: metres around it from the outer seam.
const vec3 ARM0 = ${v3(J.arm[0])}, ARM1 = ${v3(J.arm[1])}, ARM2 = ${v3(J.arm[2])}, LEG0 = ${v3(J.leg[0])}, LEG1 = ${v3(J.leg[1])}, LEG2 = ${v3(J.leg[2])};
float armCoord(vec3 p) {
  float a = distance(ARM0, ARM1), t = dot(p - ARM1, normalize(ARM2 - ARM1));
  return t > 0.0 ? a + t : min(dot(p - ARM0, normalize(ARM1 - ARM0)), a);
}
vec2 legCoord(vec3 p) {
  float a = distance(LEG0, LEG1), b = distance(LEG1, LEG2), t = dot(p - LEG1, (LEG2 - LEG1) / b), h = min(dot(p - LEG0, (LEG1 - LEG0) / a), a);
  vec3 r = p - (t > 0.0 ? mix(LEG1, LEG2, min(t / b, 1.0)) : mix(LEG0, LEG1, h / a));
  h = t > 0.0 ? a + t : h;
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
void uniformPaint(inout Paint o) {
  vId = ivec2(vWho + 0.5); int part = vId.x;
  vec3 p = vBind, bn = normalize(vBindNormal);
  float u = vPaint.x, v = vPaint.y, side = sign(p.x), ax = abs(p.x), seed = slot(${SLOT.extra}).y;
  float near = clamp(1.25 - length(fwidth(p)) * 900.0, 0.0, 1.0) * uDetail;      // 1 when a millimetre covers a pixel
  vec3 q0 = vec3(ax, p.yz);
  vec4 skin = slot(${SLOT.skin});
  vec4 gear = slot(${SLOT.gear}), wear = slot(${SLOT.wear});
  int bits = int(wear.a + 0.5);

  Where w = Where(p, bn, q0, u, v, side, ax, seed, near, 0.0, 0.0, skin, gear, wear, part, bits, bits & 7, (bits >> 3) & 7);
  #ifdef HAIR_MESH
  if (part == ${P.HAIR}) paintHair(o, w); else paintLocks(o, w);
  #else
  if (part == ${P.SKIN}) paintSkin(o, w); else if (part == ${P.JERSEY}) paintJersey(o, w); else if (part == ${P.PANTS} || part == ${P.SLACKS}) paintPants(o, w);
  else if (part == ${P.SOCK}) paintSock(o, w); else if (part == ${P.SHOE}) paintCleat(o, w); else if (part == ${P.SHELL}) paintShell(o, w);
  else if (part == ${P.MASK}) paintMask(o, w); else if (part == ${P.STRAP}) paintStrap(o, w); else if (part == ${P.VISOR}) paintVisor(o, w);
  else if (part == ${P.BELT}) paintBelt(o, w); else if (part == ${P.EYE}) paintEye(o, w); else if (part == ${P.TOWEL}) paintTowel(o, w);
  else if (part == ${P.CAP}) paintCap(o, w); else if (part == ${P.SHIRT}) paintShirt(o, w); else if (part == ${P.HEADSET}) paintHeadset(o, w);
  #endif
  if (o.sheen > 0.0) o.color *= 1.0 - 0.22 * dot(o.color, vec3(0.30, 0.59, 0.11));      // white cloth throws back three quarters of the light, not all of it: only its folds towards the lamps are white in the picture
  float soil = w.soil, spot = w.spot;

  // grass and mud: caught on the parts that hit the ground first, more with every fall
  if (soil > 0.0 && wear.x + wear.y > 0.0) {
    float n = noise3(p * 11.0 + seed * 40.0) * 0.55 + noise3(p * vec3(60.0, 18.0, 60.0) + seed * 9.0) * 0.45, where = soil * (0.30 + 0.90 * spot);
    float green = smoothstep(1.0 - wear.x * where, 1.35 - wear.x * where * 0.8, n + 0.28), brown = smoothstep(1.0 - wear.y * where, 1.25 - wear.y * where * 0.7, 1.10 - n + 0.10 * noise3(p * 90.0));
    o.color = mix(o.color, o.color * vec3(0.42, 0.52, 0.20) + vec3(0.010, 0.018, 0.003), green * 0.80);
    o.color = mix(o.color, vec3(0.085, 0.052, 0.028) * (0.7 + 0.6 * noise3(p * 70.0)), brown * 0.85); o.rough = mix(o.rough, 0.92, max(green * 0.5, brown)); o.metal *= 1.0 - brown;
  }
  // rain: soaked cloth is darker and shines a little, skin and shells run with water
  if (uWet > 0.0) {
    float cloth = o.sheen > 0.0 ? 1.0 : 0.0, soak = uWet * (0.65 + 0.5 * smoothstep(0.35, 0.65, noise3(p * 7.0 + seed * 20.0)));
    o.color *= 1.0 - 0.36 * soak * cloth; o.rough = mix(o.rough, mix(0.12, 0.40, cloth), min(soak, 1.0) * 0.75); o.sheen *= 1.0 - 0.7 * soak;
    if (cloth < 0.5) o.height += uDetail * near * uWet * smoothstep(0.62, 0.72, noise3(p * 260.0)) * 0.0010;
  }
}
`;

const skinned = {
  '#include <beginnormal_vertex>': 'athlete(); vec3 objectNormal = athNormal;',
  '#include <begin_vertex>': 'vec3 transformed = athPosition;',
};
const swap = (source, table) => Object.entries(table).reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error(`three.js shader has no ${a}`); return s.replace(a, b); }, source);

/** Material for the picture. uniforms is shared by all levels of detail. kind: 'HAIR_MESH' for the meshes of hair, the only ones with holes; 'THIN' for a man who stands in the lens and is drawn in dots. */
export function athleteMaterial(header, uniforms, kind = '') {
  const P = header.paint, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide });   // both sides: a lifted arm shows the inside of the jersey
  if (kind) m.defines[kind] = '';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = swap(s.vertexShader, {
      '#include <common>': '#include <common>\n' + vertexHead(P, header) + vertexVaryings, ...skinned,
      '#include <project_vertex>': `#include <project_vertex>\n vBind = athBind; vBindNormal = athTurn; vPaint = vec4(aPaint.yz * 1e-4, athSky < 0.0 ? mod(aPaint.w, 256.0) / 255.0 : athSky, floor(aPaint.w / 256.0) * 0.01); vWho = vec2(aPaint.x, aWho.x + aWho.y * 0.45); vWork0 = texelFetch(uBones, ivec2(${TEXELS}, int(aWho.x + 0.5)), 0); vWork1 = texelFetch(uBones, ivec2(${TEXELS + 1}, int(aWho.x + 0.5)), 0);`,
    });
    s.fragmentShader = swap(s.fragmentShader, {
      '#include <common>': '#include <common>\n' + fragmentHead(P, header.joints, header.bones.indexOf('head') * 3),
      // the soft edge of a shadow without the library's noise, which shows as dots on white cloth
      '#include <shadowmap_pars_fragment>': THREE.ShaderChunk.shadowmap_pars_fragment.replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.6'),
      '#include <color_fragment>': 'Paint pt = Paint(vec3(1.0), 0.8, 0.0, 0.0, 0.0, 0.0, vec2(0.0), 1.0, vec3(0.0), 0.0); uniformPaint(pt); diffuseColor.rgb = pt.color;',
      // last of all, so that the slopes of what is painted are still those of a whole surface
      '#include <dithering_fragment>': `#include <dithering_fragment>
        #ifdef THIN
        if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < (fract(vWho.y + 0.02) - 0.02) / 0.45) discard;
        #endif`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor = clamp(pt.rough, 0.04, 1.0);',
      '#include <metalnessmap_fragment>': 'float metalnessFactor = pt.metal;',
      // A side counts as the inside only when the smooth normal says so too: thinned meshes have a few folded slivers.
      '#include <normal_fragment_begin>': `vec3 normal = normalize(vNormal);
        bool inner = !gl_FrontFacing && dot(normal, normalize(vViewPosition)) < -0.12;
        if (inner) { normal = -normal; diffuseColor.rgb *= 0.35; } else if (dot(pt.turn, pt.turn) > 0.1) normal = withHead(pt.turn);
        vec3 nonPerturbedNormal = normal;`,
      '#include <normal_fragment_maps>': 'if (!inner) normal = tilt(normal, -vViewPosition, pt.height, pt.slope);',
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
        #ifdef HAIR_MESH
        reflectedLight.directSpecular *= 0.30; reflectedLight.indirectSpecular *= 0.40;      // hairs shade each other
        #endif
        #if NUM_DIR_LIGHTS > 0
        if (pt.skin > 0.0) for (int i = 0; i < NUM_DIR_LIGHTS; i++) {      // light wanders through skin: past the edge of the shadow it is still there, and red
          float l = dot(normal, directionalLights[i].direction); vec3 far = vec3(0.25, 0.11, 0.07);
          reflectedLight.directDiffuse += (saturate((l + far) / (1.0 + far)) - saturate(l)) * directionalLights[i].color * BRDF_Lambert(material.diffuseContribution) * pt.skin * sky;
        }
        #endif`,
    });
  };
  return m;
}

/** Material for shadow maps: the same body, no paint. */
export function athleteDepthMaterial(header, uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBones: uniforms.uBones, uLook: uniforms.uLook, uHeads: uniforms.uHeads });
    s.vertexShader = swap(s.vertexShader, { '#include <common>': '#include <common>\n' + vertexHead(header.paint, header), '#include <begin_vertex>': 'athlete(); vec3 transformed = athPosition - normalize(athNormal) * 0.006;' });   // a little thinner than the man, so he does not speckle himself
  };
  return m;
}
