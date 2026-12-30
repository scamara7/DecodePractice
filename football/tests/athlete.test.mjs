// The athlete file and the rig that moves it: node --test tests/athlete.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Bare "three" comes from the page's import map in the browser; here it is pointed at the vendored build.
registerHooks({ resolve(spec, ctx, next) { return next(spec === 'three' ? new URL('../vendor/three/three.module.min.js', import.meta.url).href : spec, ctx); } });
const { readAthleteFile } = await import('../src/render/athlete-mesh.js');
const { Rig, BONES, TEXELS, skinPoint } = await import('../src/render/athlete-rig.js');
const { N, B, makePose, makeWorldPose, fk } = await import('../src/anim/skeleton.js');
const { qAxis } = await import('../src/core/math.js');

const bytes = readFileSync(new URL('../assets/models/athlete.bin', import.meta.url));
const { header, models } = readAthleteFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const rig = new Rig(header.bind, header.bones);

test('the file stays small and inside its triangle budgets', () => {
  assert.ok(bytes.length < 5e6, `${bytes.length} bytes`);
  const cap = { player: [21000, 6500, 2200], staff: [14000, 5000, 1700], hair: [5000], locks: [8000, 700] };
  for (const [k, levels] of Object.entries(models)) levels.forEach((l, i) => assert.ok(l.triangles <= cap[k][i], `${k} ${i}: ${l.triangles}`));
});

test('indices, weights and bones are valid', () => {
  for (const levels of Object.values(models)) for (const l of levels) {
    assert.ok(l.index.every((i) => i < l.vertices));
    assert.ok(l.bones.every((b) => b < BONES));
    for (let v = 0; v < l.vertices; v++) assert.equal(l.weights[v * 4] + l.weights[v * 4 + 1] + l.weights[v * 4 + 2] + l.weights[v * 4 + 3], 255);
  }
});

test('the modelling pose leaves every bone matrix at identity', () => {
  const M = new Float32Array(TEXELS * 4); rig.write(rig.bindWorld, M, 0);
  for (let b = 0; b < BONES; b++) for (let k = 0; k < 12; k++) assert.ok(Math.abs(M[b * 12 + k] - (k % 5 === 0 ? 1 : 0)) < 1e-4, `bone ${header.bones[b]} entry ${k}`);
});

const skinAll = (level, W) => {
  const M = new Float32Array(TEXELS * 4), out = new Float32Array(level.vertices * 3), p = [0, 0, 0]; rig.write(W, M, 0);
  for (let v = 0; v < level.vertices; v++) for (let k = 0; k < 4; k++) {
    const w = level.weights[v * 4 + k] / 255; if (!w) continue;
    skinPoint(M, 0, level.bones[v * 4 + k], level.position[v * 4] / 32767, level.position[v * 4 + 1] / 32767 + header.centre[1], level.position[v * 4 + 2] / 32767, p);
    for (let c = 0; c < 3; c++) out[v * 3 + c] += p[c] * w;
  }
  return out;
};

test('standing in the T-pose he has his feet on the ground and his head at his height', () => {
  const W = fk(makePose(), 1, makeWorldPose()), p = skinAll(models.player[0], W); let lo = 9, hi = 0;
  for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
  assert.ok(Math.abs(lo) < 0.03, `lowest point ${lo}`); assert.ok(hi > 1.86 && hi < 1.97, `highest point ${hi}`);
});

test('no triangle tears apart in a deep crouch with the arms raised', () => {
  const pose = makePose(); pose.root[1] = 0.6;
  const x = (b, a) => qAxis(pose.q, b * 4, 1, 0, 0, a);
  x(B.hips, 0.7); x(B.thighL, -1.9); x(B.thighR, -1.4); x(B.shinL, 1.9); x(B.shinR, 1.6);
  qAxis(pose.q, B.upperArmL * 4, 0, 0, 1, 1.1); qAxis(pose.q, B.upperArmR * 4, 0, 1, 0, 1.2); qAxis(pose.q, B.forearmL * 4, 0, -1, 0, 2); qAxis(pose.q, B.forearmR * 4, 0, 1, 0, 1.4);
  const l = models.player[1], a = skinAll(l, rig.bindWorld), b = skinAll(l, fk(pose, 1, makeWorldPose()));
  const len = (p, i, j) => Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
  let worst = 0;
  for (let t = 0; t < l.index.length; t += 3) for (let k = 0; k < 3; k++) { const i = l.index[t + k], j = l.index[t + (k + 1) % 3]; worst = Math.max(worst, len(b, i, j) - len(a, i, j)); }
  assert.ok(worst < 0.16, `an edge grew by ${worst.toFixed(3)} m`);
});

test('bones for a full field take well under a millisecond', () => {
  const W = fk(makePose(), 1, makeWorldPose()), M = new Float32Array(48 * TEXELS * 4), run = () => { for (let i = 0; i < 48; i++) rig.write(W, M, i * TEXELS * 4); };
  for (let k = 0; k < 60; k++) run();
  let ms = 1e9; for (let r = 0; r < 25; r++) { const t = performance.now(); run(); run(); ms = Math.min(ms, (performance.now() - t) / 2); }      // the best round: a machine with other work must not decide this
  console.log(`48 people: ${ms.toFixed(3)} ms`); assert.ok(ms < 1.5, `${ms} ms`);
});
