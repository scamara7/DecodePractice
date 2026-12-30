// Paint for the man himself and what he wears on his head: skin, face, hair, gloves and sleeves on bare arms, eyes, helmet,
// face mask, chin strap, visor, cap. GLSL, see athlete-parts.js for the shape of a paint function.
import { SLOT, ARM, EDGE } from './athlete-look.js';
import { NAME, WORDS } from './athlete-atlas.js';
import { f, OPEN, SHUT } from './athlete-parts.js';

export const headPaint = (P, head) => /* glsl */`
const int HEAD = ${head};                          // first texel of the head in the bone texture
uniform sampler2D uFaces, uHair, uRelief, uMarks;
uniform vec3 uBall;
const vec3 SHELL = vec3(0.0, 1.772, 0.027);       // centre of the helmet
void paintSkin(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 hair = slot(${SLOT.hair});
  float mottle = noise3(p * 55.0) * 0.5 + noise3(p * 17.0) * 0.5;
  o.color = skin.rgb * mix(0.90, 1.08, mottle);
  o.rough = mix(0.56, 0.36, hair.a) + (noise3(p * 300.0) - 0.5) * 0.12 * near; o.skin = 1.0;
  o.height = uDetail * noise3(p * 420.0) * 0.00012 * near;
  if (u < -0.5) {
    // the head unrolled around its middle: unroll() in tools/model/face.py
    vec2 r = vec2(p.x, p.z - 0.020); float t = atan(r.x, r.y) / 3.14159265, far = pow(1.0 - min(abs(t), 1.0), 1.7), k = 0.5 * 2.7 * far / (3.14159265 * max(dot(r, r), 1e-4)); vec3 gx = dFdx(p), gy = dFdy(p);
    vec2 at = clamp(vec2(0.5 + 0.5 * sign(t) * (1.0 - far * (1.0 - abs(t))), (1.866 - p.y) / 0.256), 0.003, 0.997), dx = vec2((r.y * gx.x - r.x * gx.z) * k, -gx.y / 0.256), dy = vec2((r.y * gy.x - r.x * gy.z) * k, -gy.y / 0.256);
    float man = slot(${SLOT.head}).x; vec2 four = vec2(0.25, 1.0 / 3.0), three = vec2(1.0 / 3.0, 1.0);
    vec3 feature = textureGrad(uFaces, (at + vec2(mod(man, 4.0), floor(man * 0.25))) * four, dx * four, dy * four).rgb * 2.0;
    vec3 beards = textureGrad(uHair, at * three, dx * three, dy * three).rgb, scalp = textureGrad(uHair, (at + vec2(1.0, 0.0)) * three, dx * three, dy * three).rgb, bump = textureGrad(uHair, (at + vec2(2.0, 0.0)) * three, dx * three, dy * three).rgb - 0.5;
    o.color = skin.rgb * mix(vec3(1.0), feature, smoothstep(1.612, 1.640, p.y)) * mix(0.95, 1.04, mottle);
    // lids, lips and nostrils finer than the mesh: only where the head bone alone carries the skin
    float carried = smoothstep(1.665, 1.675, p.y); vec3 sideways = normalize(vec3(bn.z, 0.0, -bn.x) + 1e-5);
    if (carried > 0.0) o.turn = normalize(bn + (sideways * bump.x + cross(bn, sideways) * bump.y) * 2.0 * carried);
    float front = smoothstep(0.06, 0.12, p.z), lips = (1.0 - smoothstep(0.7, 1.1, length(vec2(p.x, p.y - 1.6945) / vec2(0.026, 0.0095)))) * front;
    float oil = front * (1.0 - smoothstep(0.010, 0.030, ax)) * smoothstep(1.70, 1.72, p.y); o.rough -= lips * 0.10 + oil * 0.08;
    // eye black: a strip under each eye, on some men smeared down the cheek
    float smear = step(0.5, fract(seed * 17.0)); vec2 e = vec2(ax - 0.0345, p.y - 1.7440 + 0.10 * (ax - 0.0345));
    float strip = 1.0 - smoothstep(-0.0008, 0.0008, max(abs(e.x) - 0.0150, abs(e.y) - 0.0042)), run = smoothstep(-0.022, 0.001, e.y) * (1.0 - smoothstep(0.0020, 0.0050, e.y)) * (1.0 - smoothstep(0.009, 0.017, abs(e.x))) * smoothstep(0.25, 0.65, noise3(vec3(p.x * 260.0, p.y * 60.0, seed * 9.0)) + 0.35 * smoothstep(-0.010, 0.001, e.y));
    float black = slot(${SLOT.extra}).z * front * mix(strip, run, smear);
    o.color = mix(o.color, vec3(0.010), black * 0.92); o.rough = mix(o.rough, 0.62, black);
    // hair: strokes from hair.webp in the colour of the man's hair
    scalp = mix(scalp, vec3(1.0, 1.0, 0.45), smoothstep(1.853, 1.862, p.y));
    float grain = noise3(p * vec3(700.0, 500.0, 700.0)), strands = 0.55 + 0.9 * grain;
    float cut = hairKind == 0 ? scalp.r * 0.30 : hairKind == 2 ? scalp.g : hairKind == 4 ? scalp.b : scalp.r;
    float beard = beardKind == 0 ? 0.0 : beardKind == 1 ? beards.r * 0.75 : beardKind == 2 ? beards.g : beardKind == 3 ? beards.b : beards.b * step(1.698, p.y);
    float hairy = max(cut, beard); o.color = mix(o.color, hair.rgb * strands, hairy * 0.96); o.rough = mix(o.rough, 0.70, hairy); o.skin *= 1.0 - hairy; o.height += uDetail * near * (grain * 0.0011 + noise3(p * 230.0) * (hairKind == 3 ? 0.004 : 0.0)) * hairy;
    // a guard between the teeth
    vec4 guard = slot(${SLOT.mouth}); if (guard.a > 0.5) { vec2 g = vec2(p.x / 0.0205, (p.y - 1.6950 - 8.0 * p.x * p.x) / 0.0058); float in_ = (1.0 - smoothstep(0.86, 1.0, dot(g, g))) * front; o.color = mix(o.color, guard.rgb * (0.72 + 0.28 * smoothstep(0.0, 0.0014, abs(p.y - 1.6950))), in_); o.rough = mix(o.rough, 0.18, in_); o.skin *= 1.0 - in_; }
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
  // The eye looks at the ball as far as it can turn: the ball in the frame of the head, seen from this eye.
  vec3 c = vec3(side * ${f(0.03039)}, 1.76732, 0.10942), d = normalize(p - c), g = vec3(0.0); vec4 r0 = texelFetch(uBones, ivec2(HEAD, vId.y), 0), r1 = texelFetch(uBones, ivec2(HEAD + 1, vId.y), 0), r2 = texelFetch(uBones, ivec2(HEAD + 2, vId.y), 0);
  vec3 to = uBall - vec3(dot(r0.xyz, c) + r0.w, dot(r1.xyz, c) + r1.w, dot(r2.xyz, c) + r2.w); g = r0.xyz * to.x + r1.xyz * to.y + r2.xyz * to.z;
  vec2 turn = clamp(vec2(atan(g.x, max(g.z, 0.05)), atan(g.y, length(g.xz))), vec2(-0.40, -0.22), vec2(0.40, 0.16)); g = vec3(sin(turn.x) * cos(turn.y), sin(turn.y), cos(turn.x) * cos(turn.y));
  float r = length(d - g * dot(d, g)) * 0.01526, light = step(0.34, skin.g) * step(0.35, fract(seed * 23.0)), spoke = noise3(vec3(normalize(d - g * dot(d, g) + 1e-5).xy * 9.0, seed * 9.0));
  vec3 iris = mix(vec3(0.060, 0.028, 0.013), mix(vec3(0.115, 0.165, 0.190), vec3(0.105, 0.110, 0.050), step(0.6, fract(seed * 31.0))), light) * (0.6 + 0.8 * spoke);
  o.color = mix(vec3(0.40, 0.355, 0.33), iris, 1.0 - smoothstep(0.0055, 0.0061, r)); o.color *= 1.0 - 0.6 * smoothstep(0.0045, 0.0057, r) * (1.0 - smoothstep(0.0057, 0.0066, r)); o.color = mix(o.color, vec3(0.003), 1.0 - smoothstep(0.0020, 0.0025, r));
  o.color *= mix(1.0, 0.30, smoothstep(-0.0010, 0.0050, p.y - c.y)) * mix(1.0, 0.55, smoothstep(0.008, 0.015, abs(p.x - c.x)));      // shade of the lid and in the corners
  o.turn = normalize(d + g * 0.25 * (1.0 - smoothstep(0.0050, 0.0066, r))); o.rough = 0.05;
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
