// The broadcast: decides what is on screen from the opening to the final score. Which camera while the ball is live, what
// television does when it is not. It reads the game and never changes it.
import { YD, FIELD } from '../core/units.js';
import { clamp, smooth } from '../core/math.js';
import { kickOf, kickShot } from './kickcam.js';
import { findAngle, facing, lensFor, lensCost } from '../render/angles.js';
import { planReplay, measure, worth } from './highlights.js';
import { lower, driveSummary, quarterBreak, playerOfGame, starsOf } from './airtime.js';
import { INK, ringed } from './paint.js';
import { stakes } from './coach.js';
import { Replay } from './film.js';
import { honour, cardAt, CARD, SOLO } from '../football/ai/after.js';
export { cardAt, CARD };

const P = () => ({ x: 0, y: 1, z: 0 }), V = () => ({ x: 0, z: 0 });

const AHEAD = [0.5, 1.1];
/** Seconds after the whistle. The hit has to breathe: first the picture of it, then what it was worth, then the man himself. */
export const FACE = 2.1;
/** The man a pass was meant for (nobody, when it was thrown away). */
const meant = (sim) => { const t = sim.play.thrown; return t && !t.away && t.to >= 0 ? sim.players[t.to] : null; };
/** A television, not a phone on its side. */
const big = (app) => app.width > app.height && app.height >= 520;
export class Show {
  constructor(app) {
    this.app = app; this.men = Array.from({ length: 60 }, P); this.manyMen = 22; this.hero = -1;
    // what the camera operator is told, one object for the whole evening
    const c = this.ctx = { dir: 1, losZ: 0, ballX: 0, aspect: 1, t: 0, live: false, runPlay: false, holeX: 0, ball: null, qb: null, focus: null, carrier: null, carrierV: null, runDir: 1, receivers: [], landing: null, target: null, targetV: null, user: null, userV: null, duty: null, heroes: [null], men: Array.from({ length: 22 }, P), rivals: [], thumbs: false, left: false };
    this.box = { qb: P(), back: P(), deep: P(), focus: P(), carrier: P(), carrierV: V(), landing: { x: 0, z: 0, left: 0, flight: 1 }, target: P(), targetV: V(), user: P(), ring: P(), userV: V(), duty: P(), hero: P(), recs: Array.from({ length: 6 }, P) }; c.heroes[0] = null;
  }
  /** A new session is on the screen. */
  open() { this.hero = -1; this.shown = -1; this.wiping = false; this.pins = []; this.scene = null; this.strip = null; this.lowerThird = null; this.hush = 0; this.stripT = 0; this.drives = 0; this.quarter = 1; this.sheet = ''; this.before = ''; this.ended = false; this.stake = ''; this.lastPhase = ''; this.blocked = 0; }

