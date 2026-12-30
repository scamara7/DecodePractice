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
const STANDING = 255;                   // value of the "passion" byte for people who never sit; 0 is an empty seat

// ---- who sits where, in what ---------------------------------------------------------------------------------------
const hex = (h) => new THREE.Color(h);
// what people wear who did not dress for their team: shirt, how often
const PLAIN = [['#cfcdc6', 6], ['#1c1e22', 12], ['#3b3e44', 9], ['#83878d', 7], ['#27314c', 9], ['#4a6a92', 6], ['#5e4c39', 4], ['#94825f', 4], ['#742325', 4], ['#a8402f', 3], ['#55603f', 4], ['#a4b8ca', 4], ['#cfa3a6', 2.5], ['#d9cfa9', 3], ['#b9772f', 2], ['#5f3f69', 1.5]];
/** Which of these comes next: a number, the heavier the more often. Sixty thousand people are dressed with it. */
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

/** Lays out every seat, block by block, and decides who sits there. */
function seatTable({ home, away, people }) {
  const rng = new Rng(`crowd ${home.id} ${away.id}`), wearHome = wardrobe(home, rng), wearAway = wardrobe(away, rng);
  const seats = [], cloth = new Float32Array(6 * 90000), blocks = [], o = {}, fans = people.map((p, i) => i).filter((i) => people[i].often), anyone = drawer(rng, fans.map((i) => people[i].often));
  const groupsOf = (t) => (t === LOWER ? [0, 5, 10, 19, 29, 38] : t === CLUB ? [0, 10] : [0, 9, 18, 25, 32]);
  let block = null, front = [], row = [];
  const open = () => { block = { from: seats.length, cx: 0, cy: 0, cz: 0 }; };
  const close = () => {
    const n = seats.length - block.from; if (!n) return;
    for (let i = block.from; i < seats.length; i++) { block.cx += seats[i].x / n; block.cy += seats[i].y / n; block.cz += seats[i].z / n; }
    block.r = 0; for (let i = block.from; i < seats.length; i++) block.r = Math.max(block.r, Math.hypot(seats[i].x - block.cx, seats[i].y + 1 - block.cy, seats[i].z - block.cz));
    block.r += 1.6; block.to = seats.length; blocks.push(block);
  };
  /** Nobody looks like his neighbours or the people right in front of him. j counts seats along the row. */
  const someone = (j) => { let w; for (let i = 0; i < 9; i++) { w = fans[anyone()]; if (w !== row[j - 1] && w !== row[j - 2] && w !== row[j - 3] && w !== front[j - 1] && w !== front[j] && w !== front[j + 1]) break; } row[j] = w; return w; };
  const dress = (s, visitor, passion, j) => {
    s.who = someone(j); const w = (visitor ? wearAway : wearHome)(people[s.who].top === 'jersey'), worn = rng.range(0, 0.22), gain = rng.range(0.5, 1.2), g = (w.shirt.r + w.shirt.g + w.shirt.b) / 3;
    const at = seats.length * 6, a = w.shirt, b = w.trim; cloth[at] = lerp(a.r, g, worn) * gain + 0.012; cloth[at + 1] = lerp(a.g, g, worn) * gain + 0.012; cloth[at + 2] = lerp(a.b, g, worn) * gain + 0.012;      // he is the next in the list
    cloth[at + 3] = b.r * 0.94 + 0.01; cloth[at + 4] = b.g * 0.94 + 0.01; cloth[at + 5] = b.b * 0.94 + 0.01; s.visitor = visitor; s.passion = passion;
  };
  for (const t of TIERS) {
    const cut = groupsOf(t);
    for (let bay = 0; bay < BAYS; bay++) for (let g = 0; g < cut.length - 1; g++) {
      open();
      for (let r = cut[g]; r < Math.min(cut[g + 1], rowsIn(t, bay)); r++) {
        const s = rowSpan(t, r, bay); if (!s) continue; front = row; row = [];
        const d = seatDepth(t, r), light = bakeLight(t.d[r] + 0.4, t.y[r] + 1, -0.55, 0.83, inNorth(bay)), visitors = awayBay(t, bay);
        let empties = rng.chance(0.012) ? rng.int(2, 6) : 0;
        for (let j = 0; j < s.n; j++) {
          plan(bayAtArc(s.a0 + (j + 0.5) * s.pitch, s.d, bay), d, o);
          const seat = { x: o.x + rng.range(-0.05, 0.05), y: t.y[r], z: o.z + rng.range(-0.05, 0.05), yaw: Math.atan2(-o.nx, -o.nz) + rng.range(-0.12, 0.12), light, passion: 0, who: 0, visitor: false };
          if (empties > 0) empties--; else if (!rng.chance(t === CLUB ? 0.10 : t === UPPER ? 0.05 : 0.025)) {
            const loud = t === LOWER && Math.abs(bay - 36) < 4 ? 0.95 : t === CLUB ? 0.32 : t === LOWER ? 0.62 : 0.55;
            dress(seat, rng.chance(visitors ? 0.86 : 0.035), clamp(loud + rng.range(-0.28, 0.28), 0.02, 0.98), j);
          }
          seats.push(seat);
        }
      }
      close();
    }
  }
  // people standing at the rail of the terrace
  for (let bay = 9; bay <= 15; bay++) {
    open();
    for (let line = 0; line < 4; line++) {
      const d = TERRACE.d0 + 0.9 + line * 1.15, a0 = arc(bay - 0.5, d), n = Math.floor((arc(bay + 0.5, d) - a0) / 0.8), light = bakeLight(d, TERRACE.y + 1, -0.4, 0.9, true);
      front = row; row = [];
      for (let j = 0; j < n; j++) {
        if (rng.chance(0.1 + line * 0.17)) continue;
        plan(bayAtArc(a0 + (j + rng.range(0.2, 0.8)) * 0.8, d, bay), d + rng.range(-0.3, 0.3), o);
        const seat = { x: o.x, y: TERRACE.y, z: o.z, yaw: Math.atan2(-o.nx, -o.nz) + rng.range(-0.5, 0.5), light, passion: 0, who: 0, visitor: false }; dress(seat, rng.chance(0.08), 1, j); seats.push(seat);
      }
    }
    close();
  }
  // the colour of each side seen from afar: its clothes, and what of a crowd is skin, hair and shadow
  const mean = [0, 1].map((side) => { const c = [0, 0, 0]; let n = 0; seats.forEach((s, k) => { if (s.passion && +s.visitor === side) { n++; for (let i = 0; i < 3; i++) c[i] += cloth[k * 6 + i]; } }); return new THREE.Vector3(...[0.150, 0.098, 0.070].map((v, i) => v + 0.52 * c[i] / Math.max(1, n))); });
  return { seats, cloth, blocks, mean };
}
/** The visitors get one lower corner and a wedge of the upper deck above it. */
function awayBay(t, bay) { return t === LOWER ? bay >= 17 && bay <= 19 : t === UPPER ? bay >= 17 && bay <= 18 : false; }

