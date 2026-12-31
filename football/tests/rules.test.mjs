// The rule book from a table, the penalties, the kicks and the coach who manages the clock.  node --test tests/rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { settle, overtimeDecided } from '../src/football/rules.js';
import { enforce, bestChoice } from '../src/football/penalties.js';
import { Sim } from '../src/sim/sim.js';
import { setKick } from '../src/football/special.js';
import { endgame, pace, stops, fourth } from '../src/football/decide.js';
import { deadFoul, flag } from '../src/football/flags.js';
import { YD, FIELD } from '../src/core/units.js';
import { throwBall } from '../src/sim/play-ball.js';
import { scenario } from '../src/football/scenario.js';

const S = (o) => ({ kind: 'scrimmage', down: 1, spot: 40, line: 50, ...o });
const is = (n, o) => { for (const k in o) assert.deepEqual(n[k], o[k], `${k}: ${JSON.stringify(n)}`); };

test('downs, first downs, turnover on downs', () => {
  is(settle(S(), { why: 'down', a: 44, poss: 'A' }), { team: 'A', down: 2, spot: 44, line: 50 });
  is(settle(S({ down: 3 }), { why: 'down', a: 50, poss: 'A' }), { team: 'A', down: 1, spot: 50, line: 60, first: true });
  is(settle(S({ down: 4 }), { why: 'down', a: 49, poss: 'A' }), { team: 'B', down: 1, spot: 51 });
  is(settle(S({ down: 2 }), { why: 'incomplete', a: 40, poss: null }), { team: 'A', down: 3, spot: 40, clock: 'snap' });
});
test('scores', () => {
  is(settle(S(), { why: 'down', a: 100, poss: 'A' }), { next: 'try', points: [6, 0] });
  is(settle(S(), { why: 'down', a: 0, poss: 'B', changed: true, how: 'INT' }), { next: 'try', points: [0, 6] });
  is(settle(S({ spot: 2 }), { why: 'down', a: -1, poss: 'A' }), { next: 'safetykick', points: [0, 2], team: 'A' });
  is(settle(S({ kind: 'fieldgoal', down: 4, from: 32 }), { why: 'good', a: 100, poss: null }), { next: 'kickoff', points: [3, 0] });
  is(settle({ kind: 'try', down: 0, spot: 85, line: 100 }, { why: 'good', a: 100, poss: null }), { next: 'kickoff', points: [1, 0] });
  is(settle({ kind: 'try', down: 0, spot: 98, line: 100 }, { why: 'down', a: 100, poss: 'A' }), { next: 'kickoff', points: [2, 0] });
});
test('kicks: spots after touchbacks, misses and kicks that go out', () => {
  const K = { kind: 'kickoff', down: 0, spot: 35, line: 45 };
  is(settle(K, { why: 'touchback', a: 101, poss: null, landed: 'end' }), { team: 'B', spot: 35, down: 1 });
  is(settle(K, { why: 'touchback', a: 101, poss: null, landed: 'zone' }), { team: 'B', spot: 20 });
  is(settle(K, { why: 'out', a: 90, poss: null, landed: 'zone' }), { team: 'B', spot: 40 });
  is(settle(K, { why: 'down', a: 72, poss: 'B', changed: true, landed: 'zone' }), { team: 'B', spot: 28 });
  is(settle(S({ kind: 'punt', down: 4 }), { why: 'touchback', a: 101, poss: null, last: 'A' }), { team: 'B', spot: 20 });
  is(settle(S({ kind: 'fieldgoal', down: 4, spot: 60, from: 52.5 }), { why: 'miss', a: 103, poss: null }), { team: 'B', spot: 47.5 });
  is(settle(S({ kind: 'fieldgoal', down: 4, spot: 90, from: 82.5 }), { why: 'miss', a: 103, poss: null }), { team: 'B', spot: 20 });
});
test('a blocked kick: the kickers may pick it up, but they still need the line to gain; a muff beyond the line is a new series', () => {
  const K = S({ kind: 'fieldgoal', down: 4, spot: 71, line: 75, from: 63.5 });
  is(settle(K, { why: 'down', a: 66, poss: 'A', blocked: true }), { team: 'B', spot: 34, down: 1, turnover: 'BLOCK' });
  is(settle(K, { why: 'down', a: 78, poss: 'A', blocked: true }), { team: 'A', spot: 78, down: 1, first: true });
  is(settle({ ...K, down: 3 }, { why: 'down', a: 66, poss: 'A', blocked: true }), { team: 'A', spot: 66, down: 4 });
  is(settle(K, { why: 'down', a: 60, poss: 'B', blocked: true, changed: true }), { team: 'B', spot: 40, turnover: 'BLOCK' });
  is(settle(K, { why: 'rest', a: 58, poss: null, blocked: true }), { team: 'B', spot: 42, turnover: 'BLOCK' });
  is(settle(S({ kind: 'punt', down: 4 }), { why: 'down', a: 82, poss: 'A', touched: true }), { team: 'A', spot: 82, first: true, turnover: 'MUFF' });
});
test('overtime: both teams get the ball once, a safety on the first possession ends it', () => {
  assert.equal(overtimeDecided([7, 0], [true, false]), false);
  assert.equal(overtimeDecided([7, 0], [true, true]), true);
  assert.equal(overtimeDecided([3, 3], [true, true]), false);
});
test('penalties: yards, half the distance, first downs, the spot of interference', () => {
  const inc = { why: 'incomplete', a: 40, poss: null }, pick = (s, f, p, id = 'accept') => enforce(s, f, p).find((o) => o.id === id)?.n;
  is(pick(S({ down: 3 }), inc, { foul: 'holding', by: 'A', a: 36, when: 'snap' }), { down: 3, spot: 30, line: 50 });
  is(pick(S({ down: 1, spot: 8, line: 18 }), inc, { foul: 'holding', by: 'A', a: 6, when: 'snap' }), { down: 1, spot: 4 });
  is(pick(S({ down: 3 }), inc, { foul: 'defHolding', by: 'B', a: 50, when: 'snap' }), { down: 1, spot: 45, first: true });
  is(pick(S({ down: 3 }), inc, { foul: 'offside', by: 'B', a: 40, when: 'snap' }), { down: 3, spot: 45, line: 50 });
  is(pick(S({ down: 2 }), inc, { foul: 'dpi', by: 'B', a: 71, when: 'pass' }), { down: 1, spot: 71, first: true });
  is(pick(S({ down: 2 }), inc, { foul: 'dpi', by: 'B', a: 104, when: 'pass' }), { down: 1, spot: 99, first: true });
  is(pick(S({ down: 1, spot: 98, line: 100 }), inc, { foul: 'offside', by: 'B', a: 98, when: 'snap' }), { spot: 99 });
  is(pick(S({ down: 2 }), null, { foul: 'falseStart', by: 'A', a: 40, when: 'dead' }), { down: 2, spot: 35, line: 50 });
  // offense scores while the defense is offside: nobody gives that back
  const td = enforce(S(), { why: 'down', a: 100, poss: 'A' }, { foul: 'offside', by: 'B', a: 40, when: 'snap' }); assert.equal(bestChoice(td, 'B').n.score, 'TD');
  const held = enforce(S(), { why: 'down', a: 100, poss: 'A' }, { foul: 'holding', by: 'A', a: 42, when: 'snap' }); assert.equal(bestChoice(held, 'A').id, 'accept');
});

