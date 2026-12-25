// The two controls every settings page is made of: a row of choices, and a slider that is a ruler.
import { node, esc, clamp } from './dom.js';
import { rulerSVG } from './ruler.js';

/** options: [{ id, label, icon }]. Returns markup; clicks carry data-set (the key) and data-val. */
export const segment = (key, options, value, cls = '') => `<div class="seg ${cls}" role="group">` +
  options.map((o) => `<button data-set="${key}" data-val="${esc(o.id)}" data-focus class="${String(o.id) === String(value) ? 'on' : ''}" aria-pressed="${String(o.id) === String(value)}">${o.icon || ''}${esc(o.label)}</button>`).join('') + '</div>';

export const field = (label, control, note = '', id = '') => `<div class="field-row"${id ? ` data-row="${id}"` : ''}><div class="field-l"><b>${label}</b>${note ? `<p>${note}</p>` : ''}</div>${control}</div>`;

export const toggle = (key, on, labels = ['Off', 'On']) => segment(key, [{ id: 0, label: labels[0] }, { id: 1, label: labels[1] }], on ? 1 : 0, 'two');

/** A slider you read like a ruler. fmt(value) writes the number beside it. */
export function slider({ key, value, min = 0, max = 1, step = 0.05, major = (max - min) / 4, fmt = (v) => `${Math.round(v * 100)}`, onInput }) {
  const el = node(`<div class="slide" data-key="${key}"><div class="slide-r" role="slider" tabindex="0" data-focus data-slider aria-valuemin="${min}" aria-valuemax="${max}" aria-label="${key}">
    ${rulerSVG({ from: min, to: max, minor: step, mid: major, major, h: 16, len: [0.4, 1, 1] })}<div class="slide-f"><u></u></div><div class="slide-t"><s></s></div></div><b class="n"></b></div>`);
  const bar = el.querySelector('.slide-r'), fill = el.querySelector('u'), thumb = el.querySelector('.slide-t'), text = el.querySelector('b');
  let v = NaN, dragging = false;
  function set(x, tell = true) {
    x = clamp(Math.round((x - min) / step) * step + min, min, max);
    if (Math.abs(x - v) < 1e-9) return;
    v = x;
    const f = (v - min) / (max - min);
    fill.style.transform = `scaleX(${f.toFixed(4)})`; thumb.style.transform = `translateX(${(f * 100).toFixed(2)}%)`;
    text.textContent = fmt(v); bar.setAttribute('aria-valuenow', v.toFixed(2));
    if (tell) onInput(+v.toFixed(4));
  }
  const at = (e) => { const b = bar.getBoundingClientRect(); set(min + (e.clientX - b.left) / b.width * (max - min)); };
  bar.addEventListener('pointerdown', (e) => { dragging = true; bar.setPointerCapture?.(e.pointerId); at(e); });
  bar.addEventListener('pointermove', (e) => { if (dragging) at(e); });
  bar.addEventListener('pointerup', () => { dragging = false; });
  bar.addEventListener('pointercancel', () => { dragging = false; });
  bar.addEventListener('slide', (e) => set(v + e.detail * step * (step < (max - min) / 24 ? 2 : 1)));
  set(value, false);
  return { el, set: (x) => { if (!dragging) set(x, false); } };
}
