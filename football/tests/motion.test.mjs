// Motion: planted feet stay planted, nothing pops, actions are complete, and it is fast enough for fifty people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMotion, makeAnim, stepAnim, evalPose, poseWorld, calm } from '../src/anim/motion.js';
import { ACTIONS, findClip } from '../src/anim/actions.js';
import { B, N, makePose, makeWorldPose, fk, poseFromWorld } from '../src/anim/skeleton.js';
import { F } from '../src/anim/library.js';
import { makeEntity } from '../src/sim/player.js';
import { Rng } from '../src/core/rng.js';

await loadMotion(new URL('../assets/anim/motion.bin', import.meta.url).href);
const DT = 1 / 60, DEG = Math.PI / 180;
const PH = { height: 1.88, mass: 100, vmax: 9.5, tau: 1, alat: 8, brake: 8, turn: 9, reach: 2.5, jump: 0.8, radius: 0.28, scale: 1, bulk: 0.4 };
function man(o = {}) { const e = makeEntity(o.id ?? 3, 0, { pos: 'HB', ph: { ...PH, scale: o.scale ?? 1 }, rt: {}, height: 1.88, mass: 100 }); e.slot = o.slot || 'HB'; e.hasBall = !!o.hasBall; e.anim = makeAnim(e); return e; }
function advance(e) {
  e.stateT += DT; if (e.act) { e.act.t += DT; if (e.act.t >= e.act.dur) e.act = null; }
  e.p.x += e.v.x * DT; e.p.z += e.v.z * DT; stepAnim(e, DT);
}
const NAMES = ['throw', 'pumpfake', 'handoff', 'takeHandoff', 'pitch', 'catch', 'jumpCatch', 'diveCatch', 'swat', 'jukeL', 'jukeR', 'spinL', 'spinR', 'stiffarmL', 'stiffarmR', 'truck', 'hurdle', 'dive', 'slide', 'passSet', 'drive', 'cutblock', 'swimL', 'swimR', 'rip', 'bull', 'tackle', 'tackleDive', 'hitstick', 'stumble', 'getupFront', 'getupBack', 'kick', 'punt', 'hold', 'snap', 'fairCatch', 'celebrate', 'signalTD', 'signalFirst', 'signalIncomplete'];

test('every action of the contract exists and has a duration', () => {
  const out = {}; for (const n of NAMES) { assert.ok(ACTIONS[n]?.dur > 0, n); assert.ok(findClip({ name: n }, 4, out).clip, n); }
});

test('a planted foot stays where it is', (t) => {
  const W = makeWorldPose(), rows = [];
  for (const [label, dir] of [['ahead', 0], ['diagonal', 45], ['left', 90], ['right', -90], ['back', 180], ['back diagonal', 140]]) for (const v of dir > 80 || dir < 0 ? [0.5, 1, 2, 3.5, 5] : [0.5, 1, 2, 3, 4, 5, 6.5, 8, 9.5]) for (const scale of [0.95, 1.05]) {
    const e = man({ scale }), start = [null, null]; let worst = 0;
    e.v.x = Math.sin(dir * DEG) * v; e.v.z = Math.cos(dir * DEG) * v;
    for (let i = 0; i < 300; i++) {
      advance(e); poseWorld(e, W); if (i < 60) continue;
      for (let s = 0; s < 2; s++) {
        const o = (s ? B.toeR : B.toeL) * 3, down = e.anim.f[F.leg + s * F.legSize + 10] > 0.5;
        if (!down) { start[s] = null; continue; }
        if (!start[s]) start[s] = [W.p[o], W.p[o + 2]]; else worst = Math.max(worst, Math.hypot(W.p[o] - start[s][0], W.p[o + 2] - start[s][1]));
      }
    }
    rows.push([label, v, worst]); assert.ok(worst < 0.03, `${label} at ${v} m/s slides ${(worst * 100).toFixed(1)} cm`);
  }
  t.diagnostic(`worst slide ${(Math.max(...rows.map((r) => r[2])) * 100).toFixed(2)} cm in ${rows.length} cases`);
});

/** Largest change of any joint's local rotation, and of the hips in the world, between two poses. */
const angle = (a, b, o) => 2 * Math.acos(Math.min(1, Math.abs(a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3]))) / DEG;

