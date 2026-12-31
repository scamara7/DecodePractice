// createUI(root, bus) -> { update(model, dt), show(screen, params), toast(text), progress(0..1, label), dispose() }
//
// The interface is a sheet of DOM over the 3D canvas. It is told everything through update() and says
// everything on the bus; the shapes of both are in src/ui/model.js. Styles load themselves (css/*.css).
//
//   getters: menuOpen  true while a menu, the call sheet, the film room or a question wants the pointer:
//                      call input.poll('menu') then           screen  name of the open menu, or 'game'
//            ready     promise: styles and typeface are in, the first frame can be shown

import { node, refs, classCell, attrCell, varCell, textCell, htmlCell } from './dom.js';
import { watchLayout } from './layout.js';
import { createScorebug } from './scorebug.js';
import { createMarkers } from './markers.js';
import { createControls } from './controls.js';
import { createPostplay, createCallouts } from './postplay.js';
import { createBroadcast } from './broadcast.js';
import { createPanels } from './panels.js';
import { createCallSheet } from './callsheet.js';
import { createKick } from './kick.js';
import { createFilm } from './film.js';
import { createSchool } from './school.js';
import { createLearned, createTips } from './learned.js';
import { createSpot } from './spot.js';
import { createTalk } from './talk.js';
import { createPlaces, createTrail, box } from './places.js';
import { createPadView } from './pad-view.js';
import { glyph, hint, caps, badged } from './prompts.js';
import { createFocus } from './focus.js';
import { createScreens } from './screens.js';
import { icon } from './icons.js';
import { inkOn } from './color.js';
import { gameLogoSVG } from '../football/logos.js';
import { createReads } from './reads.js';
import { createTicker } from './ticker.js';
import { createTracer } from './tracer.js';
import { createBadges } from './badges.js';
import { createHits } from './hits.js';
import { createMission } from './mission.js';
import { loadKeys, loadPads } from '../input/bindings.js';

const SHEETS = ['ui', 'strip', 'moment', 'hud', 'paper', 'menus', 'art', 'air', 'season', 'say', 'school', 'pad', 'pads', 'wide', 'thumbs', 'flow', 'hits', 'modes'];

function loadStyles() {
  const all = document.querySelector('link[data-all]'); if (all) return Promise.resolve(all.sheet || new Promise((done) => { all.addEventListener('load', done); all.addEventListener('error', done); }));   // the packed game brings them in one file
  return Promise.all(SHEETS.map((name) => {
    const href = new URL(`../../css/${name}.css`, import.meta.url).href;
    const have = [...document.styleSheets].some((s) => s.href === href);
    if (have) return null;
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].find((l) => l.href === href) || Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
    if (!link.isConnected) document.head.append(link);
    return new Promise((done) => { if (link.sheet) done(); link.addEventListener('load', done); link.addEventListener('error', done); });
  }));
}

