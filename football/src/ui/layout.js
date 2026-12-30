// One interface, three shapes of screen. The kind of layout is a data attribute the CSS keys on, and the
// whole interface is measured in rem so it grows with the screen instead of floating in the middle of it.
//
//   tall   portrait phone or tablet      1rem = 16px at 390 wide
//   short  landscape phone               1rem = 16px at 390 high
//   wide   tablet landscape and desktop  1rem = 16px at 1440 x 810, 21px at 1080p, 43px at 4K

import { clamp } from './dom.js';

export function pickLayout(w, h) {
  if (h > w * 1.02) {
    const tablet = w >= 672; // the score in one line is 42 rem wide
    return { kind: 'tall', tablet, u: tablet ? clamp(Math.min(w / 672, h / 820), 1, 4) : clamp(w / 390, 0.82, 1.2) };
  }
  if (h < 520) return { kind: 'short', tablet: false, u: clamp(Math.min(h / 380, w / 760), 0.84, 1.3) };
  return { kind: 'wide', tablet: false, u: clamp(Math.min(w / 1440, h / 810), 0.94, 6) };
}

export function watchLayout(root, onChange) {
  const html = document.documentElement;
  const before = html.style.fontSize;
  let key = '';
  const measure = () => {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight;
    const l = pickLayout(w, h);
    const k = `${l.kind}|${l.tablet}|${w}|${h}`;
    if (k === key) return;
    key = k;
    root.dataset.layout = l.kind;
    root.classList.toggle('tablet', l.tablet);
    html.style.fontSize = `${(16 * l.u).toFixed(2)}px`;
    onChange({ ...l, w, h, rem: 16 * l.u });
  };
  const ro = new ResizeObserver(measure);
  ro.observe(root);
  measure();
  return () => { ro.disconnect(); html.style.fontSize = before; };
}
