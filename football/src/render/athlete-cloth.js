// Paint for everything that is worn and woven, and the shoes: jersey, pants, socks, belt, towel, the staff's shirts. GLSL,
// see athlete-parts.js for the shape of a paint function and athlete-shader.js for what it may call.
//
// Two sets of programs are written from this one text: near, which paints nearly every play, from half the picture tall down to a few
// dots, and close, for men who fill the picture. What only they show stands inside fine`...`: threads, marks, laces. On Windows every
// program is built anew at the start, and its time grows with every line in it, so: one look at a picture instead of a branch for each
// team, one call of a function instead of five (each call is written out again), and nothing below three millimetres outside of fine`...`.
import { SLOT, CUT } from './athlete-look.js';
import { PLATE, DIGIT, MARK, NAME, WORDS } from './athlete-atlas.js';
import { FRAME, REACH, layer } from './athlete-cuts.js';
import { f, v3 } from './athlete-parts.js';
import { TILE, TRUNK, SLEEVE, LEG, limbLines } from './athlete-folds.js';

export const clothPaint = (P, J, fine, L = limbLines(J)) => /* glsl */`
uniform sampler2DArray uCuts;
uniform sampler2D uWords;
const vec3 ARMWAY = ${v3(L.arm)};
uniform float uFiner;     // 1 when folds, skin and faces are the big pictures: they are read one level further down
// A rough random number, 0..1
float grit(vec3 p) { return textureLod(uNoise, p, 0.0).r; }
// How much of a pixel lies inside an edge: d = how far inside its middle is, w = half its width
float cover(float d, float w) { return clamp(d / w * 0.5 + 0.5, 0.0, 1.0); }
vec4 cover(vec4 d, float w) { return clamp(d / w * 0.5 + 0.5, 0.0, 1.0); }
// Turns around an axis, -0.5..0.5, 0 where across is 0 and out_ positive. Good to half a degree, for half the price of atan
float turnOf(float across, float out_) { float a = abs(across) + 1e-5, r = (out_ + (out_ < 0.0 ? a : -a)) / (abs(out_) + a), t = (out_ < 0.0 ? 0.375 : 0.125) + (0.03124 * r * r - 0.15624) * r; return across < 0.0 ? -t : t; }
// Light on folds: up to four tiles of athlete-folds.js mixed as they fit his pose. a, d: which way on the man the tile runs around and down, metres of it in a metre of him
void crease(inout Paint o, Where w, vec2 at, float flip, vec4 which, vec4 much, vec3 a, vec3 d, float strength) {
  float level = log2(w.soft * 395.0) + uFiner, far = 1.0 + 1.1 * clamp(w.soft * 127.0 - 0.24, 0.0, 1.0), dark = clamp(1.0 - 2.5 * dot(o.color, vec3(0.30, 0.59, 0.11)), 0.0, 1.0);      // from the stands only the big folds are left, and they must still show
  vec3 k = textureLod(uFolds, vec3(at.x * flip, at.y, which.w), level).rgb * 2.0 - 1.0; k.x *= flip; at.x += 0.5;
  vec3 t = (textureLod(uFolds, vec3(at, which.x), level).rgb * 2.0 - 1.0) * much.x + (textureLod(uFolds, vec3(at, which.y), level).rgb * 2.0 - 1.0) * much.y + (textureLod(uFolds, vec3(at, which.z), level).rgb * 2.0 - 1.0) * much.z + k * much.w;
  vec3 g = (t.x * a + t.y * d) * inversesqrt(max(1.0 - dot(t.xy, t.xy), 0.12)) * strength * far * mix(1.3, 1.7, dark);
  vec2 per = vec2(dot(g, w.gx), dot(g, w.gy)); float held = min(w.wide * length(g) / (abs(per.x) + abs(per.y) + 1e-6), 1.0); o.slope += per * held * held;      // where a sleeve is pushed together its folds would tear into scribble: there they fade
  o.open *= pow(max(1.0 - (0.5 - 0.5 * t.z) * min(strength, 1.0) * (0.75 + 0.25 * far), 0.42), mix(2.0, 4.0, dark)) * mix(1.08, 1.20, dark);      // white cloth throws the light to and fro in its folds, dark cloth swallows it: there they are nearly black and the ridges bright
}
// What a team cuts into its cloth, see athlete-cuts.js: four colours, how much of the pixel is in each. at = place in the picture, wide = metres of its longer side
vec4 cutAt(vec2 at, float layer, float wide, float soft) { return cover((textureLod(uCuts, vec3(at, layer), log2(soft * 128.0 / wide) - 0.5) - 0.5) * ${f(REACH * 2)}, min(soft, ${f(REACH * 0.8)})); }
// Texels inside the edge of a number: q = metres from its middle, k = texels in a metre. One look: at the tens or at the ones, whichever the pixel is nearer to.
float numeral(vec2 q, float k, vec4 place, float tens, float ones, float style, float level) {
  bool left = q.x * k < place.w; vec2 c = vec2(q.x * k - (left ? place.x : place.y), -q.y * k), i = clamp(c, vec2(${f(-DIGIT.w / 2 + 1)}, ${f(-DIGIT.h / 2 + 1)}), vec2(${f(DIGIT.w / 2 - 1)}, ${f(DIGIT.h / 2 - 1)}));
  return (textureLod(uDigits, vec2((left ? tens : ones) + 0.5, style + 0.5) * vec2(0.1, ${f(1 / DIGIT.rows)}) + i * vec2(${f(1 / DIGIT.w / 10)}, ${f(1 / DIGIT.h / DIGIT.rows)}), level).r - 0.50196) * ${f(DIGIT.reach * 2)} - length(c - i);
}
// How much of a pixel two small marks cover that share a place, a shield and what stands in it. size = metres that a cell of the picture with the numerals is wide.
vec2 marks(vec2 q, float size, vec2 which, float soft) {
  float k = ${f(DIGIT.w)} / size, e = clamp(soft * k, 0.35, 7.0), level = log2(e); vec2 c = q * vec2(k, -k), i = clamp(c, vec2(${f(-DIGIT.w / 2 + 1)}, ${f(-DIGIT.h / 2 + 1)}), vec2(${f(DIGIT.w / 2 - 1)}, ${f(DIGIT.h / 2 - 1)})), at = i * vec2(${f(1 / DIGIT.w / 10)}, ${f(1 / DIGIT.h / DIGIT.rows)}) + vec2(0.05, ${f(1 - 0.5 / DIGIT.rows)});
  return clamp(((vec2(textureLod(uDigits, at + vec2(which.x * 0.1, 0.0), level).r, textureLod(uDigits, at + vec2(which.y * 0.1, 0.0), level).r) - 0.50196) * ${f(DIGIT.reach * 2)} - length(c - i)) / e * 0.5 + 0.5, 0.0, 1.0);
}
// The word of a team, how much of it covers the pixel. q: 0..1 over the word, y downward
float wordOf(vec2 q, float row, float tall, float soft) { float e = clamp(soft * ${f(NAME.h)} / tall, 0.4, 3.0); return cover((textureLod(uWords, vec2(clamp(q.x, 0.004, 0.996), (row + clamp(q.y, 0.03, 0.97)) * ${f(1 / WORDS)}), log2(e)).r - 0.50196) * ${f(NAME.reach * 2)}, e) * step(-0.5, row); }
// Tone woven into the cloth, -1..1: WEAVES of athlete-cuts.js. q in metres
float weaveOf(vec2 q, float soft) { vec4 k = slot(${SLOT.weave}); return (dot(textureLod(uCuts, vec3(fract(q * k.yz), k.x), log2(soft * 256.0 * max(k.y, k.z))), vec4(equal(vec4(0.0, 1.0, 2.0, 3.0), k.wwww))) * 2.0 - 1.0) * step(-0.5, k.w); }

void paintJersey(inout Paint o, inout Where w) {
  vec3 p = w.p; float ax = w.ax, soft = w.soft, back = step(w.bn.z, 0.0), hem = w.part == ${P.SHIRT} ? 0.226 - w.u : w.u;
  vec4 cloth = slot(${SLOT.cloth}), fit = slot(${SLOT.fit}), yoke = slot(${SLOT.yoke}), collar = slot(${SLOT.collar}), n0 = slot(${SLOT.number}), n1 = slot(${SLOT.outline}); vec3 s0 = slot(${SLOT.sleeve0}).rgb, s1 = slot(${SLOT.sleeve1}).rgb;
  o.rough = w.part == ${P.SHIRT} ? 0.76 : mix(0.66, 0.54, clamp(p.y * 10.0 - 13.6, 0.0, 1.0)); o.sheen = 0.40;      // stretched over the pads it shines, a cotton shirt does not
  vec4 t = cutAt(clamp((p.xy - vec2(${f(FRAME.trunk[0])}, ${f(FRAME.trunk[1])})) * vec2(${f(1 / FRAME.trunk[2])}, ${f(1 / FRAME.trunk[3])}), 0.004, 0.996), cloth.x + back, ${f(FRAME.trunk[2])}, soft);
  o.color = mix(mix(mix(slot(${SLOT.jersey}).rgb, yoke.rgb, t.x), s1, t.z), s0, t.y);
  // turns around the opening of the sleeve, 0 on top, or around the arm in the longer one of a shirt; or metres over the shoulder, 0 on its ridge
  vec3 q = w.q0 - ARM0; float along = dot(q, ARMWAY), ribs = dot(q, ${v3([L.arm[1], -L.arm[0], 0])}); vec2 axle = w.part == ${P.SHIRT} ? vec2(w.q0.z + 0.018, -ribs) : vec2(p.z + 0.050, p.y - 1.445); float ring = turnOf(axle.x, axle.y);
  t = cutAt(vec2((min(hem, fit.x) + ${f(-FRAME.sleeve[0])}) * ${f(1 / FRAME.sleeve[2])}, (fit.z > 0.5 ? p.z + 0.035 + sign(p.z + 0.035) * max(1.600 - p.y, 0.0) : ring * 0.534) * fit.y), cloth.y, ${f(FRAME.sleeve[2])}, soft) * t.w;
  o.color = mix(mix(mix(mix(o.color, s0, t.x), s1, t.y), slot(${SLOT.sleeve2}).rgb, t.z), collar.rgb, max(t.w, cover(0.0170 - w.v, soft)));
  ${fine`vec2 flat_ = vec2(atan(p.x, abs(p.z) + 0.02) * 0.17, p.y); o.color *= 1.0 + 0.10 * weaveOf(flat_, soft);`}
  // the number on the chest, on the back and on top of the shoulders, the name above it
  float print = 0.0, sew = 9.0;
  if (back > 0.5 && collar.a > 0.0 && abs(p.y - 1.527) < 0.040) {
    vec2 q = vec2(-p.x / ${f(PLATE.w * PLATE.metre)} + 0.5, 0.5 - (p.y - 1.527 + 0.30 * p.x * p.x) / ${f(PLATE.h * PLATE.metre)}); float e = soft * ${f(1 / PLATE.metre)};
    print = cover((textureLod(uNames, vec2(clamp(q.x, 0.004, 0.996), (slot(${SLOT.extra}).x + clamp(q.y, 0.03, 0.97)) * ${f(1 / PLATE.rows)}), log2(e)).r - 0.50196) * ${f(PLATE.reach * 2)}, max(e * 0.75, 0.4)) * step(abs(q.y - 0.5), 0.5); o.color = mix(o.color, slot(${SLOT.sewn}).rgb, print);
    ${fine`sew = 1000.0 * abs(max(abs(p.x) - collar.a * 0.5 - 0.012, abs(q.y - 0.5) * ${f(PLATE.h * PLATE.metre)} - ${f(PLATE.h * PLATE.metre / 2 - 0.001)}));      // the strip of cloth it is sewn to`}
  } else if (n1.a > -0.5) {
    vec4 print_ = slot(${SLOT.print}), trim = slot(${SLOT.trim}), place = slot(${SLOT.place}); vec2 q = back > 0.5 ? vec2(-p.x, print_.w) : vec2(p.x, print_.y); vec3 ink = n0.rgb; float size = back > 0.5 ? print_.z : print_.x, rim = trim.y;
    if (abs(w.bn.z) > 0.30 && p.y < 1.50) { q.y = p.y - q.y; q.x += sign(q.x) * mix(0.42, 0.32, back) * max(back > 0.5 ? p.z + 0.140 : 0.141 + 0.16 * (1.45 - p.y) - p.z, 0.0); }      // rolled around the ribs, not projected onto them
    else { q = vec2(-w.side * (p.z + 0.020), 0.182 - ax); size = w.bn.y > 0.45 && ax > 0.10 && hem > 0.030 && p.y > 1.35 ? print_.x * 0.395 : 0.0; ink = slot(${SLOT.sewn}).rgb; rim = trim.z; }
    if (size > 0.0) {
      float k = ${f(DIGIT.h)} / size, e = clamp(soft * k, 0.35, 7.0), level = log2(e), s = numeral(q, k, place, n0.a, n1.a, yoke.a, level);
      if (trim.x > -50.0) {      // what stands out under it: a shadow down to the left, or a wide border
        print = cover(numeral(q + vec2(-1.0, 1.0) * trim.w / k, k, place, n0.a, n1.a, yoke.a, level) + trim.x, e); o.color = mix(o.color, slot(${SLOT.shade}).rgb, print);
      }
      vec2 a = clamp((s + vec2(rim, 0.0)) / e * 0.5 + 0.5, 0.0, 1.0); print = max(print, a.x); o.color = mix(mix(o.color, n1.rgb, a.x), ink, a.y);
      float thin = max(e, 0.9); o.color = mix(o.color, n1.rgb, cover(0.9 - abs(s - 5.5), thin) * 0.9 / thin * step(3.5, place.z));      // a line inside the stroke
      ${fine`sew = abs(s - 1.7);`}
    }
  }
  ${fine`// what a real league sews on: its shield under the collar, the patch of the season, the captain's C over his stars, the maker's mark, the word of the team
  float stars = slot(${SLOT.shade}).a;
  if (n1.a > -0.5 && stars > -1.5) {
    vec4 thread = slot(${SLOT.thread}); float up = slot(${SLOT.jersey}).a * 0.012, size = 0.0245; vec2 q = vec2(p.x, p.y - 1.5115), which = vec2(${f(MARK.shield)}, ${f(MARK.crest)}); vec3 a = vec3(0.74), b = vec3(0.012, 0.014, 0.022);
    if (back > 0.5 || ax > 0.16 || p.y < 1.46) { q = vec2(w.side * (ring * 0.534 - 0.052), hem < 0.05 ? 9.0 : hem - 0.0865); size = 0.024; which = vec2(${f(MARK.maker)}); a = b = thread.rgb; }
    else if (p.x < -0.06) { q += vec2(0.108, 0.0065 - up); size = 0.046; which = vec2(${f(MARK.patch)}, ${f(MARK.season)}); a = b; b = vec3(0.70, 0.48, 0.12); }
    else if (p.x > 0.06) {
      q -= vec2(stars < -0.5 ? 9.0 : 0.108, 0.0005 + up); size = 0.030; which = vec2(${f(MARK.captain)}); a = b = thread.rgb;
      if (q.y < -0.0185) { float k = clamp(floor(q.x / 0.0105 + 2.0), 0.0, 3.0); q += vec2((1.5 - k) * 0.0105, 0.0265); size = 0.0112; which = vec2(${f(MARK.star)}); a = b = k < stars ? vec3(0.72, 0.50, 0.10) : vec3(0.74); }
    }
    vec2 m = marks(q, size, which, soft); float word = wordOf(vec2(p.x / 0.118 + 0.5, 0.5 - (p.y - 1.4840) / 0.0197), thread.a, 0.0197, soft) * (1.0 - back);
    o.color = mix(mix(mix(o.color, a, m.x), b, m.y), n0.rgb, word); print = max(print, max(m.x, word));
  }
  // rivets along the edge of a plate
  if (abs(slot(${SLOT.cut}).y - ${f(CUT.plates)}) < 0.5) {
    float d = dot(vec2(ax - 0.196, p.y - 1.385), vec2(0.875, 0.484)), e = back > 0.5 ? p.y - 1.464 : -1.0, along = e > d ? ax : dot(vec2(ax, p.y), vec2(-0.484, 0.875)), rivet = cover(0.0040 - length(vec2(max(d, e) - 0.0135, (fract(along / 0.026) - 0.5) * 0.026)), soft) * step(1.385, p.y);
    o.color = mix(o.color, vec3(0.42, 0.44, 0.46), rivet); o.metal = 0.7 * rivet; print *= 1.0 - rivet;
  }
  if (w.part == ${P.SHIRT}) o.color *= 1.0 - 0.45 * cover(0.0015 - ax, soft) * step(1.37, p.y) * (1.0 - back);      // buttoned
  // below the pads an open knit: what shows in its holes is lighter than a dark jersey and darker than a white one. Tackle twill for the numerals, held by a zigzag
  vec2 mesh = flat_ * 150.0; mesh.x += 0.5 * mod(floor(mesh.y), 2.0);
  float hole = w.part == ${P.JERSEY} ? (1.0 - smoothstep(0.15, 0.29, length(fract(mesh) - 0.5))) * clamp(2.6 - soft * 1700.0, 0.0, 1.0) * clamp(11.6 - p.y * 8.0, 0.0, 1.0) * clamp(6.7 - ax * 30.0, 0.0, 1.0) * (1.0 - print) : 0.0, stitch = w.near * (1.0 - smoothstep(0.5, 1.0, sew)) * step(0.35, fract((p.x + p.y) * 420.0));
  o.color = mix(o.color, mix(vec3(0.13), o.color * 0.55, min(2.5 * dot(o.color, vec3(0.30, 0.59, 0.11)), 1.0)), 0.7 * hole) * (1.0 - 0.30 * stitch); o.height = print * 0.0007 - 0.00025 * hole - 0.0003 * stitch;`}
  o.color *= 1.0 - 0.72 * vPaint.w; o.rough = mix(o.rough, 0.60, print); o.sheen *= 1.0 - 0.5 * print;
  // folds: around the trunk, over the dome of the shoulders, or around the sleeve, which is tight on the pad; even in the seam between them, in the armpit and under the twill of the numbers
  float cap = min(min(clamp(along * 28.6 - 0.57, 0.0, 1.0), clamp(3.33 - ribs * 33.3, 0.0, 1.0)), step(0.16, ax)), up = p.x > 0.0 ? vWork0.z : vWork0.w; bool arm = cap > 0.5;
  vec2 c = arm ? vec2(q.z - along * ARMWAY.z, -ribs) : vec2(p.x, p.z - ${f(TRUNK.z)}); float h = max(p.y - ${f(TRUNK.dome)}, 0.0), rr = max(dot(c, c), 1.2e-3), r = sqrt(rr), s_ = (h - r) / (h + r), all_ = 1.0 / (rr + h * h);
  vec3 way = (arm ? ${v3([-L.arm[0] * L.arm[2], -L.arm[1] * L.arm[2], 1 - L.arm[2] ** 2])} : vec3(w.side, 0.0, 0.0)) * c.y - (arm ? ${v3([-L.arm[1], L.arm[0], 0])} : vec3(0.0, 0.0, 1.0)) * c.x; float reach = up * clamp(ax * 12.5 - 0.25, 0.0, 1.0), turn = abs(vWork0.y); vec4 much = vec4(max(0.15, 1.0 - vWork0.x - turn - reach), vWork0.x, reach, turn);
  much += much.x * clamp(11.0 - p.y * 8.0, 0.0, 1.0) * vec4(-0.5, 0.5 + 0.5 * w.seed, 0.6 - 0.5 * w.seed, 0.0);      // no jersey hangs like ironed: below the pads it bags and pulls, on every man a little differently
  crease(o, w, vec2(turnOf(c.x, c.y), arm ? (along + ${f(-SLEEVE[0])}) * ${f(1 / SLEEVE[1])} : ((h > 0.0 ? ${f(TRUNK.dome)} + ${f(TRUNK.round)} * (0.7854 + s_ * (0.9817 - 0.1963 * s_ * s_)) : p.y) - ${f(TRUNK.low)}) * ${f(1 / TRUNK.tall)}), vWork0.y < 0.0 ? -1.0 : 1.0,
    arm ? vec4(${TILE.sleeve}, ${TILE.sleeveUp}, ${TILE.sleeve}, ${TILE.sleeve}) : vec4(${TILE.stand}, ${TILE.bend}, ${TILE.reach}, ${TILE.turn}), arm ? vec4(1.0 - up, up, 0.0, 0.0) : much / dot(much, vec4(1.0)), way * (${f(TRUNK.r)} / rr), arm ? ARMWAY : h > 0.0 ? vec3(-ax * h / r, r, -c.y * h / r) * ${f(TRUNK.round)} * all_ : vec3(0.0, 1.0, 0.0),
    1.15 * (1.0 - 0.45 * print) * abs(cap * 2.0 - 1.0) * (arm ? 0.66 * clamp(r * 31.0 - 0.56, 0.0, 1.0) * clamp(16.5 - (along + ${f(-SLEEVE[0])}) * ${f(16.7 / SLEEVE[1])}, 0.0, 1.0) : 1.0));
  w.spot = max(clamp(hem * 8.3 - 0.17, 0.0, 1.0) * clamp(ax * 14.0 - 2.4, 0.0, 1.0), clamp(abs(w.bn.x) * 2.5 - 0.9, 0.0, 1.0) * clamp(10.2 - p.y * 8.3, 0.0, 1.0)); w.soil = 0.45;
}