  update(dt) {
    const { app } = this, g = app.session.sim.game, d = app.director; if (!app.paused) { this.stepScene(dt); this.news(g, dt); if (app.screen === 'game') this.crowd(g); }
    // On a desk the card and the call sheet stand at one side: the lens slides, so that the men stand beside them. On a phone they lie below, and the shots know it (GLASS in src/render/director.js).
    const desk = app.width > app.height && app.height >= 520, play = app.screen === 'game' && !app.film, card = g.phase === 'dead' && play && !app.replay && !app.school.on && d.shot !== 'hero' && g.phaseT > cardAt(app.session.sim) - 0.4; d.s.slideX = 0; d.s.slideY = g.phase === 'playcall' && !g.lined && play ? (app.width < app.height ? 0.42 : desk ? 0.3 : 0) : card && desk ? 0.1 : 0;
    if (app.replay && app.replay.done && !this.wiping) this.wipe(() => { if (app.replay?.done) { app.replay = null; if (g.phase === 'dead') g.skip(); } });
    if (g.phase !== 'dead' || app.screen !== 'game' || app.film || app.replay || this.wiping || app.paused || app.practice || app.school.on || g.choice || !g.result || this.shown === g.playNo) return;
    const sim = app.session.sim, w = worth(sim, app.session.facts, app.impact.of(g.playNo)), since = g.playNo - this.again;
    if (!w || w < 3 && since > 0 && since < 3) return; // scores with a story and turnovers always, a hit or a long run at most every third play: he is here to play
    const word = app.session.card?.tone === 'big';                                                    // it stands across the whole glass (src/ui/moment.js), and when it leaves the replay is there: nobody waits for a second change of the picture
    if (g.phaseT > (word ? cardAt(sim) + SOLO : sim.settings.auto ? 2 : 1)) this.replay(false, word); // otherwise once the bodies have come to rest and before the next cards
  }
  // ---------------------------------------------------------------- scenes: the opening and the end
  /** steps: [{ dur, air, start() }]. A tap leaves the whole thing. */
  play(name, steps, done) { this.scene = { name, steps, done, i: -1, t: 0, air: null }; this.nextStep(); }
  nextStep() { const S = this.scene; S.i++; S.t = 0; const c = S.steps[S.i]; if (!c) { this.endScene(true); return; } S.air = c.air ? { ...c.air, skip: true } : null; c.start(); }
  stepScene(dt) { const S = this.scene; if (!S || S.leaving) return; S.t += dt; if (S.t >= S.steps[S.i].dur) { this.nextStep(); return; }
    const d = this.app.director, L = d.s.look; if (d.shot !== 'hero' || !L || S.steps[S.i].dur - S.t < 1) { this.blocked = 0; return; }   // somebody walked in front of him: another camera has him
    if (lensCost(d.p.x, d.p.y, d.p.z, this.put(this.box.hero, this.hero), this.bodies(), this.hero) > 1.6) { if ((this.blocked += dt) > 0.35) { this.blocked = 0; this.close(this.hero, L.az); } } else this.blocked = 0;
  }
  endScene(wipe) { const S = this.scene; if (!S || S.leaving) return; const f = () => { if (this.scene === S) this.scene = null; S.done?.(); }; if (wipe) { S.leaving = true; this.wipe(f); } else f(); }
  /** A man on his own, waist up to head to toe, with his name under him. near: more of him, higher up, because a page of words lies over his legs. */
  close(id, avoid = null, near = this.scene?.name === 'mission') { const d = this.app.director; this.hero = id; const L = this.portrait(id, avoid); if (!L) return d.go('aerial', { cut: true, force: true }); const tall = this.app.width < this.app.height; L.sx = tall ? 0 : 0.2; L.sy = tall ? near ? 0.24 : 0.1 : 0.02; L.fov = lensFor(tall ? near ? 0.92 : 0.56 : near ? 1.25 : 0.95, L.r); d.go('hero', { cut: true, force: true, look: L }); }
  /** Of a team's better players, the one whose face the cameras can get at now. */
  bestFace(team) {
    const s = this.app.session.sim, top = starsOf(s, team, 6); let best = -1, cost = 1e9;
    for (let i = 0; i < top.length; i++) { const L = this.portrait(top[i].id); if (L && L.cost + i * 0.12 < cost) { cost = L.cost + i * 0.12; best = top[i].id; } } return best >= 0 ? best : top[0]?.id ?? -1;
  }
  sweep(from) {
    const tall = this.app.width < this.app.height, a0 = from;
    this.app.director.go('scene', { cut: true, force: true, path: (t, c, out) => { const k = Math.min(1, t / 6), a = a0 + t * 0.10, r = 58 - 20 * k; return out(Math.sin(a) * r * 0.78, 25 - 13 * k, Math.cos(a) * r, 0, tall ? 7 : 4, 0, tall ? 62 : 44, 3); } });
  }
  /** The coin toss: the captains face to face, the lens walking slowly round them. The question sits on the other side of the picture. */
  captains() {
    const tall = this.app.width < this.app.height, desk = !tall && this.app.height >= 520;
    this.app.director.go('scene', { cut: true, force: true, path: (t, c, out) => { const a = 0.35 + t * 0.045, r = tall ? 9.4 : 8.2; return out(Math.sin(a) * r, 2.5, Math.cos(a) * r, 0, 1.05, 0, tall ? 54 : 38, 3, 0, 0, 0.12, desk ? -0.3 : 0, tall ? 0.22 : desk ? 0.04 : 0.3); } });
  }
  opening(st = this.app.settings, note = '') {
    const { app } = this, s = app.session.sim, home = s.teams[0], sky = { day: 'afternoon', dusk: 'evening', night: 'night', dome: 'indoors' }[st.time] || st.time, w = { clear: 'clear', rain: 'rain', snow: 'snow', cloudy: 'cloudy', wind: 'wind', fog: 'fog' }[st.weather] || st.weather;
    const star = (t) => ({ dur: 2.5, start: () => { const id = this.bestFace(t); if (id < 0) return; this.scene.air = { ...lower(s, id), skip: true }; this.close(id); } });
    this.play('opening', [{ dur: 3.8, air: { type: 'title', team: 0, line: [note, home.stadium, sky, w].filter(Boolean).join(', ') }, start: () => { app.world.react?.('entrance', { team: 0 }); app.audio?.show?.('entrance'); this.sweep(0.6); } }, star(1), star(0)].filter(Boolean));
  }
  /** One situation instead of a game: he who has to do it, and what it is (src/ui/mission.js). (A moment later: before the men stand no lens can find a free place.) */
  mission(M) { this.quarter = this.app.session.sim.game.quarter; /* the story begins here: no quarter has just ended */ this.play('mission', [{ dur: 1.1, start: () => this.sweep(0.6) }, { dur: 8, start: () => { const id = this.bestFace(M.away ? 1 : 0); if (id >= 0) this.close(id); else this.sweep(0.6); } }]); }
  closing() {
    const { app } = this, s = app.session.sim, g = s.game, best = playerOfGame(s), [h, v] = g.score, w = h === v ? null : s.teams[h > v ? 0 : 1];
    // (after a quick game the man who decided it stands on the page that follows)
    this.play('final', [{ dur: s.settings.quick ? 2.4 : 3, air: { type: 'title', team: 0, scores: [h, v], line: w ? `Final. ${w.city} win${/s$/.test(w.city) ? '' : 's'} by ${Math.abs(h - v)}` : 'Final. It ends in a tie' }, start: () => { const host = s.settings.house || 0; if (h !== v && (h > v ? 0 : 1) === host) { app.world.react?.('win', { team: host }); app.audio?.show?.('win'); } this.sweep(2.4); } }, best && !s.settings.quick && { dur: 4.2, air: best, start: () => { const on = s.play.honour?.by ?? -1; if (on >= 0 && s.players[on].num === best.num) { this.close(on); const L = app.director.s.look; if (L) L.fov *= 1.35; } else this.sweep(1.2); } }].filter(Boolean));
  }
  /** The stands answer: noise on third down when the home side defends, a roar for a big play or a hit, clapping for a first down. */
  crowd(g) {
    if (g.phase === this.lastPhase) return; this.lastPhase = g.phase; const { app } = this, sim = app.session.sim, w = app.world, F = app.session.facts;
    if (g.phase === 'presnap' && g.down >= 3 && !sim.play.special && sim.play.offTeam === 1) w.react?.('thirdDown', { team: 0 });
    if (g.phase !== 'dead' || !g.result) return; const H = honour(sim), hit = F?.hit > 480 && g.result.why === 'down' ? sim.play.tackler : -1;
    if (hit >= 0 && H?.kind !== 'td' && H?.kind !== 'turnover') w.react?.('bigplay', { team: sim.players[hit].team });
    else if (H && (H.kind === 'big' || H.kind === 'stop')) w.react?.(H.kind === 'big' || g.down >= 4 ? 'bigplay' : 'applause', { team: H.team });
    else if (H?.kind === 'first') w.react?.('applause', { team: H.team });
  }
  /** The down and the distance on the grass, on the reader's side of the ball, until the play is under way. */
  painted(g, play, words) {
    const { app } = this, pre = g.phase === 'presnap', a = app.film || app.replay || this.scene || play.special || app.screen !== 'game' || big(app) ? 0 : // the score bar of a big screen says it already
      pre ? 1 : g.phase === 'live' ? Math.max(0, 1.2 - play.t) : 0; if (a <= 0) { words.hide(); return; }
    const e = app.camera.matrixWorld.elements, look = -e[10] > 0 ? 1 : -1, tall = app.width < app.height, S = app.session.sim, far = g.toGoYards(), goal = Math.abs(g.first) >= FIELD.GOAL_Z - 0.05, mine = look === play.dir, back = pre ? S.players.find((p) => p.team === play.offTeam && p.pos === 'HB' && p.onField) : null;
    const col = S.teams[play.offTeam].colors, loud = g.down === 4 || g.down === 3 && far <= 2.5; if (pre) this.wordSide = back && Math.abs(back.p.x - play.ballX) > 0.6 ? -Math.sign(back.p.x - play.ballX) : look; // away from the back, on open grass
    words.show(`${['', '1st', '2nd', '3rd', '4th'][g.down] || ''} & ${goal ? 'goal' : far < 0.5 ? 'inches' : Math.max(1, Math.round(far))}`, play.ballX + this.wordSide * (tall ? (mine ? 3.5 : 2.5) : 5.4), play.losZ - look * (tall ? 2.7 : 2.5), look > 0 ? 0 : Math.PI, loud ? INK.gain : col.primary, loud ? '#0c0c0d' : col.onPrimary, Math.min(1, a), tall ? (mine ? 3.7 : 2.5) : 5);
  }
  /** The line under the score while a play is being called: one line for one sheet of cards, of what has just ended or of what is at stake now, or none. With the call it is gone. */
  news(g, dt) {
    const s = this.app.session.sim, D = g.box.drives; if (g.phase !== 'playcall') { this.before = g.phase; this.sheet = ''; this.strip = null; } else {
      const key = `${g.playNo}:${D.length}:${g.down}:${g.quarter}`; this.stripT -= dt;
      if (key !== this.sheet) { this.sheet = key; this.strip = this.line(g, s, D); this.stripT = 7; this.drives = D.length; if (g.quarter !== this.quarter && this.app.director.shot === 'huddle') this.app.director.go('huddle', { cut: true, force: true, side: g.playNo % 2 ? 1 : -1 }); this.quarter = g.quarter; }
    }
    if (g.phase === 'final' && !this.ended && this.app.screen === 'game') { this.ended = true; if (!this.app.trials.on) this.closing(); }
  }
  /** What is at stake, the first time it is; the end of a quarter; how a drive ended that he saw to its end; what the man of the last play has done today. (A drive he was only told about has said all that itself.) */
  line(g, s, D) {
    const now = stakes(s), sense = now && `${D.length}${now.line}`; if (now && this.stake !== sense) { this.stake = sense; return now; }
    const over = g.quarter !== this.quarter && g.clock > 0.93 * s.settings.quarterLen ? quarterBreak(s, this.quarter) : null; if (over) return over; if (this.before !== 'dead') return null;
    const was = D.length !== this.drives && D[D.length - 2], end = was ? driveSummary(s, was) : null; if (end) return end;
    const c = this.app.session.card, w = c && c.who; return w && (c.yards >= 7 || c.tone === 'big' || w.team !== s.play.offTeam) ? { type: 'strip', team: w.team, num: w.num, last: w.name, name: w.name, line: w.line } : null;
  }
  /** Full-width stripes, and the picture changes behind them. */
  wipe(change, hold) { this.wiping = true; const f = () => { this.wiping = false; change(); }; if (this.app.ui?.wipe) this.app.ui.wipe(f, hold); else f(); }
  /** Show the play again. asked: the player wants it, so any play will do. behind: the picture is covered already. */
  replay(asked, behind = false) {
    const { app } = this, s = app.session, g = s.sim.game; const over = () => g.phase === 'dead' || asked && g.phase === 'playcall' && g.lined; if (!over() || app.replay || app.film || this.wiping) return; this.shown = g.playNo; // (until the next play begins the tape holds the last one)
    const L = app.world.stadium.shared, plan = planReplay(s.rec, s.sim, s.facts, app.width / app.height, !!asked, L.uSun.value.x > 0 ? L.uSunDir.value : null); if (!plan) { if (asked) app.ui?.toast('Nothing to show from that one'); return; }
    if (!asked) this.again = g.playNo; const start = () => { if (over() && s === app.session) { app.replay = new Replay(s.rec, plan); this.pins.length = 0; const c = s.card, w = lower(s.sim, plan.hit ? plan.hit.by : c?.star ?? plan.facts.by); this.lowerThird = w ? { ...w, type: 'replay' } : { type: 'replay', team: c?.team ?? 0, title: c?.title || '' }; } }; this.hush = behind ? app.time + 0.55 : 0; /* (first the word leaves, then his name comes) */ if (behind) start(); else this.wipe(start, 180);
  }
  /** The graphic that is on the air now, or null. */
  air() { const { app } = this, g = app.session.sim.game; if (app.screen !== 'game' || app.film) return null; if (app.replay) { const a = app.time < this.hush ? null : this.lowerThird; if (a) { a.gauge = app.width > app.height ? this.found?.[0] || null : null; a.speed = app.replay.speed; } return a; } if (this.scene) return this.scene.air || null; return this.strip && g.phase === 'playcall' && this.stripT > 0 ? this.strip : null; }
  /** One tap, and the next play is on. */
  skip() { if (this.scene) { this.scene.leaving = false; this.endScene(false); return true; } this.app.replay = null; this.shown = this.app.session.sim.game.playNo; }
  graphics(time) { const { app } = this; this.found = measure(app.replay, app.replay.tape, app.ground, INK, time); }
  callouts(hud) { const out = this.pins; out.length = 0; if (this.app.width > this.app.height) return out; for (const p of this.found || []) { const q = hud.project(p.w.x, p.w.y, p.w.z, this.scr ||= {}); if (q.front) { p.x = q.x; p.y = q.y; out.push(p); } } return out; }

