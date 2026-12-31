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

const L0 = models.player[0], P = header.paint, bind = (v, c) => L0.position[v * 4 + c] / 32767 * header.reach + header.centre[c], partOf = (v) => L0.paint[v * 4];
/** He stands with his arms hanging; f(turn) moves what the test is about: turn(bone, x, y, z, angle). Every point of the near model in that pose. */
const posed = (f, after) => {
  const pose = makePose(), turn = (b, x, y, z, a) => qAxis(pose.q, B[b] * 4, x, y, z, a); turn('upperArmL', 0, 0, 1, -1.25); turn('upperArmR', 0, 0, 1, 1.25); f?.(turn); const W = fk(pose, 1, makeWorldPose());
  const M = new Float32Array(TEXELS * 4), out = new Float32Array(L0.vertices * 3), p = [0, 0, 0]; rig.write(W, M, 0); after?.(M, W);
  for (let v = 0; v < L0.vertices; v++) for (let k = 0; k < 4; k++) { const w = L0.weights[v * 4 + k] / 255; if (!w) continue; skinPoint(M, 0, L0.bones[v * 4 + k], bind(v, 0), bind(v, 1), bind(v, 2), p); for (let c = 0; c < 3; c++) out[v * 3 + c] += p[c] * w; }
  return out;
};

test('names and numbers keep their shape whatever the arms do', () => {
  const tri = { back: [], front: [] }; for (let t = 0; t < L0.index.length; t += 3) { const T = [L0.index[t], L0.index[t + 1], L0.index[t + 2]]; if (partOf(T[0]) === P.JERSEY && Math.abs(bind(T[0], 2)) > 0.03) tri[bind(T[0], 2) < 0 ? 'back' : 'front'].push(T); }
  const find = (x, y, where) => { for (const T of tri[where]) { const [a, b, c] = T.map((i) => [bind(i, 0), bind(i, 1)]), d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-12) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (u >= -0.001 && v >= -0.001 && u + v <= 1.001) return [T, [u, v, 1 - u - v]]; } return null; };
  const at = (V, [T, f]) => [0, 1, 2].map((k) => T.reduce((q, i, j) => q + V[i * 3 + k] * f[j], 0)), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const arms = { forward: (t) => { t('upperArmL', 0, 1, 0, -1.4); t('upperArmR', 0, 1, 0, 1.4); }, up: (t) => { t('clavicleL', 0, 0, 1, 0.3); t('clavicleR', 0, 0, 1, -0.3); t('upperArmL', 0, 0, 1, 1.1); t('upperArmR', 0, 0, 1, -1.1); }, running: (t) => { t('upperArmL', 0, 1, 0, -1.1); t('upperArmR', 0, 1, 0, -0.7); } }, still = posed();
  for (const [what, where, y0, y1, w, lo, hi] of [['name', 'back', 1.500, 1.555, 0.150, 0.75, 1.12]        /* the halves of the pads are laced together at his spine: there it bends */, ['number', 'back', 1.19, 1.43, 0.125, 0.90, 1.12], ['number', 'front', 1.22, 1.40, 0.125, 0.90, 1.12]]) {
    const rows = [y0, y1].map((y) => { const r = []; for (let x = -w; x <= w + 1e-6; x += 0.025) r.push(find(x, y, where)); return r; });
    for (const [pose, f] of Object.entries(arms)) { const V = posed(f), wide = (Q, i) => rows.reduce((w, r) => w + far(at(Q, r[i]), at(Q, r[i - 1])), 0); for (let i = 1; i < rows[0].length; i++) { const k = wide(V, i) / wide(still, i); assert.ok(k > lo && k < hi, `${what} on the ${where}, arms ${pose}: letters ${(k * 100).toFixed(0)} % as wide at ${(-w + i * 0.025).toFixed(3)}`); } }
  }
});

