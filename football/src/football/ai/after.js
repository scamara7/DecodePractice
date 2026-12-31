// Between the whistle and the next play: men get off the pile, the one who made the play enjoys it, his team mates
// come to him, everybody else jogs to the huddle. Nothing here decides anything about the game.
import { TIMES } from '../../anim/action-times.js';
import { hold, seek, eyes, skirt } from './common.js';
import { dressEntity, resetForPlay, setState, startAct } from '../../sim/player.js';
import { part } from '../../sim/blocks.js';
import { letGo, BEATEN } from '../../sim/tackle.js';
import { PART } from '../../sim/body.js';
import { headingOf, hypot2, clamp, clamp01, lerp, smoothstep, wrap } from '../../core/math.js';
import { BALL, FIELD, YD } from '../../core/units.js';

const _p = { x: 0, z: 0 };

/** What there is to celebrate: { by, kind } or null. kind: 'td' 'turnover' 'sack' 'stop' 'first' 'big', 'hit' for a man who has thrown another through the air. */
export function honour(sim) {
  const p = sim.play, r = sim.game.result; if (!r) return null; if (p.honourOf === r) return p.honour; p.honourOf = r; const by = r.by >= 0 ? r.by : -1, T = p.tackler ?? -1; let h = null;
  if (r.kick && r.why !== 'touchdown') h = p.special?.good && p.special.kind === 'fieldgoal' ? { by, kind: 'big' } : null;
  else if (r.why === 'touchdown') h = { by, kind: 'td' };
  else if (r.turnover) h = { by, kind: 'turnover' };
  else if (T >= 0 && r.why === 'down' && !p.thrown && by === p.qb && r.yards < 0 && p.off?.kind !== 'run') h = { by: T, kind: 'sack' };
  else if (T >= 0 && r.why === 'down' && !r.first && (r.yards < -1.5 || sim.game.down > 3)) h = { by: T, kind: 'stop' };
  else if (by >= 0 && r.yards >= 15) h = { by, kind: 'big' };
  else if (p.struck && p.struck.on === by && p.struck.J > BEATEN && r.why === 'down' && !r.first && r.yards < 7) h = { by: p.struck.by, kind: 'hit' }; // (nobody flexes over a first down)
  else if (by >= 0 && r.first) h = { by, kind: 'first' };
  if (h && h.by >= 0) h.team = sim.players[h.by].team; else h = null;
  return p.honour = h;
}

/** Seconds after the whistle until the graphics come. A score is seen first: he crosses the line, runs it out, the arms go up and the stands with them. */
export const CARD = 0.25;
export function cardAt(sim) { const r = sim.game.result, me = sim.settings.user; return !r ? CARD : r.why === 'touchdown' ? me === null || honour(sim)?.team === me ? 1.35 : 0.7 : r.turnover ? 0.6 : CARD; }
/** So long after a touchdown's graphic the picture belongs to the man who scored: what he has thought up for it begins then, and not before. */
export const SOLO = 0.85;