const game = (o = {}) => { const s = new Sim({ seed: 9, settings: { fast: true, quarterLen: 900, auto: true, ...o } }), g = s.game; s.step(); g.choice = null; g.trying = null; g.quarter = 4; g.warned = { 2: true, 4: true }; g.timeouts = [0, 0]; g.possession = 0; g.down = 1; g.clockRunning = true; g.openDrive(50); return g; };
const at = (g, spot, toGo = 10) => { g.los = g.dir * (spot - 50) * YD; g.first = g.los + g.dir * toGo * YD; };
test('the clock: knee, spike, field goal on third down, pace and timeouts', () => {
  const g = game(); at(g, 50); g.score = [21, 17]; g.clock = 100; assert.equal(endgame(g), 'kneel'); g.timeouts = [0, 3]; assert.equal(endgame(g), null); assert.equal(stops(g), 1); assert.equal(pace(g), 'milk');
  g.score = [17, 21]; g.timeouts = [0, 0]; g.clock = 25; assert.equal(endgame(g), 'spike'); assert.equal(pace(g), 'hurry'); g.timeouts = [2, 0]; assert.equal(stops(g), 0);
  g.score = [17, 18]; g.down = 3; at(g, 72); g.clock = 7; assert.equal(endgame(g), 'fg'); g.score = [10, 18]; assert.notEqual(endgame(g), 'fg');
  g.score = [10, 18]; g.clock = 100; g.down = 4; at(g, 45, 9); assert.equal(fourth(g), 'go');
});
test('a false start costs five yards and no down; the half cannot end on a defensive foul', () => {
  const g = game(); at(g, 40); g.clock = 500; g.down = 2; g.up = null; g.playCall(); let i = 0; while (g.phase !== 'presnap' && i++ < 200) g.sim.step(); const los = g.los; deadFoul(g, 'falseStart', 0); assert.equal(g.phase, 'dead'); assert.equal(g.up.down, 2); assert.ok(Math.abs(g.up.spot - 35) < 0.01, `${g.up.spot} ${los}`); assert.equal(g.box.team[0].penalties, 1);
});
test('every kind of kick ends with a ruling and never leaves a man or the ball outside the numbers', () => {
  for (const [kind, spot] of [['kickoff', 35], ['onside', 35], ['safetykick', 20], ['punt', 30], ['punt', 55], ['fieldgoal', 72], ['fieldgoal', 50], ['pat', 85]]) for (let seed = 1; seed <= 3; seed++) {
    const s = new Sim({ seed, settings: { fast: true, quarterLen: 900, auto: true } }), g = s.game; g.possession = 0; g.attack = 1; g.quarter = 1; g.choice = null; g.trying = kind === 'pat' ? 0 : null; g.los = (spot - 50) * YD; g.down = 4; g.first = Math.min(FIELD.GOAL_Z, g.los + 6 * YD); g.openDrive(30); setKick(g, kind); g.snap(); let i = 0;
    while (g.phase !== 'dead' && i++ < 1800) { s.step(); s.takeEvents(); if (i % 20 === 0) for (const e of s.players) assert.ok(Number.isFinite(e.p.x + e.p.z) && Math.abs(e.p.x) < 40 && Math.abs(e.p.z) < 75, `${kind} ${seed}`); }
    assert.equal(g.phase, 'dead', `${kind} ${seed} never ended`); assert.ok(g.up && g.result?.kick?.title, `${kind} ${seed}`);
  }
});
test('his long field goal takes no longer than a short one: the power is set before the snap, and it gets away', () => {
  let blocked = 0, good = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const s = new Sim({ seed, settings: { quarterLen: 900, user: 0, auto: false } }), g = s.game, thumb = (...actions) => { s.setUser({ moveX: 0, moveY: 0, sprint: 0, camYaw: 0, actions }); s.step(); }; g.blind = true; g.choice = null; g.quarter = 1; g.possession = 0; g.attack = 1; g.trying = null; g.ballX = 0; g.down = 4; g.openDrive(62); at(g, 62, 6); setKick(g, 'fieldgoal');
    for (let i = 0; i < 30; i++) thumb(); const sp = s.play.special; assert.equal(sp.step, 'aim'); thumb('kick'); assert.equal(g.phase, 'presnap'); assert.equal(sp.step, 'power'); let i = 0; while (sp.power < 0.95 && i++ < 100) thumb(); thumb('kick'); i = 0; while (g.phase === 'presnap' && i++ < 60) thumb();
    if (g.phase !== 'live') continue; assert.ok(sp.power > 0.9 && sp.contactAt < 1.35, `${sp.power} ${sp.contactAt}`); let done = false; while (g.phase === 'live' && i++ < 900) { const now = !done && s.play.t > sp.setAt + 0.46 * sp.sweep; if (now) done = true; thumb(...(now ? ['kick'] : [])); for (const e of s.takeEvents()) { if (e.type === 'blocked') blocked++; if (e.type === 'fieldgoal' && e.good) good++; } }
  }
  assert.ok(blocked <= 1, `${blocked} blocked`); assert.ok(good >= 6, `${good} good`);
});
test('the user is asked about a penalty against the other team, the computer answers for itself', () => {
  const s = new Sim({ seed: 4, settings: { quarterLen: 900, user: 0, auto: false } }), g = s.game; g.choice = null; g.quarter = 1; g.possession = 0; g.down = 2; g.openDrive(40); at(g, 40); g.up = null; g.playCall(); g.callPlay('O', 'stick'); let i = 0; while (g.phase !== 'presnap' && i++ < 400) s.step();
  while (g.phase === 'presnap') g.snap(); assert.equal(g.phase, 'live'); for (i = 0; i < 20; i++) s.step(); const d = s.players.find((e) => e.side === 'D'); g.flag = null; flag(g, 'defHolding', d.id); g.whistle('incomplete', s.play.losZ);
  assert.ok(g.choice && g.choice.options.length === 2); assert.ok(g.choose('accept')); assert.equal(g.up.first, true); assert.equal(g.result.why, 'penalty');
});
test('a ball caught over a line is caught by nobody, a step inside it counts', () => {
  const at = (dx, dz) => { // the first receiver stands so far over the sideline or the back line, and the ball comes to his chest
    let last = null; for (let seed = 1; seed <= 6; seed++) {
      const s = scenario({ seed, off: 'hitches', def: 'prevent', spot: 97, toGo: 3 }), g = s.game; while (g.phase === 'presnap') g.snap(); for (let i = 0; i < 40; i++) s.step(); const r = s.slot('X'), q = s.players[s.play.qb]; s.takeEvents(); for (const e of s.defense()) { e.p.x *= 0.1; e.p.z = s.play.losZ; }
      r.p.x = dx === null ? 0 : FIELD.HALF_W + dx; r.p.z = s.play.dir * (dz === null ? FIELD.GOAL_Z + 4 : FIELD.END_Z + dz); r.v.x = r.v.z = 0; q.p.x = r.p.x - Math.sign(r.p.x || 1) * 6; q.p.z = r.p.z - s.play.dir * 8; q.hasBall = false; s.ball.p.x = q.p.x; s.ball.p.z = q.p.z; throwBall(s, q, { x: r.p.x, y: r.height * 0.75, z: r.p.z }, 17, { to: r.id });
      for (let i = 0; i < 60 && g.phase === 'live'; i++) { r.v.x = r.v.z = 0; s.step(); } const E = s.takeEvents(); if (E.some((e) => e.type === 'incomplete' && e.out)) last = 'out'; else if (g.result?.why === 'touchdown') last = 'touchdown'; else continue; return last;
    } return last;
  };
  assert.equal(at(null, 0.4), 'out'); assert.equal(at(0.5, null), 'out'); assert.equal(at(null, -1), 'touchdown');
});
