// Coverage: man, zone with eyes on the quarterback, and what everyone does when the ball is thrown.
//
// One idea runs through all of it: a defender does not run to a spot, he keeps a relation to a man or an area that is
// itself moving. So he matches speed first and closes the gap second. What he matches is what he saw a moment ago.
import { clamp, clamp01, hypot2, lerp, headingOf } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { hold, yawTo, eyes, seek, glimpse, cutOff, skirt } from './common.js';
import { playBall, tipped } from './receivers.js';
import { timeToReach } from '../../sim/move.js';
import { speedOf } from '../../sim/player.js';

const TU = globalThis.TUC = { s0: 0.20, s1: -0.05, sm: 0.22, go: 0.10, near: 3.4, bend: 0.2, away: 0.045, wall: 1, t0: 1.0, dt: 0.8, tight: 0.95, wide: 8, on: 0.8, deep: 15, share: 1, far: 1.7, lead: 0.7, drive: 1, cross: 0.6, round: 1, ahead: 0.35, sink: 0, mind: 0, lev: 0, third: 4, rv: 4.5, ant: 0.15, rob: 0.3, out: 1.6, keep: 3, low: 0.5, gl: 0.1, gd: 4, gu: 0.5 };
/** 0 in the open field, 1 with the end line eleven yards behind the ball or less: there is nothing left to run away into, so everybody plays closer. */
/** The same for one man: how little grass he has left in front of him. Nobody has to stay on top of somebody who is about to run out of the field; get between him and the ball. */
const lastYards = (sim, z) => clamp01((8 - (FIELD.END_Z - z * sim.play.dir) / YD) / 4);
const tightAt = (sim) => clamp01((14 - (FIELD.GOAL_Z - sim.play.losZ * sim.play.dir) / YD) / 9);
const _q = {}, _w = {}, _g = {}, _i = {}, _c = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 } };

export function coverBrain(sim, e, dt) {
  const as = e.assign;
  if (as.do === 'man') return manCover(sim, e, sim.slot(as.on), as.style);
  if (ZONES[as.zone].match && matchRead(sim, e, as)) return;
  zone(sim, e, as);
}

/** Move with a moving point: its velocity plus a pull toward it. Faces the ball while he can, turns and runs when he must. */
function match(e, x, z, vx, vz, pull, top, faceX, faceZ) {
  if (TU.rv) {
    // Meeting a man is not the same as running into the place where he will be: whoever arrives there at full speed from the
    // other side has him for one step and then watches him go. So he keeps him on the same bearing, closes only as fast as he
    // can still turn and run with him, and looks a little ahead, because legs answer late
    const m = Math.min(top, e.ph.vmax), h = TU.ant, dx = x + vx * h - e.p.x - e.v.x * h, dz = z + vz * h - e.p.z - e.v.z * h, D = hypot2(dx, dz) || 1e-6, ux = dx / D, uz = dz / D, al = vx * ux + vz * uz, sx = vx - al * ux, sz = vz - al * uz, side = hypot2(sx, sz);
    let cx, cz; if (side >= m) { cx = sx * m / side; cz = sz * m / side; } else { const w = Math.min(pull * D, Math.sqrt(2 * TU.rv * D), Math.sqrt(m * m - side * side) - al); cx = sx + ux * (al + w); cz = sz + uz * (al + w); }
    const s = hypot2(cx, cz); if (s > m) { cx *= m / s; cz *= m / s; }
    e.cmd.x = cx; e.cmd.z = cz; e.cmd.sprint = 1; e.cmd.yaw = Math.min(s, m) < 5.4 ? headingOf(faceX - e.p.x, faceZ - e.p.z) : null; return;
  }
  const dx = x - e.p.x, dz = z - e.p.z, m = Math.min(top, e.ph.vmax); let cx = vx + dx * pull, cz = vz + dz * pull; const s = hypot2(cx, cz);
  if (s > m) { // too far away to do both: run to where they will meet, not to where the other one is now
    const q = m * 0.86, A = q * q - vx * vx - vz * vz, B = dx * vx + dz * vz, C = dx * dx + dz * dz, t = A > 1 ? (B + Math.sqrt(B * B + A * C)) / A : 1.5, k = Math.min(t, 1.6); cx = dx + vx * k; cz = dz + vz * k; const l = hypot2(cx, cz) || 1; cx *= m / l; cz *= m / l;
  }
  e.cmd.x = cx; e.cmd.z = cz; e.cmd.sprint = 1; e.cmd.yaw = Math.min(s, m) < 5.4 ? headingOf(faceX - e.p.x, faceZ - e.p.z) : null;
}