// Nothing a man does with a joint is as fast as the knee of a kicker.
const KICKS = new Set(['kick', 'punt']);
test('no pops through random play', (t) => {
  const rng = new Rng(11), cur = makePose(), last = makePose(); let over = 0, total = 0, worst = 0, what = '';
  for (let g = 0; g < 60; g++) {
    const e = man({ id: g, slot: g % 5 ? 'HB' : 'QB', hasBall: g % 2 === 0 }), other = man({ id: 50 + g });
    e.stance = ['three', 'wr', 'back', 'qbGun', 'lb', 'two'][g % 6]; let vx = 0, vz = 0, reach = [0.2, 1.5, 0.4]; evalPose(e, last);
    for (let i = 0; i < 900; i++) {
      if (i === 40) e.stance = null;
      if (i > 40 && i % 35 === 0) { const v = rng.range(0, 9), h = rng.range(-3, 3); vx = Math.sin(h) * v; vz = Math.cos(h) * v; e.cmdYaw = rng.chance(0.6) ? h : rng.range(-3, 3); }
      const ax = vx - e.v.x, az = vz - e.v.z, l = Math.hypot(ax, az) || 1, m = Math.min(l, 9 * DT); e.v.x += ax / l * m; e.v.z += az / l * m;
      let dy = Math.atan2(Math.sin((e.cmdYaw || 0) - e.yaw), Math.cos((e.cmdYaw || 0) - e.yaw)); e.yaw += Math.max(-9 * DT, Math.min(9 * DT, dy));
      if (i > 60 && !e.act && rng.chance(0.02)) { const name = rng.pick(NAMES); e.act = { name, t: 0, dur: ACTIONS[name].dur }; }
      if (rng.chance(0.01)) e.hasBall = !e.hasBall;
      if (rng.chance(0.01)) { e.engaged = e.engaged ? null : { o: e, d: other }; } other.p.x = e.p.x + Math.sin(e.yaw) * 0.78; other.p.z = e.p.z + Math.cos(e.yaw) * 0.78;
      if (rng.chance(0.02)) { e.look.w = rng.next(); e.look.x = e.p.x + rng.range(-9, 9); e.look.z = e.p.z + rng.range(-9, 9); }
      if (rng.chance(0.02)) { e.hands.L.w = rng.chance(0.5) ? 1 : 0; reach = [rng.range(-0.3, 0.4), rng.range(0.8, 2.2), rng.range(0.2, 0.7)]; }
      { const c = Math.cos(e.yaw), s = Math.sin(e.yaw); e.hands.L.x = e.p.x + reach[0] * c + reach[2] * s; e.hands.L.y = reach[1]; e.hands.L.z = e.p.z + reach[2] * c - reach[0] * s; }
      advance(e); evalPose(e, cur);
      for (let b = 0; b < N; b++) { assert.ok(Number.isFinite(cur.q[b * 4])); const d = angle(cur.q, last.q, b * 4); total++; if (d > (KICKS.has(e.act?.name) ? 37 : 25)) { over++; if (d > worst) { worst = d; what = `bone ${b} in ${e.act?.name || 'run'} t ${e.act?.t.toFixed(2)} tick ${i} man ${g}`; } } }
      last.q.set(cur.q);
    }
  }
  t.diagnostic(`worst ${worst.toFixed(0)} degrees (${what}); ${over} of ${total} joint steps above 25`);
  assert.ok(over / total < 2e-5 && worst < 32, `${over} jumps`);
});

test('fk of the pose is the world pose', () => {
  const e = man(), p = makePose(), A = makeWorldPose(), C = makeWorldPose(); e.v.z = 6; for (let i = 0; i < 50; i++) advance(e);
  evalPose(e, p); fk(p, 1, A); poseWorld(e, C); for (let i = 0; i < N * 3; i++) assert.ok(Math.abs(A.p[i] - C.p[i]) < 2e-3);
});

test('the physical body hands over without a jump', (t) => {
  // He lies wherever physics dropped him: any heading, any twist, arms and legs anywhere, fingers limp.
  const rng = new Rng(3), last = makePose(), cur = makePose(), W = makeWorldPose(), was = makeWorldPose(), S = makeWorldPose(); let worst = 0;
  for (let g = 0; g < 40; g++) {
    const e = man(); e.v.z = 5; for (let i = 0; i < 40; i++) advance(e);
    evalPose(e, cur); for (let b = 0; b < N; b++) { for (let k = 0; k < 4; k++) cur.q[b * 4 + k] += rng.range(-0.35, 0.35); const l = Math.hypot(...cur.q.subarray(b * 4, b * 4 + 4)); for (let k = 0; k < 4; k++) cur.q[b * 4 + k] /= l; }
    cur.root[1] = 0.3; fk(cur, 1, W); e.v.z = 0; e.body = { W }; e.state = 'down'; for (let i = 0; i < 10; i++) advance(e);
    e.body = null; e.state = g % 2 ? 'getup' : 'down'; e.stateT = 0; last.q.set(cur.q); was.p.set(W.p); was.q.set(W.q);
    for (let i = 0; i < 150; i++) {
      advance(e); poseWorld(e, S); calm(e, was, S); poseFromWorld(S, cur); // as he is drawn
      assert.ok(Math.hypot(S.p[0] - was.p[0], S.p[1] - was.p[1], S.p[2] - was.p[2]) < 0.12);
      for (let b = 0; b < N; b++) worst = Math.max(worst, angle(cur.q, last.q, b * 4)); last.q.set(cur.q); was.p.set(S.p); was.q.set(S.q);
    }
  }
  t.diagnostic(`worst ${worst.toFixed(0)} degrees`); assert.ok(worst < 30);
});

test('fast enough for fifty people', (t) => {
  const men = Array.from({ length: 50 }, (_, i) => man({ id: i })), W = makeWorldPose(); men.forEach((e, i) => { e.v.z = i % 9; });
  for (let k = 0; k < 200; k++) for (const e of men) { advance(e); poseWorld(e, W); }
  let a = 0, b = 0; const now = () => process.cpuUsage().user; // time of the processor, not of the clock on the wall: other programs run beside this one
  for (let k = 0; k < 200; k++) { const t0 = now(); for (const e of men) advance(e); const t1 = now(); for (const e of men) poseWorld(e, W); a += t1 - t0; b += now() - t1; }
  t.diagnostic(`step ${(a / 1e4).toFixed(2)} us, pose ${(b / 1e4).toFixed(2)} us per man`); assert.ok(a / 1e4 < 40 && b / 1e4 < 60);
});
