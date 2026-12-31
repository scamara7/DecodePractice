// The man does what the thumb says: a finger on the glass, through the real input code, into a real play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGlass, El } from '../tools/play/glass.js';
import { scenario } from '../src/football/scenario.js';
import { moveLog, threat } from '../src/sim/timing.js';
import { defaultPads, rebind } from '../src/input/bindings.js';

const TICK = 1000 / 60, NONE = { moveX: 0, moveY: 0, sprint: 0, camYaw: 0, glass: true };
/** A play that is on, with fingers on it. mode(sim) says what the interface would show. */
function field(off, def, { level = 'pro', seed = 5 } = {}) {
  const G = createGlass(), sim = scenario({ seed, off, def, settings: { user: 0, auto: false, difficulty: level } }), seen = [];
  /** per: ticks to every picture. A slow machine asks the hands only once per picture. */
  const step = (n = 1, mode = 'pass', per = 1) => { for (let i = 0; i < n; i++) { if (i % per === 0) { G.wait(TICK * per); const c = G.input.poll(mode); c.team = 0; c.camYaw = 0; sim.setUser(c); } sim.step(); for (const e of sim.takeEvents()) seen.push({ ...e, at: sim.play.t }); } };
  return { G, sim, seen, step, badge(man) { const e = new El({ look: String(man.id) }, { x: 200, y: 300, r: 25 }); G.root.kids = [e]; return e; } };
}
/** One pass to the first man who has come out of his break. The finger stays so many ticks and pulls so far (px). */
function pass(ticks, pull = [0, 0], seed = 5) {
  const F = field('stick', 'c3sky', { seed }), { G, sim } = F; G.input.poll('offPre'); sim.game.snap(); F.step(75); const man = sim.players[sim.play.reads[0]], b = F.badge(man), qb = sim.players[sim.play.qb];
  G.touch('pointerdown', 7, 200, 300, b); F.step(); let arm = qb.act?.name === 'throw' ? 1 : 0; for (let i = 2; i <= ticks; i++) { if (pull[0] || pull[1]) G.touch('pointermove', 7, 200 + pull[0], 300 + pull[1]); F.step(); if (!arm && qb.act?.name === 'throw') arm = i; }
  G.touch('pointerup', 7, 200 + pull[0], 300 + pull[1]); F.step(40); const e = F.seen.find((x) => x.type === 'throw'); assert.ok(e, 'the ball is on its way'); return { arm, to: e.to, man, speed: e.speed, target: { ...sim.ball.target }, out: e.at };
}
test('a tap on a man throws to him: the arm goes back at once, held longer the ball is harder, pulled it leads him', () => {
  const tap = pass(4), hold = pass(34), lead = pass(10, [40, 0]);
  assert.equal(tap.to, tap.man.id); assert.ok(tap.arm > 0 && tap.arm <= 3, `the arm starts after ${tap.arm} ticks`);
  assert.ok(hold.speed > tap.speed + 2, `${tap.speed.toFixed(1)} m/s against ${hold.speed.toFixed(1)}`);
  const plain = pass(10); assert.ok(plain.target.x - lead.target.x > 0.5, `pulled to the right it goes further to the right: ${plain.target.x.toFixed(1)} ${lead.target.x.toFixed(1)}`); // right in the picture is -x on the field
});

test('twelve pictures a second: a tap between two of them still throws, a hold is still the hard ball', () => {
  const slow = (ms) => { const F = field('stick', 'c3sky'), { G, sim } = F; G.input.poll('offPre'); sim.game.snap(); F.step(75, 'pass', 5); const b = F.badge(sim.players[sim.play.reads[0]]), n = Math.floor(ms / TICK / 5) * 5; G.touch('pointerdown', 7, 200, 300, b); F.step(n, 'pass', 5); G.wait(ms - n * TICK); G.touch('pointerup', 7, 200, 300); F.step(60, 'pass', 5); return F.seen.find((x) => x.type === 'throw'); };
  const tap = slow(60), hold = slow(560); assert.ok(tap && hold); assert.ok(hold.speed > tap.speed + 2, `${tap.speed.toFixed(1)} m/s against ${hold.speed.toFixed(1)}`);
});

