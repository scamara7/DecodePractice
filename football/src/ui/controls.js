// On-screen controls. On a phone: a floating stick for the left thumb, and for the right one as little as the moment needs.
// At the line that is Snap, and one small button behind which the rest waits. A passer throws by touching the men themselves
// (src/ui/badges.js). A runner swipes: the ring shows which way is which move, and the whole right half of the screen takes the
// swipe. Those who would rather have buttons for the moves, or wind up on one button (Pro passing), find both in the settings.
// With a pad, or keys and a mouse, there is a short row of keys instead: what this moment needs and he has not shown he knows. Each
// of them takes a click, so that somebody who has only a mouse can do all of it. The rest waits behind "Change" here too.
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
import { caps, padGlyph } from './prompts.js';

const main = (label, attrs, flicks = '') => `<button class="rb main" ${attrs} tabindex="-1"><b>${label}</b>${flicks}</button>`;
const side = (n, label, attrs) => `<button class="rb s${n}" ${attrs} tabindex="-1"><b>${label}</b></button>`;
const WAY = { u: 'up', d: 'down', l: 'back', r: 'next', s: 'spin' }, chev = (dirs, say = {}) => dirs.map((d) => `<i class="cv ${d}${say[d] ? ' flk' : ''}">${icon(WAY[d])}${say[d] ? `<b>${say[d]}</b>` : ''}</i>`).join('');
/** Which way to swipe for what. It takes no touch itself: the whole open half of the screen does. */
const ring = (ways, mid) => `<div class="ring">${ways.map(([d, t]) => `<i class="rg ${d}">${icon(WAY[d])}<b>${t}</b></i>`).join('')}${mid ? `<i class="rg c">${mid}</i>` : ''}</div>`;

const CLUSTERS = {
  offPre: main('Snap', 'data-act="snap"') + side(1, 'Change', 'data-ui="more"'),
  offMore: main('Snap', 'data-act="snap"') + side(1, 'Audible', 'data-ui="audible"') + side(2, 'Protect', 'data-ui="protection"') + side(3, 'Flip', 'data-ui="flip"') + side(4, 'Motion', 'data-act="motion"'),
  pass: `<div class="nomain"></div>${side(0, 'Throw away', 'data-act="throwAway"')}`,
  passPro: main('Throw', 'data-hold="charge" data-up="pumpfake" data-left="tuck" data-down="throwAway"', chev(['u', 'l', 'd'])) + side(1, 'Next read', 'data-act="nextRead"') + side(2, 'Last read', 'data-act="prevRead"'),
  mesh: main('Keep', 'data-act="keep"'),
  rpo: '<div class="nomain"></div>',
  rpoPro: main('Throw', 'data-hold="charge"') + side(1, 'Next read', 'data-act="nextRead"'),
  run: ring([['u', 'Hurdle'], ['l', 'Juke'], ['r', 'Juke'], ['d', 'Truck'], ['s', 'Spin']], '<b>Hold</b><span>Stiff arm</span>'),
  runButtons: main('Move', 'data-act="skill" data-up="truck" data-left="jukeL" data-right="jukeR" data-down="spin"', chev(['u', 'l', 'r', 'd'])) + side(1, 'Stiff arm', 'data-act="stiffarm"') + side(2, 'Hurdle', 'data-act="hurdle"') + side(3, 'Dive', 'data-act="dive"'),
  airO: ring([['u', 'Jump'], ['l', 'On the run'], ['r', 'On the run'], ['d', 'Secure it']], ''),
  airOButtons: main('Secure', 'data-act="catchSecure"') + side(1, 'Jump for it', 'data-act="catchHigh"') + side(2, 'On the run', 'data-act="catchRun"'),
  airD: main('Pick it', 'data-act="pick" data-up="swat"', chev(['u'], { u: 'Swat' })) + side(1, 'Switch', 'data-act="switch"'),
  airDButtons: main('Pick it', 'data-act="pick" data-up="swat"', chev(['u'])) + side(1, 'Switch', 'data-act="switch"') + side(2, 'Swat', 'data-act="swat"') + side(3, 'Hit', 'data-act="hitstick"'),
  defPre: `<div class="nomain"></div>${side(0, 'Switch', 'data-act="switch"')}${side(1, 'Change', 'data-ui="more"')}`,
  defMore: `<div class="nomain"></div>${side(0, 'Switch', 'data-act="switch"')}${side(1, 'Coverage', 'data-ui="coverage"')}${side(2, 'Audible', 'data-ui="audible"')}`,
  def: main('Tackle', 'data-act="tackle" data-up="hitstick" data-down="dive"', chev(['u', 'd'], { u: 'Big hit', d: 'Dive' })) + side(1, 'Switch', 'data-act="switch"'),
  defButtons: main('Tackle', 'data-act="tackle" data-up="hitstick"', chev(['u'])) + side(1, 'Switch', 'data-act="switch"') + side(2, 'Swat', 'data-act="swat"') + side(3, 'Dive', 'data-act="dive"'),
  loose: `<div class="nomain"></div>${side(1, 'Switch', 'data-act="switch"')}`, // it lies there: run
  kick: main('Kick', 'data-act="kick"'),
  field: main('Fair catch', 'data-act="fairCatch"'),
};
const STICK = new Set(['pass', 'passPro', 'mesh', 'rpo', 'rpoPro', 'run', 'runButtons', 'airO', 'airOButtons', 'airD', 'airDButtons', 'def', 'defButtons', 'defPre', 'defMore', 'field', 'loose']);

