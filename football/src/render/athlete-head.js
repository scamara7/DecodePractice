// Paint for the man himself and what he wears on his head: skin, face, hair, gloves and sleeves on bare arms, eyes, helmet,
// face mask, chin strap, visor, cap. GLSL, see athlete-parts.js for the shape of a paint function and athlete-cloth.js for fine`...`.
import { SLOT, ARM, EDGE } from './athlete-look.js';
import { DIGIT } from './athlete-atlas.js';
import { FRAME, REPEAT, layer } from './athlete-cuts.js';
import { f, OPEN } from './athlete-parts.js';

/** The left hand in the modelling pose: its joint and its axes (along the fingers, up from the back, toward the thumb). */
export const HAND = 'const vec3 WRIST = vec3(0.55576, 1.09102, 0.08578); const mat3 HAND_AXES = mat3(0.59598, -0.71026, 0.37461, 0.76604, 0.64279, 0.0, -0.24079, 0.28697, 0.92718);\n';

export const headPaint = (P, head, fine, close) => /* glsl */`
const int HEAD = ${head};                          // first texel of the head in the bone texture
uniform sampler2D uFaces, uHair, uRelief, uMarks, uArms, uInk;
uniform vec3 uBall;
const vec3 SHELL = vec3(0.0, 1.772, 0.027);       // centre of the helmet
const vec2 THIRD = vec2(${f(1 / 3)}, 1.0);        // hair.webp: beards, cuts, relief of the skin
const vec3 ELBOW = vec3(0.39605, 1.28136, -0.02), D0 = vec3(0.64279, -0.76604, 0.0), D1 = vec3(0.59142, -0.70483, 0.39171), E1 = vec3(-0.12849, 0.15312, 0.97982), E2 = vec3(-0.76604, -0.64279, 0.0);      // the arm of arms.webp: arm_place() and hand_place() in tools/model/arms.py
${HAND}
// A bare lower leg where the sock ends early, k = share of skin.
void bareLeg(inout Paint o, vec3 q, vec4 skin, float k) {
  const vec3 KNEE = vec3(0.16514, 0.53491, 0.11292), D = vec3(0.15186, -0.95878, -0.24015), L1 = vec3(0.03757, -0.23719, 0.97074), L2 = vec3(-0.98769, -0.15643, 0.00000); vec4 figure = slot(${SLOT.figure}); float cut_ = 0.8 + 0.3 * figure.x - 0.4 * figure.y;
  vec3 e = q - KNEE, gx = dFdx(q), gy = dFdy(q); float s = dot(e, D); vec3 r = e - s * D; float c1 = dot(r, L1), c2 = dot(r, L2); vec3 around = (L2 * c1 - L1 * c2) / (3.14159265 * max(c1 * c1 + c2 * c2, 1e-5));
  vec2 dx = vec2(dot(around, gx), dot(D, gx)), dy = vec2(dot(around, gy), dot(D, gy)), at = vec2((0.5 + 0.484375 * atan(c2, c1) / 3.14159265) * 0.5, 0.8 + 0.2 * clamp((s + 0.06) / 0.42, 0.01, 0.99)), k2 = vec2(0.2421875, 0.2 / 0.42);
  vec3 rel = textureGrad(uArms, at, dx * k2, dy * k2).rgb, tint = textureGrad(uArms, at + vec2(0.5, 0.0), dx * k2, dy * k2).rgb; vec2 g = (rel.xy - 0.50196) * 2.8 * cut_ * vec2(0.1728, 1.0);
  o.color = mix(o.color, skin.rgb * mix(vec3(1.0), 2.0 * tint * tint, 0.65), k); o.slope = mix(o.slope, vec2(dot(g, dx), dot(g, dy)), k); o.open = mix(o.open, mix(1.0, rel.z, 0.65 * cut_), k); o.rough = mix(o.rough, 0.48, k); o.sheen *= 1.0 - k; o.height *= 1.0 - k; o.skin = k;
}

// A box on the skin: x half as wide, y half as tall
float patch_(vec2 d, vec2 size, float soft) { vec2 a = size - abs(d); return cover(min(a.x, a.y), soft); }
void paintHead(inout Paint o, inout Where w) {
  vec3 p = w.p; float ax = w.ax, soft = w.soft, front = clamp(p.z * 16.7 - 1.0, 0.0, 1.0); vec4 head = slot(${SLOT.head}), guard = slot(${SLOT.mouth}), under = slot(${SLOT.under});
  // the head unrolled around its middle, unroll() in tools/model/face.py
  vec2 r = vec2(p.x, p.z - 0.020); float t = atan(r.x, r.y) / 3.14159265, far = 1.0 - abs(t), level = log2(soft * 700.0); far *= sqrt(far) * 0.93 + 0.07;
  vec2 at = clamp(vec2(0.5 + 0.5 * sign(t) * (1.0 - far * (1.0 - abs(t))), (1.866 - p.y) / 0.256), 0.003, 0.997);
  vec3 feature = textureLod(uFaces, (at + vec2(mod(head.x, 4.0), floor(head.x * 0.25))) * vec2(0.25, ${f(1 / 3)}), level + uFiner).rgb * 2.0;
  // behind the ears the picture has no room: there the height decides where hair grows
  float nape = clamp(-2.86 * r.y / max(length(r), 1e-4) - 1.29, 0.0, 1.0), y = p.y + 0.014 * (grit(p * vec3(5.0, 1.25, 5.0)) - 0.5); vec3 grown = vec3(1.0, clamp(y * 11.8 - 19.9, 0.0, 1.0), 0.95) * clamp(y * 25.0 - 41.8, 0.0, 1.0);
  o.color *= mix(vec3(1.0), feature, clamp(p.y * 35.7 - 57.6, 0.0, 1.0) * (1.0 - nape));
  ${fine`// blood under light skin: nose, cheeks and ears, in blotches; moist lips, a gleam on nose and brow
  vec2 d = clamp((vec2(0.026, 0.034) - vec2(length(vec2(ax, p.y - 1.716)), length(vec2(ax - 0.046, p.y - 1.718)))) * vec2(62.5, 45.5), 0.0, 1.0) * step(vec2(0.09, 0.04), p.zz);
  o.color *= mix(vec3(1.0), vec3(1.05, 0.83, 0.80), clamp(w.skin.g * 3.0 - 0.36, 0.0, 1.0) * (0.35 + 0.9 * grit(p * 1.19 + w.seed * 0.22)) * max(max(d.x, d.y), clamp(ax * 125.0 - 9.5, 0.0, 1.0)) * (0.45 + 0.75 * fract(w.seed * 83.0))) * (0.95 + 0.10 * grit(p * 3.75));
  o.rough -= front * (0.10 * clamp(2.75 - 2.5 * length(vec2(p.x, p.y - 1.6945) * vec2(38.5, 105.0)), 0.0, 1.0) + 0.08 * clamp(1.5 - ax * 50.0, 0.0, 1.0) * clamp(p.y * 50.0 - 85.0, 0.0, 1.0));
  // lids, lips and nostrils finer than the mesh: only where the head bone alone carries the skin
  if (p.y > 1.666) { vec3 bump = textureLod(uHair, (at + vec2(2.0, 0.0)) * THIRD, level).rgb - 0.5, across = normalize(vec3(w.bn.z, 0.0, -w.bn.x) + 1e-5); o.turn = normalize(w.bn + (across * bump.x + cross(w.bn, across) * bump.y) * 2.0 * clamp(p.y * 100.0 - 166.5, 0.0, 1.0)); }`}
  // hair and beard: how much of each cut this man wears, from three masks each
  float crown = clamp(p.y * 111.0 - 205.7, 0.0, 1.0); vec3 beards = textureLod(uHair, at * THIRD, level).rgb, scalp = mix(textureLod(uHair, (at + vec2(1.0, 0.0)) * THIRD, level).rgb, grown, nape), hair = slot(${SLOT.hair}).rgb;
  ${fine`// near an edge only some of the hairs grow
  float wide = clamp(soft * 4150.0 - 0.75, 0.0, 1.0); vec3 grow = vec3(mix(grit(p * vec3(28.1, 13.1, 28.1)) * 0.62 + 0.10, 0.20, wide)); hair *= 0.55 + 0.9 * mix(grit(p * vec3(21.9, 15.6, 21.9)), 0.5, wide);      // from further away than a hair is wide it is a shade, not a scribble
  beards *= smoothstep(grow, grow + mix(0.28, 0.75, wide), textureLod(uHair, at * THIRD, max(level, 3.0)).rgb); scalp *= mix(smoothstep(grow, grow + mix(0.28, 0.75, wide), mix(textureLod(uHair, (at + vec2(1.0, 0.0)) * THIRD, max(level, 3.0)).rgb, grown, nape)), vec3(1.0), crown);`}
  ${close ? '' : 'beards *= smoothstep(0.20, 0.95, beards);'} scalp = mix(scalp, vec3(1.0, 1.0, 0.45), crown);
  ${fine`if (w.hairKind == 6) {      // braided in rows from the brow to the nape
    float row = atan(p.x, p.y - 1.765) * 3.6, across_ = abs(fract(row) - 0.5) * 2.0, braid = sin((p.z - (p.y - 1.80) * step(p.z, -0.04)) * 700.0 + floor(row) * 2.0 + sign(fract(row) - 0.5) * 1.2);
    scalp.r *= 1.0 - 0.75 * smoothstep(0.62, 0.86, across_); hair *= 0.8 + 0.3 * braid; o.height += scalp.r * (0.0030 * (1.0 - across_ * across_) + 0.0007 * braid);
  }`}
  float cut = w.hairKind == 0 ? scalp.r * 0.30 : w.hairKind == 2 ? scalp.g : w.hairKind == 4 ? scalp.b : scalp.r, beard = w.beardKind == 0 ? 0.0 : w.beardKind == 1 ? beards.r * 0.75 : w.beardKind == 2 ? beards.g : w.beardKind == 3 ? beards.b : beards.b * step(1.698, p.y), hairy = max(cut, beard);
  o.color = mix(o.color, mix(hair * 0.85, w.skin.rgb * 0.22, beard > cut ? 0.6 + 0.2 * clamp(hair.g * 3.33 - 0.67, 0.0, 1.0) : 0.0), hairy * 0.96); o.rough = mix(o.rough, 0.86, hairy); o.skin = 1.0 - hairy;      // a grey man's beard is not white paint: skin shows between the hairs
  // black under the eyes, or a plaster across the nose; a guard between the teeth; a tight shirt under the pads closes the neck of the jersey
  float extra = slot(${SLOT.extra}).z, kind = fract(w.seed * 71.0); vec2 e = vec2(ax - 0.0345, p.y - 1.7440 + 0.10 * (ax - 0.0345)); float on = patch_(e, vec2(0.0150, 0.0044), soft);
  ${fine`if (fract(w.seed * 17.0) > 0.5) on = clamp(e.y * 43.5 + 0.957, 0.0, 1.0) * clamp((0.0050 - e.y) * 333.0, 0.0, 1.0) * clamp((0.017 - abs(e.x)) * 125.0, 0.0, 1.0) * clamp((grit(vec3(p.x * 8.1, p.y * 1.9, w.seed * 0.28)) + 0.35 * clamp(e.y * 91.0 + 0.91, 0.0, 1.0)) * 2.5 - 0.625, 0.0, 1.0);      // smeared down the cheek`}
  on *= front * step(0.5, mod(extra, 2.0)); o.color = mix(o.color, vec3(0.010), on * 0.92);
  on = patch_(vec2(p.x, p.y - 1.7395 - 0.10 * ax), vec2(0.0205, 0.0044), soft) * front * step(1.5, extra); o.color = mix(o.color, kind < 0.45 ? vec3(0.74) : kind < 0.75 ? vec3(0.02) : vec3(0.46, 0.30, 0.20), on);
  on = patch_(vec2(p.x, p.y - 1.6950 - 8.0 * p.x * p.x), vec2(0.0185, 0.0050), soft) * front * guard.a; o.color = mix(o.color, guard.rgb * 0.9, on); o.rough = mix(o.rough, 0.18, on);
  float edge = 1.548 - 0.32 * max(p.z - 0.02, 0.0) + 0.10 * max(-p.z, 0.0) - p.y; on = w.bits >= 64 ? cover(edge, soft) : 0.0; o.color = mix(o.color, under.rgb ${fine`* (1.0 - 0.16 * clamp(4.0 - edge * 250.0, 0.0, 1.0))`} * 0.95, on); o.rough = mix(o.rough, 0.7, on); o.skin *= 1.0 - on;
}
void paintArm(inout Paint o, inout Where w) {
  vec3 p = w.p; float soft = w.soft, u = armCoord(w.q0); vec4 figure = slot(${SLOT.figure}), glove = slot(${SLOT.glove}), sleeves = slot(${SLOT.sleeves}), cc = slot(p.x > 0.0 ? ${SLOT.armL} : ${SLOT.armR});
  // muscles and tendons as slopes, on the arm unrolled; a lean man shows more of them than a big one
  vec3 e = w.q0 - ELBOW; float a = dot(e, D0), b = dot(e, D1), k = clamp((a + b) * 6.25 + 0.5, 0.0, 1.0), s = mix(a, b, k), hand = clamp(s * 41.7 - 9.92, 0.0, 1.0), cut_ = (0.74 + 0.34 * (figure.x - figure.y)) * (1.0 - hand);
  vec3 d = mix(D0, D1, k), r = e - s * d; float c1 = dot(r, E1), c2 = dot(r, E2), round_ = atan(c2, c1) / 3.14159265; vec3 around = (E2 * c1 - E1 * c2) * (0.0450 / max(c1 * c1 + c2 * c2, 1e-5));
  vec2 at = vec2(0.5 + 0.484375 * round_, clamp((s + 0.30) / 0.59, 0.004, 0.996)); float level = log2(soft * 1800.0); vec3 rel = textureLod(uArms, at * vec2(0.5, 0.4), level + uFiner).rgb, tint = textureLod(uArms, at * vec2(0.5, 0.2) + vec2(0.0, 0.4), level + uFiner).rgb; vec2 g = (rel.xy - 0.50196) * 2.8 * cut_;
  o.slope = vec2(dot(around, w.gx), dot(around, w.gy)) * g.x + vec2(dot(d, w.gx), dot(d, w.gy)) * g.y; o.open = mix(1.0, rel.z, cut_ * 0.85); o.color *= mix(2.0 * tint * tint, vec3(1.0), hand);
  float palm = step(dot(vec3(w.bn.x * w.side, w.bn.yz), HAND_AXES[1]), -0.06), on = glove.a * cover(u - 0.532, soft); vec3 seam = vec3(0.0, 0.0, 1.0);
  ${fine`// the hand has a picture of its own: knuckles, lines and nails, and on a glove its seams (r), grip (g) and hollows (b)
  if (hand > 0.0) {
    vec3 h = (w.q0 - WRIST) * HAND_AXES; vec2 c = clamp((h.xz + vec2(0.030, 0.058)) * vec2(4.545, 6.410), 0.004, 0.996); float fine_ = level - 0.1 + uFiner;
    vec3 rise = textureLod(uArms, (vec2(0.5, 0.5 * palm) + c * 0.5) * vec2(1.0, 0.4), fine_).rgb, tone = textureLod(uArms, (vec2(w.skin.g < 0.20 ? 0.25 : 0.0, 1.5 + 0.25 * palm) + c * 0.25) * vec2(1.0, 0.4), fine_ - 1.0).rgb; seam = mix(seam, textureLod(uArms, (vec2(0.5, 1.0 + 0.5 * palm) + c * 0.5) * vec2(1.0, 0.4), fine_).rgb, hand);
    vec2 g = (rise.xy - 0.50196) * hand * (2.8 - 1.7 * on); o.slope += vec2(dot(g, (w.gx * HAND_AXES).xz), dot(g, (w.gy * HAND_AXES).xz)); o.open *= mix(1.0, rise.z, hand); o.color *= mix(vec3(1.0), 2.0 * tone * tone, hand);
  }`}
  if (w.wear.z > 0.0 && s < 0.28) {   // ink.webp: a sleeve, horns or single pieces; some men have it on one arm only
    vec3 art = textureLod(uInk, at, level).rgb; float kind = fract(w.seed * 53.0 + (p.x > 0.0 ? 0.0 : 0.41)); o.color *= mix(vec3(1.0), vec3(0.16, 0.20, 0.235), clamp((kind < 0.45 ? art.r : kind < 0.53 ? art.g : art.b) * 1.35 - 0.08, 0.0, 1.0) * step(p.x > 0.0 ? 0.0 : 0.72, w.wear.z) * 0.86);
  }
  // cloth or tape from here to there; the wristband with the calls shows its window
  vec2 span = p.x > 0.0 ? sleeves.xy : sleeves.zw; float edge = min(u - span.x, span.y - u), cloth = cover(edge, soft), card = cc.a * patch_(vec2(round_ + 0.5, u - 0.4955), vec2(0.23, 0.035), soft) * step(abs(round_ + 0.5), 0.23); vec3 sheet = vec3(0.50, 0.47, 0.36);
  ${fine`// numbered lines in two columns, every other one tinted; the windings of tape; a hem and wrinkles, most of them in the bend
  vec2 line = vec2((u - 0.4605) * 28.6, (round_ + 0.5) * 23.9 + 5.5); float words = step(0.42, grit(vec3(line.x * 1.06, floor(line.y) * 0.22, w.seed * 0.16))) * clamp(4.2 - 10.0 * abs(fract(line.y) - 0.5), 0.0, 1.0) * step(abs(fract(line.x) - 0.42), 0.38);
  sheet = mix(vec3(0.70), vec3(0.64, 0.56, 0.30), step(fract(line.y * 0.5), 0.5)) * (1.0 - 0.6 * words);
  cc.rgb *= (1.0 - 0.18 * smoothstep(0.75, 1.0, abs(sin(u * 260.0 + p.x * 40.0))) * step(abs((p.x > 0.0 ? w.gear.x : w.gear.y) - ${f(ARM.tape)}), 0.5)) * (1.0 - 0.25 * clamp(1.0 - edge * 167.0, 0.0, 1.0));
  o.height = cloth * grit(vec3(p.x * 1.25, u * 2.97, p.z * 1.25)) * (0.0009 + 0.0026 * clamp(1.22 - abs(u - 0.305) * 11.1, 0.0, 1.0)) * min(w.wide / (abs(dot(d, w.gx)) + abs(dot(d, w.gy)) + 1e-6), 1.0);      // where a bent arm presses them together they would be scribble`}
  float pale = cc.g * cloth;      // a white sleeve under the lamps burnt out and lost the arm in it: it is painted darker, gleams less and shows more of the muscles
  o.color = mix(o.color, mix(min(cc.rgb, vec3(0.62)), sheet, card), cloth); o.rough = mix(o.rough, mix(0.70, 0.30, card), cloth); o.sheen = 0.35 * cloth - 0.28 * pale; o.skin = 1.0 - cloth; o.slope *= 1.0 - 0.45 * cloth + 0.35 * pale;
  // gloves: the back in the glove's colour with a second one in the seams, the palm in leather
  float make = fract(w.seed * 41.0); vec3 second = slot(${SLOT.number}).rgb, skin_ = mix(glove.rgb * 0.86, make > 0.62 ? glove.rgb * 0.72 : glove.rgb * 0.30 + 0.012, palm);
  ${fine`skin_ = mix(skin_, palm < 0.5 && make < 0.40 ? glove.rgb * 0.55 + 0.02 : second, seam.y * mix(step(0.2, make), 0.85, palm)); skin_ = mix(skin_, dot(glove.rgb, vec3(0.3, 0.6, 0.1)) < 0.10 ? skin_ + 0.035 : skin_ * 0.42, seam.x * 0.8) * seam.z;`}
  o.color = mix(o.color, mix(skin_, second, cover(0.545 - u, soft) * 0.8 * (1.0 - palm)), on); o.rough = mix(o.rough, 0.58, on); o.sheen = mix(o.sheen, 0.25 * (1.0 - palm), on); o.skin *= 1.0 - on; o.open = mix(o.open, 1.0, on);
  w.soil = 0.5; w.spot = clamp(1.3 - abs(u - 0.305) * 14.3, 0.0, 1.0) * clamp(0.17 - (w.bn.y + w.bn.z) * 1.67, 0.0, 1.0);
}
void paintSkin(inout Paint o, inout Where w) {
  // sweat lies on him in patches
  float sweat = slot(${SLOT.hair}).a; o.color = w.skin.rgb * (0.91 + 0.16 * grit(w.p * 1.1)); o.rough = mix(0.58, 0.30, sweat * clamp(2.0 * grit(w.p * vec3(2.19, 1.06, 2.19) + w.seed * 0.16) - 0.5, 0.0, 1.0)); o.skin = 1.0;
  if (w.u < -0.5) paintHead(o, w); else paintArm(o, w);
}
void paintEye(inout Paint o, inout Where w) {
  vec3 c = vec3(w.side * 0.03039, 1.76732, 0.10942), p = w.p, d = normalize(p - c), g = vec3(0.0, 0.0, 1.0); bool light = w.skin.g > 0.34 && fract(w.seed * 23.0) > 0.35;
  ${fine`// it looks at the ball as far as it can turn: the ball in the frame of the head, seen from this eye
  vec4 r0 = texelFetch(uBones, ivec2(HEAD, vId.y), 0), r1 = texelFetch(uBones, ivec2(HEAD + 1, vId.y), 0), r2 = texelFetch(uBones, ivec2(HEAD + 2, vId.y), 0);
  vec3 to = uBall - vec3(dot(r0.xyz, c) + r0.w, dot(r1.xyz, c) + r1.w, dot(r2.xyz, c) + r2.w); g = r0.xyz * to.x + r1.xyz * to.y + r2.xyz * to.z;
  vec2 turn = clamp(vec2(turnOf(g.x, max(g.z, 0.05)), turnOf(g.y, length(g.xz))) * 6.28319, vec2(-0.40, -0.22), vec2(0.40, 0.16)); g = vec3(sin(turn.x) * cos(turn.y), sin(turn.y), cos(turn.x) * cos(turn.y));`}
  vec3 off = d - g * dot(d, g), iris = light ? vec3(0.09, 0.11, 0.10) : vec3(0.045, 0.021, 0.010); float r = length(off) * 0.01526;
  ${fine`iris = (light ? fract(w.seed * 31.0) > 0.6 ? vec3(0.105, 0.110, 0.050) : vec3(0.115, 0.165, 0.190) : vec3(0.060, 0.028, 0.013)) * (0.6 + 0.8 * grit(vec3(normalize(off + 1e-5).xy * 0.28, w.seed * 0.28))) * (1.0 - 0.6 * clamp(r * 830.0 - 3.75, 0.0, 1.0)); o.turn = normalize(d + g * 0.25 * clamp(4.1 - r * 625.0, 0.0, 1.0));`}
  o.color = mix(mix(vec3(0.40, 0.355, 0.33), iris, cover(0.0058 - r, w.soft)), vec3(0.003), cover(0.0022 - r, w.soft)) * mix(1.0, 0.45, clamp((p.y - c.y) * 180.0, 0.0, 1.0)) * mix(1.0, 0.55, clamp(abs(p.x - c.x) * 143.0 - 1.14, 0.0, 1.0)); o.rough = 0.05;      // in the shade of the lid and in the corners
}

