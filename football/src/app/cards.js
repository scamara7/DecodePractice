// Turns the simulation's plays and calls into the cards the interface draws (shapes in src/ui/sample-plays.js).
import { FORMATIONS, alignOffense } from '../football/playbook/index.js';
import * as Book from '../football/playbook/index.js';

const TYPE = { pass: 'pass', run: 'run', playaction: 'pa', rpo: 'run', screen: 'screen', qbrun: 'run' };
const cache = new Map();

export function playCard(p) {
  if (cache.has(p)) return cache.get(p);
  const f = FORMATIONS[p.formation] || {}, art = Book.playArt ? Book.playArt(p, { flip: false }) : simpleArt(p), players = {};
  for (const m of art.men) players[m.slot] = { u: m.u, d: m.d, job: m.slot === 'QB' ? 'qb' : 'block' };
  for (const q of art.paths) {
    const m = players[q.slot]; if (!m) continue;
    const pts = same(q.pts[0], m) ? q.pts.slice(1) : q.pts;
    if (q.kind === 'motion') { m.motion = q.pts; continue; }
    m.job = q.kind === 'run' ? 'run' : q.kind === 'fake' ? 'fake' : q.kind === 'lead' ? 'lead' : q.kind === 'block' ? 'block' : 'route';
    m.path = pts; m.end = q.end || (q.kind === 'block' ? 'block' : q.sit ? 'sit' : 'arrow'); if (q.read) m.read = q.read; if (q.bend) m.bend = true; if (q.option) m.option = q.option;
  }
  const card = { id: p.id, name: p.name, formation: f.name || p.formation, personnel: p.personnel || f.personnel || '11', group: p.group, type: TYPE[p.kind] || 'pass', note: p.note || '', why: p.tip || '', players };
  cache.set(p, card);
  return card;
}

const same = (a, m) => a && Math.abs(a[0] - m.u) < 0.6 && Math.abs(a[1] - m.d) < 0.6;

/** Fallback diagram straight from the route table. */
function simpleArt(p) {
  const A = alignOffense(p, {}), men = Object.entries(A).map(([slot, a]) => ({ slot, u: a.u, d: a.d })), paths = [];
  for (const slot in p.routes || {}) {
    const name = typeof p.routes[slot] === 'string' ? p.routes[slot] : p.routes[slot].route, a = A[slot]; if (!a || !Book.ROUTES[name]) continue;
    const pts = Book.routePoints(name, a.u, a.d, Math.sign(a.u || 1)), read = (p.reads || []).indexOf(slot) + 1;
    paths.push({ slot, kind: 'route', pts: pts.map((q) => [q.u, Math.min(q.d, 24)]), read: read || undefined, sit: pts[pts.length - 1].how === 'sit' });
  }
  if (p.kind === 'run') paths.push({ slot: 'RB', kind: 'run', pts: [[p.hole * 0.6, -2], [p.hole, 1], [p.hole * 1.15, 7]] });
  return { men, paths };
}

const callCache = new Map();
/** Calls are drawn against a plain doubles look, or against the offense that is really lined up. */
export function callCard(c, align = null) {
  const key = align ? null : c.id; if (key && callCache.has(key)) return callCache.get(key);
  const A = align || alignOffense(Book.OFFENSE.find((p) => p.formation === 'gunDoubles') || Book.OFFENSE[0], {}), players = {};
  const art = Book.callArt ? Book.callArt(c, A) : simpleCall(c, A);
  for (const m of art.men) players[m.slot] = { u: m.u, d: m.d, job: 'zone' };
  for (const z of art.zones) { const m = players[z.slot]; if (m) { m.zone = { u0: z.u - z.w, u1: z.u + z.w, d0: Math.max(0.5, z.d - (z.h || 3.5)), d1: z.d + (z.h || 3.5), kind: z.kind === 'deep' ? 'deep' : Math.abs(z.u) > 13 && z.d < 9 ? 'flat' : 'under', label: z.label }; m.path = [[z.u, z.d]]; } }
  for (const l of art.lines) { const m = players[l.slot]; if (!m) continue; if (l.kind === 'rush') { m.job = 'rush'; m.path = [l.to]; } else { m.job = 'man'; m.man = l.on; m.path = m.path || [l.to]; } }
  const card = { id: c.id, name: c.name, front: c.front || '', shell: c.shell === 2 ? 'Two high' : c.shell === 0 ? 'No safety' : 'One high', group: c.group, note: c.note || '', why: c.tip || '', players };
  if (key) callCache.set(key, card);
  return card;
}
function simpleCall(c, A) {
  const D = Book.alignDefense(c, A, {}), men = [], zones = [], lines = [];
  for (const slot in D) {
    const m = D[slot], a = m.assign; men.push({ slot, u: m.u, d: m.d });
    if (a.do === 'zone') { const z = Book.ZONES[a.zone]; zones.push({ slot, u: z.u * (a.side || 1), d: z.d, w: z.w, h: z.deep ? 5 : 3.2, kind: z.deep ? 'deep' : 'zone' }); }
    else if (a.do === 'rush') lines.push({ slot, to: [a.gap ?? 0, -2.5], kind: 'rush' }); else if (A[a.on]) lines.push({ slot, to: [A[a.on].u, A[a.on].d], kind: 'man', on: a.on });
  }
  return { men, zones, lines };
}
