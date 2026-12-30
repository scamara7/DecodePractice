// On-screen controls. On a phone: a floating stick for the left thumb, and one big yellow button for the
// right thumb with its alternatives around it. The big button is always the main thing to do right now, and
// can be flicked for the variations. With a pad or a keyboard the same table draws a list of prompts instead.
//
// The buttons only carry data attributes. src/input/input.js listens for them:
//   data-act="snap"        sends the action the moment it is touched, or on release if it can also be flicked
//   data-hold="charge"     sends chargeStart on touch and chargeEnd on release; slid down or left it offers another action,
//                         names it on the button and does it on release, so sliding back takes it back
//   data-up / -down / -left / -right="tuck"    the action a flick in that direction sends
//   data-ui="audible"      handled by the interface itself

import { node, refs, classCell, textCell, htmlCell, attrCell, esc } from './dom.js';
import { CONTROL } from '../input/bindings.js';
import { icon } from './icons.js';
import { glyph } from './prompts.js';

const main = (label, attrs, flicks = '') => `<button class="rb main" ${attrs} tabindex="-1"><b>${label}</b>${flicks}</button>`;
const side = (n, label, attrs) => `<button class="rb s${n}" ${attrs} tabindex="-1"><b>${label}</b></button>`;
const chev = (dirs) => dirs.map((d) => `<i class="cv ${d}">${icon({ u: 'up', d: 'down', l: 'back', r: 'next' }[d])}</i>`).join('');

const CLUSTERS = {
  offPre: main('Snap', 'data-act="snap"') + side(1, 'Audible', 'data-ui="audible"') + side(2, 'Protect', 'data-ui="protection"') + side(3, 'Flip', 'data-ui="flip"') + side(4, 'Motion', 'data-act="motion"'),
  pass: main('Throw', 'data-hold="charge" data-up="pumpfake" data-left="tuck" data-down="throwAway"', chev(['u', 'l', 'd'])) + side(1, 'Next read', 'data-act="nextRead"') + side(2, 'Last read', 'data-act="prevRead"'),
  mesh: main('Keep', 'data-act="keep"'),
  rpo: main('Throw', 'data-hold="charge"') + side(1, 'Next read', 'data-act="nextRead"'),
  run: main('Move', 'data-act="skill" data-up="truck" data-left="jukeL" data-right="jukeR" data-down="spin"', chev(['u', 'l', 'r', 'd'])) + side(1, 'Stiff arm', 'data-act="stiffarm"') + side(2, 'Hurdle', 'data-act="hurdle"') + side(3, 'Dive', 'data-act="dive"'),
  airO: main('Secure', 'data-act="catchSecure"') + side(1, 'High point', 'data-act="catchHigh"') + side(2, 'On the run', 'data-act="catchRun"'),
  airD: main('Play it', 'data-act="pick" data-up="swat"', chev(['u'])) + side(1, 'Switch', 'data-act="switch"') + side(2, 'Swat', 'data-act="swat"') + side(3, 'Hit', 'data-act="hitstick"'),
  defPre: `<div class="nomain"></div>${side(1, 'Switch', 'data-act="switch"')}${side(2, 'Coverage', 'data-ui="coverage"')}${side(3, 'Audible', 'data-ui="audible"')}`,
  def: main('Wrap up', 'data-act="tackle" data-up="hitstick"', chev(['u'])) + side(1, 'Switch', 'data-act="switch"') + side(2, 'Swat', 'data-act="swat"') + side(3, 'Dive', 'data-act="dive"'),
  loose: `<div class="nomain"></div>${side(1, 'Switch', 'data-act="switch"')}`, // it lies there: run
  kick: main('Kick', 'data-act="kick"'),
  field: main('Fair catch', 'data-act="fairCatch"'),
};
const STICK = new Set(['pass', 'mesh', 'rpo', 'run', 'airO', 'airD', 'def', 'defPre', 'field', 'loose']);

