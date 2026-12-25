// The football school: every repetition can be set up, has an answer, and is explained in full sentences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, situation, question, tell, cueOf, lookOf, review, settleLanes } from '../src/football/school.js';
import { branch, playOut, runTo, throwTo } from '../src/football/whatif.js';
import { Sim } from '../src/sim/sim.js';
import { YD } from '../src/core/units.js';
const run = (it) => { let x; while (!(x = it.next()).done); return x.value; };
const line = (rep, seed) => { const o = situation(rep), sim = new Sim({ seed, settings: { user: rep.side === 'D' ? 1 : 0, auto: false, quarterLen: 900, practice: o } }); if (o.cov) sim.game.adjust('coverage', o.cov); for (let i = 0; i < 30; i++) { sim.game.phaseT = Math.min(sim.game.phaseT, 0.5); sim.step(); } return sim; };

test('every repetition of every lesson asks, answers and explains', () => {
  for (const L of LESSONS) L.reps.forEach((rep, i) => {
    const where0 = `${L.id} ${i + 1}`, sim = line(rep, 40 + i), g = sim.game, look = lookOf(rep, sim), track = []; let q = rep.ask.at === undefined ? question(rep, sim) : null, n = 0;
    if (g.phase === 'presnap') g.snap();
    const P = [], keep = () => P.push(sim.players.map((e) => ({ x: e.p.x, z: e.p.z })));
    while (g.phase === 'live' && n++ < 900) {
      const c = sim.carrier();
      if (!q && (rep.ask.at === 'hand' ? c?.slot === 'RB' && (sim.play.losZ - c.p.z) * sim.play.dir / YD < 3.4 : sim.play.t >= rep.ask.at)) q = question(rep, sim);
      sim.setUser({ moveX: 0, moveY: rep.judge === 'run' ? 1 : 0, sprint: 0, camYaw: 0, actions: rep.judge !== 'run' && n === 110 ? ['chargeStart'] : n === 125 ? ['chargeEnd'] : [] }); sim.step(); sim.takeEvents(); keep();
      if (n % 6 === 0) track.push({ at: n / 60, open: sim.play.reads.map((id) => ({ id, sep: 2, open: 0.5 })) });
    }
    assert.ok(q, `${where0}: no question`); if (q.kind === 'lane') settleLanes(q, [1, 4, 2]);
    assert.ok(q.right.length, `${where0}: no right answer`); if (q.kind === 'man') for (const id of q.right) assert.ok(q.among.includes(id), `${where0}: the right man cannot be tapped`);
    const said = tell(rep, sim, q), cue = cueOf(rep, sim, q), where = (t, id) => { const w = P[Math.max(0, Math.min(P.length - 1, Math.round(t * 60)))][id], r = sim.toPlay(w.x, w.z, {}); return { u: r.u / YD, d: r.d / YD }; };
    const v = review(rep, sim, { facts: { throwT: sim.game.result?.thrown?.t }, track, snapAt: 0, where, look, lane: q.kind === 'lane' ? q : null });
    for (const s of [said, cue, v.result, ...v.lines]) { assert.ok(s && !/undefined|NaN|null/.test(s), `${where0}: "${s}"`); assert.ok(s.length < 130, `${where0}: too long: "${s}"`); }
  });
});
test('a branch of the simulation plays out exactly like the real one and leaves it alone', () => {
  const rep = LESSONS.find((l) => l.reps.some((r) => r.judge === 'run')).reps.find((r) => r.judge === 'run'), sim = line(rep, 9); sim.game.snap(); for (let i = 0; i < 50; i++) sim.step();
  const x = sim.players[3].p.x, a = run(playOut(branch(sim), runTo(1))), b = run(playOut(branch(sim), runTo(1))); assert.equal(a.yards, b.yards); assert.equal(sim.players[3].p.x, x); assert.equal(sim.game.phase, 'live');
  assert.equal(run(playOut(sim, runTo(1))).yards, a.yards);
});
test('another throw can be tried on a copy', () => {
  const rep = LESSONS.find((l) => l.reps[0].judge === 'read').reps[0], sim = line(rep, 5); sim.game.snap(); for (let i = 0; i < 115; i++) sim.step(); const id = sim.play.reads[1], r = run(playOut(branch(sim), throwTo(id))); assert.equal(r.thrown?.to, id);
});