  put(o, i) { const p = this.app.session.out[i].p; o.x = p[0]; o.y = p[1]; o.z = p[2]; return o; }
  context() {
    const { app, ctx: c, box: B } = this, d = app.director, sim = app.session.sim, play = sim.play, g = sim.game, b = sim.ball, who = sim.carrier(), id = app.userId, at = (o, i) => (i >= 0 ? this.put(o, i) : null);
    const told = this.posts(g); c.kick = told || kickOf(play.special); c.dir = play.dir; c.losZ = play.losZ; c.ballX = play.ballX; c.aspect = app.width / app.height; c.t = play.t; c.live = g.phase === 'live' || g.phase === 'dead' || !!told; c.over = g.phase === 'dead'; c.chosen = g.phase === 'presnap'; c.runPlay = play.off?.kind === 'run'; c.holeX = -play.dir * (play.holeU || 0) * YD; const back = c.runPlay && !play.special ? sim.slot('RB') : null; c.back = back ? at(B.back, back.id) : null; let deep = play.qb; if (d.shot === 'line' || d.shot === 'pass' && (g.phase !== 'live' || play.t < 1)) for (const e of sim.players) if (e.team === play.offTeam && e.onField && (deep < 0 || (sim.players[deep].p.z - e.p.z) * play.dir > 0)) deep = e.id; c.deep = at(B.deep, deep); c.span = d.shot === 'line' ? this.span(sim) : null;
    c.nextZ = g.los; c.nextX = g.ballX; c.nextDir = g.dir; c.ball = app.session.ballOut.p; c.qb = at(B.qb, play.qb); c.focus = at(B.focus, play.focus); c.carrier = who && d.shot !== 'line' ? at(B.carrier, who.id) : null; if (who || !c.over) c.runDir = who && who.team !== play.offTeam ? -play.dir : play.dir; // (after the whistle nobody turns round)
    if (who) { B.carrierV.x = who.v.x; B.carrierV.z = who.v.z; c.carrierV = B.carrierV; } else c.carrierV = null;
    c.receivers.length = 0; if (play.reads) for (let i = 0; i < play.reads.length && i < 6; i++) c.receivers.push(this.put(B.recs[i], play.reads[i]));
    c.landing = null; if (b.state === 'air' && b.target && !play.thrown?.away) { const L = B.landing; L.x = clamp(b.target.x, -FIELD.HALF_W - 1, FIELD.HALF_W + 1); L.z = b.target.z; L.left = Math.max(0, b.flight - b.t); L.flight = b.flight; c.landing = L; }
    const to = b.state === 'air' && b.to >= 0 ? sim.players[b.to] : d.shot === 'air' && !who ? meant(sim) : null; c.target = to ? at(B.target, to.id) : null; if (to) { B.targetV.x = to.v.x; B.targetV.z = to.v.z; c.targetV = B.targetV; } else c.targetV = null;
    const u = id >= 0 && g.phase !== 'paper' ? sim.players[id] : null; c.user = u ? at(B.user, id) : null; c.ring = u ? at(B.ring, ringed(sim, id)) : null; if (u) { B.userV.x = u.v.x; B.userV.z = u.v.z; c.userV = B.userV; } else c.userV = null;
    c.duty = null; if (u && u.side === 'D' && u.assign?.do === 'man') { const m = sim.slot(u.assign.on); if (m) c.duty = at(B.duty, m.id); } // (his zone is painted: a camera that tried to hold it as well stood too high)
    for (let i = 0; i < 22; i++) this.put(c.men[i], i); c.all = this.bodies(); c.thumbs = app.width > app.height && app.height < 520; c.left = !!app.settings.leftHanded; this.rivals(sim, who, c.rivals);
    const h = this.hero >= 0 ? this.hero : who ? who.id : play.qb; c.heroes[0] = at(B.hero, h); c.heroes.length = 1; const other = g.phase !== 'dead' ? -1 : play.tackler >= 0 ? play.tackler : app.session.facts?.breakup ?? -1; if (other >= 0 && other !== h && h >= 0 && Math.hypot(c.men[other].x - c.men[h].x, c.men[other].z - c.men[h].z) < 3.5) c.heroes.push(c.men[other]); const hv = B.heroV ||= P(); if (h >= 0) { hv.x = sim.players[h].v.x; hv.z = sim.players[h].v.z; c.heroV = hv; } else c.heroV = null;
    return c;
  }

