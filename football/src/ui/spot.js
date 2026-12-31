// The very first times: two or three words on the spot where the thumb goes, gone for good the moment he has done it once.
// One at a time, and nothing stops for them. The game itself runs slower while he looks for the place (app.js, haste()).
import { node, refs, htmlCell, classCell, attrCell, moveCell, varCell, clamp } from './dom.js';
import { glyph, hint } from './prompts.js';
import { hits } from './places.js';

const keys = (env, ...ids) => ids.map((id) => glyph(id, 'keys', env.keys)).join('');
//   waits: it stands over a man who is open, and is not there before there is one; when nobody comes open for two and a half seconds, half open will do. It stays with him until he is covered, or until another one is freer
//   does: what he has to have done once   when: the moment   at: what the words stand over, in the lower middle if it is not there
//   lies: it slides into its place, and that is where the words go   rides: it moves, and the words with it   brief: seconds, then it leaves him alone until the next play   touch, pad, keys: the words
const SPOTS = [
  { id: 'call', does: 'call', when: (m, env) => env.sheetOpen && m.playSheet.side === 'O', at: '.pick.hl', lies: true, touch: () => 'Tap a play', pad: () => `${hint('X')}calls this one`, keys: () => 'Pick a play' },
  { id: 'snap', does: 'snap', when: (m, env) => m.mode === 'offPre' && !env.more, at: '.go.show, [data-layout=wide]:not([data-device=touch]) .legend.show, [data-act="snap"]', touch: () => 'Tap Snap', pad: () => `${hint('A')}starts the play`, keys: (env) => (env.mouse ? 'Click to snap' : `${keys(env, 'snap')}starts the play`) },
  { id: 'steer', does: 'stick', when: (m) => m.live && m.mode === 'run', at: '.stick, [data-layout=tall] .legend.show', brief: 2, touch: () => 'Steer him', pad: () => `${hint('LSTICK')}Steer him`, keys: (env) => `${keys(env, 'up', 'left', 'down', 'right')}or the mouse steers him` },
  { id: 'throw', does: 'chargeEnd', when: (m) => m.live && m.mode === 'pass' && !!m.passing, at: '.bd:not([hidden]), .mk:not([hidden]) .mk-hit', rides: true, waits: true, touch: () => 'Tap him to throw', pad: () => 'His button throws', keys: (env) => (env.mouse ? 'Click him to throw' : 'His key throws') },
];

export function createSpot(env, bus) {
  const el = node('<div class="here" aria-live="polite"><b data-ref="say"></b></div>'), r = refs(el), say = htmlCell(r.say), show = classCell(el, 'show'), teach = attrCell(env.root, 'data-teach'), move = moveCell(el), tip = varCell(el, '--tip'), aside = attrCell(el, 'data-aside');
  let on = null, age = 0, size = null, said = null, mark = null, whose = '', looked = 0;
  /** The man the first throw should go to. Without colours (the harder levels) the first one on the list. */
  const tone = (x) => x.closest('[data-open]')?.dataset.open || '';
  function free(at, dt) {
    looked += dt; const old = mark && mark.offsetParent && mark.dataset.look === whose ? mark : null, c = old && tone(old); if (c === 'yes' || c === '') return old; mark = null; let first = null, half = c === 'some' ? old : null, plain = true;
    for (const x of env.root.querySelectorAll(at)) { if (!x.offsetParent) continue; const c = tone(x); if (c) plain = false; if (c === 'yes' && !mark) mark = x; else if (c === 'some' && !half) half = x; if (x.dataset.read === '1') first = x; }
    if (!mark) mark = plain ? first : half === old || looked > 2.5 ? half : null; whose = mark?.dataset.look || ''; return mark;
  }
  /** Over its target, inside the picture, and its tip on it. Another man's badge up there (pins): then beside it, if there is room. */
  function place(a, pins) {
    const o = env.root.getBoundingClientRect(); size ||= el.getBoundingClientRect(); const I = env.inside, w = size.width, h = size.height;
    if (!a || !a.width) { aside(null); tip('50%'); move(o.width / 2 - w / 2, (env.layout.kind === 'wide' ? env.bugTop : o.height * 0.7) - h - 12); return; }
    const cx = a.left - o.left + a.width / 2, cy = a.top - o.top + a.height / 2, far = a.width / 2 + 14, lo = clamp(a.left - o.left, I.x0, I.x0 + env.layout.rem), hi = clamp(a.right - o.left, I.x1 - env.layout.rem, I.x1), x = clamp(cx - w / 2, lo, hi - w), y = Math.max(env.bugBottom + 8, a.top - o.top - h - (on.rides ? 8 : 12)), free = (x, y) => x >= I.x0 && x + w <= I.x1 && !pins.some((b) => (cx < b.x0 || cx > b.x1 || cy < b.y0 || cy > b.y1) && hits(x, y, w, h, b));
    const way = !on.rides || free(x, y) ? null : free(cx - far - w, cy - h / 2) ? 'l' : free(cx + far, cy - h / 2) ? 'r' : null; aside(way);
    if (way) move(way === 'l' ? cx - far - w : cx + far, cy - h / 2); else { move(x, y); tip(`${clamp(cx - x, 14, w - 14).toFixed(0)}px`); }
  }
  return {
    el, get on() { return !!on; },
    update(m, dt, hidden, pins) {
      if (!m.live) { said = mark = null; looked = 0; } else if (on?.brief && age > on.brief) said = on;
      let s = hidden || m.school || m.settings?.hints === 'off' || m.userTeam === null ? null : SPOTS.find((x) => x !== said && !env.learned.count(x.does) && x.when(m, env)) || null; if (s?.waits && !free(s.at, dt)) s = null;
      if (s !== on) { on = s; age = 0; size = null; show(!!s); teach(s ? s.id : null); bus.emit('teach', { id: s ? s.id : '' }); if (s) say(s[env.device](env)); }
      if (!on) return; const was = age; age += dt; // what it stands over slides into place for a moment: look again, then never more. A man keeps moving
      if (on.rides || !was || was < 0.3 && age >= 0.3 || was < 0.7 && age >= 0.7) { let t = on.waits ? mark : null; if (!t) for (const x of env.root.querySelectorAll(on.at)) if (!t && x.offsetParent) t = x.closest('.mk-in') || x; const b = t && on.lies && env.places.measure(t); place(b ? new DOMRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0) : t ? t.getBoundingClientRect() : null, pins); }
    },
  };
}