// ---- what the whistle does to people
/** The joy of each occasion. A touchdown has ten of them and goes through them all before one comes again; those that begin with td have the ball in the hand. */
const JOY = {
  td: ['tdSpike', 'joyFlex', 'tdSlide', 'tdLift', 'joyBump', 'tdGift', 'joyDance', 'joyLoud', 'tdShow', 'joyHammer'], turnover: ['tdShow', 'joyLoud', 'joyDance', 'joyFlex', 'joyJump'],
  sack: ['joyStomp', 'joyFlex', 'joyHammer', 'joyLoud', 'joyDance', 'joyPound'], stop: ['joyPump', 'joyLoud', 'joyStomp', 'joyPound'], hit: ['joyFlex', 'joyLoud', 'joyStomp', 'joyHammer'], big: ['joyPound', 'joyPump', 'joyFlex', 'joyLoud'], first: ['firstDown'],
};
const WORTH = { td: 3, turnover: 3, sack: 2, stop: 2, hit: 2, big: 2, first: 1 };
/** These only need his arms: he goes on with where he is going. */
const WALKING = new Set(['armsUp', 'clapping', 'pointing', 'noFlag']);
function cheer(e, clip, o) { const b = clip.startsWith('td') && e.hasBall; e.ai.cheered = true; e.ai.strut = false; e.stance = null; startAct(e, 'celebrate', TIMES[clip].dur, { clip, side: b ? e.ai.ballArm === 'L' ? 'R' : 'L' : (e.id + (o?.turn || 0)) % 2 ? 'R' : 'L', yaw: e.yaw, v0: hypot2(e.v.x, e.v.z), ...o }); }
/** The ball leaves the hand of a man who has no more use for it. (a, b, y: ahead of him, to his left and up, from his feet; the rest is speed.) */
function release(sim, e, a, b, y, va, vb, vy, kind = 'fumble') {
  const B = sim.ball, s = Math.sin(e.yaw), c = Math.cos(e.yaw); if (B.state !== 'held' || B.holder !== e.id) return; e.hasBall = false; B.state = 'loose'; B.live = false; B.holder = B.to = -1; B.kind = kind; B.bounces = 0; B.tumble = 9;
  B.p.x = e.p.x + s * a + c * b; B.p.z = e.p.z + c * a - s * b; B.p.y = Math.max(BALL.B, y * (e.ph.scale || 1)); B.v.x = s * va + c * vb; B.v.z = c * va - s * vb; B.v.y = vy;
}
/** While he celebrates: the ball into the turf or up to the stands, a slide on the knees that runs out, two men who jump at each other. */
function enjoy(sim, e) {
  const A = e.act, T = A.clip ? TIMES[A.clip] : null, L = A.side === 'R' ? 1 : -1, was = A.t - 1 / 60; let v = 0;
  if (T?.release && e.hasBall && A.t >= T.release && was < T.release + 0.1) { if (A.clip === 'tdSpike') release(sim, e, 0.62, 0.12 * L, 1.0, 1.6, 0.4 * L, -14); else { const out = Math.abs(e.p.x) > 14, h = out ? Math.sign(e.p.x) * Math.PI / 2 : e.p.z > 0 ? 0 : Math.PI; release(sim, e, 0.26, 0.3 * L, 2.1, Math.cos(h - e.yaw) * 10, Math.sin(h - e.yaw) * 10, 9.5, 'pass'); } }
  else if (e.hasBall && A.clip?.startsWith('joy') && A.t > 0.05) release(sim, e, 0.1, 0.42 * L, 1.0, 0.3, 0.5 * L, -0.4); // for this he needs both hands: he lets it drop
  if (A.clip === 'tdSlide') v = A.v0 * Math.max(0, 1 - A.t / 1.0); else if (A.clip === 'joyBump') v = A.t < 0.38 ? 1.5 : A.t < 0.62 ? -0.8 : 0;
  hold(e, A.yaw ?? null); if (v) { e.cmd.x = Math.sin(A.yaw) * v; e.cmd.z = Math.cos(A.yaw) * v; }
}
/** Who does what in the first second, drawn up once when the play is over: who jumps, who claps, who points at the man who did it, who throws his fist at the grass. id -> { clip, at, done } */
function cast(sim, g, H) {
  const p = sim.play, r = g.result; if (p.castOf === r) return p.cast; p.castOf = r; const C = p.cast = {}, by = r.by >= 0 ? sim.players[r.by] : null, spot = by ? by.p : sim.ball.p, worth = H ? WORTH[H.kind] : 0, D = (e) => hypot2(e.p.x - spot.x, e.p.z - spot.z), missed = r.why === 'incomplete';
  const give = (e, clip, at) => { if (e && !C[e.id] && e.state === 'up' && !e.body) C[e.id] = { clip, at: at + 0.2 * own(e, g, 15), done: false }; }, team = (t) => sim.players.filter((e) => e.onField && e.team === t && e.state === 'up' && !e.body && e.id !== H?.by).sort((a, b) => D(a) - D(b)), off = p.offTeam;
  if (worth > 1) {
    const gave = H.kind === 'hit' && r.yards >= 3; // a big hit, but the yards are gone: that is a matter for him and whoever stands beside him
    team(H.team).forEach((e, i) => { const k = own(e, g, 16), d = D(e); if (!gave || i < 2 && d < 6) give(e, d > 10 ? (k < 0.45 ? 'armsUp' : k < 0.75 ? 'clapping' : 'pointing') : i < 4 ? ['joyJump', 'joyPump', 'armsUp', 'joyLoud', 'joyJump'][Math.floor(k * 5)] : k < 0.5 ? 'armsUp' : k < 0.8 ? 'clapping' : 'pointing', 0.05 + Math.min(0.4, d * 0.025)); });
    if (!gave) team(1 - H.team).slice(0, 3).forEach((e, i) => { if (i === 0 || own(e, g, 16) < 0.4) give(e, 'damn', 0.15 + 0.2 * i); });
  } else if (worth) { // the chains move: the one who already looks down the field says so
    const A = team(H.team), way = g.dir > 0 ? 0 : Math.PI, turned = (e) => Math.abs(wrap(way - e.yaw)); give(A.filter((e) => D(e) < 12).sort((a, b) => D(a) + 6 * turned(a) - D(b) - 6 * turned(b))[0], 'firstDown', 0.1); A.slice(0, 6).forEach((e) => { const k = own(e, g, 16); if (k < 0.6) give(e, k < 0.42 ? 'clapping' : 'pointing', 0.15); });
  } else if (missed) {
    const to = sim.players[p.thrown?.to], dd = to ? team(1 - off).sort((a, b) => away(a, to) - away(b, to)) : []; if (to && dd[0] && away(dd[0], to) < 3.2) { give(dd[0], 'noGood', 0.12); if (dd[1]) give(dd[1], own(dd[1], g, 16) < 0.5 ? 'pointing' : 'clapping', 0.2); }
    if (to) { const k = own(to, g, 16); give(to, k < 0.4 ? 'noFlag' : 'damn', 0.25); } const q = sim.players[p.qb]; if (own(q, g, 16) < 0.55) give(q, 'damn', 0.2);
  } else if (r.why === 'penalty') { // everybody looks at the one man; the one across from him has seen it too
    const q = sim.players[g.lastFlag?.who ?? -1]; if (q) { const A = team(1 - q.team).sort((a, b) => away(a, q) - away(b, q)), M = team(q.team).sort((a, b) => away(a, q) - away(b, q)).filter((e) => e !== q); give(q, own(q, g, 16) < 0.6 ? 'damn' : 'noFlag', 0.35); give(A[0], 'pointing', 0.05); if (A[1]) give(A[1], 'clapping', 0.4); if (M[0]) give(M[0], own(M[0], g, 16) < 0.5 ? 'damn' : 'clapping', 0.7); give(sim.players[p.qb], 'clapping', 0.8); }
  } else { const A = team(off).slice(0, 5), B = team(1 - off).slice(0, 4); for (const e of A) if (own(e, g, 16) < (r.yards > 5 ? 0.5 : 0.2)) give(e, 'clapping', 0.3); if (r.yards < 2.5 && B[0]) give(B[0], own(B[0], g, 16) < 0.6 ? 'joyPump' : 'joyLoud', 0.15); }
  return C;
}

