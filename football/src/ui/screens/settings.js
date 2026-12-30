// Settings, one tab each for the picture, the game, the sound and the controls. A change applies at once and
// goes out on the bus as it is made. The picture tab shows the pixels really being drawn, as a ruler against
// the pixels the screen has, so "resolution" is something you can see and not a word.
import { node, refs, htmlCell, textCell, scaleCell, clamp } from '../dom.js';
import { CAMERAS, DEFAULT_SETTINGS } from '../model.js';
import { CONTROL, CONTROLS, GROUPS, conflicts, defaultKeys, defaultPads, keyName, movable, rebind, saveKeys, savePads } from '../../input/bindings.js';
import { padGlyph } from '../prompts.js';
import { segment, field, toggle, slider } from '../widgets.js';
import { rulerSVG } from '../ruler.js';
import { footer } from '../screens.js';

const TABS = [['picture', 'Picture'], ['game', 'Game'], ['sound', 'Sound'], ['controls', 'Controls']];
const TIERS = [{ id: 'auto', label: 'Auto' }, { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'ultra', label: 'Ultra' }];
const BOOLS = new Set(['dynamicRes', 'speedNotes', 'readClock', 'openness', 'art', 'haptics', 'leftHanded', 'showPad']);
const NUMBERS = new Set(['fps']);