function pack({ seats, cloth, blocks, mean }) {
  const h = Math.ceil(seats.length / TABLE), n = TABLE * h;
  const place = new Float32Array(n * 4), light = new Uint8Array(n * 4), shirt = new Uint8Array(n * 4), extra = new Uint8Array(n * 4);
  const enc = (v) => Math.round(Math.sqrt(clamp01(v)) * 255);
  seats.forEach((s, i) => {
    const k = i * 4, j = i * 6; place[k] = s.x; place[k + 1] = s.y; place[k + 2] = s.z; place[k + 3] = s.yaw;
    for (let c = 0; c < 4; c++) light[k + c] = Math.round(clamp01(s.light[c]) * 255);
    for (let c = 0; c < 3; c++) { shirt[k + c] = enc(cloth[j + c]); extra[k + c] = enc(cloth[j + 3 + c]); }
    shirt[k + 3] = s.passion ? (s.passion >= 1 ? STANDING : 1 + Math.round(s.passion * 249)) : 0;
    extra[k + 3] = (s.visitor ? 128 : 0) + s.who;
  });
  const tex = (data, type) => { const t = new THREE.DataTexture(data, TABLE, h, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const taken = [];
  for (const b of blocks) { b.s0 = taken.length; for (let i = b.from; i < b.to; i++) if (seats[i].passion) taken.push(i); b.s1 = taken.length; }
  return { blocks, taken: new Float32Array(taken), count: taken.length,
    uniforms: { uCrowdHome: { value: mean[0] }, uCrowdAway: { value: mean[1] }, uSeats: { value: tex(place, THREE.FloatType) }, uSeatLight: { value: tex(light, THREE.UnsignedByteType) }, uShirt: { value: tex(shirt, THREE.UnsignedByteType) }, uExtra: { value: tex(extra, THREE.UnsignedByteType) } } };
}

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
        vLamp = vec4(0.); if (uDark > .5) { if (own < .003 + .040 * uWave.w * uWave.w * uWave.w) vLamp = vec4((r.y - .5) * .34, f.stand > .5 ? 1.30 + .35 * r.z : .95, .05, .9); if (spark.x < .0006 * uWave.w * uWave.w * uWave.w) vLamp = vec4(0., f.stand > .5 ? 1.55 : 1.1, .13, 60.); }
        if (uAir.x > fract(r.z * 9.1) * 1.8 + .02) { vShirt = r.y < .45 ? vec3(.42, .45, .47) : r.y < .70 ? vShirt : r.y < .88 ? vec3(.05, .09, .22) : vec3(.55, .42, .06); vTrim = mix(vTrim, vShirt, .8); }   // ponchos
        vAround = (uSky * L.x * 1.05 + uBounce * L.y * .9 + uSpill * L.z + uHouse * L.w * mix(.8, .34, uDark)) * RECIPROCAL_PI;      // after dark the lamps on the field reach the front rows, and the building goes dark behind them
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
  const group = new THREE.Group(), pictures = await loadPeople(renderer, quality), table = pack(seatTable({ home, away, people: pictures.people })); group.name = 'crowd';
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
      if (kind === 'kickoff') { start('home', 'kickoff'); start('away', 'applause'); return; }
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
