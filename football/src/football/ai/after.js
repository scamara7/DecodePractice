// Between the whistle and the next play: men get off the pile, the one who made the play enjoys it, his team mates
// come to him, everybody else jogs to the huddle. Nothing here decides anything about the game.
import { celebrateTime } from '../../anim/actions.js';
import { hold, seek, eyes, skirt } from './common.js';
import { dressEntity, resetForPlay, setState, startAct } from '../../sim/player.js';
import { part } from '../../sim/blocks.js';
import { letGo } from '../../sim/tackle.js';
import { PART } from '../../sim/body.js';
import { headingOf, hypot2, clamp, clamp01, lerp, smoothstep, wrap } from '../../core/math.js';
import { FIELD } from '../../core/units.js';

const _p = { x: 0, z: 0 };

/** What there is to celebrate: { by, kind } or null. kind: 'td' 'turnover' 'sack' 'stop' 'first' 'big'. */
export function honour(sim) {
  const p = sim.play, r = sim.game.result; if (!r) return null; if (p.honourOf === r) return p.honour; p.honourOf = r; const by = r.by >= 0 ? r.by : -1, T = p.tackler ?? -1; let h = null;
  if (r.kick && r.why !== 'touchdown') h = p.special?.good && p.special.kind === 'fieldgoal' ? { by, kind: 'big' } : null;
  else if (r.why === 'touchdown') h = { by, kind: 'td' };
  else if (r.turnover) h = { by, kind: 'turnover' };
  else if (T >= 0 && r.why === 'down' && !p.thrown && by === p.qb && r.yards < 0 && p.off?.kind !== 'run') h = { by: T, kind: 'sack' };
  else if (T >= 0 && r.why === 'down' && !r.first && (r.yards < -1.5 || (sim.game.down > 4))) h = { by: T, kind: 'stop' };
  else if (by >= 0 && r.yards >= 15) h = { by, kind: 'big' };
  else if (by >= 0 && r.first) h = { by, kind: 'first' };
  if (h && h.by >= 0) h.team = sim.players[h.by].team; else h = null;
  return p.honour = h;
}

const cheer = (e) => { if (!e.act) startAct(e, 'celebrate', celebrateTime(e.id)); e.ai.cheered = true; };

/** Where a man stands in the huddle: a ring behind the ball for the offense, a looser one for the defense. */
function place(sim, e, out) {
  const g = sim.game, off = e.team === g.possession, dir = g.dir, i = e.id % 11;
  if (off) { const a = i === 0 ? 0 : (0.75 + (i - 1) / 9 * 4.78), r = i === 0 ? 0.9 : 1.75 + (i % 2) * 0.2; out.x = clamp(g.ballX, -18, 18) + Math.sin(a) * r; out.z = g.los - dir * (7.5 - Math.cos(a) * r); out.yaw = headingOf(-Math.sin(a), -Math.cos(a) * dir); } else { out.x = clamp(g.ballX, -18, 18) + (i - 5) * 1.5 + ((i * 7) % 5) * 0.22; out.z = g.los + dir * (4 + ((i * 5) % 7) * 0.75); out.yaw = dir > 0 ? Math.PI : 0; }
  const lim = FIELD.END_Z - 1.5; out.z = clamp(out.z, -lim, lim); return out;
}

/** The whistle: everybody lets go of everybody. Two men who were locked up push off each other and take a step back. */
function loose(sim, e) {
  e.block = e.rush = e.tackle = null; if (e.hold) letGo(sim, e.hold, false); if (!e.engaged) return;
  const g = e.engaged.lead || e.engaged; for (const [a, b] of [[g.o, g.d], [g.d, g.o]]) { const x = a.p.x - b.p.x, z = a.p.z - b.p.z, l = hypot2(x, z) || 1, r = 0.55 + (a.id % 4) * 0.2; a.ai.off = { x: a.p.x + x / l * r, z: a.p.z + z / l * r }; } part(g);
}

