// What gets painted on the turf at each moment, and why: the line to gain, whose eyes are where, which area each
// defender owns, who has whom. Colours follow the coaching convention: cyan zones, purple match zones, red man,
// dashed purple for the man a defender is reading.
//
// Painting works from a description of the moment, not from the simulation, so the film room can paint any past
// moment exactly as it was.
import { YD, FIELD } from '../core/units.js';
import { clamp01, lerp } from '../core/math.js';
import { carry } from '../sim/kick.js';
import { placeOf } from '../football/ai/qb.js';
import { inMesh } from '../football/ai/options.js';
import { zoneOf } from './cards.js';

export const INK = { los: '#4aa8ff', gain: '#ffd21f', zone: '#37d5ff', deep: '#2f9dff', match: '#b06bff', man: '#ff4b3e', read: '#cda2ff', eyes: '#ffffff', user: '#ffd21f', route: '#ffffff', ball: '#ffd21f', rush: '#ff8a3d' };
const _w = {}, QUIET = new Set(['coin', 'halftime', 'try', 'final']);
/** The way a man runs has the colour of the button that throws to him: 0 nobody's button, 1..5 as the buttons lie (src/app/hud.js hands). */
const LANES = { any: ['#ffffff', '#ff9fe0', '#5fe8bd', '#ff8a6b', '#aeb0ff', '#ffffff'], xbox: ['#ffffff', '#64b0ff', '#ffd23e', '#ff7a62', '#a6f57c', '#ffffff'] };
export const lane = (man, brand) => (LANES[brand] || LANES.any)[man] || '#ffffff';

/** Everything the paint needs to know about this instant, as plain data that can be kept. */
export function describe(sim) {
  const play = sim.play, g = sim.game, b = sim.ball, D = [], R = [];
  if (play.off && !play.special) for (const e of sim.players) {
    if (!e.onField) continue;
    if (e.side === 'D' && e.assign) {
      const as = e.assign, z = zoneOf(as), key = e.ai.key ?? (as.do === 'man' ? sim.slot(as.on)?.id : undefined);
      if (z) sim.toWorld(z.u * YD, z.d * YD, _w);
      D.push({ id: e.id, do: as.do, key: key ?? -1, why: e.ai.why || '', zone: z ? { x: _w.x, z: _w.z, w: z.w * YD, h: z.h * YD, kind: z.kind } : null });
    } else if (e.side === 'O' && e.ai.legs) R.push({ id: e.id, legs: e.ai.legs, leg: e.ai.route ? e.ai.route.leg : 0, name: e.ai.routeName, why: e.ai.why || '' });
  }
  const qb = sim.players[play.qb], c = play.charge, to = c && sim.players[c.to >= 0 ? c.to : play.focus];
  return {
    phase: g.lined ? 'line' : g.phase === 'playcall' ? 'try' : g.phase, t: play.t, holder: b.state === 'held' ? b.holder : -1, running: b.state === 'held' && !!sim.players[b.holder]?.ai.runner, runDir: b.state === 'held' && sim.players[b.holder].team !== play.offTeam ? -play.dir : play.dir, losZ: play.losZ, first: g.first, dir: play.dir, special: !!play.special, kick: play.special && (g.phase === 'presnap' || g.phase === 'live') ? aimMark(play.special) : null, qb: play.qb, focus: play.focus, focusT: play.focusT, pressure: play.pressure || 0,
    key: play.off?.option && play.key >= 0 && (g.phase === 'presnap' || inMesh(sim)) ? play.key : -1, // a read option: the man whom nobody blocks
    eyes: play.focus >= 0 && b.state === 'held' && qb && !qb.ai.runner && b.holder === play.qb,
    way: g.phase === 'paper' && !g.paper.rows[g.paper.i].tee ? { from: g.dir * (g.paper.start - 50) * YD, to: g.dir * (g.paper.ball - 50) * YD, dir: g.dir, ink: sim.teams[g.paper.team].colors.primary } : null, // a drive that is told
    aim: to && to.ai.legs ? placeOf(sim, qb, to, c.power, c.lead) : null, // where it would come down if he let go now
    ball: b.state === 'air' && b.kind !== 'snap' && b.kind !== 'pitch' && b.target ? { x: b.target.x, z: b.target.z, left: clamp01(1 - b.t / Math.max(0.2, b.flight)) } : null, D, R, near: chasers(sim, b),
  };
}