/**
 * Which side of him to stand on. With a safety in the middle of the field a man who lines up close to the ball is played from
 * the outside: whatever he does inside, somebody is waiting there. Near the sideline the line itself is the help.
 */
function helped(sim, e, r) { const d = sim.play.def, a = e.ai; if (a.from === undefined) a.from = r.p.x; return !!d && d.shell === 1 && Math.abs(a.from - sim.play.ballX) < 13 * YD && Math.abs(a.from) < FIELD.HALF_W - 9 * YD; }

function manCover(sim, e, r, style = null) {
  if (!r) return hold(e);
  const a = e.ai, skill = (e.rt.manCover ?? 70) / 100, qb = sim.players[sim.play.qb], dir = sim.play.dir;
  // he reacts to what the receiver did a moment ago, and guesses that he keeps doing it
  const lag = lerp(0.27, 0.11, skill), H = a.hist || (a.hist = new Float64Array(4 * 24)), n = a.hn = (a.hn ?? -1) + 1, o = (n % 24) * 4; H[o] = r.p.x; H[o + 1] = r.p.z; H[o + 2] = r.v.x; H[o + 3] = r.v.z;
  const k = Math.max(0, n - Math.round(lag * 60)), q = (k % 24) * 4, t = (n - k) / 60, vx = H[q + 2], vz = H[q + 3], x = H[q] + vx * t, z = H[q + 1] + vz * t;
  if (r.slot === 'RB' && (r.p.z - sim.play.losZ) * dir < -0.5) { // stay square until the back declares
    const run = clamp01((Math.abs(vx) - 2) / 3), p = sim.toWorld(sim.toPlay(r.p.x, r.p.z, _q).u, lerp(4, 2.2, run) * YD, _w); eyes(e, r.p.x, 1.4, r.p.z); return match(e, p.x + vx * 0.4 * run, p.z, vx * (0.7 + 0.3 * run), 0, 1.8, run > 0.4 ? 99 : 5.5, r.p.x, r.p.z);
  }
  // with nobody deep behind him he stays on top and lets the short one be caught in front of him; with two safeties over
  // the top he trails and takes away everything underneath. The user can shade him either way
  const cov = style || sim.play.cov, trail = cov === 'under' || cov !== 'over' && sim.play.def && sim.play.def.id === 'c2man', over = (e.p.z - z) * dir, down = vz * dir, inside = Math.sign(sim.play.ballX - r.p.x || 1) * (TU.out && helped(sim, e, r) ? -TU.out : 1), dist = hypot2(x - e.p.x, z - e.p.z);
  const q0 = (Math.max(0, k - 7) % 24) * 4, gain = clamp((vz - H[q0 + 3]) * dir / 0.117, -9, 7), soon = clamp(down + (gain > 0 ? gain * 0.5 : gain * 0.2), 0, r.ph.vmax * 0.96); // he will be faster in a moment, or slower
  const close = lerp(1, TU.gl, tightAt(sim)), safe = ((cov === 'over' ? 3 : trail ? 1.0 : 1.7) + 0.9 * (1 - skill)) * close;
  // he has broken across the field, or is on his way across it: there is nothing left to give ground to. Drive on his front hip
  const across = TU.cross && Math.abs(vx) > 2.6 && Math.abs(vx) > down * TU.cross && sim.play.t > 0.45;
  if (across) {
    const p = _w; p.x = x + Math.sign(vx) * TU.ahead; p.z = z + dir * clamp(over, -0.2, 0.5); if (TU.round && dist > 1.6) { p.x += vx * 0.25; skirt(sim, e, p, r.id, 0.8, 3.2); p.x -= vx * 0.25; }
    match(e, p.x, p.z, vx, vz, dist < 1.6 ? 2.6 : 3.4, 99, r.p.x, r.p.z);
  } else if (over > safe * 0.8 && (down > 2.4 || sim.play.t < 0.45)) {
    // cushion: let him come, and give ground just fast enough to be at his speed when the space between them is gone
    const give = clamp(soon - Math.sqrt(5.4 * Math.max(0, over - safe)), 0, 99), side = x + inside * 0.55 - e.p.x;
    e.cmd.x = clamp(vx * 0.75 + side * 1.5, -5, 5); e.cmd.z = dir * give; e.cmd.sprint = 1; e.cmd.yaw = give < 4.6 ? headingOf(r.p.x - e.p.x, r.p.z - e.p.z) : null;
  } else {
    const deep = clamp01((down - 4.5) / 3); // stride for stride down the field: on top of him, or on his back hip
    const spot = z + dir * lerp(cov === 'over' ? 2.2 : trail ? -0.35 : lerp(0.25, 1.2, deep) * close, -0.45, lastYards(sim, z)), above = down > 3 && gain > -2 ? Math.max(0, (e.p.z - spot) * dir) : 0; // too far on top of a man who is still running: that is no reason to wait for him
    match(e, x + inside * (trail ? 0.55 : 0.35), above > 0 ? e.p.z - dir * Math.min(above, 0.35) : spot, vx, down > 3 ? soon * dir : vz, dist < 1.6 ? 2.6 : 3.4, 99, r.p.x, r.p.z);
  }
  // hands on him in the first five yards: a push that costs him his start, if it lands
  if (!a.jam && over > -0.2 && dist < 1.25 && sim.play.t < 1.4 && (r.p.z - sim.play.losZ) * dir < 5 * YD) {
    a.jam = true; const edge = (e.rt.press ?? e.rt.manCover ?? 70) / 100 - (r.rt.release ?? 70) / 100, J = Math.max(0, sim.rng.phys.normal(62 + 130 * edge, 28)), s = hypot2(r.v.x, r.v.z) || 1; r.v.x -= r.v.x / s * J / r.mass; r.v.z -= r.v.z / s * J / r.mass; r.v.x += -inside * J * 0.35 / r.mass; if (J > 40) sim.emit('jam', { by: e.id, on: r.id });
  }
  const look = dist < 1.4 && sim.play.t > 1.7; eyes(e, look ? qb.p.x : r.p.x, 1.4, look ? qb.p.z : r.p.z);
}

