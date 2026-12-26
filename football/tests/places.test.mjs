// The rule that nothing on the screen covers anything else (src/ui/places.js), and the one line of talk (src/ui/talk.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { box, around, hits, free, nearest } from '../src/ui/places.js';

const SCREEN = box(8, 60, 382, 800);
const rng = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

test('a pin stays where it wants to be while the place is free, and takes the shortest way round what is not', () => {
  assert.deepEqual(nearest(100, 300, 60, 30, [], SCREEN), { x: 100, y: 300 });
  const card = box(0, 280, 390, 500), s = nearest(100, 300, 60, 30, [card], SCREEN);
  assert.ok(Math.abs(s.y - 250) < 1 && s.x === 100, 'straight up over the card');
  const post = box(90, 200, 130, 700), a = nearest(100, 420, 60, 30, [post], SCREEN); assert.ok(a.x > 129 && a.y === 420, 'aside, not over the top of a tall thing');
  assert.equal(nearest(100, 300, 60, 30, [box(0, 0, 400, 900)], SCREEN), null, 'no room at all');
  assert.equal(nearest(100, 300, 60, 30, [card], SCREEN, { far: 20 }), null, 'or none near enough');
});

test('round buttons are round: a pin may stand beside the shoulder of one', () => {
  const b = around(200, 200, 50); assert.ok(!hits(236, 236, 40, 20, b)); assert.ok(hits(230, 230, 40, 20, b));
  const s = nearest(200, 200, 40, 20, [b], SCREEN); assert.ok(s && free(s.x, s.y, 40, 20, [b])); assert.ok(Math.hypot(s.x - 200, s.y - 200) < 75, 'and not far away');
});

test('whatever stands in the way, a pin never ends on it and never outside', () => {
  const r = rng(5); let none = 0;
  for (let n = 0; n < 3000; n++) {
    const blocks = Array.from({ length: 1 + Math.floor(r() * 9) }, () => (r() < 0.3 ? around(r() * 390, r() * 844, 20 + r() * 30) : ((x, y) => box(x, y, x + 20 + r() * 180, y + 15 + r() * 120))(r() * 330, r() * 800)));
    const w = 30 + r() * 80, h = 20 + r() * 40, x = r() * 420 - 30, y = r() * 860 - 20, s = nearest(x, y, w, h, blocks, SCREEN, { air: 2 }); if (!s) { none++; continue; }
    assert.ok(free(s.x, s.y, w, h, blocks, 1.9), `run ${n}`); assert.ok(s.x >= SCREEN.x0 - 0.1 && s.x + w <= SCREEN.x1 + 0.1 && s.y >= SCREEN.y0 - 0.1 && s.y + h <= SCREEN.y1 + 0.1, `run ${n} inside`);
  }
  assert.ok(none < 60, `${none} of 3000 found nothing`);
});

test('a pin between two equal ways keeps the one it took', () => {
  const b = box(100, 300, 200, 340), up = nearest(130, 311, 40, 20, [b], SCREEN, { down: 1 }), was = { x: up.x - 130, y: up.y - 311 };
  for (const dy of [0, 1, 2, 3, 4]) { const s = nearest(130, 311 + dy, 40, 20, [b], SCREEN, { down: 1, was: { x: was.x, y: was.y - dy } }); assert.ok(Math.abs(s.y - up.y) < 1.5, `moved by ${dy}`); }
});
