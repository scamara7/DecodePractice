import test from 'node:test';
import assert from 'node:assert/strict';
import * as ta from '../public/ta.js';
import { Paper, quote, fee } from '../public/paper.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const book = { yes: [[0.18, 100], [0.2, 50]], no: [[0.7, 200], [0.78, 40]] };
const mkt = { ticker: 'T', strike: 100, close: 1000 };

test('RSI matches the published Wilder example', () => {
  const c = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28];
  near(ta.last(ta.rsi(c)), 70.46, 0.1);
});
test('series stay aligned and do not produce NaN', () => {
  const k = Array.from({ length: 120 }, (_, i) => { const c = 100 + Math.sin(i / 5) * 5; return { o: c, h: c + 1, l: c - 1, c, v: 1 }; }), c = k.map(x => x.c);
  for (const s of [ta.ema(c, 9), ta.rsi(c), ta.macd(c).hist, ta.boll(c).up, ta.stoch(k).d, ta.adx(k).adx, ta.cci(k), ta.mfi(k), ta.obv(k), ta.vwap(k), ta.supertrend(k).map(x => x && x.v), ta.ichimoku(k).spanB]) {
    assert.equal(s.length, 120); assert.ok(Number.isFinite(s[119])); assert.ok(!s.some(Number.isNaN));
  }
});
test('strike probability', () => {
  near(ta.probAbove(100, 100, 0.5, 900), 0.5, 0.01);
  assert.equal(ta.probAbove(101, 100, 0.5, 0), 1);
  assert.ok(ta.probAbove(101, 100, 0.5, 900) > ta.probAbove(101, 100, 0.5, 90000));
});
test('Mercury retrograde agrees with the 2025 and 2026 almanac', () => {
  const at = d => ta.retrograde('Mercury', Date.parse(d + 'T12:00Z'));
  for (const d of ['2025-11-19', '2026-03-10', '2026-07-10', '2026-11-03']) assert.equal(at(d), true, d);
  for (const d of ['2025-12-20', '2026-05-01', '2026-09-10', '2026-12-22']) assert.equal(at(d), false, d);
});
test('moon: full on 2025-11-05, new on 2025-11-20', () => {
  assert.ok(ta.moonLit(Date.parse('2025-11-05T13:00Z')) > 0.97);
  assert.ok(ta.moonLit(Date.parse('2025-11-20T07:00Z')) < 0.03);
});
test('buying YES lifts NO bids and walks the book', () => {
  const q = quote(book, 'yes', 'buy', 100);
  assert.equal(q.filled, 100); near(q.value, 40 * 0.22 + 60 * 0.3); near(q.worst, 0.3);
  assert.equal(quote(book, 'yes', 'buy', 100, 0.25).filled, 40);
});
test('fee rounds up to the cent', () => { assert.equal(fee(100, 0.5), 1.75); assert.equal(fee(1, 0.5), 0.02); });
test('round trip conserves money', () => {
  const p = new Paper(); p.place(mkt, book, { side: 'yes', action: 'buy', qty: 40 }, 0);
  p.place(mkt, book, { side: 'yes', action: 'sell', qty: 40 }, 0);
  assert.deepEqual(p.pos, {}); near(p.cash, 10000 + p.realized, 1e-3); assert.ok(p.realized < 0);
});
test('settlement pays $1 to the winner only', () => {
  const p = new Paper();
  p.place(mkt, book, { side: 'yes', action: 'buy', qty: 10 }, 0); p.place(mkt, book, { side: 'no', action: 'buy', qty: 10 }, 0);
  const before = p.cash; p.settle('T', 'yes');
  near(p.cash, before + 10); near(p.cash, 10000 + p.realized, 1e-3);
});
test('limit orders rest, then fill, and expire at close', () => {
  const p = new Paper(), r = p.place(mkt, book, { side: 'yes', action: 'buy', qty: 5, limit: 0.1 }, 0);
  assert.ok(r.order && !r.fill); assert.equal(p.match('T', book, 1).length, 0);
  assert.equal(p.match('T', { yes: [], no: [[0.91, 50]] }, 2).length, 1); assert.equal(p.held('T', 'yes'), 5);
  p.place(mkt, book, { side: 'yes', action: 'buy', qty: 5, limit: 0.1 }, 0); p.match('T', book, 1000); assert.equal(p.orders.length, 0);
});
test('rejects bad orders', () => {
  const p = new Paper();
  assert.ok(p.place(mkt, book, { side: 'yes', action: 'sell', qty: 1 }, 0).error);
  assert.ok(p.place(mkt, book, { side: 'yes', action: 'buy', qty: 1.5 }, 0).error);
  assert.ok(p.place(mkt, book, { side: 'yes', action: 'buy', qty: 1 }, 1000).error);
  assert.ok(new Paper({ cash: 1 }).place(mkt, book, { side: 'yes', action: 'buy', qty: 100 }, 0).error);
  p.place(mkt, book, { side: 'yes', action: 'buy', qty: 10 }, 0); p.place(mkt, book, { side: 'yes', action: 'sell', qty: 8, limit: 0.9 }, 0);
  assert.ok(p.place(mkt, book, { side: 'yes', action: 'sell', qty: 5 }, 0).error);
});