/** Who is number one, two and three on each side, counted from the sideline when the ball was snapped. */
function counted(sim) {
  const play = sim.play; if (play.count) return play.count; const K = play.count = { L: [], R: [] };
  for (const s of ['X', 'Y', 'Z', 'H', 'RB']) { const r = sim.slot(s); if (!r || r.side !== 'O') continue; const h = r.ai.home || r.p, q = sim.toPlay(h.x, h.z, _q); if (q.d < -3 * YD) continue; (q.u < 0 ? K.L : K.R).push({ r, u: q.u }); }
  K.L.sort((a, b) => a.u - b.u); K.R.sort((a, b) => b.u - a.u); K.L = K.L.map((x) => x.r); K.R = K.R.map((x) => x.r); return K;
}
const _m1 = {}, _m2 = {};
/**
 * Quarters is not four men standing in four quarters. Each of them has a man to read, and what that man does decides whom
 * he covers. Returns true when he has somebody; until then he plays his zone.
 *   safety   number two comes up the field: he is mine. He stays short or goes outside: I help on number one from inside
 *   corner   number one goes up or breaks deep: mine. He stops short: I sink and look for whoever comes behind him
 *   Palms    number two runs to the flat: the corner takes him at once, and the safety takes number one over the top
 */
function matchRead(sim, e, as) {
  const play = sim.play, a = e.ai, K = counted(sim), side = as.side < 0 ? K.L : K.R, other = as.side < 0 ? K.R : K.L, one = side[0], two = side[1], out = as.side < 0 ? -1 : 1, dir = play.dir, iq = (e.rt.zoneCover ?? 70) / 100, lag = lerp(0.34, 0.16, iq);
  const see = (r, o) => { const g = glimpse(sim, r, lag, _g), p = sim.toPlay(g.x, g.z, _q); o.u = p.u / YD; o.d = p.d / YD; o.vu = -g.vx * dir / YD; o.vd = g.vz * dir / YD; return o; }, vert = (m, d) => m.d > d && m.vd > 4.2;
  const goes = (r) => r.ai.legs || r.ai.stalk, take = (r, under) => { a.mine = r.id; r.ai.taken = e.id; a.under = !!under; manCover(sim, e, r, under ? 'under' : 'over'); return true; };
  // the slot runs to the flat, and somebody on this side is waiting for exactly that
  if (as.trap === undefined) as.trap = false; const jump = play.def.id === 'palms' && two && two.slot !== 'RB' && play.t > 0.35 && play.t < 1.5 ? see(two, _m2) : null; if (jump && jump.vu * out > 3 && jump.d < 5.5 && jump.vd < 3.4) play.trapped = (play.trapped || 0) | (out > 0 ? 2 : 1);
  const trapped = ((play.trapped || 0) & (out > 0 ? 2 : 1)) !== 0;
  if (a.mine !== undefined) { const r = sim.players[a.mine]; if (r.state === 'up') { manCover(sim, e, r, a.under ? 'under' : 'over'); return true; } }
  if (as.zone === 'quarterIn') {
    if (trapped && one && goes(one)) return take(one);
    if (as.poach && play.t > 0.7) for (const r of other) { const m = goes(r) && r.ai.legs ? see(r, _m1) : null; if (m && (m.vu * out > 3.4 && m.d > 4.5 && m.u * out > -7 && m.d < 19 || vert(m, 8) && Math.abs(m.u) < 9)) return take(r); } // whoever comes across to him
    const key = two || other[2]; if (key && goes(key) && vert(see(key, _m2), two ? 7.5 : 4.6) && Math.abs(_m2.u) < 17) return take(key); // number three has farther to go to him: he leaves sooner
    if (two && goes(two) && _m2.vd > 3.8 && _m2.d > 1 && Math.abs(_m2.u) < 17) { manCover(sim, e, two, 'over'); return true; } // he is coming: back off in front of him while there is still grass between them
    if (one && goes(one) && (!two || play.t > 1.1) && vert(see(one, _m1), 12.5) && _m1.vu * out < -1.5) return take(one);      // the post, once number two is no threat
    // number two is out of the way: whatever number one does inside runs into him, the slant and the dig first of all
    if (one && goes(one) && play.t > 0.6 && (!two || !goes(two) || see(two, _m2).vu * out > 2.6 && _m2.d < 6 || play.t > 1.1 && _m2.vd < 2 && _m2.d < 8) && see(one, _m1).vu * out < -3 && _m1.d > 2.5 && _m1.d < 17) return take(one, true);
    return false;
  }
  if (!one) return false;
  if (trapped && as.zone === 'trap') return take(two, true);
  if (!goes(one)) return false; see(one, _m1); if (vert(_m1, 9) || _m1.d > 10.5) return take(one);
  // he comes: back away in front of him from the first step, whoever waits until he is there has lost him
  if (_m1.vd > 1.5 || play.t < 0.9) { manCover(sim, e, one, 'over'); return true; }
  // he has stopped short. With somebody going up inside of him this man sinks, because the ball comes over his head; with nobody there he drives on it
  a.sink = !!two && goes(two) && see(two, _m2).d > 5 && _m2.vd > 2.5 || a.sink; if (a.sink) return false; manCover(sim, e, one, 'over'); return true;
}

