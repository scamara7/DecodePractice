// Turns the simulation's plays and calls into the cards the interface draws (shapes in src/ui/sample-plays.js). The
// blocking on a card is not drawn by hand: it is worked out by the same code that tells the linemen whom to block.
import { FORMATIONS, OFFENSE, DEF, ZONES, alignOffense, alignDefense, routePoints, routeSpec, personnelOf, PEOPLE_NAME, ROUTES } from '../football/playbook/index.js';
import { blockRun } from '../football/playbook/blocking.js';
import { convoy } from '../football/ai/screens.js';

/** What each call is, in words that somebody understands who has never played: what he sees, or when it is good. */
const FOR = {
  izr: 'Up the middle, any down', ozr: 'Run wide, then cut up', split: 'Run, look for the way back', duo: 'Short yards, straight on', powero: 'Follow the pulling guard', counter: 'Fakes one way, runs back', iso: 'Follow the fullback', stretch: 'Race around the end', toss: 'Outside in a hurry', draw: 'Looks like a pass, is a run',
  stick: 'Short and safe', slantflat: 'Quick throw, two choices', dslant: 'Quick throws inside', spacing: 'Three men, short and close', hitches: 'He stops and turns. Throw', outs: 'Quick throws outside', choice: 'He goes where nobody is',
  rbscreen: 'Let them rush, dump it off', bubble: 'Quick throw wide, then run', tunnel: 'Catch it behind blockers', paboot: 'Fake the run, roll out', padig: 'Fake the run, throw over it', pacross: 'Fake it, hit the tight end', papost: 'Fake the run, throw it deep', leak: 'One man sneaks out deep',
  zread: 'Hand it off or keep it', rpoglance: 'Run it or throw the slant', rpobubble: 'Run it or throw it wide',
  mesh: 'Two men cross and get free', drive: 'Two men cross, one deeper', texas: 'The back slips inside', whip: 'In, and out again', smash: 'Short man, corner behind', flood: 'Three men to one side', curlflat: 'Medium throw or a short one', levels: 'Two men cut in, one deeper', ycross: 'Tight end comes across', deepouts: 'Sideline. Stops the clock', scissors: 'Two deep men cross',
  dagger: 'Deep over the middle', mills: 'Deep, behind the safety', verts: 'Four men go deep', tverts: 'Deep, all on one side', sluggo: 'Fake short, go deep', postwheel: 'The back goes deep outside', sneak: 'One yard. Push', dive: 'One or two yards', glpower: 'Big men at the goal line', glflat: 'Looks like a run. Throw',
  c1: 'Man to man, one man deep', c2man: 'Man to man, two men deep', c3sky: 'Strong against the run', c3buzz: 'Looks open, then closes', c2: 'Stops short throws outside', tampa2: 'Closes the deep middle', c4: 'Nobody gets deep', c6: 'One side deep, one tight', palms: 'Traps the quick throw', blitz1: 'Five rush the passer', mike: 'Rush through the middle',
  fire3: 'Five rush, six wait', creep: 'Four rush. Guess which four', zero: 'Everybody rushes. Risky', drop8: 'Three rush, eight wait', prevent: 'Protects a late lead', goal: 'Big men up front',
};
const typeOf = (p) => (p.kind === 'run' ? 'run' : p.screen ? 'screen' : p.pa ? 'pa' : 'pass');
const cache = new Map(), r1 = (v) => Math.round(v * 10) / 10;

export function playCard(p) {
  if (cache.has(p)) return cache.get(p);
  const f = FORMATIONS[p.formation] || {}, card = { id: p.id, name: p.name, formation: f.name || p.formation, personnel: p.personnel || f.personnel || '11', group: p.group, type: typeOf(p), note: p.note || FOR[p.id] || '', why: p.tip || '', players: offenseArt(p) };
  cache.set(p, card);
  return card;
}

const TOP = 21.5, WIDE = 20.5, ROUND = new Set(['swing', 'wheel', 'slotWheel', 'arrow', 'mesh', 'drag', 'over', 'deepOver', 'bubble', 'slip', 'leak', 'spot']);
/** Cuts a path where it leaves the picture instead of bending it along the edge. */
function clip(from, pts) {
  const out = []; let a = from;
  for (const b of pts) {
    let t = 1; if (b[1] > TOP) t = Math.min(t, (TOP - a[1]) / (b[1] - a[1])); if (Math.abs(b[0]) > WIDE && Math.abs(a[0]) < WIDE) t = Math.min(t, (Math.sign(b[0]) * WIDE - a[0]) / (b[0] - a[0]));
    if (t <= 0.02) break; out.push([r1(a[0] + (b[0] - a[0]) * t), r1(a[1] + (b[1] - a[1]) * t)]); if (t < 1) break; a = b;
  }
  return out;
}

