import test from 'node:test';
import assert from 'node:assert/strict';
import { ticker, parse } from '../lab/archive.mjs';
import { steady } from '../lab/xrp.mjs';
test('contract names use New York time on both sides of the clock change', () => {
  assert.equal(ticker('BTC', Date.parse('2026-11-01T23:45:00Z') / 1000), 'KXBTC15M-26NOV011845-45'); assert.equal(ticker('XRP', Date.parse('2026-10-23T23:45:00Z') / 1000), 'KXXRP15M-26OCT231945-45'); assert.equal(ticker('XRP', Date.parse('2026-10-10T04:00:00Z') / 1000), 'KXXRP15M-26OCT100000-00');
});
test('archive quotes keep extreme prices and drop empty books', () => {
  const c = (m, b, a) => ({ end_period_ts: 900 + m * 60, volume: '7.4', yes_bid: { close: b }, yes_ask: { close: a }, price: {} }), [q, v] = parse([c(1, '0.9950', '1.0000'), c(2, null, '0.5000'), c(16, '0.1', '0.2')], 1800); assert.deepEqual(q[0], [995, 1000, null, null]); assert.equal(q[1], null); assert.equal(q.length, 15); assert.equal(v[0], 7);
});
test('steady scoring prefers even profit to one lucky burst', () => {
  const fake = wins => ({ trades: () => ({ n: 80, maker: 1, slot: Array.from({ length: 80 }, (_, i) => i), px: Array(80).fill(0.5), win: wins }) }), even = Array.from({ length: 80 }, (_, i) => +(i % 4 > 0)), burst = Array.from({ length: 80 }, (_, i) => +(i < 20 || i % 3 > 0 && i < 80));
  assert.equal(even.reduce((a, b) => a + b), 60); assert.ok(steady(fake(even), null, 0, 80, 40) > steady(fake(burst), null, 0, 80, 40)); assert.equal(steady(fake(even), null, 0, 80, 100), -9);
});
