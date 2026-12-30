// Paint for everything that is worn and woven, and the shoes: jersey, pants, socks, belt, towel, the staff's shirts. GLSL,
// see athlete-parts.js for the shape of a paint function and athlete-shader.js for what it may call.
import { SLOT, CUT, TRIM, WEAVE, LEG, EDGE } from './athlete-look.js';
import { PLATE, DIGIT, MARK, NAME, WORDS } from './athlete-atlas.js';
import { f, v3, OPEN, SHUT } from './athlete-parts.js';

export const clothPaint = (P, J) => /* glsl */`
uniform sampler2D uWords;
// Texels inside the edge of cell (column, row) of the picture with the numerals. q runs 0..1 over the cell, y downward.
float cell(vec2 q, float column, float row) {
  if (column < -0.5 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return -${f(DIGIT.reach)};
  return (texture2D(uDigits, vec2((column + clamp(q.x, 0.01, 0.99)) / 10.0, (row + clamp(q.y, 0.01, 0.99)) / ${f(DIGIT.rows)})).r - 0.50196) * ${f(DIGIT.reach * 2)};
}
// A one or two figure number centred on q = 0, again as texels inside the edge. height = height of the cell in metres.
float figures(vec2 q, float height, float tens, float ones, float style) {
  vec4 place = slot(${SLOT.place}); vec2 c = vec2(q.x / height, 0.5 - q.y / height); const float W = ${f(DIGIT.h / DIGIT.w)};
  float b = cell(vec2((c.x - (tens < -0.5 ? 0.0 : place.y)) * W + 0.5, c.y), ones, style);
  return tens < -0.5 ? b : max(b, cell(vec2((c.x - place.x) * W + 0.5, c.y), tens, style));
}
// One of the small marks, as coverage. size = metres of 96 texels, the width of its cell.
float mark(vec2 q, float size, float which) {
  float s = cell(vec2(q.x / size + 0.5, 0.5 - q.y / size * ${f(DIGIT.w / DIGIT.h)}), which, ${f(DIGIT.rows - 1)}), w = clamp(length(fwidth(q)) / size * 58.0, 0.35, 7.0); return smoothstep(-w, w, s);
}
float soft(vec2 q, float height) { return clamp(length(fwidth(q)) / height * ${f(DIGIT.h * 0.6)}, 0.35, 7.0); }
// The same as coverage: x fill, y fill plus outline.
vec2 number(vec2 q, float height, float tens, float ones, float style) {
  float s = figures(q, height, tens, ones, style), w = soft(q, height); return vec2(smoothstep(-w, w, s), smoothstep(-w, w, s + 5.0));
}
// The edge a team cuts into its stripes, 0..1; t = metres along the stripe.
float edgeOf(float t, float kind) {
  if (kind < 0.5) return 0.0;
  if (kind < ${f(EDGE.saw + 0.5)}) return fract(t / 0.022);
  if (kind < ${f(EDGE.bolt + 0.5)}) { float x = fract(t / 0.115); return x < 0.68 ? x / 0.68 : (1.0 - x) / 0.32; }
  if (kind < ${f(EDGE.step + 0.5)}) return floor(abs(fract(t / 0.046) - 0.5) * 7.99) / 3.0;
  if (kind < ${f(EDGE.ridge + 0.5)}) return max(1.0 - abs(fract(t / 0.110 + 0.36) - 0.5) * 2.0, 0.78 - abs(fract(t / 0.071 + 0.10) - 0.5) * 1.7);
  return 0.5 + 0.5 * sin(t * 90.0);
}
// Tone woven into the cloth, about -1..1: only close up, at a distance it is one colour.
float weaveOf(vec3 p, float around, float kind) {
  vec2 q = vec2(around, p.y);
  if (kind < ${f(WEAVE.grain + 0.5)}) { float r = noise3(vec3(q.x * 11.0, q.y * 2.6, 1.0)) * 13.0 + noise3(vec3(q.x * 60.0, q.y * 6.0, 3.0)) * 0.9 + q.x * 14.0; return smoothstep(0.15, 0.85, fract(r)) * smoothstep(1.0, 0.90, fract(r)) * 3.6 - 1.8; }
  if (kind < ${f(WEAVE.storm + 0.5)}) { float r = (q.x + q.y * 0.45) * 70.0 + noise3(vec3(q * 9.0, 2.0)) * 1.6; return smoothstep(0.30, 0.42, abs(fract(r) - 0.5)) * 2.0 - 1.0; }
  if (kind < ${f(WEAVE.blanket + 0.5)}) { vec2 c = abs(fract(q / vec2(0.036, 0.042)) - 0.5); return step(0.5, fract(floor((c.x + c.y) * 6.0) * 0.5)) * 2.0 - 1.0; }
  if (kind < ${f(WEAVE.contour + 0.5)}) { float r = noise3(vec3(q * 7.5, 4.0)) * 9.0; return smoothstep(0.16, 0.06, abs(fract(r) - 0.5)) * 2.0 - 0.4; }
  if (kind < ${f(WEAVE.water + 0.5)}) { float r = q.y * 48.0 + sin(q.x * 58.0 + sin(q.y * 21.0) * 1.7) * 0.42; return smoothstep(0.18, 0.40, abs(fract(r) - 0.5)) * 2.0 - 1.0; }
  if (kind < ${f(WEAVE.forged + 0.5)}) { vec2 c = q * vec2(38.0, 44.0); c.x += 0.5 * mod(floor(c.y), 2.0); c = abs(fract(c) - 0.5); return smoothstep(0.62, 0.40, c.x * 1.1 + c.y) * 2.0 - 1.0; }
  if (kind < ${f(WEAVE.deco + 0.5)}) { vec2 c = q / vec2(0.044, 0.022); c.x += 0.5 * mod(floor(c.y), 2.0); c = vec2(fract(c.x) - 0.5, fract(c.y) * 0.5); return smoothstep(0.28, 0.40, abs(fract(length(c) * 5.0) - 0.5) * 2.0) * 2.0 - 1.0; }
  return fract((q.x * 0.6 + q.y) * 330.0) * 2.0 - 1.0;
}
// The woven border: x runs across it from -1 to 1, t along it. Ground a, stepped diamonds b, two lines c.
vec3 blanket(float x, float t, float w, vec3 a, vec3 b, vec3 c) {
  float d = abs(x), e = 0.62 - 0.50 * floor(abs(fract(t / 0.052) - 0.5) * 7.99) / 3.0;
  vec3 r = mix(a, b, smoothstep(w, -w, d - e)); r = mix(r, a, smoothstep(w, -w, d - (e - 0.36))); return mix(r, c, smoothstep(-w, w, d - 0.80));
}

void paintJersey(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 base = slot(${SLOT.jersey}), yoke = slot(${SLOT.yoke}), n0 = slot(${SLOT.number}), n1 = slot(${SLOT.outline}), collar = slot(${SLOT.collar}), s0 = slot(${SLOT.sleeve0}), cut = slot(${SLOT.cut}), place = slot(${SLOT.place});
  vec3 s1 = slot(${SLOT.sleeve1}).rgb, s2 = slot(${SLOT.sleeve2}).rgb; int shape = int(cut.y + 0.5);
  float back = step(bn.z, 0.0), hem = u;
  u = ax > 0.17 ? dot(q0 - ARM0, normalize(ARM1 - ARM0)) : -0.2;
  o.color = base.rgb; o.rough = mix(0.66, 0.54, smoothstep(1.36, 1.46, p.y)); o.sheen = 0.40;      // stretched over the pads it shines
  // metres around the opening of the sleeve, 0 on top; metres over the shoulder, 0 on its ridge, forward and down the chest positive
  float ring = atan(p.z + 0.050, p.y - 1.445) * 0.085, over = p.z + 0.035 + sign(p.z + 0.035) * max(1.600 - p.y, 0.0), line = 0.0, d;
  float sleeve = smoothstep(1.375, 1.385, p.y) * step(0.15, ax), rivet = 0.0; const float NAPE = 1.464;      // on the back every second colour ends in a level line between the name and the number
  if (shape == ${CUT.bolt}) {
    float t = ax + 0.030, y = 1.590 - 0.62 * ax + 0.105 * (edgeOf(t, ${f(EDGE.bolt)}) - 0.5); if (back > 0.5) y = min(y, NAPE);
    d = (p.y - y) * mix(0.62, 0.9, back); o.color = mix(o.color, yoke.rgb, above(d, 0.0)); line = band(d, -0.0125 + 0.006 * back, 0.0060 * (1.0 - 0.4 * back));
  } else if (shape == ${CUT.ridge}) {
    float y = 1.462 + 0.060 * edgeOf(p.x, ${f(EDGE.ridge)}); if (back > 0.5) y = NAPE - 0.004; d = p.y - y;
    o.color = mix(o.color, yoke.rgb, above(d, 0.0)); line = band(d, -0.0085, 0.0);
  } else if (shape == ${CUT.plates} || shape == ${CUT.check}) {
    d = dot(vec2(ax, p.y) - vec2(0.196, 1.385), vec2(0.875, 0.484)); if (back > 0.5 && shape == ${CUT.plates}) d = max(d, p.y - NAPE);                              // a seam from the collar to the armpit
    float on_ = above(d, 0.0) * smoothstep(1.375, 1.385, p.y + max(ax - 0.21, 0.0));
    if (shape == ${CUT.check}) { vec2 c = vec2(hem, over) / 0.054, e = fwidth(c) + 1e-4, k = smoothstep(vec2(0.25) - e, vec2(0.25) + e, abs(fract(c) - 0.5)); o.color = mix(o.color, mix(base.rgb, yoke.rgb, (k.x + k.y) * 0.5), on_); }
    else o.color = mix(o.color, yoke.rgb, on_);
    line = band(d, -0.0035, 0.0035) * smoothstep(1.375, 1.385, p.y);
    if (shape == ${CUT.plates}) { float a = back > 0.5 && d == p.y - NAPE ? ax : dot(vec2(ax, p.y), vec2(-0.484, 0.875)); rivet = (1.0 - smoothstep(0.0032, 0.0046, length(vec2(d - 0.0135, (fract(a / 0.026) - 0.5) * 0.026)))) * on_ * clamp(1.6 - px * 500.0, 0.0, 1.0); }
  } else if (shape == ${CUT.fan}) {
    vec2 g = vec2(ax - 0.050, over); float r = length(g), t = atan(g.y, g.x) / 0.21, w_ = 0.5 * fwidth(t) + 1e-4; d = back > 0.5 ? p.y - NAPE - 0.012 : (0.196 - r) * step(0.0, over);
    float in_ = above(d, 0.0), ray = smoothstep(-w_, w_, abs(fract(t) - 0.5) - 0.25) * in_ * above(r, 0.026) * (1.0 - back * step(over, -0.05)); o.color = mix(o.color, yoke.rgb, in_); o.color = mix(o.color, s1, ray);
    line = max(band(d, -0.0060, 0.0), band(d, -0.0165, -0.0105));
  } else if (shape == ${CUT.western}) {
    float y = back > 0.5 ? NAPE : 1.476 + 0.44 * abs(ax - 0.112); d = (p.y - y) * mix(0.90, 1.0, back); o.color = mix(o.color, yoke.rgb, above(d, 0.0));
    float dash = step(0.22, fract(ax * 170.0)); line = max(band(d, 0.0045, 0.0062), band(d, 0.0095, 0.0112)) * mix(0.8, dash, near); 
  } 
  o.color = mix(o.color, s0.rgb, line * (shape == ${CUT.check} ? 0.0 : 1.0));
  // stripes sewn parallel to the edge of the sleeve
  float w_ = fwidth(hem) * 0.75 + 1e-6;
  if (shape == ${CUT.bands}) {
    float k = max(floor((hem - 0.007) / 0.0190), 0.0), n = s0.a - 1.0 - k; vec3 sc = n < 0.5 ? s0.rgb : n < 1.5 ? s1 : s2;      // the edge that is turned in belongs to the last stripe
    if (k < s0.a) o.color = mix(o.color, sc, stripe(hem - 0.007 - k * 0.0190, w_, k > 0.0 ? 0.0 : -0.020, 0.0190) * sleeve);
  } else if (shape == ${CUT.blanket}) o.color = mix(o.color, blanket((hem - 0.040) / 0.032, ring, w_ / 0.032, s0.rgb, s1, s2), stripe(hem, w_, 0.008, 0.072) * sleeve);
  else if (shape == ${CUT.wave}) {
    float a = 0.0070 * sin(ring * 74.0), b = 0.0060 * sin(ring * 74.0 - 0.9);
    o.color = mix(o.color, s0.rgb, stripe(hem + a, w_, 0.014, 0.041) * sleeve); o.color = mix(o.color, s1, stripe(hem + b, w_, 0.050, 0.059) * sleeve);
  } else if (shape == ${CUT.western}) o.color = mix(o.color, yoke.rgb, stripe(hem, w_, 0.006, 0.020) * sleeve);
  if (shape != ${CUT.bands}) o.color = mix(o.color, collar.rgb, (1.0 - smoothstep(-w_, w_, hem - 0.0035)) * sleeve * (1.0 - vPaint.w));      // the edge itself is bound in the colour of the collar
  if (cut.z > 0.5 && px < 0.0034) o.color *= 1.0 + 0.10 * weaveOf(p, atan(p.x, abs(p.z) + 0.02) * 0.17, cut.z) * smoothstep(0.0034, 0.0014, px) * uDetail;      // from further away it would only be grain
  o.color = mix(o.color, collar.rgb, 1.0 - above(v, 0.0170));
  // numbers: chest, back and on top of the shoulders
  float print = 0.0, thread = 0.0;
  if (n1.a > -0.5) {
    vec2 q = vec2(back > 0.5 ? -p.x : p.x, p.y); float size = 0.0;
    if (abs(bn.z) > 0.30 && p.y > 1.10 && p.y < 1.50) { size = back > 0.5 ? 0.346 : 0.304; q.y -= back > 0.5 ? 1.313 : 1.343;
      float drop = back > 0.5 ? p.z + 0.140 : 0.141 + 0.16 * (1.45 - p.y) - p.z; q.x = q.x * (n0.a > -0.5 ? 1.0 + 0.07 * back : 1.0) + sign(q.x) * mix(0.42, 0.32, back) * max(drop, 0.0); }                // rolled around the ribs, not projected onto them
    else if (bn.y > 0.45 && ax > 0.10 && hem > 0.030 && p.y > 1.35) { size = 0.120; q = vec2(-side * (p.z + 0.020), 0.182 - ax); }
    if (size > 0.0 && abs(q.x) < size * 0.62 && abs(q.y) < size * 0.5) {
      float s = figures(q, size, n0.a, n1.a, yoke.a), e = soft(q, size), rim = place.z > ${f(TRIM.plain + 0.5)} && place.z < ${f(TRIM.shade - 0.5)} ? 5.0 : 0.0;
      if (place.z > ${f(TRIM.shade - 0.5)} && place.z < ${f(TRIM.shade + 0.5)}) {
        vec2 drop = vec2(-1.0, 1.0) * size * ${f(1.7 / DIGIT.h)}; float under = -20.0, leap = px > 0.0025 ? 2.0 : px > 0.0020 ? 1.0 : 0.5; for (float k = leap; k < 4.5; k += leap) under = max(under, figures(q + drop * k, size, n0.a, n1.a, yoke.a)); print = smoothstep(-e, e, under); o.color = mix(o.color, n1.rgb, print);
      } else if (place.z > ${f(TRIM.double - 0.5)} && place.z < ${f(TRIM.double + 0.5)}) { print = smoothstep(-e, e, s + 9.0); o.color = mix(o.color, slot(${SLOT.shade}).rgb, print); }
      if (rim > 0.0) { float a = smoothstep(-e, e, s + rim); print = max(print, a); o.color = mix(o.color, size < 0.2 && dot(abs(n1.rgb - slot(${SLOT.sewn}).rgb), vec3(1.0)) < 0.2 ? o.color : n1.rgb, a); }
      float fill = smoothstep(-e, e, s); print = max(print, fill); o.color = mix(o.color, size < 0.2 ? slot(${SLOT.sewn}).rgb : n0.rgb, fill);
      if (place.z > ${f(TRIM.inline - 0.5)}) o.color = mix(o.color, n1.rgb, smoothstep(-e, e, s - 4.6) * (1.0 - smoothstep(-e, e, s - 6.4)) * (1.0 - smoothstep(0.9, 2.2, e)));
      thread = near * fill * (1.0 - smoothstep(0.5, 1.0, abs(s - 1.7))) * step(0.35, fract((q.x + q.y) * 420.0));        // the zigzag that holds it
    }
  }
  if (back > 0.5 && collar.a > 0.0 && abs(p.y - 1.525) < 0.045) {
    vec2 t = vec2(-p.x / ${f(PLATE.w * PLATE.metre)} + 0.5, 0.5 - (p.y - 1.527 + 0.30 * p.x * p.x) / ${f(PLATE.h * PLATE.metre)});
    if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
      float row = slot(${SLOT.extra}).x, e = clamp(fwidth(t.y) * ${f(PLATE.h * 0.7)}, 0.4, 3.0), s = (texture2D(uNames, vec2(t.x, (row + clamp(t.y, 0.03, 0.97)) * ${f(1 / PLATE.rows)})).r - 0.50196) * ${f(PLATE.reach * 2)};
      float a = smoothstep(-e, e, s); o.color = mix(o.color, slot(${SLOT.sewn}).rgb, a); print = max(print, a);
      vec2 m = vec2(abs(p.x) - collar.a * 0.5 - 0.012, abs(t.y - 0.5) * ${f(PLATE.h * PLATE.metre)} - ${f(PLATE.h * PLATE.metre / 2 - 0.001)}); float rim = max(m.x, m.y); thread = max(thread, near * (1.0 - smoothstep(0.0004, 0.0010, abs(rim))) * step(0.4, fract((p.x + p.y) * 330.0)));   // the strip of cloth it is sewn to
    }
  }
  // what a real league sews on: its shield under the collar, the captain's C with his stars, the patch of the season, the maker's mark, the word of the team
  if (n1.a > -0.5 && px < 0.006 && slot(${SLOT.shade}).a > -1.5) {
    const vec3 INK = vec3(0.012, 0.014, 0.022), CHALK = vec3(0.74); float stars = slot(${SLOT.shade}).a, a = 0.0; vec3 thread_ = slot(${SLOT.sewn}).rgb; if (dot(abs(n0.rgb - o.color), vec3(1.0)) > dot(abs(thread_ - o.color), vec3(1.0))) thread_ = n0.rgb;
    if (back < 0.5 && ax < 0.16 && p.y > 1.46) {
      float up = base.a * 0.012; vec2 q = vec2(p.x, p.y - 1.5115); a = mark(q, 0.0245, ${f(MARK.shield)}); o.color = mix(o.color, CHALK, a); o.color = mix(o.color, INK, mark(q, 0.0245, ${f(MARK.crest)})); print = max(print, a);
      q = vec2(p.x + 0.108, p.y - 1.5050 - up); a = mark(q, 0.046, ${f(MARK.patch)}); o.color = mix(o.color, INK, a); o.color = mix(o.color, vec3(0.70, 0.48, 0.12), mark(q, 0.046, ${f(MARK.season)})); print = max(print, a);
      if (stars > -0.5) {
        q = vec2(p.x - 0.108, p.y - 1.5120 - up); a = mark(q, 0.030, ${f(MARK.captain)}); o.color = mix(o.color, thread_, a); print = max(print, a);
        q.y += 0.0265; float k = clamp(floor(q.x / 0.0105 + 2.0), 0.0, 3.0); a = mark(q - vec2((k - 1.5) * 0.0105, 0.0), 0.0112, ${f(MARK.star)}); o.color = mix(o.color, k < stars ? vec3(0.72, 0.50, 0.10) : CHALK, a); print = max(print, a);
      }
      if (shape == ${CUT.bands} || shape == ${CUT.blanket} || shape == ${CUT.wave} || shape == ${CUT.plates}) {
        vec2 t = vec2(p.x / 0.118 + 0.5, 0.5 - (p.y - 1.4840) / 0.0197);
        if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) { float e = clamp(fwidth(t.y) * 34.0, 0.4, 3.0); a = smoothstep(-e, e, (texture2D(uWords, vec2(t.x, (yoke.a + clamp(t.y, 0.03, 0.97)) / ${f(WORDS)})).r - 0.50196) * ${f(NAME.reach * 2)}); o.color = mix(o.color, n0.rgb, a); print = max(print, a); }
      }
    }
    if (sleeve > 0.5 && hem > 0.05) { a = mark(vec2(side * (ring - 0.052), hem - 0.0865), 0.024, ${f(MARK.maker)}); o.color = mix(o.color, thread_, a); print = max(print, a); }
  }
  o.color *= 1.0 - 0.30 * thread;
  // open mesh on the body, tight knit on the shoulders, tackle twill for the numerals
  vec2 h = vec2(p.x + p.z * 0.7, p.y) * 340.0; h.x += 0.5 * mod(floor(h.y), 2.0);
  float hole = 1.0 - smoothstep(0.18, 0.34, length(fract(h) - 0.5));
  o.color *= 1.0 - 0.34 * hole * near * (1.0 - print); o.rough = mix(o.rough, 0.60, print); o.sheen *= 1.0 - 0.5 * print;
  o.color *= 1.0 - 0.72 * vPaint.w;
  jerseyFolds(o, p, uDetail * 1.15 * (1.0 - 0.45 * print));                 // twill is stiffer than mesh
  o.height = uDetail * (print * 0.0007 - 0.00025 * hole * near * (1.0 - print) - 0.0003 * thread + 0.0012 * rivet); o.color = mix(o.color, vec3(0.42, 0.44, 0.46), rivet); o.metal = 0.7 * rivet; o.rough = mix(o.rough, 0.35, rivet);
  spot = max(smoothstep(0.02, 0.14, u) * smoothstep(0.17, 0.24, ax), smoothstep(0.35, 0.75, abs(bn.x)) * smoothstep(1.22, 1.10, p.y));
  soil = 0.45;
  ${SHUT}
}

void paintPants(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 base = slot(${SLOT.pants}); o.color = base.rgb; bool satin = part == ${P.PANTS}; o.rough = satin ? 0.45 : 0.80; o.metal = satin ? 0.14 : 0.0; o.sheen = 0.30;      // satin: a broad gleam on what looks at the lamps, dull beside it
  vec2 leg = legCoord(q0); u = leg.x; v = leg.y;
  vec4 cut = slot(${SLOT.cut}); vec3 p0 = slot(${SLOT.pants0}).rgb, p1 = slot(${SLOT.pants1}).rgb, p2 = slot(${SLOT.pants2}).rgb; int leg_ = part == ${P.PANTS} ? int(cut.w + 0.5) : 0;
  float half_ = part == ${P.PANTS} ? 0.0125 + 0.0065 * base.a : 0.014, x = v, e = fwidth(v) * 0.75 + 1e-6;
  if (leg_ == ${LEG.stripe}) {
    x = abs(v) / half_;
    if (base.a > 0.5 && x < 1.3) {
      float k = base.a > 2.5 ? step(x, 0.36) : clamp(floor((1.0 - x) * base.a), 0.0, base.a - 1.0);     // three: side by side, two: one inside the other
      o.color = mix(o.color, k < 0.5 ? p0 : k < 1.5 ? p1 : p2, 1.0 - above(x, 1.0));
    }
  } else if (leg_ == ${LEG.bolt}) { half_ = 0.034; x = v - 0.036 * (edgeOf(u + 0.02, ${f(EDGE.bolt)}) - 0.5) - 0.004; float thick = 0.0150 - 0.012 * smoothstep(0.10, 0.48, u); o.color = mix(o.color, p0, band(x, -thick, thick)); }
  else if (leg_ == ${LEG.blanket}) { half_ = 0.029; o.color = mix(o.color, blanket(v / half_, u, e / half_, p0, p1, p2), band(v, -half_, half_)); }
  else if (leg_ == ${LEG.wedge}) { half_ = 0.045; float thick = 0.046 * (1.0 - smoothstep(-0.02, 0.50, u)) + 0.002, c = v + 0.018 * edgeOf(u, ${f(EDGE.ridge)}) * smoothstep(0.02, 0.10, u) * (1.0 - smoothstep(0.30, 0.46, u)); o.color = mix(o.color, p0, band(c, -thick, thick)); }
  else if (leg_ == ${LEG.wave}) { half_ = 0.032; float a = 0.0075 * sin(u * 42.0), b = 0.0065 * sin(u * 42.0 - 0.8); o.color = mix(o.color, p0, band(v + a, -0.020, 0.008)); o.color = mix(o.color, p1, band(v + b, 0.016, 0.0245)); }
  else if (leg_ == ${LEG.seam}) { half_ = 0.019; o.color = mix(o.color, p1, max(band(v, -0.019, -0.0125), band(v, 0.0125, 0.019))); o.color = mix(o.color, p0, band(v, -0.0065, 0.0065)); }
  else if (leg_ == ${LEG.pair}) { half_ = 0.017; o.color = mix(o.color, p0, band(abs(v), 0.0085, 0.0165)); }
  else { half_ = 0.021; float row = band(abs(abs(v) - 0.0265), -1.0, 0.0011) * mix(0.75, step(0.25, fract(u * 170.0)), near); o.color = mix(o.color, p0, band(v, -half_, half_)); o.color = mix(o.color, p1, max(row, band(v, -0.0085, 0.0085))); }
  if (cut.z > ${f(WEAVE.grain + 0.5)} && px < 0.0035) o.color *= 1.0 + 0.045 * weaveOf(vec3(0.0, u, 0.0), v, cut.z) * smoothstep(0.0035, 0.0014, px) * uDetail;
  if (part == ${P.PANTS} && p.x > 0.0 && abs(u - 0.095) < 0.02 && px < 0.004) o.color = mix(o.color, p0, mark(vec2(0.070 - v, 0.095 - u), 0.024, ${f(MARK.maker)}));
  float stitch = smoothstep(0.0016, 0.0004, abs(abs(v) - half_ - 0.004)) + smoothstep(0.0016, 0.0004, abs(ax - 0.002)) * step(0.93, p.y) * step(0.0, bn.z);
  o.color *= 1.0 - 0.30 * stitch * near; o.color *= 1.0 - 0.72 * vPaint.w;
  o.color *= 1.0 - 0.06 * near * step(0.5, fract((p.y + p.x * 0.5) * 800.0));
  float bend = (u - 0.45) / 0.09, knee = exp(-bend * bend), hip = smoothstep(0.90, 1.0, p.y);
  soil = part == ${P.PANTS} ? 0.8 : 0.1;
  if (part == ${P.PANTS}) {
    float knit = smoothstep(0.455, 0.500, u), cuff = smoothstep(0.516, 0.519, u), fork = smoothstep(0.034, 0.012, ax) * smoothstep(0.850, 0.800, p.y);      // below the knee the cloth is a dull stretch knit with a ribbed cuff
    pantsFolds(o, p, uDetail * (1.0 - 0.45 * knit) * (1.0 - fork)); o.open *= 1.0 - 0.45 * fork; o.rough = mix(o.rough, 0.72, knit); o.metal *= 1.0 - knit; o.color *= 1.0 - 0.10 * cuff - 0.14 * near * cuff * step(0.55, fract(v * 420.0)); o.height -= uDetail * 0.0006 * smoothstep(0.0022, 0.0006, abs(u - 0.5175));
    if (gear.z > 0.5) {   // a hinged brace over the pants: a black sleeve with the kneecap open, a bar with its hinge on either side, straps above and below. Or a plain sleeve
      bool plain = gear.z > 1.5; float a = abs(v - 0.10), d = u - 0.45, joint = length(vec2(a - 0.080, d)), hard = plain ? 0.0 : max((1.0 - above(abs(a - 0.080), 0.010)) * (1.0 - above(abs(d), 0.10)), 1.0 - above(joint, 0.020)), strap = plain ? 0.0 : 1.0 - above(abs(abs(d) - 0.084), 0.018);
      float on_ = (1.0 - above(abs(d), 0.105)) * (plain ? 1.0 : smoothstep(0.92, 1.04, length(vec2(a / 0.050, (d + 0.008) / 0.056))));
      o.color = mix(o.color, plain ? slot(${SLOT.under}).rgb : mix(mix(vec3(0.028), vec3(0.060), hard), mix(vec3(0.012), vec3(0.30), 1.0 - above(joint, 0.007)), max(strap, 1.0 - above(joint, 0.007))), on_);
      o.rough = mix(o.rough, mix(0.70, 0.36, hard), on_); o.metal *= 1.0 - on_; o.height += uDetail * on_ * (0.0020 + 0.0014 * max(hard, strap));
    }
    spot = max(smoothstep(0.10, 0.03, abs(u - 0.45)) * smoothstep(0.0, 0.05, v), smoothstep(0.07, 0.0, abs(v)) * smoothstep(0.30, 0.10, u) * 0.8); soil *= mix(1.0, 0.12, smoothstep(0.13, 0.06, ax) * smoothstep(0.72, 0.80, p.y));
  } else o.height += uDetail * noise3(vec3(p.x * 16.0, p.y * 52.0 + p.x * 30.0, p.z * 14.0)) * 0.0038 * max(knee * (0.4 + 0.6 * step(bn.z, 0.0)), hip * 0.7);
  
  ${SHUT}
}

void paintSock(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 base = slot(${SLOT.sock}); o.color = base.rgb; o.rough = 0.82; o.sheen = 0.35;
  vec2 leg = legCoord(q0); u = leg.x; v = leg.y;
  vec4 cut = slot(${SLOT.cut}); float at = u - 0.625 - (cut.x > ${f(EDGE.step - 0.5)} ? 0.012 * (edgeOf(v, cut.x) - 0.5) : 0.0), k = floor(at / 0.030);
  if (k >= 0.0 && k < base.a) o.color = mix(o.color, k < 0.5 ? slot(${SLOT.sock0}).rgb : slot(${SLOT.sock1}).rgb, stripe(at - k * 0.030, fwidth(u) * 0.75 + 1e-6, 0.004, 0.026));
  int style = int(gear.w + 0.5); vec3 shoe = slot(${SLOT.shoe}).rgb;
  if (style == 1) o.color = mix(o.color, vec3(0.76), above(u, 0.735));
  o.color *= 1.0 - 0.16 * near * (0.5 + 0.5 * sin(v * 2400.0));
  if (style == 2) { float bare = 1.0 - above(u, 0.760); o.color = mix(vec3(0.76), base.rgb, step(0.5, seed)); bareLeg(o, q0, skin, bare); }
  if (style == 3) { float wrap = above(u, 0.800); o.color = mix(o.color, vec3(0.74) * (1.0 - 0.2 * smoothstep(0.8, 1.0, abs(sin(u * 240.0 + v * 30.0)))), wrap); }
  soil = 0.7;
  ${SHUT}
}

void paintBelt(inout Paint o, inout Where w) {
  ${OPEN}
  if (slot(${SLOT.figure}).w < 0.5) {   // a player: a belt in the first colour of his stripes, held by loops of his pants, and the white draw string
    float at = abs(atan(p.x, p.z + 0.01)), loop = 1.0 - above(min(min(abs(at - 0.75), abs(at - 1.75)), abs(at - 2.65)) * 0.17, 0.007);
    o.color = mix(mix(slot(${SLOT.pants0}).rgb * (0.92 - 0.12 * near * step(0.5, fract(v * 260.0))), slot(${SLOT.pants}).rgb * 0.94, loop), vec3(0.66, 0.64, 0.59), u); o.rough = 0.62; o.sheen = 0.3; o.height = uDetail * near * 0.0005 * abs(fract(v * 260.0) - 0.5);
  } else { float buckle = band(ax, -1.0, 0.022) * step(0.0, p.z); o.color = mix(vec3(0.02), vec3(0.55), buckle); o.rough = mix(0.5, 0.3, buckle); o.metal = buckle; }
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
    vec2 s = vec2(atan(p.z + 0.018, dot(q0 - ARM0, vec3(0.766, 0.643, 0.0))) * 1.432, p.x / 0.052), w = fwidth(s) * 0.75 + 1e-5, t = smoothstep(-w, w, abs(fract(s) - 0.5) - 0.25);    // sleeve and body, each with its own measure. A quarter turn of the sleeve is 2.25 stripes
    o.color = mix(o.color, trim, mix(t.y, t.x, sleeve));
    if (bn.z < -0.3 && n1.a > -0.5) { vec2 q = vec2(-p.x, p.y - 1.40); float box = band(abs(q.x), -1.0, 0.085) * band(abs(q.y), -1.0, 0.070); o.color = mix(o.color, trim, box); o.color = mix(o.color, base.rgb, number(q, 0.125, slot(${SLOT.number}).a, n1.a, 3.0).x); }
    if (bn.z > 0.3) { vec2 q = vec2(p.x - 0.075, p.y - 1.385); o.color = mix(o.color, trim, band(abs(q.x), -1.0, 0.034) * band(abs(q.y), -1.0, 0.040)); }
  }
  o.height = uDetail * (noise3(vec3(p.x * 22.0 + p.y * 9.0, p.y * 9.0, p.z * 18.0)) * 0.0080 + noise3(p * 45.0) * 0.0020);
  o.color = mix(o.color, slot(${SLOT.collar}).rgb, max(1.0 - above(v, 0.022), above(u, 0.190) * step(0.19, ax)));
  if (bn.z > 0.0) o.color *= 1.0 - 0.45 * (1.0 - smoothstep(0.0008, 0.0022, ax)) * step(1.37, p.y);
  o.color *= 1.0 - 0.72 * vPaint.w;
  ${SHUT}
}

// Cleats: knit upper, glossy pieces sewn on (the outlines are those of shoe_panels in tools/model/parts.py), laces, a sole plate
// with studs. u counts the height above the ground; the fine model adds 1 where its laces are real and 2 on the laces.
void paintCleat(inout Paint o, inout Where w) {
  ${OPEN}
  vec4 shoe = slot(${SLOT.shoe}); vec3 team = slot(${SLOT.jersey}).rgb, white = vec3(0.70);
  vec3 trim = dot(abs(team - shoe.rgb), vec3(1.0)) > 0.25 ? team : slot(${SLOT.number}).rgb;
  float piece = floor(u + 0.5), x = dot(q0 - LEG2, ${v3(J.footX)}), top = smoothstep(0.25, 0.5, bn.y), kind = fract(seed * 7.3); u -= piece;
  bool plain = shoe.a < 0.5;      // the black shoes of the officials
  vec3 lace = plain ? vec3(0.03) : mix(white, trim, step(0.62, kind)), panel = plain ? shoe.rgb * 0.7 : mix(shoe.rgb, trim, step(0.35, kind));
  o.sheen = 0.05;
  if (piece > 1.5) { o.color = lace; o.rough = 0.8; o.height = uDetail * near * 0.0002 * sin((x + v) * 5200.0); }
  else {
    float throat = 0.017 + 0.10 * max(v - 0.05, 0.0), lean = v - 0.016 - 0.85 * (u - 0.02);
    float toe = above(0.024 + 0.16 * max(v - 0.10, 0.0), u) * above(v, 0.05);
    float heel = above(-0.016 + 0.38 * (u - 0.02), v) * above(0.072, u);
    float stay = band(abs(x), throat, throat + 0.011) * band(v, 0.020, 0.118) * above(u, 0.045), quarter = band(lean, 0.0, 0.030) * above(u, 0.018) * above(abs(x), 0.019);
    float sewn = max(max(toe, heel), max(stay, quarter)), gap = (1.0 - above(abs(x), throat)) * band(v, 0.014, 0.112) * top;
    o.color = shoe.rgb * (1.0 - 0.22 * near * smoothstep(0.2, 0.5, length(fract(vec2(x * 1.3 + u * 0.6, v) * 420.0) - 0.5))); o.rough = mix(0.82, 0.50, sewn);
    o.color = mix(o.color, panel, max(quarter, heel)); o.color = mix(o.color, mix(shoe.rgb * 0.78, trim * 0.8, step(0.70, kind)), toe * (1.0 - heel)); o.color = mix(o.color, shoe.rgb * 0.72, stay);
    float hem = max(abs(fract(v * 210.0 + x * x * 900.0) - 0.5) * 2.0 - 0.72, 0.0) * band(v, 0.112, 0.150) * (1.0 - toe); o.color *= 1.0 - 0.8 * hem; o.height -= uDetail * hem * 0.0012;      // where the forefoot bends
    o.color = mix(o.color, shoe.rgb * 0.30 + 0.008, gap);
    if (piece < 0.5) {
      float row = (v - 0.016) * 92.0 + abs(x) * 14.0, cord = smoothstep(0.24, 0.30, abs(fract(row) - 0.5)) * gap;
      o.color = mix(o.color, lace, cord * uDetail); o.height += uDetail * 0.0016 * cord;
    }
    float lining = above(u, 0.098 + 0.30 * max(v - 0.02, 0.0)) * (1.0 - top); o.color *= 1.0 - 0.45 * lining;
    if (gear.w > 2.5 && !plain) { float wrap = band(v, -0.09, 0.085 + 0.02 * sin(v * 60.0 + u * 90.0)) * above(u, 0.030); o.color = mix(o.color, vec3(0.74) * (1.0 - 0.22 * smoothstep(0.8, 1.0, abs(sin(v * 200.0 + u * 120.0)))), wrap); o.rough = mix(o.rough, 0.7, wrap); o.height *= 1.0 - wrap; }
    float bend = max(v - 0.12, 0.0) * 10.0, arch = (v - 0.045) / 0.026, spring = 0.011 * bend * bend + 0.0055 * exp(-arch * arch);
    float sole = above(0.0212 + spring, u); vec3 plate = plain ? vec3(0.02) : kind < 0.5 ? white * 0.95 : kind < 0.75 ? vec3(0.025) : trim;
    o.color = mix(o.color, plate, sole); o.color = mix(o.color, kind < 0.5 ? trim * 0.8 : vec3(0.03), sole * above(0.0078, u)); o.rough = mix(o.rough, 0.30, sole);
  }
  soil = 0.8;
  ${SHUT}
}

`;