void paintPants(inout Paint o, inout Where w) {
  // the leg unrolled: u metres down from the hip joint, the bend of the knee is round, v around it from the outer seam, by a round leg and not by the bumps of the pads, so stripes run smoothly
  vec3 q = w.q0 - LEG1; float along = dot(q, ${v3(L.n)}), k = clamp(along * 10.0, -1.0, 1.0), u = ${f(L.fore)} + along * ${f(L.dn)} - dot(q, ${v3(L.m)}) * ${f(L.dm)} * k, soft = w.soft, left = step(0.0, w.p.x);
  vec3 d = normalize(mix(${v3(L.d1)}, ${v3(L.d2)}, 0.5 + 0.5 * k)), r = q - dot(q, d) * d; float across = r.z - 0.10 * r.x, out_ = r.x + 0.10 * r.z, turn = turnOf(across, out_);
  float v = mix(turn * 6.28319 * (0.100 - 0.026 * clamp(u * 4.17 - 0.83, 0.0, 1.0) - 0.022 * clamp(u * 3.33 - 1.83, 0.0, 1.0)), w.p.z - 0.012, clamp(w.p.y * 16.7 - 15.8, 0.0, 1.0)); bool satin = w.part == ${P.PANTS}; vec4 cloth = slot(${SLOT.cloth}); float fit = slot(${SLOT.fit}).w;
  vec3 p0 = slot(${SLOT.pants0}).rgb; vec4 t = cutAt(vec2(clamp(v * ${f(1 / FRAME.leg[2])} + 0.5, 0.004, 0.996), (u - ${f(FRAME.leg[1])}) * fit), cloth.z, max(${f(FRAME.leg[2])}, 1.0 / fit), soft);
  o.color = mix(mix(mix(slot(${SLOT.pants}).rgb, p0, t.x), slot(${SLOT.pants1}).rgb, t.y), slot(${SLOT.pants2}).rgb, t.z) * (1.0 - 0.72 * vPaint.w); o.sheen = 0.30; o.rough = 0.80; w.soil = 0.1;
  float knit = clamp(u * 22.2 - 10.1, 0.0, 1.0), fork = clamp(1.5 - w.ax * 45.0, 0.0, 1.0) * clamp(17.0 - w.p.y * 20.0, 0.0, 1.0);      // below the knee the cloth is a dull stretch knit with a cuff
  float bent = mix(min(mix(vWork1.y, vWork1.x, left), 1.0), mix(vWork1.w, vWork1.z, left), clamp(u * 6.25 - 1.06, 0.0, 1.0)) * 0.86 + 0.14 * (left > 0.5 ? w.seed : 1.0 - w.seed), pale = clamp(3.0 * dot(o.color, vec3(0.30, 0.59, 0.11)) - 0.3, 0.0, 1.0), y = (u + ${f(-LEG[0])}) * ${f(1 / LEG[1])};
  crease(o, w, vec2(turn, y), 1.0, vec4(${TILE.legs}, ${TILE.stride}, ${TILE.legs}, ${TILE.legs}), vec4(1.0 - bent, bent, 0.0, 0.0), (vec3(-0.10, 0.0, 1.0) * out_ - vec3(1.0, 0.0, 0.10) * across) * (${f(TRUNK.r)} / max(across * across + out_ * out_, 1.2e-3)), d, (0.72 + 0.28 * pale) * (1.0 - 0.45 * knit) * (1.0 - fork) * clamp(33.0 - y * 33.3, 0.0, 1.0)); o.open *= 1.0 - 0.45 * fork;
  if (satin) {      // satin: a broad gleam on what looks at the lamps, dull beside it. Coloured cloth is matt, with a shine on it a leg looks like vinyl
    ${fine`vec4 tone = slot(${SLOT.weave}); if (tone.x + tone.w > ${f(layer('weave') + 0.5)}) o.color *= 1.0 + 0.045 * weaveOf(vec2(v, u), soft); o.color = mix(o.color, p0, marks(vec2(0.070 - v, 0.095 - u), 0.024, vec2(${f(MARK.maker)}), soft).x * left);`}
    o.rough = mix(0.70 - 0.25 * pale, 0.72, knit); o.metal = (0.02 + 0.12 * pale) * (1.0 - knit); o.color *= 1.0 - 0.10 * cover(u - 0.5175, soft);
    ${fine`o.height = -0.0006 * smoothstep(0.0022, 0.0006, abs(u - 0.5175));`}
    if (w.gear.z > 0.5) {      // a hinged brace over the pants, or a black sleeve
      vec4 k = cutAt(vec2(min(abs(v - 0.10), 0.119) * ${f(1 / 0.12)}, clamp((u - 0.45) * ${f(1 / 0.24)} + 0.5, 0.004, 0.996)), ${f(layer('kneeBrace'))} + step(1.5, w.gear.z), 0.24, soft);
      o.color = mix(mix(mix(o.color, w.gear.z > 1.5 ? slot(${SLOT.under}).rgb : vec3(0.028), k.x), vec3(0.012), k.y), vec3(0.30), k.z); o.rough = mix(o.rough, 0.60, k.x); o.metal *= 1.0 - k.x; ${fine`o.height += 0.0020 * k.x + 0.0014 * k.y;`}
    }
    w.spot = max(clamp(1.4 - abs(u - 0.45) * 14.0, 0.0, 1.0) * clamp(v * 20.0, 0.0, 1.0), clamp(1.0 - abs(v) * 14.0, 0.0, 1.0) * clamp(1.5 - u * 5.0, 0.0, 1.0) * 0.8); w.soil = 0.8 * mix(1.0, 0.12, clamp(1.86 - w.ax * 14.3, 0.0, 1.0) * clamp(w.p.y * 12.5 - 9.0, 0.0, 1.0));
  }
}
void paintBelt(inout Paint o, inout Where w) {
  bool staff = slot(${SLOT.figure}).w > 0.5; float ax = w.ax, loop = staff ? step(0.0, w.p.z) * cover(0.022 - ax, w.soft) : cover(0.007 - abs(ax - (w.p.z > 0.0 ? 0.110 : 0.070)), w.soft);      // a player: a belt in the first colour of his stripes held by loops of his pants, the staff: black with a buckle
  o.color = staff ? mix(vec3(0.02), vec3(0.55), loop) : mix(mix(slot(${SLOT.pants0}).rgb * 0.86, slot(${SLOT.pants}).rgb * 0.94, loop), vec3(0.66, 0.64, 0.59), w.u); o.metal = staff ? loop : 0.0; o.rough = 0.55; o.sheen = 0.3;
}
// Two folds down the towel (tools/model/parts.py): what lies between them and at its edges sees less light.
void paintTowel(inout Paint o, inout Where w) {
  float fall = clamp((-0.016 - w.v) * ${f(1 / 0.236)}, 0.0, 1.0), across = (w.u - 0.076 - 0.004 * fall) / (0.058 + 0.040 * fall);
  o.color = mix(vec3(0.78), slot(${SLOT.jersey}).rgb, cover(0.0125 - abs(w.v + 0.2275), w.soft)) * (1.0 - 0.30 * exp2(-pow(abs(fract(2.0 * across + 0.5) - 0.5) * 9.0, 2.0))); o.rough = 0.95; o.sheen = 0.6; w.soil = 0.6;
}

