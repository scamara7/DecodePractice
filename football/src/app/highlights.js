// What to show again, and from where. Reads the tape of the play that just ended, finds the moment that decided it, and plans one,
// two or three pieces of film, three to five seconds together; in a quick game only the best of them, unless he asks for it. A hit is seen from the height of his hips through a long lens, from
// the side, so that one sees both men and how far he flies, and with the sun behind the camera; in a crowd
// the men between the lens and the hit are left out. The biggest ones and touchdowns are shown from a second place.
import { findAngle, facing, lensFor } from '../render/angles.js';
import { B, makeWorldPose } from '../anim/skeleton.js';
import { YD, FIELD, toMph } from '../core/units.js';
import { clamp } from '../core/math.js';
import { AGAIN } from './impact.js';

const MEN = 22, V = () => ({ x: 0, y: 0, z: 0 });

/** Is this play worth stopping for? 0 = no; more = more. best: the biggest hit of the play (src/app/impact.js). */
export function worth(sim, facts, best = null) {
  const r = sim.game.result; if (!r || r.kick) return 0;
  if (r.why === 'touchdown') return more(sim, facts, best) ? 3 : 0; if (r.turnover) return 3; if (best && best.big >= (sim.play.honour?.kind === 'sack' ? 0.35 : AGAIN)) return 2;
  return r.yards >= 25 ? 1.5 : facts.broken >= 3 ? 1 : 0;
}

/** Was there more to a touchdown than he has just seen from beginning to end? A long way, a ball far through the air, somebody left standing or run over, a ball taken away, the last two minutes. A plunge from the two is over when it is over. */
function more(sim, facts, best) {
  const g = sim.game, r = g.result, t = r.by >= 0 ? sim.players[r.by].team : 0, lead = g.score[t] - g.score[1 - t], late = g.quarter >= 4 && (g.quarter > 4 || g.clock <= (sim.settings.quick ? 60 : 120));
  return r.turnover || r.yards >= 20 || r.thrown?.air >= 15 * YD || facts.broken > 0 || best && best.big >= 0.7 * AGAIN || late && lead > -3 && lead < 7;
}

/** The hit of the play: the biggest one that has a name, with the better name if it got one later. */
function struck(ev, from) { let b = null; for (const e of ev) if (e.at > from) { if (e.type === 'impact' && (!b || e.big >= b.big)) b = { ...e }; else if (e.type === 'named' && b && b.on === e.on) { b.name = e.name; b.big = Math.min(1, b.big + e.more); } } return b; }

