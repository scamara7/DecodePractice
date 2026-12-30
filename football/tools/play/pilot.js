// Two hands on a gamepad. He sees what a person sees (who is open, who is coming, where the grass is), needs a moment to
// react, and can do nothing but move two sticks, pull two triggers and press buttons: everything he does goes through the
// same input code as a real controller. Runs in the page (see page.js), one think() per picture. Used by tools/play.mjs.
import { openness, pressure } from '../../src/football/ai/qb.js';
import { canMove } from '../../src/sim/moves.js';
import { speedOf } from '../../src/sim/player.js';
import { PAD, defaultPads } from '../../src/input/bindings.js';
import { inMesh, coming } from '../../src/football/ai/options.js';
import { YD, FIELD } from '../../src/core/units.js';
import { clamp, clamp01, hypot2 } from '../../src/core/math.js';

const REACT = 0.2, DOES = defaultPads(); // which button does what: the same table the game reads

export function createPilot(app, PLAY, { seed = 1, calls = [], defense = [], show = [], diary = false, motion = 0.35 } = {}) {
  const pad = PLAY.pad, root = app.ui.root, $ = (s) => root.querySelector(s); let s0 = seed >>> 0, t = 0;
  const rnd = () => { s0 = (s0 + 0x6d2b79f5) >>> 0; let x = Math.imul(s0 ^ (s0 >>> 15), s0 | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

  // ---------------------------------------------------------------- the hands
  const thumb = [{ x: 0, y: 0, gx: 0, gy: 0 }, { x: 0, y: 0, gx: 0, gy: 0 }], pull = { LT: 0, RT: 0 }, busy = {}, todo = []; // where a thumb wants to be, and where it is
  const later = (s, f) => todo.push({ at: t + s, f });
  const press = (b, s = 0.10) => { if ((busy[b] ?? -1) > t) return false; busy[b] = t + s; return true; }, does = (id, s) => press(DOES[id], s);
  const flick = (x, y, s = 0.12) => { thumb[1].gx = x; thumb[1].gy = y; later(s, () => { thumb[1].gx = thumb[1].gy = 0; }); };
  function hands(dt) {
    for (const [i, h] of thumb.entries()) {
      const home = !h.gx && !h.gy, k = 1 - Math.exp(-dt / (i ? 0.022 : home ? 0.030 : 0.042)); h.x += (h.gx - h.x) * k; h.y += (h.gy - h.y) * k; if (home && Math.hypot(h.x, h.y) < 0.02) h.x = h.y = 0;
      const shiver = home || i ? 0 : 0.012 * Math.sin(t * 23 + i); pad.axes[i * 2] = clamp(h.x + shiver, -1, 1); pad.axes[i * 2 + 1] = clamp(h.y - shiver, -1, 1);
    }
    for (const [b, i] of Object.entries(PAD)) {
      const q = pad.buttons[i], down = (busy[b] ?? -1) > t; if (b === 'LT' || b === 'RT') { q.value += clamp((down ? 1 : pull[b]) - q.value, -dt / 0.05, dt / 0.075); if (q.value < 0.004) q.value = 0; } else q.value = down ? 1 : 0;
      q.pressed = q.value > 0.3; q.touched = q.value > 0;
    }
  }
  /** Left thumb: a direction in the world, as the camera sees it. */
  function steer(x, z, how = 1) { const cy = app.director.yaw, s = Math.sin(cy), c = Math.cos(cy), up = x * s + z * c, right = -x * c + z * s, m = Math.hypot(up, right) || 1; thumb[0].gx = right / m * how; thumb[0].gy = -up / m * how; }
  const rest = () => { thumb[0].gx = thumb[0].gy = 0; };

  // ---------------------------------------------------------------- the head
  let key = '', since = 0, P = null; const log = [], note = (what, o = {}) => log.push({ frame, t: +t.toFixed(2), what, ...o }); let frame = 0, done = { off: 0, def: 0 };
  /** Walk the marker to a button with the cross, then press it. */
  function pick(want, dt) {
    P.wait = (P.wait ?? 0.35) - dt; if (P.wait > 0) return; const e = typeof want === 'function' ? want() : $(want); if (!e) { P.wait = 0.1; return; }
    const a = document.activeElement; if (a === e || (P.steps = (P.steps || 0) + 1) > 14) { if (a !== e) e.focus(); press('A'); P.wait = 0.6; P.steps = 0; return; }
    const A = a && root.contains(a) ? a.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 }, B = e.getBoundingClientRect(), dx = B.left + B.width / 2 - A.left - A.width / 2, dy = B.top + B.height / 2 - A.top - A.height / 2;
    press(Math.abs(dx) > Math.abs(dy) * 1.2 ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP', 0.07); P.wait = 0.17;
  }
  const at = () => { const g = app.session.sim.game, m = app.hud.m; return app.ui.screen !== 'game' && app.ui.screen !== undefined ? 'menu' : app.replay ? 'replay' : app.show.scene ? 'scene' : g.choice ? 'choice' : g.phase === 'playcall' ? 'playcall' : m.result ? 'card' : m.mode; };

  function think(dt) {
    t += dt; frame++; for (let i = todo.length - 1; i >= 0; i--) if (todo[i].at <= t) todo.splice(i, 1)[0].f();
    const sim = app.session.sim, g = sim.game, where = at(), k = `${where}|${g.playNo}|${g.phase}`;
    if (k !== key) { if (key.split('|')[0] !== where) { rest(); pull.RT = 0; } key = k; since = 0; P = { r: [rnd(), rnd(), rnd(), rnd()], n: 0 }; } since += dt;
    const off = g.possession === sim.settings.user;
    if (where === 'scene') { if (since > (show.includes('scene') ? 99 : 0.5) && !P.n) { P.n = 1; press('A'); } }
    else if (where === 'replay') { if (since > (show.includes('replay') ? 99 : 0.8) && !P.n) { P.n = 1; press('A'); } }
    else if (where === 'choice') { if (since > 0.8 && !P.n) { P.n = 1; press('A'); } }
    else if (where === 'playcall') callIt(dt, off, g);
    else if (where === 'card' || where === 'watch' && g.phase === 'dead') { rest(); pull.RT = 0; if (g.phaseT > (show.includes('card') ? 3.2 : 2.4) && !P.n) { P.n = 1; press('A'); } }
    else if (where === 'kick') kick(sim);
    else if (where === 'offPre') atLine(sim);
    else if (where === 'defPre') { if (since > 0.6 && P.n < 1 + (P.r[0] < 0.6 ? 1 : 0)) { P.n++; since = 0.2; does('preSwitch'); } }
    else if (where === 'pass') pocket(sim, dt);
    else if (where === 'air') air(sim);
    else if (where === 'run') run(sim, dt);
    else if (where === 'def') chase(sim, dt);
    else if (where === 'field') chase(sim, dt);
    hands(dt);
  }

  /** He knows his book: shoulder button to the group, sideways to the four cards it is on, a short look, and its thumb button. */
  function callIt(dt, off, g) {
    const sheet = app.hud.m.playSheet, side = off ? 'off' : 'def', want = (off ? calls : defense)[done[side]]; if (!sheet || since < 0.5) return; if (P.called) { if (since > P.called + 1.5) P.called = 0; return; }
    P.wait = (P.wait ?? 0) - dt; if (P.wait > 0) return; const shown = [...root.querySelectorAll('.sheet .pick')], e = want ? shown.find((x) => x.dataset.play === want) : shown[0], send = (how) => { P.called = since; done[side]++; note('call', { play: e?.dataset.play || want, how }); };
    if (!shown.length || (P.steps = P.steps || 0) > 24) { app.bus.emit('callPlay', { id: want || sheet.groups[0].plays[0].id }); send('without the sheet'); return; } // the phone's sheet is made for a finger
    if (e) { if (!P.seen) { P.seen = true; P.wait = 0.35 + 0.45 * P.r[0]; return; } press(e.dataset.pad); send(e.dataset.pad); return; }
    const tabs = [...root.querySelectorAll('.sheet .tabs button')], now = tabs.findIndex((x) => x.classList.contains('on')), at = sheet.groups.findIndex((x) => x.plays.some((q) => q.id === want)), to = at + tabs.length - sheet.groups.length; P.steps++;
    if (at < 0) { note('not in the book', { want }); done[side]++; return; } if (now !== to) { press(now < to ? 'RB' : 'LB', 0.07); P.wait = 0.19; return; }
    const page = Math.floor(sheet.groups[at].plays.findIndex((q) => q.id === want) / 4), leaf = [...root.querySelectorAll('.sheet .leaf i')].findIndex((x) => x.classList.contains('on')); press(leaf < page ? 'RIGHT' : 'LEFT', 0.07); P.wait = 0.24;
  }
  /** Eyes on the man he wants first, now and then a man in motion to see what the defense says to it, then the ball. */
  function atLine(sim) {
    const play = sim.play, pass = play.off?.kind === 'pass'; if (P.go === undefined) { P.go = 1.15 + P.r[0] * 0.7; P.mo = pass && !play.motion && P.r[2] < motion; if (P.mo) P.go += 1.9; }
    if (P.n === 0 && since > 0.7) { P.n = 1; if (pass && P.r[1] < 0.6) { const list = play.reads.filter((id) => id !== play.focus); if (list.length) lookAt(list[Math.floor(P.r[3] * list.length)]); } }
    if (P.n === 1 && P.mo && since > 1.1) { P.n = 2; does('motion'); note('motion'); } if (since > P.go && P.n < 3) { P.n = 3; does('snap'); }
  }
  function kick(sim) { const K = app.hud.m.kick; if (!K) return; if (K.stage === 'aim') { if (since > 0.9 && P.n === 0) { P.n = 1; press('A'); } } else if (K.stage === 'power') { if (P.n === 1 && K.power > Math.min(0.96, (K.need || 0.75) + 0.1)) { P.n = 2; press('A', 0.05); } } else if (K.stage === 'accuracy' && P.n === 2 && Math.abs(K.accuracy ?? K.swing ?? 0) < 0.12) { P.n = 3; press('A', 0.05); } }

  // ---------------------------------------------------------------- the quarterback
  /** The men are the buttons: a tap leaves the speed to the passer, held it gets harder. With "Pro passing" he looks at a man and winds up on the trigger. */
  const easy = () => app.hud.m.settings?.passing !== 'pro';
  /** How long the button has to be held for a throw of that length, and what the throw will look like when it leaves the hand. */
  function plan(sim, qb, r) {
    if (easy()) { const o = openness(sim, qb, r, 0, 0.36), tight = o.gap < 0.8 && hypot2(o.at.x - qb.p.x, o.at.z - qb.p.z) > 8; o.hold = tight ? 0.36 : 0.07; o.good = o.ready && o.gap > -0.7 && o.way > -0.7; return o; }
    const D0 = hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z), max = 22.5 + 4.8 * (qb.rt.throwPower ?? 80) / 100, firm = (D) => (D > 30 || r.ai.kind === 'deep' ? clamp(17 + D * 0.24, 19, max) : clamp(15.5 + D * 0.42, 15, max * 0.98)), hold = (v) => clamp((v - 14.5) / (max - 14.5), 0.05, 1) * 0.55;
    let h = hold(firm(D0)), o = null; for (let i = 0; i < 2; i++) { o = openness(sim, qb, r, 0, h + 0.30); const D = hypot2(o.at.x - qb.p.x, o.at.z - qb.p.z); h = hold(firm(D)); } o.hold = h; o.good = o.ready && o.gap > -0.9 && o.way > -0.7; return o;
  }
  function pocket(sim, dt) {
    const play = sim.play, qb = sim.players[play.qb], T = play.t, list = play.reads.map((id) => sim.players[id]).filter((r) => r.ai.legs), press0 = pressure(sim, qb), hot = clamp01((press0.p - 0.25) / 0.4);
    if (P.sent || play.charge || play.throwing) return; if (press0.p > 0.35 && press0.from) steer(qb.p.x - press0.from.p.x, (qb.p.z - press0.from.p.z) * 0.3 + play.dir * 1.2, 0.8); else if (press0.p < 0.2) rest(); // slide away, step up
    P.see = (P.see ?? 0.35) - dt; if (play.off.pa && play.faked === undefined || P.see > 0) return;
    P.ft = (P.ft ?? 0) + dt; const tap = easy(), f = tap ? P.eyes ?? list[0] : sim.players[play.focus], ft = tap ? P.ft : play.focusT, o = f && f.ai.legs ? plan(sim, qb, f) : null, quick = play.off.drop === 'three', need = (quick ? 5.4 - 1.2 * clamp01((T - 1.2) / 1.2) : 6.7 - 1.9 * clamp01((T - 1.6) / 1.2)) - 2.6 * hot;
    if (diary && (P.dt = (P.dt ?? 0) - dt) <= 0) { P.dt = 0.25; note('read', { T: +T.toFixed(2), on: f?.slot, ft: +ft.toFixed(2), v: o && +o.value.toFixed(1), gap: o && +o.gap.toFixed(1), ready: o?.ready, press: +press0.p.toFixed(2), all: list.map((r) => { const q = plan(sim, qb, r); return `${r.slot}:${q.ready ? '' : '~'}${q.value.toFixed(1)}/${q.gap.toFixed(1)}`; }).join(' ') }); }
    const long = show.includes('deep') && f && f.ai.kind === 'deep'; // he has something to prove
    if (o && o.good && ft > REACT && (o.value > need || long && o.gap > 0.2 && T > 1.7)) return release(f, o);
    // the next man: the one who will be open soonest, with the stick or with the shoulder button
    const next = (r) => { P.eyes = r; P.ft = 0; if (!tap || P.r[3] < 0.5) lookAt(r.id); }; // when the men are the buttons only his eyes have to move; now and then the passer's go along, and take a defender with them
    if (ft > 0.24 + 0.12 * P.r[2]) {
      let best = null, bv = -1; for (const r of list) { if (r === f) continue; const q = plan(sim, qb, r), v = q.value + (q.ready ? 1.2 : 0); if (v > bv) { bv = v; best = r; } }
      const mine = o ? o.value + (o.ready ? 1.2 : 0.6) : -9; if (best && (bv > mine + 0.9 || o?.ready && bv > mine)) { P.see = 0.18; if (tap) return next(best); const n = play.reads.length, i = play.reads.indexOf(play.focus), j = play.reads.indexOf(best.id), step = (j - i + n) % n; if (step === 1 && P.r[3] < 0.5 || step > 0 && P.r[3] < 0.2) does('nextRead', 0.08); else if (step === n - 1 && P.r[3] < 0.5) does('prevRead', 0.08); else lookAt(best.id); return; }
    }
    if (T > 3.6 || hot > 0.75) { // out of time: the best there is, or away with it
      P.heat = (P.heat || 0) + dt; const best = list.map((r) => ({ r, q: plan(sim, qb, r) })).filter((x) => (x.q.ready || x.q.gap > 2) && x.q.value > 2.4 && x.q.gap > -1.2).sort((a, b) => b.q.value - a.q.value)[0]; if (best && best.r === f) return release(f, best.q); if (best) { P.see = 0.08; next(best.r); return; }
      if (!P.off && (P.heat > 0.35 || T > 4.6)) { P.off = true; does(P.r[1] < 0.4 && qb.rt.speed > 72 ? 'tuck' : 'throwAway'); }
    } else P.heat = 0;
  }
  function lookAt(id) { const m = app.hud.m.passing?.receivers || [], a = m.find((r) => r.id === app.session.sim.play.focus), b = m.find((r) => r.id === id); if (!b) return; const dx = b.x - (a?.x ?? app.width / 2), dy = b.y - (a?.y ?? app.height / 2), d = Math.hypot(dx, dy) || 1; flick(dx / d, dy / d, 0.14); }
  /** The man's own button. With "Pro passing" as often the trigger, for whoever he looks at. */
  function release(r, o) { const man = app.hud.m.passing?.receivers.find((q) => q.id === r.id)?.man, b = man && (easy() || P.r[0] < 0.6) ? DOES[`man${man}`] : 'RT'; P.sent = true; later(0.9, () => { P.sent = false; }); press(b, o.hold + 0.015); note('throw', { to: `${r.slot} ${r.last} ${o.air.toFixed(0)}yd gap ${o.gap.toFixed(1)} way ${o.way.toFixed(1)} hold ${o.hold.toFixed(2)}` }); }
  function air(sim) {
    const u = app.userId >= 0 ? sim.players[app.userId] : null, b = sim.ball; if (!u || !b.target) return; const dx = b.target.x - u.p.x, dz = b.target.z - u.p.z; if (sim.play.offTeam !== u.team) { steer(dx, dz); if (!P.n && Math.hypot(dx, dz) < 3) { P.n = 1; does(P.r[0] < 0.7 ? 'pick' : 'swat'); } return; }
    if (!P.n && since > REACT + 0.1) { P.n = 1; let near = 9; for (const d of sim.players) if (d.team !== u.team && d.state === 'up') near = Math.min(near, hypot2(d.p.x - b.target.x, d.p.z - b.target.z)); does(near < 2.4 ? (b.flight > 1.5 ? 'catchHigh' : 'catchSecure') : 'catchRun'); }
  }

  // ---------------------------------------------------------------- the runner
  /** The ball rides in the back's belly: what does the man do whom nobody blocks? */
  function mesh(sim, dt) {
    const play = sim.play, k = sim.players[play.key]; if (!k || P.read || play.t < 0.32 || (P.eye = (P.eye || 0) + dt) < 0.14) return; P.read = true; const comes = coming(sim, k); note('option', { key: k.last, comes });
    if (comes && play.off.option.keep) does('tuck'); else if (comes) { const list = play.reads.map((id) => sim.players[id]).filter((r) => r.ai.legs).map((r) => ({ r, o: plan(sim, sim.players[play.qb], r) })).sort((a, b) => b.o.value - a.o.value); if (list.length && list[0].o.gap > -1.2) release(list[0].r, list[0].o); }
  }
  function run(sim, dt) {
    if (inMesh(sim)) { mesh(sim, dt); return; } const e = app.userId >= 0 ? sim.players[app.userId] : null; if (!e || !e.hasBall) return; const play = sim.play, dir = e.team === play.offTeam ? play.dir : -play.dir, h = e.ai.h ?? (dir > 0 ? 0 : Math.PI), s = speedOf(e);
    pull.RT = (e.p.z - play.losZ) * dir > -1.5 || s > 4 ? 1 : 0; steer(Math.sin(h), Math.cos(h)); if (since < REACT) return;
    if (e.slot === 'QB' && (e.p.z - play.losZ) * dir > 1 && !P.slide) { let near = 9; for (const d of sim.players) if (d.team !== e.team && d.state === 'up') near = Math.min(near, hypot2(d.p.x - e.p.x, d.p.z - e.p.z)); if (near < 3.4) { P.slide = true; does('slide'); return; } }
    if ((P.next ?? 0) > t) return; let who = null, best = 0.62;
    for (const q of sim.players) { if (q.team === e.team || q.engaged || q.state !== 'up' || !q.onField) continue; const dx = q.p.x - e.p.x, dz = q.p.z - e.p.z, D = hypot2(dx, dz), close = -((q.v.x - e.v.x) * dx + (q.v.z - e.v.z) * dz) / (D || 1), T = (D - 0.9) / Math.max(1, close); if (close > 1 && T < best) { best = T; who = q; } }
    const togo = Math.abs(dir * FIELD.GOAL_Z - e.p.z); if (togo < 2.4 && who) { P.next = t + 2; does('dive'); return; } if (!who || e.holds && e.holds.length) return;
    const fx = e.v.x / (s || 1), fz = e.v.z / (s || 1), dx = who.p.x - e.p.x, dz = who.p.z - e.p.z, D = hypot2(dx, dz) || 1, ahead = (dx * fx + dz * fz) / D, left = dx * fz - dz * fx > 0, big = (e.rt.trucking ?? 60) + (e.mass - who.mass) * 0.6 > (e.rt.elusive ?? 65) + 4;
    const cy = app.director.yaw, across = -Math.cos(cy) * fz + Math.sin(cy) * -fx, on = (left ? 1 : -1) * (across > 0 ? 1 : 1), side = Math.cos(cy) * fz + Math.sin(cy) * fx > 0 ? on : -on; // +1: he comes from the left of the picture
    P.next = t + 0.75; let what;
    if (ahead < 0.72) what = P.moves === 'arm' ? 'spin' : 'arm'; else if (big && P.moves !== 'truck') what = 'truck'; else what = P.r[P.n++ % 4] < 0.62 || P.moves === 'spin' ? 'juke' : 'spin';
    if (!canMove(e, { arm: 'stiffarm', truck: 'truck', juke: 'juke', spin: 'spin' }[what])) { P.next = t + 0.1; return; } P.moves = what; note(what, { d: +D.toFixed(1), on: who.last });
    if (what === 'arm') does('stiffarm'); else if (what === 'truck') does('truck'); else if (what === 'spin') does('spin'); else flick(side > 0 ? 1 : -1, 0);
  }

  // ---------------------------------------------------------------- the defender
  function chase(sim) {
    const e = app.userId >= 0 ? sim.players[app.userId] : null; if (!e || sim.game.phase !== 'live') return; const c = sim.carrier(), play = sim.play; if (sim.play.special && !c && at() === 'field') { return; }
    if (!c) { steer(sim.ball.p.x - e.p.x, sim.ball.p.z - e.p.z); return; } if (since < REACT + 0.15) return;
    const free = c.ai.runner || (c.p.z - play.losZ) * play.dir > 0; if (!free && e.assign && e.assign.do !== 'rush') { rest(); return; } // he keeps to his coverage until somebody runs
    let T = 0.4; for (let i = 0; i < 4; i++) T = Math.min(3, hypot2(c.p.x + c.v.x * T - e.p.x, c.p.z + c.v.z * T - e.p.z) / (e.ph.vmax * 0.97)); const x = c.p.x + c.v.x * T * 0.9, z = c.p.z + c.v.z * T * 0.9, D = hypot2(c.p.x - e.p.x, c.p.z - e.p.z);
    if (e.engaged) { if (!P.shed) { P.shed = true; does('tackle'); } } steer(x - e.p.x, z - e.p.z); pull.RT = D > 2 ? 1 : 0.4;
    if (D > 11 && since > 0.9 && (P.sw ?? 0) < t && free) { P.sw = t + 1.2; does('switch'); }
    const close = -((c.v.x - e.v.x) * (c.p.x - e.p.x) + (c.v.z - e.v.z) * (c.p.z - e.p.z)) / (D || 1); if (free && (P.hit ?? 0) < t && (D - 0.8) / Math.max(2, close) < 0.32) { P.hit = t + 0.9; const square = close > 6.5 && D < 3.4; note(square ? 'hit stick' : 'wrap up', { on: c.last, close: +close.toFixed(1) }); if (square) flick(0, -1); else does('tackle'); }
  }
  return { think, log, get frame() { return frame; }, get where() { return key; }, done, note };
}
