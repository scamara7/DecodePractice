// The first times: two or three words on the very spot where the thumb goes, and gone the moment he does it. Nothing stops for them,
// only the game runs slower while he has never steered a man before (haste() in src/app/app.js).
import { node, refs, htmlCell, classCell, attrCell, moveCell, clamp } from './dom.js';
import { glyph, hint } from './prompts.js';

const STICK = { pad: () => hint('LSTICK'), keys: (env) => ['up', 'left', 'down', 'right'].map((k) => glyph(k, 'keys', env.keys)).join('') };
//   when: the moment   at: what it points at   knows: he has done it that often, so there is nothing to tell   say: the words for this device
const SPOTS = [
  { id: 'call', knows: ['call', 1], at: '.sheet .pick.hl', when: (m, env) => env.sheetOpen && m.playSheet.side === 'O', say: (env) => (env.device === 'touch' ? 'Tap a play' : 'Pick a play') },
  { id: 'snap', knows: ['snap', 2], at: '.go', when: (m, env) => env.snapAt, say: () => 'Now start it' },
  { id: 'steer', knows: ['stick', 2], at: '.stick', when: (m) => m.live && m.mode === 'run', say: (env) => `${STICK[env.device]?.(env) || ''}Steer` },
];

export function createSpot(env) {
  const el = node('<div class="spot" aria-live="polite"><b data-ref="say"></b></div>'), r = refs(el), say = htmlCell(r.say), show = classCell(el, 'show'), kind = attrCell(el, 'data-id'), move = moveCell(el); let on = '', play = null, did = '';
  return {
    el,
    /** What he is being shown now: '' or the id. */ get on() { return on; },
    done(name) { did += `|${name}`; },
    update(m, hidden) {
      if (m.lineup !== play) { play = m.lineup; did = ''; }
      const s = hidden || m.school || m.settings?.hints === 'off' ? null : SPOTS.find((x) => env.learned.count(x.knows[0]) < x.knows[1] && !did.includes(`|${x.knows[0]}`) && x.when(m, env)), id = s ? s.id : '';
      if (id === on) return; on = id; show(!!id); env.root.classList.toggle('steer', id === 'steer'); if (!id) return;
      kind(id); say(s.say(env)); const o = env.root.getBoundingClientRect(), a = env.root.querySelector(s.at)?.getBoundingClientRect(), b = el.getBoundingClientRect(); // read once, when it appears
      if (a && a.width) move(clamp(a.left - o.left + a.width / 2 - b.width / 2, env.inside.x0, env.inside.x1 - b.width), a.top - o.top - b.height - 10); else move(o.width / 2 - b.width / 2, o.height * 0.62);
    },
  };
}