/** Where a man stands in the huddle: a ring behind the ball for the offense, a looser one for the defense. */
function place(sim, e, out) {
  const g = sim.game, off = e.team === g.possession, dir = g.dir, i = e.id % 11;
  if (off) { const a = i === 0 ? 0 : (0.75 + (i - 1) / 9 * 4.78), r = i === 0 ? 0.9 : 1.75 + (i % 2) * 0.2; out.x = clamp(g.ballX, -18, 18) + Math.sin(a) * r; out.z = g.los - dir * (7.5 - Math.cos(a) * r); out.yaw = headingOf(-Math.sin(a), -Math.cos(a) * dir); } else { out.x = clamp(g.ballX, -18, 18) + (i - 5) * 1.5 + ((i * 7) % 5) * 0.22; out.z = g.los + dir * (4 + ((i * 5) % 7) * 0.75); out.yaw = dir > 0 ? Math.PI : 0; }
  const lim = FIELD.END_Z - 1.5; out.z = clamp(out.z, -lim, lim); return out;
}

/**
 * Where he goes when nobody huddles: to his own side of the ball, spread out, in the order in which they stand now, so that nobody has
 * to go through a team mate. After a kick or when the ball changes hands both teams leave for their benches. After a flag before the snap
 * they line up again as they were, some yards on.
 */
function home(sim, e, out) {
  const g = sim.game, p = sim.play, r = g.result; if (!sim.settings.quick || !r) return place(sim, e, out);
  if (p.lanesOf !== r) { p.lanesOf = r; p.lanes = []; for (const t of [0, 1]) sim.players.filter((q) => q.onField && q.team === t).sort((a, b) => a.p.x - b.p.x || a.id - b.id).forEach((q, k, all) => { p.lanes[q.id] = k - (all.length - 1) / 2; }); }
  const k = p.lanes[e.id] ?? 0, by = r.by >= 0 ? sim.players[r.by].p : sim.ball.p, lim = FIELD.END_Z - 1.5, side = (e.team === p.offTeam ? -1 : 1) * p.dir;
  const n = r.why === 'penalty' && g.up?.next === 'scrimmage' && g.up.t === p.offTeam ? g.up : null, los = n ? p.dir * (n.spot - 50) * YD : by.z, was = e.ai.home;
  if (n && !r.t && was && g.lastFlag?.when === 'dead') { out.x = was.x; out.z = clamp(was.z + los - p.losZ, -lim, lim); out.yaw = was.yaw; return out; }
  if (!n && (r.kick || r.turnover)) { out.x = (e.team === 0 ? -1 : 1) * (FIELD.HALF_W + 1); out.z = clamp(by.z * 0.7 + k * 1.7, -24, 24); out.yaw = headingOf(-out.x, 0); return out; }
  out.x = clamp(by.x * 0.8 + k * 2.4, -FIELD.HALF_W + 1, FIELD.HALF_W - 1); out.z = clamp(los + side * (5 + 3.5 * own(e, g, 13)), -lim, lim); out.yaw = side > 0 ? headingOf(0, -p.dir) : headingOf(0, p.dir); return out;
}

/** The whistle: everybody lets go of everybody. Two men who were locked up push off each other and take a step back. */
function loose(sim, e) {
  e.block = e.rush = e.tackle = null; if (e.hold) letGo(sim, e.hold, false); if (!e.engaged) return;
  const g = e.engaged.lead || e.engaged; for (const [a, b] of [[g.o, g.d], [g.d, g.o]]) { const x = a.p.x - b.p.x, z = a.p.z - b.p.z, l = hypot2(x, z) || 1, r = 0.55 + (a.id % 4) * 0.2; a.ai.off = { x: a.p.x + x / l * r, z: a.p.z + z / l * r }; } part(g);
}