export function createSettings(env, bus) {
  const el = node(`<section class="settings"><header class="page-h"><h2>Settings</h2><button class="tool" data-go="credits" data-focus>Credits</button></header><nav class="tabs" data-ref="tabs"></nav><div class="fields" data-ref="fields"></div></section>`);
  el.append(footer('<button class="btn flag" data-go="back" data-focus data-default>Done</button>', 'Back'));
  el.querySelector('.back').remove();
  const r = refs(el), tabs = htmlCell(r.tabs);
  let tab = 'picture', s = { ...DEFAULT_SETTINGS }, sliders = {}, asking = null, drawn = null, wait = 0;

  const send = (key, value) => { s[key] = value; bus.emit('setting', { key, value }); };
  const row = (label, control, note) => r.fields.append(node(field(label, typeof control === 'string' ? control : '<span class="slot"></span>', note)));
  const bar = (label, key, o = {}, note) => {
    row(label, null, note);
    const x = slider({ key, value: s[key], ...o, onInput: (v) => send(key, v) });
    r.fields.lastElementChild.querySelector('.slot').replaceWith(x.el);
    sliders[key] = x;
  };

  const PAGE = {
    picture() {
      r.fields.append(node(`<div class="pixels"><p><b class="n" data-ref="size"></b><span data-ref="of"></span></p><div class="pix-r"><div class="pix-f"><u data-ref="fill"></u></div>${rulerSVG({ from: 0, to: 100, minor: 2.5, mid: 25, major: 25, h: 16, len: [0.4, 1, 1] })}</div><p class="pix-l"><span data-ref="note"></span></p></div>`));
      const q = refs(r.fields);
      drawn = { size: textCell(q.size), of: textCell(q.of), fill: scaleCell(q.fill), note: textCell(q.note) };
      row('Detail', segment('tier', TIERS, s.tier), 'Crowd, shadows, turf and light. Auto picks for this device.');
      bar('Sharpness', 'renderScale', { min: 0.5, max: 2, step: 0.05, major: 0.5, fmt: (v) => `${Math.round(v * 100)}%` }, 'Above 100% draws more pixels than the screen has and shrinks them.');
      row('Hold the frame rate', toggle('dynamicRes', s.dynamicRes), 'Softens the picture for a moment instead of dropping frames.');
      row('Frames a second', segment('fps', [30, 60, 120].map((n) => ({ id: n, label: String(n) })), s.fps));
      row('Speed notes', toggle('speedNotes', s.speedNotes), 'The game writes down how it runs here: graphics chip, picture size, time per picture, one small picture of the field. Nothing about you, and only the owner of this page can read it.');
      row('Camera', segment('camera', CAMERAS, s.camera, 'cams'), (CAMERAS.find((c) => c.id === s.camera) || CAMERAS[0]).detail);
      bar('Camera height', 'camHeight'); bar('Camera shake', 'shake');
    },
    game() {
      row('Game speed', segment('pace', [{ id: 'auto', label: 'Auto' }, { id: 'real', label: 'Real' }, { id: 'quick', label: 'Quick' }, { id: 'fast', label: 'Fast' }], s.pace), 'Auto: a little faster than life in a quick game. Reading a defense always takes as long as it takes.');
      row('Their ball', segment('defense', [{ id: 'auto', label: 'Auto' }, { id: 'all', label: 'Every play' }, { id: 'big', label: 'Big downs' }, { id: 'none', label: 'Offense only' }], s.defense), 'What you do not play is told in three seconds. Big downs: third, fourth, and inside your 20. From the next game on.');
      row('Hits', segment('contact', [{ id: 'real', label: 'Real' }, { id: 'big', label: 'Big' }], s.contact), 'Big throws a man further than life does. Who wins and how many yards it costs stays the same.');
      bar('Throwing help', 'throwAssist', {}, 'At 0 the ball goes exactly where your timing put it.');
      row('Read clock', toggle('readClock', s.readClock), 'When each receiver makes his cut.');
      row('Colours show who is open', toggle('openness', s.openness), 'Green: free. Yellow: even odds. Red: covered. On Rookie and Pro only.');
      row('Routes on the field', toggle('art', s.art), 'Drawn on the grass until the ball is snapped.');
      row('Tips', segment('hints', [{ id: 'auto', label: 'Until I know it' }, { id: 'on', label: 'Every play' }, { id: 'off', label: 'Never' }], s.hints));
    },
    sound() {
      row('Commentary', segment('commentary', [{ id: 'voice', label: 'Voice' }, { id: 'captions', label: 'Words only' }, { id: 'off', label: 'Off' }], s.commentary), 'Two announcers. Words only writes what they say under the score.');
      for (const [k, l] of [['master', 'Everything'], ['crowd', 'Crowd'], ['hits', 'Pads and hits'], ['field', 'Field and wind'], ['voices', 'Quarterback and officials'], ['booth', 'Announcers'], ['music', 'Music']]) bar(l, k);
    },
    controls() {
      row('Passing', segment('passing', [{ id: 'tap', label: 'Pick a man' }, { id: 'pro', label: 'Pro' }], s.passing), s.passing === 'pro' ? 'Look at a man, hold Throw to wind up, let go.' : 'Every man has his own button. Tap it to throw to him, hold it to throw harder, pull it to lead him.');
      row('Running moves', segment('moves', [{ id: 'swipe', label: 'Swipes' }, { id: 'buttons', label: 'Buttons' }], s.moves), 'On a touch screen, with the thumb that does not steer.');
      row('Handling', segment('handling', [{ id: 'quick', label: 'Quick' }, { id: 'real', label: 'Real' }], s.handling), s.handling === 'real' ? 'The man you steer starts, stops and cuts as his ratings allow.' : 'The man you steer starts, stops and cuts better than his ratings. His top speed stays his own.');
      row('Left handed', toggle('leftHanded', s.leftHanded), 'Stick on the right, buttons on the left.');
      row('Rumble', toggle('haptics', s.haptics), 'Hits you can feel, where the device allows it.');
      row('Show the controller', toggle('showPad', s.showPad), 'Draws your controller in the corner with every press. For streams, clips and learning the buttons.');
      row('Tips you have had', '<button class="tool ink wide" data-cmd="hints" data-focus>Show them again</button>');
      r.fields.append(node('<h3 class="keys-h">Keyboard and controller</h3>'));
      for (const g of GROUPS) {
        const list = CONTROLS.filter((c) => c.group === g.id);
        r.fields.append(node(`<div class="keys"><h4>${g.label}</h4>${list.map((c) => {
          const clash = conflicts(env.keys, c.id, env.keys[c.id]);
          return `<button class="key-row${asking === c.id ? ' ask' : ''}" data-key="${c.id}" data-focus><span>${c.label}${clash.length ? `<em>Same key as ${CONTROL[clash[0]].label.toLowerCase()}</em>` : ''}</span>${asking === c.id ? `<b>Press a ${env.device === 'pad' ? 'button' : 'key'}</b>` : `<kbd class="kb">${keyName(env.keys[c.id])}</kbd>`}${padGlyph(env.pads[c.id], env.brand)}</button>`;
        }).join('')}</div>`));
      }
      r.fields.append(node('<button class="tool ink wide" data-cmd="keys" data-focus>Put them all back</button>'));
    },
  };

  function draw() {
    const at = r.fields.scrollTop;
    tabs(TABS.map(([id, label]) => `<button data-tab="${id}" data-focus class="${id === tab ? 'on' : ''}">${label}</button>`).join(''));
    r.fields.textContent = ''; sliders = {}; drawn = null;
    PAGE[tab](); measure(s.draw);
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
    if (d.tab) { tab = d.tab; asking = null; r.fields.scrollTop = 0; } else if (d.set) send(d.set, BOOLS.has(d.set) ? d.val === '1' : NUMBERS.has(d.set) ? +d.val : d.val);
    else if (d.key) asking = asking === d.key || env.device === 'pad' && !movable(CONTROL[d.key]) ? null : d.key;
    else if (d.cmd === 'keys') { setKeys(defaultKeys()); setPads(defaultPads()); return; } else if (d.cmd === 'hints') { env.tips.reset(); b.textContent = 'They are back'; return; } else return;
    bus.emit('sound', { name: 'move' });
    draw();
  });

  return {
    el, covers: true,
    enter(params, model) { s = { ...DEFAULT_SETTINGS, ...(model?.settings || {}) }; if (params.tab) tab = params.tab; asking = null; r.fields.scrollTop = 0; draw(); },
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
