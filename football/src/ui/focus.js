// Moving around menus without a pointer. Arrow keys, a d-pad or a stick send 'nav' events; this picks the
// nearest focusable thing in that direction. Every menu only has to mark its controls with data-focus.
//   data-default   where focus starts        data-slider   left and right change the value ('slide' event)

const visible = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
const sign = (e) => JSON.stringify(e.dataset);

export function createFocus(getScope) {
  let lastScope = null, lastSign = '';

  const items = (scope) => [...scope.querySelectorAll('[data-focus]')].filter((e) => !e.disabled && visible(e));

  function current(scope) {
    const a = document.activeElement;
    if (a && a !== document.body && scope.contains(a)) return a;
    // The element may have been redrawn since: find its twin by its data attributes.
    return items(scope).find((e) => sign(e) === lastSign) || null;
  }
  function focus(e) {
    if (!e) return null;
    lastSign = sign(e);
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return e;
  }
  const home = (scope) => {
    const all = items(scope);
    // Never start on the button that closes the panel: Enter would only undo what was just opened.
    return focus(all.find((e) => 'default' in e.dataset) || all.find((e) => e.getAttribute('aria-label') !== 'Close') || all[0]);
  };

  function move(dir) {
    const scope = getScope();
    if (!scope) return null;
    const from = scope === lastScope ? current(scope) : null;
    lastScope = scope;
    if (!from) return home(scope);
    if (from.hasAttribute('data-slider') && (dir === 'left' || dir === 'right')) {
      from.dispatchEvent(new CustomEvent('slide', { detail: dir === 'left' ? -1 : 1, bubbles: true }));
      return from;
    }
    const a = from.getBoundingClientRect(), horizontal = dir === 'left' || dir === 'right', fwd = dir === 'right' || dir === 'down' ? 1 : -1;
    let best = null, cost = Infinity;
    for (const e of items(scope)) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      // Distance between facing edges, plus a penalty for being out of line.
      const gap = horizontal ? (fwd > 0 ? b.left - a.right : a.left - b.right) : (fwd > 0 ? b.top - a.bottom : a.top - b.bottom);
      const center = horizontal ? (b.left + b.right - a.left - a.right) * fwd / 2 : (b.top + b.bottom - a.top - a.bottom) * fwd / 2;
      if (center <= 1 || gap < -Math.min(horizontal ? a.width : a.height, horizontal ? b.width : b.height) * 0.6) continue;
      const lo = horizontal ? Math.max(a.top, b.top) : Math.max(a.left, b.left), hi = horizontal ? Math.min(a.bottom, b.bottom) : Math.min(a.right, b.right);
      const off = hi > lo ? 0 : lo - hi;
      const mid = Math.abs(horizontal ? (b.top + b.bottom - a.top - a.bottom) / 2 : (b.left + b.right - a.left - a.right) / 2);
      const k = Math.max(0, gap) + off * 3 + mid * 0.2;
      if (k < cost) { cost = k; best = e; }
    }
    return focus(best) || from;
  }
  function press() {
    const scope = getScope();
    if (!scope) return;
    const e = current(scope) || home(scope);
    if (!e) return;
    lastSign = sign(e);
    e.click();
  }
  /** A menu has just opened: whatever was chosen in the last one must not be what Enter presses in this one. */
  function reset() { lastSign = ''; lastScope = null; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }
  return { move, press, reset, home: () => { const s = getScope(); lastScope = s; return s && home(s); } };
}