/** A number from 0 to 1 that is this man's own on this play: no two do the same thing after the whistle. */
export const own = (e, g, k) => { const v = (e.id + 1) * (0.618 + 0.1371 * k) + g.playNo * (0.3819 + 0.0713 * k); return v - Math.floor(v); };
const away = (a, b) => hypot2(a.p.x - b.p.x, a.p.z - b.p.z);
/** Room for the arms: nobody on his feet within a metre. Until then he steps back first. */
const clear = (sim, e) => !sim.players.some((o) => o !== e && o.onField && !lies(o) && away(o, e) < 1);
const lies = (e) => !!e.body || e.state === 'down' || e.state === 'getup';
/** Nobody with time on his hands slams on the brakes or turns on his heel: his speed changes by no more than a walker's three metres a second, every second. */
function gently(e, dt, rate = 3.2) { const x = e.cmd.x - e.v.x, z = e.cmd.z - e.v.z, d = hypot2(x, z), most = rate * dt; if (d > most) { e.cmd.x = e.v.x + x / d * most; e.cmd.z = e.v.z + z / d * most; } }
/** Turns on the spot without hurry. */
const unhurried = (e, h, most = 0.05) => e.yaw + clamp(wrap(h - e.yaw), -most, most);
/** Walks or jogs somewhere like a man with time: gathers speed over a few steps and comes round while he goes. */
function stroll(e, x, z, v, yaw = null) {
  const h = headingOf(x - e.p.x, z - e.p.z), a = Math.abs(wrap(h - e.yaw)), top = v * (1 - 0.8 * smoothstep(0.7, 2.1, a)); e.ai.pace = Math.min(top, (e.ai.pace ?? hypot2(e.v.x, e.v.z)) + 0.055);
  return seek(e, x, z, Math.min(e.ai.pace, 2.1 * Math.sqrt(hypot2(x - e.p.x, z - e.p.z))), { stop: true, yaw: unhurried(e, yaw ?? h, 0.08), sprint: 0 });
}
/** Runs it out: shorter and shorter steps round whoever stands there, never a dead stop. False once he has slowed to a walk. */
function coast(sim, e, rate, dt) {
  const s = hypot2(e.v.x, e.v.z); let v = e.ai.run = Math.min(e.ai.run ?? s, s + 0.4) - rate * dt; if (v < 0.8 || s < 0.5) { e.ai.pace = Math.max(0, Math.min(s, v)); return false; }
  for (const o of sim.players) if (o !== e && o.onField && lies(o)) { const x = o.p.x - e.p.x, z = o.p.z - e.p.z, d = hypot2(x, z); if (d < 2.4 && x * e.v.x + z * e.v.z > 0.5 * d * s) v = e.ai.run = Math.min(v, Math.max(0.6, (d - 1) * 2.4)); } // not into the pile
  const lim = FIELD.END_Z - 1.2; _p.x = clamp(e.p.x + e.v.x / s * 3, -FIELD.HALF_W - 1, FIELD.HALF_W + 1); _p.z = clamp(e.p.z + e.v.z / s * 3, -lim, lim); if (v > 2) skirt(sim, e, _p); seek(e, _p.x, _p.z, v, { sprint: 0 }); return true;
}

/** Runs it out past the heap, never into it, and bends toward his own side, slower with every step. False once he only walks. */
function runOut(sim, e, bx, bz, rate, dt) {
  const s = hypot2(e.v.x, e.v.z), g = sim.game; let v = e.ai.run = Math.min(e.ai.run ?? s, s + 0.4) - rate * dt; if (v < 1.6 || s < 0.8) { e.ai.pace = Math.max(0, Math.min(s, v)); return false; }
  const goes = headingOf(e.v.x, e.v.z), x = bx - e.p.x, z = bz - e.p.z, d = hypot2(x, z) || 1, heap = headingOf(x, z), off = wrap(goes - heap), pass = Math.asin(Math.min(1, (2.3 + 1.6 * own(e, g, 12)) / d)); home(sim, e, _p);
  const h = d < 9 && Math.abs(off) < pass ? heap + (off || (e.id % 2 ? 1 : -1) * 0.01 > 0 ? 1 : -1) * pass : goes + clamp(wrap(headingOf(_p.x - e.p.x, _p.z - e.p.z) - goes), -0.8, 0.8), lim = FIELD.END_Z - 1.2;
  _p.x = clamp(e.p.x + Math.sin(h) * 3, -FIELD.HALF_W - 1, FIELD.HALF_W + 1); _p.z = clamp(e.p.z + Math.cos(h) * 3, -lim, lim); if (v > 2) skirt(sim, e, _p, -1, 1.0); seek(e, _p.x, _p.z, v, { sprint: 0 }); return true;
}

