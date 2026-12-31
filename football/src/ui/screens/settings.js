// Settings: a few things a tab, and under each of them what the choice that is on does, in words. Whoever wants to turn every screw opens
// "More" at the end of the tab. A change applies at once and goes out on the bus as it is made.
import { node, refs, htmlCell, textCell, scaleCell, clamp } from '../dom.js';
import { CAMERAS, DEFAULT_SETTINGS } from '../model.js';
import { CONTROL, CONTROLS, GROUPS, conflicts, defaultKeys, defaultPads, keyName, movable, rebind, saveKeys, savePads } from '../../input/bindings.js';
import { padGlyph } from '../prompts.js';
import { segment, field, toggle, slider } from '../widgets.js';
import { icon } from '../icons.js';
import { LEVELS, matchSetup, changeSetup } from '../setup.js';
import { rulerSVG } from '../ruler.js';
import { footer } from '../screens.js';

const TABS = [['game', 'Game'], ['picture', 'Picture'], ['sound', 'Sound'], ['controls', 'Controls']];
// what can be chosen: [id, name, what it does]
const PICK = {
  level: [['auto', 'Grows with you', 'You start as a rookie, and every few wins the next one is harder.'], ...LEVELS.map((x) => [x.id, x.label, x.note])],
  defense: [['auto', 'Auto', 'In a quick game you defend the downs that decide a drive, in a full game all of them.'], ['all', 'Every play', 'You are on the field for every one of their plays.'], ['big', 'Big downs', 'You defend third downs, fourth downs and your last 20 yards. The rest is told in three seconds.'], ['none', 'Offense only', 'You always have the ball. What they do with theirs is told in three seconds.']],
  pace: [['auto', 'Auto', 'A little faster than life in a quick game, real time in a full one.'], ['real', 'Real', 'A play takes as long as it takes on a real field.'], ['quick', 'Quick', 'A little faster than life. Reading a defense takes as long as ever.'], ['fast', 'Fast', 'The fastest there is. Your eyes have to keep up.']],
  hints: [['auto', 'Until I know it', 'A tip disappears once you have done it yourself a few times.'], ['on', 'Every play', 'The next button is always written on the field.'], ['off', 'Never', 'No tips. The field is all yours.']],
  contact: [['big', 'Big', 'A big hit throws a man further than life does. Who wins it stays the same.'], ['real', 'Real', 'Men fall the way their weight and speed say.']],
  tier: [['auto', 'Auto', 'The game measures your device and takes the best picture it can hold.'], ['low', 'Low', 'Soft shadows under the men, plain grass. For slow devices.'], ['medium', 'Medium', 'Real shadows and sharper grass.'], ['high', 'High', 'Single blades of grass and light in every corner. For a good graphics card.'], ['ultra', 'Ultra', 'Everything at once. For a strong desktop card.']],
  camera: CAMERAS.map((c) => [c.id, c.label, c.detail]),
  commentary: [['voice', 'Voice', 'Two announcers call the game.'], ['captions', 'Words only', 'What the announcers say is written under the score.'], ['off', 'Off', 'Nobody talks. You hear the field and the crowd.']],
  passing: [['tap', 'Pick a man', 'Every man has his own button. Tap it to throw to him, hold it to throw harder, pull it to lead him.'], ['pro', 'Pro', 'Look at a man, hold Throw to wind up, let go.']],
  handling: [['quick', 'Quick', 'Your man starts, stops and cuts better than his ratings. His top speed stays his own.'], ['real', 'Real', 'Your man starts, stops and cuts exactly as his ratings allow.']],
  moves: [['swipe', 'Swipes', 'Juke, spin and truck with a swipe of the thumb that does not steer.'], ['buttons', 'Buttons', 'Juke, spin and truck have a button each.']],
};
const BOOLS = new Set(['dynamicRes', 'speedNotes', 'readClock', 'openness', 'art', 'haptics', 'leftHanded', 'showPad']);
const NUMBERS = new Set(['fps']);

