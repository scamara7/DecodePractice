// Numbers behind the picture that can be checked without a graphics card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// "three" is an import map entry in the browser; here it is resolved by hand.
const three = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s === 'three' ? { url: ${JSON.stringify(three)}, shortCircuit: true } : n(s, c); }`));

const { FIELD } = await import('../src/core/units.js');
const { TEAM } = await import('../src/football/teams.js');
const { Governor, guessTier, tilePlan, createQuality } = await import('../src/render/quality.js');
const { gradeColor, filmCurve, lutCoord, lutLight } = await import('../src/render/post.js');
const { signedDistance, turfTile } = await import('../src/render/field.js');
const { SIDELINE_SPOTS, sidelinePeople } = await import('../src/render/sideline.js');
const { CONDITIONS } = await import('../src/render/weather.js');
const { insideWall } = await import('../src/render/stadium-shape.js');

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
test('an iPhone gets the medium tier and a picture that fits its budget', () => {
  assert.equal(guessTier({ gpu: 'Apple GPU', mobile: true, phone: true }), 'medium');
  const q = createQuality({ tier: 'medium', hints: {} }), s = q.sizeFor(390, 844, 3); assert.ok(s.width * s.height <= q.config.pixels * 1.01);
});
test('still tiles cover the picture exactly once', () => { let n = 0; for (const row of tilePlan(7680, 4320, 1900)) for (const t of row) n += t.w * t.h; assert.equal(n, 7680 * 4320); });
test('distance fields are half way on the edge of a shape', () => {
  const w = 32, h = 32, a = new Uint8Array(w * h); for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) a[y * w + x] = 255;
  const d = signedDistance(a, w, h, 8); assert.ok(d[16 * w + 16] > 240); assert.ok(d[0] < 10); assert.ok(d[16 * w + 8] > 127 && d[16 * w + 7] < 128);
});
test('the grass tile keeps its average brightness, so near and far grass match', () => {
  const t = turfTile(256); let sum = 0; for (let i = 0; i < t.length; i += 4) sum += t[i]; const mean = sum / (t.length / 4); assert.ok(Math.abs(mean - 110) < 6, `mean ${mean}`);
});
test('everybody beside the field stands off the playing surface and inside the wall', () => {
  assert.ok(SIDELINE_SPOTS.length >= 24); const first = SIDELINE_SPOTS.slice(0, 10);
  for (const team of [0, 1]) { assert.ok(first.filter((s) => s.team === team).length >= 4); assert.ok(first.some((s) => s.team === team && s.kind === 'coach')); }
  for (const s of [...SIDELINE_SPOTS, ...sidelinePeople(TEAM.POR, TEAM.ORL)]) { assert.ok(Math.abs(s.x) > FIELD.HALF_W + FIELD.BORDER || Math.abs(s.z) > FIELD.END_Z + FIELD.BORDER, JSON.stringify(s)); assert.ok(insideWall(s.x, s.z, 0.4), JSON.stringify(s)); }
  for (const s of SIDELINE_SPOTS) assert.ok(Math.sin(s.yaw) * s.x < 0, 'faces the field');
});
test('bad weather costs grip', () => { for (const w of ['rain', 'snow']) { assert.ok(CONDITIONS[w].traction < 1 && CONDITIONS[w].ballGrip < 1); } assert.equal(CONDITIONS.clear.traction, 1); });