/**
 * A zone turns into man once the routes have shown themselves: the men underneath share out who is in front of them, each
 * the one he can get to first, and nobody doubles a man while another stands alone. Written into ai.mine2, ten times a second.
 */
const _D = [], _R = [];
function shareOut(sim) {
  const play = sim.play; if (play.sharedAt !== undefined && play.t - play.sharedAt < 0.1) return; play.sharedAt = play.t; _D.length = _R.length = 0;
  for (const d of sim.defense()) if (d.assign && d.assign.do === 'zone' && !ZONES[d.assign.zone].deep && d.ai.mine === undefined && d.state === 'up' && !d.engaged) { _D.push(d); d.ai.had = d.ai.has; d.ai.has = undefined; }
  for (const r of sim.offense()) { if (!r.ai.legs || r.state !== 'up') continue; const p = sim.toPlay(r.p.x, r.p.z, _q), d = p.d / YD; if (d > -4 && d < TU.deep + 3 && !(d > 7 && r.ai.taken !== undefined && sim.players[r.ai.taken].state === 'up')) _R.push(r); } // whom a safety has taken in Quarters is his: the men underneath look for the next one
  for (let n = Math.min(_D.length, _R.length); n > 0; n--) {
    let best = TU.far, bd = null, br = null;
    for (const d of _D) {
      if (d.ai.has !== undefined) continue; const Z = ZONES[d.assign.zone], u0 = Z.u * (d.assign.side || 1), m = sim.toPlay(d.p.x + d.v.x * 0.15, d.p.z + d.v.z * 0.15, _g), mu = m.u / YD, md = m.d / YD;
      for (const r of _R) {
        if (_D.some((x) => x.ai.has === r.id)) continue; const p = sim.toPlay(r.p.x, r.p.z, _q), u = p.u / YD, dd = p.d / YD, vu = -r.v.x * play.dir / YD, vd = r.v.z * play.dir / YD;
        // seconds until he could be with him: a man running toward him is his, one running away from him belongs to the next
        const ex = u - mu, ez = dd + 1 - md, A = 42 - vu * vu - vd * vd, B = ex * vu + ez * vd, C = ex * ex + ez * ez, t = A > 2 ? (B + Math.sqrt(B * B + A * C)) / A : B < 0 ? C / (-2 * B + 1) : 3, au = u + vu * Math.min(t, 1);
        const c = t + Math.max(0, Math.abs(au - u0) - Z.w) * 0.08 + Math.max(0, 1 - dd) * 0.10 + Math.max(0, 7 - dd) * TU.sink + Math.max(0, dd - TU.deep) * 0.2 - (d.ai.had === r.id ? 0.2 : 0) + (d.assign.zone === 'robber' ? TU.rob * Math.max(0, Z.d - 2.5 - dd) : 0); if (c < best) { best = c; bd = d; br = r; }
      }
    }
    if (!bd) break; bd.ai.has = br.id;
  }
}