// The row of keys. FEW: until he knows them. ALL: for those who want every key on the screen ("Tips: every play"). While the ball is
// live the one that matters now also stands beside the man himself (src/ui/reads.js), and the men wear theirs (src/ui/badges.js).
const FEW = {
  offPre: [['snap', 'Snap'], ['more', 'Change']],
  offMore: [['snap', 'Snap'], ['audible', 'Audible'], ['hot', 'Hot route'], ['motion', 'Motion'], ['protect', 'Protection'], ['flip', 'Flip'], ['timeout', 'Timeout'], ['more', 'Close']],
  pass: [['throwAway', 'Throw away']], passPro: [['charge', 'Hold, let go: throw'], ['nextRead', 'Next read'], ['throwAway', 'Throw away']],
  mesh: [['keep', 'Keep it']], rpoPro: [['charge', 'Throw']],
  run: [['skill', 'Make him miss'], ['jukeL', 'Juke'], ['spin', 'Spin'], ['truck', 'Lower the pads']],
  airD: [['pick', 'Play the ball'], ['swat', 'Swat'], ['switch', 'Switch']],
  defPre: [['preSwitch', 'Switch'], ['more', 'Change']], defMore: [['preSwitch', 'Switch'], ['deepMan', 'Take the deep man'], ['coverage', 'Coverage'], ['audible', 'Audible'], ['timeout', 'Timeout'], ['more', 'Close']],
  def: [['tackle', 'Hold: tackle him'], ['hitstick', 'Big hit'], ['switch', 'Switch']],
  loose: [['switch', 'Switch']], field: [['fairCatch', 'Fair catch']],
}, ALL = {
  offPre: FEW.offMore.slice(0, -1), pass: [['charge', 'Throw where he looks'], ['tuck', 'Tuck and run'], ['pumpfake', 'Pump fake'], ['throwAway', 'Throw away']],
  run: [['skill', 'Make him miss'], ['jukeL', 'Juke left'], ['jukeR', 'Juke right'], ['truck', 'Lower the pads'], ['stiffarm', 'Stiff arm'], ['spin', 'Spin'], ['hurdle', 'Hurdle'], ['dive', 'Dive']],
  airO: [['catchSecure', 'Secure it'], ['catchHigh', 'Jump for it'], ['catchRun', 'On the run']], defPre: FEW.defMore.slice(0, -1), def: [...FEW.def, ['strip', 'Go for the ball'], ['defDive', 'Dive']],
}, STAY = new Set(['snap', 'more', 'fairCatch', 'keep']);

/** Which arrow of the ring a move belongs to. */
const ARROW = { hitstick: 'u', catchHigh: 'u', catchSecure: 'd', hurdle: 'u', jukeL: 'l', jukeR: 'r', lower: 'd', truck: 'd', dive: 'd', stiffarm: 'c', spin: 's', spinL: 's', spinR: 's' }, SWUNG = ['hurdle', 'jukeL', 'jukeR', 'lower', 'spin', 'stiffarm'], HANDS = ['catchHigh', 'catchSecure', 'catchRun'];
const KNOWN = 4;
/** How often he has done it: the action a control sends, or the panel it opens. */
const done = (env, id) => { const c = CONTROL[id]; return env.learned.count(c.end || c.action || c.ui || id); };
/** A key, what it does, and the same for a click. */
const chip = (env, [id, label]) => { const c = CONTROL[id], ui = c.ui || c.bus; return `<button class="kc${id === 'snap' ? ' main' : ''}"${c.action ? ` data-act="${c.action}"` : ui ? ` data-ui="${ui}"` : ''} tabindex="-1">${env.device === 'pad' && label === 'Juke' ? padGlyph('RSTICK:h', env.brand) : caps(env, id)}${label}</button>`; };