/** A number from 0 to 1 that is this man's own on this play: no two do the same thing after the whistle. */
const own = (e, g, k) => { const v = (e.id + 1) * (0.618 + 0.1371 * k) + g.playNo * (0.3819 + 0.0713 * k); return v - Math.floor(v); };
const away = (a, b) => hypot2(a.p.x - b.p.x, a.p.z - b.p.z);
const lies = (e) => !!e.body || e.state === 'down' || e.state === 'getup';
/** Nobody with time on his hands slams on the brakes: his speed changes by no more than a walker's three metres a second, every second. */
function gently(e, dt) { const x = e.cmd.x - e.v.x, z = e.cmd.z - e.v.z, d = hypot2(x, z), most = 3.2 * dt; if (d > most) { e.cmd.x = e.v.x + x / d * most; e.cmd.z = e.v.z + z / d * most; } }
/** Turns on the spot without hurry. */
const unhurried = (e, h, most = 0.05) => e.yaw + clamp(wrap(h - e.yaw), -most, most);
/** Walks or jogs somewhere like a man with time: gathers speed over a few steps and comes round while he goes. */
function stroll(e, x, z, v, yaw = null) {
  const h = headingOf(x - e.p.x, z - e.p.z), a = Math.abs(wrap(h - e.yaw)), top = v * (1 - 0.8 * smoothstep(0.7, 2.1, a)); e.ai.pace = Math.min(top, (e.ai.pace ?? hypot2(e.v.x, e.v.z)) + 0.045);
  return seek(e, x, z, Math.min(e.ai.pace, 2.1 * Math.sqrt(hypot2(x - e.p.x, z - e.p.z))), { stop: true, yaw: yaw === null ? unhurried(e, h, 0.065) : unhurried(e, yaw, 0.065), sprint: 0 });
}
/** Runs it out: shorter and shorter steps round whoever stands there, never a dead stop. False once he has slowed to a walk. */
function coast(sim, e, rate, dt) {
  const s = hypot2(e.v.x, e.v.z); let v = e.ai.run = Math.min(e.ai.run ?? s, s + 0.4) - rate * dt; if (v < 0.8 || s < 0.5) { e.ai.pace = Math.max(0, Math.min(s, v)); return false; }
  for (const o of sim.players) if (o !== e && o.onField && lies(o)) { const x = o.p.x - e.p.x, z = o.p.z - e.p.z, d = hypot2(x, z); if (d < 2.4 && x * e.v.x + z * e.v.z > 0.5 * d * s) v = e.ai.run = Math.min(v, Math.max(0.6, (d - 1) * 2.4)); } // not into the pile
  const lim = FIELD.END_Z - 1.2; _p.x = clamp(e.p.x + e.v.x / s * 3, -FIELD.HALF_W - 1, FIELD.HALF_W + 1); _p.z = clamp(e.p.z + e.v.z / s * 3, -lim, lim); if (v > 2) skirt(sim, e, _p); seek(e, _p.x, _p.z, v, { sprint: 0 }); return true;
}

