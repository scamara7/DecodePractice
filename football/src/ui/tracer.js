// The way of a kick at the posts, drawn into the sky behind the ball as television does it: on a phone nobody finds the ball up there.
import { node } from './dom.js';

export function createTracer() {
  const el = node('<canvas class="tracer" aria-hidden="true" hidden></canvas>'), c = el.getContext('2d');
  return {
    el,
    /** T = { n, xy: points on the glass from the foot to the ball, w, h, left: 1 while it flies, down to 0 when it fades } or null */
    update(T) {
      if (!T || T.n < 2) { if (!el.hidden) el.hidden = true; return; } if (el.hidden) { el.hidden = false; el.width = T.w; el.height = T.h; }
      const p = T.xy, n = T.n; c.clearRect(0, 0, T.w, T.h); c.lineCap = 'round'; c.strokeStyle = '#ffcc00';
      for (let i = 1; i < n; i++) { const k = i / (n - 1); c.globalAlpha = (0.12 + 0.88 * k * k) * T.left; c.lineWidth = 1.5 + 3 * k; c.beginPath(); c.moveTo(p[i * 2 - 2], p[i * 2 - 1]); c.lineTo(p[i * 2], p[i * 2 + 1]); c.stroke(); }
      c.globalAlpha = T.left; c.lineWidth = 2; c.strokeStyle = '#fff'; c.beginPath(); c.arc(p[n * 2 - 2], p[n * 2 - 1], 8, 0, 7); c.stroke();
    },
  };
}
