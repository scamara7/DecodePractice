// The very first times: two or three words on the spot where the thumb goes, gone for good the moment he has done it once.
// One at a time, and nothing stops for them. The game itself runs slower while he looks for the place (app.js, haste()).
import { node, refs, htmlCell, classCell, attrCell, moveCell, clamp } from './dom.js';
import { glyph, hint } from './prompts.js';

const keys = (env, ...ids) => ids.map((id) => glyph(id, 'keys', env.keys)).join('');
//   does: what he has to have done once   when: the moment   at: what the words stand over, in the lower middle if it is not there
//   rides: it moves, and the words with it   brief: seconds, then it leaves him alone until the next play   touch, pad, keys: the words
const SPOTS = [
  { id: 'call', does: 'call', when: (m, env) => env.sheetOpen && m.playSheet.side === 'O', at: '.pick.hl', touch: () => 'Tap a play', pad: () => `${hint('X')}calls this one`, keys: () => 'Pick a play' },
  { id: 'snap', does: 'snap', when: (m, env) => m.mode === 'offPre' && !env.more, at: '.go.show, [data-act="snap"]', touch: () => 'Tap Snap', pad: () => `${hint('A')}starts the play`, keys: (env) => (env.mouse ? 'Click to snap' : `${keys(env, 'snap')}starts the play`) },
  { id: 'steer', does: 'stick', when: (m) => m.live && m.mode === 'run', at: '.stick, [data-layout=tall] .legend.show', brief: 2, touch: () => 'Steer him', pad: () => `${hint('LSTICK')}Steer him`, keys: (env) => `${keys(env, 'up', 'left', 'down', 'right')}or the mouse steers him` },
  { id: 'throw', does: 'chargeEnd', when: (m) => m.live && m.mode === 'pass' && !!m.passing, at: '.bd[data-read="1"]', rides: true, touch: () => 'Tap him to throw', pad: () => 'His button throws', keys: (env) => (env.mouse ? 'Click him to throw' : 'His key throws') },
];

export function createSpot(env, bus) {
  const el = node('<div class="spot" aria-live="polite"><b data-ref="say"></b></div>'), r = refs(el), say = htmlCell(r.say), show = classCell(el, 'show'), teach = attrCell(env.root, 'data-teach'), move = moveCell(el);
  let on = null, age = 0, size = null, said = null;
  /** Over its target, inside the picture. */
  function place(a) {
    const o = env.root.getBoundingClientRect(); size ||= el.getBoundingClientRect(); const I = env.inside, w = size.width, h = size.height;
    if (a && a.width) move(clamp(a.left - o.left + a.width / 2 - w / 2, I.x0, I.x1 - w), Math.max(env.bugBottom + 8, a.top - o.top - h - (on.rides ? 8 : 12))); else move(o.width / 2 - w / 2, (env.layout.kind === 'wide' ? env.bugTop : o.height * 0.7) - h - 12);
  }
  return {
    el, get on() { return !!on; },
    update(m, dt, hidden) {
      if (!m.live) said = null; else if (on?.brief && age > on.brief) said = on;
      const s = hidden || m.school || m.settings?.hints === 'off' || m.userTeam === null ? null : SPOTS.find((x) => x !== said && !env.learned.count(x.does) && x.when(m, env)) || null;
      if (s !== on) { on = s; age = 0; size = null; show(!!s); teach(s ? s.id : null); bus.emit('teach', { id: s ? s.id : '' }); if (s) say(s[env.device](env)); }
      if (!on) return; const was = age; age += dt; // what it stands over slides into place for a moment: look again, then never more. A man keeps moving
      if (on.rides || !was || was < 0.3 && age >= 0.3 || was < 0.7 && age >= 0.7) { let t = null; for (const x of env.root.querySelectorAll(on.at)) if (!t && x.offsetParent) t = x; place(t ? t.getBoundingClientRect() : null); }
    },
  };
}