/** Who pulls whom up: the nearest man on his feet goes to a team mate lying there, to the one with the ball first. [{ on, by, done }] */
function pairs(sim, g) {
  const p = sim.play; if (p.liftOf === g.result) return p.lift; p.liftOf = g.result; const L = p.lift = [], by = g.result.by, busy = new Set();
  for (const o of sim.players.filter((e) => e.onField && lies(e)).sort((a, b) => (b.id === by) - (a.id === by) || a.id - b.id)) {
    if (L.length > 2 || own(o, g, 5) > (o.id === by ? 0.92 : 0.6)) continue; let best = null, near = 7.5;
    for (const q of sim.players) { if (q.team !== o.team || !q.onField || q.state !== 'up' || q.body || busy.has(q.id)) continue; const d = away(q, o) + own(q, g, 6) * 2; if (d < near) { near = d; best = q; } }
    if (best) { busy.add(best.id); L.push({ on: o.id, by: best.id, done: 0 }); }
  }
  return L;
}
const still = (e) => { e.hands.L.w = e.hands.R.w = 0; e.ai.bend = 0; };
const grasp = (h, x, y, z, w) => { h.x = x; h.y = y; h.z = z; h.w = w; };
const _q = { x: 0, z: 0 };
/** Where a helper stands on side S of a man (0 before him, 1 and -1 at his left and right shoulder) who is s seconds into getting up. */
function stand(o, S, s) {
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), prone = o.ai.prone, a = S ? lerp(prone ? 0.42 : 0.16, 0.14, clamp01(s)) : prone ? lerp(1.32, 0.95, smoothstep(0.25, 0.8, s)) : lerp(1.0, 0.88, clamp01(s)), b = 0.76 * S;
  _q.x = o.p.x + fx * a + fz * b; _q.z = o.p.z + fz * a - fx * b;
}
/** The best of the three: near, free of other men on the ground, and rather before him than beside him. */
function spot(sim, e, o) {
  let best = 0, least = 1e9; for (const S of [0, 1, -1]) { stand(o, S, 0); let c = hypot2(_q.x - e.p.x, _q.z - e.p.z) + (S ? 1.1 : 0); for (const p of sim.players) if (p !== o && p !== e && p.onField && lies(p)) c += 4 * Math.max(0, 0.95 - hypot2(_q.x - p.p.x, _q.z - p.p.z)); if (c < least) { least = c; best = S; } } return best;
}
/** One man helps another up: he goes and stands before him, bends down, takes his hand (or his pads, when he is on his belly), leans back and pulls. */
function help(sim, e, o, q, t, dt) {
  const up = !lies(o), s = o.state === 'getup' ? o.stateT : 0, D = away(e, o), face = headingOf(o.p.x - e.p.x, o.p.z - e.p.z), fx = Math.sin(o.yaw), fz = Math.cos(o.yaw); e.ai.calm = 1; eyes(e, o.p.x, up ? 1.6 : 0.5, o.p.z);
  if (up || t > 4.6) { q.done += dt; e.hands.L.w = o.hands.R.w = o.hands.L.w = 0; e.ai.bend = 0; // up he is: a slap on the shoulder, and off
    if (q.done > 0.6 || own(e, sim.game, 8) < 0.4 || D > 1.4) { still(e); q.done = 9; return; } grasp(e.hands.R, o.p.x, 1.40, o.p.z, 1); hold(e, unhurried(e, face)); return; }
  // Where he stands: before him, where he can give him his hand, or beside his shoulder when that is much nearer or somebody lies there.
  let x, z; if (o.body) { const l = D || 1, r = Math.max(1.3, Math.min(D, 1.8)); x = o.p.x - (o.p.x - e.p.x) / l * r; z = o.p.z - (o.p.z - e.p.z) / l * r; q.side = undefined; }
  else { if (q.side === undefined) q.side = spot(sim, e, o); stand(o, q.side, s); x = _q.x; z = _q.z; }
  const d = hypot2(x - e.p.x, z - e.p.z); if (d > 0.14) { _p.x = x; _p.z = z; if (d > 1.6) skirt(sim, e, _p, o.id); stroll(e, _p.x, _p.z, 2.7, d < 1.6 ? face : null); } else hold(e, unhurried(e, face, 0.1));
  const near = !o.body && D < 1.5 && d < 0.6 ? 1 : 0, w = near * (1 - smoothstep(0.85, 1.1, s)), S = q.side; e.ai.bend = near * (1 - 0.85 * smoothstep(0.35, 1, s));
  if (!S) { // face to face: his left hand in the helper's right one (the other way round when the ball is in it). From his belly he first pushes himself up to a knee; the hand is already held out to him.
    const prone = o.ai.prone, k = lerp(0.5, 0.45, clamp01(s)), y = prone ? lerp(0.70, 1.10, smoothstep(0.5, 0.95, s)) : lerp(0.62, 1.08, smoothstep(0.15, 0.9, s)), hx = lerp(o.p.x, e.p.x, k), hz = lerp(o.p.z, e.p.z, k), L = !(o.hasBall && o.ai.ballArm === 'L'), [a, b, c, f] = L ? [e.hands.R, o.hands.L, e.hands.L, o.hands.R] : [e.hands.L, o.hands.R, e.hands.R, o.hands.L]; grasp(a, hx, y, hz, w); grasp(b, hx, y, hz, w * (prone ? smoothstep(0.4, 0.55, s) : 1)); c.w = f.w = 0; return;
  }
  // beside him: one hand on the back of his pads, the other under his arm, or round his wrist when he sits up
  const A = S > 0 ? e.hands.L : e.hands.R, B = S > 0 ? e.hands.R : e.hands.L, set = (h, a, b, y, v) => grasp(h, o.p.x + fx * a + fz * b, y, o.p.z + fz * a - fx * b, v), rise = smoothstep(0.1, 0.95, s); o.hands.L.w = o.hands.R.w = 0;
  if (o.ai.prone) { const a = lerp(0.46, 0.06, smoothstep(0.2, 0.9, s)), y = lerp(0.30, 1.28, rise); set(A, a, S * 0.24, y - 0.05, w); set(B, a - 0.20, S * 0.06, y + 0.10, w); }
  else { const y = lerp(0.60, 1.12, rise), his = S > 0 ? o.hands.L : o.hands.R, free = !(o.hasBall && (o.ai.ballArm === 'L') === S > 0); set(A, 0.34, S * 0.40, y, w); if (free) set(his, 0.34, S * 0.40, y, w); set(B, -0.10, S * 0.12, lerp(0.55, 1.28, rise), w * smoothstep(0.1, 0.35, s)); }
}
/**
 * Nobody stands on a man who lies there, and nobody crowds another one: men with time leave each other room.
 * Bends the command of this tick away from whoever is too close (skip: the one he is just helping).
 */