test('the right thumb: every way of the finger is its own move', () => {
  const G = createGlass(), go = (pts, last = 60) => { G.input.poll('run'); G.take('run'); G.wait(600); const before = []; G.touch('pointerdown', 3, ...pts[0]); for (const p of pts.slice(1)) { G.wait(TICK); G.touch('pointermove', 3, ...p); before.push(...G.take('run')); } G.wait(last); before.push(...G.take('run')); G.touch('pointerup', 3, ...pts.at(-1)); G.wait(20); const a = [...before, ...G.take('run')]; G.wait(200); return [...a, ...G.take('run')]; };
  const line = (dx, dy) => [0, 1, 2, 3].map((k) => [300 + dx * k * 12, 600 + dy * k * 12]);
  assert.deepEqual(go(line(-1, 0)), ['jukeL']); assert.deepEqual(go(line(1, 0)), ['jukeR']); assert.deepEqual(go(line(0, -1)), ['hurdle']); assert.deepEqual(go(line(0, 1)), ['lower']); assert.deepEqual(go([[300, 600], [338, 604]], 0), ['jukeR'], 'one move of the finger is all a slow machine sees');
  assert.deepEqual(go(Array.from({ length: 12 }, (_, k) => [300 + 26 * Math.sin(k * 0.6), 600 - 26 * Math.cos(k * 0.6)])), ['spin'], 'round and round');
  assert.deepEqual(go([[300, 600]], 40), ['skill'], 'a tap: he picks the move');
  assert.deepEqual(go([[300, 600]], 260), ['stiffarm'], 'a thumb that rests holds the arm out'); assert.deepEqual(go([[300, 600]], 180), ['stiffarm', 'skill'], 'a slow tap is still a tap');
  assert.deepEqual(go([[300, 600], [307, 600], [315, 601]], 0), ['jukeR'], 'a short flick is a swipe'); assert.deepEqual(go(Array.from({ length: 28 }, (_, k) => [300 + 36 * Math.sin(k * 0.2), 600 - 36 * (1 - Math.cos(k * 0.2))])), ['jukeR', 'spin'], 'a wide circle begins like a swipe and ends as a spin');
  assert.deepEqual(go([[300, 600], ...Array(16).fill([300, 600]), [312, 600], [326, 600]], 0), ['stiffarm', 'jukeR'], 'from rest he can still swipe');
  G.wait(600); for (const n of [4, 5]) { G.touch('pointerdown', n, 300, 600); G.wait(40); G.touch('pointerup', n, 300, 600); G.wait(60); } assert.deepEqual(G.take('run'), ['skill', 'spin'], 'two taps: the first is answered at once, with the second he turns out of it'); G.wait(300); assert.deepEqual(G.take('run'), []);
});