/** Who pulls whom up: the nearest man on his feet goes to a team mate lying there, to the one who took the big hit first, then to the one with the ball. [{ on, by, done }] */
function pairs(sim, g) {
  const p = sim.play; if (p.liftOf === g.result) return p.lift; p.liftOf = g.result; const L = p.lift = [], by = g.result.by, hurt = p.struck && p.struck.J > BEATEN ? p.struck.on : -1, busy = new Set();
  for (const o of sim.players.filter((e) => e.onField && lies(e)).sort((a, b) => (b.id === hurt) - (a.id === hurt) || (b.id === by) - (a.id === by) || a.id - b.id)) {
    if (L.length > (sim.settings.quick ? 1 : 2) || own(o, g, 5) > (o.id === by ? 0.92 : 0.6)) continue; let best = null, near = 7.5;
    for (const q of sim.players) { if (q.team !== o.team || !q.onField || q.state !== 'up' || q.body || busy.has(q.id)) continue; const d = hypot2(q.p.x + q.v.x * 0.6 - o.p.x, q.p.z + q.v.z * 0.6 - o.p.z) + own(q, g, 6) * 2; /* where he will be when he has slowed down */ if (d < near) { near = d; best = q; } }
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
  let x, z; if (o.body) { e.ai.idle ??= own(e, sim.game, 7) < 0.4 ? 'knees' : 'handsOnHips'; const l = D || 1, /* until the others are off him he has to wait */ r = Math.max(1.3, Math.min(D, 1.8)); x = o.p.x - (o.p.x - e.p.x) / l * r; z = o.p.z - (o.p.z - e.p.z) / l * r; q.side = undefined; }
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
const LANE = 1.15; // half the width of the way that stays free between the lens and the man on the ground (m)
/**
 * Nobody stands on a man who lies there, and nobody crowds another one: men with time leave each other room.
 * Bends the command of this tick away from whoever is too close (skip: the one he is just helping; much: less on the last steps to him).
 */
function room(sim, e, skip = -1, much = 1) {
  let x = 0, z = 0; for (const o of sim.players) {
    if (o === e || o.id === skip || !o.onField) continue; const dx = e.p.x - o.p.x, dz = e.p.z - o.p.z; if (dx * dx + dz * dz > 5) continue; const b = o.body, flat = lies(o); let px = o.p.x, pz = o.p.z, r = 1.45, k = 3;
    if (flat) { // the line from his feet to his helmet
      let ax, az, bx, bz; if (b) { ax = (b.X[PART.shinL * 3] + b.X[PART.shinR * 3]) / 2; az = (b.X[PART.shinL * 3 + 2] + b.X[PART.shinR * 3 + 2]) / 2; bx = b.X[PART.head * 3]; bz = b.X[PART.head * 3 + 2]; } else { const l = 0.8 * (o.state === 'getup' ? 1 - 0.8 * clamp01(o.stateT) : 1), c = Math.sin(o.yaw) * l, f = Math.cos(o.yaw) * l; ax = px - c; az = pz - f; bx = px + c; bz = pz + f; }
      const ux = bx - ax, uz = bz - az, u = clamp01(((e.p.x - ax) * ux + (e.p.z - az) * uz) / (ux * ux + uz * uz || 1)); px = ax + ux * u; pz = az + uz * u; r = 0.85; k = 4;
    } else if (o.engaged) continue;
    const mx = e.p.x - px, mz = e.p.z - pz, d = hypot2(mx, mz); if (d >= r || d < 1e-3) continue; x += mx / d * (r - d) * k; z += mz / d * (r - d) * k;
  }
  const g = sim.game, h = g.phase === 'dead' && g.phaseT < 4 && sim.settings.user !== null && sim.players[g.result?.by >= 0 ? g.result.by : g.result?.thrown?.to ?? -1]; // the man the play was about (or the one the pass was meant for): he who steers looks at him now, and nobody stands in his line of sight. A step to the side is enough
  if (h && h !== e && h.id !== skip) { const l = sim.userCmd?.camYaw || 0, lx = -Math.sin(l), lz = -Math.cos(l), dx = e.p.x - h.p.x, dz = e.p.z - h.p.z, a = dx * lx + dz * lz, b = dx * lz - dz * lx, w = LANE - Math.abs(b); if (w > 0 && a > 0.15 && a < 8) { const s = (b < 0 ? -1 : 1) * w * 2.6; x += s * lz; z -= s * lx; } }
  const m = hypot2(x, z); if (m < 0.06) return; const c = Math.min(1, 1.6 / m) * much; e.cmd.x += x * c; e.cmd.z += z * c; if (e.cmd.yaw === null) e.cmd.yaw = unhurried(e, e.yaw);
}

/** Phase 'playcall'. The picture has just been cut, so whoever is a long way off may simply be there. */
export function huddleBrain(sim, e, dt = 1 / 60) {
  const g = sim.game, key = (g.quarter * 100 + g.box.drives.length) * 1000 + g.playNo; /* a new quarter: the other end of the field */ place(sim, e, _p);
  if (e.ai.huddle !== key) {
    loose(sim, e); still(e); if (e.holds) while (e.holds.length) letGo(sim, e.holds[0], false);
    if (e.body || e.state !== 'up' || e.act || hypot2(e.p.x - _p.x, e.p.z - _p.z) > 8) {
      if (sim.ball.holder === e.id) { sim.ball.state = 'dead'; sim.ball.holder = -1; } if (e.body) e.body.reset(); const slot = e.assign; resetForPlay(e); e.assign = slot;
      e.p.x = _p.x; e.p.z = _p.z; e.yaw = _p.yaw; e.cut = true;
    }
    e.ai.huddle = key; e.ai.calm = 1;
  }
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z);
  if (d > 0.25) stroll(e, _p.x, _p.z, 2.4 + own(e, g, 9) * 1.2, d < 1.2 ? _p.yaw : null); else hold(e, unhurried(e, _p.yaw)); if (!e.act) gently(e, dt);
  eyes(e, g.ballX, 1.5, g.los - g.dir * 7, 0.5);
}

/** The row in the box score that decided the game: yards, scores and plays on defense on one scale, a little extra for winning. */
export function decider(g, team) { // of the winners, when somebody won, or of one team
  const win = team ?? (g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1); let best = null, top = -1;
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
  if (e.ai.huddle !== key) { if (sim.game.phase === 'coin') { resetForPlay(e); e.p.x = _p.x; e.p.z = _p.z; e.yaw = yaw; e.cut = true; } e.ai.huddle = key; loose(sim, e); still(e); e.ai.calm = 1; }
  if (e.state === 'down' && !e.body) return setState(e, 'getup'); if (e.state !== 'up' || e.body) return;
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z); if (d > 0.3) seek(e, _p.x, _p.z, 3.4, { stop: true, yaw: d < 1.2 ? yaw : null }); else hold(e, yaw); eyes(e, 0, 1.6, 0, 0.6);
}

