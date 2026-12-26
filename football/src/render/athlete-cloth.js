// Paint for everything that is worn and woven, and the shoes: jersey, pants, socks, belt, towel, the staff's shirts. GLSL,
// see athlete-parts.js for the shape of a paint function and athlete-shader.js for what it may call.
import { SLOT } from './athlete-look.js';
import { NAME, DIGIT } from './athlete-atlas.js';
import { FOLD } from './athlete-folds.js';
import { f, v3, OPEN, SHUT } from './athlete-parts.js';

export const clothPaint = (P, J) => /* glsl */`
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


// Folds: uv 0..1 inside one of the four pictures, metres per unit of uv, how its metres change from pixel to pixel.
// Returns the hollow (-1) to crest (1) value and adds the slopes to o.
float folds(inout Paint o, vec2 uv, float bottom, float mixture, float strength, vec2 du, vec2 dv) {
  vec2 a = clamp(uv, 0.004, 0.996) * 0.5, gx = vec2(du.x, dv.x) * 0.7, gy = vec2(du.y, dv.y) * 0.7;     // the fold pictures are about 0.7 m across
  vec3 A = textureGrad(uFolds, vec2(a.x, a.y + bottom), gx, gy).rgb, B = textureGrad(uFolds, vec2(a.x + 0.5, a.y + bottom), gx, gy).rgb;
  vec3 t = mix(A, B, mixture) * 2.0 - 1.0;
  o.slope += strength * ${f(FOLD.slope)} * (t.x * du + t.y * dv);
  return t.z * strength;
}
void paintJersey(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}

void paintPants(inout Paint o, inout Where w) {
  ${OPEN}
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
  
  ${SHUT}
}

void paintSock(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}

void paintShoe(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}

void paintBelt(inout Paint o, inout Where w) {
  ${OPEN}
  vec3 c = slot(${SLOT.under}).rgb; o.color = mix(slot(${SLOT.figure}).w < 0.5 ? c * 0.6 : vec3(0.02), vec3(0.62), u); o.rough = mix(0.5, 0.28, u); o.metal = u;
  ${SHUT}
}

void paintTowel(inout Paint o, inout Where w) {
  ${OPEN}
  o.color = mix(vec3(0.78), slot(${SLOT.jersey}).rgb, band(-v, 0.215, 0.240)); o.rough = 0.95; o.sheen = 0.6; soil = 0.6;
  ${SHUT}
}

void paintShirt(inout Paint o, inout Where w) {
  ${OPEN}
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
  ${SHUT}
}
`;
