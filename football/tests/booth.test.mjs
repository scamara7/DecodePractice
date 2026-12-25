import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { Booth } from '../src/audio/booth.js';
import { lines } from '../src/audio/caption.js';

const play = (seed, booth, len = 240) => {
  const sim = new Sim({ seed, settings: { fast: true, quarterLen: len, auto: true } }), said = []; let i = 0, hash = 0;
  while (sim.game.phase !== 'final' && i++ < 6e5) { sim.step(); const ev = sim.takeEvents(); hash = (hash * 31 + Math.round(sim.ball.p.x * 1000) + Math.round(sim.ball.p.z * 1000)) | 0; if (booth) { booth.tick(sim, ev); booth.clock(1 / 60); if (sim.game.phase !== 'live') for (const q of booth.queue.splice(0)) said.push(q); else for (let q; (q = booth.next(0)); ) said.push({ ...q, live: true }); } }
  return { sim, said, hash };
};
test('the booth talks about whole games without a broken sentence, a lie about the score, or the same words over and over', () => {
  const b = new Booth(5), all = []; for (const seed of [31, 32, 33]) { const { sim, said } = play(seed, b); const S = sim.game.score, last = said.filter((q) => q.who === 'A').pop().text; assert.ok(S[0] === S[1] || last.includes(String(Math.max(...S))), `the final score is in the last call: ${last}`); all.push(...said); }
  for (const q of all) { assert.ok(!/undefined|NaN|null|\[object|  | \.|\.\./.test(q.text), q.text); assert.ok(/^[A-Z0-9]/.test(q.text) && /[.!]$/.test(q.text), q.text); assert.ok(q.text.length < 150, q.text); if (q.live) assert.ok(q.text.length < 46, `short while the ball is live: ${q.text}`); }
  const many = new Map(); for (const q of all) many.set(q.text, (many.get(q.text) || 0) + 1); assert.ok(many.size > all.length * 0.86, `${many.size} different of ${all.length}`);
  assert.ok(b.said.size >= 260, `${b.said.size} patterns heard in three games`);
});
test('listening changes nothing in the game', () => assert.equal(play(41, new Booth(1), 60).hash, play(41, null, 60).hash));
test('captions fit the line', () => { for (const t of ['One on one with Kowalczyk, and Middlebrook won it.', 'That is nine catches with Middlebrook on him. I would keep going there until somebody stops it.']) for (const l of lines(t, 39)) assert.ok(l.length <= 43, l); });