/** kind: 'td' 'turnover' 'hit' 'big' 'play'. sun: direction the light comes from, or null under the lamps. Returns { kind, clips, facts, hit } or null. */
export function planReplay(tape, sim, facts, aspect, asked = false, sun = null) {
  const r = sim.game.result; if (!r || (r.kick && !asked) || tape.n < 60) return null;
  const ev = tape.events, last = (type, ok = () => true) => { for (let i = ev.length - 1; i >= 0; i--) if (ev[i].type === type && ok(ev[i])) return ev[i]; return null; };
  const snap = tape.snapAt, end = tape.length - 0.05, thrown = last('throw'), got = last('intercept') || last('catch'), down = last('tackle'), score = last('touchdown'), out = last('fumble'), stop = last('whistle')?.at ?? end;
  const by = r.by >= 0 ? r.by : sim.play.qb, hit = struck(ev, snap), sack = sim.play.honour?.kind === 'sack', kind = r.why === 'touchdown' ? 'td' : r.turnover ? 'turnover' : hit && (hit.big >= AGAIN || sack || asked && hit.big > 0.2) ? 'hit' : r.yards >= 15 ? 'big' : 'play';
  const brief = !asked && !!sim.settings.quick, run = brief ? 0.75 : 1.1; // (brief: he is here to play. The one piece of film that says most, and not long)
  const pass = thrown && got && got.at > thrown.at, broke = ev.filter((e) => e.type === 'breakTackle' && e.by === by).pop(), first = broke ? broke.at : score ? score.at - 0.5 : down ? down.at - 0.25 : stop - 0.4;
  const clips = [], add = (o) => { const c = { shot: 'replay', side: 1, speed: 1, ...o }; c.from = clamp(c.from, Math.max(0, snap - 0.3), end - 0.3); c.to = clamp(c.to, c.from + 0.25, end); if (aim(tape, c, aspect, sun)) clips.push(c); }, last2 = () => clips[clips.length - 1]?.look?.az ?? null;
  // the hit: first the run-up and the flight, then the contact again from the other side, nearer and slower
  const strike = (h, long = true) => { const K = h.at, two = { hero: h.on, mate: h.by, across: Math.atan2(h.nx, h.nz), at: K + 0.15, low: 1, hit: 1, most: asked || kind !== 'hit' ? 4 : h.name === 'Sandwich' ? 3.2 : 2.4 }; // (a hit in a heap of men shows nothing: then there is no replay; to a sandwich a third man belongs)
    const L = lands(tape, h.on, K + 0.1, Math.min(end, K + 1)); add({ ...two, from: K - (long ? 0.75 : 0.35), to: Math.max(K + (long ? 1.15 : 0.75), L ? L + 0.5 : 0), speed: 1, slow: { at: K + 0.15, till: L ? L + 0.12 : K + 0.25, v: 0.3, w: 0.5 } }); if (clips.length && long && (h.big > (brief ? 0.9 : 0.75) || asked)) add({ ...two, near: 1, from: K - 0.1, to: K + 0.66, speed: 0.36, avoid: last2(), same: last2() }); };

  if (r.kick) { /* from high up, below */ } else if (kind === 'hit') strike(hit);
  else if (kind === 'turnover') {
    if (got && r.turnover && got.type === 'intercept') { add({ hero: got.by, from: Math.max(thrown ? thrown.at : 0, got.at - run), to: got.at + 0.65, speed: 0.95, slow: { at: got.at, v: 0.28, w: 0.5 }, at: got.at, show: ['ball'] }); if (hit && hit.at > got.at && hit.big > 0.3) strike(hit, false); else if (!score) add({ hero: got.by, from: got.at - 0.3, to: got.at + 0.5, speed: 0.4, at: got.at, near: 1, avoid: last2() }); }
    else if (out) { add({ hero: out.by, mate: out.forced, from: out.at - 0.7, to: out.at + 0.8, speed: 0.95, slow: { at: out.at + 0.1, v: 0.26, w: 0.5 }, at: out.at, low: 1, show: ['ball'] }); const back = last('recover'); if (back && back.at > out.at + 0.5) add({ hero: back.by, from: back.at - 0.6, to: back.at + 0.4, speed: 0.6, at: back.at, avoid: last2() }); }
    if (score) add({ hero: by, from: score.at - 0.9, to: score.at + 0.4, speed: 0.65, at: score.at, low: 1, front: 1, avoid: last2() });
  } else {
    if (pass) add({ hero: got.by, from: Math.max(thrown.at, got.at - run), to: got.at + 0.55, speed: 0.95, slow: { at: got.at, v: 0.3, w: 0.42 }, at: got.at, low: 1, show: ['ball', kind === 'td' ? '' : 'throw'] });
    const late = pass ? got.at + 0.7 : snap; if (hit && hit.big > 0.25 && hit.at > late) strike(hit, !pass); else if (broke && broke.at > late) add({ key: 1, hero: by, mate: broke.from ?? -1, from: broke.at - 0.55, to: broke.at + 0.6, speed: 0.9, slow: { at: broke.at, v: 0.3, w: 0.42 }, at: broke.at, low: 1, avoid: last2(), show: ['trail'] });
    else if (!pass || !score && stop - got.at > 1.6) add({ hero: by, from: Math.max(snap + 0.4, first - 1.1), to: first + 0.6, speed: 0.7, at: first, avoid: last2(), show: ['trail', 'yac'] });
    if (score && score.at - (pass ? got.at : broke?.at ?? 0) > 0.6) add({ hero: by, from: score.at - 0.95, to: score.at + 0.45, speed: 0.6, at: score.at, low: 1, front: 1, avoid: last2() });
  }
  // Nothing clear from down on the field, but he asked for it: the whole end of the play from the top of the stands.
  if (!clips.length && (asked || kind === 'td')) add({ hero: by, from: Math.max(snap, stop - 3.4), to: stop + 0.2, speed: 0.75, at: Math.max(snap, stop - 1), wide: 1, high: 1, show: r.kick ? [] : ['trail'] });
  if (!clips.length) return null;
  if (brief && kind !== 'hit' && clips.length > 1) clips.splice(0, clips.length, clips.find((c) => c.key || c.hit) || clips[0]);
  return { kind, clips, hit: clips.some((c) => c.hit) ? hit : null, facts: { throwAt: thrown?.at ?? null, from: thrown ? where(tape, thrown.at, thrown.by) : null, got: got ? { at: got.at, by: got.by } : null, contact: firstContact(tape, ev.filter((e) => e.type === 'hit' && e.at > snap), by), stopAt: stop, by, dir: sim.play.dir, sep: null } };
}

