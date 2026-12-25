// Button and key pictures for the prompts, matched to the device in the player's hands.
import { CONTROL, keyName } from '../input/bindings.js';

// PlayStation marks are drawn, not typed: no font has all four at the same weight.
const PS = {
  A: '<path d="M6 6 18 18M18 6 6 18"/>', B: '<circle cx="12" cy="12" r="7"/>',
  X: '<path d="M5.5 5.5h13v13h-13z"/>', Y: '<path d="M12 4.5 20 18.5H4z"/>',
};
const PS_NAME = { LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', START: 'Options', BACK: 'Share' };
const XB_NAME = { START: 'Menu', BACK: 'View' };

export function padGlyph(btn, brand = 'xbox') {
  if (btn === 'LSTICK' || btn === 'RSTICK') return `<kbd class="kb stick-k"><i></i>${btn[0]}</kbd>`;
  if (brand === 'ps' && PS[btn]) return `<kbd class="kb face"><svg viewBox="0 0 24 24" aria-label="${{ A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle' }[btn]}">${PS[btn]}</svg></kbd>`;
  if ('ABXY'.includes(btn)) return `<kbd class="kb face">${btn}</kbd>`;
  const name = (brand === 'ps' ? PS_NAME : XB_NAME)[btn] || { UP: '↑', DOWN: '↓', LEFT: 'Left', RIGHT: 'Right' }[btn] || btn;
  return `<kbd class="kb">${name}</kbd>`;
}
export const keyGlyph = (code) => `<kbd class="kb">${keyName(code)}</kbd>`;

/** The picture for a control on the current device. Touch has none: its buttons carry their own names. */
export function glyph(id, device, keys, brand) {
  const c = CONTROL[id];
  if (!c || device === 'touch') return '';
  if (device === 'pad') return padGlyph(c.pad, brand);
  return keyGlyph(keys[id]);
}
