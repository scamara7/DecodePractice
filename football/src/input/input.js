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
// Mouse: enough for the whole game, and at home beside W A S D. A man or his badge takes a click as he takes a finger. With the
// ball he runs to the pointer for as long as the button is down (without it, too, for somebody who never touches the keys); a short
// click is the move for the side the pointer is on, the right button goes through the man. On defense he goes where the button is
// held, and on the man with the ball that means after him; a click on a mate takes that one over, the right button is the big hit.
//
// Passing, the standard way: a finger on a man's badge (src/ui/badges.js) throws to him. A tap leaves the speed to the passer,
// held longer the ball comes harder, and pulled aside before it lifts the finger says where in front of him. "Pro passing" is
// the other way: look at a man, wind up on one button, let go.

import { PAD, awake, controlFor, grip, loadKeys, loadPads, plugged, printed } from './bindings.js';
import { loadSettings } from '../config.js';
import { feelOf, TICK } from './feel.js';

const DEAD = 0.16;               // of a stick's travel; a pad's own is a setting, for no two are worn alike
const ALL_THE_WAY = 0.92;        // of that same stick, dead zone taken out: from here on he runs as fast as he can
const THUMB = [0.07, 0.70];      // the drawn stick: it stands where the thumb came down, so nothing has to be hidden, and two thirds of the way is all he has
const KEEP = 0.25;               // seconds an action waits for a tick before it is too late to mean anything
const TAP_MS = 280, HOLD_MS = 150, SLOW_MS = 230, TWICE_MS = 250, STILL = 0.75; // a finger that rests holds the arm out from HOLD_MS on, but one that is gone again before SLOW_MS was only a slow tap; a second tap comes that soon after the first, or it is another one; rem a finger may wander and still be still
const ROUND = 2.8;                                                                // radians a thumb has turned on its way: no swipe bends that much, so it is a spin
const REACH = { tackle: 320, hitstick: 320, dive: 320, strip: 320 }; // ms a defender goes on wanting it: asked for a step too early he does it as soon as he gets there
const SETTLE = { offPre: 350, pass: 0 };   // ms after a moment begins in which its buttons do not count yet: that tap was meant for what was there before
const AGAIN = 500;               // ms after the snap in which the same button, or a tap on the same spot, is only the second half of the press that snapped the ball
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
const CLICK = { mesh: 'keep', def: 'tackle', airO: 'catchSecure', airD: 'pick', kick: 'kick' }, RIGHT = { run: 'lower', def: 'hitstick', airO: 'catchHigh', airD: 'swat', field: 'fairCatch' }; // the buttons of a mouse
const LEADS = new Set(['pass', 'run', 'def', 'defPre', 'field']);          // the moments in which he goes where the button is held down (under a ball in the air he finds the way himself)
const HABIT = 60000, SHORT = 220;                                          // ms: so long after the last direction key the pointer alone does not steer; up to here a press was a click
const MENU_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyQ: 'tabL', KeyE: 'tabR',
};
const MENU_DIGITS = { Digit1: 'X', Digit2: 'A', Digit3: 'B', Digit4: 'Y', Digit5: 'LT', Digit6: 'RT', KeyT: 'BACK' }; // the four thumb buttons of a pad, from left to right, for whatever shows them
const MENU_PAD = { A: 'ok', B: 'back', START: 'back', LB: 'tabL', RB: 'tabR', X: '', Y: '', BACK: '', LT: '', RT: '' };
const SONY = /054c|playstation|dualshock|dualsense|^wireless controller/i; // (Sony's own call themselves nothing but "Wireless Controller", one from Microsoft "Xbox Wireless Controller")
const NINTENDO = /057e|nintendo|joy-?con|^pro controller/i;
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
  let steered = false, again = null, keyed = -1e9, clicks = false; // when a direction key was last touched; whether the last thing he asked for came from the mouse
  const held = new Set(), pointers = new Map(), queue = [], v3 = [0, 0, 0];
  const cmd = { team: null, moveX: 0, moveY: 0, sprint: 0, lookX: 0, lookY: 0, leadX: 0, leadY: 0, camYaw: 0, real: false, glass: false, easy: false, chase: false, actions: [] };

  const offs = [], listen = (t, name, fn, o) => { t.addEventListener(name, fn, o); offs.push(() => t.removeEventListener(name, fn, o)); };
  const moment = () => (mode === 'air' ? `air${side}` : mode);
  const now = () => performance.now();

  function setDevice(kind, b = brand) {
    if (kind === device && b === brand) return;
    device = kind; brand = b;
    bus.emit('device', { kind, brand });
  }

  /** Keys and mouse are one device with two hands: the words on the screen name the one that was used last beside the other. */
  function byHand(mouse) { if (mouse !== clicks) { clicks = mouse; bus.emit('hand', { mouse }); } }

  // ---------------------------------------------------------------- actions
  /** What he pressed last, and what had been pressed when the ball was snapped: people press twice when nothing seems to happen, and a double click is a habit. Neither may throw the ball. */
  const press = { by: '', x: 0, y: 0 }, snap = { by: '', x: 0, y: 0, at: -1e9 };
  function twice(by, x = 0, y = 0) { if (now() - snap.at < AGAIN && by === snap.by && Math.hypot(x - snap.x, y - snap.y) < 3.2 * remPx()) return true; press.by = by; press.x = x; press.y = y; return false; }
  /**
   * What the menu is that has the buttons: 'rest' something is only shown to him, 'cards' he is to call a play. And whether he presses on until
   * something happens, the same button three times a second: the card that comes up under his thumb meanwhile is not what he means, nor the snap
   * after it. It counts again once they have been there for a moment and he has held still for one. Every other button counts at once.
   */
  let shown = ''; const run = { by: '', last: 0, at: 0 };
  function headlong(by) {
    const t = now(), gap = t - run.last; if (shown === 'rest') { run.by = by; run.last = t; return false; } if (run.by !== by) { if (shown) run.by = ''; return false; }
    const seen = t - run.at; run.last = t; if (seen > 700 && gap > 480) { run.by = ''; return false; } return seen < 1100;
  }
  function push(action) { queue.push({ action, at: now() }); }
  function act(name, id) {
    if (name === 'kick') push(uiRoot.querySelector('[data-kick]')?.dataset.kick === 'accuracy' ? 'kickSwing' : 'kickPower');
    else push(id === undefined ? name : { [name]: id }); name = PLAIN[name] || name;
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
    if (c.id === 'snap' && headlong(who)) return;
    if (c.start) charge(true, who); else if (c.man) { const r = receivers().find((q) => q.man === c.man); if (r) charge(true, who, r.id); } else if (c.action) act(c.action); else if (c.ui) bus.emit('ui', { name: c.ui }); else if (c.bus) bus.emit(c.bus);
  }

  /** Let go of everything: the window lost focus, a menu opened, or a call came in. */
  function release() {
    held.clear(); uncharge();
    for (const p of [...pointers.values()]) drop(p);
    pointers.clear(); mouse.does = '';
  }

  // ---------------------------------------------------------------- keyboard
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
  listen(window, 'keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey) return;
    if (menu) {
      const dir = MENU_KEYS[e.code], btn = MENU_DIGITS[e.code] || (shown === 'rest' && !dir && /^Key/.test(e.code) ? 'ANY' : ''); // (while something is only shown every letter goes on: he may have his hand on any of them)
      if (!dir && !btn) return;
      e.preventDefault();
      if (e.repeat && (btn || dir === 'ok' || dir === 'back')) return; if (shown && (btn || dir === 'ok') && headlong(`key:${e.code}`)) return;
      setDevice('keys'); byHand(false); bus.emit('nav', btn ? { dir: '', btn } : { dir });
      return;
    }
    const c = controlFor(keys, e.code, mode, side);
    if (c || ARROWS[e.code]) e.preventDefault(); // no scrolling, no quick find
    const goes = ARROWS[e.code] || c?.group === 'move'; if (held.has(e.code) || e.repeat && !goes) return; // (a direction he has held since before the cards or a pause counts again, a move does not)
    held.add(e.code);
    if (c || goes) setDevice('keys'); if (goes && c?.id !== 'sprint') keyed = now();
    if (c && c.group !== 'move') { byHand(false); if (!twice(`key:${e.code}`)) control(c, `key:${e.code}`); }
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
  function nearMan(x, y, reach = 3.4) {
    const rem = remPx();
    let best = null, cost = reach * rem;
    for (const r of receivers()) { const dy = y - r.y, d = Math.hypot(x - r.x, dy > 0 ? Math.max(0, dy - 2.4 * rem) : dy); if (d < cost) { cost = d; best = r; } }
    return best;
  }
  /**
   * Whom does a finger or a mouse mean while they all run? It set out for a place where a button was a quarter of a second ago, and the
   * app knows the way of each of them (src/ui/places.js). mk: the button that lies there now. -> his id, or null
   */
  function meant(x, y, mk) {
    const rem = remPx(), b = uiRoot.getBoundingClientRect(); return field?.man?.(x - b.left, y - b.top, 3.4 * rem, 2.4 * rem) ?? (mk ? +mk.dataset.look : nearMan(x, y)?.id ?? null);
  }
  function lookAt(x, y) {
    if (!AIMS.has(mode) && mode !== 'offPre' || AIMS.has(mode) && simple()) return false;
    const id = AIMS.has(mode) ? meant(x, y) : nearMan(x, y)?.id ?? null; if (id !== null) act('look', id);
    return id !== null;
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
  function aimAt(p, id) { p.kind = 'throw'; p.el = uiRoot.querySelector(`[data-look="${id}"]`); p.lx = p.ly = 0; p.el?.classList.add('down'); charge(true, p.id, id); }
  /** How far the finger has pulled his badge, -1..1 each way, as the picture lies. The first bit of it is a finger that is not quite still. */
  function pull(p, dx, dy, m) { const r = remPx(), k = clamp((m - 0.7 * r) / (1.9 * r), 0, 1) / (m || 1); p.lx = dx * k; p.ly = -dy * k; }

  /**
   * One finger's way over the open half of the screen while he runs. Straight: the move that way, as soon as it is clear which.
   * Round and round: a spin. (A way that bends from the start is not called a swipe before it is known which of the two it is. A wide
   * circle looks straight for a while: then the move has begun, and he turns out of it when the thumb goes on round: src/sim/user.js.)
   */
  function trace(p, x, y) {
    const dx = x - p.tx, dy = y - p.ty, l = Math.hypot(dx, dy); if (l < 0.22 * remPx()) return; p.tx = x; p.ty = y; const h = Math.atan2(dy, dx);
    if (p.h !== undefined) { const d = Math.atan2(Math.sin(h - p.h), Math.cos(h - p.h)); p.turn += d; } p.h = h;
  }
  function swipe(p, dx, dy, m) {
    if (Math.abs(p.turn) > ROUND) { p.done = true; p.arm = 0; act('spin'); return; }
    if (p.done || m < p.flick || Math.abs(p.turn) > 0.55 && now() - p.at < 260) return;
    const name = p.map[flickDir(dx, dy)]; if (name) { p.done = p.bends = true; p.arm = 0; act(name); }
  }
  /** A tap: he makes the best move there is, at once. */
  function tap(p) { tapped.at = now(); tapped.x = p.x; tapped.y = p.y; act('skill'); }

  /** From here on it counts as if it had come down where it is now. */
  function rebase(p) { p.x0 = p.tx = p.x; p.y0 = p.ty = p.y; p.turn = 0; p.h = undefined; }

  const finger = (e, rem = remPx(), x = e.clientX, y = e.clientY) => ({ id: e.pointerId, x0: x, y0: y, x, y, tx: x, ty: y, turn: 0, at: now(), el: null, kind: 'swipe', done: false, bends: false, arm: 0, R: 3.1 * rem, flick: 1.2 * rem, full: false });
  /** A thumb that stayed on the glass under the cards or a pause is still his: it steers again as soon as it moves. */
  function rests(e) {
    if (!e.buttons || menu || !STICKY.has(mode) || seconds.has(e.pointerId) || (e.clientX < innerWidth / 2) === set.leftHanded || [...pointers.values()].some((q) => q.kind === 'stick')) return null;
    const p = finger(e); p.kind = 'stick'; p.shy = true; pointers.set(p.id, p); return p;
  }
  listen(document, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') { mouseDown(e); return; }
    setDevice('touch');
    const t = e.target;
    if (menu || !(t === canvas || uiRoot.contains(t) || t === document.body || t === document.documentElement)) return;
    const echo = twice('touch', e.clientX, e.clientY), b = echo ? null : t.closest('[data-act], [data-hold]'), mk = echo ? null : t.closest('[data-look]');
    if (!b && !mk && !echo && t.closest(BLOCKS)) return;
    const rem = remPx(), x = e.clientX, y = e.clientY, p = finger(e);
    // Everything after this comes to the root, which stays put when the buttons are swapped under the thumb.
    try { uiRoot.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ }
    if (b) {
      p.kind = 'button'; p.el = b; b.classList.add('down'); p.flick = 1.6 * rem;
      const d = b.dataset;
      p.map = { up: d.up, down: d.down, left: d.left, right: d.right };
      if (now() - modeAt < (SETTLE[mode] || 0)) p.done = true;
      else if (d.hold === 'charge') { p.hold = true; p.early = now() - modeAt < 450; charge(true, p.id); } else if (!(d.up || d.down || d.left || d.right)) { act(d.act); p.done = true; } else p.act = d.act;
    } else {
      const left = (x < innerWidth / 2) !== set.leftHanded, free = ![...pointers.values()].some((q) => q.kind === 'stick'), high = y < innerHeight * (innerHeight > innerWidth ? 0.6 : 0.42), aims = AIMS.has(mode) && simple() && !echo;
      // A finger on a man, or close to him up there where no stick is wanted, throws to him.
      const to = aims && (mk || high || !left) ? meant(x, y, mk) : null;
      if (to !== null) aimAt(p, to);
      // A finger high up on the left half, or on a man, may only want to point at him: the stick comes to it when it moves.
      else if (left && free && STICKY.has(mode)) { p.kind = 'stick'; p.shy = !!mk || high; if (!p.shy) drawStick(p); } else if (mk) { act('look', +mk.dataset.look); p.done = true; } else {
        p.map = aims || echo ? {} : SWIPES[moment()] || {}; if (echo) p.done = true;
        if (mode === 'run' && p.at - tapped.at < TWICE_MS && Math.hypot(x - tapped.x, y - tapped.y) < 3.4 * rem) { p.done = true; act('spin'); } tapped.at = -1e9;
      }
    }
    pointers.set(p.id, p);
  });
  const tapped = { at: -1e9, x: 0, y: 0 };                        // the last tap: with a second one he spins out of the move he has begun

  listen(window, 'pointermove', (e) => {
    if (e.pointerType === 'mouse') { mouseMove(e); return; }
    const p = pointers.get(e.pointerId) || rests(e);
    if (!p) return;
    if (p.kind === 'swipe' && (!p.done || p.bends) && mode === 'run') for (const q of e.getCoalescedEvents?.() || []) trace(p, q.clientX, q.clientY);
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
    } else if (p.kind === 'swipe' && mode === 'run') { if (!p.done || p.bends) { trace(p, p.x, p.y); const was = p.done; swipe(p, dx, dy, m); if (was && Math.abs(p.turn) > ROUND) p.bends = false; } } else if (!p.done && m > p.flick) {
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
    if (e.pointerType === 'mouse') { mouseUp(e, cancelled); return; }
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const offered = p.offer, far = Math.hypot(p.x - p.x0, p.y - p.y0), still = far < STILL * remPx(), quick = now() - p.at < TAP_MS && still;
    drop(p);
    if (cancelled) { if (p.hold || p.kind === 'throw') uncharge(); return; }
    if (offered) act(offered);
    else if (p.kind === 'throw') charge(false, p.id, p);
    else if (p.hold) { if (p.early && now() - p.at < 110) uncharge(); else charge(false, p.id); } // the second half of a double tap on Snap is not a throw
    else if (p.act && !p.done) act(p.act);
    else if (p.done || p.kind === 'button') return;
    else if (p.told) { if (quick && now() - p.at < SLOW_MS) tap(p); } // the arm had come out already, and he puts it to better use
    else if (!quick) { if (p.kind === 'swipe' && mode === 'run' && !still) { const name = p.map[flickDir(p.x - p.x0, p.y - p.y0)]; if (name) act(name); } } // however short it was: a flick of the thumb is a swipe
    else if (!lookAt(p.x, p.y) && p.kind === 'swipe') { if (mode === 'run') tap(p); else if (AIMS.has(mode) && simple() && field?.beyond(p.x, p.y)) act('throwAway'); }
  }
  let field = null;                                               // what a place on the glass is on the field (src/app/hud.js: beyond, toward, under) and whose button has been there (man), given by the app, which knows the lens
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
  // does: what the button that is down is doing, 'run' (he comes to it), 'hunt' (he goes for the ball). lx, ly: how far a badge is pulled. trail: how far it has moved since this moment began
  const mouse = { x: 0, y: 0, x0: 0, y0: 0, lx: 0, ly: 0, at: 0, trail: 0, does: '', click: false }, way = { x: 0, y: 0, far: 0, right: 0 };
  const byKeys = () => now() - keyed < HABIT, seen = () => field?.toward(mouse.x, mouse.y, way) || null;
  /** The pointer alone leads a runner who has never been led by keys: once it has been moved on purpose, and never back to where the hand came from. */
  const leads = () => mode === 'run' && mouse.trail > 24 && !byKeys() && !!seen() && way.far > 1.5 && way.y > 0.05;
  /** The move for the side of his way the pointer is on (true: as he runs, not as the picture lies). A hand that steers with the keys has the pointer anywhere: then the best one. */
  function sidestep() { const w = byKeys() ? null : seen(); if (!w || Math.abs(w.right) < 0.38) act('skill'); else act(w.right < 0 ? 'jukeL' : 'jukeR', true); }
  function mouseDown(e) {
    if (e.button !== 0 && e.button !== 2 || !(e.target === canvas || uiRoot.contains(e.target) || e.target === document.body)) return;
    setDevice('keys'); byHand(true); const b = e.target.closest('[data-act]'), mk = e.target.closest('[data-look]'), M = moment(), x = e.clientX, y = e.clientY;
    if (menu || !b && !mk && e.target.closest(BLOCKS) || twice('mouse', x, y)) return;
    if (e.button === 2) { if (RIGHT[M]) act(RIGHT[M]); return; } if (b) { act(b.dataset.act); return; }
    mouse.x = mouse.x0 = x; mouse.y = mouse.y0 = y; mouse.lx = mouse.ly = 0; mouse.at = now(); mouse.does = ''; mouse.click = false;
    if (AIMS.has(mode)) {
      if (!simple()) { if (mk) act('look', +mk.dataset.look); charge(true, 'mouse'); return; }
      const id = meant(x, y, mk); if (id !== null) { charge(true, 'mouse', id); return; } if (field?.beyond(x, y)) { act('throwAway'); return; }
    } else if (M === 'offPre') { // on a man or his badge: his route; beside everything: the snap, or away with the list that lies open
      const id = mk ? +mk.dataset.look : nearMan(x, y, 2.1)?.id; if (now() - modeAt > SETTLE.offPre) { if (id !== undefined) act('look', id); else bus.emit('ui', { name: 'grass' }); } return;
    } else if (mk) { act('look', +mk.dataset.look); return; }
    if (M === 'def' || M === 'defPre') { const who = field?.under(x, y); if (who === 'ball') { if (M === 'def') mouse.does = 'hunt'; } else if (who !== null && who !== undefined) { act('take', who); return; } }
    if (M === 'run') { if (byKeys() || leads()) { sidestep(); return; } mouse.click = true; } // whoever is on his way there already need not wait for the button to come up
    if (!mouse.does && LEADS.has(mode)) mouse.does = 'run';
    if (CLICK[M]) act(CLICK[M]);
  }
  function mouseUp(e, cancelled) {
    if (!cancelled && e.button !== 0) return;
    if (charging === 'mouse') { if (cancelled) uncharge(); else charge(false, 'mouse', mouse); }
    if (mouse.click && !cancelled && mode === 'run' && now() - mouse.at < SHORT && Math.hypot(e.clientX - mouse.x0, e.clientY - mouse.y0) < 0.75 * remPx()) sidestep();
    mouse.does = ''; mouse.click = false;
  }
  let over = null;
  function mouseMove(e) {
    if (e.button === 2 && e.buttons & 2) { mouseDown(e); return; }             // the second button while the first is down: browsers call that a movement
    if (e.button === 0 && !(e.buttons & 1)) { mouseUp(e, false); return; }
    mouse.trail += Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y); mouse.x = e.clientX; mouse.y = e.clientY;
    if (charging === 'mouse' && simple()) { const dx = mouse.x - mouse.x0, dy = mouse.y - mouse.y0; pull(mouse, dx, dy, Math.hypot(dx, dy)); return; }
    if (mode === 'kick' && !menu) { aim = clamp((mouse.x / innerWidth - 0.5) / 0.3, -1, 1); push({ kickAim: aim }); }
    const mk = !menu && mode === 'pass' && charging === null && !simple() ? e.target.closest?.('[data-look]') : null, id = mk ? +mk.dataset.look : null;
    if (id !== over) { over = id; if (id !== null && device === 'keys') act('look', id); }
  }

  // ---------------------------------------------------------------- gamepad
  const was = new Uint8Array(20), low = new Int32Array(8), pad = { on: false, brand: '', lx: 0, ly: 0, rx: 0, ry: 0, rt: 0, sprint: 0 };
  let armed = true, navDir = '', navAt = 0, raf = 0, spoke = 0, sway = NaN; grip.at = -1; // spoke: when he last did something with it, sway: how its sticks lay then

  /**
   * The pad in his hands. Whichever has a button pressed takes over from one that lies still (one controller can be listed twice, by itself
   * and by a helper program: then both speak, and the first goes on). After one has fallen out (at: -2) only a press or a plug brings another:
   * computers list things as controllers that nobody ever holds.
   */
  function inHand() {
    const all = plugged(); let first = -1, mine = null, other = -1;
    for (let i = 0; i < Math.min(8, all.length); i++) {
      const g = all[i]; if (!g || !g.connected || g.buttons.length < 10) { low[i] = 0; continue; }
      let m = 0; for (let b = 0; b < Math.min(17, g.buttons.length); b++) if (g.buttons[b].pressed || g.buttons[b].value > 0.45) m |= 1 << b;
      if (i === grip.at) { mine = g; const at = (g.axes[0] || 0) + 2 * (g.axes[1] || 0) + 4 * (g.axes[2] || 0) + 8 * (g.axes[3] || 0); if (m || Math.abs(at - sway) > 0.02) spoke = now(); sway = at; }
      else if (m & ~low[i]) other = i; else if (first < 0) first = i;
      low[i] = m;
    }
    if (mine && (other < 0 || now() - spoke < 400)) return mine;
    spoke = other < 0 ? -1e9 : now(); if (other < 0 && grip.at === -1) other = first; if (other < 0) return null;
    grip.at = other; sway = NaN; was.fill(0); return all[other];
  }

  function scanPad() {
    const gp = inHand();
    if (!gp) { if (pad.on) { const mine = device === 'pad'; pad.on = false; grip.at = -2; pad.lx = pad.ly = pad.rx = pad.ry = pad.sprint = 0; was.fill(0); if (mine) { uncharge(); setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'); } bus.emit('pad', { on: false, mine }); } return; }
    pad.brand = SONY.test(gp.id) ? 'ps' : NINTENDO.test(gp.id) ? 'nin' : 'xbox'; if (!pad.on) { pad.on = true; bus.emit('pad', { on: true, brand: pad.brand }); }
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
      for (const btn in MENU_PAD) if (pressed(btn)) { if (shown && MENU_PAD[btn] !== 'back' && headlong(`pad:${PAD[btn]}`)) break; bus.emit('nav', { dir: MENU_PAD[btn], btn }); break; }
      armed = false;
      return;
    }
    navDir = '';
    for (const c of awake(mode, side)) { const b = pads[c.id]; if (PAD[b] !== undefined && c.id !== 'sprint' && !(c.start && simple()) && pressed(b) && !twice(`pad:${PAD[b]}`)) control(c, `pad:${PAD[b]}`); }
    // The right trigger sprints. With "Pro passing" it throws from the pocket.
    pad.sprint = AIMS.has(mode) && !simple() ? 0 : pad.rt;
    if (looked < 0.35) armed = true;
    else if (armed && looked > 0.7) {
      armed = false;
      if (AIMS.has(mode) || mode === 'offPre') { const m = Math.hypot(pad.rx, pad.ry); lookToward(pad.rx / m, pad.ry / m); } else { const name = FLICKS[moment()]?.[flickDir(pad.rx, pad.ry)]; if (name) act(name); }
    }
  }
  // Menus need the pad when nobody is polling: it is read once a frame for as long as one is plugged in.
  const spin = () => { scanPad(); raf = pad.on || plugged().some(Boolean) ? requestAnimationFrame(spin) : 0; };
  const wake = () => { if (!raf) raf = requestAnimationFrame(spin); };
  listen(window, 'gamepadconnected', (e) => { if (grip.at === -2) grip.at = e.gamepad?.index ?? -1; wake(); }); listen(window, 'gamepaddisconnected', scanPad);
  if (plugged().some(Boolean)) wake();

  // ---------------------------------------------------------------- the rest of the world
  // The keys go somewhere else (a click beside the page, another window): the play waits for him, as it does for a pad that fell out.
  listen(window, 'blur', () => { const waits = device === 'keys' && !menu && STICKY.has(mode); release(); if (waits) bus.emit('pause'); });
  listen(document, 'visibilitychange', () => { if (document.hidden) release(); });
  listen(window, 'pagehide', release);
  offs.push(
    bus.on('menu', ({ open, what = '' }) => { if (what !== shown) { if (what === 'rest') run.by = ''; shown = what; run.at = now(); } if (open !== menu) { menu = open; release(); queue.length = 0; cmd.actions.length = 0; } }),
    bus.on('act', ({ name }) => { if (name === 'snap') { snap.by = press.by; snap.x = press.x; snap.y = press.y; snap.at = now(); } }), // (a click beside everything snaps too: src/ui/ui.js)
    bus.on('keymap', (k) => { keys = { ...keys, ...k }; }), bus.on('padmap', (k) => { pads = { ...pads, ...k }; }),
    bus.on('setting', ({ key, value }) => { if (key in set) set[key] = value; }),
  );
  setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');
  printed.then((other) => { if (other) bus.emit('keymap', {}); }); // other letters on his keys: the caps on the screen are drawn again

  function poll(m) {
    const t = now(), dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    last = t;
    if (m !== mode && m !== 'menu') {
      mode = m; modeAt = t; steered = false; mouse.trail = 0;
      if (m === 'defPre' || m === 'def') side = 'D'; else if (m === 'offPre' || m === 'pass' || m === 'mesh' || m === 'rpo') side = 'O';
      if (!AIMS.has(m)) uncharge();
      if (m === 'kick') aim = 0;
      // A thumb that was already swiping keeps its finger but answers to the new moment.
      for (const p of pointers.values()) if (p.kind === 'swipe') { p.map = SWIPES[moment()] || {}; if (!p.done) { p.at = t; p.arm = 0; p.told = false; rebase(p); } p.bends = false; }
    }
    if (pad.on) scanPad();
    const idle = menu || m === 'menu' || m === 'watch' || m === 'playcall';

    let x = 0, y = 0, sprint = 0;
    if (!idle) {
      x = (down('right') ? 1 : 0) - (down('left') ? 1 : 0); y = (down('up') ? 1 : 0) - (down('down') ? 1 : 0);
      const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
      if (held.has(keys.sprint) || n && !AIMS.has(mode)) sprint = 1;                    // a key is all the way, and with no finger to spare for speed he runs: only a passer keeps his feet unless he is told
      if (!n && device === 'keys' && (mouse.does === 'run' && seen() && way.far > 0.8 || leads())) { x = way.x; y = way.y; if (!AIMS.has(mode) || way.far > 5) sprint = 1; }
      if (pad.on && Math.hypot(pad.lx, pad.ly) > Math.hypot(x, y)) { x = pad.lx; y = -pad.ly; if (Math.hypot(x, y) > ALL_THE_WAY && !AIMS.has(mode)) sprint = 1; } // whoever pushes the stick to its edge wants to run; the trigger does it too, for hands that are used to holding it
      sprint = Math.max(sprint, pad.on ? pad.sprint : 0);
      for (const p of pointers.values()) {
        if (p.kind === 'stick') { shape((p.x - p.x0) / p.R, (p.y - p.y0) / p.R, v3, ...THUMB); x = v3[0]; y = -v3[1]; if (p.full || !AIMS.has(mode)) sprint = 1; } // a thumb has nothing free to hold for speed: he always runs as fast as it pushes
        // A button that can be flicked waits a moment for the flick. Held still, it means the plain action.
        else if (p.act && !p.done && t - p.at > HOLD_MS) { p.done = true; act(p.act); }
        // A thumb that rests on the open half holds the arm out, for as long as it rests. From there it can still swipe.
        else if (p.kind === 'swipe' && mode === 'run' && (p.arm ? t > p.arm : !p.done && t - p.at > HOLD_MS && Math.hypot(p.x - p.x0, p.y - p.y0) < STILL * remPx())) { p.arm = t + 420; rebase(p); if (p.told) push('stiffarm'); else { p.told = true; act('stiffarm'); } }
      }
      if (!steered && Math.hypot(x, y) > 0.3 && STICKY.has(mode)) { steered = true; bus.emit('act', { name: 'stick', device }); }
      if (mode === 'kick' && x) { aim = clamp(aim + x * dt * 0.9, -1, 1); push({ kickAim: aim }); }
    }
    cmd.moveX = x; cmd.moveY = y; cmd.sprint = sprint; cmd.real = set.handling === 'real'; cmd.glass = device !== 'pad'; cmd.easy = simple();
    const f = charging === null ? null : charging === 'mouse' ? mouse : pointers.get(charging); cmd.leadX = f?.lx || 0; cmd.leadY = f?.ly || 0;
    cmd.lookX = idle || !pad.on ? 0 : pad.rx; cmd.lookY = idle || !pad.on ? 0 : -pad.ry;

    // The tackle held down: he goes for the man by himself for as long as it is.
    cmd.chase = mode === 'def' && !idle && (mouse.does === 'hunt' || [...pointers.values()].some((p) => p.el?.dataset.act === 'tackle' && t - p.at > HOLD_MS) || held.has(keys.tackle) || pad.on && !!was[PAD[pads.tackle]]);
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
      const go = () => { if (until !== over) return; const gp = plugged()[grip.at]; gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: heavy, weakMagnitude: light })?.catch?.(() => {}); };
      go(); for (let i = 1; i < times; i++) setTimeout(go, i * (ms + PAUSE));
    } else if (device === 'touch') { const on = Math.round(Math.max(9, ms * Math.min(1, 0.2 + heavy))); navigator.vibrate?.(times > 1 ? Array.from({ length: 2 * times - 1 }, (_, i) => (i % 2 ? PAUSE : on)) : on); }
  }
  /** Something happened on the field: if it was the player's own man, he feels it. */
  function feel(e, sim, me) { const f = feelOf(e, sim, me, sim.settings.user); if (f) rumble(...f); }

  return {
    poll, feel,
    set field(f) { field = f; },
    get lastDevice() { return device; },
    dispose() { release(); cancelAnimationFrame(raf); for (const f of offs) f(); offs.length = 0; },
  };
}
