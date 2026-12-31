// Sixty-odd thousand people in one draw call.
//
// Every seat is one texel in a small table (place, light, clothes, which person sits there). A fan is one card that faces the
// lens, cut out of a photograph of a real looking person (crowd-people.js), dyed and lit by the shader. What he is doing is
// decided in the vertex shader (crowd-fan.js), which then picks the photograph of that pose from the side the lens sees.
import * as THREE from 'three';
import { Rng } from '../core/rng.js';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math.js';
import { BAYS, CLUB, LOWER, TERRACE, TIERS, UPPER, arc, bayAtArc, inNorth, plan, rowSpan, rowsIn, seatDepth } from './stadium-shape.js';
import { bakeLight } from './stadium-light.js';
import { FRAGMENT_END, LIGHT_GLSL, PLAN_GLSL, stadiumMaterial } from './stadium-shaders.js';
import { FAN_GLSL } from './crowd-fan.js';
import { PEOPLE_GLSL, loadPeople } from './crowd-people.js';

const MOST = { low: 30000, medium: 60000, high: 90000, ultra: 90000 };   // people drawn at once, nearest first
const TABLE = 256;                       // the seat table is 256 texels wide
const CAST = 2048;                      // people dressed for each side
const STANDING = 255;                   // value of the "passion" byte for people who never sit; 0 is an empty seat

// ---- who sits where, in what ---------------------------------------------------------------------------------------
const hex = (h) => new THREE.Color(h);
// what people wear who did not dress for their team: shirt, how often
const PLAIN = [['#cfcdc6', 6], ['#1c1e22', 12], ['#3b3e44', 9], ['#83878d', 7], ['#27314c', 9], ['#4a6a92', 6], ['#5e4c39', 4], ['#94825f', 4], ['#742325', 4], ['#a8402f', 3], ['#55603f', 4], ['#a4b8ca', 4], ['#cfa3a6', 2.5], ['#d9cfa9', 3], ['#b9772f', 2], ['#5f3f69', 1.5]];
/** Which of these comes next: a number, the heavier the more often. */
function drawer(rng, weights) { let sum = 0; const upTo = weights.map((w) => (sum += w)); return () => { const r = rng.next() * sum; let lo = 0, hi = upTo.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (upTo[m] < r) lo = m + 1; else hi = m; } return lo; }; }
/** Gives out clothes: main and second colour for a person, who wears either a jersey or something that comes in any colour. */
function wardrobe(team, rng) {
  const c = team.colors, { home, away, alt = home } = Object.fromEntries(Object.entries(team.uniforms).map(([k, u]) => [k, u.jersey]));
  // a colour close to black would leave a hole in the stand: what the shop sells is a little livelier than what the team wears
  const shop = (h) => { const x = hex(h), k = {}; x.getHSL(k); return k.s < 0.12 ? x : x.setHSL(k.h, k.s * 0.92, Math.max(0.05, k.l)); }, main = shop(c.primary), extra = shop(c.accent);
  const jerseys = [[shop(home.base), home.number, 62], [away.base, away.number, 20], [shop(alt.base), alt.number, 12], [c.dark, c.secondary, 6]];
  const loyal = [[main, c.secondary, 34], [extra, main, 10], [c.dark, main, 13], [c.secondary, main, 15], ['#dcdad3', main, 7], ['#2a2d33', main, 10], ['#8b8f95', main, 5], [shop(home.base), extra, 12]];
  const rack = (list) => { const colors = list.map((x) => x.slice(0, -1).map((c) => new THREE.Color(c))), draw = drawer(rng, list.map((x) => x[x.length - 1])); return () => colors[draw()]; };
  const jerseyOf = rack(jerseys), fanWear = rack(loyal), plain = rack(PLAIN);
  return (jersey) => { const [a, b] = jersey ? jerseyOf() : rng.chance(0.72) ? fanWear() : [plain()[0], plain()[0]]; return { shirt: a, trim: b }; };
}

