// The whole screen for the game. Most people meet it in a window, often a narrow one beside a chat: one press, and there is nothing
// around it but the game. Browsers allow it from a press only, and they keep the Escape key for themselves: it leaves the full
// screen and the page never hears of it. So whoever listens (onWide) is told, and a running game waits for him.
const D = document, now = () => D.fullscreenElement || D.webkitFullscreenElement || null;
export const canWide = !!(D.fullscreenEnabled || D.webkitFullscreenEnabled);
export const isWide = () => !!now();
export function wide(on = !isWide()) {
  if (!canWide || on === isWide()) return; const e = D.documentElement;
  try { (on ? (e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen()) : (D.exitFullscreen ? D.exitFullscreen() : D.webkitExitFullscreen()))?.catch?.(() => {}); } catch { /* not allowed here: the window stays */ }
}
let left = -1e9;
export const onWide = (f) => { for (const e of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(e, () => { if (!isWide()) left = performance.now(); f(isWide()); }); };
// Alt and Enter, as on every computer game. And where a browser does pass that Escape on, the same press must not close the pause it has just opened.
addEventListener('keydown', (e) => {
  if (e.altKey && e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) wide(); }
  else if (e.code === 'Escape' && performance.now() - left < 400) { e.preventDefault(); e.stopImmediatePropagation(); }
}, { capture: true });
