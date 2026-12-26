// Paint for the man himself and what he wears on his head: skin, face, hair, gloves and sleeves on bare arms, eyes, helmet,
// face mask, chin strap, visor, cap. GLSL, see athlete-parts.js for the shape of a paint function.
import { SLOT, ARM } from './athlete-look.js';
import { f, OPEN, SHUT } from './athlete-parts.js';

export const headPaint = (P) => /* glsl */`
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

void paintShell(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}

void paintMask(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = slot(${SLOT.mask}).rgb; o.rough = 0.30; o.metal = 0.25;
  ${SHUT}
}

void paintStrap(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = vec3(0.72); o.rough = 0.6;
  ${SHUT}
}

void paintVisor(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = mix(vec3(0.02, 0.025, 0.03), slot(${SLOT.shell}).rgb * 0.25, 0.3); o.rough = 0.05; o.metal = 0.55;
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