/** When he comes down: hips, chest or helmet on the grass. Until then the picture stays slow, for the landing is half of a hit. null: he stays on his feet. */
function lands(tape, i, from, to) { for (let t = from; t < to; t += 1 / 60) { const p = tape.pose(t, i, W).p; if (Math.min(p[1], p[B.chest * 3 + 1], p[B.head * 3 + 1]) < 0.30) return t; } return null; }
const where = (tape, t, i) => { const o = V(); tape.where(t, i, o); return o; };
function firstContact(tape, hits, by) { const e = hits.find((h) => (h.a === by || h.b === by) && h.impulse > 60); return e ? { at: e.at, ...where(tape, e.at, by) } : null; }

/** Finds the place for the camera: clear at every moment the clip shows, the moment itself most of all. */
const W = makeWorldPose();
function aim(tape, c, aspect, sun) {
  const n = 6, moments = [];
  for (let k = 0; k < n; k++) {
    const t = clamp(c.from + (c.to - c.from) * k / (n - 1), 0, tape.length - 0.05), men = Array.from({ length: MEN }, (_, i) => where(tape, t, i)), p = men[c.hero], m = c.mate >= 0 && men[c.mate], near = 1 - Math.min(1, Math.abs(t - c.at) / 1.1);
    const h = m && Math.hypot(m.x - p.x, m.z - p.z) < 3 ? { x: p.x * 0.6 + m.x * 0.4, y: p.y, z: p.z * 0.6 + m.z * 0.4 } : p; let yaw = null; if (p.y > 0.62 && c.across === undefined) { tape.pose(t, c.hero, W); yaw = facing(W); } moments.push({ h, yaw, men, w: 0.08 + near * 0.34 });
  }
  const skip = c.mate >= 0 ? [c.hero, c.mate] : c.hero, toSun = sun ? Math.atan2(sun.x, sun.z) : 0, dir = Math.sign(moments[n - 1].h.z - moments[0].h.z) || 1;
  const bias = (az) => (c.across !== undefined ? 1.7 * Math.abs(Math.cos(az - c.across)) ** 1.5 + (c.same !== undefined && c.same !== null && Math.sin(az - c.across) * Math.sin(c.same - c.across) < 0 ? 0.5 : 0) : 0) + (sun ? 0.35 * (1 - Math.cos(az - toSun)) : 0) + (c.front ? 0.5 * (1 - Math.cos(az - (dir > 0 ? 0 : Math.PI))) : 0);
  const L = findAngle(moments, { skip, bias, avoid: c.avoid ?? null, radii: c.high ? [15, 20] : c.wide ? [10.5, 13.5] : c.near ? [4.3, 5.4, 7] : c.low ? [7, 5, 9.5] : [6.4, 8], heights: c.high ? [8, 11, 14] : c.wide ? [3.4, 5.2, 7.5] : c.low ? [0.85, 1.15, 1.6, 2.3, 3.2, 4.2] : [1.2, 1.8, 2.9], climb: c.low ? 0.18 : 0.1, cut: c.low ? 0.22 : 0, prefer: c.wide ? 1.35 : 0.8, fan: c.wide ? 0.35 : 0.5, limit: c.high ? 1e3 : c.most ?? 4 }); if (!L) return false;
  const a = clamp((aspect - 0.46) / 1.32, 0, 1), mix = (tall, wide) => tall + (wide - tall) * a;                        // from a phone held upright to a wide screen: how much of the picture's height a man fills
  L.fov = lensFor(c.wide ? mix(0.24, 0.36) : c.near ? mix(c.hit ? 0.5 : 0.43, 0.79) : mix(c.hit ? 0.47 : 0.36, 0.66), Math.hypot(L.r, L.h - 1)); L.sx = 0; L.sy = mix(c.hit ? -0.08 : 0.04, -0.06); L.drift *= c.low ? 1.9 : 1; c.look = L; return true;
}