function room(sim, e, skip = -1) {
  let x = 0, z = 0; for (const o of sim.players) {
    if (o === e || o.id === skip || !o.onField) continue; const dx = e.p.x - o.p.x, dz = e.p.z - o.p.z; if (dx * dx + dz * dz > 5) continue; const b = o.body, flat = lies(o); let px = o.p.x, pz = o.p.z, r = 0.95, k = 1.6;
    if (flat) { // the line from his feet to his helmet
      let ax, az, bx, bz; if (b) { ax = (b.X[PART.shinL * 3] + b.X[PART.shinR * 3]) / 2; az = (b.X[PART.shinL * 3 + 2] + b.X[PART.shinR * 3 + 2]) / 2; bx = b.X[PART.head * 3]; bz = b.X[PART.head * 3 + 2]; } else { const l = 0.8 * (o.state === 'getup' ? 1 - 0.8 * clamp01(o.stateT) : 1), c = Math.sin(o.yaw) * l, f = Math.cos(o.yaw) * l; ax = px - c; az = pz - f; bx = px + c; bz = pz + f; }
      const ux = bx - ax, uz = bz - az, u = clamp01(((e.p.x - ax) * ux + (e.p.z - az) * uz) / (ux * ux + uz * uz || 1)); px = ax + ux * u; pz = az + uz * u; r = 0.85; k = 4;
    } else if (o.engaged || o.act) continue;
    const mx = e.p.x - px, mz = e.p.z - pz, d = hypot2(mx, mz); if (d >= r || d < 1e-3) continue; x += mx / d * (r - d) * k; z += mz / d * (r - d) * k;
  }
  const m = hypot2(x, z); if (m < 0.06) return; const c = Math.min(1, 1.3 / m); e.cmd.x += x * c; e.cmd.z += z * c; if (e.cmd.yaw === null) e.cmd.yaw = unhurried(e, e.yaw);
}

/** Phase 'playcall'. The picture has just been cut, so whoever is a long way off may simply be there. */
export function huddleBrain(sim, e, dt = 1 / 60) {
  const g = sim.game, key = (g.quarter * 100 + g.box.drives.length) * 1000 + g.playNo; /* a new quarter: the other end of the field */ place(sim, e, _p);
  if (e.ai.huddle !== key) {
    loose(sim, e); still(e); if (e.holds) while (e.holds.length) letGo(sim, e.holds[0], false);
    if (e.body || e.state !== 'up' || e.act || hypot2(e.p.x - _p.x, e.p.z - _p.z) > 8) {
      if (sim.ball.holder === e.id) { sim.ball.state = 'dead'; sim.ball.holder = -1; } if (e.body) e.body.reset(); const slot = e.assign; resetForPlay(e); e.assign = slot;
      e.p.x = _p.x; e.p.z = _p.z; e.yaw = _p.yaw;
    }
    e.ai.huddle = key; e.ai.calm = 1;
  }
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z);
  if (d > 0.25) stroll(e, _p.x, _p.z, 2.4 + own(e, g, 9) * 1.2, d < 1.2 ? _p.yaw : null); else hold(e, unhurried(e, _p.yaw)); if (!e.act) gently(e, dt);
  eyes(e, g.ballX, 1.5, g.los - g.dir * 7, 0.5);
}

