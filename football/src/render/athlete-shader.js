// The athlete material: a MeshStandardMaterial whose vertex shader moves the body with the bone texture and whose
// fragment shader paints the uniform. Paint is computed from where a point sits on the undeformed body, so stripes,
// numerals and seams are sharp at any resolution and never swim, and there is no texture per team.
import * as THREE from 'three';
import { SLOT, PARTS, ARM } from './athlete-look.js';
import { NAME, DIGIT } from './athlete-atlas.js';
import { FOLD } from './athlete-folds.js';

const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };

/** Skinning, body type and part switches. Shared by the visible material and the shadow material. */
const vertexHead = (paint, header) => /* glsl */`
attribute vec4 aBones, aWeights, aPaint, aLean, aHeavy;
attribute vec2 aWho;       // row of this person, how far his chest is turned against his hips
uniform highp sampler2D uBones, uLook;
vec3 athNormal, athPosition, athBind;
// How far the belly stands out at height y of the trunk
float bellyAt(float y) { return smoothstep(0.92, 1.09, y) * (1.0 - smoothstep(1.15, 1.40, y)); }
// Pushes p away from the line a-b by a share of its distance; keep = 0..1 fades it in and out along the line
vec3 thicken(vec3 p, vec3 a, vec3 b, float k) { vec3 d = b - a; vec3 r = p - (a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); return p + r * k; }
// A man's own build and face on top of the three body types, worked out on the undeformed body
void grow(inout vec3 p, inout vec3 n, int who, int part) {
  vec4 b = texelFetch(uLook, ivec2(${SLOT.build}, who), 0);
  float side = p.x < 0.0 ? -1.0 : 1.0; vec3 q = vec3(abs(p.x), p.yz);
  const vec3 A0 = ${v3(header.joints.arm[0])}, A1 = ${v3(header.joints.arm[1])}, A2 = ${v3(header.joints.arm[2])}, L0 = ${v3(header.joints.leg[0])}, L1 = ${v3(header.joints.leg[1])}, L2 = ${v3(header.joints.leg[2])};
  bool head = part == ${paint.SKIN} && aPaint.y < -5000.0, trunk = part == ${paint.JERSEY} || part == ${paint.PANTS} || part == ${paint.BELT} || part == ${paint.SHIRT} || part == ${paint.SLACKS} || part == ${paint.TOWEL};
  if (trunk) {
    float inside = 1.0 - smoothstep(0.215, 0.27, q.x - max(1.12 - q.y, 0.0) * 0.6), front = smoothstep(-0.10, 0.07, p.z), g = bellyAt(p.y) * inside * b.x;
    vec2 d = normalize(vec2(p.x * 0.85, p.z + 0.045)); float far = mix(0.030, 0.092, front);
    float e = (bellyAt(p.y + 0.02) - bellyAt(p.y - 0.02)) * 25.0 * inside * b.x * far;
    p.xz += d * g * far; n = normalize(n - vec3(0.0, e, 0.0) * length(n.xz));
    float hip = smoothstep(0.78, 0.92, p.y) * (1.0 - smoothstep(0.96, 1.06, p.y));
    p.z -= hip * smoothstep(0.03, -0.08, p.z) * 0.014 * b.y; p.x += side * hip * smoothstep(0.08, 0.17, q.x) * 0.018 * b.y;
  }
  q = vec3(abs(p.x), p.yz);
  if (part == ${paint.PANTS} || part == ${paint.SLACKS} || part == ${paint.SOCK}) {
    vec3 t = q.y > L1.y ? thicken(q, L0, L1, 0.17 * b.y * (1.0 - smoothstep(0.80, 0.95, q.y)) * mix(0.5, 1.0, smoothstep(L1.y, L1.y + 0.16, q.y))) : thicken(q, L1, L2, b.y * 0.17 * smoothstep(0.16, 0.30, q.y) * mix(0.5, 1.0, smoothstep(L1.y, L1.y - 0.12, q.y)));
    p = vec3(side * t.x, t.yz);
  } else if (part == ${paint.JERSEY} && q.x > 0.19) {
    float along = dot(q - A0, normalize(A1 - A0)); vec3 t = thicken(q, A0, A1, 0.13 * b.y * smoothstep(0.03, 0.13, along)); p = vec3(side * t.x, t.yz);
  } else if (part == ${paint.SKIN} && !head) {
    float fore = dot(q - A1, normalize(A2 - A1)); vec3 t = fore < 0.0 ? thicken(q, A0, A1, 0.17 * b.y) : thicken(q, A1, A2, 0.17 * b.y * (1.0 - smoothstep(0.05, 0.21, fore)));
    p = vec3(side * t.x, t.yz);
  } else if (head) {
    vec4 f = texelFetch(uLook, ivec2(${SLOT.face}, who), 0);
    float y = p.y, neck = smoothstep(1.47, 1.56, y) * (1.0 - smoothstep(1.64, 1.70, y)) * (1.0 - smoothstep(0.045, 0.075, p.z) * smoothstep(1.60, 1.635, y));
    p.xz += (p.xz - vec2(0.0, -0.012)) * vec2(0.26, 0.14) * b.z * neck;
    float face = smoothstep(-0.01, 0.05, p.z);
    p.x *= 1.0 + 0.085 * f.x * smoothstep(1.625, 1.66, y) * (1.0 - smoothstep(1.695, 1.745, y)) + 0.055 * f.w * smoothstep(1.67, 1.705, y) * (1.0 - smoothstep(1.735, 1.77, y)) * face;
    float nose = smoothstep(0.034, 0.010, q.x) * smoothstep(1.693, 1.708, y) * (1.0 - smoothstep(1.742, 1.762, y)) * smoothstep(0.075, 0.100, p.z);
    p.x *= 1.0 + 0.30 * f.y * nose; p.z += (0.004 - 0.0045 * f.y) * nose;
    float chin = smoothstep(1.682, 1.655, y) * smoothstep(0.035, 0.075, p.z);
    p.z += 0.0055 * f.z * chin; p.y -= 0.0060 * (f.z + 0.4 * f.w) * chin;
    p.z += 0.0035 * f.z * smoothstep(1.752, 1.766, y) * (1.0 - smoothstep(1.775, 1.795, y)) * smoothstep(0.07, 0.10, p.z);      // brow
    if ((int(texelFetch(uLook, ivec2(${SLOT.figure}, who), 0).z + 0.5) & ${PARTS.helmet | PARTS.cap}) == 0 && b.w > 0.0) {
      float line = mix(1.728, 1.838, smoothstep(-0.03, 0.095, p.z)), hair = smoothstep(line, line + 0.022, y) * (1.0 - smoothstep(0.076, 0.082, q.x) * (1.0 - smoothstep(1.785, 1.80, y)));
      p += normalize(vec3(p.x, (y - 1.76) * 1.05, p.z - 0.005)) * hair * b.w * (1.0 + 0.10 * sin(p.x * 260.0) * sin(p.y * 230.0) * sin(p.z * 250.0));
    }
  }
}
void athlete() {
  int who = int(aWho.x + 0.5);
  vec4 figure = texelFetch(uLook, ivec2(${SLOT.figure}, who), 0);
  int part = int(aPaint.x + 0.5), on = int(figure.z + 0.5);
  bool hidden = ((part == ${paint.SHELL} || part == ${paint.MASK} || part == ${paint.STRAP}) && (on & ${PARTS.helmet}) == 0)
    || (part == ${paint.VISOR} && (on & ${PARTS.visor}) == 0) || (part == ${paint.TOWEL} && (on & ${PARTS.towel}) == 0) || (part == ${paint.CAP} && (on & ${PARTS.cap}) == 0) || (part == ${paint.BULL} && (on & ${PARTS.bull | PARTS.helmet}) != ${PARTS.bull | PARTS.helmet});
  athBind = position.xyz * ${f(header.reach)} + vec3(${header.centre.map(f).join(', ')});
  vec3 p = athBind + (aLean.xyz * figure.x + aHeavy.xyz * figure.y) * ${f(header.morph)}, n = normal;
  if (figure.w > 0.5 || part != ${paint.SHELL}) grow(p, n, who, part);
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
flat varying ivec2 vId;         // part, person
varying float vTwist;
`;