  /** From one wide man of the offense to the other, across the field: [x, x]. */
  span(sim) { const o = this.box.span ||= [0, 0]; let a = 99, b = -99; for (const e of sim.players) if (e.onField && e.team === sim.play.offTeam) { a = Math.min(a, e.p.x); b = Math.max(b, e.p.x); } o[0] = a; o[1] = b; return b > a ? o : null; }
  /** Who else is worth seeing: the two who can stop the runner first, who waits behind the hole, who goes for the same ball. Those who are in the picture have a small right to stay. */
  rivals(sim, c, list) {
    const { play, ball: b, game: g } = sim, user = sim.settings.user, had = this.had ||= []; had.length = 0; had.push(...list); list.length = 0; if (play.special && !c || g.phase !== 'live' && g.phase !== 'presnap') return;
    const best = this.few ||= [], put = (e, q) => { q -= had.includes(e.id) ? 1.4 : 0; if (q < 90) best.push([q, e.id]); }; best.length = 0; let most = 2;
    if (b.state === 'loose' && b.live) for (const e of sim.players) { if (e.onField && e.state === 'up') put(e, Math.hypot(e.p.x - b.p.x, e.p.z - b.p.z) * 12); }
    else if (b.state === 'air' && b.kind === 'pass' && b.to >= 0) { const t = sim.players[b.to]; most = 1; for (const e of sim.players) if (e.onField && e.team !== t.team && e.state === 'up') put(e, Math.hypot(e.p.x - t.p.x, e.p.z - t.p.z) * 15); }
    else if (c && c.ai.runner && (user === null || c.team === user)) { const d = c.team === play.offTeam ? play.dir : -play.dir; for (const e of sim.players) { const k = (e.p.z - c.p.z) * d, x = Math.abs(e.p.x - c.p.x); if (e.onField && e.team !== c.team && e.state === 'up' && k > -0.5 && k < 12 && x < 8) put(e, k + x + (e.engaged ? 3 : 0)); } }
    else if (play.off?.kind === 'run' && user === play.offTeam) { const hx = play.ballX - play.dir * (play.holeU || 0) * YD; for (const e of sim.players) { const k = (e.p.z - play.losZ) * play.dir; if (e.id === play.key) put(e, -9); else if (e.onField && e.team !== play.offTeam && k > 2 && k < 9) put(e, k * 0.6 + Math.abs(e.p.x - hx)); } }
    best.sort((p, q) => p[0] - q[0]); for (let i = 0; i < best.length && i < most; i++) list.push(best[i][1]);
  }