/** The same for the men who are deep: each has the one he can stay on top of. Who is left over belongs to all of them. Two safeties running with one man is how the next one is alone. */
function shareDeep(sim) {
  const play = sim.play; if (play.deepAt !== undefined && play.t >= play.deepAt && play.t - play.deepAt < 0.1) return; play.deepAt = play.t; _D.length = _R.length = 0;
  for (const d of sim.defense()) { if (!d.assign || d.assign.do !== 'zone' || !ZONES[d.assign.zone].deep || ZONES[d.assign.zone].match || d.state !== 'up') continue; _D.push(d); d.ai.had = d.ai.has; d.ai.has = undefined; }
  for (const r of sim.offense()) { r.ai.under = r.ai.taken ?? -1; if (!r.ai.legs || r.state !== 'up' || r.ai.under >= 0) continue; if (sim.toPlay(r.p.x, r.p.z, _q).d / YD + Math.max(0, r.v.z * play.dir / YD) * 0.8 > 9) _R.push(r); }
  for (let n = Math.min(_D.length, _R.length); n > 0; n--) {
    let best = 17, bd = null, br = null;
    for (const d of _D) {
      if (d.ai.has !== undefined) continue; const Z = ZONES[d.assign.zone], u0 = Z.u * (d.assign.side || 1), m = sim.toPlay(d.p.x, d.p.z, _g), mu = m.u / YD, md = m.d / YD;
      for (const r of _R) { if (r.ai.under >= 0) continue; const p = sim.toPlay(r.p.x, r.p.z, _q), au = p.u / YD - r.v.x * play.dir / YD * 0.5, c = Math.abs(au - mu) + 1.5 * Math.max(0, Math.abs(au - u0) - Z.w) + Math.max(0, p.d / YD + 1 - md) - (d.ai.had === r.id ? 3 : 0); if (c < best) { best = c; bd = d; br = r; } }
    }
    if (!bd) break; bd.ai.has = br.id; br.ai.under = bd.id;
  }
  for (const d of sim.defense()) if (d.assign && d.assign.do === 'man') { const r = sim.slot(d.assign.on); if (r && r.ai.under < 0) r.ai.under = d.id; }
}

