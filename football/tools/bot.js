// A player made of code, for the tools. He plays the real page with pointer events on the real buttons, on a clock that only
// moves when he says so, and an inspector looks over his shoulder ten times a second: does anything on the screen stand on
// anything else, on a man who matters, or outside the glass? Runs in the page: tools/places.mjs drives it.
//   const bot = createBot({ seed }); bot.run(seconds) -> { stop, ... }; bot.report()

const DT = 1 / 60;
const PIECES = [ // every kind of thing the interface puts over a game
  ['bug', '.bug'], ['pause', '.pause-b'], ['call', '.call'], ['strip', '.under .air-in'], ['lower', '.hud > .air .air-in'], ['skip', '.hud > .air .air-skip'], ['measure', '.hud > .air .air-gauge'], ['hint', '.hint'], ['caption', '.say'], ['toast', '.toast, .note'], ['callout', '.co-box'],
  ['result', '.result'], ['kick', '.kickm'], ['panel', '.panel'], ['sheet', '.sheet'], ['snap', '.go'], ['stick', '.stick'], ['button', '.rb'], ['marker', '.mk.pre .mk-in, .mk:not(.pre) .mk-n, .mk:not(.pre) .mk-sub'], ['charge', '.charge-f, .charge-t, .charge-l span, .charge-p b'], ['legend', '.legend'],
];
const INSIDE = [['ruler label', '.idx b', '.scale.tape .nums b'], ['read tag', '.tag b', '.scale.secs .nums b']]; // type on type inside the scorebug

/** Time stands still unless it is moved: the clock, the timers and the animations of the page follow this one. */
function takeClock() {
  let vt = performance.now(), n = 1; const timers = new Map(), clear = window.clearTimeout.bind(window), seen = new WeakMap();
  performance.now = () => vt;
  window.setTimeout = (f, ms = 0, ...a) => { const id = 1e9 + n++; timers.set(id, { at: vt + (+ms || 0), f, a }); return id; };
  window.clearTimeout = (id) => { if (!timers.delete(id)) clear(id); };
  return {
    tick(dt) { vt += dt * 1000; for (const [id, t] of [...timers]) if (t.at <= vt && timers.delete(id)) t.f(...t.a); },
    /** Styles that move are put where they would be now. */
    settle() { for (const a of document.getAnimations()) { if (a.playState === 'finished') continue; let t0 = seen.get(a); if (t0 === undefined) { t0 = vt; seen.set(a, vt); a.pause(); } const end = a.effect?.getComputedTiming().endTime ?? 0; if (vt - t0 >= end) a.finish(); else a.currentTime = vt - t0; } },
    get now() { return vt / 1000; },
  };
}