// Hair on a bare head: layers over the scalp, each keeps fewer and shorter hairs than the one below. u: 0 at the skin, 1 at the tips.
void unroll(vec3 p, out vec2 at, out vec2 dx, out vec2 dy) {      // as in paintHead(), and its steps from pixel to pixel
  vec2 r = vec2(p.x, p.z - 0.020); float t = atan(r.x, r.y) / 3.14159265, far = pow(1.0 - min(abs(t), 1.0), 1.7), k = 0.5 * 2.7 * far / (3.14159265 * max(dot(r, r), 1e-4)); vec3 gx = dFdx(p), gy = dFdy(p);
  at = clamp(vec2(0.5 + 0.5 * sign(t) * (1.0 - far * (1.0 - abs(t))), (1.866 - p.y) / 0.256), 0.003, 0.997); dx = vec2((r.y * gx.x - r.x * gx.z) * k, -gx.y / 0.256); dy = vec2((r.y * gy.x - r.x * gy.z) * k, -gy.y / 0.256);
}
// Where hair grows on a short, a faded and a thin head, as in paintHead()
vec3 scalpOf(vec3 p, vec2 at, vec2 gx, vec2 gy) {
  vec2 r = vec2(p.x, p.z - 0.020); float y = p.y + 0.014 * (noise3(p * vec3(160.0, 40.0, 160.0)) - 0.5);
  return mix(textureGrad(uHair, (at + vec2(1.0, 0.0)) * THIRD, gx, gy).rgb, vec3(1.0, smoothstep(1.690, 1.775, y), 0.95) * smoothstep(1.672, 1.712, y), smoothstep(0.45, 0.80, -r.y / max(length(r), 1e-4)));
}
void paintHair(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 hair = slot(${SLOT.hair}); vec2 at, dx, dy; unroll(p, at, dx, dy);
  vec3 scalp = mix(scalpOf(p, at, dx * THIRD, dy * THIRD), vec3(1.0, 1.0, 0.45), smoothstep(1.853, 1.862, p.y));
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
  o.color = hair.rgb * mix(0.55, 1.30, u) * (0.65 + 0.7 * fine); o.rough = mix(0.58, 0.80, curly); o.open = mix(0.30, 0.85, u); o.sheen = 0.10; o.height = n * 0.0035 * (1.0 - far);
}
// u: 0..1 from root to tip, v: number of the lock
void paintLocks(inout Paint o, inout Where w) {
  ${OPEN}
  vec3 c = slot(${SLOT.hair}).rgb; float one = fract(v * 61.8), dyed = step(0.70, fract(seed * 29.0)) * smoothstep(0.35, 0.65, u + 0.2 * one);
  float felt = noise3(vec3(p.x * 330.0, p.y * 210.0, p.z * 330.0)), turns = sin(u * 95.0 + one * 40.0 + felt * 3.0);
  o.color = mix(c * (1.1 + 1.6 * one), mix(vec3(0.30, 0.15, 0.05), vec3(0.16, 0.03, 0.02), step(0.86, fract(seed * 29.0))), dyed) * (0.55 + 0.75 * felt) * (1.0 + 0.18 * turns); o.rough = 0.72; o.sheen = 0.2; o.height = near * (felt * 0.0012 + turns * 0.0004);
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
  vec3 p = w.p; float ax = w.ax, soft = w.soft, seed = w.seed;
  if (w.u < -0.0046) { bool cushion = w.u < -0.0425; o.color = cushion && fract(seed * 7.0) > 0.55 ? vec3(0.50) : cushion ? vec3(0.030) : vec3(0.016); o.rough = cushion ? 0.42 : 0.9; return; }      // inside: dark foam, and the cushions at the jaw in glossy vinyl
  vec4 shell = slot(${SLOT.shell}), a = slot(${SLOT.shellA}), b = slot(${SLOT.shellB}), logo = slot(${SLOT.logo}), plate = slot(${SLOT.plate}), word = slot(${SLOT.word}); float edge = slot(${SLOT.cut}).x, metal = slot(${SLOT.mask}).a;
  // the pictures of tools/model/helmet.py, seen from the ear; the right side is the mirror image
  vec3 d = normalize(w.q0 - SHELL), n = shellNormal(w.q0); vec2 at = d.zy * 0.485 / (1.0 + d.x), level = vec2(log2(soft * 3500.0)); vec3 r = textureLod(uRelief, 0.5 + at, level.x).rgb, m = textureLod(uMarks, 0.5 + at, level.x).rgb; vec2 g = (r.xy * 255.0 - 128.0) / 127.0;
  n = normalize(n + (vec3(0.0, 1.0, 0.0) - (n + vec3(1.0, 0.0, 0.0)) * (n.y / (n.x + 1.0))) * g.x + (vec3(0.0, 0.0, 1.0) - (n + vec3(1.0, 0.0, 0.0)) * (n.z / (n.x + 1.0))) * g.y); n.x *= w.side; o.turn = n;
  ${fine`o.turn = mix(w.bn, n, smoothstep(0.35, 0.75, dot(w.bn, n)));      // on the cut edges the mesh knows better`}
  float torn = clamp(length(g) * 2.2 - 0.22, 0.0, 1.0) ${fine`* clamp(soft * 2100.0 - 0.33, 0.0, 1.0)`};      // the edge of a vent narrower than a pixel would sparkle
  o.color = shell.rgb; o.rough = mix(shell.a, 0.50, torn); o.metal = metal; vec3 pale = dot(shell.rgb, vec3(0.3, 0.6, 0.1)) < 0.22 ? vec3(0.62, 0.61, 0.58) : vec3(0.05);
  if (a.a > 0.0) {                                                         // Orlando's middle stripe is a bolt, San Antonio's a woven border
    float all_ = a.a + b.a, along = atan(p.z, p.y - 1.772) * 0.140 + 0.03, z = fract(along * ${f(1 / 0.115)}), out_ = cover(ax - all_, soft);
    float in_ = edge > ${f(EDGE.step - 0.5)} && edge < ${f(EDGE.step + 0.5)} ? cutAt(vec2((p.x / all_ * 0.032 + ${f(0.040 - FRAME.sleeve[0])}) * ${f(1 / FRAME.sleeve[2])}, along * ${f(1 / REPEAT.sleeveBlanket)}), ${f(layer('sleeveBlanket'))}, ${f(FRAME.sleeve[2])}, soft).y : cover(a.a - (edge > ${f(EDGE.bolt - 0.5)} && edge < ${f(EDGE.bolt + 0.5)} ? abs(p.x + 0.010 - 0.020 * min(z * 1.47, (1.0 - z) * 3.125)) : ax), soft);
    o.color = mix(mix(b.rgb, a.rgb, in_), o.color, out_); o.metal *= out_;
  }
  vec2 q = clamp((p.zy - vec2(-0.022, 1.8060)) / 0.122 + 0.5, 0.0, 1.0);                 // the mark looks forward on both sides
  if (logo.z > 0.0 && ax > 0.055) { vec4 t = textureLod(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw, level.x - 0.5); o.color = o.color * (1.0 - t.a) + t.rgb; o.metal *= 1.0 - t.a; }
  if (p.z < -0.05 && word.a > -0.5) {      // his number on the back, one on each side of the ridge
    float k = ${f(DIGIT.h / 0.035)}, e = clamp(soft * k, 0.35, 7.0), on = cover(numeral(vec2(w.side * 0.0730 - p.x, p.y - 1.7420), k, slot(${SLOT.place}), slot(${SLOT.number}).a, slot(${SLOT.outline}).a, slot(${SLOT.yoke}).a, log2(e)), e); o.color = mix(o.color, pale, on);
  }
  // rubber bumpers, screws and studs, and paint of other helmets, more with every hit
  ${fine`vec2 on = p.z > 0.0 ? vec2(p.x / 0.0760, (p.y - 1.8085 + 0.9 * ax * ax) / 0.0190) : vec2(-p.x / 0.0800, (p.y - 1.6990 - ax * ax) / 0.0170); plate.rgb = mix(plate.rgb, word.rgb, wordOf(vec2(0.5 + on.x, 0.5 - on.y), plate.a, 0.018, soft));      // the team's word at the brow and at the nape`}
  o.color = mix(mix(o.color, plate.rgb, m.x), vec3(0.55, 0.56, 0.58), m.y); o.metal = mix(o.metal * (1.0 - m.x), 0.9, m.y); o.rough = mix(o.rough, 0.40, max(m.x, m.y));
  float hit = slot(${SLOT.head}).w, scar = clamp((textureLod(uMarks, 0.5 + at.yx * w.side * (seed < 0.5 ? 0.95 : -0.95), level.x).b - 1.0 + hit) * 33.0, 0.0, 1.0) * (1.0 - m.y);
  o.color = mix(o.color, pale, scar * 0.62) * clamp(r.z * 1.9 - 0.04, 0.0, 1.0); o.rough = mix(0.9, mix(o.rough, 0.55, scar), clamp(r.z * 2.5, 0.0, 1.0)); o.metal *= 1.0 - scar; o.coat = metal * (1.0 - m.x) * clamp(r.z * 2.5 - 0.25, 0.0, 1.0) * (1.0 - torn);
  w.soil = 0.12;
}
// v: 0 wire, 0.1 the clips that hold it, 0.2 their screws
void paintMask(inout Paint o, inout Where w) {
  vec3 coat = slot(${SLOT.mask}).rgb; o.color = mix(vec3(dot(coat, vec3(0.3, 0.6, 0.1))), coat, 0.86) * 0.78; o.rough = 0.24; if (w.v > 0.05) { o.color = slot(${SLOT.plate}).rgb * 0.7; o.rough = 0.36; }
  ${fine`if (w.v > 0.15) { o.color = vec3(0.50, 0.51, 0.53); o.metal = 0.9; }`}
}
// u: 0 webbing, 0.1 cup, 0.2 buckle, 0.3 stud
void paintStrap(inout Paint o, inout Where w) {
  o.color = w.u < 0.15 ? fract(w.seed * 5.0) > 0.30 ? vec3(0.65) : vec3(0.030) : w.u < 0.25 ? vec3(0.022) : vec3(0.55); o.rough = w.u < 0.05 ? 0.72 : 0.38;
  ${fine`o.metal = w.u > 0.25 ? 0.9 : 0.0; o.color *= 1.0 - 0.95 * cover(0.0024 - length(vec2(abs(w.ax - 0.0125) - 0.0065, w.p.y - 1.6560)), w.soft) * step(abs(w.u - 0.1), 0.05);      // a row of holes in the cup`}
}
// a dark mirror: it shows the stands and the lamps; on some the coating shimmers from blue over violet to gold
void paintVisor(inout Paint o, inout Where w) {
  vec3 shimmer = 0.5 + 0.5 * cos(6.2832 * ((w.p.y * 26.0 + w.ax * 9.0 + 1.2 * w.bn.y + 1.8 * w.bn.z) * 0.35 + vec3(0.62, 0.42, 0.10))); o.color = fract(w.seed * 19.0) > 0.55 ? shimmer * vec3(0.80, 0.62, 0.95) + 0.12 : vec3(0.36, 0.39, 0.46); o.rough = 0.06; o.metal = 1.0;
}
void paintCap(inout Paint o, inout Where w) {
  vec4 logo = slot(${SLOT.logo}); o.color = slot(${SLOT.shell}).rgb; o.rough = 0.85; o.sheen = 0.4;
  ${fine`// sewn from six pieces, on an official's cap with piping
  float a = abs(fract(turnOf(w.p.x, w.p.z - 0.012) * 6.0 + 0.5) - 0.5) * 1.047 * length(w.p.xz - vec2(0.0, 0.012)); if (slot(${SLOT.figure}).w < 1.5) o.color = mix(o.color, slot(${SLOT.shellA}).rgb, cover(0.0018 - a, w.soft) * step(0.012, w.u)); else o.color *= 1.0 - 0.3 * cover(0.0010 - a, w.soft);`}
  if (logo.z > 0.0 && w.p.z > 0.10) { vec2 q = clamp((w.p.xy - vec2(0.0, 1.842)) / 0.046 + 0.5, 0.0, 1.0); vec4 t = textureLod(uLogos, logo.xy + vec2(q.x, 1.0 - q.y) * logo.zw, log2(w.soft * 15000.0)); o.color = o.color * (1.0 - t.a) + t.rgb; }
}
// u: 0 band and boom, 0.1 cup, 0.2 foam of the microphone
void paintHeadset(inout Paint o, inout Where w) { o.color = w.u > 0.05 && w.u < 0.15 && length(w.p.yz - vec2(1.7640, 0.002)) < 0.019 ? slot(${SLOT.shell}).rgb * 0.85 : vec3(0.016); o.rough = w.u > 0.15 ? 0.95 : 0.40; }
`;
