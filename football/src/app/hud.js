// Turns the state of the game into the plain model the interface draws (shape in src/ui/model.js).
import * as THREE from 'three';
import { YD, FIELD, toMph } from '../core/units.js';
import { clamp01, hypot2 } from '../core/math.js';
import { B } from '../anim/skeleton.js';
import { createModel } from '../ui/model.js';
import { speedOf } from '../sim/player.js';
import { storyOf } from './story.js';
import { playSheet } from './coach.js';
import { leaders } from './airtime.js';
import { halfTalk } from '../football/advice.js';
import { boxScore } from '../football/stats.js';
import { playCard, zoneOf } from './cards.js';
import { cardAt } from './show.js';
import { overall, rosterOf } from '../football/roster.js';
import { TEAMS } from '../football/teams.js';
import { meterModel } from '../football/special.js';
import { turned, bestMoves } from '../sim/user.js';
import { ripe, threat } from '../sim/timing.js';
import { untilBreak } from '../football/ai/routes.js';
import { openness } from '../football/ai/qb.js';
import { inMesh, coming } from '../football/ai/options.js';
import { hands } from '../input/bindings.js';
import { ringed, lane } from './paint.js';

const _v = new THREE.Vector3(), _q = {}, _u = {}, CORE = [B.hips, B.chest, B.head, B.shinL, B.shinR];
const TITLE = {
  go: 'Go', fade: 'Fade', post: 'Post', skinny: 'Skinny post', corner: 'Corner', slant: 'Slant', hitch: 'Hitch', stick: 'Stick', choice: 'Choice', spot: 'Spot', dig: 'Dig', deepDig: 'Dig', basic: 'Dig', in5: 'Quick in', curl: 'Curl', comeback: 'Comeback', drag: 'Drag', mesh: 'Crosser', over: 'Over', deepOver: 'Deep over',
  out: 'Out', speedOut: 'Quick out', sail: 'Sail', flat: 'Flat', arrow: 'Arrow', swing: 'Swing', wheel: 'Wheel', slotWheel: 'Wheel', seam: 'Seam', bender: 'Bender', sluggo: 'Slant and go', whip: 'Whip', check: 'Check down', angle: 'Angle', leak: 'Leak', slip: 'Screen', bubble: 'Bubble', tunnel: 'Tunnel', block: 'Block', stalk: 'Block',
};
export const routeTitle = (n) => (n ? TITLE[n] || n.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) : '');

const NONE = [], EASY = new Set(['rookie', 'pro']); // the levels that show when the moment has come
export const spotText = (g, teams) => yardText(g.possession, g.yardsToGoal(), g.los < 0 ? -1 : 1, teams);
/** Where team t has the ball, that many yards from the end zone it attacks. */
function yardText(t, far, half, teams) { const own = far > 50, y = Math.round(own ? 100 - far : far); return y === 50 ? { yard: 50, half: 0, text: '50' } : { yard: y, half, text: `${teams[own ? t : 1 - t].abbr} ${y}` }; }

export class Hud {
  constructor(app) {
    this.app = app; this.m = createModel(app.teams[0], app.teams[1]); this.top = 0; this.open = new Map(); this.openAt = 0; this.hands = new Map(); this.lanes = new Map(); this.said = null; this.glow = { id: '', till: 0 };
    // The same call again, straight from the card. On offense nobody huddles, and the clock loses only what a hurry costs.
    app.bus?.on('again', ({ id, flip, side }) => { app.bus.emit('next', {}); const g = app.session.sim.game; if (g.phase !== 'playcall') return; g.callPlay(side, id, flip); if (side === 'O') g.rush = true; });
  }

  /** Screen position in CSS pixels of a world point. */
  project(x, y, z, out) {
    const cam = this.app.camera, v = _v.set(x, y, z).project(cam);
    out.x = (v.x * 0.5 + 0.5) * this.app.width; out.y = (0.5 - v.y * 0.5) * this.app.height;
    out.front = v.z < 1 && v.z > -1; out.onScreen = out.front && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    return out;
  }