export function createUI(rootElement, bus) {
  const root = node(`<div class="ui" data-device="touch" data-layout="tall">
    <i class="edge" data-ref="edge"></i>
    <div class="hud" data-ref="hud">
      <div class="under" data-ref="under"></div>
      <button class="pause-b" data-ref="pauseB" data-ui="pause" aria-label="Pause">${icon('pause')}</button>
      <button class="back-b" data-ref="backB" data-ui="giveback"><i data-ref="backK"></i><span data-ref="backT"></span>${icon('next')}</button>
    </div>
    <div class="screens" data-ref="screens"></div>
    <div class="wipe" data-ref="wipe" aria-hidden="true"><div><i></i><i></i><i></i><u></u><b>${gameLogoSVG()}</b><u></u><i></i><i></i><i></i></div></div>
    <div class="toasts" data-ref="toasts" role="status"></div></div>`);
  rootElement.append(root);
  root.style.visibility = 'hidden';
  const r = refs(root);

  const env = {
    layout: { kind: 'tall', w: 390, h: 844, rem: 16, u: 1 }, inside: box(4, 4, 386, 840), device: 'touch', brand: 'xbox', keys: loadKeys(), pads: loadPads(), keysVersion: 0,
    learned: createLearned(), tips: null, places: createPlaces(root), trail: createTrail(), safe: { t: 0, r: 0, b: 0, l: 0 }, /* where the picture is free below and above the score */ bugBottom: 100, bugTop: 844, bugRight: 390, still: matchMedia('(prefers-reduced-motion: reduce)').matches, root,
    /** Colours of the team whose plays are drawn: the ink on white paper has to be dark enough to read. */
    teamInk(el, team, other) {
      el.style.setProperty('--team', inkOn('#ffffff', team.colors));
      if (other) el.style.setProperty('--team-d', inkOn('#ffffff', other.colors, inkOn('#ffffff', team.colors)));
    },
  };

  const bug = createScorebug(env), markers = createMarkers(env), badges = createBadges(env), reads = createReads(env), controls = createControls(env), post = createPostplay(env), callouts = createCallouts(env), hits = createHits(env);
  const air = createBroadcast(), strip = createBroadcast();
  const kick = createKick(env), panels = createPanels(env, bus), sheet = createCallSheet(env, bus), ticker = createTicker(env, bus), film = createFilm(env, bus), school = createSchool(env, bus);
  const talk = createTalk(), tips = env.tips = createTips(env.learned), P = env.places; r.under.append(strip.el, panels.strip, talk.el, reads.strip); // the booth writes its captions into the same line (src/audio/caption.js)
  r.hud.prepend(markers.el, badges.el, reads.el, callouts.el, hits.el);
  const spot = createSpot(env, bus); const tracer = createTracer(), mission = createMission(); r.hud.append(mission.el, tracer.el, bug.el, kick.el, controls.el, post.el, ticker.el, air.el, panels.el, sheet.el, sheet.go, spot.el, film.el, school.el);
  const screens = createScreens(r.screens, env, bus, { wipe }), pad = createPadView(env, bus); r.toasts.before(pad.el);

  const hudOn = classCell(r.hud, 'show'), crowded = classCell(r.under, 'crowded');
  const lift = varCell(r.under, '--up'), backOn = classCell(r.backB, 'show'), backT = textCell(r.backT), backK = htmlCell(r.backK), gave = { at: -1, device: '', keys: -1 },
    /** The button beside the picture. Its key is the one that works at this moment: at the line one of the controls, otherwise the one it has on the cards. */
    giving = (s, mode) => {
      backOn(!!s); const at = s === 'two' ? 0 : s === 'set' ? 1 : mode === 'defPre' ? 2 : 3; if (!s || at === gave.at && env.device === gave.device && env.keysVersion === gave.keys) return; gave.at = at; gave.device = env.device; gave.keys = env.keysVersion;
      backT(at === 0 ? 'Go for two' : at === 1 ? 'After this play' : 'Get the ball back'); backK(at === 0 ? hint('Y', 'Digit4') : at === 1 ? '' : at === 2 ? caps(env, 'giveBack') : hint('LT', 'Digit5')); r.backB.dataset.ui = at === 0 ? 'two' : 'giveback';
    }, pauseOn = classCell(r.pauseB, 'show'), filming = classCell(r.hud, 'filming'), schooling = classCell(r.hud, 'schooling'), calling = classCell(r.hud, 'calling'), playing = classCell(r.hud, 'playing'), asking = classCell(r.hud, 'asking'), snapping = classCell(r.hud, 'snapping'), snapSide = attrCell(r.hud, 'data-snap'), hand = attrCell(root, 'data-hand'), kickAt = attrCell(root, 'data-kick');
  let model = null, lastScreen = null, lastPaused = false, finalAt = 0, disposed = false;

  function applyColors(m) {
    for (const [i, name] of [[0, 'home'], [1, 'away']]) {
      const c = m.teams[i].colors;
      root.style.setProperty(`--${name}`, c.primary); root.style.setProperty(`--on-${name}`, c.onPrimary); root.style.setProperty(`--${name}-2`, c.secondary);
    }
  }
  let kits = '';

  /** Everything per frame. Cheap by construction: each piece compares before it writes. */
  function update(m, dt = 1 / 60) {
    if (disposed) return;
    draw(m, dt); pad.update(m, dt, m.settings?.showPad, api.menuOpen);
    const s = scope();
    if (s !== scopeWas) { scopeWas = s; if (!screens.open) { focus.reset(); if (s && env.device !== 'touch') focus.home(); } }
    // The controls have to know who owns the buttons this frame: a menu, or the man on the field.
    const what = rest ? 'rest' : sheet.open && !screens.open && !env.why ? 'cards' : ''; if (api.menuOpen !== menuWas || what !== whatWas) { menuWas = api.menuOpen; whatWas = what; bus.emit('menu', { open: menuWas, what }); }
    bare(!!m.live && !menuWas && !root.classList.contains('mouse')); // a pointer that nobody moves does not stand in the picture while the ball is live
  }
  let menuWas = null, whatWas = null, scopeWas = null, alarm = '';
  // Something is only shown to him (m.rest), for how long already, of this kind and since he last pressed, and whether he has pressed on. In the first
  // moment he may still be playing; from one press to the next there is no such moment. The sheet of the half has figures to be read.
  let rest = '', since = 0, still = 0, went = false; const SEE = { half: 1.2, replay: 0.3 };
  const resting = () => !!rest && still > (went ? 0.12 : model.may2 ? 0.6 : 0.45) && since > (SEE[rest] || 0);
  /** On with it: whatever is running ends. */
  const on = () => { went = true; still = 0; env.went = performance.now(); bus.emit('next', {}); };
  const bare = classCell(document.documentElement, 'bare');
  function draw(m, dt) {
    model = m;
    const k = m.teams[0].id + m.teams[1].id;
    if (k !== kits) { kits = k; applyColors(m); }
    if (m.screen !== lastScreen) {
      if (m.screen === 'title') { if (lastScreen !== null || screens.name === 'game') { screens.update(m, 0); screens.show(m.home || 'title', {}, { cut: lastScreen === null }); } } else screens.show('game');
      lastScreen = m.screen;
    }
    if (m.screen === 'game' && !!m.paused !== lastPaused) {
      lastPaused = !!m.paused;
      if (lastPaused) { if (!screens.open) screens.show('pause'); } else if (screens.name === 'pause' || screens.name === 'settings' || screens.name === 'howto' || screens.name === 'controls') screens.show('game');
    }
    // The box score follows the final whistle once the last banner has been read.
    if (m.screen === 'game' && m.game.phase === 'final' && m.stats && !m.scene) { finalAt += dt; if (finalAt > 0.1 && finalAt - dt <= 0.1 && !screens.open) screens.show(m.trials?.result ? 'verdict' : 'post'); } else finalAt = 0;

    const menu = screens.open, inGame = m.screen === 'game' && !(menu && m.game.phase === 'final' && screens.name !== 'pause'); // (over the last picture of a game lie pages, not the controls)
    hudOn(inGame && !(menu && screens.covers));
    screens.update(m, dt);
    if (!inGame) { rest = ''; return; }

    schooling(!!m.school); school.update(m, menu); mission.update(m, menu || !!m.film); const covered = menu || !!m.film || school.open || !!m.mission;
    hand(m.settings?.leftHanded ? 'left' : null); kick.update(m, covered || !!m.playSheet || !!m.result); kickAt(m.mode === 'kick' && m.kick ? m.kick.stage : null);
    if (!m.last || !m.playSheet) env.why = false; env.sheetOpen = !!m.playSheet && !covered && !env.why;
    bug.update(m, dt);
    film.update(m, menu); filming(film.open); calling(env.sheetOpen); playing(!!m.live);
    sheet.update(m, covered || env.why); snapping(!!env.snapAt); snapSide(env.snapAt || null);
    panels.update(m, covered || !!m.playSheet); asking(panels.open);
    post.update(m, dt, covered || !!m.playSheet && !env.why || panels.modal); ticker.update(m, covered); tracer.update(covered ? null : m.tracer); giving(covered ? '' : m.two ? 'two' : !m.playSheet && m.giveBack || '', m.mode);
    const low = m.air && m.air.type !== 'strip'; air.update(m, covered || !low); strip.update(m, covered || low || talk.busy && env.sheetOpen); crowded(!!strip.key);
    controls.update(m, covered || !!m.playSheet || !!m.result || panels.open);
    pauseOn(!covered);
    if ((m.alarm || '') !== alarm) { alarm = m.alarm || ''; talk.alarm(alarm); }
    const now = menu || m.film || school.open || panels.modal ? '' : m.rest || ''; if (now !== rest) { if (!rest) { still = 0; went = false; } rest = now; since = 0; } still += dt; since += dt;
    const quiet = covered || !!m.playSheet || panels.open || !!m.result, how = m.settings?.hints || 'auto';
    const tip = tips.update({ at: m.school ? '' : m.at || '', mode: m.mode, live: !!m.live, play: m.lineup, how, device: env.device, badged: badged(env, m), pro: m.settings?.passing === 'pro' }, covered ? 0 : dt, quiet || talk.busy || spot.on), said = talk.update(dt, tip && !quiet ? words(tip.text) : '', covered);
    // Who has which place this moment. What is pinned to the field asks for room among them (src/ui/places.js).
    const top = !covered && !m.school; P.set('bug', top ? 'on' : '', bug.el); P.set('pause', top ? 'on' : '', r.pauseB); P.set('info', top ? strip.key || panels.stripKey : '', strip.key ? strip.el : panels.strip); P.set('talk', top ? said : '', talk.el);
    P.set('card', panels.key || post.key || air.key || ticker.key || env.sheetOpen && 'sheet', panels.key ? panels.shown : post.key ? post.card : air.key ? air.el : ticker.key ? ticker.el : sheet.el); P.set('kick', kick.key, kick.el);
    const les = !covered && m.school ? `${m.school.state}${m.school.i}` : ''; for (const [id, q] of [['sc1', '.sc-h'], ['sc2', '.sc-cue'], ['sc3', '.sc-card']]) P.set(id, les && (id === 'sc1' || (id === 'sc2' ? m.school.cue : m.school.card)) ? les + (id === 'sc2' ? m.school.cue : '') : '', les ? school.el.querySelector(q) : null);
    if (env.layout.kind === 'wide') { let y = env.bugTop; for (const id of ['card', 'kick']) { const b = P.get(id); if (b && b.x0 < env.bugRight && b.y0 < y) y = b.y0; } lift(`${Math.round(env.bugTop - y)}px`); } // words stand on whatever lies on the bar
    env.trail.step(dt); markers.update(m, dt); badges.update(m, dt); const pins = badges.boxes.length ? badges.boxes : markers.boxes; hits.update(m, covered || !!m.playSheet, pins); spot.update(m, dt, covered || panels.open || !!m.result, pins); reads.update(m, quiet, pins);
    callouts.update(m, dt, covered || !!m.playSheet || !!m.result || env.layout.kind === 'wide', pins, reads.boxes); // a broadcast shows its numbers after the play, not on top of it
  }

  const words = (text) => text.replace(/\{(\w+)\}/g, (_, id) => glyph(id, env.device, env.keys, env.brand, env.pads));

  function setLayout(l) {
    env.layout = l;
    root.style.setProperty('--w', `${l.w}px`); root.style.setProperty('--h', `${l.h}px`);
    // Where the scorebug ends, in CSS pixels. Read once per resize, never per frame.
    requestAnimationFrame(() => {
      const b = bug.el.getBoundingClientRect(), o = root.getBoundingClientRect(), s = getComputedStyle(r.edge), px = (k) => parseFloat(s[k]) || 0;
      env.safe = { t: px('paddingTop'), r: px('paddingRight'), b: px('paddingBottom'), l: px('paddingLeft') }; env.inside = box(env.safe.l + 4, env.safe.t + 4, l.w - env.safe.r - 4, l.h - env.safe.b - 4);
      const low = l.kind === 'wide'; env.bugTop = low ? b.top - o.top : l.h; env.bugBottom = low ? env.inside.y0 : b.bottom - o.top || 100; env.bugRight = b.right - o.left; r.under.style.top = low ? '' : `${env.bugBottom}px`; (low ? r.hud : r.under).append(talk.el); (low ? r.hud : bug.el).append(r.pauseB); if (!low) { r.under.append(reads.strip); r.under.insertBefore(r.backB, talk.el); } else r.hud.append(r.backB); /* on a big screen words stand in the corner over the stands, elsewhere under the score */ P.forget(); controls.relayout();
    });
    sheet.relayout(); screens.relayout();
  }

  // ---- the official's stripes with the sign of the game, thrown across the glass: behind them the picture changes ----
  let wiping = 0;
  /** hold: how much longer the glass stays covered, in ms, so that the sign is seen and the next picture is ready. */
  function wipe(change, hold = 0) {
    if (env.still) { change(); return; }
    clearTimeout(wiping); const then = (f, ms) => { wiping = setTimeout(f, ms); };
    r.wipe.className = 'wipe in';
    then(() => { change(); then(() => { r.wipe.className = 'wipe out'; then(() => { r.wipe.className = 'wipe'; }, 260); }, hold); }, 220);
    bus.emit('sound', { name: 'whoosh' });
  }

  // ---- buttons that belong to the interface itself ----
  function command(name) {
    tips.did(name);
    if (name === 'pause') bus.emit('pause');
    else if (name === 'more') env.more = !env.more;                                            // everything else that can be done at the line, for those who want it
    else if (name === 'grass') { if (env.more) env.more = false; else if (!scope()) { bus.emit('snap'); bus.emit('act', { name: 'snap', device: env.device }); } }
    else if (name === 'audible') panels.openAudible();
    else if (name === 'protection' || name === 'coverage') bus.emit('adjust', { open: name });
    else if (name === 'hot') panels.pickHot();
    else if (name === 'flip') { if (sheet.open) sheet.toggleFlip(); else bus.emit('flipPlay', {}); }
    else if (name === 'timeout') bus.emit('timeout'); else if (name === 'giveback') bus.emit('giveBack'); else if (name === 'two') bus.emit('goForTwo');
    else if (name === 'film') bus.emit('film', { on: true });
    else if (name === 'replay') { env.why = false; bus.emit('replay'); }
    else if (name === 'why') env.why = true; else if (name === 'next') { if (env.why) env.why = false; else on(); }
    else if (name === 'again') { const a = (env.why ? model?.last : model?.result)?.again; env.why = false; if (a) { bus.emit('sound', { name: 'select' }); bus.emit('again', a); } }
  }
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-ui]'); if (b) command(b.dataset.ui); });

  // While something is only shown, a finger anywhere means: go on.
  const onward = (e) => { if (resting() && !e.target.closest?.('button, .panel')) on(); };
  addEventListener('pointerdown', onward, { passive: true });
  // The mouse brings out what only a mouse needs, and takes it away again.
  let mouse = 0; const moved = (e) => { if (e.pointerType !== 'mouse' || e.type === 'pointermove' && !e.movementX && !e.movementY) return; root.classList.add('mouse'); clearTimeout(mouse); if (!e.buttons) mouse = setTimeout(() => root.classList.remove('mouse'), 2200); };
  for (const t of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(t, moved, { passive: true });

  const scope = () => {
    if (screens.open) return screens.el;
    if (model?.choice) return panels.el;
    if (film.open) return film.el;
    if (school.open) return school.el;
    if (sheet.open) return sheet.el;
    if (panels.open) return panels.el;
    return model?.result || env.why ? post.el : null;
  };
  const focus = createFocus(scope);

  const offs = [
    bus.on('device', ({ kind, brand }) => {
      env.device = kind; if (brand) env.brand = brand;
      if (root.dataset.device !== kind) root.dataset.device = kind; root.dataset.brand = env.brand;
      env.keysVersion++; screens.relayout();
    }),
    bus.on('pad', ({ on, brand, mine }) => { env.lost = !on && !!mine; if (on) { const deaf = navigator.userActivation && !navigator.userActivation.hasBeenActive; toast(deaf ? 'Controller ready. Click once for the sound' : 'Controller ready', deaf ? 5 : 2.6); } if (on && brand && env.device !== 'pad') root.dataset.brand = env.brand = brand; }),      // the drawn controller looks like his before he has touched it
    bus.on('hand', ({ mouse }) => { env.mouse = mouse; }), bus.on('keymap', (keys) => { env.keys = { ...env.keys, ...keys }; env.keysVersion++; }), bus.on('padmap', (pads) => { env.pads = { ...env.pads, ...pads }; env.keysVersion++; }),
    bus.on('ui', ({ name }) => command(name)),
    bus.on('act', ({ name, id }) => {
      tips.did(name); controls.did(name);
      if (name === 'look' && model?.mode === 'offPre' && !model.school && env.device !== 'pad' && (env.more || !badged(env, model))) panels.openHot(id); // a man touched before the snap shows his route; with "Change" open it is changed. With a pad a button opens the routes
    }),
    bus.on('hotRoute', () => tips.did('hotRoute')), bus.on('callPlay', () => tips.did('call')),
    bus.on('nav', ({ dir, btn }) => {
      if (btn && screens.press(btn)) return; // the page is waiting for a button
      if (btn === 'Y' && model?.may2 && !screens.open) { command('two'); return; } // his touchdown, from the whistle on: Y asks for two
      // A button that is drawn on something does that, whatever has the mark. Everything else is walked to and confirmed.
      const own = btn && [...scope()?.querySelectorAll(`[data-pad~=${btn}]`) || []].find((e) => !e.disabled && e.offsetParent); if (own) { own.click(); return; }
      if (btn === 'LT' && !sheet.open && !screens.open && r.backB.classList.contains('show')) { r.backB.click(); return; } // (after a play of theirs, the same key as on the cards)
      if (rest && !env.why && (btn ? btn !== 'START' : dir === 'ok' && !scope())) { if (resting()) on(); return; } // nothing asks him anything: every button goes on, except the one that stops the game
      if (sheet.open && sheet.nav(dir)) return;
      if (dir === 'ok') focus.press();
      else if (dir === 'back') back();
      else if (dir === 'tabL' || dir === 'tabR') { const d = dir === 'tabL' ? -1 : 1; if (screens.open) screens.step(d); else if (sheet.open) { sheet.step(d); focus.home(); } } else if (focus.move(dir)) bus.emit('sound', { name: 'move' });
    }),
  ];
  function back() {
    bus.emit('sound', { name: 'back' });
    if (screens.open) screens.back();
    else if (film.open) bus.emit('film', { on: false });
    else if (school.open) bus.emit('school', { act: 'leave' });
    else if (panels.open && !panels.modal) panels.close();
    else if (env.why) env.why = false; else if (rest === 'replay' || rest === 'scene') { if (resting()) on(); } else if (sheet.open || rest) bus.emit('pause');
  }

  /** A short notice. During a game it is spoken in the one line of talk, in a menu it stands at the lower edge. */
  function toast(text, seconds = 2.6) {
    if (screens.name === 'game' || !screens.open) { talk.notice(text, seconds); return; }
    const t = node('<div class="toast"></div>');
    t.textContent = text;
    r.toasts.append(t);
    while (r.toasts.children.length > 2) r.toasts.firstElementChild.remove();
    setTimeout(() => { t.classList.add('bye'); setTimeout(() => t.remove(), 220); }, seconds * 1000);
  }

  const stopLayout = watchLayout(root, setLayout);
  const ready = loadStyles().then(() => document.fonts?.load?.('800 20px Archivo', 'PAD 0123')).catch(() => null).then(() => {
    root.style.visibility = '';
    setLayout(env.layout);
  });

  const api = {
    update,
    /** 'loading' 'title' 'teams' 'match' 'practice' 'films' 'howto' 'controls' 'settings' 'pause' 'post' 'game' */
    show: (screen, params) => screens.show(screen, params),
    toast, wipe,
    progress: (f, label) => screens.progress(f, label),
    get menuOpen() { return screens.open || film.open || school.open || sheet.open || !!model?.choice || (panels.open && env.device !== 'touch') || ((!!model?.result || !!rest) && env.device !== 'touch') || !!env.why; },
    get screen() { return screens.name; },
    /** How often he has done something himself ('snap', 'stick', 'call' ...). */ done: (id) => env.learned.count(id),
    /** Whose button a finger means that lands here now: his id, or null. */ meant: (x, y, reach, tall) => env.trail.aimed(x, y, reach, tall),
    ready, env, root,
    dispose() { disposed = true; removeEventListener('pointerdown', onward); for (const t of ['pointermove', 'pointerdown', 'pointerup']) removeEventListener(t, moved); clearTimeout(mouse); stopLayout(); for (const f of offs) f(); clearTimeout(wiping); root.remove(); },
  };
  return api;
}