export function createControls(env) {
  const el = node(`<div class="controls">
    <div class="touch" data-ref="touch"><div class="stick" data-ref="stick"><i class="knob"></i></div><div class="cluster" data-ref="cluster"></div></div>
    <div class="legend" data-ref="legend"></div></div>`);
  const r = refs(el);
  const c = {
    cluster: htmlCell(r.cluster), clusterMode: attrCell(r.cluster, 'data-mode'), legend: htmlCell(r.legend),
    stick: classCell(r.stick, 'show'), touch: classCell(r.touch, 'show'), leg: classCell(r.legend, 'show'), kickLabel: null,
  };
  let legendKey = '', taken = null, lit = '', since = 0, was = '';

  function modeKey(m) {
    if (m.mode === 'air') return m.user?.side === 'D' || (m.userTeam !== null && m.game.possession !== null && m.game.possession !== m.userTeam) ? 'airD' : 'airO';
    return m.mode === 'def' && m.loose ? 'loose' : m.hands || m.mode;
  }

  /** Which set he gets: what the moment asks for, the way this player wants to play. */
  function setOf(key, m, touch) {
    if (key !== 'offPre' && key !== 'defPre') env.more = false; else return env.more ? key.replace('Pre', 'More') : key;
    if (key === 'pass' || key === 'rpo') return m.settings?.passing === 'pro' ? `${key}Pro` : key; return touch && m.settings?.moves === 'buttons' && CLUSTERS[`${key}Buttons`] ? `${key}Buttons` : key;
  }

  function update(m, blocked) {
    const touch = env.device === 'touch', key = setOf(modeKey(m), m, touch), has = CLUSTERS[key] && !blocked && m.userTeam !== null;
    const stick = has && touch && STICK.has(key);
    c.touch(has && touch); c.stick(stick); if (key !== was) { was = key; since = performance.now(); }
    const early = (key === 'pass' || key === 'passPro') && performance.now() - since < 800; r.cluster.classList.toggle('early', early); // where Snap has just been nothing may lie that throws the ball away
    if (has && touch) {
      if (c.cluster(CLUSTERS[key])) {
        lit = ''; c.clusterMode(key); c.kickLabel = key === 'kick' ? textCell(r.cluster.querySelector('.main b')) : null;
        if (key === 'run' || key === 'airO') r.cluster.firstElementChild.classList.toggle('known', (key === 'run' ? SWUNG : HANDS).reduce((n, id) => n + env.learned.count(id), 0) > 12);
      }
      if (key === 'run' || key === 'def') { const a = ARROW[m.ripe] || ''; if (a !== lit) { r.cluster.querySelector('.now')?.classList.remove('now'); lit = a; if (a) r.cluster.querySelector(`.rg.${a}, .cv.${a}`)?.classList.add('now'); } }
      c.kickLabel?.({ aim: 'Kick', power: 'Set', accuracy: 'Strike' }[m.kick?.stage] || 'Kick');
    }
    const how = m.settings?.hints || 'auto';
    const big = env.layout.kind === 'wide', call = big && !touch && !blocked ? (m.mode === 'offPre' ? m.play.off : m.mode === 'defPre' ? m.play.def : null) : null; // the play and its buttons are one thing
    let list = !has || touch || how === 'off' || early ? [] : how === 'on' && ALL[key] || FEW[key] || []; const pad = env.device === 'pad';
    list = list.filter(([id]) => (pad ? id !== 'skill' : key !== 'run' || how === 'on' || id === 'skill') && !(id === 'snap' && env.snapAt) && (how === 'on' || env.more || STAY.has(id) || done(env, id) < KNOWN)); // a hand on a pad has the moves on a stick; keys need to know one: it makes the right move by itself
    c.leg(list.length > 0 || !!call);
    if (list.length || call) {
      const k = `${key}|${env.device}|${env.mouse}|${env.brand}|${env.keysVersion}|${call?.name}|${env.snapAt}|${list.map((x) => x[0])}`;
      if (k !== legendKey) {
        legendKey = k;
        c.legend((call ? `<header><b>${esc(call.name)}</b><i>${esc(call.formation || call.front || '')}</i></header>` : '') + `<div>${list.map((x) => chip(env, x)).join('')}</div>`);
      }
    }
    // Whose place the lower corners are: the thumbs', as round as the buttons are.
    const hand = m.settings?.leftHanded ? 'L' : 'R', on = has && touch ? `${key}${hand}${m.school ? 's' : ''}` : ''; let i = 0;
    if (on !== taken) { taken = on; for (const b of r.cluster.querySelectorAll('.rb')) env.places.round(`b${i++}`, on, b); for (; i < 5; i++) env.places.round(`b${i}`, ''); }
    env.places.round('stick', stick ? hand : '', r.stick); env.places.set('legend', list.length || call ? legendKey : '', r.legend);
  }
  return {
    el, update, /** Another size of screen: measure the buttons again. */ relayout() { taken = null; },
    /** He swiped: the arrow that was meant says so. */
    did(name) { const a = ARROW[name] && r.cluster.querySelector(`.rg.${ARROW[name]}`); if (!a) return; a.classList.add('hit'); requestAnimationFrame(() => requestAnimationFrame(() => a.classList.remove('hit'))); },
  };
}
