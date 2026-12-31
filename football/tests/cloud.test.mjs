// The second copy of his save games (src/app/cloud.js): two devices, one small database as the page around the game offers it.
import test from 'node:test';
import assert from 'node:assert/strict';
// the browser's own store: whichever disk is in it
let disk = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)), removeItem: (k) => disk.delete(k) } }); globalThis.document = { addEventListener() {}, hidden: false };
const { Cloud } = await import('../src/app/cloud.js'), { Progress } = await import('../src/app/progress.js'), { Challenges } = await import('../src/app/challenges.js'), { Kept } = await import('../src/app/kept.js');
const { add, addStars, both, newCareer } = await import('../src/football/goals.js'), S = await import('../src/football/season.js');

const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
/** What claude.use('db') and claude.use('user') give, as far as it is used: paths with the right number of parts, plain documents of at most 256 KB, frozen when they are read. */
function host({ id = 'u-1', cached = 0, deny = '' } = {}) {
  const docs = new Map(), log = [];
  const doc = (path) => { assert.equal(path.split('/').length % 2, 0, path); return { set: async (o) => { if (deny) throw { code: deny }; const text = JSON.stringify(o); assert.ok(Buffer.byteLength(text) < 256 * 1024, `${path} ${Buffer.byteLength(text)}`); log.push(path.split('/').pop()); docs.set(path, text); } }; };
  const collection = (path) => { assert.equal(path.split('/').length % 2, 1, path); return { doc: (d) => doc(`${path}/${d}`), get: async () => { const early = cached-- > 0; return { metadata: { fromCache: early }, docs: early ? [] : [...docs].filter(([k]) => k.startsWith(`${path}/`)).map(([k, t]) => ({ id: k.split('/').pop(), data: () => freeze(JSON.parse(t)) })) }; } }; };
  return { docs, log, claude: { use: async (n) => (n === 'db' ? { doc, collection } : n === 'user' ? { id: async () => id } : null) } };
}
let nr = 0;
/** A browser of its own: what it keeps, and the game in it (a season lasts as long as the visit where nothing is kept, so each has the module for itself). */
async function device(H, d = new Map()) {
  const { Career } = await import(`../src/app/career.js?${nr++}`); disk = d; globalThis.claude = H.claude; const app = { screen: 'title', disk, session: { sim: { game: { phase: 'dead' }, settings: { user: 0 } } } };
  app.career = new Career(app); app.trials = new Challenges(app); app.progress = new Progress(app); app.kept = new Kept(app); app.cloud = new Cloud(app); return app;
}
const idle = async (app) => { for (let i = 0; i < 400 && app.cloud.busy; i++) await new Promise((r) => setTimeout(r, 5)); }, meet = async (app) => { disk = app.disk; await app.cloud.open(); clearInterval(app.cloud.timer); await idle(app); }, sync = async (app) => { disk = app.disk; await app.cloud.look(); await idle(app); };
const game = { yards: 200, rush: 80, pass: 120, td: 3, tdPass: 1, long: 24, won: 1, by: 7, sacks: 0, takes: 0, broken: 4, calls: {} };
test('two books of the same man become one, and nothing in either is lost', () => {
  const a = newCareer(), b = newCareer(); add(a, game, { level: 'pro' }); add(a, game, { level: 'pro' }); add(b, { ...game, long: 61, won: 0, by: -3 }, { level: 'rookie' }); addStars(b, 3, 3, 4); const R = both(a, b), Q = both(b, a);
  assert.deepEqual(R, Q); assert.equal(R.xp, Math.max(a.xp, b.xp)); assert.equal(R.best.long, 61); assert.ok(R.got.long40 && R.got.pro1); assert.equal(R.days, 4); assert.equal(R.runBest, 2); assert.deepEqual(both(R, a), R);
});
test('what he did on one device is there on the next one, a season and all', async () => {
  const H = host({ cached: 1 }), A = await device(H); globalThis.setTimeout = ((f) => (g, ms, ...x) => f(g, Math.min(ms, 20), ...x))(globalThis.setTimeout); add(A.progress.S, game, { level: 'pro' }); A.progress.save(); A.trials.done.two1 = { s: 5, n: 2, w: 2 }; A.trials.days['2026-12-30'] = { s: 1, n: 1, w: 1 };
  A.career.act({ do: 'create', slot: 0, user: 'SLC', quick: true, difficulty: 'pro', seed: 7 }); assert.ok(A.career.L); S.finishWeek(A.career.L, null); A.career.save(); await meet(A); assert.ok(A.progress.with); assert.ok(H.log.includes('career') && H.log.includes('stars') && H.log.includes('season0')); assert.ok(!H.log.includes('game') && !H.log.includes('season1'), 'nothing is written where there is nothing');
  const n = H.log.length; await sync(A); assert.equal(H.log.length, n, 'and nothing twice');
  const B = await device(H); assert.equal(B.progress.S.xp, 0); await meet(B); assert.equal(B.progress.S.xp, A.progress.S.xp); assert.equal(B.trials.done.two1.s, 5); assert.equal(B.trials.days['2026-12-30'].s, 1); assert.equal(B.career.latest.user, 'SLC'); assert.ok(B.career.open(0)); assert.equal(B.career.L.week, 1); assert.equal(H.log.length, n);
  // he goes on there, and comes back
  S.finishWeek(B.career.L, null); await new Promise((r) => setTimeout(r, 5)); B.career.save(); B.trials.done.two1.s |= 2; B.trials.version++; await sync(B); const C = await device(H, A.disk); assert.equal(C.career.index.slots[0].week, 1); await meet(C); assert.equal(C.career.index.slots[0].week, 2); assert.equal(C.trials.done.two1.s, 7);
});
test('half a season game played on the one, the other half on the other', async () => {
  const H = host(), A = await device(H); A.career.act({ do: 'create', slot: 1, user: 'MEM', quick: true, difficulty: 'pro', seed: 9 }); await meet(A); const B = await device(H); await meet(B); assert.ok(B.career.open(1)); assert.equal(B.career.live, null);
  B.career.keepLive({ year: 1, week: 0, snap: { score: [7, 0], quarter: 2 }, sc: [] }); B.career.save(); await sync(B); const C = await device(H, A.disk); await meet(C); assert.ok(C.career.latest.live); assert.ok(C.career.open(1)); assert.equal(C.career.live.snap.score[0], 7);
  C.career.keepLive(null); S.finishWeek(C.career.L, null); await new Promise((r) => setTimeout(r, 5)); C.career.save(); await sync(C); const D = await device(H, B.disk); await meet(D); assert.ok(D.career.open(1)); assert.equal(D.career.L.week, 1); assert.equal(D.career.live, null, 'and what was left there is over');
});
test('a season begun on a new device before the old one was found: both are there', async () => {
  const H = host(), A = await device(H); A.career.act({ do: 'create', slot: 0, user: 'SLC', quick: true, difficulty: 'pro', seed: 7 }); await meet(A); const B = await device(H); B.career.act({ do: 'create', slot: 0, user: 'POR', quick: true, difficulty: 'pro', seed: 8 }); await meet(B);
  assert.deepEqual(B.career.index.slots.map((x) => x?.user), ['POR', 'SLC']); assert.equal(B.career.L.user, 'POR'); assert.deepEqual([...H.docs.keys()].map((k) => k.split('/').pop()).filter((k) => k.startsWith('season')).sort(), ['season0', 'season1']);
});
test('what cannot be read here is left alone there', async () => {
  const H = host(), A = await device(H); A.career.act({ do: 'create', slot: 0, user: 'SLC', quick: true, difficulty: 'pro', seed: 7 }); add(A.progress.S, game, { level: 'pro' }); A.progress.save(); await meet(A); const key = [...H.docs.keys()].find((k) => k.endsWith('season0')), o = JSON.parse(H.docs.get(key)); delete o.row; H.docs.set(key, JSON.stringify(o));
  const mine = [...H.docs.keys()].find((k) => k.endsWith('career')); H.docs.set(mine, JSON.stringify({ at: 5, t: '{"v":99}' })); const n = H.log.length, B = await device(H); await meet(B); await sync(B); assert.equal(B.career.latest, null); assert.equal(H.log.length, n); assert.ok(H.docs.get(key).length > 1000);
});
test('nobody signed in, or somebody who may only look: he plays on, on this device', async () => {
  const A = await device({ claude: { use: async () => null } }); await meet(A); assert.equal(A.cloud.corner, null); const N = await device(host({ id: null })); await meet(N); assert.equal(N.cloud.corner, null); const D = await device(host({ deny: 'invalid_argument' })); add(D.progress.S, game, { level: 'pro' }); D.progress.save(); await meet(D); assert.equal(D.cloud.corner, null); assert.equal(D.progress.safe, 1);
});
test('a game he is in the middle of: the newer one counts, and never while he plays', async () => {
  const H = host(), A = await device(H), o = (n) => ({ v: 1, snap: { score: [n, 3], quarter: 2, clock: 40, phase: 'dead' }, go: { home: 'POR', away: 'SAT', user: 0, quick: true } }); A.kept.keep(o(7)); await meet(A); const B = await device(H); B.screen = 'game'; await meet(B); assert.equal(B.kept.waits, null); B.screen = 'title'; await sync(B); assert.equal(B.kept.waits.me, 7);
  await new Promise((r) => setTimeout(r, 5)); B.kept.keep(null); await sync(B); const C = await device(H); await meet(C); assert.equal(C.kept.waits, null, 'and it is gone when it is over');
});