/** One runner, one man in front of him, nobody else: a move when he is so many seconds away. Did he get by? */
function duel(seed, move, at, { log = null } = {}) {
  const sim = scenario({ seed, off: 'duo', def: 'c3sky', settings: { user: 0, auto: false, difficulty: 'pro' } }), cmd = (c = {}) => { sim.setUser({ ...NONE, team: 0, ...c, actions: c.actions || [] }); sim.step(); }; sim.game.snap(); if (log) { sim.moveLog = log; log.bad = -9; }
  for (let k = 0; k < 400 && !(sim.carrier() && sim.carrier().slot !== 'QB'); k++) cmd(); const e = sim.carrier(), dir = sim.play.dir, D = sim.defense().filter((d) => /^(FS|SS|MLB|WLB|NB)/.test(d.slot)), d = D[seed % D.length], a = [0, 0.08, -0.08, 0.16, -0.16][(seed / D.length | 0) % 5];
  for (const p of sim.players) { p.engaged = null; p.lunge = null; p.act = null; p.mv = null; p.tackle = null; if (p !== e && p !== d) { p.onField = false; p.p.x = 80 + p.id * 3; } }
  e.ai.runner = true; e.p.x = 0; e.p.z = sim.play.losZ + 6 * dir; e.v.x = 0; e.v.z = 7.6 * dir; d.p.x = Math.sin(a) * 14; d.p.z = e.p.z + Math.cos(a) * 14 * dir; d.v.x = -Math.sin(a) * 4; d.v.z = -Math.cos(a) * 4 * dir; let asked = !move; const seen = [];
  for (let i = 0; i < 400; i++) { const t = threat(sim, e), go = !asked && t && t.t <= at; if (go) asked = true; cmd({ moveY: 1, sprint: 1, actions: go ? [move] : [] }); for (const x of sim.takeEvents()) seen.push(x); if (sim.game.phase !== 'live' || e.body) break; if ((e.p.z - d.p.z) * dir > 4) return { by: true, seen }; }
  return { by: false, seen };
}
const rate = (move, at) => { let n = 0; for (let s = 0; s < 25; s++) if (duel(100 + s, move, at).by) n++; return n / 25; };
test('a move has its moment: as he throws himself it beats him, too early it does not', () => {
  const none = rate(null), early = rate('jukeL', 0.9), right = rate('jukeL', 0.25);
  assert.ok(right > none + 0.25, `past him: ${right} with a cut at the right moment, ${none} without`); assert.ok(early < right - 0.25, `${early} too early`);
  assert.ok(duel(101, 'jukeL', 0.9).seen.some((x) => x.type === 'timing' && x.how === 'early')); const good = [100, 101, 102, 103].map((s) => duel(s, 'jukeL', 0.25).seen.find((x) => x.type === 'beat')).find(Boolean); assert.ok(good.runner && good.by >= 0 && good.on >= 0);
});
test('a juke goes to the side that was asked for, in the picture, whatever the stick does', () => {
  const run = (deg, move, stick = deg) => { const sim = scenario({ seed: 5, off: 'duo', def: 'c1', settings: { user: 0, auto: false, difficulty: 'pro' } }), cmd = (a, on = []) => { sim.setUser({ ...NONE, team: 0, moveX: Math.sin(a), moveY: Math.cos(a), sprint: 1, actions: on }); sim.step(); }; sim.game.snap();
    for (let k = 0; k < 400 && !(sim.carrier() && sim.carrier().slot !== 'QB'); k++) cmd(0); const e = sim.carrier(); for (const p of sim.players) if (p !== e) { p.onField = false; p.p.x = 80 + p.id * 3; } e.engaged = e.mv = null; e.p.x = e.p.z = 0; for (let k = 0; k < 50; k++) cmd(deg / 57.3); const x = e.p.x, z = e.p.z; let first = 0; for (let k = 0; k < 20; k++) { cmd(stick / 57.3, k ? [] : move ? [move] : []); if (k === 4) first = x - e.p.x; } return [x - e.p.x, e.p.z - z, first]; }; // (the camera looks along +z: its right is -x)
  for (const [move, s] of [['jukeL', -1], ['jukeR', 1]]) { const on = run(0, null), a = run(0, move); assert.ok((a[0] - on[0]) * s > 1, `${move}: ${(a[0] * s).toFixed(2)} m aside after 20 ticks`); assert.ok(a[2] * s > 0.05, `after 5 ticks ${a[2].toFixed(2)}`); for (const deg of [30, -30]) assert.ok((run(deg, move)[0] - run(deg, null)[0]) * s > (deg * s < 0 ? 1 : 0.05), `${move} at ${deg} degrees`); }
});
test('a hurdle goes over the man who has gone low, and never hangs in the air before one who stands', () => {
  assert.ok(rate('hurdle', 0.3) > 0.6, 'over him'); const how = Array.from({ length: 15 }, (_, k) => duel(100 + k, 'hurdle', 0.1)); assert.ok(how.every((r) => !r.by && r.seen.some((x) => x.type === 'hit')), 'too late, and he is hit out of the air');
});
test('the same move three times in a row is read', () => {
  const log = moveLog(), how = [0, 1, 2].map((s) => { const e = duel(100 + s, 'jukeL', 0.25, { log }).seen.find((x) => x.type === 'timing' || x.type === 'beat'); return e?.how || e?.type; });
  assert.equal(how[2], 'read'); assert.ok(!how.slice(0, 2).includes('read')); duel(104, 'spin', 0.25, { log }); assert.notEqual(duel(105, 'jukeL', 0.25, { log }).seen.find((x) => x.type === 'timing')?.how, 'read', 'something else in between, and he has to guess again');
});
/** The other side of the ball: one tackler under the thumb, one runner of the computer. Did the runner get by? */
function stop(seed, how, at) {
  const sim = scenario({ seed, off: 'duo', def: 'c3sky', settings: { user: 1, auto: false, difficulty: 'pro' } }), cmd = (c = {}) => { sim.setUser({ ...NONE, team: 1, ...c, actions: c.actions || [] }); sim.step(); }; sim.game.snap();
  for (let k = 0; k < 400 && !(sim.carrier() && sim.carrier().slot !== 'QB'); k++) cmd(); const e = sim.carrier(), dir = sim.play.dir, D = sim.defense().filter((d) => /^(FS|SS|CB|MLB|WLB|OLB|NB)/.test(d.slot)), d = D[seed % D.length], a = [0, 0.08, -0.08, 0.16, -0.16, 0.3, -0.3][(seed / D.length | 0) % 7];
  for (const p of sim.players) { p.engaged = null; p.lunge = null; p.act = null; p.mv = null; p.tackle = null; if (p !== e && p !== d) { p.onField = false; p.p.x = 80 + p.id * 3; } } sim.play.userDef = d.id; sim.takeEvents();
  e.ai.runner = true; e.p.x = 0; e.p.z = sim.play.losZ + 6 * dir; e.v.x = 0; e.v.z = 7.6 * dir; d.p.x = Math.sin(a) * 14; d.p.z = e.p.z + Math.cos(a) * 14 * dir; d.v.x = -Math.sin(a) * 4; d.v.z = -Math.cos(a) * 4 * dir; let asked = !how; const seen = [];
  for (let i = 0; i < 480; i++) {
    const x = e.p.x - d.p.x, z = e.p.z - d.p.z, l = Math.hypot(x, z) || 1, near = -((e.v.x - d.v.x) * x + (e.v.z - d.v.z) * z) / l, go = !asked && near > 1 && (l - 0.62) / near <= at; if (go) asked = true;
    cmd({ chase: true, actions: go ? [how] : [] }); for (const v of sim.takeEvents()) seen.push(v); if (sim.game.phase !== 'live') return { by: false, seen }; if ((e.p.z - d.p.z) * dir > 5) return { by: true, seen };
  }
  return { by: false, seen };
}
test('the big hit: at the right moment he goes down there and then, from too far away he is sidestepped', () => {
  const past = (how, at) => { let n = 0; for (let s = 0; s < 49; s++) if (stop(100 + s, how, at).by) n++; return n / 49; }, held = past(null, 0), right = past('hitstick', 0.2), early = past('hitstick', 0.55);
  assert.ok(right <= held, `past him: ${right.toFixed(2)} after a hit at the right moment, ${held.toFixed(2)} with the button held`); assert.ok(early > right + 0.15, `${early.toFixed(2)} after one that came too early, ${right.toFixed(2)} at the right moment`);
  const J = (how) => { let j = 0; for (let s = 0; s < 21; s++) j += Math.max(0, ...stop(100 + s, how, 0.2).seen.filter((x) => x.type === 'hit').map((x) => x.impulse)); return j; }; assert.ok(J('hitstick') > 1.15 * J(null), 'and it is the harder hit');
  assert.ok([100, 101, 102, 103, 104, 105, 106].some((s) => stop(s, 'hitstick', 0.55).seen.some((x) => x.type === 'timing' && x.how === 'early')), 'he is told why');
});
/** A whole play on defense with the tackle key held down and nothing else. Who was his when the runner went down? */
function hunt(off, def, seed, { chase = true } = {}) {
  const sim = scenario({ seed, off, def, settings: { user: 1, auto: false, difficulty: 'pro' } }), first = sim.play.userDef, seen = []; sim.game.snap(); let near = 0;
  for (let i = 0; i < 900 && sim.game.phase === 'live'; i++) {
    if (i === 90) { const me = sim.players[first], q = sim.slot('QB'); near = Math.hypot(me.p.x - q.p.x, me.p.z - q.p.z); }
    sim.setUser({ ...NONE, team: 1, chase }); sim.step(); for (const e of sim.takeEvents()) seen.push({ ...e, his: sim.play.userDef });
  }
  return { near, seen, tackle: seen.find((e) => e.type === 'tackle') };
}
test('held down, the tackle key goes after the ball, and nobody is taken away from the thumb while he has the runner', () => {
  const pass = hunt('drive', 'c3sky', 3), zone = hunt('drive', 'c3sky', 3, { chase: false }); assert.ok(pass.near < zone.near - 4, `after a second and a half he is ${pass.near.toFixed(1)} m from the passer, left alone ${zone.near.toFixed(1)}`);
  let made = 0, all = 0; for (let s = 0; s < 28; s++) { const t = hunt(['duo', 'izr'][s % 2], ['c3sky', 'c1'][s >> 1 & 1], 20 + s).tackle; if (!t) continue; all++; if (t.by === t.his) made++; }
  assert.ok(made / all > 0.4, `his own man made ${made} of ${all} tackles`);
});
test('a man he points at is his: before the snap on defense, and while somebody runs with the ball', () => {
  const sim = scenario({ seed: 4, off: 'duo', def: 'c1', settings: { user: 1, auto: false, difficulty: 'pro' } }), one = sim.defense().find((d) => d.id !== sim.play.userDef), say = (a) => { sim.setUser({ ...NONE, team: 1, actions: a }); sim.step(); };
  say([{ take: one.id }]); assert.equal(sim.play.userDef, one.id); sim.game.snap(); for (let i = 0; i < 90; i++) say([]); const two = sim.defense().find((d) => d.id !== sim.play.userDef && d.state === 'up' && !d.body); say([{ take: two.id }]); assert.equal(sim.play.userDef, two.id);
  const his = sim.offense()[3]; say([{ take: his.id }]); assert.notEqual(sim.play.userDef, his.id, 'not one of the others');
});