export function createSettings(env, bus) {
  const el = node(`<section class="settings"><header class="page-h"><h2>Settings</h2><button class="tool" data-go="credits" data-focus>Credits</button></header><nav class="tabs" data-ref="tabs"></nav><div class="fields" data-ref="fields"></div></section>`);
  el.append(footer('<button class="btn flag" data-go="back" data-focus data-default>Done</button>', 'Back'));
  el.querySelector('.back').remove();
  const r = refs(el), tabs = htmlCell(r.tabs);
  let tab = 'game', s = { ...DEFAULT_SETTINGS }, sliders = {}, asking = null, drawn = null, wait = 0; const wide = new Set(); // wide: the tabs on which he has opened the rest

  const send = (key, value) => { s[key] = value; bus.emit('setting', { key, value }); };
  const row = (label, control, note) => r.fields.append(node(field(label, typeof control === 'string' ? control : '<span class="slot"></span>', note)));
  const bar = (label, key, o = {}, note) => {
    row(label, null, note);
    const x = slider({ key, value: s[key], ...o, onInput: (v) => send(key, v) });
    r.fields.lastElementChild.querySelector('.slot').replaceWith(x.el);
    sliders[key] = x;
  };

  /** A choice and what it does. */
  const pick = (label, key, value = s[key], more = '') => row(label, segment(key, PICK[key].map(([id, name]) => ({ id, label: name })), value, key === 'camera' ? 'cams' : ''), (PICK[key].find((x) => x[0] === value) || PICK[key][0])[2] + more);
  const flip = (label, key, note) => row(label, toggle(key, s[key]), note);

  // each tab: what everybody may want, and what is behind "More"
  const PAGE = {
    game: [() => {
      const x = matchSetup(); pick('How hard', 'level', x.own ? x.difficulty : 'auto', ' From the next game on.'); pick('Their ball', 'defense', s.defense, ' From the next game on.'); pick('Speed', 'pace'); pick('Tips', 'hints');
    }, () => {
      pick('Hits', 'contact'); bar('Throwing help', 'throwAssist', {}, 'At 0 the ball goes exactly where your timing put it.'); flip('Colours show who is open', 'openness', 'Green: free. Yellow: even odds. Red: covered. On Rookie and Pro only.');
      flip('Routes on the field', 'art', 'Drawn on the grass until the ball is snapped.'); flip('Read clock', 'readClock', 'Shows when each receiver makes his cut.');
    }],
    picture: [() => { pick('Detail', 'tier'); pick('Camera', 'camera'); bar('Camera shake', 'shake', {}, 'How much a big hit shakes the picture.'); }, () => {
      r.fields.append(node(`<div class="pixels"><p><b class="n" data-ref="size"></b><span data-ref="of"></span></p><div class="pix-r"><div class="pix-f"><u data-ref="fill"></u></div>${rulerSVG({ from: 0, to: 100, minor: 2.5, mid: 25, major: 25, h: 16, len: [0.4, 1, 1] })}</div><p class="pix-l"><span data-ref="note"></span></p></div>`));
      const q = refs(r.fields); drawn = { size: textCell(q.size), of: textCell(q.of), fill: scaleCell(q.fill), note: textCell(q.note) }; // the pixels really being drawn, against the pixels the screen has
      bar('Sharpness', 'renderScale', { min: 0.5, max: 2, step: 0.05, major: 0.5, fmt: (v) => `${Math.round(v * 100)}%` }, 'Above 100% draws more pixels than the screen has and shrinks them.'); flip('Hold the frame rate', 'dynamicRes', 'Softens the picture for a moment instead of dropping frames.');
      row('Frames a second', segment('fps', [30, 60, 120].map((n) => ({ id: n, label: String(n) })), s.fps)); bar('Camera height', 'camHeight');
      flip('Speed notes', 'speedNotes', 'The game writes down how it runs here: graphics chip, picture size, time per picture, one small picture of the field. Nothing about you, and only the owner of this page can read it.');
    }],
    sound: [() => { pick('Commentary', 'commentary'); bar('Everything', 'master'); bar('Crowd', 'crowd'); bar('Music', 'music'); }, () => { for (const [k, l] of [['hits', 'Pads and hits'], ['field', 'Field and wind'], ['voices', 'Quarterback and officials'], ['booth', 'Announcers']]) bar(l, k); }],
    controls: [() => {
      pick('Throwing', 'passing'); pick('Running', 'handling'); if (env.device === 'touch') { pick('Running moves', 'moves'); flip('Left handed', 'leftHanded', 'Stick on the right, buttons on the left.'); } flip('Rumble', 'haptics', 'Hits you can feel, where the device allows it.');
    }, () => {
      flip('Show the controller', 'showPad', 'Draws your controller in the corner with every press. For streams, clips and learning the buttons.'); row('Tips you have had', '<button class="tool ink wide" data-cmd="hints" data-focus>Show them again</button>');
      for (const g of GROUPS) {
        const list = CONTROLS.filter((c) => c.group === g.id);
        r.fields.append(node(`<div class="keys"><h4>${g.label}</h4>${list.map((c) => {
          const clash = conflicts(env.keys, c.id, env.keys[c.id]);
          return `<button class="key-row${asking === c.id ? ' ask' : ''}" data-key="${c.id}" data-focus><span>${c.label}${clash.length ? `<em>Same key as ${CONTROL[clash[0]].label.toLowerCase()}</em>` : ''}</span>${asking === c.id ? `<b>Press a ${env.device === 'pad' ? 'button' : 'key'}</b>` : `<kbd class="kb">${keyName(env.keys[c.id])}</kbd>`}${padGlyph(env.pads[c.id], env.brand)}</button>`;
        }).join('')}</div>`));
      }
      r.fields.append(node('<button class="tool ink wide" data-cmd="keys" data-focus>Put them all back</button>'));
    }],
  };
  const MORE = { game: 'Hits, throwing help, routes', picture: 'Sharpness, frame rate, camera height', sound: 'Every sound by itself', controls: 'Every key and button' };

  function draw() {
    const at = r.fields.scrollTop;
    tabs(TABS.map(([id, label]) => `<button data-tab="${id}" data-focus class="${id === tab ? 'on' : ''}">${label}</button>`).join(''));
    r.fields.textContent = ''; sliders = {}; drawn = null;
    const [few, rest] = PAGE[tab], open = wide.has(tab); few(); r.fields.append(node(`<button class="rest-b" data-cmd="more" data-focus aria-expanded="${open}"><b>${open ? 'Less' : 'More'}</b><span>${MORE[tab]}</span>${icon(open ? 'up' : 'next')}</button>`)); if (open) rest(); measure(s.draw);
    r.fields.scrollTop = at;
  }

  /** The size of the picture this second: what the game reports, else the canvas itself. */
  function measure(d) {
    if (!drawn) return;
    const c = document.querySelector('canvas'), dpr = window.devicePixelRatio || 1;
    const sw = Math.round(innerWidth * dpr), sh = Math.round(innerHeight * dpr), w = d?.w || c?.width || sw, h = d?.h || c?.height || sh;
    drawn.size(`${w} x ${h}`); drawn.of(`${(w * h / 1e6).toFixed(2)} million pixels`);
    drawn.fill(clamp(w / sw, 0, 2) / 2);
    drawn.note(`This screen has ${sw} x ${sh}.${d?.fps ? ` ${Math.round(d.fps)} frames a second${d.tier ? `, ${d.tier} detail` : ''}.` : ''}`);
  }

  function setKeys(keys) { env.keys = keys; saveKeys(keys); bus.emit('keymap', keys); asking = null; draw(); }
  function setPads(pads) { env.pads = pads; savePads(pads); bus.emit('padmap', pads); asking = null; draw(); }
  // Capture phase, so the key being chosen never also moves the focus or closes the page.
  const choose = (e) => {
    if (!asking) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape' && asking !== 'pause') { asking = null; draw(); return; }
    setKeys({ ...env.keys, [asking]: e.code });
  };
  addEventListener('keydown', choose, true);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = d.tab; asking = null; r.fields.scrollTop = 0; } else if (d.set === 'level') { if (d.val === 'auto') changeSetup('own', false); else changeSetup('difficulty', d.val); } else if (d.set) send(d.set, BOOLS.has(d.set) ? d.val === '1' : NUMBERS.has(d.set) ? +d.val : d.val);
    else if (d.key) asking = asking === d.key || env.device === 'pad' && !movable(CONTROL[d.key]) ? null : d.key;
    else if (d.cmd === 'more') { if (!wide.delete(tab)) wide.add(tab); } else if (d.cmd === 'keys') { setKeys(defaultKeys()); setPads(defaultPads()); return; } else if (d.cmd === 'hints') { env.tips.reset(); b.textContent = 'They are back'; return; } else return;
    bus.emit('sound', { name: 'move' }); draw(); if (env.device !== 'touch') r.fields.querySelector(d.cmd === 'more' ? '.rest-b' : d.key ? `[data-key="${d.key}"]` : `[data-set="${d.set}"][data-val="${d.val}"]`)?.focus({ preventScroll: true });
  });

  return {
    el, covers: true,
    enter(params, model) { s = { ...DEFAULT_SETTINGS, ...(model?.settings || {}) }; if (params.tab) { tab = params.tab; if (params.more) wide.add(tab); } asking = null; r.fields.scrollTop = 0; draw(); },
    leave() { asking = null; },
    update(m, dt) {
      if (m.settings) for (const k in sliders) if (m.settings[k] !== undefined && m.settings[k] !== s[k]) { s[k] = m.settings[k]; sliders[k].set(s[k]); }
      wait -= dt; if (wait <= 0) { wait = 0.25; measure(m.settings?.draw); }
    },
    press(btn) { if (!asking || env.device !== 'pad') return false; setPads(rebind(env.pads, asking, btn)); return true; }, // a pad chooses its button the same way
    back() { if (asking) { asking = null; draw(); return true; } return false; },
    step(d) { const i = TABS.findIndex((t) => t[0] === tab); tab = TABS[(i + d + TABS.length) % TABS.length][0]; asking = null; r.fields.scrollTop = 0; draw(); },
  };
}