export function createBot({ seed = 1, think = 1, wide = 0.3, limit = 1e9 } = {}) {
  const app = window.PL.app, clock = takeClock(), root = app.ui.root, $ = (s) => root.querySelector(s); let s0 = seed >>> 0;
  const rnd = () => { s0 = (s0 + 0x6d2b79f5) >>> 0; let x = Math.imul(s0 ^ (s0 >>> 15), s0 | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  app.manual = true; const post = app.post.render.bind(app.post), draw = app.renderer.render.bind(app.renderer); let blind = true;
  app.post.render = (...a) => { if (!blind) post(...a); }; app.renderer.render = (...a) => { if (!blind) draw(...a); };

  // ---------------------------------------------------------------- fingers
  let pid = 100, stick = null, stickFor = ''; const down = new Map(), todo = [];
  const fire = (type, t, id, x, y) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: !down.size || down.has(id) && down.size === 1, clientX: x, clientY: y, button: 0 }));
  const press = (t, x, y) => { const id = pid++; fire('pointerdown', t, id, x, y); down.set(id, { t, x, y }); return id; };
  const slide = (id, x, y) => { const p = down.get(id); if (p) { p.x = x; p.y = y; fire('pointermove', p.t.isConnected ? p.t : root, id, x, y); } };
  const lift = (id) => { const p = down.get(id); if (p) { fire('pointerup', p.t.isConnected ? p.t : root, id, p.x, p.y); down.delete(id); } };
  const shown = (e) => !!e && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  /** A finger on the middle of something. What lies on top of it gets the touch, as on glass. */
  function finger(e, hold = 0.07, end = null) {
    if (!shown(e)) return false; const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, top = document.elementFromPoint(x, y);
    if (!top || !(e === top || e.contains(top) || top.contains(e))) { note('blocked', `${name(e)} under ${name(top)}`); return false; }
    const id = press(top, x, y); R.taps++; const B = top.closest('button'), plain = B && !B.dataset.act && !B.dataset.hold && B.dataset.look === undefined;
    later(hold, () => { if (end) slide(id, x + end[0], y + end[1]); lift(id); if (plain && !end && B.isConnected && down.size === 0) B.click(); }); return true;
  }
  const later = (s, f) => todo.push({ at: clock.now + s, f });
  const name = (e) => (e ? (e.closest?.('[class]')?.className || e.tagName).toString().split(' ').slice(0, 2).join('.') : 'nothing');

  // ---------------------------------------------------------------- what he does
  let was = '', since = 0, plan = null; const A = { x: 0, y: 0 };
  function steer(x, z) { // a direction in the world for the left thumb, as the camera sees it
    const cy = app.director.yaw, sx = Math.sin(cy), cz = Math.cos(cy), up = x * sx + z * cz, right = -x * cz + z * sx, L = app.ui.env.layout, r = 3.1 * L.rem, m = Math.hypot(up, right) || 1;
    const bx = (app.settings.leftHanded ? 0.8 : 0.2) * L.w, by = L.h - 7 * L.rem; if (stick === null) { stick = press(app.canvas, bx, by); stickFor = was; } slide(stick, bx + right / m * r, by - up / m * r);
  }
  /** A tap on the field itself, where nothing stands. */
  const grass = () => { const L = app.ui.env.layout, id = press(app.canvas, L.w * 0.5, L.h * 0.45); R.taps++; later(0.06, () => lift(id)); };
  const letGo = () => { if (stick !== null) { lift(stick); stick = null; } };
  function decide(dt) {
    const m = app.hud.m, sim = window.PL.sim, g = sim.game, key = `${app.replay ? 'replay' : app.film ? 'film' : app.show.scene ? 'scene' : g.choice ? 'choice' : m.result ? 'card' : m.mode}|${g.playNo}`; if (key !== was) { was = key; since = 0; plan = null; if (stickFor.split('|')[0] !== key.split('|')[0]) letGo(); } since += dt; const at = key.split('|')[0], P = (plan ||= { a: rnd(), b: rnd(), c: rnd(), done: 0 });
    for (let i = todo.length - 1; i >= 0; i--) if (todo[i].at <= clock.now) todo.splice(i, 1)[0].f();
    const once = (n, t, f) => { if (P.done === n && since > t) { P.done = n + 1; f(); return true; } return false; };
    if (think < 0.5 && g.phase === 'dead' && at !== 'card' && at !== 'scene' && at !== 'replay' && at !== 'choice' && g.phaseT > 1 && A.went !== g.playNo) { A.went = g.playNo; letGo(); grass(); } // in a hurry: he does not wait for the card
    if (at === 'scene') once(0, 1.4, () => press(app.canvas, 200, 200) && down.clear());
    else if (at === 'replay') once(0, P.a < 0.4 ? 9 : 1.2, () => press(app.canvas, 200, 200) && down.clear());
    else if (at === 'film') once(0, 1.6 * think, () => finger($('[data-film=exit]')));
    else if (at === 'choice') once(0, 1.2 * think, () => finger($('.panel.ask .on') || $('.panel.ask button')));
    else if (at === 'playcall') { if (P.a > wide) once(0, 1.1 * think, () => finger($('.sheet .pick'))); else if (!once(0, 0.9 * think, () => { const T = [...root.querySelectorAll('.sheet .tabs button')].slice(1, 4); finger(T[Math.floor(P.b * T.length)]); })) once(1, 1.8 * think, () => { const c = [...root.querySelectorAll('.sheet .pick')].slice(0, 4); finger(c[Math.floor(P.c * c.length)]); }); }
    else if (at === 'kick') { const k = m.kick; if (k?.stage === 'aim') once(0, 1.1, () => finger($('.rb.main'))); else if (k?.stage === 'power') { if (P.done === 1 && k.power > Math.min(0.96, (k.need || 0.75) + 0.1)) { P.done = 2; finger($('.rb.main'), 0.02); } } else if (k?.stage === 'accuracy' && P.done === 2 && Math.abs(k.accuracy || 0) < 0.12) { P.done = 3; finger($('.rb.main'), 0.02); } }
    else if (at === 'offPre' || at === 'defPre') {
      const off = at === 'offPre', extra = P.a < 0.3;
      if (extra && P.done === 0 && since > 0.8) { P.done = 1; if (P.b < 0.35 && off) { const k = [...root.querySelectorAll('.mk:not([hidden]) [data-look]')]; if (k.length) finger(k[Math.floor(P.c * k.length)]); } else finger($(P.b < 0.7 ? '.rb.s1' : '.rb.s2')); }
      else if (extra && P.done === 1 && since > 2.2) { P.done = 2; const p = $('.panel.show'); if (p) finger(p.querySelector('[data-route=slant], [data-adj]:not(.on), [data-aud]') || p.querySelector('.x')); }
      else if (P.done < 3 && since > (extra ? 3.4 : 1.3) * think) { P.done = 3; const x = $('.panel.show .x'); if (x) finger(x); if (off) later(0.3, () => finger($('.go') || $('.rb.main'))); }
      else if (off && since > 6) { since = 5; finger($('.go') || $('.rb.main')); }
    } else if (at === 'pass') {
      const t = sim.play.t; if (P.done === 0 && t > 0.55) { P.done = 1; const k = [...root.querySelectorAll('.mk:not([hidden]) [data-look]')]; if (P.a < 0.5 && k.length) finger(k[Math.floor(P.b * k.length)]); else if (P.a < 0.8) finger($('.rb.s1')); }
      if (P.done === 1 && t > 1.3 + P.c * 1.3) { P.done = 2; const b = $('.rb.main'); if (P.b < 0.06) finger(b, 0.3, [0, 70]); else finger(b, 0.1 + P.a * 0.4); }
      if (P.a > 0.75 && P.done < 2) { const q = sim.players[sim.play.qb]; steer(sim.play.ballX - q.p.x, -sim.play.dir * 2); } else if (P.done >= 2) letGo();
    } else if (at === 'run') { const c = sim.carrier(), d = c && c.team !== sim.play.offTeam ? -sim.play.dir : sim.play.dir; steer(Math.sin(since * 1.7) * 0.7, d * 1.4); if (since > 0.9 * (P.done + 1)) { P.done++; const b = $('.rb.main'); if (rnd() < 0.5) finger(b, 0.05); else finger(b, 0.08, [[0, -60], [60, 0], [-60, 0], [0, 60]][Math.floor(rnd() * 4)]); } }
    else if (at === 'air' || at === 'def' || at === 'field' || at === 'watch') {
      const e = app.userId >= 0 ? sim.players[app.userId] : null, c = sim.carrier() || sim.ball; if (e && g.phase === 'live' && at !== 'watch') { const dx = c.p.x - e.p.x, dz = c.p.z - e.p.z, D = Math.hypot(dx, dz); steer(dx + (c.v?.x || 0) * 0.3, dz + (c.v?.z || 0) * 0.3); if (since > 0.5 * (P.done + 1) && D < 3.4) { P.done++; finger($(at === 'air' && rnd() < 0.4 ? '.rb.s1' : '.rb.main'), 0.05, rnd() < 0.3 && at === 'def' ? [0, -60] : null); } else if (D > 12 && since > 1.4 * (P.done + 1)) { P.done++; finger($('.rb.s1')); } } else letGo();
    } else if (at === 'card') { letGo(); const w = (0.9 + P.a * 1.8) * think, more = $('.result [data-ui=again]'); if (P.b < 0.12) once(0, w, () => finger($('[data-ui=replay]'))); else if (P.b > 0.95) once(0, w, () => finger($('[data-ui=film]'))); else if (P.c < 0.35) once(0, w, grass); else if (P.c < 0.6 && shown(more)) once(0, w, () => finger(more)); else once(0, w, () => finger($('.result [data-ui=next]'))); if (since > 4.5) { since = 3.9; finger($('.result [data-ui=next]')); } } else letGo();
  }

  // ---------------------------------------------------------------- the inspector
  const R = { seconds: 0, samples: 0, bad: 0, taps: 0, pairs: {}, out: {}, cut: {}, over: {}, blocked: {}, tips: {}, tipS: 0, liveTipS: 0, liveS: 0, tipPlays: 0, plays: 0, carried: 0, carriedS: 0, waits: [], calls: [], cards: [], says: 0, saidText: {}, men: {}, room: {} };
  const note = (kind, what) => { const x = R[kind]; x[what] = (x[what] || 0) + 1; return x[what] === 1; };
  const rects = [], box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }, meet = (a, b) => { const w = Math.min(a.r, b.r) - Math.max(a.x, b.x), h = Math.min(a.b, b.b) - Math.max(a.y, b.y); return w > 1.2 && h > 1.2 ? w * h : 0; };
  const round = (a, b) => Math.max(0, (a.r - a.x + b.r - b.x) / 2 - 1 - Math.hypot((a.x + a.r - b.x - b.r) / 2, (a.y + a.b - b.y - b.b) / 2)); // two round buttons
  const disc = (c, a) => { const r = (c.r - c.x) / 2, x = (c.x + c.r) / 2, y = (c.y + c.b) / 2, dx = x - Math.max(a.x, Math.min(x, a.r)), dy = y - Math.max(a.y, Math.min(y, a.b)); return Math.max(0, r - 1 - Math.hypot(dx, dy)); }; // a round button and a box
  const V = {}, man = (id) => { const p = app.spots[id], h = app.session.out[id].p, a = app.hud.project(h[15], h[16] + 0.25, h[17], V), top = a.y, x = a.x, f = a.front, b = app.hud.project(p.x, 0, p.z, V), H = Math.max(b.y - top, 6); return { x: x - H * 0.24, r: x + H * 0.24, y: top, b: b.y, h: b.y - top, f }; };
  let said = null, saidPlay = 0, lastPhase = '', deadAt = 0, tipOn = '', tipPlay = -1, cardAt = 0, cardSeen = false, shape = '';
  function inspect(dt) {
    clock.settle(); const m = app.hud.m, sim = window.PL.sim, g = sim.game, L = app.ui.env.layout, o = root.getBoundingClientRect(), css = getComputedStyle(root), inset = (k) => parseFloat(css.getPropertyValue(k)) || 0, safe = { x: o.left + inset('--sl') - 1, r: o.right - inset('--sr') + 1, y: o.top + inset('--st') - 1, b: o.bottom - inset('--sb') + 1 };
    R.seconds += dt; R.samples++; rects.length = 0; const fresh = [];
    if (!shown($('.hud')) || app.ui.screen !== 'game') return fresh;
    for (const [kind, sel] of PIECES) for (const e of root.querySelectorAll(sel)) { if (!shown(e)) continue; const b = box(e); if (b.r - b.x < 1 || b.b - b.y < 1) continue; rects.push({ kind, e, ...b, of: e.closest('.mk, .co, .charge') || e, text: e.textContent.slice(0, 40) }); }
    let bad = false;
    for (let i = 0; i < rects.length; i++) { const a = rects[i];
      for (let j = i + 1; j < rects.length; j++) { const b = rects[j]; if (a.of === b.of || a.e.contains(b.e) || b.e.contains(a.e)) continue; const k = a.kind === 'button' && b.kind === 'button' ? round(a, b) : a.kind === 'button' ? disc(a, b) : b.kind === 'button' ? disc(b, a) : meet(a, b); if (k) { bad = true; if (note('pairs', `${a.kind} / ${b.kind}`)) fresh.push(`${a.kind}-${b.kind}`); } }
      if (a.kind !== 'stick' && a.kind !== 'sheet' && (a.x < safe.x || a.r > safe.r || a.y < safe.y || a.b > safe.b)) { bad = true; if (note('out', a.kind)) fresh.push(`out-${a.kind}`); }
      if (['call', 'hint', 'caption', 'toast', 'strip', 'lower', 'kick'].includes(a.kind) && a.e.scrollWidth > a.e.clientWidth + 2) { bad = true; if (note('cut', `${a.kind}: ${a.text}`)) fresh.push(`cut-${a.kind}`); }
    }
    for (const [what, p, q] of INSIDE) { const A = [...root.querySelectorAll(p)].filter(shown), B = A.length ? [...root.querySelectorAll(q)].filter(shown) : []; for (const a of A) for (const b of B) if (meet(box(a), box(b))) { bad = true; if (note('pairs', `${what} / ruler digits`)) fresh.push(what.replace(' ', '-')); } }
    if (bad) R.bad++;
    // the men who matter: how tall they are on the glass, whether they are on it, and what stands on them
    if (g.phase === 'live' || g.phase === 'presnap' || g.phase === 'dead' && g.phaseT < 2.5) if (!app.replay && !app.film && !app.show.scene) {
      const c = sim.carrier(), who = {}, S = `${g.phase === 'live' ? m.mode : g.phase}:${app.director.shot}`; if (app.userId >= 0) who.me = app.userId; if (c) who.ball = c.id; if (sim.play.qb >= 0 && !sim.play.special) who.qb = sim.play.qb; if (m.passing && m.mode !== 'run') who.read = m.passing.focusId;
      if (g.phase === 'dead' && !c && g.result?.by >= 0) who.ball = g.result.by;
      for (const k in who) { if (who[k] < 0 || !sim.players[who[k]]) continue; const b = man(who[k]), q = ((R.men[S] ||= {})[k] ||= { n: 0, h: 0, off: 0, hid: 0, edge: 0 }); q.n++; const W = o.right, H = o.bottom, cx = (b.x + b.r) / 2; if (!b.f || b.h > H * 3 || cx < 0 || cx > W || b.y > H || b.b < 0) { q.off++; continue; } q.h += b.h; if (cx < W * 0.06 || cx > W * 0.94 || b.b > H * 0.97 || b.y < 0) q.edge++;
        for (const x of rects) if (x.kind !== 'marker' && x.kind !== 'stick' || x.kind === 'stick' && b.b < 0) { const k2 = meet(b, x); if (k2 > 0.25 * (b.r - b.x) * (b.b - b.y)) { q.hid++; note('over', `${x.kind} on ${k} (${S})`); break; } } }
      const ahead = c && c.ai.runner && g.phase === 'live' ? sim.players.filter((d) => d.onField && d.team !== c.team && d.state === 'up').map((d) => ({ d, k: (d.p.z - c.p.z) * (c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir), x: Math.abs(d.p.x - c.p.x) })).filter((q) => q.k > 0.5 && q.k < 14 && q.x < 9).sort((a, b) => a.k + a.x - b.k - b.x).slice(0, 2) : [];
      for (const { d } of ahead) { const b = man(d.id), q = ((R.men[S] ||= {}).threat ||= { n: 0, h: 0, off: 0, hid: 0, edge: 0 }), cx = (b.x + b.r) / 2; q.n++; if (!b.f || b.h > o.bottom * 3 || cx < 0 || cx > o.right || b.y > o.bottom || b.b < 0) q.off++; else q.h += b.h; }
    }
    // tips
    const tip = $('.lines .hint'), text = tip && shown(tip) ? tip.textContent : ''; if (g.phase === 'live') R.liveS += dt; if (text) { R.tipS += dt; if (g.phase === 'live') R.liveTipS += dt; if (tipPlay !== g.playNo) { tipPlay = g.playNo; R.tipPlays++; } if (text !== tipOn) R.tips[text] = (R.tips[text] || 0) + 1; } tipOn = text;
    // captions: which play do they belong to?
    const line = app.talk.state.text, cap = $('.say'), seen = shown(cap); if (line && line !== said) { said = line; saidPlay = g.playNo + (g.phase === 'playcall' || g.phase === 'presnap' ? 1 : 0); R.says++; const k = line.replace(/\d+/g, '#').replace(/\b[A-Z][a-z]+\b/g, '@'); R.saidText[k] = (R.saidText[k] || 0) + 1; }
    if (seen && (g.phase === 'presnap' || g.phase === 'live') && saidPlay && saidPlay < g.playNo + (g.phase === 'presnap' ? 1 : 0)) { R.carriedS += dt; if (said !== carriedLine) { carriedLine = said; R.carried++; if (R.carried === 1) fresh.push('caption-of-the-last-play'); } }
    if (g.phase !== lastPhase) { if (g.phase === 'dead') deadAt = clock.now; if (g.phase === 'live') { R.plays++; if (deadAt) R.waits.push(+(clock.now - deadAt).toFixed(2)); } lastPhase = g.phase; cardSeen = false; }
    if (m.result && shown($('.result')) && !cardSeen && g.phase === 'dead') { cardSeen = true; R.cards.push(+(clock.now - deadAt).toFixed(2)); }
    return fresh;
  }
  let carriedLine = null, frame = 0;

  return {
    app, clock, report: () => R, finger, press, slide, lift, steer, letGo, inspect, shown,
    /** Play on for so many seconds of game time. Stops early when something new went wrong, so that a picture can be taken. */
    run(seconds, { stop = true, until = null, play = true } = {}) {
      const end = clock.now + seconds, news = [];
      while (clock.now < end) {
        clock.tick(DT); if (play) decide(DT); app.update(DT); if (++frame % 3 === 0) app.render(3 * DT);
        if (frame % 6 === 0) { news.push(...inspect(6 * DT)); if (news.length && stop) break; }
        if (until && until(app, window.PL.sim)) { news.push('until'); break; }
        if (window.PL.sim.game.phase === 'final' && !app.show.scene) { news.push('final'); break; }
      }
      return news;
    },
    /** Paint what is there now. */
    paint() { blind = false; app.render(0); blind = true; clock.settle(); },
    skipScene() { while (app.show.scene) { app.bus.emit('next', {}); clock.tick(DT); app.update(DT); app.render(DT); } },
  };
}
