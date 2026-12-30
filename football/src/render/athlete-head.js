// Paint for the man himself and what he wears on his head: skin, face, hair, gloves and sleeves on bare arms, eyes, helmet,
// face mask, chin strap, visor, cap. GLSL, see athlete-parts.js for the shape of a paint function.
import { SLOT, ARM, EDGE } from './athlete-look.js';
import { NAME, WORDS } from './athlete-atlas.js';
import { f, OPEN, SHUT } from './athlete-parts.js';

/** The left hand in the modelling pose: its joint and its axes (along the fingers, up from the back, toward the thumb). */
export const HAND = 'const vec3 WRIST = vec3(0.55576, 1.09102, 0.08578); const mat3 HAND_AXES = mat3(0.59598, -0.71026, 0.37461, 0.76604, 0.64279, 0.0, -0.24079, 0.28697, 0.92718);\n';

export const headPaint = (P, head) => /* glsl */`
const int HEAD = ${head};                          // first texel of the head in the bone texture
uniform sampler2D uFaces, uHair, uRelief, uMarks, uArms, uInk;
uniform vec3 uBall;
const vec3 SHELL = vec3(0.0, 1.772, 0.027);       // centre of the helmet
// Where a point of the (left) arm lies in arms.webp: arm_place() and hand_place() in tools/model/arms.py.
const vec3 ELBOW = vec3(0.39605, 1.28136, -0.02), D0 = vec3(0.64279, -0.76604, 0.0), D1 = vec3(0.59142, -0.70483, 0.39171), E1 = vec3(-0.12849, 0.15312, 0.97982), E2 = vec3(-0.76604, -0.64279, 0.0);
${HAND}struct Limb { vec2 at, dx, dy; float s, hand, palm; vec2 h, hx, hy; };      // place in the arm's cell and its steps from pixel to pixel; metres from the elbow; 1 on the hand; the same place and steps in the hand's cell
Limb limb(vec3 q, vec3 n) {
  Limb l; vec3 e = q - ELBOW, gx = dFdx(q), gy = dFdy(q); float a = dot(e, D0), b = dot(e, D1), k = smoothstep(-0.08, 0.08, a + b); l.s = mix(a, b, k);
  vec3 d = mix(D0, D1, k), r = e - l.s * d; float c1 = dot(r, E1), c2 = dot(r, E2), k2 = 1.0 / (3.14159265 * max(c1 * c1 + c2 * c2, 1e-5)); vec3 around = (E2 * c1 - E1 * c2) * k2;
  l.at = vec2(atan(c2, c1) / 3.14159265, l.s); l.dx = vec2(dot(around, gx), dot(d, gx)); l.dy = vec2(dot(around, gy), dot(d, gy)); l.hand = smoothstep(0.238, 0.262, l.s);
  vec3 h = (q - WRIST) * HAND_AXES; const vec2 size = vec2(0.220, 0.156); l.h = clamp((h.xz - vec2(-0.030, -0.058)) / size, 0.004, 0.996); l.hx = (gx * HAND_AXES).xz; l.hy = (gy * HAND_AXES).xz; l.palm = step(dot(n, HAND_AXES[1]), -0.06);
  return l;
}
vec3 armCell(Limb l, vec4 box) { vec2 c = vec2(1.0, 0.4) * box.zw, at = vec2(0.5 + 0.484375 * l.at.x, clamp((l.at.y + 0.30) / 0.59, 0.004, 0.996)), k = vec2(0.484375, 1.0 / 0.59); return textureGrad(uArms, (box.xy + at * box.zw) * vec2(1.0, 0.4), l.dx * k * c, l.dy * k * c).rgb; }
vec3 handCell(Limb l, vec4 box) { vec2 c = vec2(1.0, 0.4) * box.zw / vec2(0.220, 0.156); return textureGrad(uArms, (box.xy + l.h * box.zw) * vec2(1.0, 0.4), l.hx * c, l.hy * c).rgb; }

// The head unrolled around its middle: unroll() in tools/model/face.py. Place in a cell and its steps from pixel to pixel.
void unroll(vec3 p, out vec2 at, out vec2 dx, out vec2 dy) {
  vec2 r = vec2(p.x, p.z - 0.020); float t = atan(r.x, r.y) / 3.14159265, far = pow(1.0 - min(abs(t), 1.0), 1.7), k = 0.5 * 2.7 * far / (3.14159265 * max(dot(r, r), 1e-4)); vec3 gx = dFdx(p), gy = dFdy(p);
  at = clamp(vec2(0.5 + 0.5 * sign(t) * (1.0 - far * (1.0 - abs(t))), (1.866 - p.y) / 0.256), 0.003, 0.997); dx = vec2((r.y * gx.x - r.x * gx.z) * k, -gx.y / 0.256); dy = vec2((r.y * gy.x - r.x * gy.z) * k, -gy.y / 0.256);
}

// Where hair grows on a short, a faded and a thin head. Behind the ears the picture has no room: there the height decides.
float behind(vec3 p) { vec2 r = vec2(p.x, p.z - 0.020); return smoothstep(0.45, 0.80, -r.y / max(length(r), 1e-4)); }
vec3 scalpOf(vec3 p, vec2 at, vec2 gx, vec2 gy) {
  vec3 s = textureGrad(uHair, (at + vec2(1.0, 0.0)) * vec2(1.0 / 3.0, 1.0), gx, gy).rgb;
  float y = p.y + 0.014 * (noise3(p * vec3(160.0, 40.0, 160.0)) - 0.5); return mix(s, vec3(1.0, smoothstep(1.690, 1.775, y), 0.95) * smoothstep(1.672, 1.712, y), behind(p));
}

// A bare lower leg where the sock ends early, k = share of skin.
void bareLeg(inout Paint o, vec3 q, vec4 skin, float k) {
  const vec3 KNEE = vec3(0.16514, 0.53491, 0.11292), D = vec3(0.15186, -0.95878, -0.24015), L1 = vec3(0.03757, -0.23719, 0.97074), L2 = vec3(-0.98769, -0.15643, 0.00000); vec4 figure = slot(${SLOT.figure}); float cut_ = 0.8 + 0.3 * figure.x - 0.4 * figure.y;
  vec3 e = q - KNEE, gx = dFdx(q), gy = dFdy(q); float s = dot(e, D); vec3 r = e - s * D; float c1 = dot(r, L1), c2 = dot(r, L2); vec3 around = (L2 * c1 - L1 * c2) / (3.14159265 * max(c1 * c1 + c2 * c2, 1e-5));
  vec2 dx = vec2(dot(around, gx), dot(D, gx)), dy = vec2(dot(around, gy), dot(D, gy)), at = vec2((0.5 + 0.484375 * atan(c2, c1) / 3.14159265) * 0.5, 0.8 + 0.2 * clamp((s + 0.06) / 0.42, 0.01, 0.99)), k2 = vec2(0.2421875, 0.2 / 0.42);
  vec3 rel = textureGrad(uArms, at, dx * k2, dy * k2).rgb, tint = textureGrad(uArms, at + vec2(0.5, 0.0), dx * k2, dy * k2).rgb; vec2 g = (rel.xy - 0.50196) * 2.8 * cut_ * vec2(0.1728, 1.0);
  o.color = mix(o.color, skin.rgb * mix(vec3(1.0), 2.0 * tint * tint, 0.65), k); o.slope = mix(o.slope, vec2(dot(g, dx), dot(g, dy)), k); o.open = mix(o.open, mix(1.0, rel.z, 0.65 * cut_), k); o.rough = mix(o.rough, 0.48, k); o.sheen *= 1.0 - k; o.height *= 1.0 - k; o.skin = k;
}

void paintSkin(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 hair = slot(${SLOT.hair});
  float mottle = noise3(p * 55.0) * 0.5 + noise3(p * 17.0) * 0.5;
  o.color = skin.rgb * mix(0.90, 1.08, mottle);
  // sweat lies on him in patches, and from close by in drops
  float wet = hair.a * smoothstep(0.25, 0.75, noise3(p * vec3(70.0, 34.0, 70.0) + seed * 5.0)), drop = near * hair.a * smoothstep(0.68, 0.76, noise3(p * 430.0));
  o.rough = mix(mix(0.58, 0.30, wet), 0.16, drop) + (noise3(p * 300.0) - 0.5) * 0.12 * near; o.skin = 1.0;
  o.height = uDetail * near * (noise3(p * 420.0) * 0.00012 + drop * 0.0006);
  if (u < -0.5) {
    vec2 at, dx, dy; unroll(p, at, dx, dy);
    float man = slot(${SLOT.head}).x; vec2 four = vec2(0.25, 1.0 / 3.0), three = vec2(1.0 / 3.0, 1.0);
    vec3 feature = textureGrad(uFaces, (at + vec2(mod(man, 4.0), floor(man * 0.25))) * four, dx * four, dy * four).rgb * 2.0;
    vec3 beards = textureGrad(uHair, at * three, dx * three, dy * three).rgb, scalp = scalpOf(p, at, dx * three, dy * three), bump = textureGrad(uHair, (at + vec2(2.0, 0.0)) * three, dx * three, dy * three).rgb - 0.5;
    // the masks again, blurred: near an edge only some of the hairs grow. From further away than a hair is wide they are a shade, not a scribble
    float fine = clamp(1.75 - px * 2200.0, 0.0, 1.0), soft = mix(0.75, 0.28, fine);
    vec2 sx = vec2(max(abs(dx.x) + abs(dy.x), 0.016), 0.0) * three, sy = vec2(0.0, max(abs(dx.y) + abs(dy.y), 0.016)); vec3 sprout = vec3(mix(0.20, noise3(p * vec3(900.0, 420.0, 900.0)) * 0.62 + 0.10, fine));
    beards *= smoothstep(sprout, sprout + soft, textureGrad(uHair, at * three, sx, sy).rgb); scalp *= mix(vec3(1.0), smoothstep(sprout, sprout + soft, scalpOf(p, at, sx, sy)), 1.0 - smoothstep(1.845, 1.853, p.y));
    o.color = skin.rgb * mix(vec3(1.0), feature, smoothstep(1.612, 1.640, p.y) * (1.0 - behind(p))) * mix(0.95, 1.04, mottle);
    // blood under light skin: nose, cheeks and ears, in blotches; pores on the nose and cheeks
    float warm = smoothstep(0.12, 0.45, skin.g) * (0.35 + 0.9 * noise3(p * 38.0 + seed * 7.0)) * max(max((1.0 - smoothstep(0.010, 0.026, length(vec2(ax, p.y - 1.716)))) * step(0.09, p.z), (1.0 - smoothstep(0.012, 0.034, length(vec2(ax - 0.046, p.y - 1.718)))) * step(0.04, p.z)), smoothstep(0.076, 0.084, ax));
    o.color *= mix(vec3(1.0), vec3(1.05, 0.83, 0.80), warm * (0.45 + 0.75 * fract(seed * 83.0))) * (1.0 + near * 0.16 * (noise3(p * 640.0) - 0.5) + 0.10 * (noise3(p * 120.0) - 0.5));
    // lids, lips and nostrils finer than the mesh: only where the head bone alone carries the skin
    float carried = smoothstep(1.665, 1.675, p.y); vec3 sideways = normalize(vec3(bn.z, 0.0, -bn.x) + 1e-5);
    if (carried > 0.0) o.turn = normalize(bn + (sideways * bump.x + cross(bn, sideways) * bump.y) * 2.0 * carried);
    float front = smoothstep(0.06, 0.12, p.z), lips = (1.0 - smoothstep(0.7, 1.1, length(vec2(p.x, p.y - 1.6945) / vec2(0.026, 0.0095)))) * front;
    float oil = front * (1.0 - smoothstep(0.010, 0.030, ax)) * smoothstep(1.70, 1.72, p.y); o.rough -= lips * 0.10 + oil * 0.08;
    // eye black: a strip under each eye, on some men smeared down the cheek
    float smear = step(0.5, fract(seed * 17.0)); vec2 e = vec2(ax - 0.0345, p.y - 1.7440 + 0.10 * (ax - 0.0345));
    float strip = 1.0 - smoothstep(-0.0008, 0.0008, max(abs(e.x) - 0.0150, abs(e.y) - 0.0042)), run = smoothstep(-0.022, 0.001, e.y) * (1.0 - smoothstep(0.0020, 0.0050, e.y)) * (1.0 - smoothstep(0.009, 0.017, abs(e.x))) * smoothstep(0.25, 0.65, noise3(vec3(p.x * 260.0, p.y * 60.0, seed * 9.0)) + 0.35 * smoothstep(-0.010, 0.001, e.y));
    float extra = slot(${SLOT.extra}).z, black = mod(extra, 2.0) * front * mix(strip, run, smear);
    o.color = mix(o.color, vec3(0.010), black * 0.92); o.rough = mix(o.rough, 0.62, black);
    if (extra > 1.5) {   // a plaster across the nose
      vec2 e = vec2(ax, p.y - 1.7395 - 0.10 * ax); float in_ = (1.0 - smoothstep(-0.0005, 0.0005, length(max(vec2(ax - 0.0180, abs(e.y) - 0.0018 - 0.0016 * smoothstep(0.004, 0.018, ax)), 0.0)) - 0.0032)) * front, kind = fract(seed * 71.0);
      vec3 c = kind < 0.45 ? vec3(0.74) : kind < 0.75 ? vec3(0.02) : vec3(0.46, 0.30, 0.20); o.color = mix(o.color, c * (0.90 + 0.10 * noise3(p * 900.0)), in_); o.rough = mix(o.rough, 0.62, in_); o.skin *= 1.0 - in_; o.height += uDetail * in_ * 0.0006;
    }
    // hair: strokes from hair.webp in the colour of the man's hair
    scalp = mix(scalp, vec3(1.0, 1.0, 0.45), smoothstep(1.853, 1.862, p.y));
    float grain = mix(0.5, noise3(p * vec3(700.0, 500.0, 700.0)), fine), strands = 0.55 + 0.9 * grain;
    if (hairKind == 6) {   // braided in rows from the brow to the nape
      float row = atan(p.x, p.y - 1.765) * 3.6, across_ = abs(fract(row) - 0.5) * 2.0, weave = sin((p.z - (p.y - 1.80) * step(p.z, -0.04)) * 700.0 + floor(row) * 2.0 + sign(fract(row) - 0.5) * 1.2);
      scalp.r *= 1.0 - 0.75 * smoothstep(0.62, 0.86, across_); strands *= 0.75 + 0.35 * weave; o.height += uDetail * scalp.r * (0.0030 * (1.0 - across_ * across_) + 0.0007 * weave);
    }
    float cut = hairKind == 0 ? scalp.r * 0.30 : hairKind == 2 ? scalp.g : hairKind == 4 ? scalp.b : scalp.r;
    float beard = beardKind == 0 ? 0.0 : beardKind == 1 ? beards.r * 0.75 : beardKind == 2 ? beards.g : beardKind == 3 ? beards.b : beards.b * step(1.698, p.y);
    float hairy = max(cut, beard); o.color = mix(o.color, mix(hair.rgb * 0.85, skin.rgb * 0.22, beard > cut ? 0.6 + 0.2 * smoothstep(0.2, 0.5, hair.g) : 0.0) * strands, hairy * 0.96);      // a grey man's beard is not white paint: skin shows between the hairs
    o.rough = mix(o.rough, 0.86, hairy); o.skin *= 1.0 - hairy; o.height += uDetail * near * (grain * 0.0011 + noise3(p * 230.0) * (hairKind == 3 ? 0.004 : 0.0)) * hairy;
    // a guard between the teeth
    vec4 guard = slot(${SLOT.mouth}); if (guard.a > 0.5) { vec2 g = vec2(p.x / 0.0205, (p.y - 1.6950 - 8.0 * p.x * p.x) / 0.0058); float in_ = (1.0 - smoothstep(0.86, 1.0, dot(g, g))) * front; o.color = mix(o.color, guard.rgb * (0.72 + 0.28 * smoothstep(0.0, 0.0014, abs(p.y - 1.6950))), in_); o.rough = mix(o.rough, 0.18, in_); o.skin *= 1.0 - in_; }
    if (bits >= 64) {   // a tight shirt under the pads closes the neck of the jersey
      vec4 tee = slot(${SLOT.under}); float edge = 1.548 - 0.32 * max(p.z - 0.02, 0.0) + 0.10 * max(-p.z, 0.0), in_ = 1.0 - smoothstep(edge - 0.0015, edge + 0.0015, p.y), rib = smoothstep(edge - 0.016, edge - 0.012, p.y);
      o.color = mix(o.color, tee.rgb * (1.0 - 0.16 * rib), in_); o.rough = mix(o.rough, 0.7, in_); o.skin *= 1.0 - in_; o.height = mix(o.height, uDetail * (rib * 0.0012 + noise3(p * vec3(60.0, 90.0, 60.0)) * 0.003), in_);
    }
  } else {
    u = armCoord(q0); Limb l = limb(q0, vec3(bn.x * side, bn.yz)); vec4 figure = slot(${SLOT.figure});
    vec4 under = slot(${SLOT.under}), glove = slot(${SLOT.glove});
    int on = int((p.x > 0.0 ? gear.x : gear.y) + 0.5);
    // muscles, veins and tendons as slopes; a lean man shows more of them than a big one
    float cut_ = 0.74 + 0.34 * figure.x - 0.34 * figure.y, gloved = glove.a * smoothstep(0.225, 0.230, l.s); vec3 rel = armCell(l, vec4(0.0, 0.0, 0.5, 1.0)), tint = armCell(l, vec4(0.0, 1.0, 0.5, 0.5)); vec2 g2 = (rel.xy - 0.50196) * 2.8 * cut_;
    vec2 rise = vec2(g2.x * 0.1414 * l.dx.x + g2.y * l.dx.y, g2.x * 0.1414 * l.dy.x + g2.y * l.dy.y); float hollow = mix(1.0, rel.z, cut_ * mix(1.0, 0.7, smoothstep(0.1, 0.4, skin.g)));
    if (l.hand > 0.0) {
      vec3 r = handCell(l, vec4(0.5, 0.5 * l.palm, 0.5, 0.5)), pale = handCell(l, vec4(0.0, 1.5 + 0.25 * l.palm, 0.25, 0.25)), dark = handCell(l, vec4(0.25, 1.5 + 0.25 * l.palm, 0.25, 0.25)); vec2 g = (r.xy - 0.50196) * 2.8 * mix(1.0, 0.4, gloved);
      rise = mix(rise, vec2(dot(g, l.hx), dot(g, l.hy)), l.hand); hollow = mix(hollow, r.z, l.hand); tint = mix(tint, mix(pale, dark, smoothstep(0.30, 0.10, skin.g)), l.hand);
    }
    o.slope = rise; o.open = hollow; o.color = skin.rgb * 2.0 * tint * tint * mix(0.94, 1.06, mottle);
    if (wear.z > 0.0 && l.s < 0.28 && px < 0.015) {   // ink.webp: a sleeve, horns or single pieces; some men have it on one arm only
      vec3 art = textureGrad(uInk, vec2(0.5 + 0.484375 * l.at.x, (l.at.y + 0.30) / 0.59), l.dx * vec2(0.484375, 1.0 / 0.59), l.dy * vec2(0.484375, 1.0 / 0.59)).rgb; float kind = fract(seed * 53.0 + (p.x > 0.0 ? 0.0 : 0.41));
      float ink = smoothstep(0.06, 0.80, kind < 0.45 ? art.r : kind < 0.53 ? art.g : art.b) * step(p.x > 0.0 ? 0.0 : 0.72, wear.z);
      o.color = mix(o.color, o.color * vec3(0.16, 0.20, 0.235), ink * 0.86);
    }
    float card = 0.0, cloth = on == ${ARM.sleeve} ? 1.0 - above(u, 0.545) : on == ${ARM.elbow} ? band(u, 0.225, 0.385) : on == ${ARM.wrist} ? band(u, 0.492, 0.545) : on == ${ARM.fore} ? band(u, 0.275, 0.545) : on == ${ARM.biceps} ? band(u, 0.188, 0.208) : on == ${ARM.tape} ? band(u, 0.488, 0.590) : on == ${ARM.card} ? band(u, 0.445, 0.545) : 0.0;
    vec3 cc = under.rgb;
    if (on == ${ARM.tape}) { cc = vec3(0.74) * (1.0 - 0.18 * smoothstep(0.75, 1.0, abs(sin(u * 260.0 + p.x * 40.0)))); }
    if (on == ${ARM.wrist}) cc = fract(seed * 9.0) < 0.5 ? vec3(0.76) : under.rgb;
    if (on == ${ARM.card}) { cc = vec3(0.020); 
      // a window with the calls: numbered lines in two columns, every other one tinted, shiny film over it
      float c = (l.at.x + 0.5) / 0.23, row = (c + 1.0) * 5.5, col = (u - 0.4605) / 0.0350, line_ = floor(row), win = band(u, 0.4605, 0.5305) * (1.0 - smoothstep(0.96, 1.0, abs(c))), rim = band(u, 0.4585, 0.5325) * (1.0 - smoothstep(1.02, 1.06, abs(c)));
      float x = fract(col), words = step(0.05, x) * step(x, 0.55 + 0.40 * hash31(vec3(line_, floor(col), seed))) * smoothstep(0.10, 0.22, 0.5 - abs(fract(row) - 0.5)) * step(0.42, noise3(vec3(col * 34.0, line_ * 7.0, seed * 5.0)));
      vec3 sheet = line_ < 1.0 ? slot(${SLOT.jersey}).rgb : mix(vec3(0.70), mod(line_, 2.0) < 1.0 ? vec3(0.62, 0.52, 0.16) : vec3(0.70), 0.75); sheet = mix(sheet, vec3(0.03), x < 0.14 && line_ > 0.5 ? 0.45 * near : words * mix(0.45, 0.85, near)); sheet *= 1.0 - 0.5 * step(0.975, x);
      cc = mix(mix(cc, vec3(0.055), rim), sheet, win); card = win; }
    float hem = cloth * (1.0 - smoothstep(0.0, 0.006, min(abs(u - 0.545), min(abs(u - 0.275), abs(u - 0.225)))));
    o.color = mix(o.color, cc * (0.93 + 0.07 * sin(u * 2600.0) * near * (1.0 - card)) * (1.0 - 0.25 * hem), cloth); o.rough = mix(o.rough, mix(0.70, 0.22, card), cloth); o.sheen = cloth * 0.35 * (1.0 - card); o.skin *= 1.0 - cloth;
    if (on == ${ARM.elbow}) o.height += uDetail * cloth * 0.004 * smoothstep(0.045, 0.030, abs(u - 0.305));
    o.height += uDetail * cloth * noise3(vec3(p.x * 40.0, u * 95.0, p.z * 40.0)) * (0.0009 + 0.0026 * smoothstep(0.11, 0.02, abs(u - 0.305)));
    o.slope *= 1.0 - 0.75 * cloth; o.open = mix(o.open, 1.0, 0.6 * cloth);
    float g = glove.a * above(u, 0.532);
    if (g > 0.0) {   // seams, printed grip and panels of arms.webp; three makes of glove
      vec3 sewn = l.hand > 0.0 ? handCell(l, vec4(0.5, 1.0 + 0.5 * l.palm, 0.5, 0.5)) : vec3(0.0, 0.0, 1.0); float make = fract(seed * 41.0), dim = dot(glove.rgb, vec3(0.3, 0.6, 0.1)); vec3 second = slot(${SLOT.number}).rgb, leather = mix(glove.rgb * 0.26 + 0.012, glove.rgb * 0.80, step(0.62, make));
      second = distance(second, glove.rgb) < 0.15 ? slot(${SLOT.jersey}).rgb : second; vec3 gc = mix(glove.rgb, leather, l.palm);
      gc = mix(gc, l.palm > 0.5 ? mix(second, glove.rgb, step(0.75, make) * step(0.1, distance(leather, glove.rgb))) : make < 0.40 ? glove.rgb * 0.55 + 0.02 : second, sewn.y * mix(step(0.2, make), 0.85, l.palm) * l.hand);
      gc = mix(gc, dim < 0.10 ? gc + 0.035 : gc * 0.42, sewn.x * 0.8); gc = mix(gc, second, band(u, 0.532, 0.541) * 0.9);
      float tab = band(u, 0.553, 0.573) * smoothstep(0.62, 0.60, abs(l.at.x - 0.55)); gc = mix(gc, mix(second, glove.rgb * 0.5, step(0.5, make)), tab);
      float knit = noise3(vec3(l.at.x * 60.0, u * 700.0, seed)) * (1.0 - l.palm); gc *= (0.90 + 0.14 * knit * near) * mix(1.0, sewn.z, l.hand);
      o.color = mix(o.color, gc, g); o.rough = mix(o.rough, mix(0.66, mix(0.50, 0.34, sewn.y), l.palm), g); o.sheen = mix(o.sheen, 0.25 * (1.0 - l.palm), g); o.skin *= 1.0 - g; o.open = mix(o.open, 1.0, 0.5 * g);
      o.height -= uDetail * g * near * sewn.x * 0.0006; o.height += uDetail * g * 0.0011 * noise3(vec3(l.at.x * 9.0, u * 110.0, seed * 7.0)) * smoothstep(0.62, 0.58, u);
    }
    if (on == ${ARM.tape} && l.h.x > 0.55) {   // two fingers taped on both sides of the middle joint
      vec2 h = l.h * vec2(0.220, 0.156) - vec2(0.030, 0.058); float t = clamp((h.x - 0.09) / 0.08, 0.0, 1.0), one = h.y > mix(0.0267, 0.0337, t) ? 3.0 : h.y > mix(0.0005, -0.007, t) ? 2.0 : h.y > mix(-0.021, -0.036, t) ? 1.0 : 0.0;
      float at_ = one > 2.5 ? 0.1227 : one > 1.5 ? 0.1333 : one > 0.5 ? 0.1238 : 0.1023, off = abs(abs(h.x - at_) - 0.0085) - 0.0055, in_ = (1.0 - smoothstep(-0.0004, 0.0004, off)) * step(h.y, 0.066) * step(0.45, fract(one * 0.5 + floor(seed * 8.0 + side) * 0.5));
      o.color = mix(o.color, vec3(0.72) * (0.86 + 0.14 * noise3(vec3(h.x * 900.0, h.y * 160.0, seed * 9.0))), in_); o.rough = mix(o.rough, 0.75, in_); o.skin *= 1.0 - in_; o.slope *= 1.0 - 0.6 * in_; o.height += uDetail * in_ * 0.0008;
    }
    soil = 0.5; spot = smoothstep(0.09, 0.02, abs(u - 0.305)) * smoothstep(0.1, -0.5, bn.y + bn.z);
  }
  ${SHUT}
}

// Hair on a bare head: layers over the scalp, each keeps fewer and shorter hairs than the one below. u: 0 at the skin, 1 at the tips.
void paintHair(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 hair = slot(${SLOT.hair}); vec2 at, dx, dy; unroll(p, at, dx, dy); vec2 three = vec2(1.0 / 3.0, 1.0);
  vec3 scalp = mix(scalpOf(p, at, dx * three, dy * three), vec3(1.0, 1.0, 0.45), smoothstep(1.853, 1.862, p.y));
  vec3 soft = mix(scalpOf(p, at, vec2(max(abs(dx.x) + abs(dy.x), 0.070) / 3.0, 0.0), vec2(0.0, max(abs(dx.y) + abs(dy.y), 0.070))), vec3(1.0), smoothstep(1.845, 1.853, p.y));
  float edge = smoothstep(0.30, 0.95, hairKind == 2 ? soft.g : hairKind == 4 ? soft.b * 1.3 : soft.r);      // thin and short where it begins
  float grown = smoothstep(0.15, 0.75, hairKind == 2 ? scalp.g : hairKind == 4 ? scalp.b * 1.3 : scalp.r), curly = hairKind == 3 ? 1.0 : step(skin.g, 0.20);
  // straight hair lies forward on the top and down at the sides, curls stand
  vec3 comb = mix(vec3(0.0, -1.0, 0.25), vec3(side * 0.35, 0.0, 1.0), smoothstep(1.80, 1.85, p.y)); vec3 q = p - comb * u * 0.011 * (1.0 - curly);
  float up = smoothstep(1.815, 1.845, p.y), far = smoothstep(0.0009, 0.0020, px);
  // single hairs are long one way: down at the sides, forward on the top
  float clump, fine; vec3 bend = q + 0.004 * noise3(q * 60.0);
  if (curly > 0.5) { clump = noise3(q * 330.0 + seed * 9.0); fine = noise3(q * 620.0); }
  else { const vec3 A = vec3(1.0, 0.13, 1.0), B = vec3(1.0, 1.0, 0.13); clump = mix(noise3(bend * A * 420.0 + seed * 9.0), noise3(bend * B * 420.0 + seed * 9.0), up); fine = mix(noise3(q * A * 1100.0), noise3(q * B * 1100.0), up); }
  fine = mix(fine, 0.5, far); float n = clump * 0.5 + fine * 0.5;
  if (u > grown * mix(0.24, 1.0, edge) * (0.72 + 0.55 * noise3(p * 95.0 + seed * 5.0)) || n < mix(0.34, 0.60, u) + 0.42 * (1.0 - edge)) discard;
  o.color = hair.rgb * mix(0.55, 1.30, u) * (0.65 + 0.7 * fine); o.rough = mix(0.58, 0.80, curly); o.open = mix(0.30, 0.85, u); o.sheen = 0.10; o.height = uDetail * n * 0.0035 * (1.0 - far); soil = 0.0;
  ${SHUT}
}

// u: 0..1 from root to tip, v: number of the lock
void paintLocks(inout Paint o, inout Where w) {
  ${OPEN}
  vec3 c = slot(${SLOT.hair}).rgb; float one = fract(v * 61.8), dyed = step(0.70, fract(seed * 29.0)) * smoothstep(0.35, 0.65, u + 0.2 * one);
  float felt = noise3(vec3(p.x * 330.0, p.y * 210.0, p.z * 330.0)), turns = sin(u * 95.0 + one * 40.0 + felt * 3.0);
  o.color = mix(c * (1.1 + 1.6 * one), mix(vec3(0.30, 0.15, 0.05), vec3(0.16, 0.03, 0.02), step(0.86, fract(seed * 29.0))), dyed) * (0.55 + 0.75 * felt) * (1.0 + 0.18 * turns); o.rough = 0.72; o.sheen = 0.2;
  o.height = uDetail * near * (felt * 0.0012 + turns * 0.0004); soil = 0.0;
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
  vec2 at = d.zy * 0.485 / (1.0 + d.x); vec3 r = texture2D(uRelief, 0.5 + at).rgb; bool marked = px < 0.015; vec2 m = marked ? texture2D(uMarks, 0.5 + at).rg : vec2(0.0), g = (r.xy * 255.0 - 128.0) / 127.0;
  n = normalize(n + (vec3(0.0, 1.0, 0.0) - e * (n.y / e.x)) * g.x + (vec3(0.0, 0.0, 1.0) - e * (n.z / e.x)) * g.y); n.x *= side;
  o.turn = mix(bn, n, smoothstep(0.35, 0.75, dot(bn, n)));                  // on the cut edges the mesh knows better
  float torn = smoothstep(0.10, 0.55, length(g)) * smoothstep(0.0003, 0.0012, px);      // the edge of a vent narrower than a pixel would sparkle
  o.color = shell.rgb; o.rough = mix(shell.a, 0.50, torn); o.metal = metal;
  if (a.a > 0.0) {                                                         // Orlando's middle stripe is a bolt, San Antonio's a woven border
    float edge = slot(${SLOT.cut}).x, along = atan(p.z, p.y - 1.772) * 0.140 + 0.03, all_ = a.a + b.a, x = edge > ${f(EDGE.bolt - 0.5)} && edge < ${f(EDGE.bolt + 0.5)} ? abs(p.x - (edgeOf(along, edge) - 0.5) * 0.020) : ax, out_ = above(ax, all_), in_ = above(x, a.a);
    vec3 band_ = edge > ${f(EDGE.step - 0.5)} && edge < ${f(EDGE.step + 0.5)} ? blanket(p.x / all_, along, fwidth(p.x) * 0.75 / all_, b.rgb, a.rgb, b.rgb) : mix(a.rgb, b.rgb, in_); o.color = mix(band_, o.color, out_); o.metal *= out_;
  }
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
  if (m.x > 0.5 && px < 0.006) {
    vec2 q = p.z > 0.0 ? vec2(p.x / 0.0760, (p.y - 1.8085 + 0.9 * ax * ax) / 0.0190) : vec2(-p.x / 0.0800, (p.y - 1.6990 - 1.0 * ax * ax) / 0.0170); q = vec2(q.x + 0.5, 0.5 - q.y);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float s = (texture2D(uWords, vec2(q.x, (plate.a + clamp(q.y, 0.03, 0.97)) / ${f(WORDS)})).r - 0.50196) * ${f(NAME.reach * 2)}, px = clamp(fwidth(q.y) * ${f(NAME.h)}, 0.4, 3.0); o.color = mix(o.color, word.rgb, smoothstep(-px, px, s)); }
  }
  o.rough = mix(o.rough, 0.46, m.x);
  // screws and studs
  float steel = m.y; o.color = mix(o.color, vec3(0.55, 0.56, 0.58), steel); o.metal = mix(o.metal, 0.9, steel); o.rough = mix(o.rough, 0.32, steel);
  // paint of other helmets, more with every hit
  float roll = (fract(seed * 13.0) - 0.5) * 0.9 + 0.25 * side, hit = slot(${SLOT.head}).w; vec2 q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * at;
  float scar = marked ? smoothstep(1.0 - hit, 1.03 - hit, texture2D(uMarks, 0.5 + q).b) * (1.0 - steel) : 0.0;
  o.color = mix(o.color, mix(vec3(0.05), vec3(0.62, 0.61, 0.58), pale), scar * 0.62); o.rough = mix(o.rough, 0.55, scar); o.metal *= 1.0 - scar;
  o.color *= smoothstep(0.02, 0.55, r.z); o.rough = mix(0.9, o.rough, smoothstep(0.0, 0.4, r.z)); o.coat = metal * coat * smoothstep(0.1, 0.5, r.z) * (1.0 - torn);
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
  // a dark mirror: it shows the stands and the lamps; on some the coating shimmers from blue over violet to gold
  float film = step(0.55, fract(seed * 19.0)), wave = p.y * 26.0 + ax * 9.0 + 3.0 * dot(bn, vec3(0.0, 0.4, 0.6)); vec3 shimmer = 0.5 + 0.5 * cos(6.2832 * (wave * 0.35 + vec3(0.62, 0.42, 0.10)));
  o.color = mix(vec3(0.36, 0.39, 0.46), shimmer * vec3(0.80, 0.62, 0.95) + 0.12, film); o.rough = 0.06; o.metal = 1.0;
  ${SHUT}
}

void paintEye(inout Paint o, inout Where w) {
  ${OPEN}
  // The eye looks at the ball as far as it can turn: the ball in the frame of the head, seen from this eye.
  vec3 c = vec3(side * ${f(0.03039)}, 1.76732, 0.10942), d = normalize(p - c), g = vec3(0.0); vec4 r0 = texelFetch(uBones, ivec2(HEAD, vId.y), 0), r1 = texelFetch(uBones, ivec2(HEAD + 1, vId.y), 0), r2 = texelFetch(uBones, ivec2(HEAD + 2, vId.y), 0);
  vec3 to = uBall - vec3(dot(r0.xyz, c) + r0.w, dot(r1.xyz, c) + r1.w, dot(r2.xyz, c) + r2.w); g = r0.xyz * to.x + r1.xyz * to.y + r2.xyz * to.z;
  vec2 turn = clamp(vec2(atan(g.x, max(g.z, 0.05)), atan(g.y, length(g.xz))), vec2(-0.40, -0.22), vec2(0.40, 0.16)); g = vec3(sin(turn.x) * cos(turn.y), sin(turn.y), cos(turn.x) * cos(turn.y));
  float r = length(d - g * dot(d, g)) * 0.01526, light = step(0.34, skin.g) * step(0.35, fract(seed * 23.0)), spoke = noise3(vec3(normalize(d - g * dot(d, g) + 1e-5).xy * 9.0, seed * 9.0));
  vec3 iris = mix(vec3(0.060, 0.028, 0.013), mix(vec3(0.115, 0.165, 0.190), vec3(0.105, 0.110, 0.050), step(0.6, fract(seed * 31.0))), light) * (0.6 + 0.8 * spoke);
  o.color = mix(vec3(0.40, 0.355, 0.33), iris, 1.0 - smoothstep(0.0055, 0.0061, r)); o.color *= 1.0 - 0.6 * smoothstep(0.0045, 0.0057, r) * (1.0 - smoothstep(0.0057, 0.0066, r)); o.color = mix(o.color, vec3(0.003), 1.0 - smoothstep(0.0020, 0.0025, r));
  o.color *= mix(1.0, 0.42, smoothstep(0.0000, 0.0055, p.y - c.y)) * mix(1.0, 0.55, smoothstep(0.008, 0.015, abs(p.x - c.x)));      // shade of the lid and in the corners
  o.turn = normalize(d + g * 0.25 * (1.0 - smoothstep(0.0050, 0.0066, r))); o.rough = 0.05;
  ${SHUT}
}

// u: 0 band and boom, 0.1 cup, 0.2 foam of the microphone
void paintHeadset(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = u > 0.15 ? vec3(0.010) : vec3(0.018); o.rough = u > 0.15 ? 0.95 : 0.38; o.height = u > 0.15 ? uDetail * near * noise3(p * 900.0) * 0.0010 : 0.0;
  if (u > 0.05 && u < 0.15) { float r = length(p.yz - vec2(1.7640, 0.002)); o.color = r < 0.019 ? mix(vec3(0.018), slot(${SLOT.shell}).rgb, 0.85) : vec3(0.020); o.rough = r < 0.019 ? 0.30 : 0.6; }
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