/** The man the ring lies round. Before a run begins that is the one who will get the ball: he is the one the player is about to steer. */
export function ringed(sim, id) {
  const P = sim.play, off = P.off, back = sim.game.phase === 'presnap' && P.offTeam === sim.settings.user && !P.special && !P.quick && off?.kind === 'run' && off.scheme !== 'sneak' && !off.option ? sim.slot('RB') : null; return back ? back.id : id;
}

/** Who gets at the man with the ball next, if nothing happens: { id, k }, k from 0 (more than a second away) to 1 (he is there). Whoever is held by a blocker does not count. */
function chasers(sim, b) {
  const e = b.state === 'held' ? sim.players[b.holder] : null, out = []; if (!e || sim.game.phase !== 'live') return out; const most = e.ai.runner ? 0.8 : 1.3;
  for (const d of sim.players) {
    if (!d.onField || d.team === e.team || d.engaged || d.state !== 'up') continue; const x = d.p.x - e.p.x, z = d.p.z - e.p.z, D = Math.hypot(x, z); if (D > 9) continue;
    const v = ((e.v.x - d.v.x) * x + (e.v.z - d.v.z) * z) / Math.max(0.3, D), k = 1 - Math.max(0, D - 1) / Math.max(1.5, v) / most; if (k > 0 && v > 0.5) out.push({ id: d.id, k });
  }
  return out.sort((p, q) => q.k - p.k).slice(0, 3);
}

/** While the user aims: which way it will start, and for punts and kickoffs where it comes down with the power as it is. */
const _k = { x: 0, z: 0, x0: 0, z0: 0, x1: 0, z1: 0, ring: false };
function aimMark(sp) {
  if (!sp.meter) return null; const h = sp.yaw - sp.aim * sp.turnMax, place = sp.kind === 'fieldgoal' || sp.kind === 'pat', far = (place ? 16 : carry(sp.kind, sp.step === 'aim' ? sp.need : sp.power, sp.leg)) * YD, sx = Math.sin(h), cz = Math.cos(h);
  _k.ring = !place; _k.x = sp.spot.x + sx * far; _k.z = sp.spot.z + cz * far; _k.x0 = sp.spot.x + sx * 1.2; _k.z0 = sp.spot.z + cz * 1.2; const n = place ? far : 18; _k.x1 = sp.spot.x + sx * n; _k.z1 = sp.spot.z + cz * n; return _k;
}

export class FieldPaint {
  constructor(ground) { this.g = ground; this.eye = 0; this.mine = -1; this.call = 0; this.on = 1; this.made = 0; this.past = true; }

