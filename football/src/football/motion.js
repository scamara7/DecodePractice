// Motion: one receiver leaves his place before the snap and runs behind the line to the other side.
//
// It costs nothing and it asks the defense a question. In man coverage somebody has to run with him; in a zone nobody does,
// they only move over a little. So whoever watches knows what they play before the ball is snapped, and that is what it is
// for. It also gives him a running start, and three men on one side against a defense that had counted on two.
//
//   g.motion = { id, slot, side, kind: 'across' | 'jet', to, d, t, told, chaser, set, was }
import { YD, FIELD } from '../core/units.js';
import { hypot2 } from '../core/math.js';
import { alignDefense, attached } from './playbook/index.js';

const PACE = 6.1, JET = 7.0, BACK = -2.5;       // metres a second across the field, and how far behind the line he runs, yards
const PLACES = [8.4, 9.8, 11.2, 12.8, 14.6, 7.2];
const _q = {}, _w = {};
const room = (g, side) => (FIELD.HALF_W + g.ballX * g.dir * side) / YD; // yards from the ball to the sideline on that side of the offense

/** Who may go: off the line of scrimmage, not in the backfield. */
export function movers(g) {
  const A = g.align; if (!A || g.phase !== 'presnap' || g.sim.play.special || g.sim.play.quick) return [];
  return ['H', 'Z'].filter((s) => A[s] && A[s].d <= -1.4 && A[s].d > -3.2).map((s) => g.sim.slot(s)).filter((e) => e && e.side === 'O' && e.state === 'up');
}
/** A free place for one more man on that side: three yards from everybody else, and inside the field. */
function place(g, side, slot) {
  const A = g.align, most = room(g, side) - 3; for (const u of PLACES) { if (u > most) continue; if (['X', 'Y', 'Z', 'H', 'RB'].every((s) => s === slot || !A[s] || A[s].d < -3.2 || Math.abs(A[s].u - side * u) > 3)) return side * u; }
  return null;
}

/** side: 1 = to the offense's right. Sends the nearest man from the other side, or turns the one around who is on his way. */
export function send(g, side, kind = 'across', who = null) {
  const m = g.motion, sim = g.sim; if (m && !m.set) { if (m.side === side) return false; const e = sim.players[m.id]; m.side = side; m.to = m.was; m.was = g.align[m.slot].u; m.told = m.told && 'back'; go(g, e); return true; }
  const e = who || movers(g).filter((x) => g.align[x.slot].u * side < 0).sort((a, b) => Math.abs(g.align[a.slot].u) - Math.abs(g.align[b.slot].u))[0]; if (!e) return false;
  const to = place(g, side, e.slot); if (to === null) return false; const A = g.align[e.slot];
  const chaser = sim.defense().find((d) => d.assign && d.assign.do === 'man' && d.assign.on === e.slot);
  g.motion = { id: e.id, slot: e.slot, side, kind, to, was: A.u, d: A.d, t: 0, told: false, chaser: chaser ? chaser.id : -1, set: false, still: 0 };
  sim.emit('motion', { by: e.id, side }); go(g, e); return true;
}
/** One button: the man he looks at if he may go, else the first who may. A second time he comes back. */
export function toggle(g, id) {
  const m = g.motion; if (m) return send(g, -m.side, 'across', m.set ? g.sim.players[m.id] : null);
  const may = movers(g), e = may.find((x) => x.id === id) || may[0]; return !!e && send(g, -Math.sign(g.align[e.slot].u) || 1, 'across', e);
}
function go(g, e) { const m = g.motion; home(g, e, m.to, Math.abs(e.p.x - g.ballX) < 1 ? BACK : -2.3, m.kind === 'jet' ? JET : PACE, true, 'wr'); }
function home(g, e, u, d, v, run, stance) {
  const w = g.sim.toWorld(u * YD, d * YD, _w), f = e.side === 'O' ? g.dir : -g.dir, h = e.ai.home || (e.ai.home = {}); h.x = w.x; h.z = w.z; h.yaw = f > 0 ? 0 : Math.PI; h.stance = stance ?? h.stance ?? e.stance; h.v = v; h.run = run;
}