/** Every man of a play: where he stands and what he does. */
function offenseArt(p) {
  const A = alignOffense(p, {}), out = {}, run = p.kind === 'run', look = run ? p : p.pa, side = Math.sign(look?.hole || 1), jobs = look ? blocks(look, A) : {};
  for (const s in A) out[s] = { u: r1(A[s].u), d: r1(A[s].d), job: s === 'QB' ? 'qb' : 'block' };
  for (const s of ['LT', 'LG', 'C', 'RG', 'RT']) { const m = out[s]; m.end = 'block'; m.path = run ? jobs[s] : p.pa ? [[r1(m.u + side * 1.1), r1(m.d + 0.9)]] : [[r1(m.u * 1.14), r1(m.d - 1.1)]]; }
  if (p.screen) { const by = {}; for (const s in A) by[s] = { slot: s, ai: {} }; convoy(p, by, null, false); for (const s in by) { const C = by[s].ai.convoy; if (C) Object.assign(out[s], { job: 'lead', path: [[r1(out[s].u + (C.u - out[s].u) * 0.35), -2.2], [C.u, r1(C.d + 1.2)]], end: 'block', bend: true }); } }
  for (const s of ['X', 'Y', 'Z', 'H', 'RB']) {
    const m = out[s], spec = p.routes?.[s], read = (p.reads || []).indexOf(s) + 1; if (!m) continue;
    if (run) { if (s === 'RB') continue; m.end = 'block'; m.path = jobs[s] || [[r1(m.u * 0.97), 3.2]]; if (m.path.length > 1) { m.job = 'lead'; m.bend = true; } continue; }
    if (!spec || spec === 'block') { if (s === 'RB' && p.pa) Object.assign(m, { job: 'fake', path: [[side * 0.5, r1(m.d * 0.45)], [r1(p.pa.hole), -0.6]], bend: true }); else { m.end = 'block'; m.path = s === 'RB' ? [[r1(m.u * 0.6 + 0.9 * Math.sign(m.u || 1)), -3.4]] : p.pa && jobs[s] ? jobs[s] : [[m.u, r1(m.d + 1)]]; } continue; }
    if (spec === 'stalk') { m.end = 'block'; m.job = 'lead'; m.path = [[r1(m.u * 0.98), 4]]; continue; }
    const R = routeSpec(spec, A[s].u), pts = clip([m.u, m.d], routePoints(R.name, A[s].u, A[s].d, R.side).map((q) => [q.u, q.d])), last = ROUTES[R.name].legs[ROUTES[R.name].legs.length - 1];
    Object.assign(m, { job: 'route', path: pts, end: last[2] === 'sit' ? 'sit' : 'arrow' }); if (read) m.read = read; if (ROUND.has(R.name)) m.bend = true;
    if (ROUTES[R.name].option) { const o = R.side; m.option = clip([m.u, m.d], [[m.u, r1(m.d + 5.6)], [r1(m.u + o * 5.5), r1(m.d + 6.4)]]); }
  }
  if (p.boot) Object.assign(out.QB, { path: [[side * 0.9, -4.6], [r1(p.boot[0] * 0.5), r1(p.boot[1])], [p.boot[0], r1(p.boot[1] + 1.2)]], bend: true });
  if (run) runner(p, out, side);
  return out;
}
/** The way of the man with the ball: his path to the hole and a few yards of daylight. */
function runner(p, out, s) {
  const b = out.RB, h = p.hole, up = [r1(h * 1.08), 7.5];
  if (p.scheme === 'sneak') { Object.assign(out.QB, { job: 'run', path: [[h, 3]] }); Object.assign(b, { path: [[0, -2.6]], end: 'block' }); return; }
  b.job = 'run'; b.bend = true; b.end = 'arrow';
  b.path = p.scheme === 'counter' ? [[b.u - s * 1.7, b.d + 0.5], [s * 0.6, -4], [h, -0.4], up] : p.scheme === 'toss' ? [[s * 4.5, b.d + 0.4], [s * 8.2, -3.6], [r1(h * 1.06), 1], [r1(h * 1.12), 7.5]] : p.scheme === 'draw' ? [[b.u + 0.7, b.d + 0.4], [h, -1], up] : p.scheme === 'outsideZone' ? [[r1(h * 0.55), -3.4], [r1(h * 0.95), 0.2], up] : [[r1(h * 0.45), -3.6], [h, 0], up];
}

