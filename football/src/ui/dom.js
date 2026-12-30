// Small DOM kit. The HUD is updated every rendered frame, so every write goes through a "cell" that
// remembers the last value and touches the document only when it changes. Nothing here reads layout.

let writes = 0;
/** Number of DOM writes since the page loaded: the tests and the test page watch this. */
export const domWrites = () => writes;

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function node(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** Every element marked data-ref="name", as an object. */
export function refs(root) {
  const out = {};
  if (root.dataset?.ref) out[root.dataset.ref] = root;
  for (const e of root.querySelectorAll('[data-ref]')) out[e.dataset.ref] = e;
  return out;
}

/** The words of an element. They are changed, not exchanged: for a new child the browser goes through every :has() of the style sheets again. */
export function textCell(el) {
  let last, text = null;
  return (v) => {
    if (v === last) return; last = v; writes++;
    if (text && v && text.parentNode === el) text.data = v; else { el.textContent = v; text = el.firstChild; }
  };
}

/** A number that rolls on like a counter when it changes: only transform moves, and only then. */
export function rollCell(el) {
  let last;
  return (v, roll = true) => {
    if (v === last) return; const was = last; last = v; writes++;
    if (was === undefined || !roll) { el.innerHTML = `<b>${esc(v)}</b>`; return; }
    el.innerHTML = `<b class="roll"><i>${esc(was)}</i><i>${esc(v)}</i></b>`;
  };
}

export function htmlCell(el) {
  let last;
  return (v) => { if (v !== last) { last = v; el.innerHTML = v; writes++; return true; } return false; };
}

export function classCell(el, name) {
  let last = null;
  return (on) => { on = !!on; if (on !== last) { last = on; el.classList.toggle(name, on); writes++; } };
}

export function attrCell(el, name) {
  let last;
  return (v) => {
    if (v === last) return;
    last = v; writes++;
    if (v === null || v === undefined || v === false) el.removeAttribute(name); else el.setAttribute(name, v);
  };
}

/** A length or a number that the style sheet works with. */
export function varCell(el, name) {
  let last;
  return (v) => { if (v !== last) { last = v; el.style.setProperty(name, v); writes++; } };
}

/** Position in CSS pixels. Rounded to half a pixel so a still camera costs no writes. */
export function moveCell(el) {
  let lx = NaN, ly = NaN, ls = NaN;
  return (x, y, s = 1) => {
    x = Math.round(x * 2) / 2; y = Math.round(y * 2) / 2;
    if (x === lx && y === ly && s === ls) return;
    lx = x; ly = y; ls = s; writes++;
    el.style.transform = s === 1 ? `translate3d(${x}px,${y}px,0)` : `translate3d(${x}px,${y}px,0) scale(${s})`;
  };
}

/** A thin upright box laid as a line from one point to another, both in pixels from where it stands. */
export function lineCell(el) {
  let last = '';
  return (x0, y0, x1, y1) => {
    const d = Math.hypot(x1 - x0, y1 - y0), v = d < 1 ? 'scaleY(0)' : `translate(${Math.round(x0)}px,${Math.round(y0)}px) rotate(${Math.atan2(x0 - x1, y1 - y0).toFixed(2)}rad) scaleY(${Math.round(d)})`;
    if (v !== last) { last = v; el.style.transform = v; writes++; }
  };
}

/** Slide an element by a fraction of its own width. A full-width "track" moved this way needs no layout. */
export function slideCell(el, axis = 'X', digits = 2) {
  let last = NaN;
  const k = 10 ** digits;
  return (f) => {
    const v = Math.round(f * 100 * k) / k;
    if (v === last) return;
    last = v; writes++;
    el.style.transform = `translate${axis}(${v}%)`;
  };
}

export function scaleCell(el, axis = 'X') {
  let last = NaN;
  return (f) => {
    const v = Math.round(f * 1000) / 1000;
    if (v === last) return;
    last = v; writes++;
    el.style.transform = `scale${axis}(${v})`;
  };
}

/** Restart a CSS animation class. */
export function replay(el, name) {
  el.classList.remove(name);
  void el.offsetWidth; // the one deliberate reflow: without it the browser merges the two class changes
  el.classList.add(name);
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const fixed = (v, n = 0) => (Number.isFinite(v) ? v.toFixed(n) : '0');
export { thousands } from '../core/units.js';
export const clockText = (s) => {
  s = Math.max(0, Math.ceil(s - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const ordinal = (n) => ['', '1st', '2nd', '3rd', '4th'][n] || `${n}th`;
export const quarterText = (q) => (q <= 4 ? ordinal(q) : q === 5 ? 'OT' : `${q - 4}OT`);