function zone(sim, e, as) {
  const Z = ZONES[as.zone], play = sim.play, qb = sim.players[play.qb], dir = play.dir, u0 = Z.u * (as.side || 1), iq = (e.rt.zoneCover ?? 70) / 100, me = sim.toPlay(e.p.x, e.p.z, _w), md = me.d / YD, mu = me.u / YD;
  let u = u0, d = Z.d, fu = 0, fd = 0; const goal = (FIELD.GOAL_Z - play.losZ * dir) / YD;
  if (Z.deep) {
    // nobody gets behind him: count everyone who is, or soon will be, in his part of the field and going up it
    if (!Z.match) shareDeep(sim);
    let top = -9, su = 0, sw = 0, tv = 0, man = null, others = 0;
    for (const r of sim.offense()) {
      if (!r.ai.legs || r.state !== 'up') continue; const p = sim.toPlay(r.p.x, r.p.z, _q), pu = p.u / YD, pd = p.d / YD, vd = r.v.z * dir / YD, vu = -r.v.x * dir / YD, au = pu + vu * 0.7, ad = pd + Math.max(0, vd) * 0.8;
      const off = Math.max(0, Math.abs(au - u0) - Z.w); if (off > 6 || ad < 6) continue;
      // the one who can get deepest counts most: twice as much for every three yards
      const w = clamp01(1 - off / 6) * clamp01((ad - 6) / 7) * (vd > 3 ? 1 : 0.4) * Math.pow(2, (ad - 18) / 3) * (Z.match || r.ai.under < 0 || r.ai.under === e.id ? 1 : 0.1); if (w < 0.02) continue;
      su += au * w; sw += w; if (w > top) { others = Math.max(others, top); top = w; tv = vd; man = { u: pu, d: pd, vu, vd }; } else others = Math.max(others, w);
    }
    // He backs off from the snap, whatever the line does in front of him, and is always deeper than the deepest man he can see. The time he has for that is the time before the cut
    // With two of them to look after he needs more grass behind him, or he is late to both
    const two = man && !Z.match ? clamp01(1.6 * others / (top || 1) - 0.3) : 0, floor = Z.match ? 9.5 : Math.min(Z.d + 4 * two, md + 3);
    // a man who has stopped running deep is no reason to stay deep: with nobody else behind him he comes down on him, and is there when the ball is
    const drive = man && !Z.match ? clamp01((4.6 - man.vd) / 3) * clamp01((man.d - 7) / 3) * clamp01(1.4 - 3 * others / (top || 1)) * TU.drive : 0;
    if (man) { u = lerp(u0, su / sw, 0.85); d = Math.max(Z.match ? 9 : lerp(Math.min(floor, man.d + 9 + 6 * two), 0, drive), man.d + (Z.match ? 1.6 : lerp(4.6, 1.4, drive) + 3 * two) - 0.4 * Math.max(0, play.t - 2.6)); fd = Math.max(0, tv) * (man.d > md - 7 ? 1 : clamp01(1.5 - (md - man.d) * 0.1)); fu = man.vu * 0.7; const k = lastYards(sim, play.losZ + man.d * YD * dir); if (k > 0) { u = lerp(u, man.u, k); d = lerp(d, man.d - 0.3, k); fu = lerp(fu, man.vu, k); } }
    else d = Z.match ? clamp(md + (play.t < 1.2 || e.ai.sink ? 2.5 : 0), 9.5, e.ai.sink ? Z.d + 2 : Z.d - 4) : floor;
  } else {
    // on the last down before a punt he gives them the short one and stands where they have to get to
    const zd = Z.d + ((sim.game?.down ?? 1) >= 3 && as.zone !== 'flat' ? clamp(play.toGo - Z.d + 1, 0, 3.5) : 0);
    // eyes on the passer: a man in front of him he sees a moment late, one who has gone behind him he can only feel
    // two routes at two depths in one area cannot both be covered. Which one he leans to is his mind that day, and the passer's to read
    const near0 = tightAt(sim), late = TU.share ? clamp01((play.t - (play.faked ?? 0) * 0.6 - lerp(TU.t0, 0.5, near0)) / lerp(TU.dt, 0.4, near0)) : 0; if (late > 0) shareOut(sim);
    if (e.ai.mind === undefined) e.ai.mind = sim.rng.ai.normal(TU.mind + (play.toGo > 8 ? 0.25 : play.toGo < 4 ? -0.5 : 0), 0.8); let best = null, bs = -1e9;
    for (const r of sim.offense()) {
      if (!r.ai.legs || r.state !== 'up') continue; const real = sim.toPlay(r.p.x, r.p.z, _q).d / YD; if (real > 8 && r.ai.taken !== undefined) continue; const back = clamp01((real - md - 0.5) / 3), g = glimpse(sim, r, lerp(lerp(0.36, 0.20, iq), 0.62, back), _g), vu = -g.vx * dir / YD, vd = g.vz * dir / YD, p = sim.toPlay(g.x, g.z, _q), pu = p.u / YD + vu * 0.35, pd = p.d / YD + vd * 0.35, off = Math.max(0, Math.abs(pu - u0) - Z.w);
      const his = late > 0 && e.ai.has === r.id, s = (pd > zd + 9 ? -4 : 1.5 - Math.abs(pd - zd) * 0.10) - off * 0.75 - back * 0.7 + e.ai.mind * clamp((pd - zd + 1.5) / 4, -1, 1) * 0.5 + (his ? 9 * late : 0); if ((off < 5 || his) && s > bs) { bs = s; best = { u: pu, d: pd, vu, vd, his, alone: r.ai.under === -1 }; }
    }
    if (best && best.his) { best.u += best.vu * TU.lead * late; best.d += best.vd * TU.lead * late; } // where the ball could get to him, not where he is
    // the middle is his side to defend: until the man in front of him goes outside, he stays a step inside of him, so that a
    // slant or a dig has to come through him and not across his back
    if (best && TU.lev) { const side = Math.sign(best.u), out = best.vu * side; best.u -= side * TU.lev * clamp01((Math.abs(best.u) - 3) / 4) * clamp01(1 - out / 3.5); }
    if (best) {
      const go = best.vd > 5 && best.d < 17, near = best.his ? late : 0, tight = lerp(go ? 0.75 : lerp(0.36, 0.62, iq), lerp(0.8, 1, iq) * TU.tight, near); const far = u0 >= 0 ? 1 : -1, in0 = lerp(2.6, TU.wide, near), out0 = lerp(4.4, TU.wide, near); u = u0 + clamp((best.u - u0) * tight, far > 0 ? -in0 : -out0, far > 0 ? out0 : in0); fu = Math.abs((best.u - u0) * tight) < in0 ? best.vu * tight * lerp(0.6, 0.9, near) : 0;
      // carry an inside man who runs straight through his zone (all the way if nobody deep has him), let an outside one go to the corner, otherwise sit on top of the shortest throw
      if (!go && Math.abs(best.vu) > 3.5 && best.d < zd + 2.5 && TU.wall) { // a crosser: run with him through the zone, a step ahead of him and on top, and hand him on at the far edge
        const c = Math.sign(best.vu), k = lerp(0.55, 0.95, iq) * TU.wall, at = clamp(best.u + c * 1.4, u0 - Z.w - 1.5, u0 + Z.w + 1.5), inside = Math.abs(best.u + c * 1.4 - u0) < Z.w + 1.5; u = lerp(u, at, k); fu = inside ? best.vu * 0.9 * k : 0; d = clamp(best.d + 1.4, Math.max(2.5, zd - TU.keep), zd + 1.5);
      } else if (go) { const last = zd + (best.alone ? 10 : Math.abs(best.u) < 12 ? 5 : 2); d = clamp(best.d + 0.8, zd, last); fd = md > last - 1 ? 0 : best.vd * clamp01((best.d - md + 5) / 5); } else d = clamp(lerp(zd, best.d + lerp(-0.3, TU.on, near), lerp(0.42, 0.95, near) * (best.d < zd - 2 ? TU.low : 1)), lerp(2.5, 0.8, near), zd + lerp(2.5, 5, near)); // what is short is caught in front of him and tackled at once: first he gets his depth
    }
    if (play.t < 0.9 && md < zd - 1) fd = Math.max(fd, 2.4);
  }
  // the quarterback's eyes pull underneath defenders toward the man he stares at, and move the deep ones a little
  const f = sim.players[play.focus];
  if (f && play.t > 0.6 && !Z.match) { const p = sim.toPlay(f.p.x, f.p.z, _q), pull = clamp01(play.focusT / 1.1) * (Z.deep ? 0.20 : 0.42) * (0.6 + 0.4 * iq); u += clamp(p.u / YD - u, -Z.w, Z.w) * pull; }
  // a pump fake at somebody in his area: he takes the step he should not
  const fake = play.pump, F = fake && play.t - fake.t < 0.55 ? sim.players[fake.to] : null; if (F) { const p = sim.toPlay(F.p.x, F.p.z, _q), near = Math.abs(p.u / YD - u) < 13; if (near) { const bite = 0.75 - 0.5 * iq; d -= Z.deep ? 5 * bite : 0; u += clamp(p.u / YD - u, -4, 4) * bite; fd *= 1 - bite; } }
  if (play.cov === 'over' && Z.deep) d += 2; else if (play.cov === 'under' && !Z.deep) d -= 2;
  // the end line covers what is behind it: close to it nobody backs away further than he must
  if (goal < 22) { const k = tightAt(sim), most = goal + (Z.deep ? lerp(5.5, TU.gd, k) : lerp(2.5, TU.gu, k)); if (d > most) { d = most; fd = Math.min(fd, 0); } }
  const w = sim.toWorld(u * YD, d * YD, _w); w.x = clamp(w.x, -FIELD.HALF_W + 1, FIELD.HALF_W - 1); if (w.z * dir > FIELD.END_Z - 2) { w.z = dir * (FIELD.END_Z - 2); fd = 0; }
  match(e, w.x, w.z, -fu * dir * YD, fd * dir * YD, Z.deep ? 1.5 : 2.0, 99, qb.p.x, qb.p.z);
  eyes(e, qb.p.x, 1.7, qb.p.z);
}

