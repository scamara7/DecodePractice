// Pictures of the buttons and keys, matched to the device in the player's hands. All of them are drawn here, for no typeface has
// the four marks of one maker and the four letters of the other at the same weight.
//
//   padGlyph('A' | 'LB' | 'RSTICK:l' ..., brand)   one button; after the colon the way a stick is pushed: u d l r, h (left and right)
//   glyph(id, device, keys, brand, pads)            the picture for a control of src/input/bindings.js
//   hint(btn, code)                                 for markup that outlives a change of device: every picture at once, css/pads.css shows one
import { CONTROL, keyName } from '../input/bindings.js';

const MARK = {
  ps: { A: '<path d="M7.7 7.7 16.3 16.3M16.3 7.7 7.7 16.3"/>', B: '<circle cx="12" cy="12" r="4.9"/>', X: '<path d="M7.7 7.7h8.6v8.6H7.7z"/>', Y: '<path d="M12 6.7 17.2 15.7H6.8z"/>' },
  xbox: { A: '<path d="M7.9 16.9 12 7.1 16.1 16.9M9.3 13.7H14.7"/>', B: '<path d="M9 7.2V16.8H13A2.55 2.55 0 0 0 13 11.7H9M9 7.2H12.5A2.25 2.25 0 0 1 12.5 11.7"/>', X: '<path d="M8.2 7.2 15.8 16.8M15.8 7.2 8.2 16.8"/>', Y: '<path d="M7.9 7.2 12 12.2 16.1 7.2M12 12.2V16.9"/>' },
};
const NAME = {
  ps: { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', LS: 'L3', RS: 'R3', START: 'Options', BACK: 'Create' },
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', LS: 'LS', RS: 'RS', START: 'Menu', BACK: 'View' },
  nin: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', LS: 'LS', RS: 'RS', START: 'Plus', BACK: 'Minus' }, // (A is the lower button here, as the browser counts them: on that one stands a B)
};
const WAYS = { UP: 'Up', DOWN: 'Down', LEFT: 'Left', RIGHT: 'Right' };
/** The name of a button in words, for lists and for people who listen. */
export const padName = (btn, brand = 'xbox') => NAME[brand]?.[btn] || (WAYS[btn] ? `D-pad ${WAYS[btn].toLowerCase()}` : btn === 'LSTICK' ? 'Left stick' : btn === 'RSTICK' ? 'Right stick' : btn || 'None');

const svg = (cls, w, title, inner) => `<svg class="pg ${cls}" viewBox="0 0 ${w} 24" style="--gw:${(w / 24).toFixed(3)}" role="img" aria-label="${title}">${inner}</svg>`;
const TIP = { u: '12 .9 15.4 5H8.6', d: '12 23.1 8.6 19H15.4', l: '.9 12 5 8.6V15.4', r: '23.1 12 19 15.4V8.6' };
const tip = (k) => `<path class="g-tip g-way" d="M${TIP[k]}z"/>`; // (outside the round piece: in the colour of the words beside it, on white paper too)

export function padGlyph(id, brand = 'xbox') {
  const [btn, way = ''] = String(id).split(':'), name = padName(btn, brand);
  if (MARK.ps[btn]) return svg(`face ${brand} ${btn}`, 24, name, `<circle class="g-b" cx="12" cy="12" r="10.7"/>${brand === 'ps' ? MARK.ps[btn] : MARK.xbox[name]}`);
  if (btn === 'LSTICK' || btn === 'RSTICK') return svg('g-st', 24, name, `<circle class="g-b" cx="12" cy="12" r="${way ? 6.6 : 10.2}"/>${way ? '' : '<circle class="g-in" cx="12" cy="12" r="6.7"/>'}<text x="12" y="${way ? 15.1 : 15.4}"${way ? ' font-size="8.6"' : ''}>${btn[0]}</text>${[...(way === 'h' ? 'lr' : way)].map(tip).join('')}`);
  if (btn === 'LS' || btn === 'RS') return svg('g-st', 24, name, `<circle class="g-b" cx="12" cy="12" r="10.2"/><path class="g-tip" d="M12 21 8.9 17.6H15.1z"/><text x="12" y="14.4" font-size="8.8">${name}</text>`);
  if (WAYS[btn]) return svg('g-dp', 24, name, `<path class="g-b" d="M8.4 1.9h7.2v6.5h6.5v7.2h-6.5v6.5H8.4v-6.5H1.9V8.4h6.5z"/><path class="g-tip" d="M${{ UP: '12 3.4 14.9 7.4H9.1', DOWN: '12 20.6 9.1 16.6H14.9', LEFT: '3.4 12 7.4 9.1V14.9', RIGHT: '20.6 12 16.6 14.9V9.1' }[btn]}z"/>`);
  if (btn === 'LB' || btn === 'RB') { const L = btn === 'LB'; return svg('g-sh', 30, name, `<path class="g-b" d="${L ? 'M2 19.5V13Q2 4.5 11 4.5H25.5Q28 4.5 28 7V19.5z' : 'M28 19.5V13Q28 4.5 19 4.5H4.5Q2 4.5 2 7V19.5z'}"/><text x="15" y="15.9">${name}</text>`); }
  if (btn === 'LT' || btn === 'RT') return svg('g-sh', 28, name, `<path class="g-b" d="M3.5 21.5V11.5Q3.5 1.8 14 1.8Q24.5 1.8 24.5 11.5V21.5z"/><text x="14" y="16">${name}</text>`);
  if (brand === 'nin' && (btn === 'START' || btn === 'BACK')) return svg('g-sm', 24, name, `<circle class="g-b" cx="12" cy="12" r="10.2"/><path d="M7.4 12h9.2${btn === 'START' ? 'M12 7.4v9.2' : ''}"/>`);
  if (btn === 'START') return svg('g-sm', 24, name, brand === 'ps' ? '<rect class="g-b" x="6.5" y="2" width="11" height="20" rx="5.5"/><path d="M9.6 8.6h4.8M9.6 12h4.8M9.6 15.4h4.8"/>' : '<circle class="g-b" cx="12" cy="12" r="10.2"/><path d="M7.4 8.2h9.2M7.4 12h9.2M7.4 15.8h9.2"/>');
  if (btn === 'BACK') return svg('g-sm', 24, name, brand === 'ps' ? '<rect class="g-b" x="6.5" y="2" width="11" height="20" rx="5.5"/><path d="M12 8.1v7.8M9.6 8.9v3M14.4 8.9v3"/>' : '<circle class="g-b" cx="12" cy="12" r="10.2"/><path d="M7.2 7.6h6.2v5.6H7.2zM10.6 13.2v3.2h6.2v-5.6h-3.4"/>');
  return `<kbd class="kb">${name}</kbd>`;
}
/** The mouse with one of its buttons down: 'l' or 'r'. */
export const mouseGlyph = (side) => svg('g-mo', 18, side === 'l' ? 'Click' : 'Right click', `<path class="g-tip" d="${side === 'l' ? 'M8.4 1.6V10H1.9V8.2A6.6 6.6 0 0 1 8.4 1.6z' : 'M9.6 1.6V10H16.1V8.2A6.6 6.6 0 0 0 9.6 1.6z'}"/><rect class="g-mb" x="1.9" y="1.6" width="14.2" height="20.8" rx="7.1"/><path class="g-mb" d="M2 10.4H16M9 1.6V10.4"/>`);
/** What a click does while the ball is on the field, if it does something: the same as that control. */
const CLICKS = { snap: 'l', kick: 'l', skill: 'l', keep: 'l', tackle: 'l', pick: 'l', catchSecure: 'l', throwAway: '', truck: 'r', hitstick: 'r', catchHigh: 'r', swat: 'r', fairCatch: 'r' };
export const keyGlyph = (code) => `<kbd class="kb">${keyName(code)}</kbd>`;
/** The way each move pushes the stick, so that the picture shows it. */
const PUSH = { jukeL: ':l', jukeR: ':r', truck: ':u', spin: ':d', hitstick: ':u', cut: ':d' };

/** The picture for a control on the current device. Touch has none: its buttons carry their own names. */
export function glyph(id, device, keys, brand, pads = null) {
  const c = CONTROL[id];
  if (!c || device === 'touch') return '';
  if (device !== 'pad') return keyGlyph(keys[id]);
  const b = pads?.[id] || c.pad; return padGlyph(b === 'RSTICK' && PUSH[id] ? b + PUSH[id] : b, brand);
}
/** The same for whoever plays now, and for somebody who has just used the mouse its button beside the key. */
export const caps = (env, id) => glyph(id, env.device, env.keys, env.brand, env.pads) + (env.mouse && env.device === 'keys' && CLICKS[id] ? mouseGlyph(CLICKS[id]) : '');
/** Do the men carry the buttons that throw to them (src/ui/badges.js)? On a big screen without touch the markers do (src/ui/markers.js); "Pro passing" has one button for all of them. */
export const badged = (env, m) => m.settings?.passing !== 'pro' && (env.device === 'touch' || env.layout.kind !== 'wide');
export const hint = (btn, code = '') => `<i class="pk" aria-hidden="true">${padGlyph(btn, 'ps')}${padGlyph(btn, 'xbox').replace('class="pg', 'class="pg xb')}${padGlyph(btn, 'nin').replace('class="pg', 'class="pg nt')}${code ? keyGlyph(code) : ''}</i>`;
