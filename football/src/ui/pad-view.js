// The controller on the screen, moving as it is being used: both sticks, both triggers as far as they are pulled, every
// button, and in a word what the last press did. For people who watch (a stream, a clip, a friend on the sofa) and for
// learning which button is which. Off unless it is switched on in the settings.
//
// It looks at the pad itself instead of asking the input code, so it shows what the thumbs do and not what became of it.
import { node, refs } from './dom.js';
import { PAD, awake } from '../input/bindings.js';
import { padGlyph } from './prompts.js';

const FACE = { A: [0, 25], B: [25, 0], X: [-25, 0], Y: [0, -25] };
const MARK = { A: 'M-6-6 6 6M6-6-6 6', B: 'M7 0A7 7 0 1 1-7 0 7 7 0 1 1 7 0', X: 'M-6-6H6V6H-6z', Y: 'M0-7.5 7.5 5.5H-7.5z' };
const SHORT = { charge: 'Throw', sprint: 'Sprint', snap: 'Snap', nextRead: 'Next read', prevRead: 'Last read', preEyes: 'First read', adjust: 'Adjust', flip: 'Flip', kick: 'Kick', throwAway: 'Throw away', tuck: 'Run', pumpfake: 'Pump fake', stiffarm: 'Stiff arm', keep: 'Keep', preSwitch: 'Switch', switch: 'Switch', catchSecure: 'Secure', truck: 'Lower pads' };
const FLICK = { look: 'Look', nextRead: 'Next read', prevRead: 'Last read', jukeL: 'Juke left', jukeR: 'Juke right', truck: 'Truck', spin: 'Spin', hitstick: 'Big hit', dive: 'Dive', switch: 'Switch', catchHigh: 'High point', catchSecure: 'Secure', catchRun: 'On the run', swat: 'Swat', pick: 'Play the ball' };
const LEFT = new Set(['LB', 'LT', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'BACK', 'LS']);
const HOLD = 0.95;            // seconds a word stays after the button is let go
const REACH = 12;             // how far the drawn sticks travel