const fragmentHead = (P, J) => /* glsl */`
varying vec3 vBind, vBindNormal;
varying vec4 vPaint;
flat varying ivec2 vId;
varying float vTwist;
uniform highp sampler2D uLook;
uniform sampler2D uDigits, uNames, uLogos, uFace, uFolds;
uniform float uPeople, uDetail, uWet;
struct Paint { vec3 color; float rough; float metal; float sheen; float skin; float height; vec2 slope; };   // slope: change of height from pixel to pixel, for folds that come as slopes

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

// Coverage of one numeral: x fill, y fill plus outline. q runs 0..1 over the cell, y downward.
vec2 digit(vec2 q, float d, float style, float px) {
  if (d < -0.5 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec2(0.0);
  vec2 uv = vec2((d + clamp(q.x, 0.02, 0.98)) / 10.0, (style + clamp(q.y, 0.01, 0.99)) / ${f(DIGIT.styles)});
  float s = (texture2D(uDigits, uv).r - 0.50196) * ${f(DIGIT.reach * 2)};    // texels inside the edge
  float w = clamp(px * ${f(DIGIT.h)} * 0.7, 0.35, 7.0);
  return vec2(smoothstep(-w, w, s), smoothstep(-w, w, s + 5.0));
}
// A one or two figure number centred on q = 0. size = height of the numeral cell in metres.
vec2 number(vec2 q, float height, float tens, float ones, float style) {
  float width = height * ${f(DIGIT.w / DIGIT.h)}, step = width * 0.80, px = length(fwidth(q)) / height;
  vec2 c = vec2(q.x / width + 0.5, 0.5 - q.y / height);
  if (tens < -0.5) return digit(c, ones, style, px);
  vec2 a = digit(c + vec2(0.5 * step / width, 0.0), tens, style, px), b = digit(c - vec2(0.5 * step / width, 0.0), ones, style, px);
  return max(a, b);
}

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
  float around = atan(r.z - 0.10 * r.x, r.x + 0.10 * r.z) * min(length(r.xz), 0.10);
  return vec2(t > 0.0 ? a + t : h, mix(around, p.z - 0.012, smoothstep(0.95, 1.01, p.y)));
}

// Tilts the normal by a height in metres given at every pixel (Mikkelsen, 'Bump mapping unparametrized surfaces').
vec3 tilt(vec3 n, vec3 at, float h, vec2 extra) {
  vec3 sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)) + extra;
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
}

// Folds: uv 0..1 inside one of the four pictures, metres per unit of uv, how its metres change from pixel to pixel.
// Returns the hollow (-1) to crest (1) value and adds the slopes to o.
float folds(inout Paint o, vec2 uv, float bottom, float mixture, float strength, vec2 du, vec2 dv) {
  vec2 a = clamp(uv, 0.004, 0.996) * 0.5, gx = vec2(du.x, dv.x) * 0.7, gy = vec2(du.y, dv.y) * 0.7;     // the fold pictures are about 0.7 m across
  vec3 A = textureGrad(uFolds, vec2(a.x, a.y + bottom), gx, gy).rgb, B = textureGrad(uFolds, vec2(a.x + 0.5, a.y + bottom), gx, gy).rgb;
  vec3 t = mix(A, B, mixture) * 2.0 - 1.0;
  o.slope += strength * ${f(FOLD.slope)} * (t.x * du + t.y * dv);
  return t.z * strength;
}

void uniformPaint(inout Paint o) {
  int part = vId.x;
  vec3 p = vBind, bn = normalize(vBindNormal);
  float u = vPaint.x, v = vPaint.y, side = sign(p.x), ax = abs(p.x), seed = slot(${SLOT.extra}).y;
  float near = clamp(1.25 - length(fwidth(p)) * 900.0, 0.0, 1.0) * uDetail;      // 1 when a millimetre covers a pixel
  vec3 q0 = vec3(ax, p.yz);
  vec4 skin = slot(${SLOT.skin});
  float soil = 0.0, spot = 0.0;
  vec4 gear = slot(${SLOT.gear}), wear = slot(${SLOT.wear});
  int bits = int(wear.a + 0.5), beardKind = bits & 7, hairKind = (bits >> 3) & 7;

  if (part == ${P.SKIN}) {
    vec4 hair = slot(${SLOT.hair});
    float mottle = noise3(p * 55.0) * 0.5 + noise3(p * 17.0) * 0.5;
    o.color = skin.rgb * mix(0.90, 1.08, mottle);
    o.rough = mix(0.56, 0.36, hair.a) + (noise3(p * 300.0) - 0.5) * 0.12 * near; o.skin = 1.0;
    o.height = uDetail * noise3(p * 420.0) * 0.00012 * near;
    if (u < -0.5) {
      float front = smoothstep(0.06, 0.12, p.z);
      vec2 m = vec2(p.x, p.y - 1.6905);
      float lips = (1.0 - smoothstep(0.7, 1.1, length(m / vec2(0.027, 0.0095)))) * front;
      // brows, lids, stubble and pores: a photographed face as a factor on the skin tone (box as in tools/model/face.py)
      vec3 feature = texture2D(uFace, (p.xy - vec2(-0.090, 1.620)) / vec2(0.180, 0.240)).rgb * 1.992;
      feature = mix(vec3(dot(feature, vec3(0.3, 0.5, 0.2))), feature, 0.35);
      o.color *= mix(vec3(1.0), pow(feature, vec3(0.85)), smoothstep(0.05, 0.40, bn.z) * smoothstep(0.02, 0.05, p.z));
      o.color = mix(o.color, skin.rgb * vec3(0.80, 0.52, 0.50), lips * 0.6); o.rough -= lips * 0.12;
      float black = (1.0 - smoothstep(0.8, 1.0, length(vec2(ax - 0.034, p.y - 1.7425) / vec2(0.017, 0.0048)))) * front * slot(${SLOT.extra}).z;
      o.color = mix(o.color, vec3(0.012), black * 0.9);
      float line = mix(1.722, 1.836, smoothstep(-0.03, 0.095, p.z)) + (noise3(p * 130.0) - 0.5) * 0.010;
      float cut = smoothstep(line - 0.004, line + 0.004, p.y) * (1.0 - smoothstep(0.080, 0.084, ax) * (1.0 - smoothstep(1.79, 1.80, p.y)));
      float grain = noise3(p * vec3(700.0, 500.0, 700.0)), strands = 0.62 + 0.75 * grain, jaggy = (noise3(p * 160.0) - 0.5) * 0.007;
      if (hairKind == 0) cut *= 0.22; else if (hairKind == 2) cut *= mix(0.30 + 0.7 * smoothstep(1.765, 1.80, p.y + jaggy), 1.0, step(1.83, p.y));
      // beard: the jaw below a line from the corner of the mouth to the ear, and the lip above the mouth
      float cheek = 1.688 + 0.42 * max(0.082 - p.z, 0.0) + jaggy, jaw = (1.0 - smoothstep(cheek - 0.003, cheek + 0.004, p.y)) * smoothstep(1.628, 1.644, p.y + jaggy) * smoothstep(-0.005, 0.02, p.z);
      float lip = (1.0 - smoothstep(0.75, 1.05, length(vec2(p.x, p.y - 1.7025 + ax * 0.16) / vec2(0.030, 0.0050)))) * front, around = (1.0 - smoothstep(0.030, 0.036, ax + jaggy)) * front;
      float beard = beardKind == 0 ? 0.0 : beardKind == 1 ? max(jaw, lip) * (0.18 + 0.22 * grain) : beardKind == 2 ? max(jaw, lip) * 0.90 : beardKind == 3 ? max(jaw * around, max(lip, around * band(p.y, 1.655, 1.703))) * 0.88 : lip * 0.85;
      beard *= 1.0 - lips;
      o.color = mix(o.color, hair.rgb * strands, max(cut * 0.94, beard)); o.rough = mix(o.rough, 0.78, max(cut, beard)); o.skin *= 1.0 - max(cut, beard); o.height += uDetail * near * (grain * 0.0011 + noise3(p * 230.0) * (hairKind == 3 ? 0.004 : 0.0)) * max(cut, beard);
      if (bits >= 64) {   // a tight shirt under the pads closes the neck of the jersey
        vec4 tee = slot(${SLOT.under}); float edge = 1.548 - 0.32 * max(p.z - 0.02, 0.0) + 0.10 * max(-p.z, 0.0), in_ = 1.0 - smoothstep(edge - 0.0015, edge + 0.0015, p.y), rib = smoothstep(edge - 0.016, edge - 0.012, p.y);
        o.color = mix(o.color, tee.rgb * (1.0 - 0.16 * rib), in_); o.rough = mix(o.rough, 0.7, in_); o.skin *= 1.0 - in_; o.height = mix(o.height, uDetail * (rib * 0.0012 + noise3(p * vec3(60.0, 90.0, 60.0)) * 0.003), in_);
      }
    } else {
      u = armCoord(q0);
      vec4 under = slot(${SLOT.under}), glove = slot(${SLOT.glove});
      int on = int((p.x > 0.0 ? gear.x : gear.y) + 0.5);
      if (wear.z > 0.0) {   // ink: dark shapes that wrap the arm, broken by bare skin
        vec3 s3 = vec3(p.x * 13.0 + seed * 50.0, u * 15.0, p.z * 13.0); float big = noise3(s3) + 0.18 * noise3(s3 * 3.1), line = abs(noise3(s3 * 2.0 + 5.0) - 0.5);
        float ink = max(smoothstep(0.60, 0.66, big) * (0.55 + 0.45 * noise3(s3 * 5.0)), 0.7 * smoothstep(0.045, 0.020, line) * smoothstep(0.42, 0.55, big)) * smoothstep(0.02, 0.06, u) * (1.0 - smoothstep(0.47, 0.51, u)) * step(p.x > 0.0 ? 0.0 : 0.75, wear.z);
        o.color = mix(o.color, o.color * vec3(0.34, 0.38, 0.42), ink * 0.80);
      }
      float white = 0.0, cloth = on == ${ARM.sleeve} ? 1.0 - above(u, 0.545) : on == ${ARM.elbow} ? band(u, 0.225, 0.385) : on == ${ARM.wrist} ? band(u, 0.492, 0.545) : on == ${ARM.fore} ? band(u, 0.275, 0.545) : on == ${ARM.biceps} ? band(u, 0.188, 0.208) : on == ${ARM.tape} ? band(u, 0.488, 0.590) : on == ${ARM.card} ? band(u, 0.445, 0.545) : 0.0;
      vec3 cc = under.rgb;
      if (on == ${ARM.tape}) { white = 1.0; cc = vec3(0.74) * (1.0 - 0.18 * smoothstep(0.75, 1.0, abs(sin(u * 260.0 + p.x * 40.0)))); }
      if (on == ${ARM.wrist}) cc = fract(seed * 9.0) < 0.5 ? vec3(0.76) : under.rgb;
      if (on == ${ARM.card}) { cc = vec3(0.020); float win = band(u, 0.462, 0.530) * smoothstep(0.35, 0.55, bn.y); cc = mix(cc, vec3(0.62) * (1.0 - 0.6 * step(0.55, fract(u * 190.0)) * step(0.35, noise3(p * 420.0))), win); }
      float hem = cloth * (1.0 - smoothstep(0.0, 0.006, min(abs(u - 0.545), min(abs(u - 0.275), abs(u - 0.225)))));
      o.color = mix(o.color, cc * (0.93 + 0.07 * sin(u * 2600.0) * near) * (1.0 - 0.25 * hem), cloth); o.rough = mix(o.rough, 0.70, cloth); o.sheen = cloth * 0.35; o.skin *= 1.0 - cloth;
      if (on == ${ARM.elbow}) o.height += uDetail * cloth * 0.004 * smoothstep(0.045, 0.030, abs(u - 0.305));
      o.height += uDetail * cloth * noise3(vec3(p.x * 40.0, u * 95.0, p.z * 40.0)) * 0.0022 * smoothstep(0.10, 0.02, abs(u - 0.305));
      float g = glove.a * above(u, 0.532);
      float palm = smoothstep(0.15, 0.45, -bn.y - bn.z * 0.4) * step(0.590, u);
      vec3 gc = mix(glove.rgb, glove.rgb * 0.30 + 0.035, palm);
      gc = mix(gc, slot(${SLOT.number}).rgb, band(u, 0.532, 0.545) * 0.9);
      gc *= 1.0 - 0.18 * near * smoothstep(0.6, 1.0, sin(p.x * 900.0) * sin(p.y * 900.0));
      o.color = mix(o.color, gc, g); o.rough = mix(o.rough, mix(0.62, 0.42, palm), g); o.sheen = mix(o.sheen, 0.2, g); o.skin *= 1.0 - g;
      soil = 0.5; spot = smoothstep(0.09, 0.02, abs(u - 0.305)) * smoothstep(0.1, -0.5, bn.y + bn.z);
    }
  } else if (part == ${P.JERSEY}) {
    vec4 base = slot(${SLOT.jersey}), yoke = slot(${SLOT.yoke}), n0 = slot(${SLOT.number}), n1 = slot(${SLOT.outline}), collar = slot(${SLOT.collar}), s0 = slot(${SLOT.sleeve0});
    o.color = base.rgb; o.rough = 0.74; o.sheen = 0.45;
    if (base.a > 0.5) o.color = mix(o.color, yoke.rgb, above(p.y + 0.30 * max(ax - 0.10, 0.0) - 0.12 * smoothstep(0.02, 0.10, ax), 1.452));
    u = ax > 0.17 ? dot(q0 - ARM0, normalize(ARM1 - ARM0)) : -0.2;
    float at = u - 0.082, k = floor(at / 0.0215);
    float under = dot(q0 - ARM0, vec3(-0.766, -0.643, 0.0)), wide = fwidth(at) * 0.75 + 1e-6;      // toward the ribs: that is not sleeve any more
    if (k >= 0.0 && k < s0.a && u > 0.0) {
      vec3 sc = k < 0.5 ? s0.rgb : k < 1.5 ? slot(${SLOT.sleeve1}).rgb : slot(${SLOT.sleeve2}).rgb;
      o.color = mix(o.color, sc, stripe(at - k * 0.0215, wide, 0.0015, 0.0200) * (1.0 - above(under, 0.078)));
    }
    o.color = mix(o.color, collar.rgb, 1.0 - above(v, 0.0170));
    float back = step(bn.z, 0.0);
    vec2 q = vec2(back > 0.5 ? -p.x : p.x, p.y);
    vec2 c = vec2(0.0);
    if (n1.a > -0.5) {
      if (abs(bn.z) > 0.30 && p.y > 1.13) c = back > 0.5 ? number(q - vec2(0.0, 1.322), 0.300, n0.a, n1.a, yoke.a) : number(q - vec2(0.0, 1.300), 0.258, n0.a, n1.a, yoke.a);
      if (bn.y > 0.45 && ax > 0.10 && u < 0.075) c = max(c, number(vec2(-side * (p.z + 0.018), (0.193 - ax)), 0.112, n0.a, n1.a, yoke.a));
    }
    o.color = mix(o.color, n1.rgb, c.y); o.color = mix(o.color, n0.rgb, c.x);
    float print = c.y;
    if (back > 0.5 && collar.a > 0.0 && abs(p.y - 1.492) < 0.030) {
      vec2 t = vec2(q.x / 0.300 + 0.5, 0.5 - (p.y - 1.492) / 0.0375);
      if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
        float row = slot(${SLOT.extra}).x, px = fwidth(t.y) * ${f(NAME.h)}, s = (texture2D(uNames, vec2(t.x, (row + clamp(t.y, 0.03, 0.97)) / uPeople)).r - 0.50196) * ${f(NAME.reach * 2)};
        float a = smoothstep(-clamp(px, 0.4, 3.0), clamp(px, 0.4, 3.0), s); o.color = mix(o.color, n0.rgb, a); print = max(print, a);
      }
    }
    // open mesh on the body, tight knit on the shoulders, tackle twill for the numerals
    vec2 h = vec2(p.x + p.z * 0.7, p.y) * 340.0; h.x += 0.5 * mod(floor(h.y), 2.0);
    float hole = 1.0 - smoothstep(0.18, 0.34, length(fract(h) - 0.5));
    o.color *= 1.0 - 0.34 * hole * near * (1.0 - print); o.rough = mix(o.rough, 0.60, print); o.sheen *= 1.0 - 0.5 * print;
    o.color *= 1.0 - 0.72 * vPaint.w;
    // loose cloth hangs from the pads and gathers above the belt
    float trunk = 1.0 - smoothstep(0.19, 0.25, ax - max(1.10 - p.y, 0.0)), rr = max(dot(p.xz, p.xz), 0.004); vec2 X = vec2(dFdx(p.x), dFdy(p.x)), Y = vec2(dFdx(p.y), dFdy(p.y)), Z = vec2(dFdx(p.z), dFdy(p.z));
    float deep = folds(o, vec2(atan(p.x, p.z) / 6.2832 + 0.5, (p.y - ${f(FOLD.torso[0])}) / ${f(FOLD.torso[1])}), 0.0, smoothstep(-0.55, 0.55, vTwist), trunk * uDetail * (1.0 - 0.30 * print), (p.z * X - p.x * Z) / rr * 0.17, Y);
    o.color *= 1.0 + 0.34 * min(deep, 0.0) + 0.05 * max(deep, 0.0);
    o.height = uDetail * (noise3(vec3(p.x * 20.0, p.y * 34.0, p.z * 20.0) + 7.0) * (0.0028 + 0.0045 * (1.0 - trunk)) + c.y * 0.0006 - 0.00025 * hole * near * (1.0 - print));
    // the edge of the plates shows through where the cloth is tight: over the chest and round the shoulder cap
    float edge = p.y - (1.350 + 0.42 * max(ax - 0.10, 0.0) + 0.010 * step(bn.z, 0.0)), cup = length(vec2(ax - 0.205, p.y - 1.535) * vec2(1.0, 1.25)) - 0.072;
    o.height += uDetail * (0.0042 * smoothstep(-0.012, 0.010, edge) * (1.0 - smoothstep(0.16, 0.19, ax)) + 0.0040 * smoothstep(0.012, -0.012, cup) * smoothstep(0.30, 0.10, abs(bn.y - 0.55) - 0.2));
    spot = max(smoothstep(0.02, 0.14, u) * smoothstep(0.17, 0.24, ax), smoothstep(0.35, 0.75, abs(bn.x)) * smoothstep(1.22, 1.10, p.y));
    soil = 0.45;
  } else if (part == ${P.PANTS} || part == ${P.SLACKS}) {
    vec4 base = slot(${SLOT.pants}); o.color = base.rgb; o.rough = part == ${P.PANTS} ? 0.55 : 0.80; o.sheen = 0.30;
    vec2 leg = legCoord(q0); u = leg.x; v = leg.y;
    float half_ = part == ${P.PANTS} ? 0.0125 + 0.0065 * base.a : 0.014, x = abs(v) / half_;
    if (base.a > 0.5 && x < 1.3) {
      float k = base.a > 2.5 ? step(x, 0.36) : clamp(floor((1.0 - x) * base.a), 0.0, base.a - 1.0);     // three: side by side, two: one inside the other
      o.color = mix(o.color, k < 0.5 ? slot(${SLOT.pants0}).rgb : k < 1.5 ? slot(${SLOT.pants1}).rgb : slot(${SLOT.pants2}).rgb, 1.0 - above(x, 1.0));
    }
    float stitch = smoothstep(0.0016, 0.0004, abs(abs(v) - half_ - 0.004)) + smoothstep(0.0016, 0.0004, abs(ax - 0.002)) * step(0.93, p.y) * step(0.0, bn.z);
    o.color *= 1.0 - 0.30 * stitch * near; o.color *= 1.0 - 0.72 * vPaint.w;
    o.color *= 1.0 - 0.06 * near * step(0.5, fract((p.y + p.x * 0.5) * 800.0));
    float knee = exp(-pow((u - 0.45) / 0.09, 2.0)), hip = smoothstep(0.90, 1.0, p.y);
    o.height = uDetail * noise3(p * vec3(18.0, 9.0, 18.0)) * 0.0035;
    soil = part == ${P.PANTS} ? 0.8 : 0.1;
    if (part == ${P.PANTS}) {
      float deep = folds(o, vec2((v - ${f(FOLD.leg[0])}) / ${f(FOLD.leg[1])}, u / ${f(FOLD.leg[2])}), 0.5, 0.5, uDetail * (1.0 - smoothstep(0.93, 1.0, p.y)), vec2(dFdx(v), dFdy(v)), vec2(dFdx(u), dFdy(u)));
      o.color *= 1.0 + 0.30 * min(deep, 0.0);
      if (gear.z > 0.5) {   // a hinged brace: two bars beside the knee, straps around the leg, over the pants
        float a = abs(v - 0.10), d = u - 0.45, bars = (1.0 - above(abs(a - 0.080), 0.013)) * (1.0 - above(abs(d), 0.10)), hinge = 1.0 - above(length(vec2(a - 0.080, d)), 0.022);
        float strap = 1.0 - above(abs(abs(d) - 0.086), 0.024), all_ = gear.z > 1.5 ? 1.0 - above(abs(d), 0.105) : max(max(bars, hinge), strap);
        o.color = mix(o.color, gear.z > 1.5 ? slot(${SLOT.under}).rgb : vec3(0.020), all_); o.rough = mix(o.rough, mix(0.62, 0.34, bars), all_); o.height += uDetail * all_ * 0.003 + hinge * 0.002; o.color = mix(o.color, vec3(0.30), hinge * (1.0 - above(length(vec2(a - 0.080, d)), 0.009)));
      }
      spot = max(smoothstep(0.10, 0.03, abs(u - 0.45)) * smoothstep(0.0, 0.05, v), smoothstep(0.07, 0.0, abs(v)) * smoothstep(0.30, 0.10, u) * 0.8); soil *= mix(1.0, 0.12, smoothstep(0.13, 0.06, ax) * smoothstep(0.72, 0.80, p.y));
    } else o.height += uDetail * noise3(vec3(p.x * 16.0, p.y * 52.0 + p.x * 30.0, p.z * 14.0)) * 0.0038 * max(knee * (0.4 + 0.6 * step(bn.z, 0.0)), hip * 0.7);
    
  } else if (part == ${P.SOCK}) {
    vec4 base = slot(${SLOT.sock}); o.color = base.rgb; o.rough = 0.82; o.sheen = 0.35;
    vec2 leg = legCoord(q0); u = leg.x; v = leg.y;
    float at = u - 0.625, k = floor(at / 0.030);
    if (k >= 0.0 && k < base.a) o.color = mix(o.color, k < 0.5 ? slot(${SLOT.sock0}).rgb : slot(${SLOT.sock1}).rgb, stripe(at - k * 0.030, fwidth(u) * 0.75 + 1e-6, 0.004, 0.026));
    int style = int(gear.w + 0.5); vec3 shoe = slot(${SLOT.shoe}).rgb;
    if (style == 1) o.color = mix(o.color, vec3(0.76), above(u, 0.735));
    o.color *= 1.0 - 0.16 * near * (0.5 + 0.5 * sin(v * 2400.0));
    if (style == 2) { float bare = 1.0 - above(u, 0.760); o.color = mix(mix(vec3(0.76), base.rgb, step(0.5, seed)), skin.rgb * mix(0.90, 1.08, noise3(p * 30.0)), bare); o.rough = mix(o.rough, 0.46, bare); o.sheen *= 1.0 - bare; o.skin = bare; }
    if (style == 3) { float wrap = above(u, 0.800); o.color = mix(o.color, vec3(0.74) * (1.0 - 0.2 * smoothstep(0.8, 1.0, abs(sin(u * 240.0 + v * 30.0)))), wrap); }
    soil = 0.7;
  } else if (part == ${P.SHOE}) {
    vec4 shoe = slot(${SLOT.shoe}); vec3 team = slot(${SLOT.jersey}).rgb, dark = vec3(0.022);
    vec3 trim = dot(abs(team - shoe.rgb), vec3(1.0)) > 0.25 ? team : slot(${SLOT.number}).rgb;
    o.color = shoe.rgb; o.rough = 0.42; o.sheen = 0.05;
    if (shoe.a > 0.5) {
      float swash = band(u - 0.030 - 0.22 * max(v - 0.02, 0.0), 0.0, 0.012) * band(v, -0.035, 0.095);
      o.color = mix(o.color, trim, max(swash, (1.0 - above(v, -0.052)) * above(u, 0.03)));
    }
    if (gear.w > 2.5 && shoe.a > 0.5) { float wrap = band(v, -0.09, 0.085 + 0.02 * sin(v * 60.0 + u * 90.0)) * above(u, 0.030); o.color = mix(o.color, vec3(0.74) * (1.0 - 0.22 * smoothstep(0.8, 1.0, abs(sin(v * 200.0 + u * 120.0)))), wrap); o.rough = mix(o.rough, 0.7, wrap); }
    float across = dot(q0 - LEG2, ${v3(J.footX)}), top = smoothstep(0.25, 0.5, bn.y), throat = 0.017 + 0.10 * max(v - 0.05, 0.0);
    float stay = (1.0 - above(abs(across), throat + 0.010)) * band(v, 0.018, 0.112) * top, gap = (1.0 - above(abs(across), throat)) * band(v, 0.014, 0.106) * top;
    float row = (v - 0.016) * 92.0 + abs(across) * 14.0, lace = smoothstep(0.24, 0.30, abs(fract(row) - 0.5)) * gap;
    o.color = mix(o.color, shoe.rgb * 0.62, stay); o.color = mix(o.color, shoe.rgb * 0.22 + 0.01, gap); o.color = mix(o.color, mix(vec3(0.75), trim, step(0.6, seed)), lace * uDetail);
    o.height = uDetail * (0.0016 * lace + 0.0008 * stay + 0.0009 * above(v, 0.150 - across * across * 12.0)); o.color *= 1.0 - 0.25 * near * (1.0 - smoothstep(0.0, 0.0012, abs(v - 0.150 + across * across * 12.0)));
    float sole = 1.0 - above(u, 0.0205);
    o.color = mix(o.color, mix(vec3(0.03), vec3(0.62), shoe.a * step(0.5, seed)), sole); o.color = mix(o.color, dark, 1.0 - above(u, 0.0065)); o.rough = mix(o.rough, 0.5, sole);
    soil = 0.8;
  } else if (part == ${P.SHELL}) {
    vec4 shell = slot(${SLOT.shell}), a = slot(${SLOT.shellA}), b = slot(${SLOT.shellB}), logo = slot(${SLOT.logo}); float metal = slot(${SLOT.mask}).a;
    o.color = shell.rgb; o.rough = shell.a; o.metal = metal; v = ax;
    if (metal > 0.0) o.color *= 0.90 + 0.35 * noise3(p * 1500.0) * near;
    if (a.a > 0.0) { o.color = mix(o.color, b.rgb, 1.0 - above(v, a.a + b.a)); o.color = mix(o.color, a.rgb, 1.0 - above(v, a.a)); o.metal *= above(v, a.a + b.a); }
    if (logo.z > 0.0 && ax > 0.055) {
      vec2 q = (vec2(p.z, p.y) - vec2(-0.024, 1.8050)) / 0.122 + 0.5;                       // the mark looks forward on both sides
      if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 t = texture2D(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw); o.color = o.color * (1.0 - t.a) + t.rgb; o.metal *= 1.0 - t.a; o.rough = mix(o.rough, 0.25, t.a); }
    }
    float inner = 1.0 - above(u, -0.0034);
    o.color = mix(o.color, vec3(0.020), inner); o.rough = mix(o.rough, 0.85, inner); o.metal *= 1.0 - inner;
    soil = 0.25 * (1.0 - inner);
  } else if (part == ${P.MASK} || part == ${P.BULL}) { o.color = slot(${SLOT.mask}).rgb; o.rough = 0.30; o.metal = 0.25; }
  else if (part == ${P.STRAP}) { o.color = vec3(0.72); o.rough = 0.6; }
  else if (part == ${P.VISOR}) { o.color = mix(vec3(0.02, 0.025, 0.03), slot(${SLOT.shell}).rgb * 0.25, 0.3); o.rough = 0.05; o.metal = 0.55; }
  else if (part == ${P.BELT}) { vec3 c = slot(${SLOT.under}).rgb; o.color = mix(slot(${SLOT.figure}).w < 0.5 ? c * 0.6 : vec3(0.02), vec3(0.62), u); o.rough = mix(0.5, 0.28, u); o.metal = u; }
  else if (part == ${P.EYE}) {
    float r = length(vec2(u, v)); o.color = mix(vec3(0.62, 0.58, 0.55), vec3(0.085, 0.040, 0.018), 1.0 - smoothstep(0.0054, 0.0062, r)); o.color = mix(o.color, vec3(0.004), 1.0 - smoothstep(0.0022, 0.0028, r)); o.rough = 0.12;
  } else if (part == ${P.TOWEL}) { o.color = mix(vec3(0.78), slot(${SLOT.jersey}).rgb, band(-v, 0.215, 0.240)); o.rough = 0.95; o.sheen = 0.6; soil = 0.6; }
  else if (part == ${P.CAP}) {
    vec4 c = slot(${SLOT.shell}), pipe = slot(${SLOT.shellA}), logo = slot(${SLOT.logo}); o.color = c.rgb; o.rough = 0.85; o.sheen = 0.4;
    float a = abs(atan(p.x, p.z - 0.012)), seam = min(min(a, abs(a - 1.047)), min(abs(a - 2.094), abs(a - 3.1416))) * length(p.xz - vec2(0.0, 0.012));
    if (slot(${SLOT.figure}).w < 1.5) o.color = mix(o.color, pipe.rgb, (1.0 - smoothstep(0.0012, 0.0024, seam)) * step(0.012, u));
    else o.color *= 1.0 - 0.3 * near * (1.0 - smoothstep(0.0006, 0.0014, seam));
    if (logo.z > 0.0 && p.z > 0.10) { vec2 q = (vec2(p.x, p.y) - vec2(0.0, 1.842)) / 0.046 + 0.5; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 t = texture2D(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw); o.color = o.color * (1.0 - t.a) + t.rgb; } }
  } else if (part == ${P.SHIRT}) {
    vec4 base = slot(${SLOT.jersey}), n1 = slot(${SLOT.outline}); vec3 trim = slot(${SLOT.yoke}).rgb; o.color = base.rgb; o.rough = 0.76; o.sheen = 0.4;
    u = ax > 0.17 ? dot(q0 - ARM0, normalize(ARM1 - ARM0)) : -0.2;
    if (slot(${SLOT.figure}).w < 1.5) {
      float sleeve = above(u, 0.012) * (1.0 - above(dot(q0 - ARM0, vec3(-0.766, -0.643, 0.0)), 0.072));
      float s = sleeve > 0.5 ? atan(p.z + 0.018, dot(q0 - ARM0, vec3(0.766, 0.643, 0.0))) * 1.432 : p.x / 0.052;    // a quarter turn of the sleeve is 2.25 stripes
      float w = fwidth(s) * 0.75 + 1e-5, t = abs(fract(s) - 0.5);
      o.color = mix(o.color, trim, smoothstep(-w, w, t - 0.25) );
      if (bn.z < -0.3 && n1.a > -0.5) { vec2 q = vec2(-p.x, p.y - 1.40); float box = band(abs(q.x), -1.0, 0.055) * band(abs(q.y), -1.0, 0.075); o.color = mix(o.color, trim, box); o.color = mix(o.color, base.rgb, number(q, 0.150, -1.0, n1.a, 1.0).x); }
      if (bn.z > 0.3) { vec2 q = vec2(p.x - 0.075, p.y - 1.385); o.color = mix(o.color, trim, band(abs(q.x), -1.0, 0.034) * band(abs(q.y), -1.0, 0.040)); }
    }
    o.height = uDetail * (noise3(vec3(p.x * 22.0 + p.y * 9.0, p.y * 9.0, p.z * 18.0)) * 0.0080 + noise3(p * 45.0) * 0.0020);
    o.color = mix(o.color, slot(${SLOT.collar}).rgb, max(1.0 - above(v, 0.022), above(u, 0.190) * step(0.19, ax)));
    if (bn.z > 0.0) o.color *= 1.0 - 0.45 * (1.0 - smoothstep(0.0008, 0.0022, ax)) * step(1.37, p.y);
    o.color *= 1.0 - 0.72 * vPaint.w;
  }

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

/** Material for the picture. uniforms is shared by all levels of detail. */
export function athleteMaterial(header, uniforms) {
  const P = header.paint, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide });   // both sides: a lifted arm shows the inside of the jersey
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = swap(s.vertexShader, {
      '#include <common>': '#include <common>\n' + vertexHead(P, header) + vertexVaryings, ...skinned,
      '#include <project_vertex>': '#include <project_vertex>\n vBind = athBind; vBindNormal = normal; vTwist = aWho.y; vPaint = vec4(aPaint.yz * 1e-4, mod(aPaint.w, 256.0) / 255.0, floor(aPaint.w / 256.0) * 0.01); vId = ivec2(int(aPaint.x + 0.5), int(aWho.x + 0.5));',
    });
    s.fragmentShader = swap(s.fragmentShader, {
      '#include <common>': '#include <common>\n' + fragmentHead(P, header.joints),
      '#include <color_fragment>': 'Paint pt = Paint(vec3(1.0), 0.8, 0.0, 0.0, 0.0, 0.0, vec2(0.0)); uniformPaint(pt); diffuseColor.rgb = pt.color;',
      '#include <roughnessmap_fragment>': 'float roughnessFactor = clamp(pt.rough, 0.04, 1.0);',
      '#include <metalnessmap_fragment>': 'float metalnessFactor = pt.metal;',
      // A side counts as the inside only when the smooth normal says so too: thinned meshes have a few folded slivers.
      '#include <normal_fragment_begin>': `vec3 normal = normalize(vNormal);
        bool inner = !gl_FrontFacing && dot(normal, normalize(vViewPosition)) < -0.12;
        if (inner) { normal = -normal; diffuseColor.rgb *= 0.35; }
        vec3 nonPerturbedNormal = normal;`,
      '#include <normal_fragment_maps>': 'if (!inner) normal = tilt(normal, -vViewPosition, pt.height, pt.slope);',
      '#include <lights_fragment_end>': `#include <lights_fragment_end>
        float sky = vPaint.z;
        reflectedLight.indirectDiffuse *= mix(sky, 1.0, 0.10); reflectedLight.indirectSpecular *= sky * sky; reflectedLight.directDiffuse *= mix(1.0, sky, 0.45); reflectedLight.directSpecular *= mix(1.0, sky, 0.6);
        float facing = saturate(dot(normal, geometryViewDir)), rim = pow(1.0 - facing, 3.0);
        // cloth fibres catch light at a glancing angle; skin lets a little red through where light falls off
        reflectedLight.indirectDiffuse += (reflectedLight.directDiffuse * 0.8 + reflectedLight.indirectDiffuse) * rim * pt.sheen;
        reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.10, 0.97, 0.93), pt.skin);
        reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * vec3(0.22, 0.05, 0.02) * pt.skin;`,
    });
  };
  return m;
}

/** Material for shadow maps: the same body, no paint. */
export function athleteDepthMaterial(header, uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBones: uniforms.uBones, uLook: uniforms.uLook });
    s.vertexShader = swap(s.vertexShader, { '#include <common>': '#include <common>\n' + vertexHead(header.paint, header), '#include <begin_vertex>': 'athlete(); vec3 transformed = athPosition - normalize(athNormal) * 0.006;' });   // a little thinner than the man, so he does not speckle himself
  };
  return m;
}
