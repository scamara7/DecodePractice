// What to show again, and from where. Reads the tape of the play that just ended, finds the moment that decided it, and
// plans two or three pieces of film: one that shows how it came about, one close up in slow motion, one that explains.
import { findAngle, facing, lensFor } from '../render/angles.js';
import { makeWorldPose } from '../anim/skeleton.js';
import { YD, FIELD, toMph } from '../core/units.js';
import { clamp } from '../core/math.js';

const MEN = 22, V = () => ({ x: 0, y: 0, z: 0 });

/** Is this play worth stopping for? 0 = no; more = more. */
export function worth(sim, facts) {
  const r = sim.game.result, H = sim.play.honour; if (!r || r.kick) return 0;
  if (r.why === 'touchdown' || r.turnover) return 3; if (H?.kind === 'sack') return 2;
  if (r.yards >= 20 || facts.broken >= 3) return 2; if (facts.hit > 480 && r.why === 'down') return 1.5;
  return 0;
}

/** kind: 'td' 'turnover' 'sack' 'big' 'hit' 'play'. Returns { clips, title, detail } or null. */
export function planReplay(tape, sim, facts, aspect, asked = false) {
  const r = sim.game.result; if (!r || (r.kick && !asked) || tape.n < 60) return null;
  const ev = tape.events, last = (type, ok = () => true) => { for (let i = ev.length - 1; i >= 0; i--) if (ev[i].type === type && ok(ev[i])) return ev[i]; return null; };
  const snap = tape.snapAt, end = tape.length - 0.05, H = sim.play.honour, thrown = last('throw'), got = last('intercept') || last('catch'), down = last('tackle'), score = last('touchdown'), stop = last('whistle')?.at ?? end;
  const by = r.by >= 0 ? r.by : sim.play.qb, kind = r.why === 'touchdown' ? 'td' : r.turnover ? 'turnover' : H?.kind === 'sack' ? 'sack' : r.why === 'down' && facts.hit > 480 && r.yards < 20 ? 'hit' : r.yards >= 15 ? 'big' : 'play';
  const pass = thrown && got && got.at > thrown.at, hits = ev.filter((e) => e.type === 'hit' && e.at > snap), hardest = hits.reduce((a, b) => (!a || b.impulse > a.impulse ? b : a), null), broke = ev.filter((e) => e.type === 'breakTackle' && e.by === by).pop();
  const clips = [], tall = aspect < 0.85, first = pass ? got.at : broke ? broke.at : kind === 'hit' && hardest ? hardest.at : score ? score.at - 0.5 : down ? down.at - 0.25 : stop - 0.4;
  const add = (o) => { const c = { shot: 'replay', side: 1, speed: 1, ...o }; c.from = clamp(c.from, Math.max(0, snap - 0.3), end - 0.3); c.to = clamp(c.to, c.from + 0.25, end); if (aim(tape, c, tall)) clips.push(c); };
  const other = kind === 'sack' || kind === 'hit' ? (down?.by ?? hardest?.a ?? -1) : -1, last2 = () => clips[clips.length - 1]?.look?.az ?? null;

  if (r.kick) { /* from high up, below */ } else if (kind === 'sack') {
    const K = down?.at ?? first;
    add({ hero: by, mate: other, from: K - 1.7, to: K + 0.5, speed: 0.85, at: K, wide: 1, show: ['trail'], who: other });
    add({ hero: by, mate: other, from: K - 0.45, to: K + 0.75, speed: 0.5, slow: { at: K, v: 0.17, w: 0.35 }, at: K, avoid: last2(), show: ['hit'] });
  } else if (kind === 'turnover' && got) {
    add({ hero: got.by, from: (thrown?.at ?? got.at - 1.2) - 0.35, to: got.at + 0.5, speed: 0.9, at: got.at, wide: 1, show: ['ball'] });
    add({ hero: got.by, from: got.at - 0.5, to: got.at + 0.7, speed: 0.5, slow: { at: got.at, v: 0.17, w: 0.4 }, at: got.at, avoid: last2(), show: ['sep'] });
    if (score) add({ hero: by, from: score.at - 1, to: score.at + 0.3, speed: 0.6, at: score.at, show: ['trail'] });
  } else if (pass) {
    const long = Math.max(0, stop - got.at);
    add({ hero: got.by, from: Math.max(thrown.at - 0.4, got.at - 2.1), to: got.at + 0.45, speed: 0.9, at: got.at, wide: 1, show: ['ball', 'throw'] });
    add({ hero: got.by, from: got.at - 0.55, to: got.at + 0.7, speed: 0.55, slow: { at: got.at, v: 0.17, w: 0.4 }, at: got.at, avoid: last2(), show: ['sep'] });
    if (broke && broke.at > got.at + 0.8) add({ hero: by, from: broke.at - 0.5, to: broke.at + 0.7, speed: 0.55, slow: { at: broke.at, v: 0.2, w: 0.35 }, at: broke.at, avoid: last2(), show: ['trail', 'yac'] });
    else if (long > 1.6) add({ hero: by, from: stop - 1.5, to: stop + 0.25, speed: 0.75, at: stop - 0.4, show: ['trail', 'yac'] });
  } else {
    const K = first;
    add({ hero: by, from: Math.max(snap + 0.5, K - 1.9), to: K + 0.6, speed: 0.9, at: K, wide: 1, show: ['trail'] });
    add({ hero: by, mate: kind === 'hit' ? other : broke ? broke.from ?? -1 : -1, from: K - 0.5, to: K + 0.75, speed: 0.55, slow: { at: K, v: 0.18, w: 0.4 }, at: K, avoid: last2(), show: kind === 'hit' ? ['hit'] : ['trail'] });
    if (score && score.at - K > 1.2) add({ hero: by, from: score.at - 1.1, to: score.at + 0.35, speed: 0.6, at: score.at, avoid: last2(), show: ['trail', 'yac'] });
  }
  // Nothing clear from down on the field, but he asked for it: the whole end of the play from the top of the stands.
  if (!clips.length && asked) add({ hero: by, from: Math.max(snap, stop - 3.4), to: stop + 0.2, speed: 0.75, at: Math.max(snap, stop - 1), wide: 1, high: 1, show: r.kick ? [] : ['trail'] });
  if (!clips.length) return null;
  const strongest = hardest && (hardest.at > (down?.at ?? 1e9) - 0.8 || kind === 'hit') ? hardest : null;
  return { kind, clips, facts: { throwAt: thrown?.at ?? null, from: thrown ? where(tape, thrown.at, thrown.by) : null, got: got ? { at: got.at, by: got.by } : null, hit: strongest ? { at: strongest.at, x: strongest.x, z: strongest.z, y: strongest.y, lb: Math.round(strongest.force || strongest.impulse / 0.12 / 4.448) } : null, contact: firstContact(tape, hits, by), stopAt: stop, by, dir: sim.play.dir, sep: null } };
}

