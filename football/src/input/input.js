// Thumbs, keys and pads in; one command for the simulation out.
//
//   createInput(canvas, uiRoot, bus) -> { poll(mode), lastDevice, feel(event, sim, me), dispose() }
//
// poll(mode) is called once per drawn frame with the HUD mode ('offPre' 'pass' 'run' 'air' 'def' ...) and returns
// the user command of docs/ARCHITECTURE.md. It is always the same object, and the simulation empties its
// `actions` once it has acted on them: on a 120 Hz screen two frames can pass before a tick, and nothing pressed
// in between may be lost or done twice.
//
// Menus are driven by events, not by poll(), so they work while the game is paused or not running at all. The
// interface says on the bus who owns the buttons ('menu' { open }).
//
// Touch: a stick appears wherever the thumb lands on one half of the screen; buttons, taps and swipes on the rest.
// Buttons are described by the data attributes listed in src/ui/controls.js.
//
// Passing, the standard way: a finger on a man's badge (src/ui/badges.js) throws to him. A tap leaves the speed to the passer,
// held longer the ball comes harder, and pulled aside before it lifts the finger says where in front of him. "Pro passing" is
// the other way: look at a man, wind up on one button, let go.

import { PAD, awake, controlFor, loadKeys, loadPads } from './bindings.js';
import { loadSettings } from '../config.js';
import { feelOf, TICK } from './feel.js';

const DEAD = 0.16;               // of a stick's travel; a pad's own is a setting, for no two are worn alike
const THUMB = [0.07, 0.70];      // the drawn stick: it stands where the thumb came down, so nothing has to be hidden, and two thirds of the way is all he has
const KEEP = 0.25;               // seconds an action waits for a tick before it is too late to mean anything
const TAP_MS = 280, HOLD_MS = 150, TWICE_MS = 130; // a second tap comes that soon after the first, or it is another one
const REACH = { tackle: 320, hitstick: 320, dive: 320, strip: 320 }; // ms a defender goes on wanting it: asked for a step too early he does it as soon as he gets there
const SETTLE = { offPre: 350, pass: 0 };   // ms after a moment begins in which its buttons do not count yet: that tap was meant for what was there before
const OFFER = { throwAway: 'Throw away', tuck: 'Run' };
const AIMS = new Set(['pass', 'rpo']);        // the moments in which a ball can be thrown
const STICKY = new Set(['pass', 'mesh', 'rpo', 'run', 'air', 'def', 'defPre']);
const SCROLLS = '.grid, .tabs, .fields, .film-list, .box-b, .how-text, .panel, .slide-r';
const BLOCKS = 'button, .result, .sheet, .panel, .screen, .film-desk, .film-h';
const FLICKS = { // what a flick of the right stick does, and a swipe on the open half of the screen
  pass: { left: 'prevRead', right: 'nextRead' }, rpo: { left: 'prevRead', right: 'nextRead' },
  run: { left: 'jukeL', right: 'jukeR', up: 'truck', down: 'spin' },
  def: { up: 'hitstick', down: 'dive', left: 'switchL', right: 'switchR' },
  airO: { up: 'catchHigh', down: 'catchSecure', left: 'catchRun', right: 'catchRun' },
  airD: { up: 'swat', down: 'pick', left: 'switchL', right: 'switchR' },
};
const SWIPES = { ...FLICKS, run: { left: 'jukeL', right: 'jukeR', up: 'hurdle', down: 'lower' } }; // a thumb goes the way his body goes: over a man, or down and through him
const PLAIN = { switchL: 'switch', switchR: 'switch' }; // the same thing, with a side
const CLICK = { mesh: 'keep', run: 'skill', def: 'tackle', airO: 'catchSecure', airD: 'pick', kick: 'kick', field: 'fairCatch' }; // the left mouse button
const MENU_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyQ: 'tabL', KeyE: 'tabR',
};
const MENU_DIGITS = { Digit1: 'X', Digit2: 'A', Digit3: 'B', Digit4: 'Y', Digit5: 'LT', Digit6: 'RT', KeyT: 'BACK' }; // the four thumb buttons of a pad, from left to right, for whatever shows them
const MENU_PAD = { A: 'ok', B: 'back', START: 'back', LB: 'tabL', RB: 'tabR', X: '', Y: '', BACK: '', LT: '', RT: '' };
const SONY = /054c|playstation|dualshock|dualsense|wireless controller/i;
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const flickDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
/** Dead zone taken out and the rest stretched up to where it counts as all the way, so the first movement past it is a slow one. Writes [x, y, length]. */
export function shape(x, y, out, dead = DEAD, full = 0.96) {
  const m = Math.hypot(x, y);
  if (m <= dead) { out[0] = out[1] = out[2] = 0; return out; }
  const k = Math.min(1, (m - dead) / (full - dead)) / m;
  out[0] = x * k; out[1] = y * k; out[2] = Math.min(1, m * k);
  return out;
}