export function ballInAirDefense(sim, e) {
  const b = sim.ball, a = e.ai, man = e.assign && e.assign.do === 'man';
  if (a.seeBall === undefined) a.seeBall = sim.t + lerp(TU.s0, TU.s1, (e.rt.awareness ?? 70) / 100) + (man ? TU.sm : 0); // eyes on the passer: he has seen the arm go back
  if (b.touched && tipped(sim, e)) return; if (sim.t < a.seeBall) { if (e.assign && e.assign.do !== 'rush') coverBrain(sim, e); return; }
  const D = hypot2(b.target.x - e.p.x, b.target.z - e.p.z), left = Math.max(0.05, b.flight - b.t), deep = e.assign && e.assign.do === 'zone' && ZONES[e.assign.zone]?.deep, r = b.to >= 0 ? sim.players[b.to] : null, dir = sim.play.dir;
  // a corner may gamble on the ball; a man with nobody behind him goes for it only when he is sure to be there
  const rd = r ? hypot2(r.p.x - e.p.x, r.p.z - e.p.z) : 99, screened = rd < 2.6 && hypot2(b.target.x - r.p.x, b.target.z - r.p.z) + 0.35 < D && (b.target.x - e.p.x) * (r.p.x - e.p.x) + (b.target.z - e.p.z) * (r.p.z - e.p.z) > 0.7 * D * rd; // the receiver's back is between him and the ball
  if (!screened && timeToReach(e, b.target.x, b.target.z, 1.0) < left + (deep ? -0.05 : TU.go) || !r && D < 2.5) { playBall(sim, e); return; }
  if (!r) { seek(e, b.p.x, b.p.z); return eyes(e, b.p.x, b.p.y, b.p.z); }
  // he cannot make the ball, but he is close to the man: get to his body on the side of the goal, at his speed, and be
  // touching him when the ball comes. Running through the place where the ball was going to be is how big plays start
  if (rd < TU.near) { match(e, r.p.x + r.v.x * 0.06, r.p.z + r.v.z * 0.06 + dir * 0.42, r.v.x, r.v.z, 4.2, 99, b.p.x, b.p.z); return eyes(e, b.p.x, b.p.y, b.p.z); }
  // too far for that too: be where the man will be once he has it and turns up the field, under control if he stops there
  const run = clamp01((hypot2(r.v.x, r.v.z) - 2.5) / 3.5), above = (e.p.z - r.p.z) * dir > 0.8; _c.p.x = b.target.x; _c.p.z = b.target.z; _c.v.x = r.v.x; _c.v.z = r.v.z;
  const still = 1 - run, i = cutOff(e, _c, dir, _i, r.ph.vmax * 0.9, 0.1 - left, 0.45 * still, (e.p.x - b.target.x) * r.v.x > 0 ? TU.bend : TU.away), z = i.z + (above ? dir * (run < 0.5 ? 1.1 : 0.5) : 0), d = hypot2(i.x - e.p.x, z - e.p.z);
  // be there when he is, not before: a man who runs through the right place is out of the play
  seek(e, i.x, z, Math.min(99, 0.6 + 1.25 * d / Math.max(0.12, i.t + left))); eyes(e, b.p.x, b.p.y, b.p.z);
}