/** Every step before the snap. Returns true while the ball should not be snapped yet. */
export function step(g, dt) {
  const m = g.motion; if (!m) return false; const sim = g.sim, e = sim.players[m.id], p = sim.toPlay(e.p.x, e.p.z, _q), u = p.u / YD, d = p.d / YD, left = Math.abs(m.to - u); m.t += dt;
  if (m.set) return (m.still += dt) < 0.45;
  const wide = left < 3.2; home(g, e, m.to, wide ? m.d : BACK, m.kind === 'jet' ? JET : PACE, !wide, 'wr');
  g.align[m.slot].u = u; g.align[m.slot].d = Math.min(d, -1.2); if ((m.redraw = (m.redraw || 0) + dt) > 0.1) { m.redraw = 0; route(g, e); }
  if (m.chaser >= 0) { if (m.t > 0.22) follow(g, sim.players[m.chaser], u); } else if (m.told !== true && u * m.side > -1.5) bump(g);
  if (!m.told && u * m.side > -0.5) { m.told = true; sim.emit('motionTell', { by: m.id, follow: m.chaser }); }
  if (left < 0.35) { m.set = true; g.align[m.slot].u = m.to; g.align[m.slot].d = m.d; route(g, e); if (m.chaser >= 0) follow(g, sim.players[m.chaser], m.to, true); return true; }
  return m.kind === 'jet' ? u * m.side < -3.4 : true;
}
/** Man coverage: he runs with him, behind the linebackers, half a step late. */
function follow(g, d, u, there = false) { const inside = Math.sign(u) * 0.8; home(g, d, u - inside + (there ? 0 : g.motion.side * 0.6), Math.abs(u) < 7 && !there ? 6.4 : 4.6, 6.8, !there, 'db'); }
/** Zone: nobody runs. The men in the middle take the places the new picture asks for, each the one nearest to him. */
function bump(g) {
  const m = g.motion, sim = g.sim, A = { ...g.align, [m.slot]: { ...g.align[m.slot], u: m.to, d: m.d } }, B = alignDefense(g.call.def, A, { roomL: room(g, -1), roomR: room(g, 1), goal: g.yardsToGoal() }); g.leverage(B, A); m.told ||= false;
  const men = sim.defense().filter((e) => ['NB', 'SS', 'FS', 'MLB', 'WLB'].includes(e.slot) && e.assign && e.assign.do === 'zone'), spots = men.map((e) => B[e.slot]).filter((s) => s && s.assign.do === 'zone'); if (spots.length !== men.length) return;
  const at = men.map((e) => { const q = sim.toPlay(e.p.x, e.p.z, {}); return { u: q.u / YD, d: q.d / YD }; }); let best = 1e9, pick = null;
  const deal = (i, used, sum, way) => { if (sum >= best) return; if (i === men.length) { best = sum; pick = way.slice(); return; } for (let k = 0; k < spots.length; k++) if (!(used & (1 << k))) { const w = hypot2(at[i].u - spots[k].u, at[i].d - spots[k].d); way[i] = k; deal(i + 1, used | (1 << k), sum + w * w, way); } }; deal(0, 0, 0, []);
  men.forEach((e, i) => { const s = spots[pick[i]]; e.assign = s.assign; home(g, e, s.u, s.d, 3.4, false, s.stance); }); m.told = m.told || false; g.motion.chaser = -2;
}
/** His route starts where he is now. */
function route(g, e) { const spec = e.ai.hot || g.call.off.routes[e.slot]; if (e.ai.legs && spec) g.giveRoute(e, spec); }

/** The ball is snapped: whatever he was doing, from here he runs his play. */
export function snap(g) {
  const m = g.motion; if (!m) return; const sim = g.sim, e = sim.players[m.id]; if (!m.set) { const p = sim.toPlay(e.p.x, e.p.z, _q); g.align[m.slot].u = p.u / YD; g.align[m.slot].d = Math.min(-1.2, p.d / YD); }
  if (g.call.off.kind === 'run') g.assignOffense(); else { route(g, e); const by = {}; for (const q of sim.players) by[q.slot] = q; g.protection(g.call.off, by); }
}
/** No time to watch it (simulated games): everybody is where he would be. */
export function atOnce(g) {
  const m = g.motion; if (!m) return; const sim = g.sim, e = sim.players[m.id], u = m.kind === 'jet' ? -m.side * 3.2 : m.to; const put = (x) => { const h = x.ai.home; if (!h) return; x.p.x = h.x; x.p.z = h.z; x.yaw = h.yaw; x.stance = h.stance; };
  g.align[m.slot].u = u; g.align[m.slot].d = m.kind === 'jet' ? BACK : m.d; home(g, e, u, g.align[m.slot].d, PACE, false, 'wr'); put(e);
  if (m.kind === 'jet') { e.v.x = -m.side * g.dir * 6.4; e.yaw = Math.atan2(e.v.x, 0); e.stance = null; } if (m.chaser >= 0) { const d = sim.players[m.chaser]; follow(g, d, u, m.kind !== 'jet'); put(d); if (m.kind === 'jet') { d.v.x = -m.side * g.dir * 5.5; d.stance = null; } } else { bump(g); for (const d of sim.defense()) put(d); }
  m.set = m.kind !== 'jet'; m.still = 9; route(g, e);
}

/** What the computer does. About half the plays in the league have somebody in motion. */
export function plan(g) {
  const r = g.sim.rng.game, off = g.call.off; if (!off || off.option || off.screen || g.rush || !r.chance(0.46)) return null; const A = g.align, sides = ['H', 'Z'].filter((s) => A[s] && A[s].d <= -1.4 && A[s].d > -3.2 && !attached(A[s])).map((s) => -Math.sign(A[s].u)); if (!sides.length) return null;
  return { side: r.pick(sides), kind: r.chance(off.kind === 'run' ? 0.5 : 0.3) ? 'jet' : 'across' };
}