export function createInput(canvas, uiRoot, bus) {
  const set = loadSettings();
  let modeAt = 0, keys = loadKeys(), pads = loadPads(), mode = 'watch', side = 'O', menu = false, device = '', brand = 'xbox', last = 0;
  let aim = 0, charging = null;                       // who is holding the throw: 'key:Space' 'pad:7' 'mouse' or a pointer id
  let steered = false, again = null;
  const held = new Set(), pointers = new Map(), queue = [], v3 = [0, 0, 0];
  const cmd = { team: null, moveX: 0, moveY: 0, sprint: 0, lookX: 0, lookY: 0, leadX: 0, leadY: 0, camYaw: 0, real: false, glass: false, chase: false, actions: [] };

  const offs = [], listen = (t, name, fn, o) => { t.addEventListener(name, fn, o); offs.push(() => t.removeEventListener(name, fn, o)); };
  const moment = () => (mode === 'air' ? `air${side}` : mode);
  const now = () => performance.now();

  function setDevice(kind, b = brand) {
    if (kind === device && b === brand) return;
    device = kind; brand = b;
    bus.emit('device', { kind, brand });
  }

  // ---------------------------------------------------------------- actions
  function push(action) { queue.push({ action, at: now() }); }
  function act(name, id) {
    if (name === 'kick') push(uiRoot.querySelector('[data-kick]')?.dataset.kick === 'accuracy' ? 'kickSwing' : 'kickPower');
    else push(name === 'look' ? { look: id } : name); name = PLAIN[name] || name;
    again = mode === 'def' && REACH[name] ? { name, until: now() + REACH[name] } : null;
    bus.emit('act', { name, id, device }); if (TICK[name]) rumble(0, 0.22, 25);
  }
  /**
   * on, to: the man whose own button it is. Without one it goes to whomever the quarterback looks at when the button comes up.
   * off, to: the finger that lifts, with how far it was pulled (lx, ly). finger: the ball is led by it, and the stick is only for the feet.
   */
  function charge(on, who, to) {
    if (on) {
      if (!AIMS.has(mode) || charging !== null && to === undefined) return; if (charging !== null) uncharge(); // he has thought better of it: the other one
      charging = who; if (to === undefined) { act('chargeStart'); return; }
      const p = `${who}`.startsWith('pad'), k = `${who}`.startsWith('key'); push({ chargeTo: to, stay: p && Math.hypot(pad.rx, pad.ry) > 0.5, tap: simple(), finger: !p && !k }); bus.emit('act', { name: 'chargeTo', id: to, device }); rumble(0, 0.22, 25);
    } else if (charging === who) {
      charging = null; if (!AIMS.has(mode)) return;
      if (to?.lx || to?.ly) { push({ chargeEnd: { x: to.lx, y: to.ly } }); bus.emit('act', { name: 'chargeEnd', device }); } else act('chargeEnd');
    }
  }
  /** The throw is off: he pulled it down, or the hand left the glass without letting go. */
  function uncharge() { if (charging !== null) { charging = null; push('chargeCancel'); } }

  function control(c, who) {
    if (c.start) charge(true, who); else if (c.man) { const r = receivers().find((q) => q.man === c.man); if (r) charge(true, who, r.id); } else if (c.action) act(c.action); else if (c.ui) bus.emit('ui', { name: c.ui }); else if (c.bus) bus.emit(c.bus);
  }

  /** Let go of everything: the window lost focus, a menu opened, or a call came in. */
  function release() {
    held.clear(); uncharge();
    for (const p of [...pointers.values()]) drop(p);
    pointers.clear();
  }

  // ---------------------------------------------------------------- keyboard
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
  listen(window, 'keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey) return;
    if (menu) {
      const dir = MENU_KEYS[e.code], btn = MENU_DIGITS[e.code];
      if (!dir && !btn) return;
      e.preventDefault();
      if (e.repeat && (btn || dir === 'ok' || dir === 'back')) return;
      setDevice('keys'); bus.emit('nav', btn ? { dir: '', btn } : { dir });
      return;
    }
    const c = controlFor(keys, e.code, mode, side);
    if (c || ARROWS[e.code]) e.preventDefault(); // no scrolling, no quick find
    if (e.repeat || held.has(e.code)) return;
    held.add(e.code);
    if (c || ARROWS[e.code]) setDevice('keys');
    if (c && c.group !== 'move') control(c, `key:${e.code}`);
  });
  listen(window, 'keyup', (e) => {
    if (menu && e.code === 'Space') e.preventDefault(); // some browsers click the focused button on the way up
    held.delete(e.code);
    charge(false, `key:${e.code}`);
  });
  const down = (id) => held.has(keys[id]) || [...held].some((k) => ARROWS[k] === id);

  // ---------------------------------------------------------------- receivers, by where they are on screen
  function receivers() {
    return [...uiRoot.querySelectorAll('.mk:not([hidden]) [data-look], .bd:not([hidden])')].map((h) => { const e = h.closest('.mk') || h, b = h.getBoundingClientRect(); return { id: +h.dataset.look, man: +h.dataset.man, read: +h.dataset.read, on: e.classList.contains('on'), x: b.left + b.width / 2, y: b.top + b.height * 0.55 }; });
  }
  /** The man meant by a finger that is not quite on his badge. He himself stands just below it: a tap on him counts as much. */
  function nearMan(x, y) {
    const rem = remPx();
    let best = null, cost = 3.4 * rem;
    for (const r of receivers()) { const dy = y - r.y, d = Math.hypot(x - r.x, dy > 0 ? Math.max(0, dy - 2.4 * rem) : dy); if (d < cost) { cost = d; best = r; } }
    return best;
  }
  function lookAt(x, y) {
    if (!AIMS.has(mode) && mode !== 'offPre' || AIMS.has(mode) && simple()) return false;
    const best = nearMan(x, y); if (best) act('look', best.id);
    return !!best;
  }
  /** Right stick: the next man in that direction from the one he is looking at. */
  function lookToward(dx, dy) {
    const all = receivers(), from = all.find((r) => r.on) || { x: innerWidth / 2, y: innerHeight / 2, id: -1 };
    let best = null, cost = Infinity;
    for (const r of all) {
      const x = r.x - from.x, y = r.y - from.y, along = x * dx + y * dy, off = Math.abs(x * dy - y * dx);
      if (r.id !== from.id && along > 4 && along + off * 1.6 < cost) { cost = along + off * 1.6; best = r; }
    }
    if (best) act('look', best.id);
  }

  // ---------------------------------------------------------------- touch
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const stickEl = () => uiRoot.querySelector('.stick');
  const simple = () => set.passing !== 'pro';         // the men are the buttons

  /** The button says what letting go would do now: another action, or its own again. */
  function offer(p, name) {
    if (p.offer === name) return; p.offer = name; const b = p.el?.firstElementChild; if (!b) return;
    if (name) { p.label ??= b.textContent; b.textContent = OFFER[name] || name; } else if (p.label) b.textContent = p.label;
  }
  function drop(p) {
    pointers.delete(p.id);
    if (p.offer) offer(p, null);
    p.el?.classList.remove('down');
    if (p.kind === 'stick') { const s = stickEl(); if (s) { s.classList.remove('held', 'full'); s.style.transform = ''; s.firstElementChild.style.transform = ''; } }
  }
  function drawStick(p) {
    const s = stickEl();
    if (!s) return;
    const b = uiRoot.getBoundingClientRect(), dx = p.x - p.x0, dy = p.y - p.y0, m = Math.hypot(dx, dy), k = m > p.R ? p.R / m : 1;
    s.style.transform = `translate3d(${p.x0 - b.left}px,${p.y0 - b.top}px,0)`;
    s.firstElementChild.style.transform = `translate3d(${dx * k}px,${dy * k}px,0)`;
    s.classList.add('held'); s.classList.toggle('full', p.full);
  }
  /** The ball goes to this man: the arm goes back now, and forward when the finger lifts. */
  function aimAt(p, id, el = null) { p.kind = 'throw'; p.el = el; p.lx = p.ly = 0; el?.classList.add('down'); charge(true, p.id, id); }
  /** How far the finger has pulled his badge, -1..1 each way, as the picture lies. The first bit of it is a finger that is not quite still. */
  function pull(p, dx, dy, m) { const r = remPx(), k = clamp((m - 0.7 * r) / (1.9 * r), 0, 1) / (m || 1); p.lx = dx * k; p.ly = -dy * k; }

  /**
   * One finger's way over the open half of the screen while he runs. Straight: the move that way, as soon as it is clear which.
   * Round and round: a spin. (A way that bends from the start is not called a swipe before it is known which of the two it is.)
   */
  function trace(p, x, y) {
    const dx = x - p.tx, dy = y - p.ty, l = Math.hypot(dx, dy); if (l < 0.22 * remPx()) return; p.tx = x; p.ty = y; const h = Math.atan2(dy, dx);
    if (p.h !== undefined) { const d = Math.atan2(Math.sin(h - p.h), Math.cos(h - p.h)); p.turn += d; } p.h = h;
  }
  function swipe(p, dx, dy, m) {
    if (Math.abs(p.turn) > 3.7) { p.done = true; act('spin'); return; }
    if (m < p.flick || Math.abs(p.turn) > 0.55 && now() - p.at < 260) return;
    const name = p.map[flickDir(dx, dy)]; if (name) { p.done = true; act(name); }
  }

  listen(document, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') { mouseDown(e); return; }
    setDevice('touch');
    const t = e.target;
    if (menu || !(t === canvas || uiRoot.contains(t) || t === document.body || t === document.documentElement)) return;
    const b = t.closest('[data-act], [data-hold]'), mk = t.closest('[data-look]');
    if (!b && !mk && t.closest(BLOCKS)) return;
    const rem = remPx(), x = e.clientX, y = e.clientY, p = { id: e.pointerId, x0: x, y0: y, x, y, tx: x, ty: y, turn: 0, at: now(), el: null, kind: 'swipe', done: false, R: 3.1 * rem, flick: 1.2 * rem, full: false };
    // Everything after this comes to the root, which stays put when the buttons are swapped under the thumb.
    try { uiRoot.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ }
    if (b) {
      p.kind = 'button'; p.el = b; b.classList.add('down'); p.flick = 1.6 * rem;
      const d = b.dataset;
      p.map = { up: d.up, down: d.down, left: d.left, right: d.right };
      if (now() - modeAt < (SETTLE[mode] || 0)) p.done = true;
      else if (d.hold === 'charge') { p.hold = true; p.early = now() - modeAt < 450; charge(true, p.id); } else if (!(d.up || d.down || d.left || d.right)) { act(d.act); p.done = true; } else p.act = d.act;
    } else {
      const left = (x < innerWidth / 2) !== set.leftHanded, free = ![...pointers.values()].some((q) => q.kind === 'stick'), high = y < innerHeight * (innerHeight > innerWidth ? 0.6 : 0.42), aims = AIMS.has(mode) && simple();
      // A finger on a man, or close to him up there where no stick is wanted, throws to him.
      const to = !aims ? null : mk ? +mk.dataset.look : high || !left ? nearMan(x, y)?.id ?? null : null;
      if (to !== null) aimAt(p, to, mk);
      // A finger high up on the left half, or on a man, may only want to point at him: the stick comes to it when it moves.
      else if (left && free && STICKY.has(mode)) { p.kind = 'stick'; p.shy = !!mk || high; if (!p.shy) drawStick(p); } else if (mk) { act('look', +mk.dataset.look); p.done = true; } else {
        p.map = aims ? {} : SWIPES[moment()] || {};
        if (mode === 'run' && p.at - tapped.at < TWICE_MS + 60 && Math.hypot(x - tapped.x, y - tapped.y) < 3.4 * rem) { p.done = true; act('spin'); } tapped.at = -1e9;
      }
    }
    pointers.set(p.id, p);
  });
  const tapped = { at: -1e9, x: 0, y: 0 };                        // a tap that may still become a double one

  listen(window, 'pointermove', (e) => {
    if (e.pointerType === 'mouse') { mouseMove(e); return; }
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (p.kind === 'swipe' && !p.done && mode === 'run') for (const q of e.getCoalescedEvents?.() || []) trace(p, q.clientX, q.clientY);
    p.x = e.clientX; p.y = e.clientY;
    const dx = p.x - p.x0, dy = p.y - p.y0, m = Math.hypot(dx, dy);
    if (p.kind === 'stick') {
      // The base follows a thumb that wanders off, so turning back never has to cross dead travel.
      if (m > p.R * 1.3) { const k = 1 - p.R * 1.3 / m; p.x0 += dx * k; p.y0 += dy * k; }
      const f = Math.min(1, m / p.R); p.full = f > (p.full ? 0.8 : 0.93); if (p.shy && m > 0.5 * remPx()) p.shy = false;
      if (!p.shy) drawStick(p);
    } else if (p.kind === 'throw') pull(p, dx, dy, m);
    else if (mode === 'kick' && p.kind === 'swipe') {
      aim = clamp(aim + (e.clientX - (p.px ?? p.x0)) / (innerWidth * 0.3), -1, 1); p.px = e.clientX; p.done = true; push({ kickAim: aim });
    } else if (p.hold) { // up fakes at once; down and to the side are only offered, and count when the thumb lets go there
      const dir = m > p.flick * 1.5 ? flickDir(dx, dy) : '', name = dir ? p.map[dir] : null;
      if (name === 'pumpfake') { if (!p.done) { p.done = true; uncharge(); act(name); } } else if (name) { if (p.offer !== name) { uncharge(); offer(p, name); } } else if (p.offer && m < p.flick * 1.2) { offer(p, null); charge(true, p.id); }
    } else if (!p.done && p.kind === 'swipe' && mode === 'run') { trace(p, p.x, p.y); swipe(p, dx, dy, m); } else if (!p.done && m > p.flick) {
      const name = p.map[flickDir(dx, dy)];
      if (!name) return;
      p.done = true;
      act(name);
    }
  });

  // A thumb that rests on the stick is the first finger, and browsers send no click for the second one. A button pressed
  // that way has to work all the same: a card that comes up while the left thumb is down would be dead otherwise.
  const seconds = new Map(); let clicked = 0;
  listen(document, 'pointerdown', (e) => { if (e.pointerType !== 'touch') return; const b = e.target.closest?.('button'); if (b && (!e.isPrimary || pointers.size > 0) && !b.dataset.act && !b.dataset.hold && b.dataset.look === undefined) seconds.set(e.pointerId, { b, x: e.clientX, y: e.clientY }); }, true);
  listen(document, 'pointerup', (e) => { const s = seconds.get(e.pointerId); if (!s) return; seconds.delete(e.pointerId); if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 1.2 * remPx() && s.b.isConnected) { clicked = now(); s.b.click(); } }, true);
  listen(document, 'pointercancel', (e) => seconds.delete(e.pointerId), true);
  listen(document, 'click', (e) => { if (e.isTrusted && now() - clicked < 400) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  function lift(e, cancelled) {
    if (e.pointerType === 'mouse') { if (charging === 'mouse' && (cancelled || e.button === 0)) { if (cancelled) uncharge(); else charge(false, 'mouse', hand); } return; }
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const offered = p.offer, quick = now() - p.at < TAP_MS && Math.hypot(p.x - p.x0, p.y - p.y0) < 0.75 * remPx();
    drop(p);
    if (cancelled) { if (p.hold || p.kind === 'throw') uncharge(); return; }
    if (offered) act(offered);
    else if (p.kind === 'throw') charge(false, p.id, p);
    else if (p.hold) { if (p.early && now() - p.at < 110) uncharge(); else charge(false, p.id); } // the second half of a double tap on Snap is not a throw
    else if (p.act && !p.done) act(p.act);
    else if (p.done || p.kind === 'button') return;
    else if (!quick) { if (p.kind === 'swipe' && mode === 'run') { const name = p.map[flickDir(p.x - p.x0, p.y - p.y0)]; if (name && Math.hypot(p.x - p.x0, p.y - p.y0) > p.flick) act(name); } }
    else if (!lookAt(p.x, p.y) && p.kind === 'swipe') { if (mode === 'run') { tapped.at = now(); tapped.x = p.x; tapped.y = p.y; } else if (AIMS.has(mode) && simple() && out?.(p.x, p.y)) act('throwAway'); }
  }
  let out = null;                                                 // tells whether a place on the glass lies beyond the sideline (set by the app, which knows the camera)
  listen(window, 'pointerup', (e) => lift(e, false));
  listen(window, 'pointercancel', (e) => lift(e, true));

  // iOS: no page scroll, no pinch, no double tap zoom, no magnifier, no menu on a long press.
  const quiet = (e) => { if (!e.target.closest?.(SCROLLS) && e.cancelable) e.preventDefault(); };
  for (const t of new Set([canvas, uiRoot])) {
    t.style.touchAction = 'none'; // the lists inside a menu ask for their own scrolling back
    listen(t, 'touchmove', quiet, { passive: false });
    listen(t, 'contextmenu', (e) => e.preventDefault());
    listen(t, 'touchend', (e) => {
      if (e.cancelable && (e.target === canvas || e.target.closest?.('[data-act], [data-hold], [data-look]'))) e.preventDefault();
      if (!e.touches.length) setTimeout(() => { if (!pointers.size) uncharge(); }, 0);
    }, { passive: false });
  }
  for (const n of ['gesturestart', 'gesturechange', 'dblclick']) listen(document, n, (e) => e.preventDefault(), { passive: false });

  // ---------------------------------------------------------------- mouse
  function mouseDown(e) {
    if (e.button !== 0 || !(e.target === canvas || uiRoot.contains(e.target) || e.target === document.body)) return;
    setDevice('keys');
    const mk = e.target.closest('[data-look]');
    if (menu || (!mk && e.target.closest(BLOCKS))) return;
    if (AIMS.has(mode) && simple()) { const id = mk ? +mk.dataset.look : nearMan(e.clientX, e.clientY)?.id; if (id !== undefined) { hand.x0 = e.clientX; hand.y0 = e.clientY; hand.lx = hand.ly = 0; charge(true, 'mouse', id); } return; }
    if (mk) act('look', +mk.dataset.look);
    if (AIMS.has(mode)) charge(true, 'mouse'); else if (!mk && CLICK[moment()]) act(CLICK[moment()]);
  }
  let over = null; const hand = { x0: 0, y0: 0, lx: 0, ly: 0 };     // the mouse pulls a badge as a finger does
  function mouseMove(e) {
    if (charging === 'mouse' && simple()) { const dx = e.clientX - hand.x0, dy = e.clientY - hand.y0; pull(hand, dx, dy, Math.hypot(dx, dy)); return; }
    const mk = !menu && mode === 'pass' && charging === null && !simple() ? e.target.closest?.('[data-look]') : null, id = mk ? +mk.dataset.look : null;
    if (id !== over) { over = id; if (id !== null && device === 'keys') act('look', id); }
  }

  // ---------------------------------------------------------------- gamepad
  const was = new Uint8Array(20), pad = { on: false, brand: '', lx: 0, ly: 0, rx: 0, ry: 0, rt: 0, sprint: 0 };
  let armed = true, navDir = '', navAt = 0, raf = 0;

  function scanPad() {
    const gp = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.buttons.length >= 10);
    if (!gp) { if (pad.on) { const mine = device === 'pad'; pad.on = false; pad.lx = pad.ly = pad.rx = pad.ry = pad.sprint = 0; was.fill(0); if (mine) { uncharge(); setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'); } bus.emit('pad', { on: false, mine }); } return; }
    if (!pad.on) { pad.on = true; pad.brand = SONY.test(gp.id) ? 'ps' : 'xbox'; bus.emit('pad', { on: true, brand: pad.brand }); }
    const dead = 0.04 + 0.32 * (set.deadZone ?? 0.35);
    shape(gp.axes[0] || 0, gp.axes[1] || 0, v3, dead); pad.lx = v3[0]; pad.ly = v3[1]; const moved = v3[2] > 0.4;
    shape(gp.axes[2] || 0, gp.axes[3] || 0, v3, dead); pad.rx = v3[0]; pad.ry = v3[1]; const looked = v3[2];
    pad.rt = gp.buttons[PAD.RT]?.value || 0;
    const edge = [];
    let any = moved || looked > 0.4;
    for (let i = 0; i < Math.min(17, gp.buttons.length); i++) {
      const value = gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0), on = value > (was[i] ? 0.25 : 0.45);
      if (on && !was[i]) { edge.push(i); any = true; }
      if (!on && was[i]) charge(false, `pad:${i}`);
      was[i] = on ? 1 : 0;
    }
    if (any) setDevice('pad', pad.brand);
    const pressed = (name) => edge.includes(PAD[name]);

    if (menu) {
      const dir = was[PAD.UP] ? 'up' : was[PAD.DOWN] ? 'down' : was[PAD.LEFT] ? 'left' : was[PAD.RIGHT] ? 'right' : Math.hypot(pad.lx, pad.ly) > 0.55 ? flickDir(pad.lx, pad.ly) : '', t = now();
      if (dir !== navDir) { navDir = dir; navAt = t + 380; if (dir) bus.emit('nav', { dir }); } else if (dir && t > navAt) { navAt = t + 110; bus.emit('nav', { dir }); }
      for (const btn in MENU_PAD) if (pressed(btn)) { bus.emit('nav', { dir: MENU_PAD[btn], btn }); break; }
      armed = false;
      return;
    }
    navDir = '';
    for (const c of awake(mode, side)) { const b = pads[c.id]; if (PAD[b] !== undefined && c.id !== 'sprint' && !(c.start && simple()) && pressed(b)) control(c, `pad:${PAD[b]}`); }
    // The right trigger sprints. With "Pro passing" it throws from the pocket.
    pad.sprint = AIMS.has(mode) && !simple() ? 0 : pad.rt;
    if (looked < 0.35) armed = true;
    else if (armed && looked > 0.7) {
      armed = false;
      if (AIMS.has(mode) || mode === 'offPre') { const m = Math.hypot(pad.rx, pad.ry); lookToward(pad.rx / m, pad.ry / m); } else { const name = FLICKS[moment()]?.[flickDir(pad.rx, pad.ry)]; if (name) act(name); }
    }
  }
  // Menus need the pad when nobody is polling: it is read once a frame for as long as one is plugged in.
  const spin = () => { scanPad(); raf = pad.on ? requestAnimationFrame(spin) : 0; };
  const wake = () => { if (!raf) raf = requestAnimationFrame(spin); };
  listen(window, 'gamepadconnected', wake); listen(window, 'gamepaddisconnected', scanPad);
  if ([...(navigator.getGamepads?.() || [])].some(Boolean)) wake();

  // ---------------------------------------------------------------- the rest of the world
  listen(window, 'blur', release);
  listen(document, 'visibilitychange', () => { if (document.hidden) release(); });
  listen(window, 'pagehide', release);
  offs.push(
    bus.on('menu', ({ open }) => { if (open !== menu) { menu = open; release(); queue.length = 0; cmd.actions.length = 0; } }),
    bus.on('keymap', (k) => { keys = { ...keys, ...k }; }), bus.on('padmap', (k) => { pads = { ...pads, ...k }; }),
    bus.on('setting', ({ key, value }) => { if (key in set) set[key] = value; }),
  );
  setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');

  function poll(m) {
    const t = now(), dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    last = t;
    if (m !== mode && m !== 'menu') {
      mode = m; modeAt = t; steered = false;
      if (m === 'defPre' || m === 'def') side = 'D'; else if (m === 'offPre' || m === 'pass' || m === 'mesh' || m === 'rpo') side = 'O';
      if (!AIMS.has(m)) uncharge();
      if (m === 'kick') aim = 0;
      // A thumb that was already swiping keeps its finger but answers to the new moment.
      for (const p of pointers.values()) if (p.kind === 'swipe') { p.map = SWIPES[moment()] || {}; if (!p.done) { p.at = t; p.x0 = p.tx = p.x; p.y0 = p.ty = p.y; p.turn = 0; p.h = undefined; } }
    }
    if (pad.on) scanPad();
    const idle = menu || m === 'menu' || m === 'watch' || m === 'playcall';

    let x = 0, y = 0, sprint = 0;
    if (!idle) {
      x = (down('right') ? 1 : 0) - (down('left') ? 1 : 0); y = (down('up') ? 1 : 0) - (down('down') ? 1 : 0);
      const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
      if (held.has(keys.sprint)) sprint = 1;
      if (pad.on && Math.hypot(pad.lx, pad.ly) > Math.hypot(x, y)) { x = pad.lx; y = -pad.ly; }
      sprint = Math.max(sprint, pad.on ? pad.sprint : 0);
      for (const p of pointers.values()) {
        if (p.kind === 'stick') { shape((p.x - p.x0) / p.R, (p.y - p.y0) / p.R, v3, ...THUMB); x = v3[0]; y = -v3[1]; if (p.full || !AIMS.has(mode)) sprint = 1; } // a thumb has nothing free to hold for speed: he always runs as fast as it pushes
        // A button that can be flicked waits a moment for the flick. Held still, it means the plain action.
        else if (p.act && !p.done && t - p.at > HOLD_MS) { p.done = true; act(p.act); }
        // A thumb that rests on the open half holds the arm out, for as long as it rests.
        else if (p.kind === 'swipe' && mode === 'run' && (!p.done && t - p.at > HOLD_MS && Math.hypot(p.x - p.x0, p.y - p.y0) < 0.5 * p.flick || p.arm && t > p.arm)) { p.done = true; p.arm = t + 420; if (p.told) push('stiffarm'); else { p.told = true; act('stiffarm'); } }
      }
      if (tapped.at > 0 && t - tapped.at > TWICE_MS) { tapped.at = -1e9; if (mode === 'run') act('skill'); }
      if (!steered && Math.hypot(x, y) > 0.3 && STICKY.has(mode)) { steered = true; bus.emit('act', { name: 'stick', device }); }
      if (set.autoSprint && device !== 'touch' && (x || y)) sprint = sprint > 0 ? 0 : 1;
      if (mode === 'kick' && x) { aim = clamp(aim + x * dt * 0.9, -1, 1); push({ kickAim: aim }); }
    }
    cmd.moveX = x; cmd.moveY = y; cmd.sprint = sprint; cmd.real = set.handling === 'real'; cmd.glass = device === 'touch';
    const f = charging === null ? null : charging === 'mouse' ? hand : pointers.get(charging); cmd.leadX = f?.lx || 0; cmd.leadY = f?.ly || 0;
    cmd.lookX = idle || !pad.on ? 0 : pad.rx; cmd.lookY = idle || !pad.on ? 0 : -pad.ry;

    // The tackle held down: he goes for the man by himself for as long as it is.
    cmd.chase = mode === 'def' && !idle && ([...pointers.values()].some((p) => p.el?.dataset.act === 'tackle' && t - p.at > HOLD_MS) || held.has(keys.tackle) || pad.on && !!was[PAD[pads.tackle]]);
    if (again) { if (mode !== 'def' || t > again.until) again = null; else if (!queue.length && !cmd.actions.length) push(again.name); }
    if (queue.length) { for (const q of queue) { cmd.actions.push(q.action); stamps.push(q.at); } queue.length = 0; }
    if (!cmd.actions.length) stamps.length = 0;
    // Nobody has run a tick for a while (a replay, a pause): what was pressed then does not count now.
    while (stamps.length > cmd.actions.length) stamps.shift();
    while (stamps.length && t - stamps[0] > KEEP * 1000) { stamps.shift(); cmd.actions.shift(); }
    return cmd;
  }
  const stamps = [];

  let felt = 0, until = 0; const PAUSE = 70;
  /** heavy, light: the two motors, 0..1, for so many ms, so many times. A new effect ends the one before it: a tick may not cut off a hit. */
  function rumble(heavy, light, ms, times = 1) {
    const s = heavy * 2 + light, t = now(); if (!set.haptics || s <= 0 || t < until && s < felt) return; felt = s; const over = until = t + times * (ms + PAUSE) - PAUSE;
    if (device === 'pad') {
      const go = () => { if (until !== over) return; const gp = [...navigator.getGamepads()].find((g) => g?.vibrationActuator); gp?.vibrationActuator.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: heavy, weakMagnitude: light })?.catch?.(() => {}); };
      go(); for (let i = 1; i < times; i++) setTimeout(go, i * (ms + PAUSE));
    } else if (device === 'touch') { const on = Math.round(Math.max(9, ms * Math.min(1, 0.2 + heavy))); navigator.vibrate?.(times > 1 ? Array.from({ length: 2 * times - 1 }, (_, i) => (i % 2 ? PAUSE : on)) : on); }
  }
  /** Something happened on the field: if it was the player's own man, he feels it. */
  function feel(e, sim, me) { const f = feelOf(e, sim, me, sim.settings.user); if (f) rumble(...f); }

  return {
    poll, feel,
    /** f(x, y) -> true: that place on the glass lies beyond the sideline. A tap there throws the ball away. */
    set outside(f) { out = f; },
    get lastDevice() { return device; },
    dispose() { release(); cancelAnimationFrame(raf); for (const f of offs) f(); offs.length = 0; },
  };
}