/** The row in the box score that decided the game: yards, scores and plays on defense on one scale, a little extra for winning. */
export function decider(g) { // of the winners, when somebody won
  const win = g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1; let best = null, top = -1;
  for (const r of g.box.players.values()) {
    if (win >= 0 && r.team !== win) continue;
    const v = r.passYds * 0.045 + r.passTD * 4 - r.int * 3.5 - r.sacked * 0.6 + r.rushYds * 0.1 + r.rushTD * 5 + r.recYds * 0.1 + r.recTD * 5 + r.rec * 0.4 + r.tkl * 0.8 + r.sack * 3.5 + r.tfl + r.pick * 6 + r.pd * 1.5 + r.ff * 4;
    if (v > top) { top = v; best = r; }
  }
  return best;
}
/** The man the winners gather round when it is over: the one who decided it, if he is on the field. */
function finalHonour(sim) {
  const g = sim.game, p = sim.play; if (p.finalOf === g.box) return p.honour; p.finalOf = g.box; const win = g.score[0] === g.score[1] ? -1 : g.score[0] > g.score[1] ? 0 : 1, r = decider(g); if (win < 0) return p.honour = null;
  // He may have watched the last play from the sideline. He comes on while the picture is up in the stands.
  const eleven = sim.players.filter((q) => q.team === win), entry = r && sim.rosters[win].men.find((q) => q.num === r.num);
  let e = eleven.find((q) => r && q.num === r.num); if (!e) { e = eleven.find((q) => q.id !== sim.ball.carrier) || eleven[0]; if (entry) { loose(sim, e); dressEntity(e, entry); } } for (const q of sim.players) { q.ai.cheered = q.ai.joined = false; q.ai.place = undefined; }
  return p.honour = { by: e.id, kind: 'td', team: win };
}

/** Before the kick and at the half: three captains a side at midfield, everybody else along his own sideline. */
export function sidelineBrain(sim, e) {
  const i = e.id % 11, s = e.team === 0 ? -1 : 1, cap = i < 3 && sim.game.phase === 'coin'; _p.x = s * (cap ? 1.7 : FIELD.HALF_W - 1.6 - (i % 2) * 0.9); _p.z = cap ? (i - 1) * 1.05 : (i - 6.5) * 1.35; const yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2, key = 'S' + sim.game.phase;
  if (e.ai.huddle !== key) { if (sim.game.phase === 'coin') { resetForPlay(e); e.p.x = _p.x; e.p.z = _p.z; e.yaw = yaw; } e.ai.huddle = key; loose(sim, e); still(e); e.ai.calm = 1; }
  if (e.state === 'down' && !e.body) return setState(e, 'getup'); if (e.state !== 'up' || e.body) return;
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z); if (d > 0.3) seek(e, _p.x, _p.z, 3.4, { stop: true, yaw: d < 1.2 ? yaw : null }); else hold(e, yaw); eyes(e, 0, 1.6, 0, 0.6);
}