  /**
   * A man who is out of the picture: beyond its edge on his side, as high as he would be seen if the lens turned to him. (The plain
   * projection runs away to infinity beside the lens and comes back from the other side behind it: a badge that follows it jumps.)
   */
  brink(x, y, z, out) {
    const cam = this.app.camera, M = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements, cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], d = -(M[2] * x + M[6] * y + M[10] * z + M[14]);
    const a = Math.atan2(cx, d), L = Math.atan((P[8] - 1) / P[0]), R = Math.atan((P[8] + 1) / P[0]), over = a > R ? a - R : a < L ? a - L : 0, k = over ? Math.hypot(cx, d) * Math.cos(over > 0 ? R : L) : Math.max(0.1, d);
    out.x = this.app.width * (over ? (over > 0 ? 1 : 0) + over : (P[0] * cx / k - P[8]) * 0.5 + 0.5); out.y = this.app.height * (0.5 - (P[5] * cy / k - P[9]) * 0.5); out.front = true; out.onScreen = false; return out;
  }

  /** From the lens through a place on the glass, and how far along it the grass is: 0 above it. */
  ray(x, y) { const cam = this.app.camera, d = _v.set(x / this.app.width * 2 - 1, 1 - y / this.app.height * 2, 0.5).unproject(cam).sub(cam.position); d.t = d.y < -1e-4 ? -cam.position.y / d.y : 0; return d; }
  /** Does this place on the glass lie beyond the sideline? The grass under it does, or it is higher than any grass. */
  beyond(x, y) { const d = this.ray(x, y); return d.t > 0 && Math.abs(this.app.camera.position.x + d.x * d.t) > FIELD.HALF_W + 0.5; }
  /**
   * For a hand on a mouse: what the pointer means to the man he plays. The way to the grass under it (x to the right, y away from the
   * lens, as the picture lies), how far that is, and how much to the right of the way he runs now (-1..1).
   */
  toward(px, py, out) {
    const { app } = this, sim = app.session?.sim, e = sim?.players[app.userId]; if (!e) return null; const o = app.camera.position, d = this.ray(px, py), t = d.t > 0 ? d.t : 90 / Math.hypot(d.x, d.z);
    const X = o.x + d.x * t - e.p.x, Z = o.z + d.z * t - e.p.z, D = Math.hypot(X, Z) || 1, yaw = app.director.yaw, s = Math.sin(yaw), c = Math.cos(yaw), v = Math.hypot(e.v.x, e.v.z);
    out.x = (s * Z - c * X) / D; out.y = (c * Z + s * X) / D; out.far = D; out.right = v > 1 ? (Z * e.v.x - X * e.v.z) / (D * v) : out.x; return out;
  }
  /** Who stands under the pointer: his own man there, or 'ball' for whoever has it. */
  under(px, py) {
    const { app } = this, sim = app.session?.sim; if (!sim) return null; const team = sim.settings.user, c = sim.carrier(), off = team === sim.play.offTeam; let best = null, tall = 0;
    for (const e of sim.players) {
      const ball = e === c && e.team !== team; if (!e.onField || !ball && (e.team !== team || off || e.id === app.userId)) continue; const W = app.session.out[e.id].p, top = this.project(W[15], W[16] + 0.25, W[17], _q).y; if (!_q.front) continue; const x = _q.x, foot = this.project(W[15], 0, W[17], _q).y, H = foot - top, air = ball ? 26 : 8;
      if (H > tall && Math.abs(px - x) < H * 0.24 + air && py > top - air && py < foot + air) { tall = H; best = ball ? 'ball' : e.id; }
    }
    return best;
  }

  /** What a menu shows before there is a game: it opens while the stadium is still being built. */
  idle() { const { app, m } = this; m.screen = 'title'; m.settings = app.settings; m.career = app.career; m.trials = app.trials; m.kept = this.app.kept.waits; m.progress = app.progress; m.campus = app.school.campus(); m.films = NONE; return m; }
  /** How strong every team is, for the start and the choice of teams. */
  rate() { this.m.ratings ||= Object.fromEntries(TEAMS.map((t) => [t.id, teamRatings(rosterOf(t))])); }

  update(session) {
    const { app, m } = this, sim = session.sim, g = sim.game, play = sim.play, user = sim.settings.user;
    m.teams = sim.teams; m.userTeam = user; m.paused = app.paused; m.settings = app.settings;
    const G = m.game; G.phase = g.phase; G.quarter = g.quarter; G.clock = g.clock; G.playClock = sim.settings.quick ? 0 : g.playClock; G.clockRunning = g.clockRunning; G.untimed = g.untimed(); G.score = g.score; G.timeouts = g.timeouts;
    G.possession = g.possession; G.down = g.down; G.toGo = g.toGoYards(); G.goalToGo = !play.special && Math.abs(g.first) >= FIELD.GOAL_Z - 0.05; G.flag = !!g.flag; G.spot = spotText(g, sim.teams); G.dir = g.dir;
    // how far they have come on this play, in yards: while somebody runs with it, and after the whistle; null while nobody has made anything yet
    const c = sim.carrier(), res = g.result; G.now = play.special ? null : g.phase === 'live' ? (c && c.ai.runner && c.team === play.offTeam ? (c.p.z - play.losZ) * play.dir / YD : null) : g.phase === 'dead' && res && !res.turnover && res.why !== 'penalty' && res.why !== 'incomplete' ? res.yards : null;
    const foul = res?.why === 'penalty', up = g.phase === 'dead' && res && g.up?.next === 'scrimmage' && (foul || g.phaseT > cardAt(sim)) ? g.up : null; G.wiped = !!up && foul; G.ahead = !!up; // the card says what comes next, and the strip says the same. (A foul took the play back: what he gained is no news)
    if (up) { G.possession = up.t; G.down = up.down; G.toGo = up.line - up.spot; G.goalToGo = up.line > 99.9; G.now = null; G.spot = yardText(up.t, 100 - up.spot, (up.spot - 50) * (up.t === g.possession ? g.dir : -g.dir) < 0 ? -1 : 1, sim.teams); }
    m.mode = this.mode(sim, user);
    const id = app.userId, e = id >= 0 ? sim.players[id] : null;
    if (g.phase !== this.phaseWas) { this.phaseWas = g.phase; if (g.phase === 'presnap') m.lineup++; } m.live = g.phase === 'live'; m.loose = m.live && sim.ball.state === 'loose' && !!sim.ball.live; m.alarm = user === null || !m.live || app.screen !== 'game' ? '' : m.loose ? 'Loose ball. Run onto it.' : m.mode === 'def' && play.offTeam === user && !play.special ? 'They have it. Bring him down.' : ''; m.at = this.moment(sim, user, m.mode);
    m.user = e ? { id, num: e.num, last: e.last, pos: e.pos, side: e.side } : null;
    m.play.off = play.off && !play.special ? app.card(play.off) : null; m.play.def = user !== null && play.offTeam !== user && play.def && !play.special ? app.card(play.def) : null; m.play.flip = play.flip;
    m.kick = m.mode === 'kick' ? meterModel(sim, this.kick || (this.kick = {})) : null; m.choice = app.film || app.replay || app.screen !== 'game' ? null : g.choice;
    const told = g.phase === 'paper' && g.paper && g.paper.rows[g.paper.i], point = told && told.how === 'try' ? told.two ? 'two' : 'pat' : ''; // (a told extra point has no down)
    G.kick = point || (play.special && (g.phase === 'presnap' || g.phase === 'live' || g.phase === 'dead') ? play.special.kind : ''); if (play.special && (g.phase === 'presnap' || g.phase === 'live')) G.phase = { pat: 'pat', kickoff: 'kickoff', safetykick: 'kickoff', onside: 'kickoff' }[play.special.kind] || g.phase; else if (g.phase === 'try' && g.trying === null) G.phase = 'kickoff'; else if (g.phase === 'try' || g.trying !== null && g.phase !== 'dead') G.phase = 'pat';
    m.mesh = this.mesh(sim, user, m.mode); m.hands = m.mesh && m.live ? (m.mesh.keep ? 'mesh' : 'rpo') : m.mode; this.passing(session, m); m.tags = this.tags(session, m, e); if (m.mesh) { const W = session.out[play.qb].p, k = session.out[(sim.slot('RB') || sim.players[play.key]).id].p, q = this.project(W[15], W[16] + 0.3, W[17], _q); m.mesh.top = q.y; m.mesh.mid = q.x; m.mesh.foot = this.project(W[15], 0, W[17], _q).y; m.mesh.side = this.project(k[0], 1, k[2], _q).x < m.mesh.mid ? 1 : -1; } app.school.quiet(m); this.runner(sim, m, e); this.prompt(session, m, e);
    // the call sheet is built once per huddle: the interface compares by identity
    const sheet = `${g.playNo}:${g.phase}:${g.possession}:${g.down}`;
    if (g.phase !== 'playcall' || app.film || app.replay || app.show.scene) m.playSheet = null; else if (this.sheetKey !== sheet || !m.playSheet) { m.playSheet = playSheet(sim); this.sheetKey = sheet; }
    const calm = app.screen === 'game' && !app.school.on && !app.film && !app.replay && !app.show.scene; m.result = !calm ? null : g.phase === 'dead' && g.phaseT > cardAt(sim) ? session.card : g.phase === 'halftime' && g.phaseT > 0.4 ? this.half(sim) : null; m.last = calm && g.lined && session.card || null; m.told = calm && g.phase === 'dead' && session.card?.tone === 'big' ? session.card.title : ''; // the strip says it at once, the card lets the man run it out first
    m.paper = calm ? g.paper : null;
    m.may2 = g.phase === 'dead' && !g.wants2 && !!session.card?.two; m.two = m.may2 && !!app.replay; // his touchdown: he can still ask for two, and while it is shown again a button at the side says so
    m.rest = app.screen !== 'game' || app.film || app.school.on || g.choice ? '' : app.replay ? 'replay' : app.show.scene ? 'scene' : { dead: 'play', paper: 'told', halftime: 'half' }[g.phase] || ''; // this is only shown to him, and a press ends it
    m.giveBack = user === null || !calm || sim.settings.practice || g.possession === user || g.trying !== null || play.special || !['playcall', 'presnap', 'live', 'dead'].includes(g.phase) || g.phase === 'dead' && g.up && g.up.t === user ? '' : g.away ? 'set' : 'ready'; // the rest of their drive in three seconds
    const canAudible = m.mode === 'offPre' || m.mode === 'defPre'; const audKey = m.mode === 'offPre' ? play.off : play.def; if (canAudible && this.audKey !== audKey) { this.audKey = audKey; m.audibles = g.audibles(m.mode === 'offPre' ? 'O' : 'D').map(app.card); } if (!canAudible) { m.audibles = NONE; this.audKey = null; }
    m.school = app.school.model(this); m.campus = app.school.campus(); m.film = app.film && !app.school.on ? app.film.model : null; m.callouts = this.callouts(session, m); m.keep = m.callouts.length ? this.kept(session) : NONE; m.air = app.show.air();
    m.tracer = calm ? this.tracer(sim) : null; if (this.statsAt !== g.box.plays.length || !m.stats) { this.statsAt = g.box.plays.length; m.stats = boxScore(g); }
    m.films = this.filmList(session); if (!m.ratings) this.rate(); if (g.phase !== 'final') m.story = null; else if (!m.story) m.story = storyOf(sim, session.films);
    m.settings.draw = app.quality.draw || m.settings.draw;
    return m;
  }
  /** A kick at the posts, live or told: every twentieth of a second of its flight as a point on the glass. */
  tracer(sim) {
    const b = sim.ball, T = this.kicked ||= { at: new Float32Array(240), xy: new Float32Array(162), n: 0, t: 0, left: 0, w: 0, h: 0 }, up = b.kind === 'kick' && b.state === 'air' && b.t > 0;
    if (up) { if (b.t < T.t) T.n = 0; T.t = b.t; T.left = 1; const i = Math.min(79, Math.floor(b.t * 20)); while (T.n <= i) { T.at[T.n * 3] = b.p.x; T.at[T.n * 3 + 1] = b.p.y; T.at[T.n * 3 + 2] = b.p.z; T.n++; } } else { T.left -= 0.04; T.t = 9; if (T.left <= 0 || b.state === 'held') { T.n = 0; return null; } }
    let n = 0; for (let i = 0; i < T.n; i++) { const q = this.project(T.at[i * 3], T.at[i * 3 + 1], T.at[i * 3 + 2], _q); if (!q.front) continue; T.xy[n * 2] = q.x; T.xy[n * 2 + 1] = q.y; n++; }
    if (up) { const q = this.project(b.p.x, b.p.y, b.p.z, _q); if (q.front) { T.xy[n * 2] = q.x; T.xy[n * 2 + 1] = q.y; n++; } } this.way ||= { xy: T.xy, n: 0, left: 1, w: 0, h: 0 }; const W = this.way; W.n = n; W.left = Math.max(0, T.left); W.w = this.app.width; W.h = this.app.height; return W;
  }
  half(sim) {
    const s = sim.game.score, t = sim.teams, k = `${s}`; if (this.halfKey === k && this.halfOf === sim) return this.halfCard; this.halfKey = k; this.halfOf = sim;
    const [h, v] = boxScore(sim.game).team, row = (label, f) => [label, f(v), f(h)];
    return this.halfCard = { title: 'Halftime', detail: s[0] === s[1] ? `All square at ${s[0]}` : `${t[s[0] > s[1] ? 0 : 1].city} leads ${Math.max(...s)} to ${Math.min(...s)}`, tone: 'info', gauges: [], coach: [leaders(sim), sim.settings.user === null ? '' : halfTalk(sim, sim.settings.user)].filter(Boolean).join(' '), next: 'Second half',
      rows: [row('Total yards', (x) => x.yards), row('Passing', (x) => x.pass), row('Rushing', (x) => x.rush), row('First downs', (x) => x.first), row('Turnovers', (x) => x.turnovers)] };
  }
  filmList(session) { if (this.filmsN !== session.films || this.filmsAt !== session.films.length + ':' + (session.films.at(-1)?.id ?? '')) { this.filmsN = session.films; this.filmsAt = session.films.length + ':' + (session.films.at(-1)?.id ?? ''); this.filmsOut = session.films.slice().sort((a, b) => b.at - a.at); } return this.filmsOut; }

  /** Measurements pinned to the action: how hard the hit was, how fast the ball went. */
  callouts(session, m) {
    const out = this.pins || (this.pins = []), app = this.app, now = session.sim.t; if (app.replay) return app.show.callouts(this); if (app.screen !== 'game' || app.film) return NONE;
    for (let i = out.length - 1; i >= 0; i--) { const c = out[i]; if (now - c.at > c.life || now < c.at) { out.splice(i, 1); continue; } if (!c.w) continue; const p = this.project(c.w.x, c.w.y, c.w.z, _q); c.x = p.x; c.y = p.y; if (!p.front) out.splice(i, 1); }
    return out;
  }
  /** The men nothing may stand on, as boxes on the glass: the user's own, and the one with the ball. */
  kept(session) {
    const list = this.keep || (this.keep = []), c = session.sim.carrier(), own = this.app.userId; list.length = 0;
    for (const id of c && c.id !== own ? [own, c.id] : [own]) { if (id < 0) continue; const W = session.out[id].p, top = this.project(W[15], W[16] + 0.28, W[17], _q).y, x = _q.x; if (!_q.front) continue; const foot = this.project(W[15], 0, W[17], _q).y, half = Math.max(8, Math.abs(foot - top) * 0.24); list.push({ x0: x - half, y0: Math.min(top, foot), x1: x + half, y1: Math.max(top, foot) }); }
    return list;
  }
  /** A man as a box on the glass, in whatever way he flies: helmet, trunk and thighs. What sticks out of it are arms and shins. */
  boxOf(W) {
    const p = W.p, b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }, y = this.project(p[0], p[1], p[2], _q).y, r = Math.abs(y - this.project(p[0], p[1] + 0.2, p[2], _q).y);
    for (const i of CORE) { if (!this.project(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], _q).front) continue; b.x0 = Math.min(b.x0, _q.x - r); b.x1 = Math.max(b.x1, _q.x + r); b.y0 = Math.min(b.y0, _q.y - r); b.y1 = Math.max(b.y1, _q.y + r); } return b;
  }
  pin(id, label, value, unit, max, w, life, t) { const b = this.app.session?.sim.ball.p; if (id === 'hit' && b && w && Math.hypot(w.x - b.x, w.z - b.z) > 2.4) return; /* a block at the other side of the field is nobody's business */ const list = this.pins || (this.pins = []), i = list.findIndex((c) => c.id === id); if (i >= 0) list.splice(i, 1); list.push({ id, label, value, unit, min: 0, max, w, life, at: t, x: w ? 0 : undefined, y: w ? 0 : undefined }); if (list.length > 3) list.shift(); }

  mode(sim, user) {
    const g = sim.game, play = sim.play, c = sim.carrier();
    if (user === null || user === undefined) return 'watch';
    if (g.phase === 'playcall') return 'playcall';
    if (play.special && play.special.meter && play.offTeam === user && (g.phase === 'presnap' || g.phase === 'live')) return 'kick';
    if (g.choice || play.quick && !play.special) return 'watch';
    if (play.special && g.phase === 'live' && play.offTeam !== user && !play.special.away && (play.special.kind === 'fieldgoal' || play.special.kind === 'pat')) return 'def';
    if (play.special && (play.special.kind === 'fieldgoal' || play.special.kind === 'pat') && !play.special.blocked && !c) return 'watch';
    if (play.special) { if (g.phase !== 'live' || !play.special.away) return 'watch'; if (c) return c.team === user ? 'run' : 'def'; return play.offTeam === user ? (play.special.kind === 'fieldgoal' || play.special.kind === 'pat' ? 'watch' : 'def') : sim.ball.state === 'air' && sim.ball.bounces === 0 && !play.special.blocked ? 'field' : 'def'; }
    if (g.phase === 'presnap') return play.offTeam === user ? 'offPre' : 'defPre';
    if (g.phase !== 'live') return 'watch';
    if (c && c.team === user) return play.offTeam === user && c.id === play.qb && !c.ai.runner && play.off.kind !== 'run' ? 'pass' : 'run';
    if (sim.ball.state === 'air' && sim.ball.kind === 'pass') return 'air';
    if (sim.ball.state === 'air' && sim.ball.kind === 'snap' && play.offTeam === user && !play.off.option) return play.off.kind === 'run' ? 'run' : 'pass'; // on its way to him: the thumbs may be there first
    return play.offTeam === user && !turned(sim) ? 'watch' : 'def'; // he who loses the ball is a tackler from that moment on
  }

  /** What the player is about to need: a tip can only be read while nothing moves (src/ui/learned.js). */
  moment(sim, user, mode) {
    const g = sim.game, play = sim.play, sp = play.special; if (user === null || this.app.screen !== 'game' || this.app.film || this.app.replay || this.app.school.on || this.app.show.scene || g.choice || play.quick) return '';
    if (mode === 'offPre') return play.off.option && play.key >= 0 ? (play.off.option.keep ? 'option' : 'rpo') : play.off.kind === 'run' ? 'run' : 'pass'; if (mode === 'defPre') return 'defense'; if (mode === 'kick') return this.kick && this.kick.stage === 'aim' ? 'kick' : '';
    return sp && play.offTeam !== user && (sp.kind === 'kickoff' || sp.kind === 'safetykick' || sp.kind === 'punt') && (g.phase === 'presnap' || g.phase === 'live' && !sim.carrier()) ? 'return' : '';
  }

  passing(session, m) {
    const app = this.app, sim = session.sim, play = sim.play, user = sim.settings.user;
    if (user === null || play.offTeam !== user || play.special || !play.off || play.off.kind === 'run' && !(m.mesh && play.reads.length) || !m.mesh && !['offPre', 'pass', 'air'].includes(m.mode)) { m.passing = null; return; }
    const P = m.passing || (m.passing = { receivers: [] }), qb = sim.players[play.qb];
    P.focusId = play.focus; P.t = play.snapped ? play.t : 0; P.pressure = play.pressure || 0; P.charging = !!play.charge; P.charge = play.charge ? play.charge.hard : 0; P.mph = play.charge?.mph ?? null;
    if (sim.t > this.openAt || sim.t < this.openAt - 0.2) {
      this.openAt = sim.t + 0.1; for (const id of play.reads) { const r = sim.players[id], o = app.separation(sim, r); o.colour = play.snapped && EASY.has(sim.settings.difficulty) ? colourOf(sim, r, this.open.get(id)?.colour) : ''; o.cut = r.ai.legs ? untilBreak(sim, r, 0.2, _u).t + (r.ai.wait || 0) * (play.snapped ? 0 : 1) : null; if (!play.snapped) o.all = o.cut; else o.all = this.open.get(id)?.all ?? o.cut; this.open.set(id, o); }
      if (!play.snapped) hands(play.reads.map((id) => { const r = sim.players[id], h = r.ai.home || r.p, q = sim.toPlay(h.x, h.z, _q); return { id, u: q.u, back: r.slot === 'RB' && q.d < -3 * YD }; }), this.hands); // whose button is whose: settled when the ball is snapped
    }
    P.receivers.length = 0; P.to = play.charge && play.charge.to >= 0 ? play.charge.to : play.focus; P.lead = play.charge ? play.charge.lead : null; P.pull = play.charge?.lead && play.charge.finger ? { x: sim.userCmd?.leadX || 0, y: sim.userCmd?.leadY || 0 } : null; P.rush = this.crowd(session, m);
    play.reads.forEach((id, i) => {
      const r = sim.players[id], W = session.out[id], h = this.project(W.p[15], W.p[16] + 0.42, W.p[17], {}), o = this.open.get(id); this.lanes.set(id, lane(this.hands.get(id) || 0, app.brand)); if (!h.onScreen) this.brink(W.p[15], W.p[16] + 0.42, W.p[17], h);
      P.receivers.push({ id, slot: r.slot, num: r.num, last: r.last, order: i + 1, man: this.hands.get(id) || 0, cut: o && o.all ? clamp01(1 - o.cut / o.all) : 1, open: play.snapped && o ? o.open : 0.5, colour: o?.colour || '', sep: play.snapped && o ? o.sep : undefined, route: routeTitle(r.ai.routeName), lane: this.lanes.get(id) || '', x: h.front ? h.x : app.width / 2, y: h.front ? h.y : app.height, onScreen: h.onScreen, under: null });
      // Before the snap a back stands nearer to the lens than the line: over his head is somebody else's. His lies on the grass before his feet.
      if (!play.snapped && h.onScreen && (r.p.z - play.losZ) * play.dir < -2) { const L = app.camera.position, dx = L.x - W.p[0], dz = L.z - W.p[2], k = 0.6 / (Math.hypot(dx, dz) || 1); P.receivers[i].under = this.project(W.p[0] + dx * k, 0, W.p[2] + dz * k, {}); }
    });
    const W = session.out[qb.id], s = this.project(W.p[33], W.p[34], W.p[35], _q), Q = P.qb || (P.qb = {}); Q.x = s.x; Q.y = s.y;
    Q.top = this.project(W.p[15], W.p[16] + 0.3, W.p[17], _q).y; Q.foot = this.project(W.p[15], 0, W.p[17], _q).y; Q.mid = _q.x; // where he stands on the screen: nothing may cover him
  }

  /** A man as a box on the glass, from the top of his helmet to his shoes. */
  body(session, e, list) { const W = session.out[e.id].p, top = this.project(W[15], W[16] + 0.25, W[17], _q).y, x = _q.x; if (!_q.front) return; const foot = this.project(W[15], 0, W[17], _q).y, half = Math.abs(foot - top) * 0.2; list.push({ x0: x - half, y0: Math.min(top, foot), x1: x + half, y1: Math.max(top, foot) }); }
  /** Whom no badge may cover, as boxes on the glass: at the line everybody's head and number, after the snap the men who come for the passer. */
  crowd(session, m) {
    const sim = session.sim, play = sim.play, q = sim.players[play.qb], list = this.rush || (this.rush = []); list.length = 0;
    if (!play.snapped) { for (const e of sim.players) { if (!e.onField) continue; const W = session.out[e.id].p, top = this.project(W[15], W[16] + 0.22, W[17], _q).y, x = _q.x; if (!_q.onScreen) continue; const h = (this.project(W[0], 0, W[2], _q).y - top) * 0.45; if (h > 0) list.push({ x0: x - h * 0.42, y0: top, x1: x + h * 0.42, y1: top + h }); } return list; }
    for (const d of sim.defense()) if (d.state === 'up' && d.onField && Math.hypot(d.p.x - q.p.x, d.p.z - q.p.z) <= 6.5 && (d.assign?.do === 'rush' || (d.p.z - play.losZ) * play.dir <= 0)) this.body(session, d, list);
    return list;
  }

  /** A read option: who is read, and what can still be done with the ball. From the line on, until it is decided. */
  mesh(sim, user, mode) {
    const play = sim.play, o = !play.special && play.offTeam === user && user !== null && play.off?.option; if (!o || play.off.kind !== 'run' || !(mode === 'offPre' || inMesh(sim)) || !(play.key >= 0)) return null;
    const M = this.me || (this.me = {}), live = mode !== 'offPre'; M.key = play.key; M.keep = !!o.keep; M.comes = live && play.t > 0.28 && coming(sim, sim.players[play.key]); M.live = live; return M;
  }
  /**
   * Slim words over a man, for a moment: whom to read, what the motion gave away, who follows the quarterback's eyes, and under
   * his feet the name of the man who has just become the player's own. One at a time but for the name.
   */
  tags(session, m, e) {
    const sim = session.sim, play = sim.play, g = sim.game, P = sim.players, out = this.tag || (this.tag = []), mine = m.userTeam !== null && play.offTeam === m.userTeam && !play.special, now = sim.t; out.length = 0;
    if (this.app.screen !== 'game' || this.app.film || this.app.replay || this.app.show.scene || m.school || g.phase !== 'presnap' && g.phase !== 'live') { this.eyed = null; return out; }
    const put = (key, id, num, text, tone, low = false) => { const W = session.out[id].p, L = this.app.camera.position, dx = L.x - W[0], dz = L.z - W[2], k = low ? 1.02 / (Math.hypot(dx, dz) || 1) : 0, q = low ? this.project(W[0] + dx * k, 0, W[2] + dz * k, {}) : this.project(W[15], W[16] + 0.34, W[17], {}); /* a name lies before his ring, not on his feet */ if (q.front) out.push({ key, id, num, text, tone, low, x: q.x, y: q.y }); };
    const T = this.moved; if (T && now - T.at < 0.8 && now >= T.at && T.id === e?.id) put('moved', T.id, '', T.text, T.tone);
    const M = m.mesh, w = g.motion; if (M) put('read', M.key, P[M.key].num, M.live && M.comes ? 'comes' : 'is your read', M.comes ? 'hot' : 'key');
    if (!w) this.told = null; else if (mine && w.told && g.phase === 'presnap') { const k = `${w.id}${w.side}`; if (this.told?.k !== k) this.told = { k, at: now }; if (now - this.told.at < 4) { if (w.chaser >= 0) put('tell', w.chaser, P[w.chaser].num, 'ran with him: man coverage', 'man'); else put('tell', w.id, '', 'Nobody followed: zone', 'zone'); } }
    if (m.mode === 'pass' && !play.charge) { // underneath defenders lean toward the man he stares at; one who has clearly started is named
      const f = P[play.focus]; let best = null, bv = 1.5; if (f && play.t > 0.8 && play.focusT > 0.55) for (const d of sim.defense()) { const z = zoneOf(d.assign); if (!z || z.kind === 'match' || d.state !== 'up' || d.engaged) continue; const dx = f.p.x - d.p.x, dz = f.p.z - d.p.z, D = Math.hypot(dx, dz) || 1, v = (d.v.x * dx + d.v.z * dz) / D - Math.max(0, (d.v.x * f.v.x + d.v.z * f.v.z) / (Math.hypot(f.v.x, f.v.z) || 1)) * 0.5; if (D < 15 && D > 2.5 && v > bv) { bv = v; best = d; } }
      const E = this.eyed; if (best && (!E || E.id !== best.id && now - E.at > 1.1)) this.eyed = { id: best.id, at: now, seen: now }; else if (E && best && best.id === E.id) E.seen = now; else if (E && now - E.seen > 0.7) this.eyed = null;
      if (this.eyed) put('eyes', this.eyed.id, P[this.eyed.id].num, 'follows your eyes', 'eyes');
    } else this.eyed = null;
    if (e) { const o = P[ringed(sim, e.id)]; if (this.named !== o.id) { this.named = o.id; this.namedAt = now; } if (now - this.namedAt < 1.8 || g.phase === 'presnap') put('name', o.id, o.num, o.last, 'name', true); }
    return out;
  }

  /** What became of a move the player made: a word over his man, so that he learns when the moment is (src/sim/timing.js). */
  graded(e, now) {
    if (e.type === 'impact') { this.won = now; if (this.moved?.tone === 'cold') this.moved = null; if (this.pins) this.pins = this.pins.filter((c) => c.id !== 'sep'); return; } // he has just run somebody over, or been run over: that has a name now, and nobody tells him that he was too early or how open he had been
    const text = e.type === 'timing' ? { early: 'Too early', late: 'Too late', read: 'He was waiting for it' }[e.how] : e.fell ? '' : e.sweet ? 'Perfect' : '', cold = e.type !== 'beat'; if (text && !(cold && now >= this.won && now - this.won < 0.7)) this.moved = { id: e.by, at: now, text, tone: cold ? 'cold' : 'good' };
  }

  /**
   * The one button worth pressing now, beside the man who can press it: which move a good back would make about the man in front
   * of him, when a tackler is close enough, how to go for the ball in the air. It stays a moment, so that it can be read.
   */
  prompt(session, m, e) {
    const sim = session.sim, now = sim.t, S = this.said, b = sim.ball; m.prompt = null; m.ripe = ''; if (!e || !m.live || sim.play.special && m.mode !== 'run' && m.mode !== 'def') { this.said = null; this.glow.till = 0; return; }
    let id = null; const near = (q) => Math.hypot(q.x - e.p.x, q.z - e.p.z);
    const L = this.glow; if (m.mode === 'run' && !m.mesh && !e.engaged && !e.body) { const a = threat(sim, e), B = a && a.t < 0.75 ? bestMoves(sim, e) : null; if (B && EASY.has(sim.settings.difficulty) && ripe(sim, e, B.order[0].replace(/[LR]$/, ''))) this.glows(B.order[0], now); if (B && B.on.state === 'up' && !B.on.engaged) id = { L: 'juke', R: 'juke' }[B.order[0].slice(-1)] === 'juke' ? (B.order[0].startsWith('spin') ? 'spin' : B.order[0].endsWith('L') ? 'jukeL' : 'jukeR') : B.order[0]; }
    else if (m.mode === 'def' && !m.loose) { if (EASY.has(sim.settings.difficulty) && ripe(sim, e, 'hitstick')) this.glows('hitstick', now); const c = sim.carrier(), g = e.engaged; if (g && g.d === e && g.t > 0.1 && sim.t >= (g.asked ?? 0)) id = 'shed'; else if (c && c.team !== e.team && c.p.y < 0.5) { const d = near(c.p), dx = (c.p.x - e.p.x) / (d || 1), dz = (c.p.z - e.p.z) / (d || 1), into = (e.v.x - c.v.x) * dx + (e.v.z - c.v.z) * dz; if (d < 3.4 && into > 0.5) id = c.holds?.length ? 'strip' : into > 6.5 ? 'hitstick' : sim.userCmd?.chase ? null : 'tackle'; } }
    else if (m.mode === 'air' && b.kind === 'pass' && b.target) {
      const left = b.flight - b.t, D = near(b.target); if (left < 1.1 && left > 0.12) {
        if (e.team === sim.play.offTeam) { let d = 9; for (const q of sim.defense()) d = Math.min(d, Math.hypot(q.p.x - b.target.x, q.p.z - b.target.z)); id = d > 4 ? 'catchRun' : b.target.y > 1.75 && d < 2.2 ? 'catchHigh' : 'catchSecure'; } else if (D < 4 + left * 6) { const r = sim.players[b.to]; id = r && Math.hypot(r.p.x - b.target.x, r.p.z - b.target.z) + 0.6 < D ? 'swat' : 'pick'; }
      }
    }
    if (now < L.till && !e.mv && !e.lunge) m.ripe = L.id; if (m.ripe === 'hitstick') id = m.ripe;
    if (id && (!S || S.id !== id && now - S.at > 0.45)) this.said = { id, at: now, seen: now }; else if (S && (!id || S.id !== id)) { if (now - S.seen > 0.3) this.said = null; } else if (S) S.seen = now;
    if (!this.said) return; const W = session.out[e.id].p, top = this.project(W[15], W[16] + 0.2, W[17], _q), P = this.pr || (this.pr = {}); P.id = this.said.id; P.x = top.x; P.y = top.y; const foot = this.project(W[15], 0, W[17], _q); P.foot = foot.y; P.at = this.said.at; P.hot = !!m.ripe; if (foot.front) m.prompt = P;
  }

  /** Now is the moment for it. The light stays a little: one that flickers tells a thumb nothing. */
  glows(id, now) { const L = this.glow; if (now < L.till && L.id !== id) return; L.id = id; L.till = now + 0.2; }

  runner(sim, m, e) {
    const c = sim.carrier();
    if (!c || m.mesh || !(m.mode === 'run' || (m.mode === 'watch' && c.ai.runner && sim.game.phase === 'live'))) { m.runner = null; this.top = 0; return; }
    const mph = toMph(speedOf(c)); this.top = Math.max(this.top, mph);
    const sp = sim.play.special, d = (c.p.z - sim.play.losZ) * sim.play.dir / YD; m.runner = { mph, stamina: c.stamina, gained: sp && sp.retBy === c.id ? sp.retFrom - (50 + c.p.z * sim.play.dir / YD) : d, top: this.top };
  }
}

