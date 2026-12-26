// Paint for the man himself and what he wears on his head: skin, face, hair, gloves and sleeves on bare arms, eyes, helmet,
// face mask, chin strap, visor, cap. GLSL, see athlete-parts.js for the shape of a paint function.
import { SLOT, ARM } from './athlete-look.js';
import { NAME, WORDS } from './athlete-atlas.js';
import { f, OPEN, SHUT } from './athlete-parts.js';

export const headPaint = (P) => /* glsl */`
uniform sampler2D uRelief, uMarks, uWords;
const vec3 SHELL = vec3(0.0, 1.772, 0.027);       // centre of the helmet
void paintSkin(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}

// Normal of the smooth shell under p: the gradient of _form() in tools/model/helmet.py. Worked out here and not taken from
// the mesh, so that a lamp mirrored in the lacquer stays a clean dot at any size.
vec3 shellNormal(vec3 p) {
  vec3 q = p - SHELL; vec2 t = clamp(q.yz / 0.06 + 0.5, 0.0, 1.0), s = t * t * (3.0 - 2.0 * t), ds = 100.0 * t * (1.0 - t);
  const vec2 LO = vec2(${f(1 / 0.250 ** 2)}, ${f(1 / 0.1400 ** 2)}), HI = vec2(${f(1 / 0.1440 ** 2)}, ${f(1 / 0.1365 ** 2)}); const float SIDE = ${f(1 / 0.1200 ** 2)};
  vec2 k = mix(LO, HI, s), dk = (HI - LO) * ds;
  float low = min(q.y, 0.0), tuck = 1.0 + 52.0 * low * low * (1.0 - s.y), A = q.x * q.x * SIDE, B = q.y * q.y * k.x, z2 = q.z * q.z, D = z2 * k.y * tuck, g = 1.0 - 0.20 * A;
  return normalize(vec3((1.0 - 0.20 * (D + B)) * 2.0 * q.x * SIDE, g * (2.0 * q.y * k.x + q.y * q.y * dk.x + z2 * k.y * 104.0 * low * (1.0 - s.y)), g * (2.0 * q.z * k.y * tuck + z2 * (dk.y * tuck - k.y * 52.0 * low * low * ds.y))));
}

void paintShell(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 shell = slot(${SLOT.shell}), a = slot(${SLOT.shellA}), b = slot(${SLOT.shellB}), logo = slot(${SLOT.logo}), plate = slot(${SLOT.plate}), word = slot(${SLOT.word}); float metal = slot(${SLOT.mask}).a;
  if (u < -0.0046) {                                                       // inside: dark foam, and the cushions at the jaw in glossy vinyl
    float cushion = 1.0 - smoothstep(-0.045, -0.040, u), light = step(0.55, fract(seed * 7.0));
    o.color = mix(vec3(0.016), mix(vec3(0.030, 0.031, 0.034), vec3(0.50, 0.50, 0.49), light), cushion); o.rough = mix(0.9, 0.42, cushion);
    ${SHUT}
    return;
  }
  // the pictures of tools/model/helmet.py, seen from the ear; the right side is the mirror image
  vec3 d = normalize(q0 - SHELL), n = shellNormal(q0), e = n + vec3(1.0, 0.0, 0.0);
  vec2 at = d.zy * 0.485 / (1.0 + d.x); vec3 r = texture2D(uRelief, 0.5 + at).rgb; vec2 m = texture2D(uMarks, 0.5 + at).rg, g = (r.xy * 255.0 - 128.0) / 127.0;
  n = normalize(n + (vec3(0.0, 1.0, 0.0) - e * (n.y / e.x)) * g.x + (vec3(0.0, 0.0, 1.0) - e * (n.z / e.x)) * g.y); n.x *= side;
  o.turn = mix(bn, n, smoothstep(0.35, 0.75, dot(bn, n)));                  // on the cut edges the mesh knows better
  o.color = shell.rgb; o.rough = shell.a; o.metal = metal;
  if (a.a > 0.0) { float out_ = above(ax, a.a + b.a), in_ = above(ax, a.a); o.color = mix(mix(a.rgb, b.rgb, in_), o.color, out_); o.metal *= out_; }
  if (logo.z > 0.0 && ax > 0.055) {
    vec2 q = (p.zy - vec2(-0.022, 1.8060)) / 0.122 + 0.5;                 // the mark looks forward on both sides
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 t = texture2D(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw); o.color = o.color * (1.0 - t.a) + t.rgb; o.metal *= 1.0 - t.a; }
  }
  // flakes in the lacquer: each one a tiny mirror of its own
  if (o.metal > 0.01) { vec3 c = floor(p * 1500.0), h = vec3(hash31(c), hash31(c + 7.0), hash31(c + 13.0)) - 0.5; o.turn = normalize(o.turn + h * 0.34 * near * o.metal); o.color *= 1.0 + 0.5 * h.x * near; }
  // his number on the back, one on each side of the ridge
  float pale = step(dot(shell.rgb, vec3(0.3, 0.6, 0.1)), 0.22);
  if (p.z < -0.05 && abs(p.y - 1.7420) < 0.020 && word.a > -0.5) { vec4 n0 = slot(${SLOT.number}), n1 = slot(${SLOT.outline}); o.color = mix(o.color, mix(vec3(0.02), vec3(0.80), pale), number(vec2(side * 0.0730 - p.x, p.y - 1.7420), 0.0350, n0.a, n1.a, slot(${SLOT.yoke}).a).x); }
  // rubber bumpers: the team's word at the brow and at the nape
  o.color = mix(o.color, plate.rgb, m.x); o.metal *= 1.0 - m.x; float coat = 1.0 - m.x;
  if (m.x > 0.5) {
    vec2 q = p.z > 0.0 ? vec2(p.x / 0.0760, (p.y - 1.8085 + 0.9 * ax * ax) / 0.0190) : vec2(-p.x / 0.0800, (p.y - 1.6990 - 1.0 * ax * ax) / 0.0170); q = vec2(q.x + 0.5, 0.5 - q.y);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float s = (texture2D(uWords, vec2(q.x, (plate.a + clamp(q.y, 0.03, 0.97)) / ${f(WORDS)})).r - 0.50196) * ${f(NAME.reach * 2)}, px = clamp(fwidth(q.y) * ${f(NAME.h)}, 0.4, 3.0); o.color = mix(o.color, word.rgb, smoothstep(-px, px, s)); }
  }
  o.rough = mix(o.rough, 0.46, m.x);
  // screws and studs
  float steel = m.y; o.color = mix(o.color, vec3(0.55, 0.56, 0.58), steel); o.metal = mix(o.metal, 0.9, steel); o.rough = mix(o.rough, 0.32, steel);
  // paint of other helmets, more with every hit
  float roll = (fract(seed * 13.0) - 0.5) * 0.9 + 0.25 * side, hit = slot(${SLOT.head}).w; vec2 q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * at;
  float scar = smoothstep(1.0 - hit, 1.03 - hit, texture2D(uMarks, 0.5 + q).b) * (1.0 - steel);
  o.color = mix(o.color, mix(vec3(0.05), vec3(0.62, 0.61, 0.58), pale), scar * 0.62); o.rough = mix(o.rough, 0.55, scar); o.metal *= 1.0 - scar;
  o.color *= smoothstep(0.02, 0.55, r.z); o.rough = mix(0.9, o.rough, smoothstep(0.0, 0.4, r.z)); o.coat = metal * coat * smoothstep(0.1, 0.5, r.z);
  soil = 0.12;
  ${SHUT}
}

// v: 0 wire, 0.1 the clips that hold it, 0.2 their screws
void paintMask(inout Paint o, inout Where w) {
  ${OPEN}
  vec3 coat = slot(${SLOT.mask}).rgb; o.color = mix(vec3(dot(coat, vec3(0.3, 0.6, 0.1))), coat, 0.86) * 0.78; o.rough = 0.24;
  if (v > 0.15) { o.color = vec3(0.50, 0.51, 0.53); o.metal = 0.9; o.rough = 0.34; } else if (v > 0.05) { o.color = slot(${SLOT.plate}).rgb * 0.7; o.rough = 0.36; }
  else { float chip = smoothstep(0.90 - 0.10 * slot(${SLOT.head}).w, 0.93, noise3(p * vec3(330.0, 420.0, 330.0) + seed * 30.0)) * near; o.color = mix(o.color, vec3(0.30), chip * 0.7); }
  ${SHUT}
}

// u: 0 webbing, 0.1 cup, 0.2 buckle, 0.3 stud; v: across the webbing
void paintStrap(inout Paint o, inout Where w) {
  ${OPEN}
  vec3 web = step(0.30, fract(seed * 5.0)) > 0.5 ? vec3(0.70, 0.70, 0.68) : vec3(0.030);
  if (u < 0.05) { o.color = web * (1.0 - 0.22 * near * smoothstep(0.2, 0.9, sin((p.y + p.z) * 2600.0) * sin(v * 60.0))) * (1.0 - 0.25 * smoothstep(0.36, 0.42, abs(v))); o.rough = 0.72; o.sheen = 0.2; }
  else if (u < 0.15) {                                                       // hard cup with a row of holes
    float hole = 1.0 - smoothstep(0.0021, 0.0027, length(vec2(abs(abs(p.x) - 0.0125) - 0.0065, p.y - 1.6560))); o.color = mix(web * 0.96, vec3(0.012), hole); o.rough = 0.38;
  } else if (u < 0.25) { o.color = vec3(0.022); o.rough = 0.35; } else { o.color = vec3(0.55, 0.56, 0.58); o.metal = 0.9; o.rough = 0.3; }
  ${SHUT}
}

void paintVisor(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = mix(vec3(0.012, 0.014, 0.018), slot(${SLOT.shell}).rgb * 0.25, 0.2); o.rough = 0.05; o.metal = 0.35;
  ${SHUT}
}

void paintEye(inout Paint o, inout Where w) {
  ${OPEN}
  float r = length(vec2(u, v)); o.color = mix(vec3(0.62, 0.58, 0.55), vec3(0.085, 0.040, 0.018), 1.0 - smoothstep(0.0054, 0.0062, r)); o.color = mix(o.color, vec3(0.004), 1.0 - smoothstep(0.0022, 0.0028, r)); o.rough = 0.12;
  ${SHUT}
}

void paintCap(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 c = slot(${SLOT.shell}), pipe = slot(${SLOT.shellA}), logo = slot(${SLOT.logo}); o.color = c.rgb; o.rough = 0.85; o.sheen = 0.4;
  float a = abs(atan(p.x, p.z - 0.012)), seam = min(min(a, abs(a - 1.047)), min(abs(a - 2.094), abs(a - 3.1416))) * length(p.xz - vec2(0.0, 0.012));
  if (slot(${SLOT.figure}).w < 1.5) o.color = mix(o.color, pipe.rgb, (1.0 - smoothstep(0.0012, 0.0024, seam)) * step(0.012, u));
  else o.color *= 1.0 - 0.3 * near * (1.0 - smoothstep(0.0006, 0.0014, seam));
  if (logo.z > 0.0 && p.z > 0.10) { vec2 q = (vec2(p.x, p.y) - vec2(0.0, 1.842)) / 0.046 + 0.5; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 t = texture2D(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw); o.color = o.color * (1.0 - t.a) + t.rgb; } }
  ${SHUT}
}
`;