  /** where(id) gives the position used for rendering, so rings never trail their man. */
  draw(s, where, { time, dt, user = null, ballAt = null, eyes = true, zones = false, routes = 0, openness = null, extra = null, lens = null, lanes = null }) {
    const g = this.g; g.begin(time);
    if (!s || QUIET.has(s.phase)) return g.end();
    const W = FIELD.HALF_W - 0.05, live = s.phase === 'live';
    if (s.way) this.way(s.way);
    if (!s.special) {
      g.line(-W, s.losZ, W, s.losZ, INK.los, 0.8, { width: 0.17, grass: 0.55 });
      if (Math.abs(s.first) < FIELD.GOAL_Z - 0.05) g.line(-W, s.first, W, s.first, INK.gain, 0.95, { width: 0.23, grass: 0.45 });
      const h = live && s.running && s.runDir === s.dir ? where(s.holder) : null, past = !!h && (h.z - s.first) * s.dir > 0; // he runs over it: it flashes, from him out to both sidelines
      if (past && !this.past) { this.made = 1; this.madeX = h.x; } this.past = h ? past : true;
      if (this.made > 0) { this.made = Math.max(0, this.made - dt * 1.7); const L = (1 - this.made * this.made) * 62, k = this.made; g.line(Math.max(-W, this.madeX - L), s.first, Math.min(W, this.madeX + L), s.first, '#fff6c8', k, { width: 0.23 + 0.1 * k, grass: 0.45 * (1 - k) }); }
    }
    if (zones) this.coverage(s, where, user ? user.id : -1);
    if (routes > 0) this.routes(s, where, routes, lens, lanes);
    if (openness) for (const o of openness) { const p = where(o.id); g.ring(p.x, p.z, 0.95, o.open > 0.62 ? '#46e08a' : o.open > 0.32 ? INK.gain : INK.man, 0.95, { width: 0.1, part: Math.max(0.06, o.open) }); }
    if (extra) extra(g, where, time);
    this.eye = lerp(this.eye, eyes && s.eyes && (live || s.phase === 'presnap') ? 1 : 0, 1 - Math.exp(-dt * 12));
    if (this.eye > 0.02 && s.focus >= 0 && !(s.key >= 0)) {
      const f = where(s.focus), q = where(s.qb);
      g.disc(f.x, f.z, 0.82, INK.eyes, 0.34 * this.eye); g.ring(f.x, f.z, 1.02, INK.eyes, 0.9 * this.eye, { width: 0.06 });
      const k = 1 + 2.4 / Math.max(3, Math.hypot(f.x - q.x, f.z - q.z)); if (live) g.cone(q.x, q.z, lerp(q.x, f.x, k), lerp(q.z, f.z, k), 4.2, INK.eyes, 0.2 * this.eye); // where his eyes are, the defence sees it too
    }
    if (s.key >= 0 && eyes) { const k = where(s.key), q = where(s.qb), beat = 0.5 + 0.5 * Math.sin(time * 9); g.ring(k.x, k.z, 0.95 + 0.12 * beat, INK.gain, 0.95, { width: 0.1 }); g.disc(k.x, k.z, 0.8, INK.gain, 0.28); if (live) g.line(q.x, q.z, k.x, k.z, INK.gain, 0.5, { width: 0.07, dash: 0.8, phase: -time * 3 }); }
    if (s.kick && user) { const k = s.kick; if (k.ring) { g.ring(k.x, k.z, 2.2, INK.ball, 0.95, { width: 0.16 }); g.disc(k.x, k.z, 0.45, INK.ball, 0.9); } g.line(k.x0, k.z0, k.x1, k.z1, INK.ball, 0.55, { width: 0.12, dash: 1.2 }); }
    if (s.aim) { g.ring(s.aim.x, s.aim.z, 0.62, INK.ball, 0.95, { width: 0.06 }); g.disc(s.aim.x, s.aim.z, 0.16, INK.ball, 0.95); }
    if (s.ball) {
      g.ring(s.ball.x, s.ball.z, 0.55 + s.ball.left * 1.5, INK.ball, 0.9, { width: 0.07 }); g.disc(s.ball.x, s.ball.z, 0.3, INK.ball, 0.8);
      if (ballAt) g.glow(ballAt.x, ballAt.z, 0.5 + ballAt.y * 0.05, '#000000', 0.45);
    }
    this.on = s.phase === 'dead' ? Math.max(0, this.on - dt * 0.8) : 1; // after the whistle the picture belongs to the players, not to the game
    if (user && this.on > 0) {
      const u = where(user.id); if (user.id !== this.mine) { this.mine = user.id; this.call = live ? 1 : 0; } // another man is his now: a wide ring closes round him, so that the eye finds him
      if (this.call > 0) { this.call = Math.max(0, this.call - dt * 2.6); g.ring(u.x, u.z, 0.72 + 3.4 * this.call * this.call, INK.user, 1 - 0.5 * this.call, { width: 0.10 }); }
      const on = this.on, w = lens ? Math.min(0.11, Math.max(0.032, thin(lens, u.x, u.z))) : 0.08; // a line, not a hoop
      g.glow(u.x, u.z, 1.1, '#000000', 0.16 * on); g.ring(u.x, u.z, 0.74, INK.user, on, { width: w, part: user.hasBall ? Math.max(0.02, user.stamina) : 1 }); g.ring(u.x, u.z, 0.76 + w, INK.user, 0.45 * on, { width: w * 0.22 });
      g.arrow(u.x + Math.sin(user.yaw) * 1.04, u.z + Math.cos(user.yaw) * 1.04, user.yaw, 0.09 + w * 1.1, INK.user, 0.95 * on);
      if (user.id === s.holder) for (const c of s.near) { const p = where(c.id); g.arc(u.x, u.z, 1.7 - 0.62 * c.k, Math.atan2(p.x - u.x, p.z - u.z), 0.16 + 0.12 * c.k, INK.man, (0.35 + 0.65 * c.k) * on, 0.1 + 0.14 * c.k); } // from where it comes, and how soon
    }
    g.end();
  }