test('the towel lies on the thigh: in no pose does the leg come through it', async () => {
  const { AthleteRenderer } = await import('../src/render/athlete.js'), towel = [], legs = []; for (let v = 0; v < L0.vertices; v++) if (partOf(v) === P.TOWEL) towel.push(v); towel.length /= 2;      // its front
  for (let t = 0; t < L0.index.length; t += 3) if (partOf(L0.index[t]) === P.PANTS && bind(L0.index[t], 1) > 0.65 && bind(L0.index[t], 0) > -0.05 && bind(L0.index[t], 2) > -0.05) legs.push([L0.index[t], L0.index[t + 1], L0.index[t + 2]]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // how far the cloth of the leg lies in front of a point of the towel, looking at it straight from outside
  const under = (V) => { const at = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], n = towel.length, side = Math.round(Math.sqrt(n)) - 1, out = []; const c = at(towel[n - 1 - (side >> 1)]), up = sub(at(towel[side >> 1]), c), across = sub(at(towel[n - 1]), at(towel[n - 1 - side])); let q = cross(across, up); const l = Math.hypot(...q); q = q.map((x) => x / l);
    for (const i of towel) { const p = at(i); let most = -9; for (const T of legs) { const a = at(T[0]), e1 = sub(at(T[1]), a), e2 = sub(at(T[2]), a), h = cross(q, e2), d = dot(e1, h); if (d < 1e-12) continue; const s = sub(p, a), u = dot(s, h) / d; if (u < 0 || u > 1) continue; const r = cross(s, e1), v = dot(q, r) / d; if (v < 0 || u + v > 1) continue; const t = dot(e2, r) / d; if (t < 0.035) most = Math.max(most, t); }        /* further in front of it is the other leg */ out.push(most); } return out; };
  const poses = { standing: null, 'knee up': (t) => t('thighL', 1, 0, 0, -0.7), 'sitting low': (t) => { t('thighL', 1, 0, 0, -1.3); t('thighR', 1, 0, 0, -1.3); }, 'leg behind': (t) => t('thighL', 1, 0, 0, 0.45), astride: (t) => { t('thighL', 0, 0, 1, 0.35); t('thighR', 0, 0, 1, -0.35); }, stride: (t) => { t('thighL', 1, 0, 0, 0.4); t('thighR', 1, 0, 0, -0.8); } };
  for (const [name, f] of Object.entries(poses)) {
    const V = posed(f, (M, W) => { const him = { towel: new Float32Array(7), bones: new Float32Array(M.length), centre: [W.p[0], W.p[1], W.p[2], 1] }; for (let k = 0; k < 180; k++) { him.bones.set(M); AthleteRenderer.prototype.swing.call(him, 0, 0, 0); } M.set(him.bones); });
    const d = under(V), cols = 7, low = d.slice(cols * 4); assert.ok(Math.max(...low) < 0.006, `${name}: the leg is ${(Math.max(...low) * 1000).toFixed(0)} mm in front of the towel`);
  }
});

test('in his stance a blocker wears trousers, not a hammock, and nothing climbs over his belt', () => {
  const lap = 2.04, k = Math.min((lap - 0.25) / 1.15, 1.87) / header.crouch[2], own = L0.position.slice(), D = L0.squat, on = (v) => partOf(v) === P.PANTS, step = header.crouch[0] / 127 * k * 32767 / header.reach;
  for (let v = 0; v < L0.vertices; v++) if (on(v)) for (let c = 0; c < 3; c++) L0.position[v * 4 + c] = Math.round(own[v * 4 + c] + D[v * 4 + c] * step);      // what the shader does with the cloth, see aSquat
  try {
    const V = posed((t) => { t('thighL', 1, 0, 0, -lap); t('thighR', 1, 0, 0, -lap); }), low = { middle: 9, thigh: 9 }; let out = -9, band = 0; const belt = [];
    for (let v = 0; v < L0.vertices; v++) if (partOf(v) === P.BELT) belt.push(v);
    for (let v = 0; v < L0.vertices; v++) {
      if (!on(v)) continue; const x = own[v * 4] / 32767 * header.reach, y = own[v * 4 + 1] / 32767 * header.reach + header.centre[1];
      if (y > 0.70) { low.thigh = Math.min(low.thigh, V[v * 3 + 1]); if (Math.abs(x) < 0.02) low.middle = Math.min(low.middle, V[v * 3 + 1]); }
      if (y < 1.0 || L0.paint[v * 4 + 3] >= 256 * 50) continue;      // the rest of it is under the band, its inner side does not count
      const p = [0, 1, 2].map((c) => bind(v, c)), h = p[1] + 0.055 * p[2]; if (Math.abs(h - 1.036) > 0.0175) continue; band++;
      let d = 9, b = 0; for (const i of belt) { const e = Math.hypot(Math.atan2(p[0], p[2]) - Math.atan2(bind(i, 0), bind(i, 2)), (h - bind(i, 1) - 0.055 * bind(i, 2)) * 12); if (e < d) { d = e; b = i; } }
      out = Math.max(out, Math.hypot(p[0], p[2]) - Math.hypot(bind(b, 0), bind(b, 2)));
    }
    assert.ok(low.middle - low.thigh > 0.025, `the cloth between his thighs lies only ${((low.middle - low.thigh) * 1000).toFixed(0)} mm above their underside`); assert.ok(band > 20 && out < -0.002, `${(out * 1000).toFixed(1)} mm of cloth in front of the belt, ${band} points`);
  } finally { L0.position.set(own); }
});