test('on the first level the runner helps himself with his shoulder or his arm, on the others and for whoever makes his own moves he does not', () => {
  const did = (level, own) => { const L = new Set(); for (let seed = 6; seed < 10; seed++) { const sim = scenario({ seed, off: 'izr', def: 'c1', settings: { user: 0, auto: false, difficulty: level } }); sim.game.snap(); for (let i = 0; i < 200 && sim.game.phase === 'live'; i++) { const c = sim.carrier(), runs = !!c?.ai.runner; sim.setUser({ ...NONE, team: 0, moveY: runs ? 1 : 0, sprint: 1, actions: own && runs ? [own] : [] }); sim.step(); if (c?.mv) L.add(c.mv.name); } } return [...L]; };
  const his = ['truck', 'stiffarm'], got = did('rookie'); assert.ok(got.length && got.every((x) => his.includes(x)), `${got}`); assert.deepEqual(did('pro'), []); assert.ok(!did('rookie', 'jukeL').some((x) => his.includes(x)));
});

test('on the first level the others see everything later, and run and hit as always; on Pro, for the computer alone and for his own men nothing is changed', () => {
  const men = (level, more) => { const sim = scenario({ seed: 6, off: 'stick', def: 'c3sky', settings: { user: 0, auto: false, difficulty: level, ...more } }); return { sim, his: sim.offense(), theirs: sim.defense() }; }, seen = (L, k) => L.reduce((a, e) => a + e.rt[k] - e.entry.rt[k], 0) / L.length;
  const one = men('rookie'); assert.ok(seen(one.theirs, 'awareness') < -25 && seen(one.theirs, 'zoneCover') < -20, `${seen(one.theirs, 'awareness')}`); for (const k of ['speed', 'accel', 'hitPower', 'tackle']) assert.equal(seen(one.theirs, k), 0, k); assert.equal(seen(one.his, 'awareness'), 0);
  assert.equal(seen(men('pro').theirs, 'awareness'), 0); assert.equal(seen(men('rookie', { user: null }).theirs, 'awareness'), 0);
  one.sim.settings.difficulty = 'pro'; scenario({ off: 'stick', def: 'c3sky', sim: one.sim }); assert.equal(seen(one.sim.defense(), 'awareness'), 0, 'and it lets go in the middle of a game');
});