/**
 * Every seat, block by block: where it is, how much light falls on it, who sits there in what, written straight into the
 * pictures the cards are made from. There are sixty-four thousand of them and somebody is waiting for the game: no object is
 * made for a seat, the curve of the building is worked out three times a row (in between a row is a parabola), and two
 * thousand people a side are dressed, everybody in the building is one of those.
 */
function seatTable({ home, away, people }) {
  const rng = new Rng(`crowd ${home.id} ${away.id}`), room = TABLE * 352, taken = new Float32Array(room), blocks = [], place = new Float32Array(room * 4), [light, shirt, extra] = [0, 1, 2].map(() => new Uint32Array(room)), mood = new Uint8Array(shirt.buffer);
  const fans = people.map((p, i) => i).filter((i) => people[i].often), anyone = drawer(rng, fans.map((i) => people[i].often)), enc = (v) => Math.round(Math.sqrt(clamp01(v)) * 255);
  const cast = [home, away].map((team, side) => {
    const wear = wardrobe(team, rng), who = new Uint8Array(CAST), a = new Uint8Array(CAST * 4), b = new Uint8Array(CAST * 4), mean = [0.150, 0.098, 0.070];      // mean: the side seen from afar, its clothes, and what of a crowd is skin, hair and shadow
    for (let i = 0; i < CAST; i++) {
      const w = who[i] = fans[anyone()], c = wear(people[w].top === 'jersey'), worn = rng.range(0, 0.22), gain = rng.range(0.5, 1.2), grey = (c.shirt.r + c.shirt.g + c.shirt.b) / 3; b[i * 4 + 3] = side * 128 + w;
      ['r', 'g', 'b'].forEach((k, j) => { const v = lerp(c.shirt[k], grey, worn) * gain + 0.012; mean[j] += 0.52 * v / CAST; a[i * 4 + j] = enc(v); b[i * 4 + j] = enc(c.trim[k] * 0.94 + 0.01); });
    }
    return { who, shirt: new Uint32Array(a.buffer), trim: new Uint32Array(b.buffer), mean: new THREE.Vector3(...mean) };
  });
  let k = rng.u32() | 1; const dice = () => { k ^= k << 13; k ^= k >>> 17; return k ^= k << 5; };       // 32 bits are enough for a whole seat
  let n = 0, sat = 0, block = null, front = new Uint8Array(512), row = new Uint8Array(512), y = 0, lit = 0; const X = [0, 0, 0], Z = [0, 0, 0], W = [0, 0, 0], o = {};
  const open = () => { block = { s0: sat, from: n, cx: 0, cy: 0, cz: 0, r: 0 }; };
  const close = () => {
    const b = block, m = n - b.from, end = n * 4; if (!m) return; b.s1 = sat; blocks.push(b);
    for (let i = b.from * 4; i < end; i += 4) { b.cx += place[i] / m; b.cy += place[i + 1] / m; b.cz += place[i + 2] / m; }
    for (let i = b.from * 4; i < end; i += 4) { const x = place[i] - b.cx, h = place[i + 1] + 1 - b.cy, z = place[i + 2] - b.cz; b.r = Math.max(b.r, x * x + h * h + z * z); } b.r = Math.sqrt(b.r) + 1.6;
  };
  const packed = (l) => new Uint32Array(Uint8Array.from(l, (v) => Math.round(clamp01(v) * 255)).buffer)[0];
  const bend = (P) => { const [a, b, c] = P; P[1] = 4 * b - 3 * a - c; P[2] = 2 * (a + c) - 4 * b; };
  /** A new row: along the arc from a0 to a1 at depth s, its people d metres from the wall. */
  const begin = (a0, a1, s, d, bay, height, glow) => {
    const was = front; front = row; row = was; y = height; lit = glow;
    for (let i = 0; i < 3; i++) { plan(bayAtArc(a0 + (a1 - a0) * i / 2, s, bay), d, o); X[i] = o.x; Z[i] = o.z; W[i] = Math.atan2(-o.nx, -o.nz); if (i) W[i] -= Math.round((W[i] - W[0]) / (2 * Math.PI)) * 2 * Math.PI; }
    bend(X); bend(Z); bend(W);
  };
  /** The next seat, u of the way along the row. */
  const seat = (u, out, turn) => {
    const i = n * 4, r = dice(); place[i] = X[0] + u * (X[1] + u * X[2]) + out * o.nx + (r & 255) / 2550 - 0.05; place[i + 1] = y; place[i + 2] = Z[0] + u * (Z[1] + u * Z[2]) + out * o.nz + (r >>> 8 & 255) / 2550 - 0.05;
    place[i + 3] = W[0] + u * (W[1] + u * W[2]) + ((r >>> 16) / 32767.5 - 1) * turn; light[n++] = lit;
  };
  /** Somebody on the seat that was laid out last. Nobody looks like his neighbours or the people right in front of him; j counts seats along the row. */
  const sit = (side, passion, j) => {
    const { who, shirt: a, trim: b } = cast[side]; let i = 0, w = 0; j += 3;
    for (let t = 0; t < 9; t++) { i = dice() & CAST - 1; w = who[i]; if (w !== row[j - 1] && w !== row[j - 2] && w !== row[j - 3] && w !== front[j - 1] && w !== front[j] && w !== front[j + 1]) break; }
    row[j] = w; shirt[n - 1] = a[i]; extra[n - 1] = b[i]; mood[n * 4 - 1] = passion; taken[sat++] = n - 1;
  };
  for (const t of TIERS) {
    const cut = t === LOWER ? [0, 5, 10, 19, 29, 38] : t === CLUB ? [0, 10] : [0, 9, 18, 25, 32], free = 65536 * (t === CLUB ? 0.10 : t === UPPER ? 0.05 : 0.025), glow = [[], []];
    for (let bay = 0; bay < BAYS; bay++) for (let g = 0; g < cut.length - 1; g++) {
      const visitors = 65536 * (awayBay(t, bay) ? 0.86 : 0.035), loud = t === LOWER && Math.abs(bay - 36) < 4 ? 0.95 : t === CLUB ? 0.32 : t === LOWER ? 0.62 : 0.55; open();
      for (let r = cut[g]; r < Math.min(cut[g + 1], rowsIn(t, bay)); r++) {
        const s = rowSpan(t, r, bay), sky = inNorth(bay); if (!s) continue; begin(s.a0, s.a1, s.d, seatDepth(t, r), bay, t.y[r], glow[+sky][r] ??= packed(bakeLight(t.d[r] + 0.4, t.y[r] + 1, -0.55, 0.83, sky)));
        for (let j = 0, m = s.n, empty = rng.chance(0.012) ? rng.int(2, 6) : 0; j < m; j++) {
          seat((j + 0.5) / m, 0, 0.12); if (j < empty) continue; const r = dice(), p = loud + (r & 255) / 455 - 0.28;
          if ((r >>> 16) >= free) sit((Math.imul(r, 40503) >>> 16) < visitors ? 1 : 0, 1 + Math.round(clamp(p, 0.02, 0.98) * 249), j);
        }
      }
      close();
    }
  }
  // people standing at the rail of the terrace
  for (let bay = 9; bay <= 15; bay++) {
    open();
    for (let line = 0; line < 4; line++) {
      const d = TERRACE.d0 + 0.9 + line * 1.15, a0 = arc(bay - 0.5, d), a1 = arc(bay + 0.5, d), m = Math.floor((a1 - a0) / 0.8); begin(a0, a1, d, d, bay, TERRACE.y, packed(bakeLight(d, TERRACE.y + 1, -0.4, 0.9, true)));
      for (let j = 0; j < m; j++) if (!rng.chance(0.1 + line * 0.17)) { seat((j + rng.range(0.2, 0.8)) * 0.8 / (a1 - a0), rng.range(-0.3, 0.3), 0.5); sit(rng.chance(0.08) ? 1 : 0, STANDING, j); }
    }
    close();
  }
  const h = Math.ceil(n / TABLE), size = TABLE * h, tex = (data, type) => { const t = new THREE.DataTexture(data, TABLE, h, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const bytes = (words) => ({ value: tex(new Uint8Array(words.slice(0, size).buffer), THREE.UnsignedByteType) });
  return { blocks, taken: taken.slice(0, sat), count: sat, uniforms: { uCrowdHome: { value: cast[0].mean }, uCrowdAway: { value: cast[1].mean }, uSeats: { value: tex(place.slice(0, size * 4), THREE.FloatType) }, uSeatLight: bytes(light), uShirt: bytes(shirt), uExtra: bytes(extra) } };
}
/** The visitors get one lower corner and a wedge of the upper deck above it. */
function awayBay(t, bay) { return t === LOWER ? bay >= 17 && bay <= 19 : t === UPPER ? bay >= 17 && bay <= 18 : false; }

// ---- the card ------------------------------------------------------------------------------------------------------
const SEAT_GLSL = /* glsl */`
uniform sampler2D uSeats, uSeatLight, uShirt, uExtra;
uniform vec3 uAir;           // rain 0..1
uniform vec3 uCrowdHome, uCrowdAway;      // what each side of the building looks like from so far away that nobody can be told apart
ivec2 texelOf(float seat) { int i = int(seat + .5); return ivec2(i % ${TABLE}, i / ${TABLE}); }
/** The photograph that shows what a fan is doing. Slots as in tools/stadium/crowd.py. */
int slotOf(Fan f, vec4 r) {
  float b = fract(f.beat); bool second = fract(f.beat * 1.7) > .5;
  if (f.stand < .5) return f.sad > .5 ? 5 : f.clap > .5 ? (b < .5 ? 3 : 4) : f.idle < .36 ? 0 : f.idle < .70 ? 1 : 2;
  if (f.up > .5) return r.z > .86 ? 13 : second ? 11 : 10;
  if (f.sad > .5) return r.z < .7 ? 12 : 6;
  if (f.clap > .5) return b < .5 ? 8 : 9;
  if (f.towel > .5) return second ? 11 : 10;
  return f.idle < .5 ? 6 : 7;
}
`;

function fanMaterial(shared, uniforms, smooth) {
  return stadiumMaterial(shared, {
    uniforms, side: THREE.DoubleSide, defines: smooth ? { SMOOTH: 1 } : {}, alphaToCoverage: smooth,
    vertex: /* glsl */`${LIGHT_GLSL}${PLAN_GLSL}${FAN_GLSL}${SEAT_GLSL}${PEOPLE_GLSL}
      attribute float aSeat;
      varying vec2 vUv; varying vec2 vOn; varying vec4 vLamp; varying vec3 vShirt, vTrim, vAround, vSunny, vToSun, vMean, vTone;
      /** Turn toward the ball, as far as a seat allows. */
      float gazeTurn(vec3 p, float yaw) { float g = atan(uHabit.z - p.x, uHabit.w - p.z) - yaw; g = mod(g + PI, PI2) - PI; return clamp(g, -.85, .85); }
      void main() {
        ivec2 k = texelOf(aSeat); vec4 at = texelFetch(uSeats, k, 0), A = texelFetch(uShirt, k, 0), B = texelFetch(uExtra, k, 0), L = texelFetch(uSeatLight, k, 0);
        vec4 r = seatRandom(aSeat); float code = floor(A.a * 255. + .5), extra = floor(B.a * 255. + .5), away = step(127.5, extra), passion = clamp(code / 250., 0., 1.);
        vec3 p = at.xyz;
        Fan f = fanDoing(r, passion, moodAt(p, away, r.w), waveAt(p), uTime);
        if (code > 254.5) f.stand = 1.;
        // the card turns to the lens and leans back for cameras overhead
        vec3 eye = cameraPosition - p - vec3(0., 1., 0.), to = vec3(eye.xz / max(.01, length(eye.xz)), 0.).xzy, right = vec3(to.z, 0., -to.x);
        float high = clamp(eye.y / length(eye), -1., 1.); vec3 up = normalize(vec3(0., 1., 0.) - to * (high > 0. ? high * high * .8 : 0.));
        float yaw = at.w + gazeTurn(p, at.w) * .8, rel = mod(atan(to.x, to.z) - yaw + PI, PI2) - PI;
        int view = viewOf(rel, (r.y - .5) * 16.); bool flip = view == 0 || view == 4 ? fract(r.w * 31.) < .5 : rel > 0.;
        vec4 place, box; pictureOf(int(mod(extra, 128.)), slotOf(f, r), view, place, box);
        vec2 q = position.xy; float x = flip ? 1. - q.x : q.x, tall = .95 + .10 * r.y;
        vec2 on = vec2((box.x + box.z * x) * (flip ? -1. : 1.), box.y + box.w * q.y) * tall;
        on.x += f.sway * (.012 + .030 * f.stand) * on.y;                                              // weight goes from foot to foot
        on.y += (f.stand < .5 ? f.stand * .5 : (f.stand - 1.) * .45) + hop(r, uTime) * f.up * uWave.w * .24;
        vec3 W = p + right * on.x + up * on.y + to * .06;
        vUv = mix(place.xy, place.zw, vec2(x, q.y)); vTone = pow(vec3(.74, .62, .53), vec3(2.6 * fract(r.x * 13.7 + r.z * 3.1)));      // six people were photographed: skin and hair from fair to dark make many of them
        vShirt = A.rgb * A.rgb; vTrim = B.rgb * B.rgb; vOn = on; vMean = mix(uCrowdHome, uCrowdAway, away);
        // after dark: a telephone held up here and there, more when something happens, and the flash of a camera
        float own = fract(r.x * 57.3 + r.w * 11.), shot = floor(uTime * 9.); vec4 spark = seatRandom(aSeat + shot * 131.);
        vLamp = vec4(0.); if (uDark > .5) { if (own < .003 + .040 * uWave.w * uWave.w * uWave.w) vLamp = vec4((r.y - .5) * .34, f.stand > .5 ? 1.30 + .35 * r.z : .95, .05, .9); if (spark.x < .0010 * uWave.w * uWave.w * uWave.w) vLamp = vec4(0., f.stand > .5 ? 1.55 : 1.1, .13, 60.); }
        if (uAir.x > fract(r.z * 9.1) * 1.8 + .02) { vShirt = r.y < .45 ? vec3(.42, .45, .47) : r.y < .70 ? vShirt : r.y < .88 ? vec3(.05, .09, .22) : vec3(.55, .42, .06); vTrim = mix(vTrim, vShirt, .8); }   // ponchos
        vAround = (uSky * L.x * 1.05 + (uBounce * L.y * .9 + uSpill * L.z) * nightfall(p.y) + uHouse * L.w * mix(.8, .34, uDark)) * RECIPROCAL_PI;      // after dark the lamps on the field reach the front rows, and the building goes dark behind them
        vSunny = uSun.x > 0. ? uSun * sunReach(p + vec3(0., 1., 0.), uSunDir) * RECIPROCAL_PI : vec3(0.); vToSun = vec3(dot(uSunDir, right) * (flip ? -1. : 1.), uSunDir.y, dot(uSunDir, to));
        vec4 mvPosition = viewMatrix * vec4(W, 1.); gl_Position = vec4(projectionMatrix[0][0] * mvPosition.x + projectionMatrix[2][0] * mvPosition.z, projectionMatrix[1][1] * mvPosition.y + projectionMatrix[2][1] * mvPosition.z, projectionMatrix[2][2] * mvPosition.z + projectionMatrix[3][2], -mvPosition.z);      // only what is not zero: a phone has no registers left for the rest
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`
      uniform sampler2D uOwn, uDyeLight; uniform float uDark; varying vec2 vUv, vOn; varying vec4 vLamp; varying vec3 vShirt, vTrim, vAround, vSunny, vToSun, vMean, vTone;
      void main() {
        // how many centimetres of the stand one pixel shows: a lens focused on the players softens the rows behind them, the farther the more
        float coarse = fwidth(vOn.y) * 100., soft = smoothstep(1.2, 9., coarse);
        vec4 own = texture(uOwn, vUv, soft * 1.8), dye = texture(uDyeLight, vUv, soft * 1.8); float a = own.a;
        #ifdef SMOOTH
          a = clamp((a - .5 + .22 * soft) / max(fwidth(a), .08 + .3 * soft) + .5, 0., 1.); if (a < .05) discard;                 // as many samples as he covers of the pixel
        #else
          if (a < .5) discard;
        #endif
        float k = 1. / max(own.a, .02); vec2 n = (dye.ba - .5) * 2. * k;
        vec3 color = (own.rgb * vTone + dye.r * vShirt + dye.g * vTrim) * k * 2.2;                              // what he would send back in soft light from the front
        color = mix(color, vMean, .06 + mix(.32, .36, uDark) * smoothstep(2., 20., coarse)); color /= 1. + max(0., max(color.r, max(color.g, color.b)) - .28) * 1.7; color *= color / (color + .05) * 1.12;   // far rows melt together, white never burns, and what is dark stays dark: hair, coats, the gaps between people
        float free = smoothstep(.30, 1.20, vOn.y); color *= vAround * (.30 + .85 * free) * (.85 + .55 * n.y) + vSunny * (.10 + 1.15 * max(0., dot(vec3(n, sqrt(max(0., 1. - dot(n, n)))), vToSun))) * (.35 + .75 * free);      // light comes from above: heads and shoulders catch it, laps lie in the shade of the row in front
        if (vLamp.w > 0.) { vec2 q = abs(vOn - vLamp.xy) - vec2(vLamp.z * .6, vLamp.z); color += vec3(.86, .93, 1.) * vLamp.w * vLamp.z / (vLamp.z + coarse * .004) * smoothstep(coarse * .01 + .01, 0., max(q.x, q.y)); }
        gl_FragColor = vec4(color, a);
        ${FRAGMENT_END}
      }`,
  });
}

// ---- the crowd -----------------------------------------------------------------------------------------------
export async function createCrowd({ renderer, shared, home, away, quality }) {
  const group = new THREE.Group(), pictures = await loadPeople(renderer, quality), table = seatTable({ home, away, people: pictures.people }); group.name = 'crowd';
  const mood = new Float32Array(256), U = {
    ...table.uniforms, ...pictures.uniforms,
    uMood: { value: mood }, uFocus: { value: new THREE.Vector3(0, 0, 130) }, uWave: { value: new THREE.Vector4(0, 0, 0.05, 1) }, uHabit: { value: new THREE.Vector4(0, 2.1, 0, 0) }, uAir: { value: new THREE.Vector3() },
  };
  const card = new THREE.InstancedBufferGeometry(), most = Math.min(MOST[quality] || MOST.high, table.count), seats = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); seats.setUsage(THREE.DynamicDrawUsage);
  card.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3]); card.setAttribute('aSeat', seats); card.instanceCount = 0;
  const mesh = new THREE.Mesh(card, fanMaterial(shared, U, quality !== 'low')); mesh.name = 'fans'; mesh.frustumCulled = false; group.add(mesh);

  // ---- who is in the picture ----
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), last = new Float64Array(8).fill(1e9), order = [], sphere = new THREE.Sphere(), { blocks, taken } = table;
  function choose(camera, force) {
    const e = camera.matrixWorld.elements, now = [e[12], e[13], e[14], e[8], e[9], e[10], camera.projectionMatrix.elements[5], camera.projectionMatrix.elements[0]];
    const moved = Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2]), turned = Math.hypot(now[3] - last[3], now[4] - last[4], now[5] - last[5]);
    if (!force && moved < 1.2 && turned < 0.035 && Math.abs(now[6] / last[6] - 1) < 0.03 && Math.abs(now[7] / last[7] - 1) < 0.03) return;
    now.forEach((v, i) => { last[i] = v; });
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); order.length = 0;
    for (const b of blocks) {
      b.dist = Math.hypot(b.cx - now[0], b.cy - now[1], b.cz - now[2]);
      sphere.center.set(b.cx, b.cy, b.cz); sphere.radius = b.r + 2 + b.dist * 0.045;     // slack, so a slow pan does not rebuild every frame
      if (frustum.intersectsSphere(sphere)) order.push(b);
    }
    order.sort((a, b) => a.dist - b.dist); let n = 0;
    for (const b of order) { const m = Math.min(b.s1 - b.s0, most - n); if (m <= 0) break; seats.array.set(taken.subarray(b.s0, b.s0 + m), n); n += m; }
    card.instanceCount = n; mesh.visible = n > 0; seats.clearUpdateRanges(); seats.addUpdateRange(0, n); seats.needsUpdate = true;
  }

  // ---- mood ----
  // [standing, clapping, cheering, dismay] for the two sides, plus towels and bounce
  const now = { home: [0.08, 0.05, 0.02, 0], away: [0.08, 0.05, 0.02, 0], towel: 0, energy: 0.3 }, goal = { home: [0, 0, 0, 0], away: [0, 0, 0, 0], towel: 0, energy: 0 };
  const burst = { home: null, away: null }; let clock = 0, tick = 0, wave = -1, quiet = 0;
  // peak mood, then how long it holds and how long it fades, seconds
  const PEAK = {
    touchdown: { m: [1, 0.05, 0.94, 0], hold: 5, fade: 6, towel: 0.35, energy: 1 }, bigplay: { m: [0.92, 0.30, 0.58, 0], hold: 1.8, fade: 3.5, towel: 0.1, energy: 0.8 },
    sack: { m: [0.95, 0.25, 0.68, 0], hold: 2, fade: 3.5, towel: 0.15, energy: 0.9 }, turnover: { m: [1, 0.1, 0.88, 0], hold: 3.5, fade: 4.5, towel: 0.25, energy: 1 },
    thirdDown: { m: [0.96, 0.42, 0.20, 0], hold: 9, fade: 3, towel: 0.42, energy: 0.5 }, kickoff: { m: [0.90, 0.45, 0.22, 0], hold: 6, fade: 4, towel: 0.30, energy: 0.92 },
    begin: { m: [0.92, 0.40, 0.30, 0], hold: 15, fade: 10, towel: 0.32, energy: 1 },                      // a game begins: everybody is up, and the cameras flash
    score: { m: [0.90, 0.50, 0.50, 0], hold: 2.5, fade: 4, towel: 0.2, energy: 0.8 },
    dismay: { m: [0.55, 0, 0, 0.82], hold: 2.2, fade: 4, towel: 0, energy: 0.2 }, hush: { m: [0.30, 0.02, 0, 0.35], hold: 2.5, fade: 4, towel: 0, energy: 0.2 }, applause: { m: [0.45, 0.72, 0.05, 0], hold: 2.5, fade: 3, towel: 0, energy: 0.3 },
  };
  const start = (side, kind) => { burst[side] = { ...PEAK[kind], t: 0, total: PEAK[kind].hold + PEAK[kind].fade }; };

  const api = {
    group, count: table.count,
    /** kind as in the stadium contract. good: +1 when it is the home side's moment, -1 when it is the visitors'. */
    react(kind, good = 1, at = null) {
      const winner = good >= 0 ? 'home' : 'away', loser = good >= 0 ? 'away' : 'home';
      if (at) U.uFocus.value.set(at.x, at.z, 150);
      if (kind === 'wave') { wave = 0; return; }
      if (kind === 'groan') { start(winner, 'dismay'); start(loser, 'applause'); return; }   // good says whose chance it was
      if (kind === 'thirdDown') { start('home', 'thirdDown'); return; }
      if (kind === 'kickoff' || kind === 'begin') { start('home', kind); start('away', kind === 'begin' ? 'begin' : 'applause'); return; }
      if (!PEAK[kind]) return;
      start(winner, kind); start(loser, kind === 'bigplay' || kind === 'sack' || kind === 'score' ? 'hush' : 'dismay');
    },
    update(dt, { camera, excitement = 0.2, homeBias = 0, focus = null, force = false } = {}) {
      clock += dt;
      const e = clamp01(excitement), up = smoothstep(0.35, 0.95, e), glad = clamp01(0.5 + homeBias * 0.6), sorry = clamp01(0.5 - homeBias * 0.6);
      const calm = (g, happy, sad) => { g[0] = 0.05 + 0.85 * up; g[1] = 0.03 + 0.34 * e * happy; g[2] = 0.012 + 0.45 * up * up * happy; g[3] = 0.02 + 0.22 * e * sad * (1 - happy); };
      calm(goal.home, glad, sorry); calm(goal.away, sorry, glad); goal.towel = 0.10 * up * glad; goal.energy = 0.25 + 0.6 * e;
      for (const side of ['home', 'away']) {
        const b = burst[side]; if (!b) continue;
        b.t += dt; const k = b.t < b.hold ? 1 : 1 - smoothstep(b.hold, b.total, b.t);
        for (let i = 0; i < 4; i++) goal[side][i] = lerp(goal[side][i], b.m[i], k);
        if (side === 'home') goal.towel = Math.max(goal.towel, b.towel * k); goal.energy = Math.max(goal.energy, b.energy * k);
        if (b.t > b.total) burst[side] = null;
      }
      for (const side of ['home', 'away']) for (let i = 0; i < 4; i++) now[side][i] = damp(now[side][i], goal[side][i], goal[side][i] > now[side][i] ? 5.5 : 1.8, dt);
      now.towel = damp(now.towel, goal.towel, 2.5, dt); now.energy = damp(now.energy, goal.energy, 4, dt);
      // the last two seconds of mood, newest first, 15 samples a second
      for (tick += dt; tick >= 1 / 15; tick -= 1 / 15) for (const o of [0, 128]) { mood.copyWithin(o + 4, o, o + 124); mood.set(o ? now.away : now.home, o); }
      // the wave starts by itself when nothing much has happened for a long while
      quiet = e < 0.22 && !burst.home && !burst.away ? quiet + dt : 0;
      if (wave < 0 && quiet > 75) { wave = 0; quiet = 0; }
      const W = U.uWave.value;
      if (wave >= 0) { wave += dt; W.x = (wave / 17) % 1; W.y = smoothstep(0, 2.5, wave) * (1 - smoothstep(46, 50, wave)); if (wave > 50 || e > 0.6) { wave = -1; W.y = 0; } }
      W.w = now.energy;
      const h = U.uHabit.value; h.x = now.towel; if (focus) { h.z = damp(h.z, focus.x, 1.4, dt); h.w = damp(h.w, focus.z, 1.4, dt); }
      if (camera) choose(camera, force);
    },
    /** Rain brings out the ponchos, 0..1; cold is kept for later use by the wardrobe. */
    setAir(rain) { U.uAir.value.x = rain; },
    atlas: pictures.target,
    stats: () => ({ drawn: card.instanceCount, atlas: [pictures.width, pictures.height] }),
    dispose() { card.dispose(); mesh.material.dispose(); pictures.dispose(); for (const k in table.uniforms) table.uniforms[k].value.dispose?.(); },
  };
  return api;
}