  /** How far they have come: a band in their colour from where the drive began, and its point runs with the ball. White round it, because one of the colours is green. */
  way({ from, to, dir, ink }) {
    const g = this.g, yaw = dir > 0 ? 0 : Math.PI, tip = to - dir * 1.9, long = (to - from) * dir > 2.4; if (this.inkOf !== ink) { this.inkOf = ink; this.pale = lighter(ink, 0.13); }
    for (const [col, more] of [['#ffffff', 0.5], [this.pale, 0]]) { if (long) g.line(0, from, 0, tip, col, 1, { width: 2.6 + more }); g.arrow(0, tip, yaw, 2.7 + more, col); }
  }
  /** What the defense is about to do: his own job loud, that of the ten others as quiet as chalk. Nobody steered (me -1): all the same. */
  coverage(s, where, me = -1) {
    const g = this.g;
    for (const d of s.D) {
      const p = where(d.id), z = d.zone, k = me < 0 || d.id === me ? 1 : 0.42, w = d.id === me ? 1.6 : 1;
      if (z) { const ink = INK[z.kind]; g.zone(z.x, z.z, z.w, z.h, ink, 0.46 * k); g.line(p.x, p.z, z.x, z.z, ink, 0.5 * k, { width: 0.05 * w }); }
      if (d.key >= 0) { const q = where(d.key); if (d.do === 'man' && !z) g.line(p.x, p.z, q.x, q.z, INK.man, 0.85 * k, { width: 0.07 * w }); else g.line(p.x, p.z, q.x, q.z, INK.read, 0.85 * k, { width: 0.06 * w, dash: 0.75 }); }
      if (d.do === 'rush' && s.phase === 'presnap') { const q = where(s.qb); g.line(p.x, p.z, lerp(p.x, q.x, 0.45), lerp(p.z, q.z, 0.45), INK.rush, 0.8 * k, { width: 0.07 * w }); }
    }
  }
  routes(s, where, fade, lens, lanes) {
    const g = this.g;
    for (const r of s.R) {
      const p = where(r.id), pts = [{ x: p.x, z: p.z }]; let len = 0;
      for (let i = r.leg; i < r.legs.length; i++) {
        const q = r.legs[i], a = pts[pts.length - 1], d = Math.hypot(q.x - a.x, q.z - a.z);
        if (len + d > 22) { const k = (22 - len) / d; pts.push({ x: lerp(a.x, q.x, k), z: lerp(a.z, q.z, k) }); break; }
        len += d; pts.push({ x: q.x, z: q.z });
      }
      if (pts.length > 1 && len > 0.8) {
        const first = r.id === s.focus, width = first ? 0.42 : 0.32, line = soften(pts), end = line[line.length - 1]; if (lens) for (let i = 0; i < line.length; i++) line[i].w = even(lens, line[i], line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)], first ? 1.4 : 1, width);
        const own = lanes?.get(r.id); g.path(line, own || (first ? INK.gain : INK.route), (first ? 0.95 : own ? 0.82 : 0.62) * fade, { width: lens ? width : 0.12, head: lens ? Math.min(0.8, Math.max(0.2, 5.6 * thin(lens, end.x, end.z) * (first ? 1.2 : 1))) : 0.38 });
      }
    }
  }
}

/** How wide a line on the grass has to be at this place to look equally fine wherever the camera stands. */
const thin = (lens, x, z) => 0.0125 * Math.hypot(lens.at.x - x, lens.at.y, lens.at.z - z) * lens.half;
/** The same for a path at q, between the points a and b: across the picture a line on the grass is seen at a low angle and has to be wider than one that runs away. In shares of the width most. */
function even(lens, q, a, b, k, most) {
  const vx = q.x - lens.at.x, vz = q.z - lens.at.z, flat = Math.hypot(vx, vz) || 1, d = Math.hypot(flat, lens.at.y), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, along = (dx * vx + dz * vz) / (l * flat), across = (dx * vz - dz * vx) / (l * flat) * lens.at.y / d;
  return Math.min(most, Math.max(0.03, 0.0142 * k * d * lens.half / Math.max(0.2, Math.hypot(along, across)))) / most;
}
/** '#rrggbb' with some white in it: paint on grass, not a hole. */
const lighter = (hex, k) => `#${[1, 3, 5].map((i) => Math.round(lerp(parseInt(hex.slice(i, i + 2), 16), 255, k)).toString(16).padStart(2, '0')).join('')}`;
/** Soften the corners of a path so it reads as something a man can run. */
function soften(pts) {
  if (pts.length < 3) return pts;
  const out = [pts[0]], cut = (p, q, r) => { const l = Math.hypot(q.x - p.x, q.z - p.z) || 1; return { x: p.x + (q.x - p.x) / l * r, z: p.z + (q.z - p.z) / l * r }; };
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], r = Math.min(0.9, Math.hypot(b.x - a.x, b.z - a.z) * 0.4, Math.hypot(c.x - b.x, c.z - b.z) * 0.4), s = cut(b, a, r), e = cut(b, c, r);
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push({ x: u * u * s.x + 2 * u * t * b.x + t * t * e.x, z: u * u * s.z + 2 * u * t * b.z + t * t * e.z }); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