  /** Everybody who can stand in front of a lens: the 22, the officials, the men on the sideline. */
  bodies() {
    const { app, men } = this, { players, play } = app.session.sim, who = app.session.sim.carrier(); let n = 22;
    for (let i = 0; i < 22; i++) { const e = players[i], m = this.put(men[i], i); m.off = !e.onField; m.busy = !!who && !e.hold && (!!e.engaged || e.team === who.team); m.foe = !!who && e.team !== who.team; m.idle = i === play.qb && (who ? who.id !== i && who.team === e.team : !!play.thrown); }
    for (const m of app.extras.men) { if (n >= men.length) men.push(P()); const o = men[n++]; o.x = m.p.x; o.y = 1; o.z = m.p.z; o.off = false; o.crew = true; }
    for (let i = n; i < men.length; i++) men[i].off = true; return men;
  }

  /** A kick at the posts in a drive that is told: seen from behind the kicker, whoever he is. */
  posts(g) { return g.phase === 'paper' ? g.paper.rows[g.paper.i]?.tee || null : null; }
  /** The rest of a drive that is told: from his side and high, so that the way they have come lies on the grass, and the lens runs with the ball. */
  along(c, out) {
    const { app } = this, g = app.session.sim.game, P = g.paper, side = P && g.mine(P.team) ? -1 : 1, x = P && P.rows[P.i]; if (P) this.at = g.dir * (Math.min(P.ball, x.own + 12) - 50) * YD; const d = g.dir * side, tall = app.width < app.height, short = !tall && app.height < 520; // (on a phone held sideways the lines lie in the left corner)
    const z = this.at + d * (tall ? 15 : 14), past = 6.5 * smooth((Math.abs(z) - 34) / 14); // (before the goal line it steps aside: the post would stand in the lens)
    return out(d * (3.2 + past), tall ? 10.5 : 9, z, 0, 0, this.at - d * (tall ? 7 : 8), tall ? 52 : 40, 14, 0, 0, 0, short ? 0.36 : 0, tall ? 0 : short ? 0.24 : 0.16);
  }
  /** The camera for this moment. */
  shot() {
    const { app } = this, sim = app.session.sim, g = sim.game, play = sim.play, d = app.director, c = sim.carrier(), b = sim.ball, st = app.settings, user = sim.settings.user, mine = user !== null && play.offTeam === user;
    const film = app.film || app.replay;
    if (film && !app.school.on) { const cut = film.cut; film.cut = false; return d.go(film.cam, { cut: true, force: cut, side: film.side ?? 1, look: film.look }); }
    if (app.screen === 'title') return d.go(...this.titleShot(g, c));
    if (app.school.holdsCamera()) return undefined;
    if (this.scene) { d.s.slideX = d.s.slideY = 0; return undefined; }
    d.s.zoom = 0.82 + 0.36 * (st.camHeight ?? 0.5);
    if (g.phase === 'coin') { if (d.shot !== 'scene') this.captains(); return undefined; }
    if (g.phase === 'final' || g.phase === 'halftime') return d.go('aerial', { cut: d.shot !== 'aerial' });
    const line = () => { const other = this.placed !== g.placed; this.placed = g.placed; return d.go('line', { cut: true, force: other, side: mine ? 1 : -1 }); };
    if (this.posts(g)) { const other = this.placed !== g.placed; this.placed = g.placed; return d.go('kick', { cut: true, force: other }); }
    if (g.phase === 'paper') { const path = this.over ||= (t, c, out) => this.along(c, out); return d.go('scene', { cut: true, force: d.s.path !== path, path }); }
    if (g.lined) return line(); if (g.phase === 'playcall') return d.go('huddle', { cut: true, side: g.playNo % 2 ? 1 : -1 });
    if (g.phase === 'coin' || g.phase === 'halftime') return d.go('aerial', { cut: true });
    if (play.special && kickShot(sim, d)) return undefined;
    const fixed = st.camera === 'broadcast' ? 'sideline' : st.camera === 'all22' ? 'all22' : st.camera === 'cable' ? 'cable' : null, offense = mine || user === null, base = fixed || (offense ? (play.off?.kind === 'run' ? 'hand' : 'pass') : 'defense');
    if (g.phase === 'presnap') return mine && !fixed && (app.width < app.height || play.off?.kind !== 'run') ? line() : d.go(base, { cut: d.shot !== base && (d.shot !== 'line' || g.jumped) }); // the picture he chose in stays until the ball is gone; before a run, on a wide picture, it glides on to the runner. Men who came on from somewhere else are a cut
    if (g.phase === 'live') {
      if (fixed) return d.go(base);
      const runs = c && c.ai.runner; if (b.state === 'loose' && b.live) return d.go('loose');
      if (runs && c.team === user) return d.go('run');
      if (base === 'defense') return d.go('defense');
      if (c && c.team !== play.offTeam) return d.go('back');
      if (b.state === 'air' && b.kind === 'pass') return d.go('air');
      if (runs) return d.go('run');
      if (d.shot === 'run' || d.shot === 'air') return undefined; // the ball is on the ground: stay with it
      return d.go(base);
    }
    const td = g.phase === 'dead' && honour(sim)?.kind === 'td', card = td ? cardAt(sim) : 0, face = td ? card + SOLO : FACE; // he who scored is on his feet, and the picture of him is the point; it changes behind the graphics
    if (td && !fixed && !this.wiping && g.phaseT > card + 3.4 && honour(sim).team === 0) return d.go('stand', { cut: true }); // and then the stand that saw it
    if (g.phase === 'dead' && !fixed && !play.quick && g.phaseT > 0.3 && g.phaseT <= face && !this.wiping && d.shot !== 'hero') { if (d.shot !== 'pile' && !td && !(play.special && play.tackler < 0)) { // (a kick nobody brings back has no pile)
      const cut = app.session.facts?.breakup ?? -1, m = meant(sim); this.hero = c ? c.id : g.result?.by >= 0 ? g.result.by : m ? (cut >= 0 && sim.players[cut].team === user ? cut : m.id) : -1; if (this.hero >= 0) d.go('pile'); } return undefined; } // a pass nobody caught: the man it was meant for, or our own man who got a hand on it
    if (g.phase === 'dead' && g.phaseT > face && !this.wiping && !play.quick) return this.reaction(g, play);
    return undefined;
  }

