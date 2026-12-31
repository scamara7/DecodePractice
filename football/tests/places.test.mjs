// The rule that nothing on the screen covers anything else (src/ui/places.js), and the one line of talk (src/ui/talk.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { box, around, hits, free, nearest, stack, createTrail } from '../src/ui/places.js';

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

test('things in a row keep their order and their distance, and a small wish moves them a little', () => {
  assert.deepEqual(stack([100, 200, 300], 50, 0, 400), [100, 200, 300]);
  assert.deepEqual(stack([200, 190, 210], 50, 0, 400), [150, 200, 250]);                          // the one in the middle wants to be on top: they share, nobody passes
  assert.deepEqual(stack([390, 395, 399], 50, 0, 400), [300, 350, 400]); assert.deepEqual(stack([5, 6], 50, 20, 400), [20, 70]);
  const tight = stack([10, 10, 10], 50, 0, 60); assert.ok(tight[0] >= 0 && tight[2] <= 60 && tight[1] - tight[0] === 30);
  let last = null; for (let i = 0; i < 300; i++) { const now = stack([120 + i, 260 - i, 200], 52, 40, 420).slice(); if (last) now.forEach((y, k) => assert.ok(Math.abs(y - last[k]) <= 1.001, `${i}: ${last[k]} to ${y}`)); last = now; }
});

test('a finger means the button that was there when it set out, also when another one has come there since', () => {
  const T = createTrail(), at = (i) => ({ a: 100 + i * 4, b: 100 + (i - 15) * 4, c: 300 }); for (let i = 0; i < 60; i++) { T.step(1 / 60); const p = at(i); T.put(7, p.a, 200, 26); T.put(8, p.b, 200, 26); T.put(9, p.c, 320, 26); }
  const then = at(59 - 15); assert.equal(T.aimed(then.a, 200, 54, 38), 7); assert.equal(T.aimed(at(59).b, 206, 54, 38), 7); assert.equal(T.aimed(then.b, 200, 54, 38), 8);
  assert.equal(T.aimed(at(59).a, 200, 54, 38), 7); assert.equal(T.aimed(300, 320, 54, 38), 9); assert.equal(T.aimed(303, 376, 54, 38), 9, 'the man himself stands under his button'); assert.equal(T.aimed(500, 500, 54, 38), null);
  T.step(1 / 60); T.put(9, 300, 320, 26); assert.equal(T.aimed(then.a, 200, 54, 38), null, 'whose button is gone cannot be meant');
});

/** A document that takes everything and draws nothing. */
function dumb() {
  const el = () => { const e = { style: new Proxy({}, { get: (t, k) => (k === 'setProperty' ? () => {} : t[k]), set: () => true }), dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => el(), querySelectorAll: () => [], set innerHTML(v) {}, get content() { return { firstElementChild: el() }; }, get firstElementChild() { return el(); } }; return e; };
  globalThis.document = { createElement: el, documentElement: el() };
}
test('badges at the edge of the picture slide, keep their order there, and lie on nobody', async () => {
  dumb(); const { createBadges } = await import('../src/ui/badges.js'), W = 390, H = 844, env = { trail: createTrail(), layout: { kind: 'tall', w: W, h: H, rem: 16 }, inside: box(4, 94, W - 4, H - 4), device: 'touch', keys: {}, pads: {}, safe: { b: 0 }, places: { blocks: [box(0, 0, W, 90)] } }, B = createBadges(env);
  const man = (i, t) => { const x = W / 2 + 330 * Math.sin(t * (0.9 + i * 0.17) + i * 1.3), y = 330 + 90 * Math.sin(t * 1.1 + i * 2.1); return { id: i, num: i, x, y, onScreen: x > 0 && x < W, order: i + 1, under: null }; };
  let last = null, order = null; for (let n = 0; n < 1500; n++) {
    const R = [0, 1, 2, 3, 4].map((i) => man(i, n / 60)); env.trail.step(1 / 60); B.update({ mode: 'pass', settings: {}, passing: { receivers: R, qb: null, rush: [] } }, 1 / 60); const at = B.boxes.map((b, i) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, off: !R[i].onScreen, side: R[i].x < W / 2 ? -1 : 1 }));
    at.forEach((a, i) => { for (let j = 0; j < i; j++) assert.ok(Math.hypot(a.x - at[j].x, a.y - at[j].y) > 40, `${n}: ${i} lies on ${j}`); if (!last) return; const b = last[i], own = Math.hypot(R[i].x - b.mx, R[i].y - b.my), d = Math.hypot(a.x - b.x, a.y - b.y); if (a.off && b.off) assert.ok(d < 11, `${n}: ${i} jumps ${d.toFixed(1)} at the edge`); else assert.ok(d < own + 24, `${n}: ${i} jumps ${d.toFixed(1)}`); });
    if (last) for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) { const a = at[i], b = at[j], c = last[i], d = last[j]; if (a.off && b.off && c.off && d.off && a.side === b.side) assert.ok((a.y - b.y) * (c.y - d.y) > 0, `${n}: ${i} and ${j} change places`); }
    last = at.map((a, i) => ({ ...a, mx: R[i].x, my: R[i].y }));
  }
});