/** Team ratings by area for the team screen. rosters: [{ id, roster }] */
export function teamRatings(roster) {
  const o = (pos, n) => { const L = (roster.by[pos] || []).slice(0, n); return L.length ? L.reduce((s, m) => s + overall(m), 0) / L.length : 70; }, r = Math.round, mean = (...a) => a.reduce((x, y) => x + y, 0) / a.length;
  const t = { pass: r(mean(o('QB', 1), o('QB', 1), o('WR', 3), o('TE', 1))), run: r(mean(o('HB', 1), o('T', 2), o('G', 2), o('C', 1))), coverage: r(mean(o('CB', 3), o('FS', 1), o('SS', 1))), front: r(mean(o('DE', 2), o('DT', 2), o('OLB', 1), o('MLB', 1))), special: r(mean(o('K', 1), o('P', 1))) };
  t.overall = r(mean(t.pass, t.pass, t.run, t.coverage, t.front)); return t;
}

/**
 * What the ring round a man's number says: thrown to now, does he catch it? 'yes' eight times in ten and nobody else ever does, 'some'
 * every second time, 'no' one time in four. How far away the nearest man is says next to nothing about it (tried with 2000 throws).
 */
export function colourOf(sim, r, was = '') {
  if (r.state !== 'up' || r.engaged) return 'no'; const o = openness(sim, sim.players[sim.play.qb], r), p = o.pc - (o.ready ? 0 : 0.12);
  return p > (was === 'yes' ? 0.60 : 0.67) ? 'yes' : p < (was === 'no' ? 0.49 : 0.43) ? 'no' : 'some';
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