/** Numbers that belong to one moment of the tape, drawn on the picture. Returns pins: [{ id, label, value, unit, min, max, w: {x,y,z} }]. */
export function measure(rep, tape, ground, ink, time) {
  const c = rep.clips[rep.i], F = rep.facts, t = rep.t, pins = []; if (!c) return pins; const show = c.show || [], who = c.who >= 0 ? c.who : c.hero; ground.begin(time);
  const h = where(tape, t, who);
  if (show.includes('trail')) {
    const pts = []; for (let s = Math.max(0, t - 1.15); s < t; s += 0.05) { const p = where(tape, s, who); pts.push({ x: p.x, z: p.z }); } pts.push({ x: h.x, z: h.z });
    ground.path(pts, ink.gain, 0.9, { width: 0.34 });
    const q = where(tape, Math.max(0, t - 0.2), who), v = toMph(Math.hypot(h.x - q.x, h.z - q.z) / 0.2); rep.mph = rep.mph === undefined ? v : rep.mph + (v - rep.mph) * 0.3;
    if (rep.mph > 6 && h.y > 0.7) pins.push({ id: 'speed', label: 'Speed', value: rep.mph.toFixed(1), unit: 'mph', min: 0, max: 23, w: { x: h.x, y: 2.25, z: h.z } });
  }
  if (show.includes('ball') && F.throwAt !== null && t > F.throwAt) {
    const pts = [], to = Math.min(t, F.got?.at ?? t); for (let s = F.throwAt + 0.05; s < to; s += 0.04) { tape.ballAt(s, _ball); pts.push({ x: _ball.p.x, y: _ball.p.y, z: _ball.p.z }); }
    if (pts.length > 2) ground.path(pts, ink.gain, 0.85, { width: 0.12 });
  }
  if (show.includes('throw') && F.got && t > F.got.at - 0.1 && F.from) { const g = where(tape, F.got.at, F.got.by); pins.push({ id: 'throw', label: 'Through the air', value: Math.round(Math.hypot(g.x - F.from.x, g.z - F.from.z) / YD), unit: 'yd', min: 0, max: 60, w: { x: h.x, y: 2.3, z: h.z } }); }
  if (show.includes('sep') && F.got && t < F.got.at + 0.45) {
    let best = null, bd = 99; for (let i = 0; i < MEN; i++) if ((i < 11) !== (c.hero < 11)) { const p = where(tape, t, i), d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; best = p; } }
    if (best && bd < 9) { ground.line(h.x, h.z, best.x, best.z, ink.gain, 0.95, { width: 0.1 }); ground.ring(h.x, h.z, 0.55, ink.gain, 0.9, { width: 0.07 }); ground.ring(best.x, best.z, 0.55, '#ffffff', 0.8, { width: 0.07 }); pins.push({ id: 'sep', label: 'Separation', value: Math.max(0, bd / YD - 0.4).toFixed(1), unit: 'yd', min: 0, max: 6, w: { x: h.x, y: 2.25, z: h.z } }); }
  }
  if (show.includes('yac') && F.contact && F.contact.at < t) {
    const a = F.contact, z = t < F.stopAt ? h.z : where(tape, F.stopAt, F.by).z, y = (z - a.z) * F.dir / YD;
    if (y > 1.5) { ground.line(a.x, a.z, a.x, z, '#ffffff', 0.9, { width: 0.1 }); ground.line(a.x - 0.6, a.z, a.x + 0.6, a.z, '#ffffff', 0.9, { width: 0.1 }); pins.length = 0; pins.push({ id: 'yac', label: 'After contact', value: y.toFixed(1), unit: 'yd', min: 0, max: Math.max(10, Math.ceil(y)), w: { x: h.x, y: 2.25, z: h.z } }); }
  }
  ground.end(); return pins;
}
const _ball = { p: V(), axis: V(), roll: 0 };