/** Phases 'dead' and 'final'. */
export function afterBrain(sim, e, dt = 1 / 60) {
  act(sim, e, dt); if (e.state !== 'up' || e.body || e.act && !WALKING.has(e.act.clip)) return; if ((e.ai.calm || hypot2(e.v.x, e.v.z) < 2.6) && !(e.ai.armed && !e.ai.last)) room(sim, e, e.ai.helps ?? -1, e.ai.near ? 0.35 : 1); if (e.ai.calm) gently(e, dt, e.ai.near ? 5 : 3.2); else if (e.ai.run !== undefined && !e.act) gently(e, dt, 5.5);
}
function act(sim, e, dt) {
  const g = sim.game, over = g.phase === 'final', t = over ? g.phaseT + 1 : g.phaseT, r = g.result, H = over ? finalHonour(sim) : honour(sim), hero = H ? sim.players[H.by] : null;
  if (t > 0.12 + (e.id % 5) * 0.06) loose(sim, e);
  const lift = !over && r && t > 0.55 ? pairs(sim, g) : null, his = lift && lift.find((q) => q.on === e.id && !q.done), mine = lift && lift.find((q) => q.by === e.id && q.done < 9);
  if (e.state === 'down' && !e.body) { // nobody stays lying there: he gets up as soon as the others are off him, and waits for a hand only when it is nearly there
    const h = his && sim.players[his.by], d = h ? away(e, h) : 9; if (e.stateT > (e === hero ? 0.05 : 0.12) && !(h && e !== hero && h.state === 'up' && !h.body && d > 1.05 && d < 1.9 && e.stateT < 0.25)) setState(e, 'getup'); return;
  }
  if (e.state !== 'up' || e.body) { // he comes up without hurry, and a big or a tired man takes his time
    if (t > 0.3 && !e.ai.calm) { if (e !== hero) relax(e, g, !!hero && e.team !== H.team && WORTH[H.kind] > 1); e.ai.lazy = e === hero ? -0.6 : clamp(0.38 * own(e, g, 10) + 0.12 * clamp01((e.mass - 100) / 35) + 0.2 * weary(e), 0, 0.5); } if (e.state === 'getup') e.stateT -= dt * (e.ai.lazy || 0); return;
  }
  e.ai.helps = mine ? mine.on : his ? his.by : -1; e.ai.near = !!mine && away(e, sim.players[mine.on]) < 3; if (mine && !e.act && e !== hero) return help(sim, e, sim.players[mine.on], mine, t, dt);
  if (e.act && !WALKING.has(e.act.clip)) return enjoy(sim, e); if (over ? !H : !r) return hold(e);
  const c = over ? null : cast(sim, g, H)[e.id]; if (c && !c.done && t > c.at && !e.act && (WALKING.has(c.clip) || t > c.at + 0.8 || clear(sim, e))) { c.done = true; cheer(e, c.clip, { turn: g.playNo }); return; }
  if (over && e.ai.cheered && g.phaseT % 5 < 0.02) e.ai.cheered = false;                      // they keep at it

  const solo = !over && H?.kind === 'td' ? cardAt(sim) + SOLO - 0.05 : 0;
  if (hero && e === hero && !e.ai.cheered) {
    const speed = hypot2(e.v.x, e.v.z), big = H.kind === 'td' || H.kind === 'turnover', joy = e.ai.joy ??= choose(sim, e, H, speed), field = headingOf(-e.p.x, -e.p.z * 0.6);
    if (joy === 'tdSlide' && t > 0.12) { cheer(e, joy, { yaw: headingOf(e.v.x, e.v.z) }); if (solo) { e.ai.cheered = false; e.ai.armed = true; e.ai.joy = own(e, g, 18) < 0.5 ? 'joyFlex' : 'joyLoud'; } return; }
    if (t < solo) { // first he has the whole stadium: he runs it out, arms up, and turns round to it
      if (!e.ai.armed && t > 0.1) { e.ai.armed = true; cheer(e, 'armsUp'); e.ai.cheered = false; } e.ai.pace = Math.min(e.ai.pace ?? speed, speed + 0.3) - 0.08; if (e.ai.pace > 1.2) slow(e, e.ai.pace); else hold(e, unhurried(e, field, 0.12)); return;
    }
    if (big && speed > (joy.startsWith('td') ? 1.6 : 3.4) && t < 1.2) { slow(e, Math.max(1.2, speed - 0.17)); return; }        // run it out: what the arms do can begin while the legs still slow down
    if (!big && !e.ai.calm && coast(sim, e, 5, dt)) return; e.ai.calm = 1;
    if (H.kind === 'first') { hold(e, unhurried(e, g.dir > 0 ? 0 : Math.PI, 0.12)); if (speed < 1) cheer(e, joy); return; }
    if (joy === 'joyBump') { // somebody comes running at him; when he is near enough both of them jump
      const q = sim.players[e.ai.mate], to = headingOf(q.p.x - e.p.x, q.p.z - e.p.z); hold(e, to); if (away(e, q) < 1.95 && q.state === 'up' && !q.body) { cheer(e, joy, { yaw: to, side: 'L' }); cheer(q, joy, { yaw: to + Math.PI, side: 'L' }); } else if (t > Math.max(1.7, solo + 0.35)) e.ai.joy = 'joyFlex'; return;
    }
    hold(e, big ? field : null); if (speed < (joy.startsWith('td') ? 1.7 : 3.5)) cheer(e, joy, big ? { yaw: joy === 'tdGift' ? Math.abs(e.p.x) > 14 ? Math.sign(e.p.x) * Math.PI / 2 : e.p.z > 0 ? 0 : Math.PI : field } : null); return;
  }
  if (over && e === hero) { hold(e, headingOf(-e.p.x, -e.p.z * 0.6)); return; }
  if (solo && e === hero && t < solo + 3.6) { hold(e, unhurried(e, headingOf(-e.p.x, -e.p.z * 0.6))); if (!e.ai.last && !e.act) { e.ai.last = true; cheer(e, 'armsUp'); } return; } // they have come to him, and he takes it all in
  if (hero && e.team === H.team && e !== hero) {
    // the nearest ones come to him: how many depends on how much it was worth
    const want = H.kind === 'td' || H.kind === 'turnover' ? 6 : H.kind === 'sack' || H.kind === 'big' ? 3 : 1, mine = hypot2(e.p.x - hero.p.x, e.p.z - hero.p.z); let ahead = 0;
    for (const o of sim.players) if (o !== e && o !== hero && o.team === e.team && o.onField) { const q = hypot2(o.p.x - hero.p.x, o.p.z - hero.p.z); if (q < mine || (q === mine && o.id < e.id)) ahead++; }
    if (hero.ai.joy === 'joyBump' && hero.ai.mate === e.id && !hero.ai.cheered && (solo ? t > solo - 0.3 : !e.ai.cheered)) { seek(e, hero.p.x, hero.p.z, 5.5); eyes(e, hero.p.x, 1.7, hero.p.z); return; }
    if (solo && !e.ai.twice && t > solo + 0.25 + 0.7 * own(e, g, 18)) { e.ai.twice = true; if (mine < 3.4) e.ai.cheered = false; } // and once more with him, when the picture is there
    if ((ahead < want || e.ai.joined) && mine < 30) {
      e.ai.joined = true; const a = e.ai.place ??= want > 3 ? headingOf(-hero.p.x, -hero.p.z * 0.6) + 1.35 + Math.min(5, ahead) / 5 * 3.58 : Math.atan2(e.p.x - hero.p.x, e.p.z - hero.p.z), /* a crowd leaves the side he faces open, and room for what he does */ ring = (hero.act ? 1.75 : 1.15) + (e.id % 3) * 0.32, x = hero.p.x + Math.sin(a) * ring, z = hero.p.z + Math.cos(a) * ring, d = hypot2(x - e.p.x, z - e.p.z), face = headingOf(hero.p.x - e.p.x, hero.p.z - e.p.z);
      eyes(e, hero.p.x, 1.7, hero.p.z);
      if (d > 0.5) { _p.x = x; _p.z = z; if (d > 2) skirt(sim, e, _p, hero.id); seek(e, _p.x, _p.z, H.kind === 'td' || H.kind === 'turnover' ? 6 : 4, { stop: true, yaw: d < 1.5 ? face : null }); return; }
      if (!e.ai.calm) relax(e, g); hold(e, unhurried(e, face, 0.12)); if (!e.ai.cheered && mine < 2.6 && (solo ? t < solo || e.ai.twice : (e.id + g.playNo) % 3 !== 0)) cheer(e, ['joyJump', 'joyPump', 'armsUp', 'joyLoud', 'joyPound'][Math.floor(own(e, g, 17) * 5)], { turn: g.playNo }); return;
    }
  }
  // The rest. He runs it out and goes back: one walks, one jogs, one has his hands on his hips; a few who are not in the way stand and look.
  if (t < 0.05 + own(e, g, 1) * 0.15 && !e.ai.calm) return;
  const beaten = hero && e.team !== H.team && WORTH[H.kind] > 1, tired = weary(e), big = clamp01((e.mass - 100) / 35), by = r && r.by >= 0 ? sim.players[r.by] : null, bx = by ? by.p.x : sim.ball.p.x, bz = by ? by.p.z : sim.ball.p.z, near = hypot2(bx - e.p.x, bz - e.p.z);
  if (!e.ai.calm) {
    eyes(e, bx, 0.8, bz, 0.8); if (runOut(sim, e, bx, bz, 3 + 3 * own(e, g, 2), dt)) return; relax(e, g, beaten);
  }
  if (beaten) { // the moment belongs to the others: head down, away from it
    const dx = e.p.x - hero.p.x, dz = e.p.z - hero.p.z, d = hypot2(dx, dz) || 1; if (d < 11 && t > 0.2 + 0.5 * own(e, g, 3)) {
      const lim = FIELD.END_Z - 1.5; _p.x = clamp(e.p.x + dx / d * 5, -FIELD.HALF_W, FIELD.HALF_W); _p.z = clamp(e.p.z + dz / d * 3 - Math.sign(hero.p.z) * 4, -lim, lim); skirt(sim, e, _p, -1, 1.0); stroll(e, _p.x, _p.z, 1.4 + 0.9 * own(e, g, 9)); eyes(e, e.p.x + Math.sin(e.yaw) * 2.2, 0.2, e.p.z + Math.cos(e.yaw) * 2.2, 0.8); return;
    }
  }
  const quick = sim.settings.quick && !over, stay = quick ? (e.ai.off ? 0.45 : 0.1) + (own(e, g, 3) < 0.3 && near > 2.6 ? 1.2 * own(e, g, 5) : 0) : 0.75 + own(e, g, 3) * 1.7 + (near < 4 ? 0.35 : 0) + (e.ai.off ? 0.2 : 0);
  if (t < stay) {
    const h = headingOf(bx - e.p.x, bz - e.p.z); if (own(e, g, 4) < 0.16) eyes(e, e.p.x * 0.5, 15, g.dir * 75, 0.7); else eyes(e, bx, by && lies(by) ? 0.5 : 1.4, bz, 0.9);
    const off = e.ai.off; if (off && hypot2(off.x - e.p.x, off.z - e.p.z) > 0.15) { seek(e, off.x, off.z, 1.1, { stop: true, yaw: e.yaw, sprint: 0 }); return; } // off his man
    if (near < 1.55 && by && lies(by)) { seek(e, e.p.x - Math.sin(h) * 0.8, e.p.z - Math.cos(h) * 0.8, 0.9, { yaw: unhurried(e, h), sprint: 0 }); return; }            // gives them room
    hold(e, unhurried(e, h, 0.035)); return;
  }
  if (over) { _p.x = (e.team === 0 ? -1 : 1) * (FIELD.HALF_W - 2); _p.z = clamp(e.p.z, -12, 12); _p.yaw = 0; } else home(sim, e, _p); const d = hypot2(_p.x - e.p.x, _p.z - e.p.z), yaw = _p.yaw;
  if (d < 0.4) { hold(e, unhurried(e, yaw)); return; } if (d > 1.5) skirt(sim, e, _p, -1, 1.0);
  const walks = beaten || own(e, g, 4) < 0.28 + 0.3 * big + 0.4 * tired; stroll(e, _p.x, _p.z, walks && d < 16 ? 1.15 + 0.6 * own(e, g, 9) : 2.3 + 1.2 * own(e, g, 9), d < 1.3 ? yaw : null);
  if (beaten) eyes(e, e.p.x + Math.sin(e.yaw) * 2.2, 0.2, e.p.z + Math.cos(e.yaw) * 2.2, 0.8); else eyes(e, sim.ball.p.x, 1.2, sim.ball.p.z, 0.4);
}
const weary = (e) => 1 - clamp01((e.stamina ?? 1) * 1.3);
/** The play is over for him: how he stands about. */
function relax(e, g, sad = false) { e.ai.calm = 1; e.stance = null; const k = own(e, g, 7) + 0.35 * weary(e); e.ai.idle ??= k > 1 ? 'knees' : sad ? k > 0.72 ? 'handsOnHips' : k > 0.42 ? 'dejected' : k > 0.10 ? 'handsOnHead' : 'kneel' : k > 0.62 ? 'handsOnHips' : k > 0.55 ? 'folded' : 'stand'; }
/** What he has earned and chosen to do in the end zone (src/football/goals.js), if it is his man. */
const mine = (sim, e) => (e.team === sim.settings.user && sim.settings.joy) || '';
/** Which of the joys it is. A slide needs a run-up and grass, a jump needs a second man, the others a ball in the hand or none. */
function choose(sim, e, H, speed) {
  const g = sim.game, L = JOY[H.kind], n = L.length; if (H.kind !== 'td') { const j = L[Math.floor(own(e, g, 14) * n)]; return j.startsWith('td') && !e.hasBall ? 'joyLoud' : j; }
  let i = g.box.joy ?? Math.floor(own(e, g, 14) * n), j = ''; for (let k = 0; k < n; k++) {
    i = (i + 3) % n; j = k ? L[i] : mine(sim, e) || L[i]; if (j === 'tdSlide' ? speed < 4 || FIELD.END_Z - Math.abs(e.p.z + e.v.z * 0.6) < 0.5 || Math.abs(e.p.x + e.v.x * 0.6) > FIELD.HALF_W : j.startsWith('td') && !e.hasBall) continue;
    if (j === 'joyBump') { let near = 14; e.ai.mate = -1; for (const q of sim.players) if (q !== e && q.team === e.team && q.onField && q.state === 'up' && !q.body && away(q, e) < near) { near = away(q, e); e.ai.mate = q.id; } if (e.ai.mate < 0) continue; } break;
  }
  g.box.joy = i; return j;
}
function slow(e, v) { const s = hypot2(e.v.x, e.v.z) || 1; seek(e, e.p.x + e.v.x / s * 4, clamp(e.p.z + e.v.z / s * 4, -FIELD.END_Z + 1.2, FIELD.END_Z - 1.2), v); }
