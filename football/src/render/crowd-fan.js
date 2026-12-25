// One spectator: a small lofted figure whose joints are placed by the vertex shader, plus the GLSL that decides
// what each fan is doing. The same figure is drawn up close as geometry and, once at load, into the picture atlas
// that the thousands of far fans are cut from, so near and far fans always match.
import * as THREE from 'three';

export const PART = { torso: 0, head: 1, armL: 2, foreL: 3, armR: 4, foreR: 5, thighL: 6, shinL: 7, thighR: 8, shinR: 9, footL: 10, footR: 11, hair: 12, brim: 13, towel: 14 };
const MASK = { shirt: 0, skin: 1, accent: 2, legs: 3, hair: 4, head: 5, sleeve: 6, towel: 7, shoe: 8 };

/** detail 0 = close-up figure, 1 = lighter one for phones. */
export function fanGeometry(detail = 0) {
  const pos = [], nor = [], info = [], idx = [];
  const vert = (x, y, z, nx, ny, nz, part, mask, ao) => { pos.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; nor.push(nx / l, ny / l, nz / l); info.push(part, mask, ao * 255); return pos.length / 3 - 1; };

  /** Rings swept along y. ring = [y, radius x, radius z, offset z, ao]. mask is a value or a function of (segment, side). */
  const loft = (part, rings, sides, mask, { square = 2, capTop = false } = {}) => {
    const at = (r, i) => {
      const t = ((i + 0.5) / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), k = Math.pow(Math.pow(Math.abs(c), square) + Math.pow(Math.abs(s), square), -1 / square);
      const nose = r[5] && Math.abs(c) < 0.01 && s > 0 ? r[5] : 0;
      return [r[1] * c * k, r[0], r[2] * s * k + r[3] + nose, c / Math.max(0.01, r[1]), s / Math.max(0.01, r[2])];
    };
    for (let j = 0; j < rings.length - 1; j++) {
      const a = rings[j], b = rings[j + 1], groups = new Map();
      const slope = (a[1] + a[2] - b[1] - b[2]) / 2 / (Math.abs(b[0] - a[0]) || 0.01);
      for (let i = 0; i < sides; i++) {
        const m = typeof mask === 'function' ? mask(j, i, sides) : mask;
        const g = groups.get(m) || groups.set(m, new Map()).get(m);
        const v = (r, k) => {
          const key = (r === a ? 0 : 1) * 100 + (k % sides); if (g.has(key)) return g.get(key);
          const q = at(r, k), l = Math.hypot(q[3], q[4]); const n = vert(q[0], q[1], q[2], q[3] / l, slope, q[4] / l, part, m, r[4]); g.set(key, n); return n;
        };
        const p0 = v(a, i), p1 = v(a, i + 1), p2 = v(b, i + 1), p3 = v(b, i); idx.push(p0, p2, p1, p0, p3, p2);
      }
    }
    if (capTop) {
      const r = rings[rings.length - 1], m = typeof mask === 'function' ? mask(rings.length - 2, 0, sides) : mask, first = [];
      for (let i = 0; i < sides; i++) { const q = at(r, i); first.push(vert(q[0], q[1], q[2], 0, 1, 0, part, m, r[4])); }
      for (let i = 1; i < sides - 1; i++) idx.push(first[0], first[i + 1], first[i]);
    }
  };

  const hi = detail === 0;
  // shirt: hangs a little loose at the hem, broad at the shoulders
  loft(PART.torso, hi
    ? [[-0.11, 0.168, 0.128, 0.004, 0.45], [0.02, 0.170, 0.126, 0.008, 0.62], [0.17, 0.162, 0.120, 0.010, 0.82], [0.31, 0.180, 0.126, 0.004, 1], [0.415, 0.186, 0.112, -0.004, 1], [0.475, 0.140, 0.086, -0.010, 0.95], [0.515, 0.066, 0.062, -0.006, 0.75]]
    : [[-0.11, 0.168, 0.128, 0.004, 0.5], [0.12, 0.164, 0.122, 0.010, 0.8], [0.36, 0.187, 0.122, 0, 1], [0.475, 0.135, 0.084, -0.010, 0.95], [0.515, 0.066, 0.062, -0.006, 0.75]], hi ? 10 : 6, MASK.shirt, { square: 2.5 });
  loft(PART.torso, [[0.49, 0.054, 0.056, -0.004, 0.55], [0.60, 0.048, 0.054, 0.012, 0.6]], hi ? 6 : 4, MASK.skin);

  // head: chin, cheeks, brow, crown. Hair, beard, cap and face are drawn on it by the shader.
  loft(PART.head, hi
    ? [[-0.118, 0.028, 0.034, 0.038, 0.6], [-0.090, 0.050, 0.062, 0.026, 0.78], [-0.040, 0.069, 0.088, 0.008, 0.95, 0.014], [0.018, 0.076, 0.098, 0, 0.92, 0.004], [0.062, 0.077, 0.098, -0.004, 1], [0.104, 0.056, 0.072, -0.010, 1], [0.124, 0.020, 0.026, -0.012, 1]]
    : [[-0.116, 0.034, 0.042, 0.032, 0.65], [-0.050, 0.068, 0.086, 0.010, 0.92, 0.012], [0.045, 0.078, 0.099, -0.002, 1], [0.100, 0.056, 0.074, -0.008, 1], [0.124, 0.020, 0.026, -0.012, 1]], hi ? 10 : 6, MASK.head, { capTop: hi });
  // long hair falls behind the neck; the shader folds it away on fans who do not have it
  loft(PART.hair, [[-0.20, 0.070, 0.030, -0.075, 0.7], [-0.06, 0.082, 0.050, -0.060, 0.85], [0.06, 0.080, 0.070, -0.035, 1]], hi ? 7 : 4, MASK.hair);
  // cap brim
  for (const s of [1, -1]) {
    const a = vert(-0.068, 0.050, 0.070, 0, s, 0.2, PART.brim, MASK.accent, 1), b = vert(0.068, 0.050, 0.070, 0, s, 0.2, PART.brim, MASK.accent, 1);
    const c = vert(0.048, 0.036, 0.165, 0, s, 0.2, PART.brim, MASK.accent, 0.9), d = vert(-0.048, 0.036, 0.165, 0, s, 0.2, PART.brim, MASK.accent, 0.9);
    s > 0 ? idx.push(a, d, c, a, c, b) : idx.push(a, c, d, a, b, c);
  }

  // limbs: y runs 0..1 from joint to joint
  const ls = hi ? 6 : 4;
  for (const [arm, fore, thigh, shin, foot] of [[PART.armL, PART.foreL, PART.thighL, PART.shinL, PART.footL], [PART.armR, PART.foreR, PART.thighR, PART.shinR, PART.footR]]) {
    loft(arm, hi ? [[-0.16, 0.030, 0.030, 0, 0.95], [-0.02, 0.064, 0.066, 0, 1], [0.28, 0.064, 0.064, 0, 0.9], [0.64, 0.063, 0.063, 0, 0.8]] : [[-0.12, 0.045, 0.045, 0, 1], [0.62, 0.066, 0.066, 0, 0.85]], ls, MASK.shirt);
    loft(arm, [[0.60, 0.047, 0.047, 0, 0.7], [1.02, 0.041, 0.041, 0, 0.95]], ls, MASK.sleeve);
    loft(fore, hi ? [[-0.03, 0.042, 0.042, 0, 0.95], [0.35, 0.043, 0.043, 0, 1], [1.0, 0.029, 0.029, 0, 1]] : [[-0.02, 0.043, 0.043, 0, 1], [1.0, 0.031, 0.031, 0, 1]], ls, MASK.sleeve);
    loft(fore, hi ? [[0.97, 0.027, 0.025, 0, 0.9], [1.12, 0.043, 0.030, 0, 1], [1.36, 0.041, 0.026, 0, 1], [1.50, 0.020, 0.015, 0, 1]] : [[0.98, 0.033, 0.026, 0, 1], [1.45, 0.034, 0.022, 0, 1]], ls, MASK.skin, { capTop: !hi });
    loft(thigh, hi ? [[-0.12, 0.080, 0.085, 0, 0.35], [0.45, 0.080, 0.082, 0, 0.55], [1.05, 0.060, 0.062, 0, 0.75]] : [[-0.08, 0.084, 0.086, 0, 0.4], [1.05, 0.060, 0.062, 0, 0.75]], hi ? 6 : 4, MASK.legs);
    loft(shin, hi ? [[-0.03, 0.060, 0.062, 0, 0.7], [0.4, 0.058, 0.060, 0, 0.5], [1.0, 0.050, 0.052, 0, 0.35]] : [[-0.02, 0.060, 0.062, 0, 0.7], [1.0, 0.050, 0.052, 0, 0.35]], hi ? 6 : 4, MASK.legs);
    if (hi) loft(foot, [[0, 0.048, 0.120, 0.055, 0.3], [0.07, 0.040, 0.085, 0.030, 0.35]], 6, MASK.shoe, { capTop: true });
  }

  // rally towel: a strip whose x is across and y runs 0..1 from the hand outward; both faces
  const seg = hi ? 5 : 3;
  for (const s of [1, -1]) {
    const row = []; for (let j = 0; j <= seg; j++) row.push([vert(-0.5, j / seg, 0, 0, 0, s, PART.towel, MASK.towel, 1), vert(0.5, j / seg, 0, 0, 0, s, PART.towel, MASK.towel, 1)]);
    for (let j = 0; j < seg; j++) { const [a, b] = row[j], [d, c] = row[j + 1]; s > 0 ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aInfo', new THREE.BufferAttribute(new Uint8Array(info), 3, false));
  g.setIndex(idx);
  return g;
}

/** What every fan is doing, from his own random numbers, the mood of his side of the building and the clock. */
export const FAN_GLSL = /* glsl */`
uniform vec4 uMood[64];      // half a second of memory each for home (0..31) and away (32..63): standing, clapping, cheering, dismay
uniform vec3 uFocus;         // where the last reaction started (x, z) and how fast it spreads, m/s
uniform vec4 uWave;          // the wave: position 0..1 around the bowl, strength, width, jump energy
uniform vec4 uHabit;         // towels, clap rate Hz, gaze x, gaze z

vec4 seatRandom(float seat) {
  uint n = uint(seat) * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; n = (n >> 22u) ^ n;
  uvec4 v = uvec4(n, n * 1664525u + 1013904223u, n * 22695477u + 1u, n * 1103515245u + 12345u); v ^= v >> 15u;
  return vec4(v & 65535u) / 65535.;
}
float on(float a, float x) { return smoothstep(a - .05, a + .05, x * 1.1 - .05); }

/** Mood as it has reached this point: news travels outward from where the play happened. */
vec4 moodAt(vec3 p, float away, float r) {
  float s = clamp((distance(p.xz, uFocus.xy) / uFocus.z + r * .45) * 15., 0., 30.), i = floor(s); int k = int(i + away * 32.);
  return mix(uMood[k], uMood[k + 1], s - i);
}
float waveAt(vec3 p) {
  float a = atan(p.z * .585, p.x) * ${(1 / (2 * Math.PI)).toFixed(6)}, d = abs(fract(a - uWave.x + .5) - .5);
  return smoothstep(uWave.z, uWave.z * .35, d) * uWave.y;
}
struct Fan { float stand, clap, up, sad, towel, idle, beat, sway; };
Fan fanDoing(vec4 r, float passion, vec4 mood, float wave, float t) {
  Fan f; float eager = r.x * mix(1.4, .74, passion);
  f.up = max(on(eager, mood.z), wave);
  f.clap = on(eager, mood.z + mood.y) * (1. - f.up);
  f.sad = on(1. - eager * .7, mood.w) * (1. - f.up) * (1. - f.clap);
  f.stand = max(on(r.y * mix(1.25, .7, passion), mood.x), max(f.up, wave));
  f.towel = on(fract(r.y * 5.7 + r.x), uHabit.x) * f.stand * (1. - wave) * (1. - f.sad);
  f.idle = abs(fract(t * (.012 + .018 * r.z) + r.w * 6.4) * 2. - 1.);               // drifts between resting poses, no longer in one than in another
  f.beat = t * mix(.85, 1.15, r.z) * uHabit.y + r.w;                                // his own clapping time
  f.sway = sin(t * (.6 + .7 * r.w) + r.z * 30.) * .5 + sin(t * (1.3 + r.x) + r.y * 20.) * .3;
  return f;
}
float hop(vec4 r, float t) { return abs(sin((t * (1.55 + .5 * r.z) + r.w) * 3.14159)); }
`;

/** Joint placement for the close-up figure. Needs FAN_GLSL. Everything is in the fan's own frame: +z toward the field, +x his left. */
export const BODY_GLSL = /* glsl */`
attribute vec3 aInfo;
const float UPPER = .285, FORE = .25;
const vec3 SHOULDER = vec3(.176, .435, -.004);

void armTargets(float s, Fan f, vec4 r, float t, out vec3 e, out vec3 h) {
  bool right = s < 0.;
  // resting: hands on thighs when seated, by the sides when standing, or folded, or holding a drink
  vec3 e0 = mix(vec3(.25, -.25, .06), vec3(.235, -.275, -.02), f.stand), h0 = mix(vec3(.12, -.35, .29), vec3(.225, -.52, .07), f.stand);
  float fold = smoothstep(.30, .22, f.idle), cup = right ? smoothstep(.82, .90, f.idle) : 0.;
  e = mix(e0, vec3(.235, -.235, .10), fold); h = mix(h0, right ? vec3(-.05, -.225, .19) : vec3(-.05, -.275, .215), fold);
  e = mix(e, vec3(.225, -.25, .07), cup); h = mix(h, vec3(.11, -.09, .27), cup);
  // clapping in front of the chest
  float open = pow(.5 + .5 * cos(f.beat * 6.28318), 1.6);
  e = mix(e, vec3(.235, -.17, .15), f.clap); h = mix(h, vec3(.012 + .15 * open, -.02 + .03 * r.x, .335), f.clap);
  // dismay: hands on the head, arms spread, or just hanging
  if (f.sad > 0.) {
    vec3 es = r.z < .5 ? vec3(.37, .10, .08) : r.z < .72 ? vec3(.27, -.20, .05) : e0, hs = r.z < .5 ? vec3(.085, .255, .02) : r.z < .72 ? vec3(.42, -.15, .24) : h0;
    e = mix(e, es, f.sad); h = mix(h, hs, f.sad);
  }
  // cheering, five ways
  if (f.up > 0.) {
    float b = f.beat * 6.28318, shake = sin(b * 1.7 + s); vec3 eu, hu;
    if (r.z < .46) { eu = vec3(.32, .19 + .02 * shake, .03); hu = vec3(.40 + .05 * shake, .45, .03 + .04 * shake); }
    else if (r.z < .68) { float p = right ? .5 + .5 * sin(b) : .1; eu = vec3(.27, .02 + .16 * p, .14); hu = vec3(.21, .19 + .24 * p, .17); }
    else if (r.z < .88) { eu = vec3(.25, .18, .07); hu = vec3(.02 + .17 * open, .43, .06); }
    else { eu = right ? vec3(.235, .25, .03) : vec3(.27, -.16, .12); hu = right ? vec3(.21, .53, .04 + .03 * shake) : vec3(.2, .06, .24); }
    e = mix(e, eu, f.up); h = mix(h, hu, f.up);
  }
  if (right && f.towel > 0.) { float w = f.beat * 7.5; e = mix(e, vec3(.25, .22, .02), f.towel); h = mix(h, vec3(.22 + .09 * cos(w), .47, .02 + .10 * sin(w)), f.towel); }
}

/** Local position and normal of a vertex, posed. girth widens, female narrows the shoulders. look = head yaw, pitch. */
void fanVertex(Fan f, vec4 r, float t, vec2 look, bool longHair, bool cap, float girth, float female, out vec3 P, out vec3 N) {
  int part = int(aInfo.x + .5); vec3 q = position, n = normal;
  float slump = f.sad * step(.72, r.z), forward = smoothstep(.52, .62, f.idle) * smoothstep(.72, .66, f.idle);   // elbows-on-knees phase
  float lean = mix(mix(-.10, .16, r.w) + forward * .45, .03, f.stand) * (1. - f.clap * .5) + slump * .30 - f.up * .06 + f.towel * .02;
  float sway = f.sway * mix(.018, .035, f.stand), twist = f.sway * .10 + look.x * .35;
  vec3 pelvis = mix(vec3(0., .52, -.06), vec3(sway * .6, .945, -.02), f.stand);
  vec3 S = normalize(vec3(sway, 1., lean)), Xt = normalize(vec3(cos(twist), -sway * cos(twist), -sin(twist))), Zt = cross(Xt, S);
  vec3 wide = vec3(girth * mix(1., .93, female), 1., girth);
  if (part == ${PART.torso}) {
    q.x *= wide.x * mix(1., mix(1.04, .90, smoothstep(.05, .4, q.y)), female); q.z *= girth;
    q.z += (girth - 1.) * .30 * smoothstep(.0, .12, q.y) * smoothstep(.40, .16, q.y) * step(0., q.z);
    q.z += female * .020 * smoothstep(.20, .30, q.y) * smoothstep(.42, .34, q.y) * step(.05, q.z);
    P = pelvis + S * q.y + Xt * q.x + Zt * q.z; N = Xt * n.x + S * n.y + Zt * n.z; return;
  }
  if (part == ${PART.head} || part == ${PART.hair} || part == ${PART.brim}) {
    if ((part == ${PART.hair} && !longHair) || (part == ${PART.brim} && !cap)) q = vec3(0., 0., -.02);
    float a = look.x * .75 + f.sway * .05, p = look.y - slump * .55 + f.up * .22 - f.sad * .08 + forward * .28, ca = cos(a), sa = sin(a), cp = cos(p), sp = sin(p);
    vec3 X = Xt * ca - Zt * sa, Z = Xt * sa + Zt * ca, Y = S * cp - Z * sp; Z = Z * cp + S * sp;
    vec3 c = pelvis + S * .632 + Zt * .026;
    if (cap && part == ${PART.head}) q *= 1. + .07 * smoothstep(.02, .06, q.y);
    P = c + X * q.x + Y * q.y + Z * q.z; N = X * n.x + Y * n.y + Z * n.z; return;
  }
  vec3 a0, a1; float len = 1., s = (part == ${PART.armL} || part == ${PART.foreL} || part == ${PART.thighL} || part == ${PART.shinL} || part == ${PART.footL}) ? 1. : -1.;
  if (part == ${PART.towel}) s = -1.;
  if (part <= ${PART.foreR} || part == ${PART.towel}) {
    vec3 sh = SHOULDER; sh.x *= wide.x * mix(1., .92, female);
    vec3 e, h; armTargets(s, f, r, t, e, h);
    vec3 j0 = vec3(sh.x, 0., 0.), j1 = j0 + normalize(e - j0) * UPPER, j2 = j1 + normalize(h - j1) * FORE;
    vec3 o = pelvis + S * SHOULDER.y + Zt * SHOULDER.z; j0.x *= s; j1.x *= s; j2.x *= s;
    vec3 w0 = o + Xt * j0.x + S * j0.y + Zt * j0.z, w1 = o + Xt * j1.x + S * j1.y + Zt * j1.z, w2 = o + Xt * j2.x + S * j2.y + Zt * j2.z;
    if (part == ${PART.towel}) {
      float w = f.beat * 7.5, u = q.y; vec3 out1 = normalize(vec3(cos(w - u * 1.1), .10 - .22 * u, sin(w - u * 1.1))), side = vec3(0., 1., 0.);
      side = normalize(side + .5 * out1.zxy * sin(u * 5. + w * 2.)); P = w2 + (w2 - w1) * .35 + (out1 * u * .44 + side * q.x * (.07 + .17 * u)) * step(.01, f.towel); N = normalize(cross(out1, side) + vec3(0., .6, 0.)); return;
    }
    if (part == ${PART.armL} || part == ${PART.armR}) { a0 = w0; a1 = w1; len = UPPER; q.xz *= mix(1., girth, .6) * mix(1., .86, female); } else { a0 = w1; a1 = w2; len = FORE; q.xz *= mix(1., .88, female); }
  } else {
    vec3 hip = pelvis + vec3(.092 * s, -.02, 0.), knee = mix(vec3(.13 * s, .50, .36), vec3(.105 * s, .50, .03), f.stand), ankle = mix(vec3(.13 * s, .09, .33), vec3(.115 * s, .085, -.02), f.stand);
    if (part == ${PART.footL} || part == ${PART.footR}) { P = ankle + q + vec3(0., -.085, 0.); N = n; return; }
    if (part == ${PART.thighL} || part == ${PART.thighR}) { a0 = hip; a1 = knee; q.xz *= mix(1., girth, .7); } else { a0 = knee; a1 = ankle; }
    len = distance(a0, a1);
  }
  vec3 D = normalize(a1 - a0), Z = normalize(cross(vec3(1., 0., 0.), D)), X = cross(D, Z);
  P = a0 + D * q.y * len + X * q.x + Z * q.z; N = X * n.x + D * n.y + Z * n.z;
}
`;
export { MASK };