const where = (tape, t, i) => { const o = V(); tape.where(t, i, o); return o; };
function firstContact(tape, hits, by) { const e = hits.find((h) => (h.a === by || h.b === by) && h.impulse > 60); return e ? { at: e.at, ...where(tape, e.at, by) } : null; }

/** Finds the place for the camera: clear at every moment the clip shows. */
const W = makeWorldPose();
function aim(tape, c, tall) {
  const n = 5, moments = [];
  for (let k = 0; k < n; k++) {
    const t = clamp(c.from + (c.to - c.from) * k / (n - 1), 0, tape.length - 0.05), men = Array.from({ length: MEN }, (_, i) => where(tape, t, i)), h = men[c.hero], near = 1 - Math.min(1, Math.abs(t - c.at) / 1.4);
    let yaw = null; if (h.y > 0.62) { tape.pose(t, c.hero, W); yaw = facing(W); } moments.push({ h, yaw, men, w: 0.12 + near * 0.3 });
  }
  const skip = c.mate >= 0 ? [c.hero, c.mate] : c.hero, wide = !!c.wide;
  const L = findAngle(moments, { skip, avoid: c.avoid ?? null, radii: c.high ? [15, 20] : wide ? [10.5, 13.5] : [6, 7.6], heights: c.high ? [8, 11, 14] : wide ? [3.4, 5.2, 7.5] : [1.3, 1.9, 2.9], prefer: wide ? 1.35 : 0.7, fan: wide ? 0.35 : 0.6, limit: c.high ? 1e3 : wide ? 4.5 : 3 }); if (!L) return false;
  L.fov = lensFor(wide ? (tall ? 0.26 : 0.36) : tall ? 0.44 : 0.72, L.r); L.sx = tall ? 0 : 0.14; L.sy = tall ? 0.04 : -0.04; c.look = L; return true;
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
  if (show.includes('throw') && F.got && t > F.got.at - 0.1 && F.from) { const g = where(tape, F.got.at, F.got.by); pins.push({ id: 'throw', label: 'Throw, measured through the air', value: Math.round(Math.hypot(g.x - F.from.x, g.z - F.from.z) / YD), unit: 'yd', min: 0, max: 60, w: { x: h.x, y: 2.3, z: h.z } }); }
  if (show.includes('sep') && F.got && t < F.got.at + 0.45) {
    let best = null, bd = 99; for (let i = 0; i < MEN; i++) if ((i < 11) !== (c.hero < 11)) { const p = where(tape, t, i), d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; best = p; } }
    if (best && bd < 9) { ground.line(h.x, h.z, best.x, best.z, ink.gain, 0.95, { width: 0.1 }); ground.ring(h.x, h.z, 0.55, ink.gain, 0.9, { width: 0.07 }); ground.ring(best.x, best.z, 0.55, '#ffffff', 0.8, { width: 0.07 }); pins.push({ id: 'sep', label: 'Separation', value: Math.max(0, bd / YD - 0.4).toFixed(1), unit: 'yd', min: 0, max: 6, w: { x: h.x, y: 2.25, z: h.z } }); }
  }
  if (show.includes('hit') && F.hit && t >= F.hit.at - 0.02) { ground.ring(F.hit.x, F.hit.z, 0.6 + (t - F.hit.at) * 2.2, ink.gain, Math.max(0, 0.9 - (t - F.hit.at) * 1.2), { width: 0.1 }); pins.push({ id: 'force', label: 'Hit force', value: F.hit.lb.toLocaleString('en-US'), unit: 'lb', min: 0, max: 2400, w: { x: h.x, y: Math.max(1.3, h.y + 1.1), z: h.z } }); }
  if (show.includes('yac') && F.contact && F.contact.at < t) {
    const a = F.contact, z = t < F.stopAt ? h.z : where(tape, F.stopAt, F.by).z, y = (z - a.z) * F.dir / YD;
    if (y > 1.5) { ground.line(a.x, a.z, a.x, z, '#ffffff', 0.9, { width: 0.1 }); ground.line(a.x - 0.6, a.z, a.x + 0.6, a.z, '#ffffff', 0.9, { width: 0.1 }); pins.length = 0; pins.push({ id: 'yac', label: 'After contact', value: y.toFixed(1), unit: 'yd', min: 0, max: Math.max(10, Math.ceil(y)), w: { x: h.x, y: 2.25, z: h.z } }); }
  }
  ground.end(); return pins;
}
const _ball = { p: V(), axis: V(), roll: 0 };
