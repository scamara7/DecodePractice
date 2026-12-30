// Moving around menus without a pointer. Arrow keys, a d-pad or a stick send 'nav' events; this picks the
// nearest focusable thing in that direction. Every menu only has to mark its controls with data-focus.
//   data-default   where focus starts        data-slider   left and right change the value ('slide' event)

const visible = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
const sign = (e) => JSON.stringify(e.dataset);
const rolls = (p) => p.scrollHeight > p.clientHeight + 4 && p.clientHeight > 0 && /auto|scroll/.test(getComputedStyle(p).overflowY);
/** The list that scrolls and holds it, if one does. */
const listOf = (e, scope) => { for (let p = e.parentElement; p && p !== scope.parentElement; p = p.parentElement) if (rolls(p)) return p; return null; };
const inSight = (e, list) => { const r = list.getBoundingClientRect(), b = e.getBoundingClientRect(); return b.bottom > r.top + 6 && b.top < r.bottom - 6; };

/** The next one of them that way. */
function nearest(from, dir, list) {
  const a = from.getBoundingClientRect(), horizontal = dir === 'left' || dir === 'right', fwd = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = null, cost = Infinity;
  for (const e of list) {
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
  return best;
}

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
    const flat = dir === 'left' || dir === 'right', fwd = dir === 'down' ? 1 : -1, more = (p) => rolls(p) && (fwd > 0 ? p.scrollTop + p.clientHeight < p.scrollHeight - 4 : p.scrollTop > 4), turn = (p) => { p.scrollBy({ top: fwd * p.clientHeight * 0.6, behavior: 'smooth' }); return from; };
    // A page that is only read turns first, and is left at its end.
    const text = !flat && [...scope.querySelectorAll('*')].find((p) => !p.querySelector('[data-focus]') && more(p)); if (text) return turn(text);
    // Up and down he stays in his list as long as it goes on. What has rolled out of sight in another one is not there.
    const all = items(scope), list = flat ? null : listOf(from, scope), next = list && nearest(from, dir, all.filter((e) => listOf(e, scope) === list)); if (next) return focus(next); if (list && more(list)) return turn(list);
    return focus(nearest(from, dir, all.filter((e) => { const L = listOf(e, scope); return !L || inSight(e, L); }))) || from;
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
