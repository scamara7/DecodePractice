// Turns the state of the game into the plain model the interface draws (shape in src/ui/model.js).
import * as THREE from 'three';
import { YD, FIELD, toMph } from '../core/units.js';
import { clamp01, hypot2 } from '../core/math.js';
import { createModel } from '../ui/model.js';
import { speedOf } from '../sim/player.js';

const _v = new THREE.Vector3(), _q = {};
const TITLE = { go: 'Go', fade: 'Fade', post: 'Post', corner: 'Corner', slant: 'Slant', hitch: 'Hitch', stick: 'Stick', dig: 'Dig', curl: 'Curl', drag: 'Drag', out: 'Out', flat: 'Flat', wheel: 'Wheel', seam: 'Seam' };
export const routeTitle = (n) => (n ? TITLE[n] || n.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) : '');

export function spotText(g, teams) {
  const own = g.yardsToGoal() > 50, y = Math.round(own ? 100 - g.yardsToGoal() : g.yardsToGoal());
  if (y === 50) return { yard: 50, half: 0, text: '50' };
  const t = own ? g.possession : 1 - g.possession;
  return { yard: y, half: g.los < 0 ? -1 : 1, text: `${teams[t].abbr} ${y}` };
}

export class Hud {
  constructor(app) { this.app = app; this.m = createModel(app.teams[0], app.teams[1]); this.top = 0; this.open = new Map(); this.openAt = 0; }

  /** Screen position in CSS pixels of a world point. */
  project(x, y, z, out) {
    const cam = this.app.camera, v = _v.set(x, y, z).project(cam);
    out.x = (v.x * 0.5 + 0.5) * this.app.width; out.y = (0.5 - v.y * 0.5) * this.app.height;
    out.front = v.z < 1 && v.z > -1; out.onScreen = out.front && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    return out;
  }

  update(session) {
    const { app, m } = this, sim = session.sim, g = sim.game, play = sim.play, user = sim.settings.user;
    m.teams = sim.teams; m.userTeam = user; m.paused = app.paused; m.settings = app.settings;
    const G = m.game; G.phase = g.phase; G.quarter = g.quarter; G.clock = g.clock; G.playClock = g.playClock; G.clockRunning = g.clockRunning; G.score = g.score; G.timeouts = g.timeouts;
    G.possession = g.possession; G.down = g.down; G.toGo = g.toGoYards(); G.goalToGo = Math.abs(g.first) >= FIELD.GOAL_Z - 0.05; G.spot = spotText(g, sim.teams); G.dir = g.dir;
    m.mode = this.mode(sim, user);
    const id = app.userId, e = id >= 0 ? sim.players[id] : null;
    m.user = e ? { id, num: e.num, last: e.last, pos: e.pos, side: e.side } : null;
    m.play.off = play.off ? app.card(play.off) : null; m.play.def = user !== null && play.offTeam !== user && play.def ? app.card(play.def) : null; m.play.flip = play.flip;
    this.passing(session, m); this.runner(sim, m, e);
    return m;
  }

  mode(sim, user) {
    const g = sim.game, play = sim.play, c = sim.carrier();
    if (user === null || user === undefined) return 'watch';
    if (g.phase === 'playcall') return 'playcall';
    if (play.special && play.special.meter && play.offTeam === user) return 'kick';
    if (g.phase === 'presnap') return play.offTeam === user ? 'offPre' : 'defPre';
    if (g.phase !== 'live') return 'watch';
    if (c && c.team === user) return play.offTeam === user && c.id === play.qb && !c.ai.runner && play.off.kind !== 'run' ? 'pass' : 'run';
    if (sim.ball.state === 'air' && sim.ball.kind === 'pass') return 'air';
    return play.offTeam === user ? 'watch' : 'def';
  }

  passing(session, m) {
    const app = this.app, sim = session.sim, play = sim.play, user = sim.settings.user;
    if (user === null || play.offTeam !== user || play.special || !play.off || play.off.kind === 'run' || !['offPre', 'pass', 'air'].includes(m.mode)) { m.passing = null; return; }
    const P = m.passing || (m.passing = { receivers: [] }), qb = sim.players[play.qb];
    P.focusId = play.focus; P.t = play.snapped ? play.t : 0; P.pressure = play.pressure || 0; P.charging = !!play.charge; P.charge = play.charge ? clamp01(play.charge.power ?? play.charge.t / 0.55) : 0; P.mph = play.charge?.mph ?? null;
    if (play.snapped && sim.t > this.openAt) { this.openAt = sim.t + 0.1; for (const id of play.reads) this.open.set(id, app.separation(sim, sim.players[id])); }
    P.receivers.length = 0;
    play.reads.forEach((id, i) => {
      const r = sim.players[id], W = session.out[id], h = this.project(W.p[15], W.p[16] + 0.42, W.p[17], {}), o = this.open.get(id);
      P.receivers.push({ id, slot: r.slot, num: r.num, last: r.last, order: i + 1, open: play.snapped && o ? o.open : 0.5, sep: play.snapped && o ? o.sep : undefined, route: routeTitle(r.ai.routeName), x: h.front ? h.x : app.width / 2, y: h.front ? h.y : app.height, onScreen: h.onScreen });
    });
    const W = session.out[qb.id], s = this.project(W.p[33], W.p[34], W.p[35], _q); P.qb = { x: s.x, y: s.y };
  }

  runner(sim, m, e) {
    const c = sim.carrier();
    if (!c || !(m.mode === 'run' || (m.mode === 'watch' && c.ai.runner && sim.game.phase === 'live'))) { m.runner = null; this.top = 0; return; }
    const mph = toMph(speedOf(c)); this.top = Math.max(this.top, mph);
    m.runner = { mph, stamina: c.stamina, gained: (c.p.z - sim.play.losZ) * sim.play.dir / YD, top: this.top };
  }
}

/** Yards to the nearest defender, and a 0..1 openness that also counts the time he needs to close. */
export function separation(sim, r) {
  let best = 99, o = 1;
  for (const d of sim.players) {
    if (d.team === r.team || d.state !== 'up') continue;
    const dx = r.p.x - d.p.x, dz = r.p.z - d.p.z, D = hypot2(dx, dz); if (D < best) best = D;
    const closing = ((d.v.x - r.v.x) * dx + (d.v.z - r.v.z) * dz) / (D || 1);
    o = Math.min(o, clamp01((D - 0.5 - Math.max(0, closing) * 0.35) / 4.2));
  }
  return { sep: Math.max(0, best / YD - 0.4), open: o };
}
