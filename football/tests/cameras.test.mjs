// Where the camera stands. First the arithmetic (src/render/framing.js), then the cameras themselves over a stretch of real
// football: whatever happens, the user's own man is on the glass, and so is the man he has to look at.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Framing } from '../src/render/framing.js';
import { createView } from '../tools/eyes.mjs';
import { ringed } from '../src/app/paint.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
/** Where a point of the world lies on the glass of a camera at o, -1..1. */
function glass(o, x, y, z, yaw, pitch, t, aspect) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), dx = x - o.x, dy = y - o.y, dz = z - o.z, c = dx * sy * cp + dy * sp + dz * cy * cp;
  return { a: (dz * sy - dx * cy) / (c * t * aspect), b: (-dx * sy * sp + dy * cp - dz * cy * sp) / (c * t), c };
}
function dice(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

test('the solver: everybody lies in his window, and no closer place would do', () => {
  const F = new Framing(), rnd = dice(1); let outside = 0, slack = 0;
  for (let k = 0; k < 4000; k++) {
    const yaw = rnd() * 6.28, pitch = -0.1 - rnd() * 0.5, t = 0.2 + rnd() * 0.5, aspect = rnd() < 0.5 ? 0.46 : 2.16, men = []; F.clear();
    for (let i = 0, n = 1 + (rnd() * 5 | 0); i < n; i++) { const p = { x: rnd() * 20 - 10, z: rnd() * 20 - 10 }, w = [-0.9 + rnd() * 0.5, 0.4 + rnd() * 0.5, -0.9 + rnd() * 0.4, 0.2 + rnd() * 0.6]; men.push([p, w]); F.man(p, w); }
    const o = F.solve(yaw, pitch, t, aspect, 3, 1e4, { low: -1e9 }); let worst = -1e9;
    for (const [p, w] of men) for (const y of [0, 2]) { const g = glass(o, p.x, y, p.z, yaw, pitch, t, aspect); worst = Math.max(worst, w[0] - g.a, g.a - w[1], w[2] - g.b, g.b - w[3], g.c < 0.05 ? 9 : -9); }
    if (worst > 1e-6) outside++; if (o.d > 3.0001 && worst < -1e-6) slack++;
  }
  assert.equal(outside, 0); assert.equal(slack, 0);
});

test('the solver: when there is no room for all, the first ones stay and the rest is shared evenly', () => {
  const F = new Framing(), w = [-0.8, 0.8, -0.8, 0.8], me = { x: 0, z: 0 }; F.clear().man(me, w).man({ x: 9, z: 6 }, w).man({ x: -9, z: 6 }, w);
  const o = F.solve(0, -0.35, 0.5, 0.46, 5, 9, { keep: 2 }), a = glass(o, 0, 0, 0, 0, -0.35, 0.5, 0.46), l = glass(o, 9, 0, 6, 0, -0.35, 0.5, 0.46), r = glass(o, -9, 0, 6, 0, -0.35, 0.5, 0.46);
  assert.ok(!o.fits || near(o.d, 9)); assert.ok(near(o.d, 9), 'it goes back as far as it may'); assert.ok(Math.abs(a.a) < 0.8 && Math.abs(a.b) < 0.81, 'the first man is in the picture'); assert.ok(near(l.a, -r.a, 1e-3), 'the others are cut off alike');
  F.clear().man(me, w).man({ x: 7, z: 4 }, w); const p = F.solve(0, -0.35, 0.5, 0.46, 5, 9, { keep: 4, most: 60 }), q = glass(p, 7, 0, 4, 0, -0.35, 0.5, 0.46); assert.ok(p.d > 9 && Math.abs(q.a) < 0.801, 'for one of the first it goes further back');
});

test('over a stretch of football his own man never leaves the picture, upright and sideways', { timeout: 240000 }, () => {
  for (const size of ['390x844', '844x390']) {
    const T = {}; for (const user of [0, 1]) {
      const v = createView({ size, seed: 11 + user, user }), g = v.sim.game; let i = 0, plays = 0, was = '', since = 0, turned = 0;
      while (plays < 9 && i++ < 60 * 600) {
        const before = g.phase; v.step(); if (g.phase === 'live' && before !== 'live') plays++; if (g.phase !== 'live' && g.phase !== 'presnap' || v.sim.play.special) { since = 0; continue; }
        const key = `${v.app.userId}`; if (key !== was) { was = key; since = 0; } since++; if (i % 6 || since < 40) continue; // two thirds of a second to turn to another man
        const who = v.who(), t = T[v.app.hud.m.mode] ||= { n: 0, me: 0, ball: 0, balls: 0, tall: 0 }, me = who.me !== undefined ? v.see(who.me) : null; if (!me) continue; t.n++; if (me.on) t.me++; t.tall += me.h; if (who.ball !== undefined) { t.balls++; if (v.see(who.ball).on) t.ball++; }
      }
    }
    for (const [mode, t] of Object.entries(T)) { if (t.n < 20) continue; assert.ok(t.me / t.n > 0.985, `${size} ${mode}: his man on the picture ${(100 * t.me / t.n).toFixed(1)} %`); if (t.balls > 20) assert.ok(t.ball / t.balls > 0.93, `${size} ${mode}: the man with the ball ${(100 * t.ball / t.balls).toFixed(1)} %`); assert.ok(t.tall / t.n > (size[0] === '3' ? { offPre: 40, pass: 62 }[mode] || 80 : 58), `${size} ${mode}: his man is ${(t.tall / t.n).toFixed(0)} px tall`); }
  }
});

const upTo = (v, phase, most = 6000) => { let i = 0; const g = v.sim.game; while (!(g.phase === phase && g.phaseT > 0.05) && i++ < most) v.step(); assert.equal(g.phase, phase); };
// (The men were once five per cent of the picture high at the snap of a pass, because everybody had to be in it, and the lens dived when the ball came.)
test('before a pass he sees big men, the first one to throw to is in the picture, and nothing jumps at the snap', { timeout: 240000 }, () => {
  for (const [size, least] of [['848x988', 0.165], ['1920x1080', 0.22], ['390x844', 0.15], ['844x390', 0.22]]) {
    const v = createView({ size, seed: 5, user: 0, roam: false }), { sim } = v, g = sim.game; let small = 1, jump = 1, seen = 0, looks = 0; upTo(v, 'playcall');
    for (const [k, off] of ['slantflat', 'stick', 'smash', 'verts', 'flood', 'ycross'].entries()) {
      const H = () => v.see(sim.play.qb).h / v.app.height; let i = 0; g.choice = null; g.clock = 200; g.begin({ t: 0, next: 'scrimmage', spot: 30, line: 40, x: [-2.8, 0, 2.8][k % 3], down: 1, fresh: true }); upTo(v, 'playcall', 600);
      g.callPlay('O', off, k % 2 === 1); g.callPlay('D', ['c3sky', 'c2man', 'c4'][k % 3]); upTo(v, 'presnap', 900); let set = 0; while (g.phase === 'presnap' && i++ < 1200) { set = H(); v.step(); } assert.equal(g.phase, 'live', off);
      const first = sim.play.reads[0], at = H(); while (g.phase === 'live' && sim.play.t < 0.6) { v.step(); looks++; if (v.see(first).on) seen++; } const h = H(); small = Math.min(small, at); jump = Math.max(jump, h / set, set / h);
    }
    assert.ok(small > least, `${size}: the passer is ${(100 * small).toFixed(0)} % of the picture high at the snap`); assert.ok(jump < 1.35, `${size}: he is ${jump.toFixed(2)} times as large or small half a second after it`); assert.ok(seen / looks > 0.9, `${size}: his first man in the picture ${(100 * seen / looks).toFixed(0)} %`);
  }
});

test('nobody is taken out of the picture at the line before a run: the ring always has a man in it', { timeout: 240000 }, () => {
  for (const size of ['1920x1080', '844x390']) {
    const v = createView({ size, seed: 5, user: 0 }), { sim } = v, g = sim.game; upTo(v, 'playcall');
    for (const off of ['toss', 'split', 'powero', 'izr', 'dive']) {
      let i = 0, n = 0; g.choice = null; g.clock = 200; g.begin({ t: 0, next: 'scrimmage', spot: 35, line: 45, x: 0, down: 1, fresh: true }); upTo(v, 'playcall', 600); g.callPlay('O', off, false); g.callPlay('D', 'c3sky'); upTo(v, 'presnap', 900);
      while (i++ < 1200) { v.step(); if (g.phase !== 'presnap') break; if (g.phaseT < 0.4) continue; n++; const u = ringed(sim, v.app.userId), veil = v.app.director.veil; assert.ok(u >= 0 && veil[u] < 0.05, `${size} ${off}: nobody stands in the ring`); }
      assert.ok(n > 10, `${off} ${n}`);
    }
  }
});

test('nobody stands half there beside the man with the ball: in the picture, or out of it within a tenth of a second', { timeout: 240000 }, () => {
  for (const [size, seed] of [['848x988', 3], ['1920x1080', 5]]) {
    const v = createView({ size, seed, user: 0, sim: { settings: { user: 0, auto: true, quick: true, difficulty: 'pro' } } }), g = v.sim.game, calls = ['stretch', 'izr', 'powero', 'counter', 'toss'], run = new Int32Array(22); let i = 0, plays = 0, no = -1, take = false, longest = 0, moments = 0, struck = 0, glass = 0;
    while (plays < 9 && i++ < 60 * 400) {
      const before = g.phase; if (g.phase === 'playcall' && g.possession === 0 && !v.sim.play.special && g.playNo !== no) { no = g.playNo; g.callPlay('O', calls[no % calls.length], no % 2 === 0); } if (g.choice) g.choose((g.choice.options.find((x) => x.primary) || g.choice.options[0]).id);
      v.step(); const P = v.sim.play; if (g.phase === 'live' && before !== 'live') { take = P.offTeam === 0 && P.off?.kind === 'run'; if (take) plays++; } if (g.phase !== 'live' || !take) { run.fill(0); continue; }
      const c = v.sim.carrier(), veil = v.app.director.veil; moments++; for (let k = 0; k < 22; k++) { run[k] = veil[k] > 0.05 && veil[k] < 0.95 && v.sim.players[k].onField && v.see(k).on ? run[k] + 1 : 0; longest = Math.max(longest, run[k]); }
      if (c) for (const d of v.sim.defense()) if (d.onField && Math.hypot(d.p.x - c.p.x, d.p.z - c.p.z) < 0.8 && c.slot !== 'QB') { struck++; if (veil[d.id] > 0.05) glass++; }
    }
    assert.ok(plays >= 6 && moments > 900, `${size}: ${plays} plays`); assert.ok(longest <= 6, `${size}: somebody was half there for ${(longest / 60).toFixed(2)} s`); assert.ok(glass / struck < 0.05, `${size}: the man who hits him is missing in ${(100 * glass / struck).toFixed(1)} % of the pictures`);
  }
});

test('on defense somebody who only pushes forward still sees where the ball goes, and his man stands low in the picture', { timeout: 480000 }, () => {
  let n = 0, high = 0, away = 0, throws = 0, stuck = 0; for (const seed of [8, 1, 2]) { // (one play in which the ball goes over his man's head is seven per cent of 14 plays: it takes some more to judge by)
  const user = 1, v = createView({ size: '848x988', seed, user }), g = v.sim.game, S = v.sim.settings, H = v.app.height, W = v.app.width, o = {}, set = v.sim.setUser.bind(v.sim); let i = 0, plays = 0, flew = false;
  v.sim.setUser = (c) => set(v.sim.play.offTeam !== user && g.phase === 'live' ? { ...c, moveX: 0, moveY: 1, sprint: 0, actions: [] } : c);
  while (plays < 14 && i++ < 60 * 600) {
    S.auto = v.sim.play.offTeam === user || g.phase !== 'live' && g.phase !== 'presnap'; if (g.choice) g.choose((g.choice.options.find((x) => x.primary) || g.choice.options[0]).id);
    const before = g.phase; v.step(); const P = v.sim.play, b = v.sim.ball; if (P.offTeam === user || P.special) continue; if (g.phase === 'live' && before !== 'live') { plays++; flew = false; } if (g.phase !== 'live' || P.thrown?.away || i % 6) continue;
    const me = v.see(v.app.userId), e = v.sim.players[v.app.userId]; v.app.hud.project(b.p.x, b.p.y, b.p.z, o); n++; if (me.on && me.foot / H < 0.5) high++; if (!o.front || o.x < 0 || o.x > W || o.y < 0) away++;
    if (b.state === 'air' && b.kind === 'pass' && !flew) { flew = true; throws++; if (v.sim.defense().some((d) => d.state === 'up' && Math.hypot(d.p.x - b.target.x, d.p.z - b.target.z) < Math.hypot(e.p.x - b.target.x, e.p.z - b.target.z) - 9)) stuck++; }
  } }
  assert.ok(n > 600 && throws >= 15, `${n} ${throws}`); assert.ok(away / n < 0.10, `the ball is out of the picture ${(100 * away / n).toFixed(1)} % of the time`); assert.ok(high / n < 0.03, `his man stands in the upper half ${(100 * high / n).toFixed(1)} % of the time`); assert.ok(stuck <= 3, `${stuck} of ${throws} throws leave him with somebody far away`);
});
