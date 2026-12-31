// Numbers behind the picture that can be checked without a graphics card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// "three" is an import map entry in the browser; here it is resolved by hand.
const three = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : n(s, c); }`));

const { FIELD } = await import('../src/core/units.js');
const { TEAM } = await import('../src/football/teams.js');
const { Governor, guessTier, fitPicture, timePicture, tilePlan, createQuality } = await import('../src/render/quality.js');
const { Beat } = await import('../src/app/pace.js');
const { gradeColor, filmCurve, lutCoord, lutLight } = await import('../src/render/post.js');
const { turfTile } = await import('../src/render/field.js'), { signedDistance } = await import('../src/render/pictures.js');
const { SIDELINE_SPOTS } = await import('../src/render/sideline.js'), { sidelinePeople } = await import('../src/render/sideline-people.js');
const { CONDITIONS } = await import('../src/render/weather.js');
const { insideWall } = await import('../src/render/stadium-shape.js');
const THREE = await import('three');
const { fitStrip, stripMatrices } = await import('../src/render/shade.js');
const { shareOfGame } = await import('../src/render/world.js');

test('the film curve rises steadily and never leaves the display range', () => {
  let last = -1; for (let x = 0; x < 20; x += 0.01) { const y = filmCurve(x); assert.ok(y >= last - 1e-9 && y <= 1, `at ${x}`); last = y; }
});
test('grey stays grey through a neutral grade, and the table axis can be inverted', () => {
  for (const v of [0.02, 0.18, 0.5, 1, 4]) { const [r, g, b] = gradeColor([v, v, v]); assert.ok(Math.abs(r - g) < 1e-6 && Math.abs(g - b) < 1e-6); assert.ok(Math.abs(lutLight(lutCoord(v)) - v) < 1e-6 * (1 + v)); }
});
test('the governor lowers the resolution when frames come late and keeps it when they do not', () => {
  const slow = new Governor({ targetFps: 60 }), fine = new Governor({ targetFps: 60 }); for (let i = 0; i < 200; i++) { slow.push(i < 60 ? 28 : 28 * slow.scale); fine.push(16.7); }
  assert.ok(slow.scale < 1); assert.equal(fine.scale, 1);
});
/** A machine whose pictures take cost(scale) ms, in front of a display that shows one every tick ms. Returns the governor after so many seconds. */
const hold = (cost, seconds = 12, tick = 1000 / 60, o = {}) => { const g = new Governor({ targetFps: 60, min: 0.5, ...o }); for (let t = 0; t < seconds * 1000;) { const ms = Math.max(1, Math.ceil(cost(g.scale) / tick - 0.02)) * tick; t += ms; g.push(ms); } return g; };
test('the governor reacts to a machine that manages three pictures a second, and quickly', () => {
  const g = hold((s) => 30 + 300 * s * s, 3.5); assert.equal(g.scale, 0.5); assert.ok(hold((s) => 30 + 300 * s * s, 12).slow > 3500, 'and says that this tier is too much');
});
test('a display that only shows 30 a second is not mistaken for a slow machine', () => { const g = hold(() => 8, 12, 1000 / 30); assert.equal(g.scale, 1); assert.equal(g.slow, 0); });
test('a picture that is too heavy at any size asks for a lower tier instead of settling for ten a second', () => { const g = hold(() => 95); assert.ok(g.stuck && g.slow > 3500); });
/** Five minutes of football on a machine of the user's kind: plays of six seconds and four seconds at the call sheet, a 60 Hz display, one picture waiting. full(t): ms for a picture at its full size, a third of them at any size. */
function evening(full, { flat = false, seconds = 300 } = {}) {
  const g = new Governor({ targetFps: 60, min: 0.7 }), V = 1000 / 60, seen = { changes: 0, inPlay: 0, late: 0, n: 0, slow: 0 }; let seed = 7, now = 0, done = 0; const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  while (now < seconds * 1000) {
    const s = g.scale, sheet = now / 1000 % 10 > 6, cost = full(now / 1000) * (flat ? 1 : 0.33 + 0.67 * s * s) * (0.94 + dice() * 0.12); done = Math.max(now, done) + cost; const next = Math.max(now + V, Math.ceil((done - V * 0.95) / V) * V), ms = next - now; now = next;
    if (!sheet) { seen.n++; if (ms > V * 1.3) seen.late++; } if (g.push(ms, sheet, sheet)) { seen.changes++; if (!sheet) seen.inPlay++; } if (g.slow > 3500) { seen.slow ||= now / 1000; break; }
  }
  return { ...seen, late: seen.late / seen.n, scale: g.scale };
}
test('a chip that is a little too slow gets a smaller picture, once, and between two plays', () => {
  for (const ms of [18, 19, 20, 22]) { const e = evening((t) => (t < 20 ? 11 : ms)); assert.ok(e.late < 0.03 && !e.slow, `${ms} ms: ${(e.late * 100).toFixed(1)} % late`); assert.ok(e.changes <= 7 && !e.inPlay, `${ms} ms: ${e.changes} changes, ${e.inPlay} of them in a play`); }
  const cool = evening((t) => (t < 60 ? 21 : 9), { seconds: 500 }); assert.ok(cool.scale === 1, 'and the sharp one again when it has cooled down'); assert.equal(evening(() => 12).changes, 0);
});
test('what the size of the picture cannot cure leaves it alone', () => {
  const e = evening(() => 18, { flat: true }); assert.ok(e.changes <= 6 && e.scale === 1 && !e.slow, `${e.changes} changes, size ${e.scale}`);
  const bad = evening(() => 24, { flat: true }); assert.ok(bad.slow > 3 && bad.slow < 40 && bad.changes <= 3, `a third late at any size: the lighter tier is asked for after ${bad.slow} s`);
});
test('one long hiccup changes nothing', () => { const g = new Governor(); for (let i = 0; i < 400; i++) assert.equal(g.push(i === 200 ? 700 : 16.7), false); });
test('the stopwatch picks the tier and the scale', async () => {
  assert.deepEqual(fitPicture(5, 'medium'), { tier: 'medium', scale: 1 }); assert.equal(fitPicture(40, 'medium').tier, 'low'); assert.equal(fitPicture(30, 'high').tier, 'medium'); assert.equal(fitPicture(900, 'high').tier, 'low'); assert.equal(fitPicture(900, 'low').scale, 0.5);
  const s = fitPicture(16, 'medium').scale; assert.ok(s > 0.7 && s < 0.9);
  const laptop = [848, 987, 1], wide = [1920, 1080, 1];
  assert.deepEqual(fitPicture(11.4, 'medium', 60, 1, laptop), { tier: 'medium', scale: 1 }, 'one pixel for each pixel of the page stays sharp'); assert.deepEqual(fitPicture(16, 'medium', 60, 1, laptop), { tier: 'low', scale: 1 }, 'and rather gives up a shadow than a line');
  const w = fitPicture(16, 'medium', 60, 1, wide); assert.ok(w.tier === 'medium' && w.scale > 0.7 && w.scale < 0.85, 'where the lighter tier would be softer still, the size gives way'); assert.equal(fitPicture(25, 'medium', 60, 1, wide).tier, 'low');
  let t = 0, n = 0; const ms = await timePicture({ readPixels() {} }, () => { t += n++ < 3 ? 30 : 6; }, { now: () => t }); assert.equal(ms, 6);          // the chip was asleep during the first ones
});
test('every refresh gets a picture at 60 Hz, every second one at 120 and 144, and at 60 when 30 are wanted', () => {
  const share = (hz, target) => { const b = new Beat(); let n = 0; for (let i = 0; i < 600; i++) { const due = b.due(1000 + i * 1000 / hz, target); if (i >= 300 && due) n++; } return n / 300; };
  assert.equal(share(60, 60), 1); assert.equal(share(120, 60), 0.5); assert.equal(share(144, 60), 0.5); assert.equal(share(60, 30), 0.5); assert.equal(share(30, 60), 1); assert.equal(share(90, 60), 1); assert.equal(share(120, 120), 1);
});
test('an iPhone gets the medium tier and a picture that fits its budget', () => {
  assert.equal(guessTier({ gpu: 'Apple GPU', mobile: true, phone: true }), 'medium');
  const q = createQuality({ tier: 'medium', hints: {} }), s = q.sizeFor(390, 844, 3); assert.ok(s.width * s.height <= q.config.pixels * 1.01);
});
test('a window that becomes the whole screen starts with the picture that machine can paint', () => {
  const q = createQuality({ tier: 'medium', hints: {} }); q.sizeFor(848, 987, 1); q.timed(5.5); q.begin(1); q.sizeFor(850, 987, 1); assert.equal(q.scale, 1, 'a small change of the window changes nothing');
  const full = q.sizeFor(1920, 1080, 1); assert.equal(full.width, 1920); assert.ok(q.scale > 0.84 && q.scale < 0.95, `${q.scale}`); assert.equal(q.sizeFor(848, 987, 1).renderWidth, 848, 'and back in the window it is sharp again');
  q.timed(1.5); q.sizeFor(1920, 1080, 1); assert.equal(q.scale, 1); q.timed(30); q.sizeFor(848, 987, 1); q.timed(12); q.sizeFor(1920, 1080, 1); assert.ok(q.scale < 0.8 && q.tier === 'medium', 'the tier stays: it changes at a quiet moment');
});
test('still tiles cover the picture exactly once', () => { let n = 0; for (const row of tilePlan(7680, 4320, 1900)) for (const t of row) n += t.w * t.h; assert.equal(n, 7680 * 4320); });
test('distance fields are half way on the edge of a shape', () => {
  const w = 32, h = 32, a = new Uint8Array(w * h); for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) a[y * w + x] = 255;
  const d = signedDistance(a, w, h, 8); assert.ok(d[16 * w + 16] > 240); assert.ok(d[0] < 10); assert.ok(d[16 * w + 8] > 127 && d[16 * w + 7] < 128);
});
test('the drawn turf reaches the graphics card', async () => {      // a join of two branches once dropped the line that fills the tile: the field was black and every other test passed
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/render/field.js', import.meta.url), 'utf8');
  assert.match(src, /beside\(turfTile, size, TILE\)/); assert.match(src, /tile\.image = copies\[0\]; tile\.mipmaps = copies; tile\.needsUpdate = true/);
});
test('nobody asks the browser how a country writes its numbers', async () => {      // the first answer takes ten milliseconds and more, and came in the middle of a game. units.js has thousands()
  const fs = await import('node:fs/promises'), src = new URL('../src/', import.meta.url);
  for (const f of await fs.readdir(src, { recursive: true })) if (f.endsWith('.js')) assert.doesNotMatch(await fs.readFile(new URL(f, src), 'utf8'), /\.toLocale|\bIntl\.|\.localeCompare/, f);
});

test('the grass tile keeps its average brightness, so near and far grass match', () => {
  const t = turfTile(256, 1.44)[0].data; let sum = 0; for (let i = 0; i < t.length; i += 4) sum += t[i]; const mean = sum / (t.length / 4); assert.ok(Math.abs(mean - 110) < 6, `mean ${mean}`);
});
test('everybody beside the field stands off the playing surface and inside the wall', () => {
  assert.ok(SIDELINE_SPOTS.length >= 24); const first = SIDELINE_SPOTS.slice(0, 10);
  for (const team of [0, 1]) { assert.ok(first.filter((s) => s.team === team).length >= 4); assert.ok(first.some((s) => s.team === team && s.kind === 'coach')); }
  for (const s of [...SIDELINE_SPOTS, ...sidelinePeople(TEAM.POR, TEAM.ORL)]) { assert.ok(Math.abs(s.x) > FIELD.HALF_W + FIELD.BORDER || Math.abs(s.z) > FIELD.END_Z + FIELD.BORDER, JSON.stringify(s)); assert.ok(insideWall(s.x, s.z, 0.4), JSON.stringify(s)); }
  for (const s of SIDELINE_SPOTS) assert.ok(Math.sin(s.yaw) * s.x < 0, 'faces the field');
});
test('bad weather costs grip', () => { for (const w of ['rain', 'snow']) { assert.ok(CONDITIONS[w].traction < 1 && CONDITIONS[w].ballGrip < 1); } assert.equal(CONDITIONS.clear.traction, 1); });

// ---- the soft shadow picture ------------------------------------------------------------------------------------
const lens = (fov, aspect, from, at) => { const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 500); c.position.set(...from); c.lookAt(...at); c.updateMatrixWorld(); return c; };
const mapOf = (camera, focus = { x: 0, z: 0 }) => {
  const s = fitStrip(camera, focus), to = new THREE.Matrix3(), from = new THREE.Matrix3(), clip = new THREE.Matrix4(); stripMatrices(s, to, from, clip);
  return { s, to, from, clip, at: (x, z) => { const v = new THREE.Vector3(x, z, 1).applyMatrix3(to); return [v.x / v.z, v.y / v.z, v.z]; } };
};
/** Where the ray through a point of the picture (-1..1) meets the grass. */
const hit = (camera, x, y) => { const d = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position); if (d.y > -1e-3) return null; const k = -camera.position.y / d.y; return [camera.position.x + d.x * k, camera.position.z + d.z * k, k * d.length()]; };

test('the soft shadow picture holds every piece of grass the camera sees, finest next to the camera', () => {
  const views = { upright: [44, 390 / 844, [2, 5, -14], [0, 1, 8]], sideways: [34, 844 / 390, [0, 4.5, -13], [0, 1, 10]], sideline: [24, 844 / 390, [-42, 15, 4], [0, 0, 4]], close: [40, 390 / 844, [2, 1.2, -9], [0, 0.6, -4]], replay: [30, 844 / 390, [9, 2, 6], [-4, 1, -10]] };
  for (const [name, [fov, aspect, from, at]] of Object.entries(views)) {
    const camera = lens(fov, aspect, from, at), map = mapOf(camera); let seen = 0;
    for (let y = -1; y <= 1; y += 0.1) for (let x = -1; x <= 1; x += 0.1) {
      const p = hit(camera, x, y); if (!p || Math.abs(p[0]) > 25 || Math.abs(p[1]) > 55 || p[2] > 75) continue; seen++;
      const [u, v, w] = map.at(p[0], p[1]); assert.ok(w > 0 && u >= 0 && u <= 1 && v >= 0 && v <= 1, `${name}: grass at ${p.map((n) => n.toFixed(1))} falls outside (${u.toFixed(2)}, ${v.toFixed(2)})`);
      const back = new THREE.Vector3(u, v, 1).applyMatrix3(map.from); assert.ok(Math.hypot(back.x / back.z - p[0], back.y / back.z - p[1]) < 1e-3 * (1 + p[2]), `${name}: the way back leads elsewhere`);
      const c = new THREE.Vector4(p[0], 1.8, p[1], 1).applyMatrix4(map.clip); assert.ok(Math.abs(c.x / c.w / 2 + 0.5 - u) < 1e-6 && Math.abs(c.y / c.w / 2 + 0.5 - v) < 1e-6 && Math.abs(c.z / c.w) < 1, `${name}: people are not drawn over the grass they stand on`);
    }
    assert.ok(seen > 60, `${name}: ${seen}`);
  }
  const near = mapOf(lens(44, 390 / 844, [2, 5, -14], [0, 1, 8])), texel = (d) => 2 * near.at(0, -14 + d)[2] / 768; assert.ok(texel(10) < 0.02 && texel(10) < texel(40) && texel(40) < 0.05, `${texel(10)} ${texel(40)}`);
});
test('a camera that looks straight down or into the sky still gets a usable shadow picture', () => {
  const down = lens(50, 1, [3, 40, 2], [3, 0, 2.001]), above = mapOf(down); for (const [x, z] of [[3, 2], [10, 12], [-8, -9]]) { const [u, v] = above.at(x, z); assert.ok(u > 0 && u < 1 && v > 0 && v < 1); }
  const sky = mapOf(lens(50, 1, [0, 2, 0], [0, 30, 10]), { x: 4, z: 12 }), [u, v] = sky.at(4, 12); assert.ok(u > 0.2 && u < 0.8 && v > 0.1 && v < 0.9); assert.ok(Object.values(sky.s).every(Number.isFinite));
});

// ---- the turf ---------------------------------------------------------------------------------------------------
test('the turf is quiet: light and dark change from blade to blade, hardly from hand to hand, and nothing large shows the tile repeating', () => {
  const n = 512, d = turfTile(n, 1.44)[0].data, left = (k) => { const w = n / k, v = []; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let s = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += d[((y * k + b) * n + x * k + a) * 4]; v.push(s / k / k); } const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; };
  assert.ok(left(2) > 0.18, `blades: ${left(2)}`); assert.ok(left(16) > 0.03 && left(16) < 0.09, `bunches of 5 cm: ${left(16)}`); assert.ok(left(64) < 0.03, `patches of 18 cm: ${left(64)}`);
  let x = 0, z = 0; for (let i = 0; i < d.length; i += 4) { x += d[i + 1]; z += d[i + 2]; } assert.ok(Math.abs(x / n / n - 127.5) < 4 && Math.abs(z / n / n - 127.5) < 4, 'the ground as a whole is level');
});
test('the field ages with the game clock, whatever the length of the quarters', () => {
  for (const length of [180, 900]) {
    const played = shareOfGame(); let was = -1; for (let q = 0; q < 4; q++) for (let c = length; c >= 0; c -= 7) { const now = played(c); assert.ok(now >= was - 1e-9 && now <= 1, `${length} s, quarter ${q + 1}, ${c}: ${now} after ${was}`); was = now; }
    assert.ok(was > 0.97); assert.ok(played(600) <= 1, 'overtime');
  }
  const practice = shareOfGame(); for (let i = 0; i < 50; i++) assert.equal(practice(900), 0);
});

test('the stands turn soft or sharp at a cut and never within a shot, and the lights and the men stay out of their picture', async () => {
  const { createHouse, HOUSE } = await import('../src/render/house.js'), scene = new THREE.Scene(), seen = [], camera = new THREE.PerspectiveCamera(45, 0.86, 0.1, 400), Pass = class { constructor(f, u) { this.uniforms = Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])); } draw() {} dispose() {} };
  const renderer = { shadowMap: { autoUpdate: true }, getClearAlpha: () => 1, getClearColor() {}, setClearColor() {}, setRenderTarget() {}, render: (s, c) => seen.push([c.layers.mask, renderer.shadowMap.autoUpdate]) };
  const house = createHouse(renderer, scene, { config: { house: 0.5 }, format: { hdr: true }, samples: 4, Pass }), at = (x, y, z, shot) => { camera.position.set(x, y, z); camera.updateMatrixWorld(); return house.fits(camera, shot); };
  assert.equal(at(0, 5, -20, 1), true, 'behind the passer'); assert.equal(at(0, 22, -20, 1), true, 'the same shot rises: nothing changes'); assert.equal(at(0, 22, -20, 2), false, 'a cut to a picture of the whole building'); assert.equal(at(0, 5, -20, 2), false, 'which comes down'); assert.equal(at(0, 5, -20, 3), true);
  assert.equal(at(60, 5, 0, 3), false, 'a seat in the stand'); assert.equal(at(0, 5, 0, 3), false, 'and back within the shot');
  at(10, 4, -30, 4); camera.layers.enable(HOUSE); assert.equal(house.paint(camera, 848, 988, { shot: 4 }), true); assert.deepEqual(seen, [[1 << HOUSE, false]], 'only the building, and no shadows for it'); assert.equal(camera.layers.mask, 1, 'then everything else'); assert.ok(house.sheet.visible && renderer.shadowMap.autoUpdate);
  house.done(camera); assert.equal(camera.layers.mask, 1 | 1 << HOUSE); assert.ok(!house.sheet.visible && scene.matrixWorldAutoUpdate);
  const p = house.sheet.geometry.attributes.position, wall = await import('../src/render/stadium-shape.js'); for (let i = 0; i < p.count - 4; i += 7) assert.ok(wall.insideWall(p.getX(i), p.getZ(i), 0.05) && !wall.insideWall(p.getX(i), p.getZ(i), 0.6), 'it hangs along the wall');
});