/** A desk: 848 x 988, a mouse and keys. way: where the pointer is as seen from the man, beyond and under: what lies below it. */
function desk(pads = []) {
  const G = createGlass({ w: 848, h: 988, pads }), at = { way: null, out: false, who: null }; G.input.field = { toward: (x, y, out) => (at.way ? Object.assign(out, at.way) : null), beyond: () => at.out, under: () => at.who }; return Object.assign(G, { at });
}
const ended = (x) => x === 'chargeEnd' || !!x.chargeEnd;
test('the mouse alone: a click is the snap, the throw, the move and the tackle, and the pointer leads', () => {
  const G = desk(), one = new El({ look: '7', man: '1' }, { x: 200, y: 300, r: 25 }), click = (x, y, b = 0, on) => { G.mouse('pointerdown', x, y, b, on); G.wait(80); G.mouse('pointerup', x, y, b); }, grass = () => G.heard.filter(([n, p]) => n === 'ui' && p.name === 'grass').length; G.root.kids = [one];
  G.take('offPre'); G.wait(100); click(500, 700); assert.equal(grass(), 0, 'the second half of the click on the card'); G.wait(400); G.take('offPre'); click(210, 340); assert.equal(grass(), 0); assert.deepEqual(G.take('offPre'), [{ look: 7 }], 'a man is meant'); click(200, 250); assert.equal(grass(), 1, 'above his badge: the snap'); click(500, 700); assert.equal(grass(), 2);
  G.take('pass'); click(200, 300, 0, one); const a = G.take('pass'); assert.equal(a[0].chargeTo, 7); assert.ok(a.some(ended), 'and off it goes'); G.at.out = true; click(20, 500); assert.deepEqual(G.take('pass'), ['throwAway']); G.at.out = false;
  G.take('run'); G.at.way = { x: 0.6, y: 0.8, far: 8, right: 0.6 }; G.mouse('pointermove', 500, 500); G.mouse('pointermove', 540, 460); let c = G.input.poll('run'); assert.ok(Math.abs(c.moveX - 0.6) < 0.01 && c.sprint === 1, 'he runs to the pointer'); c.actions = []; click(540, 460); assert.deepEqual(G.take('run'), [{ jukeR: true }], 'to the side of his way it is on');
  G.key('keydown', 'KeyW'); G.key('keyup', 'KeyW'); c = G.input.poll('run'); assert.equal(c.moveX, 0, 'whoever steers with keys is not led by the pointer'); c.actions = [];
  G.take('def'); G.at.who = 'ball'; G.mouse('pointerdown', 400, 400); assert.equal(G.input.poll('def').chase, true, 'held on the ball he goes after it'); G.mouse('pointerup', 400, 400); G.take('def'); click(400, 400, 2); assert.ok(G.take('def').includes('hitstick')); G.at.who = 5; G.wait(400); G.take('def'); click(300, 300); assert.deepEqual(G.take('def'), [{ take: 5 }]);
});
test('a pad\'s buttons can be changed: whoever had the button takes the old one, and the sprint, the sticks and Start stay', () => {
  const pads = defaultPads(), a = rebind(pads, 'spin', 'Y'); assert.equal(a.spin, 'Y'); assert.equal(a.hurdle, 'B', 'the hurdle gets what the spin had'); assert.equal(a.catchHigh, 'Y', 'another moment is not touched'); assert.equal(pads.spin, 'B');
  for (const [id, btn] of [['spin', 'START'], ['truck', 'RT'], ['jukeL', 'A'], ['sprint', 'A']]) assert.equal(rebind(pads, id, btn), pads, `${id} on ${btn}`);
});
test('a page that may not look at the controllers plays on with keys', () => {
  const G = createGlass({ pads: null }); G.fire(G.win, 'gamepadconnected'); G.frame(); G.input.poll('offPre'); G.key('keydown', 'Space'); assert.deepEqual(G.take('offPre'), ['snap']);
});
test('two controllers: the one he presses is his, a thing that only calls itself one is nobody\'s, and one that is listed twice does nothing twice', () => {
  const make = (id, axes = [0, 0, 0, 0]) => ({ connected: true, id, axes, buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }), press = (p, b, on) => { p.buttons[b].value = +on; p.buttons[b].pressed = on; };
  const odd = make('HID device', [-1, -1, 1, 0]), his = make('Xbox 360 Controller'), G = desk([odd, his]);
  G.input.poll('run'); G.frame(); G.wait(1000); G.input.poll('run'); press(his, 0, true); let c = G.input.poll('run'); assert.ok(!c.moveX && !c.moveY, 'what lies there bent steers nobody'); assert.deepEqual(c.actions, ['stiffarm']); c.actions = []; press(his, 0, false); his.axes[1] = -1; c = G.input.poll('run'); assert.ok(c.moveY > 0.99 && !c.moveX, 'his own stick does');
  const one = make('DualSense Wireless Controller'), two = make('Xbox 360 Controller'), H = desk([one, two]); H.frame(); one.axes[1] = two.axes[1] = -1; H.wait(1000); H.input.poll('run'); one.axes[1] = two.axes[1] = 0; H.input.poll('run'); one.axes[1] = two.axes[1] = -1; let n = 0;
  for (let i = 0; i < 6; i++) { H.wait(i % 2 ? 100 : 1500); const [a, b] = i % 3 ? [one, two] : [two, one]; press(a, 1, true); n += H.take('run').length; press(b, 1, true); H.wait(16); n += H.take('run').length; press(a, 1, false); press(b, 1, false); c = H.input.poll('run'); assert.ok(c.moveY > 0.99, 'and he runs on'); n += c.actions.length; c.actions = []; } assert.equal(n, 6);
});
test('what he holds since before the cards or a pause counts again: a key by its repeat, a thumb as soon as it moves', () => {
  const G = desk(), cards = (X) => { X.bus.emit('menu', { open: true }); X.bus.emit('menu', { open: false }); return X.input.poll('run').moveY; }; G.input.poll('run'); G.key('keydown', 'KeyW'); assert.equal(cards(G), 0); G.key('keydown', 'KeyW', { repeat: true }); assert.ok(G.input.poll('run').moveY > 0.9); G.key('keydown', 'Space', { repeat: true }); assert.deepEqual(G.take('run'), [], 'a move does not');
  const P = createGlass(), on = (y) => P.fire(P.win, 'pointermove', { pointerId: 1, clientX: 90, clientY: y, pointerType: 'touch', buttons: 1 }); P.input.poll('run'); P.touch('pointerdown', 1, 90, 700); on(640); assert.ok(P.input.poll('run').moveY > 0.9); assert.equal(cards(P), 0); on(638); on(590); assert.ok(P.input.poll('run').moveY > 0.9);
});
test('keys that go to another window: the play waits for him, the huddle does not mind', () => {
  const G = desk(), paused = () => G.heard.filter(([n]) => n === 'pause').length; G.input.poll('offPre'); G.key('keydown', 'KeyW'); G.fire(G.win, 'blur'); assert.equal(paused(), 0);
  G.input.poll('run'); G.key('keydown', 'KeyW'); assert.ok(G.input.poll('run').moveY > 0); G.fire(G.win, 'blur'); assert.equal(paused(), 1); assert.equal(G.input.poll('run').moveY, 0, 'and he does not run on by himself');
});
test('a controller: the stick at its edge is a sprint, and one that drops out in the middle of a play lets everything go', () => {
  const pad = { connected: true, id: 'Xbox Wireless Controller', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }, pads = [pad], G = desk(pads); G.root.kids = [new El({ look: '7', man: '1' }, { x: 200, y: 300, r: 25 })]; G.frame();
  pad.axes[1] = -1; let c = G.input.poll('run'); assert.ok(c.moveY > 0.99 && c.sprint === 1); assert.ok(G.heard.some(([n, p]) => n === 'device' && p.kind === 'pad' && p.brand === 'xbox'), 'his buttons have their own names'); pad.axes[1] = -0.6; c = G.input.poll('run'); assert.ok(c.moveY < 0.8 && !c.sprint, 'eased, he waits for his blocks'); pad.buttons[7].value = 1; assert.equal(G.input.poll('run').sprint, 1); pad.buttons[7].value = 0; pad.axes[1] = -0.1; c = G.input.poll('run'); assert.ok(!c.moveX && !c.moveY, 'a worn stick does not drift');
  G.take('pass'); pad.axes[1] = -1; pad.buttons[2].value = 1; assert.equal(G.take('pass')[0].chargeTo, 7, 'X is his'); pads.length = 0; c = G.input.poll('pass'); assert.ok(!c.moveX && !c.moveY && !c.sprint); assert.ok(!c.actions.some(ended), 'the ball stays in his hand'); assert.ok(G.heard.some(([n, p]) => n === 'pad' && !p.on && p.mine)); c.actions = [];
  pad.buttons[2].value = 0; pad.id = 'DualSense Wireless Controller (Vendor: 054c)'; pads.push(pad); G.fire(G.win, 'gamepadconnected'); G.frame(); G.input.poll('run'); assert.ok(G.heard.some(([n, p]) => n === 'pad' && p.on && p.brand === 'ps')); assert.equal(G.input.poll('run').sprint, 1);
});