/** Phases 'dead' and 'final'. */
export function afterBrain(sim, e, dt = 1 / 60) {
  act(sim, e, dt); if (e.ai.calm && e.state === 'up' && !e.body && !e.act) { room(sim, e, e.ai.helps ?? -1); gently(e, dt); }
}
function act(sim, e, dt) {
  const g = sim.game, over = g.phase === 'final', t = over ? g.phaseT + 1 : g.phaseT, r = g.result, H = over ? finalHonour(sim) : honour(sim), hero = H ? sim.players[H.by] : null;
  if (t > 0.12 + (e.id % 5) * 0.06) loose(sim, e);
  const lift = !over && r && t > 0.55 ? pairs(sim, g) : null, his = lift && lift.find((q) => q.on === e.id && !q.done), mine = lift && lift.find((q) => q.by === e.id && q.done < 9);
  if (e.state === 'down' && !e.body) { // the man with the ball gets up as well; when somebody is on his way to pull him up he waits for the hand
    const h = his && sim.players[his.by]; if (e.stateT > 0.45 && !(h && h.state === 'up' && !h.body && away(e, h) > 1.05 && e.stateT < 1.5 && t < 3.2)) setState(e, 'getup'); return;
  }
  if (e.state !== 'up' || e.body) { // he comes up without hurry, and a big or a tired man takes his time
    if (t > 0.3 && !e.ai.calm) { relax(e, g); e.ai.lazy = clamp(0.38 * own(e, g, 10) + 0.12 * clamp01((e.mass - 100) / 35) + 0.2 * weary(e), 0, 0.5); } if (e.state === 'getup') e.stateT -= dt * (e.ai.lazy || 0); return;
  }
  e.ai.helps = mine ? mine.on : his ? his.by : -1; if (mine && !e.act && e !== hero) return help(sim, e, sim.players[mine.on], mine, t, dt);
  if (e.act) { hold(e, e.act.name === 'celebrate' ? e.yaw : null); return; }
  if (over ? !H : !r) return hold(e); if (!over && r.kick && !H) { if (e.ai.calm || !coast(sim, e, 3 + 2 * own(e, g, 2), dt)) { e.ai.calm = 1; hold(e); } return; }
  if (over && e.ai.cheered && g.phaseT % 5 < 0.02) e.ai.cheered = false;                      // they keep at it

  if (hero && e === hero && !e.ai.cheered) {
    const speed = hypot2(e.v.x, e.v.z), big = H.kind === 'td' || H.kind === 'turnover';
    if (big && speed > 2.2 && t < 1.1) { slow(e, Math.max(1.5, speed - 0.14)); return; }        // run it out
    if (!big && !e.ai.calm && coast(sim, e, 5, dt)) return; e.ai.calm = 1;
    if (H.kind === 'first') { hold(e, unhurried(e, g.dir > 0 ? 0 : Math.PI, 0.12)); if (speed < 1) { startAct(e, 'signalFirst', 1.5); e.ai.cheered = true; } return; }
    hold(e, big ? headingOf(-e.p.x, -e.p.z * 0.6) : null); if (speed < 1.2) cheer(e); return;
  }
  if (over && e === hero) { hold(e, headingOf(-e.p.x, -e.p.z * 0.6)); return; }
  if (hero && e.team === H.team && e !== hero) {
    // the nearest ones come to him: how many depends on how much it was worth
    const want = H.kind === 'td' || H.kind === 'turnover' ? 6 : H.kind === 'sack' || H.kind === 'big' ? 3 : 1, mine = hypot2(e.p.x - hero.p.x, e.p.z - hero.p.z); let ahead = 0;
    for (const o of sim.players) if (o !== e && o !== hero && o.team === e.team && o.onField) { const q = hypot2(o.p.x - hero.p.x, o.p.z - hero.p.z); if (q < mine || (q === mine && o.id < e.id)) ahead++; }
    if ((ahead < want || e.ai.joined) && mine < 30) {
      e.ai.joined = true; const a = e.ai.place ??= want > 3 ? headingOf(-hero.p.x, -hero.p.z * 0.6) + 1.35 + Math.min(5, ahead) / 5 * 3.58 : Math.atan2(e.p.x - hero.p.x, e.p.z - hero.p.z), /* a crowd leaves the side he faces open */ ring = 1.25 + (e.id % 3) * 0.3, x = hero.p.x + Math.sin(a) * ring, z = hero.p.z + Math.cos(a) * ring, d = hypot2(x - e.p.x, z - e.p.z), face = headingOf(hero.p.x - e.p.x, hero.p.z - e.p.z);
      eyes(e, hero.p.x, 1.7, hero.p.z);
      if (d > 0.5) { _p.x = x; _p.z = z; if (d > 2) skirt(sim, e, _p, hero.id); seek(e, _p.x, _p.z, H.kind === 'td' || H.kind === 'turnover' ? 6 : 4, { stop: true, yaw: d < 1.5 ? face : null }); return; }
      if (!e.ai.calm) relax(e, g); hold(e, unhurried(e, face, 0.12)); if (!e.ai.cheered && mine < 2.6 && (e.id + g.playNo) % 3 !== 0) cheer(e); return;
    }
  }
  // The rest. He runs it out, stands and looks where the ball went down, then goes back: one walks, one jogs, one has his hands on his hips.
  if (t < 0.06 + own(e, g, 1) * 0.3 && !e.ai.calm) return;
  const beaten = hero && e.team !== H.team && H.kind !== 'first', tired = weary(e), big = clamp01((e.mass - 100) / 35), by = r && r.by >= 0 ? sim.players[r.by] : null, bx = by ? by.p.x : sim.ball.p.x, bz = by ? by.p.z : sim.ball.p.z, near = hypot2(bx - e.p.x, bz - e.p.z);
  if (!e.ai.calm) {
    eyes(e, bx, 0.8, bz, 0.8); if (coast(sim, e, 2.6 + 3.4 * own(e, g, 2), dt)) return; relax(e, g);
  }
  const stay = 0.75 + own(e, g, 3) * 1.7 + (near < 4 ? 0.35 : 0) + (e.ai.off ? 0.2 : 0);
  if (t < stay) {
    const h = headingOf(bx - e.p.x, bz - e.p.z); if (own(e, g, 4) < 0.16) eyes(e, e.p.x * 0.5, 15, g.dir * 75, 0.7); else eyes(e, bx, by && lies(by) ? 0.5 : 1.4, bz, 0.9);
    const off = e.ai.off; if (off && hypot2(off.x - e.p.x, off.z - e.p.z) > 0.15) { seek(e, off.x, off.z, 1.1, { stop: true, yaw: e.yaw, sprint: 0 }); return; } // off his man
    if (near < 1.55 && by && lies(by)) { seek(e, e.p.x - Math.sin(h) * 0.8, e.p.z - Math.cos(h) * 0.8, 0.9, { yaw: unhurried(e, h), sprint: 0 }); return; }            // gives them room
    hold(e, unhurried(e, h, 0.035)); return;
  }
  if (over) { _p.x = (e.team === 0 ? -1 : 1) * (FIELD.HALF_W - 2); _p.z = clamp(e.p.z, -12, 12); _p.yaw = 0; } else place(sim, e, _p); const d = hypot2(_p.x - e.p.x, _p.z - e.p.z), yaw = _p.yaw;
  if (d < 0.4) { hold(e, unhurried(e, yaw)); return; } if (d > 1.5) skirt(sim, e, _p, -1, 1.0);
  const walks = beaten || own(e, g, 4) < 0.28 + 0.3 * big + 0.4 * tired; stroll(e, _p.x, _p.z, walks && d < 16 ? 1.15 + 0.6 * own(e, g, 9) : 2.3 + 1.2 * own(e, g, 9), d < 1.3 ? yaw : null);
  if (beaten) eyes(e, e.p.x + Math.sin(e.yaw) * 2.2, 0.2, e.p.z + Math.cos(e.yaw) * 2.2, 0.8); else eyes(e, sim.ball.p.x, 1.2, sim.ball.p.z, 0.4);
}
const weary = (e) => 1 - clamp01((e.stamina ?? 1) * 1.3);
/** The play is over for him: how he stands about. */
function relax(e, g) { e.ai.calm = 1; const k = own(e, g, 7) + 0.35 * weary(e); e.ai.idle ??= k > 1 ? 'knees' : k > 0.62 ? 'handsOnHips' : k > 0.55 ? 'folded' : 'stand'; }
function slow(e, v) { const s = hypot2(e.v.x, e.v.z) || 1; seek(e, e.p.x + e.v.x / s * 4, clamp(e.p.z + e.v.z / s * 4, -FIELD.END_Z + 1.2, FIELD.END_Z - 1.2), v); }