export function createPadView(env, bus) {
  const el = node(`<div class="padv" hidden aria-hidden="true"><p class="padv-w l" data-ref="wl"></p><p class="padv-w r" data-ref="wr"></p>
    <svg viewBox="0 0 440 282">
      <g class="pv-t"><path d="M92 40V22C92 11 100 6 112 6h20c10 0 14 6 14 15v19z"/><path d="M348 40V22c0-11-8-16-20-16h-20c-10 0-14 6-14 15v19z"/></g>
      <clipPath id="pv-l"><path d="M92 40V22C92 11 100 6 112 6h20c10 0 14 6 14 15v19z"/></clipPath><clipPath id="pv-r"><path d="M348 40V22c0-11-8-16-20-16h-20c-10 0-14 6-14 15v19z"/></clipPath>
      <g clip-path="url(#pv-l)"><rect class="pv-f" data-ref="lt" x="90" y="4" width="58" height="38"/></g><g clip-path="url(#pv-r)"><rect class="pv-f" data-ref="rt" x="292" y="4" width="58" height="38"/></g>
      <g class="pv-b" data-b="LB"><rect x="84" y="44" width="70" height="15" rx="6"/></g><g class="pv-b" data-b="RB"><rect x="286" y="44" width="70" height="15" rx="6"/></g>
      <path class="pv-body" d="M160 63H280C300 62 334 56 356 72 386 94 416 190 414 236 412 270 380 280 360 254L324 208C314 196 304 190 288 190H152C136 190 126 196 116 208L80 254C60 280 28 270 26 236 24 190 54 94 84 72 106 56 140 62 160 63Z"/>
      <path class="pv-plate" d="M176 70h88l-5 40c-.6 4-3 6-7 6h-64c-4 0-6.4-2-7-6z"/><path class="pv-ticks" d="M188 72v9M196 72v5M204 72v5M212 72v5M220 72v9M228 72v5M236 72v5M244 72v5M252 72v9"/>
      <g class="pv-b" data-b="BACK"><rect x="158" y="76" width="9" height="19" rx="4.5"/></g><g class="pv-b" data-b="START"><rect x="273" y="76" width="9" height="19" rx="4.5"/></g>
      <g data-ref="cross"><g class="pv-b" data-b="UP"><path d="M-8-27H8V-13L0-5-8-13z"/></g><g class="pv-b" data-b="DOWN"><path d="M-8 27H8V13L0 5-8 13z"/></g><g class="pv-b" data-b="LEFT"><path d="M-27-8V8H-13L-5 0-13-8z"/></g><g class="pv-b" data-b="RIGHT"><path d="M27-8V8H13L5 0 13-8z"/></g></g>
      ${Object.entries(FACE).map(([k, [x, y]]) => `<g class="pv-b face" data-b="${k}" transform="translate(${328 + x} ${116 + y})"><circle r="13.5"/><path data-ref="m${k}" d="${MARK[k]}"/><text data-ref="x${k}" y="6.2">${k}</text></g>`).join('')}
      <g data-ref="ls"><circle class="pv-well" r="29"/><line class="pv-dir" data-ref="ld" x2="0" y2="0"/><g data-ref="lk" class="pv-knob"><circle r="19"/><circle class="pv-dish" r="12.5"/></g></g>
      <g data-ref="rs" transform="translate(275 168)"><circle class="pv-well" r="29"/><line class="pv-dir" data-ref="rd" x2="0" y2="0"/><g data-ref="rk" class="pv-knob"><circle r="19"/><circle class="pv-dish" r="12.5"/></g></g>
    </svg></div>`);
  const r = refs(el), keys = Object.fromEntries([...el.querySelectorAll('[data-b]')].map((g) => [g.dataset.b, g]));
  const was = new Float32Array(17), sticks = [[r.lk, r.ld, NaN, NaN, false], [r.rk, r.rd, NaN, NaN, false]], word = { l: { el: r.wl, until: -1, held: '', text: '' }, r: { el: r.wr, until: -1, held: '', text: '' } };
  let t = 0, mode = '', side = 'O', brand = '', shown = false, steered = '', size = 1;

  function say(btn, text, held = false) {
    const w = LEFT.has(btn) || btn === 'LSTICK' ? word.l : word.r, html = `${padGlyph(btn, brand)}<b>${text}</b>`;
    if (html !== w.text) { w.text = html; w.el.innerHTML = html; } w.held = held ? btn : ''; w.until = t + HOLD; w.el.classList.add('on');
  }
  const off = bus.on('act', ({ name, device }) => { if (shown && device === 'pad' && FLICK[name] && !fresh) say('RSTICK', FLICK[name]); });
  /** It stands in its corner and on nothing else: beside a card that is too wide for both it gets smaller, and where there is no room at all it goes. */
  function fit() {
    const { w, rem, kind } = env.layout, c = env.places.get('card') || env.places.get('kick'), room = c ? (w - env.safe.r - c.x1) / rem - 0.8 : 99, k = kind !== 'wide' ? (c ? 0 : 1) : room > 18.2 ? 1 : room < 8.5 ? 0 : (room - 0.3) / 17;
    if (Math.abs(k - size) < 0.004) return; size = k; el.style.transform = k === 1 ? '' : `translateX(${((1 - k) * 1.1).toFixed(2)}rem) scale(${k.toFixed(3)})`; el.style.opacity = k ? 1 : 0;
  }
  let fresh = false;          // a button went down in this very frame: the action on the bus is its doing, not the stick's

  function stick(s, x, y, on) {
    x = Math.round(x * REACH * 4) / 4; y = Math.round(y * REACH * 4) / 4; if (x === s[2] && y === s[3] && on === s[4]) return; s[2] = x; s[3] = y; s[4] = on;
    s[0].setAttribute('transform', `translate(${x} ${y})`); s[0].classList.toggle('on', on); s[1].setAttribute('x2', x * 2.3); s[1].setAttribute('y2', y * 2.3);
  }
  function look(kind) { // where the parts sit: both sticks low, or the left one high
    brand = kind; const ps = kind === 'ps'; r.ls.setAttribute('transform', ps ? 'translate(165 168)' : 'translate(112 116)'); r.cross.setAttribute('transform', ps ? 'translate(112 116)' : 'translate(165 168)');
    for (const k in FACE) { r[`m${k}`].style.display = ps ? '' : 'none'; r[`x${k}`].style.display = ps ? 'none' : ''; }
  }
  look('ps');

  return {
    el, get on() { return shown; },
    /** Called every frame, before the input code reads the same pad: want = the setting. */
    update(m, dt, want, menu) {
      const gp = want ? [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.buttons.length >= 10) : null, see = !!gp;
      if (see !== shown) { shown = see; el.hidden = !see; } if (!see) return;
      t += dt; if (env.brand !== brand) look(env.brand); mode = menu ? 'menu' : m.hands || m.mode; fit(); if (mode === 'def' || mode === 'defPre') side = 'D'; else if (['pass', 'offPre', 'mesh', 'rpo'].includes(mode)) side = 'O';
      const list = menu ? null : awake(mode, side); fresh = false;
      for (const k in PAD) {
        const i = PAD[k], b = gp.buttons[i]; if (!b) continue; const v = b.value || (b.pressed ? 1 : 0), on = v > 0.3; if (on !== was[i] > 0.3) keys[k]?.classList.toggle('on', on);
        if (k === 'LT' || k === 'RT') { if (Math.abs(v - was[i]) > 0.004 || v === 0 && was[i]) r[k === 'LT' ? 'lt' : 'rt'].style.transform = `translateY(${(1 - v) * 38}px)`; }
        if (on && was[i] <= 0.3) {
          const pro = m.settings?.passing === 'pro', c = list && list.find((q) => env.pads[q.id] === k && (q.id === 'charge' ? pro : q.id !== 'sprint' || !pro || mode !== 'pass' && mode !== 'rpo')), who = c?.man && m.passing?.receivers.find((x) => x.man === c.man); fresh = true;
          if (menu) { if (k === 'A' || k === 'B') say(k, k === 'A' ? 'Select' : 'Back'); } else if (c && (!c.man || who)) say(k, who ? `To ${who.last}` : SHORT[c.id] || c.label, c.hold);
        } else if (!on && was[i] > 0.3) for (const w of [word.l, word.r]) if (w.held === k) { w.held = ''; w.until = t + HOLD; }
        was[i] = v;
      }
      stick(sticks[0], gp.axes[0] || 0, gp.axes[1] || 0, !!gp.buttons[PAD.LS]?.pressed); stick(sticks[1], gp.axes[2] || 0, gp.axes[3] || 0, !!gp.buttons[PAD.RS]?.pressed);
      if (mode !== steered && !menu && Math.hypot(gp.axes[0], gp.axes[1]) > 0.5 && word.l.until < t) { steered = mode; const what = { pass: 'Move in the pocket', run: 'Run', def: 'Chase', air: side === 'D' ? 'Chase' : 'To the ball' }[mode]; if (what) say('LSTICK', what); }
      for (const w of [word.l, word.r]) if (!w.held && w.until >= 0 && t > w.until) { w.until = -1; w.el.classList.remove('on'); }
    },
    dispose() { off?.(); el.remove(); },
  };
}