void paintSock(inout Paint o, inout Where w) {
  vec3 q = w.q0 - LEG1; const vec3 D = ${v3(L.d2)}; float soft = w.soft, t = dot(q, D), u = ${f(L.fore)} + t; q -= t * D; float v = atan(q.z - 0.10 * q.x, q.x + 0.10 * q.z) * 0.060;
  vec4 c = cutAt(vec2(clamp((u - ${f(FRAME.sock[0])}) * ${f(1 / FRAME.sock[2])}, 0.004, 0.996), (v - ${f(FRAME.sock[1])}) * ${f(1 / FRAME.sock[3])}), slot(${SLOT.cloth}).w, ${f(FRAME.sock[3])}, soft);
  int style = int(w.gear.w + 0.5); o.rough = 0.82; o.sheen = 0.35; w.soil = 0.7;
  o.color = mix(mix(slot(${SLOT.sock}).rgb, slot(${SLOT.sock0}).rgb, c.x), slot(${SLOT.sock1}).rgb, c.y);
  if (style == 1) o.color = mix(o.color, vec3(0.76), cover(u - 0.735, soft));
  else if (style == 2) { if (w.seed < 0.5) o.color = vec3(0.76); bareLeg(o, w.q0, w.skin, cover(0.760 - u, soft)); }
  else if (style == 3) o.color = mix(o.color, vec3(0.70) ${fine`* (1.04 - 0.2 * smoothstep(0.8, 1.0, abs(sin(u * 240.0 + v * 30.0))))`}, cover(u - 0.800, soft));      // taped
}
// Cleats: the big pieces of the shoe (the outlines are those of shoe_panels in tools/model/parts.py), dark between the laces, a sole plate.
// u: height above the ground, and 1 more where the laces of the fine model are real, 2 on the laces; v: along the foot
void paintCleat(inout Paint o, inout Where w) {
  vec4 shoe = slot(${SLOT.shoe}); vec3 team = slot(${SLOT.jersey}).rgb, trim = dot(abs(team - shoe.rgb), vec3(1.0)) > 0.25 ? team : slot(${SLOT.number}).rgb;
  float piece = floor(w.u + 0.5), u = w.u - piece, v = w.v, x = abs(dot(w.q0 - LEG2, ${v3(J.footX)})), kind = fract(w.seed * 7.3), throat = 0.017 + 0.10 * max(v - 0.05, 0.0), bend = max(v - 0.12, 0.0) * 10.0; bool plain = shoe.a < 0.5;      // the black shoes of the officials
  // toe cap, heel, the slanted piece in between, the throat with its laces
  vec4 a = cover(vec4(min(0.024 + 0.16 * max(v - 0.10, 0.0) - u, v - 0.05), min(-0.016 + 0.38 * (u - 0.02) - v, 0.072 - u), min(0.015 - abs(v - 0.031 - 0.85 * (u - 0.02)), min(u - 0.018, x - 0.019)), min(throat + 0.004 - x, min(v - 0.014, 0.112 - v)) + (w.bn.y < 0.35 ? -0.1 : 0.0)), w.soft);
  o.color = mix(shoe.rgb * 0.92, plain ? shoe.rgb * 0.7 : kind > 0.35 ? trim : shoe.rgb, max(a.y, a.z)); o.color = mix(o.color, kind > 0.70 && !plain ? trim * 0.8 : shoe.rgb * 0.78, a.x * (1.0 - a.y));
  vec3 lace = kind > 0.62 ? trim : vec3(0.70); float cord = 0.35;
  ${fine`// cords across the throat, a strip beside them; the collar is dark inside, and the leather is creased where the foot bends
  cord = piece > 1.5 ? 1.0 : piece > 0.5 ? 0.0 : smoothstep(0.24, 0.30, abs(fract((v - 0.016) * 92.0 + x * 14.0) - 0.5)); if (piece > 1.5) a = vec4(0.0, 0.0, 0.0, 1.0);
  o.color *= 1.0 - 0.25 * cover(min(0.0055 - abs(x - throat - 0.0055), min(u - 0.045, 0.049 - abs(v - 0.069))), w.soft); o.color *= 1.0 - 0.45 * cover(u - 0.098 - 0.30 * max(v - 0.02, 0.0), w.soft) * step(w.bn.y, 0.35);
  float crease_ = max(abs(fract(v * 210.0 + x * x * 900.0) - 0.5) * 2.0 - 0.72, 0.0) * step(abs(v - 0.131), 0.019) * (1.0 - a.x); o.color *= 1.0 - 0.8 * crease_; o.height = 0.0016 * cord * a.w - 0.0012 * crease_;`}
  o.color = mix(o.color, plain ? vec3(0.03) : mix(shoe.rgb * 0.30, lace, cord), a.w); if (w.gear.w > 2.5 && !plain) o.color = mix(o.color, vec3(0.68), cover(min(0.085 - v, u - 0.030), w.soft));
  float sole = cover(0.0235 + 0.011 * bend * bend - u, w.soft); o.color = mix(o.color, plain ? vec3(0.02) : kind < 0.5 ? vec3(0.665) : kind < 0.75 ? vec3(0.025) : trim, sole); ${fine`o.color = mix(o.color, vec3(0.03), cover(0.0078 - u, w.soft));`} o.rough = mix(0.75, 0.30, sole); o.sheen = 0.05; w.soil = 0.8;
}
`;