// What the prompt list shows, most useful first. While the ball is live the one that matters now stands beside the man himself
// (src/ui/reads.js), so the list is for the line, and for what a quarterback has never tried.
const PROMPTS = {
  offPre: [['snap', 'Snap'], ['audible', 'Audible'], ['hot', 'Hot route'], ['motion', 'Motion'], ['protect', 'Protection'], ['flip', 'Flip'], ['preEyes', 'First read'], ['timeout', 'Timeout']],
  pass: [['charge', 'Throw where he looks'], ['tuck', 'Tuck and run'], ['pumpfake', 'Pump fake'], ['throwAway', 'Throw away']],
  mesh: [['keep', 'Keep it']],
  rpo: [['charge', 'Throw where he looks']],
  run: [['sprint', 'Sprint'], ['jukeL', 'Juke left'], ['jukeR', 'Juke right'], ['truck', 'Lower pads'], ['stiffarm', 'Stiff arm'], ['spin', 'Spin'], ['hurdle', 'Hurdle'], ['dive', 'Dive']],
  airO: [['catchSecure', 'Secure it'], ['catchHigh', 'High point'], ['catchRun', 'On the run']],
  airD: [['pick', 'Play the ball'], ['swat', 'Swat'], ['hitstick', 'Big hit'], ['switch', 'Switch']],
  defPre: [['preSwitch', 'Switch'], ['deepMan', 'Take the deep man'], ['coverage', 'Coverage'], ['audible', 'Audible']],
  def: [['switch', 'Switch'], ['tackle', 'Wrap up'], ['hitstick', 'Big hit'], ['strip', 'Go for the ball'], ['defDive', 'Dive']],
  loose: [['sprint', 'Run to the ball'], ['switch', 'Switch']],
  kick: [['kick', 'Start, set, strike']],
  field: [['fairCatch', 'Fair catch']],
};

const LIVE = new Set(['mesh', 'rpo', 'run', 'airO', 'airD', 'def', 'loose']), KNOWN = 5;
/** How often he has done it: the action a control sends, or the panel it opens. */
const done = (env, id) => { const c = CONTROL[id]; return env.learned.count(c.end || c.action || c.ui || id); };

export function createControls(env) {
  const el = node(`<div class="controls">
    <div class="touch" data-ref="touch"><div class="stick" data-ref="stick"><i class="knob"></i></div><div class="cluster" data-ref="cluster"></div></div>
    <div class="legend" data-ref="legend"></div></div>`);
  const r = refs(el);
  const c = {
    cluster: htmlCell(r.cluster), clusterMode: attrCell(r.cluster, 'data-mode'), legend: htmlCell(r.legend),
    stick: classCell(r.stick, 'show'), touch: classCell(r.touch, 'show'), leg: classCell(r.legend, 'show'), kickLabel: null,
  };
  let legendKey = '', taken = null;

  function modeKey(m) {
    if (m.mode === 'air') return m.user?.side === 'D' || (m.userTeam !== null && m.game.possession !== null && m.game.possession !== m.userTeam) ? 'airD' : 'airO';
    return m.mode === 'def' && m.loose ? 'loose' : m.hands || m.mode;
  }

  function update(m, blocked) {
    const key = modeKey(m), has = CLUSTERS[key] && !blocked && m.userTeam !== null;
    const touch = env.device === 'touch', stick = has && touch && STICK.has(key);
    c.touch(has && touch); c.stick(stick);
    if (has && touch) {
      if (c.cluster(CLUSTERS[key])) { c.clusterMode(key); c.kickLabel = key === 'kick' ? textCell(r.cluster.querySelector('.main b')) : null; }
      c.kickLabel?.({ aim: 'Kick', power: 'Set', accuracy: 'Strike' }[m.kick?.stage] || 'Kick');
    }
    const how = m.settings?.hints || 'auto';
    const big = env.layout.kind === 'wide', call = big && !touch && !blocked ? (m.mode === 'offPre' ? m.play.off : m.mode === 'defPre' ? m.play.def : null) : null; // the play and its buttons are one thing
    let list = has && !touch && how !== 'off' ? PROMPTS[key] || [] : []; if (how === 'auto' && big) list = LIVE.has(key) ? [] : list.filter(([id]) => done(env, id) < KNOWN || id === 'kick' || id === 'fairCatch');
    c.leg(list.length > 0 || !!call);
    if (list.length || call) {
      const k = `${key}|${env.device}|${env.brand}|${env.keysVersion}|${call?.name}|${list.map((x) => x[0])}`;
      if (k !== legendKey) {
        legendKey = k;
        c.legend((call ? `<header><b>${esc(call.name)}</b><i>${esc(call.formation || call.front || '')}</i></header>` : '') + `<div>${list.map(([id, label]) => `<span>${glyph(id, env.device, env.keys, env.brand, env.pads)}${label}</span>`).join('')}</div>`);
      }
    }
    // Whose place the lower corners are: the thumbs', as round as the buttons are.
    const hand = m.settings?.leftHanded ? 'L' : 'R', on = has && touch ? `${key}${hand}${m.school ? 's' : ''}` : ''; let i = 0;
    if (on !== taken) { taken = on; for (const b of r.cluster.querySelectorAll('.rb')) env.places.round(`b${i++}`, on, b); for (; i < 5; i++) env.places.round(`b${i}`, ''); }
    env.places.round('stick', stick ? hand : '', r.stick); env.places.set('legend', list.length || call ? legendKey : '', r.legend);
  }
  return { el, update, /** Another size of screen: measure the buttons again. */ relayout() { taken = null; } };
}