  // ---------------------------------------------------------------- after the whistle
  /** One man fills the picture. If somebody walks in front of him, find a better place. */
  reaction(g, play) {
    const { app } = this, d = app.director, t = g.phaseT, sim = app.session.sim, H = honour(sim);
    if (d.shot === 'hero') {
      if (t < this.heroCheck) return; this.heroCheck = t + 0.2; const L = d.s.look; if (!L) return;
      const h = this.put(this.box.hero, this.hero), bad = lensCost(d.p.x, d.p.y, d.p.z, h, this.bodies(), this.hero, 0.35, L.gone), far = Math.hypot(d.p.x - h.x, d.p.z - h.z); this.blocked = bad > 1.6 || far > L.r + 5 || far < Math.min(3, L.r * 0.6) ? (this.blocked || 0) + 1 : 0;
      if (this.blocked < 2 || d.s.t < 0.8) return;
    } else {
      this.hero = H ? H.by : g.result?.by >= 0 ? g.result.by : play.thrown?.to >= 0 ? play.thrown.to : play.qb;
      // a man under a pile is not a picture: stay wide until he is on his feet
      const e = sim.players[this.hero]; if ((e.body || e.state !== 'up') && t < 4) { if (d.shot !== 'pile') d.go('pile', { cut: Math.hypot(d.t.x - e.p.x, d.t.z - e.p.z) > 14 }); return; }
    }
    const look = this.portrait(this.hero, d.shot === 'hero' ? d.s.look?.az : null, H && (H.kind === 'td' || H.kind === 'turnover'), H?.kind === 'td'); this.blocked = 0; this.heroCheck = t + 0.4;
    if (look) d.go('hero', { cut: true, force: true, look });
  }
  /** Where somebody will be in u seconds if he keeps going. */
  later(i, u, now) { const m = now[i], e = i < 22 ? this.app.session.sim.players[i] : this.app.extras.men[i - 22], v = e?.v; return { x: m.x + (v ? v.x * u : 0), y: m.y, z: m.z + (v ? v.z * u : 0), off: m.off }; }
  /** Where to stand for a picture of one man now, with room for the card. */
  portrait(id, avoid = null, group = false, low = false) {
    const app = this.app, tall = app.width < app.height, W = app.session.out[id], h = this.put(P(), id), up = h.y > 0.62, gone = low ? 0.5 : 0, r = low ? [3.2, 4.2, 5.4, 7.4] : group ? [7.4, 9] : tall ? [5.6, 7] : [5.2, 6.8]; // (low: he has scored, and the nearer the lens the more he stands above everybody around him)
    const now = this.bodies(), yaw = up ? app.session.sim.players[id]?.act?.yaw ?? facing(W) : null, moments = [{ h, yaw, men: now, w: 0.8 }]; for (const u of AHEAD) moments.push({ h: this.later(id, u, now), yaw: null, men: now.map((m, i) => this.later(i, u, now)), w: 0.4 });
    const L = findAngle(moments, { stand: h, skip: id, radii: r, avoid, gone, heights: low ? [0.85, 1.25, 1.9] : group ? [1.5, 2.3, 3.2] : up ? [1.2, 1.7, 2.6] : [1.5, 2.4, 3.4], prefer: 0.55 }); // low: the crowd behind him, not the paint under him
    if (!L) return null;
    L.gone = gone; this.frame(L, up, group); return L;
  }
  /** Keep him clear of the result card and the score: the lens slides instead of the camera turning away. */
  frame(L, up = true, group = false) {
    const { app } = this, tall = app.width < app.height, wide = app.width > app.height * 0.7, desk = !tall && app.height >= 520;
    if (tall) { L.fov = lensFor(wide ? 0.64 : group ? 0.46 : up ? 0.44 : 0.5, L.r); L.sx = 0; L.sy = wide ? 0.1 : up ? 0.25 : 0.12; } // between the words and the card
    else if (desk) { L.fov = lensFor(group ? 0.76 : up ? 0.86 : 1.1, L.r); L.sx = 0.22; L.sy = 0; }
    else { L.fov = lensFor(group ? 0.64 : up ? 0.72 : 0.62, L.r); L.sx = 0.16; L.sy = up ? (group ? 0.2 : 0.12) : 0.16; } return L; // sideways: from the belt up, over the card
  }

  /** Behind the menus the computer plays on, and the cameras go looking for good pictures. */
  titleShot(g, c) {
    const n = g.playNo % 4;
    if (g.phase === 'live') return [n === 0 ? 'sideline' : n === 1 ? 'pass' : n === 2 ? 'aerial' : c && c.ai.runner ? 'run' : 'pass', { cut: true }];
    if (g.phase === 'presnap') return [n === 2 ? 'aerial' : 'huddle', { cut: true }];
    return ['aerial', { cut: true }];
  }
}
