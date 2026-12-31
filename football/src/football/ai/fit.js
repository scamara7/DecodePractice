// How a front plays a run before the back has shown where he goes: every gap between the blockers belongs to one man.
//
// Linemen hold their gap and squeeze it toward the ball. Linebackers read for a moment, then fill their own gap downhill.
// Whoever is outside keeps the play inside him. Deep men stay over the top. Only when the back is in a hole do they all go
// for the ball, and by then the man whose hole it is stands in it. A run gains when one of them is blocked, late, or wrong.
import { clamp, clamp01, hypot2, lerp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { pairUp } from '../playbook/blocking.js';
import { seek, eyes, seen, cutOff, skirt, hold, yawTo } from './common.js';

const _q = {}, _m = {}, _o = {}, _w = {}, _i = {};
const LINE = new Set(['LT', 'LG', 'C', 'RG', 'RT']), UPTOP = (e) => e.assign && e.assign.do === 'zone' && ZONES[e.assign.zone]?.deep && e.assign.zone !== 'quarterIn' && e.assign.zone !== 'pole';

/** Worked out once, from where everybody stood at the snap. id -> { u, role: 'line' | 'fill' | 'edge' | 'deep' } */
export function runFits(sim) {
  const play = sim.play; if (play.fits) return play.fits;
  const fits = play.fits = new Map(), at = new Map(); for (const e of sim.players) { const p = sim.toPlay(e.p.x, e.p.z, _q); at.set(e.id, { u: p.u / YD, d: p.d / YD }); }
  const u = (e) => at.get(e.id).u, d = (e) => at.get(e.id).d, L2R = (a, b) => u(a) - u(b), D = sim.defense(), box = (e) => LINE.has(e.slot) || e.pos !== 'WR' && e.slot !== 'QB' && Math.abs(u(e)) < 7.4 && d(e) > -2.2;
  const men = sim.offense().filter(box).sort(L2R), gaps = []; if (!men.length) return fits;
  gaps.push(u(men[0]) - 1.35); for (let i = 1; i < men.length; i++) gaps.push((u(men[i - 1]) + u(men[i])) / 2); gaps.push(u(men[men.length - 1]) + 1.35);
  const front = D.filter((e) => d(e) < 1.8 && Math.abs(u(e)) < 8.5).sort(L2R), rest = gaps.map((g) => ({ g })), take = (a, b) => Math.abs(u(a) - b.g);
  for (const [e, g] of pairUp(front, rest, take)) { fits.set(e.id, { u: g.g, role: 'line' }); g.used = true; }
  const open = rest.filter((g) => !g.used), backers = D.filter((e) => !fits.has(e.id) && Math.abs(u(e)) < 10.5 && d(e) < 14 && !UPTOP(e)).sort(L2R);
  for (const [e, g] of pairUp(backers, open, (a, b) => Math.abs(u(a) - b.g) + 0.25 * d(a))) fits.set(e.id, { u: g.g, role: 'fill' });
  for (const e of D) if (!fits.has(e.id)) { const deep = d(e) > 9.5 || UPTOP(e) && Math.abs(u(e)) < 10; fits.set(e.id, { u: u(e), role: deep ? 'deep' : 'edge' }); }
  return fits;
}

/** The first step of a linebacker: square, feet alive, a yard with the back, until he has read run or pass. */
export function readStep(sim, e) {
  const play = sim.play, rb = sim.slot('RB'), p = rb ? sim.toPlay(rb.v.x, 0, _q) : null, F = runFits(sim).get(e.id); void F;
  const flow = rb ? clamp(-rb.v.x * play.dir, -2.4, 2.4) * 0.55 : 0; void p;
  e.cmd.x = -play.dir * flow; e.cmd.z = -play.dir * 0.5; e.cmd.sprint = 0; e.cmd.low = 0.5; e.cmd.yaw = play.dir > 0 ? Math.PI : 0;
  const qb = sim.players[play.qb]; eyes(e, qb.p.x, 1.2, qb.p.z);
}

/**
 * Play action. Everybody who has a gap sees the same things he sees on a run: low helmets, the back coming, the quarterback's
 * back. How long he believes it depends on how well he reads, and on whether a run makes any sense right now.
 */
export function bites(sim, e) {
  const a = e.ai, play = sim.play; if (a.bite === undefined) {
    const F = runFits(sim).get(e.id), role = F ? F.role : 'edge', man = e.assign && e.assign.do === 'man', zone = e.assign && e.assign.do === 'zone' ? e.assign.zone : '', pass = clamp01((play.toGo - 5) / 5) * (sim.game.down >= 3 ? 0.85 : sim.game.down === 2 ? 0.35 : 0), told = Math.max(pass, play.known || 0), read = (e.rt.playRec ?? 70) / 100, r = sim.rng.ai;
    const after = Math.max(0.05, lerp(0.95, 0.30, read) + r.normal(0, 0.14)) * (1 - told) * (role === 'fill' ? 1 : role === 'line' ? (play.off.boot && Math.abs(F.u) > 3.5 ? 1.25 : 0.55) : role === 'edge' ? 0.55 : 0.25);
    // whoever is deep watches his man and the space behind him, not the ball: he is not fooled. Only a safety in Quarters has the tight end to read, and he is wrong now and then
    const deep = zone && ZONES[zone].deep && zone !== 'pole', never = man && sim.slot(e.assign.on)?.slot !== 'RB' || deep && (zone !== 'quarterIn' || !r.chance((0.62 - 0.45 * read) * (1 - told)));
    const home = role === 'line' && play.off.boot && Math.abs(F.u) > 3.5 ? 0.1 + 0.4 * read : 0;      // the end on the open side of a boot: first the boot, then the run. The better he reads, the more often he stays
    a.bite = play.fresh ? -(never ? 0.6 : 1.15) - r.range(0, 0.15) : never ? 0 : r.chance(0.12 + home + 0.5 * told) ? 0.35 : -after; // below zero: seconds after the fake. fresh: a play nobody has on film (focus.js), the first time all eleven go for it
  }
  return a.bite >= 0 ? play.t < a.bite : play.t < (play.faked ?? play.t) - a.bite;
}

/** Decided at the snap, once per man and play: quick, clever linemen gamble more, and a pressure call sends more of them. */
export function shoots(sim, e) {
  const a = e.ai; if (a.shoot === undefined) { const F = runFits(sim).get(e.id), quick = ((e.rt.passRushFinesse ?? 60) + (e.rt.accel ?? 70)) / 200 - 0.6, line = F && F.role === 'line'; a.shoot = sim.rng.ai.chance(clamp((line ? 0.25 : F && F.role === 'fill' ? 0.14 : 0) + 0.25 * quick * (line ? 1 : 0.5) + (sim.play.def?.group === 'Pressure' ? 0.08 : 0), 0, 0.4)); }
  return a.shoot;
}

// how far out the ball has to be heading before the gaps inside stop mattering: from there on everybody runs with it
const FT = globalThis.FT = { out: 4.2, over: 2.6 };
/** Playing the run while the ball is still behind the line. */
export function fitBrain(sim, e, c) {
  if (!c) return hold(e);
  const play = sim.play, dir = play.dir, F = runFits(sim).get(e.id) || { u: 0, role: 'edge' }, b = sim.toPlay(c.p.x, c.p.z, _q), bu = b.u / YD, bd = b.d / YD, me = sim.toPlay(e.p.x, e.p.z, _m), mu = me.u / YD, md = me.d / YD;
  const lag = lerp(0.30, 0.15, (e.rt.pursuit ?? e.rt.awareness ?? 70) / 100), vbu = -c.v.x * dir / YD, wideU = Math.abs(bu + vbu * 0.45), i = cutOff(e, seen(sim, c, lag), dir, _i, wideU > FT.out ? c.ph.vmax * 0.92 : 0), I = sim.toPlay(i.x, i.z, _o), iu = I.u / YD, id = I.d / YD, sure = Math.max(clamp01((bd + 3.4) / 3.0), clamp01((wideU - FT.out) / FT.over)), gap = hypot2(c.p.x - e.p.x, c.p.z - e.p.z);
  // not every fit is right: a linebacker who reads the blocks wrong is a gap off
  if (F.role === 'fill' && e.ai.off === undefined) e.ai.off = sim.rng.ai.chance(lerp(0.34, 0.10, (e.rt.playRec ?? 70) / 100) * (1 - (play.known || 0))) ? (sim.rng.ai.chance(0.5) ? 1.7 : -1.7) : 0;
  let u, d, v = 99;
  if (F.role === 'line') {
    // his gap first: he presses up the field in it and squeezes toward the ball, and lets go of everything once it is beside him
    if (gap < 1.7 || Math.abs(bu - mu) < 1.5 && bd > -2.2) { seek(e, i.x, i.z); eyes(e, c.p.x, 1.1, c.p.z); if (gap < 1.6) e.tackle = { on: c.id, style: 'wrap' }; return; }
    // now and then he gambles: straight through his gap at full speed. If he gets by, the play is dead; if not, his gap is empty
    if (shoots(sim, e) && md > -2.6 && sim.play.t < 1.7) { const s = sim.toWorld((F.u + clamp((bu - F.u) * 0.25, -1, 1)) * YD, -3 * YD, _w); seek(e, s.x, s.z); eyes(e, c.p.x, 1.1, c.p.z); return; }
    // a yard and a half into the backfield is enough: further up the field he only opens the door behind him
    const wide = Math.abs(F.u) > 4; u = F.u + clamp((bu - F.u) * (wide ? 0.22 + 0.45 * sure : 0.12 + 0.34 * sure), -2.6, 2.6); d = clamp(md - 0.8, wide ? -1.0 : -1.6, -0.3);
  } else if (F.role === 'fill') {
    // downhill, inside out, there when the back is. A guard who pulls takes him along: one gap over the top toward the hole
    if (e.ai.guard === undefined) e.ai.guard = (play.off.scheme === 'power' || play.off.scheme === 'counter') && sim.rng.ai.chance(0.2 + 0.7 * (e.rt.playRec ?? 70) / 100) ? play.t + (play.off.scheme === 'power' ? 0.1 : 0.35) : 99;
    const own = F.u + e.ai.off + (play.t > e.ai.guard && (play.holeU - F.u) * play.holeU > 0 ? clamp(play.holeU - F.u, -2.2, 2.2) : 0);
    u = lerp(own + clamp((bu - own) * 0.30, -1.5, 1.5), iu, sure * sure * (e.ai.off ? 0.5 : 1)); d = lerp(Math.min(md, 3.0), 0.1, sure); v = lerp(5.2, 99, clamp01((sure - 0.15) * 1.8));
    if (md > 7) { d = lerp(6.5, 1.6, sure); v = lerp(5.2, 99, sure); }
    else if (shoots(sim, e) && md > -1.5) { u = lerp(F.u, iu, sure); d = -2.2; v = 99; }
  } else if (F.role === 'edge') {
    // the last man on his side: nothing gets round him. A step or two outside of where the ball is going; once it comes his way he meets it where
    // their ways cross, still a step outside, so that it can only go back to the others, and then he goes for him
    const s = Math.sign(F.u) || 1, go = (bu + vbu * 0.55) * s;
    if (go > 1.5) { u = lerp(s * Math.max(go + 2.2, Math.min(mu * s, go + 5)), iu + s * lerp(0.2, 1.8, clamp01((gap / YD - 2) / 4)), sure); d = lerp(Math.min(md, 6), Math.max(id, bd + 1.2), sure); v = lerp(4.2, 99, sure); }
    else if (Math.abs(F.u) > 8.5 && play.t < (e.ai.bcr ??= 1.45 + sim.rng.ai.range(-0.25, 0.25)) && bd < 0) { u = mu - s * 0.4; d = Math.max(4.5, Math.min(md, 8)); v = 2.4; } // away from him: first the boot, the cutback and the reverse, he is the only one left on that side
    else { u = lerp(mu, s * (go + 5), 0.35 + 0.4 * sure); d = Math.abs(F.u) > 8.5 ? Math.max(Math.min(md, 9), lerp(6, 8.5, sure)) : lerp(Math.min(md, 6), 4, sure); v = lerp(3.8, 6.8, sure); }
  } else { const run = clamp01((wideU - FT.out) / FT.over); u = lerp(mu, bu + vbu * 0.6 * run, 0.5 + 0.3 * sure); d = Math.max(md - 1.2, lerp(12.5, 10.2, sure)); v = lerp(1.8, 4.2 + 2.6 * run, sure); }
  const w = sim.toWorld(u * YD, d * YD, _w); _o.x = w.x; _o.z = w.z; if (F.role !== 'line') skirt(sim, e, _o, c.id);
  seek(e, _o.x, _o.z, v, { stop: v < 99, yaw: F.role === 'line' ? null : yawTo(e, c.p.x, c.p.z) }); eyes(e, c.p.x, 1.1, c.p.z);
  if (gap < 1.6) e.tackle = { on: c.id, style: 'wrap' };
}