/** Whom the line blocks on a run, against an ordinary front: the path each man takes to his man. */
function blocks(look, A) {
  const D = alignDefense(DEF.c3sky, A, {}), by = {}, out = {}; let id = 0;
  for (const s in A) by[s] = { id: id++, slot: s, side: 'O', pos: A[s].pos, ai: {}, u: A[s].u, d: A[s].d };
  for (const s in D) by[s] = { id: id++, slot: s, side: 'D', pos: D[s].pos, ai: {}, assign: D[s].assign, u: D[s].u, d: D[s].d };
  const all = Object.values(by); blockRun(look, by, (e) => e, 1);
  for (const s in A) {
    const J = by[s].ai.job, me = by[s]; if (!J) continue; const path = (J.pull || []).map((q) => [r1(q.u), r1(q.d)]), help = J.help !== undefined && all[J.help], man = J.man !== undefined && all[J.man];
    if (help && help !== man) path.push([r1((me.u + help.u) / 2), r1(Math.min(help.d, 0.5))]);
    if (man) { const from = path.length ? path[path.length - 1] : [me.u, me.d], l = Math.hypot(man.u - from[0], man.d - from[1]) || 1, k = Math.max(0.3, l - 0.9) / l; path.push([r1(from[0] + (man.u - from[0]) * k), r1(from[1] + (man.d - from[1]) * k)]); }
    else if (!path.length || J.lead) path.push([r1(J.pull ? path[path.length - 1][0] : me.u + J.push.u * 0.8), r1(J.pull ? path[path.length - 1][1] + 2 : me.d + 2)]);
    out[s] = path;
  }
  return out;
}

const callCache = new Map();
/** Calls are drawn against a plain doubles look, or against the offense that is really lined up. */
export function callCard(c, align = null) {
  const key = align ? null : c.id; if (key && callCache.has(key)) return callCache.get(key);
  const A = align || alignOffense(OFFENSE.find((p) => p.formation === 'gunDoubles') || OFFENSE[0], {}), players = {}, art = callArt(c, A);
  for (const m of art.men) players[m.slot] = { u: m.u, d: m.d, job: 'zone' };
  for (const z of art.zones) { const m = players[z.slot]; if (m) { m.zone = { u0: z.u - z.w, u1: z.u + z.w, d0: Math.max(0.5, z.d - (z.h || 3.5)), d1: z.d + (z.h || 3.5), kind: z.kind === 'deep' ? 'deep' : Math.abs(z.u) > 13 && z.d < 9 ? 'flat' : 'under', label: z.label }; m.path = [[z.u, z.d]]; } }
  for (const l of art.lines) { const m = players[l.slot]; if (!m) continue; if (l.kind === 'rush') { m.job = 'rush'; m.path = [l.to]; } else { m.job = 'man'; m.man = l.on; m.path = m.path || [l.to]; } }
  const card = { id: c.id, name: c.name, front: PEOPLE_NAME[personnelOf(c, A)] || '', shell: c.shell === 2 ? 'Two high' : c.shell === 0 ? 'No safety' : 'One high', group: c.group, note: c.note || FOR[c.id] || '', why: c.tip || '', players };
  if (key) callCache.set(key, card);
  return card;
}
const AREAS = new WeakMap();
/** The part of the field a man in a zone looks after, as seen from where the ball lay: its middle and half its width and depth, in yards. null: he has a man, or rushes. */
export function zoneOf(a) {
  if (!a || a.do !== 'zone') return null; let z = AREAS.get(a);
  if (!z) { const Z = ZONES[a.zone]; AREAS.set(a, z = { u: Z.u * (a.side || 1), d: Z.d, w: Z.w, h: Z.deep ? 5 : 3.2, deep: !!Z.deep, kind: Z.match ? 'match' : Z.deep ? 'deep' : 'zone' }); }
  return z;
}
function callArt(c, A) {
  const D = alignDefense(c, A, {}), men = [], zones = [], lines = [];
  for (const slot in D) {
    const m = D[slot], a = m.assign; men.push({ slot, u: m.u, d: m.d });
    if (a.do === 'zone') { const z = zoneOf(a); zones.push({ slot, u: z.u, d: z.d, w: z.w, h: z.h, kind: z.deep ? 'deep' : 'zone' }); }
    else if (a.do === 'rush') lines.push({ slot, to: [a.gap ?? 0, -2.5], kind: 'rush' }); else if (A[a.on]) lines.push({ slot, to: [A[a.on].u, A[a.on].d], kind: 'man', on: a.on });
  }
  return { men, zones, lines };
}
