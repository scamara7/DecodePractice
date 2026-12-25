// The ruler: the one instrument the whole interface is built around. A football field already is a ruler
// (a tick every yard, a number every ten), so yards, seconds, miles per hour and pounds are all read off
// the same kind of scale. Ticks are one SVG path stretched to its box; strokes do not scale.

/**
 * @param {object} o  from, to: range. minor, mid, major: tick steps in units. h: height in px units of the
 *   viewBox. side 'bottom'|'top'. label(v) -> text or '' (drawn as HTML so the type is never stretched).
 */
export function rulerSVG({ from = 0, to = 100, minor = 1, mid = 5, major = 10, h = 24, side = 'bottom', len = [0.3, 0.46, 0.62] }) {
  const span = to - from;
  let thin = '', bold = '';
  const n = Math.round(span / minor);
  for (let i = 0; i <= n; i++) {
    const v = from + i * minor;
    const isMajor = near(v, major), isMid = near(v, mid);
    const L = h * (isMajor ? len[2] : isMid ? len[1] : len[0]);
    const x = ((v - from) / span * 1000).toFixed(2);
    const seg = side === 'bottom' ? `M${x} ${h}V${(h - L).toFixed(1)}` : `M${x} 0V${L.toFixed(1)}`;
    if (isMajor) bold += seg; else thin += seg;
  }
  return `<svg class="ticks" viewBox="0 0 1000 ${h}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path class="t1" d="${thin}"/><path class="t2" d="${bold}"/></svg>`;
}

export function rulerLabels({ from = 0, to = 100, major = 10, label = (v) => v }) {
  const span = to - from;
  let out = '';
  for (let v = Math.ceil(from / major) * major; v <= to + 1e-6; v += major) {
    const text = label(v);
    if (text === '' || text === null || text === undefined) continue;
    out += `<b style="left:${((v - from) / span * 100).toFixed(3)}%">${text}</b>`;
  }
  return `<div class="nums">${out}</div>`;
}

const near = (v, step) => { const r = v / step; return Math.abs(r - Math.round(r)) < 1e-6; };

/** A number standing on its own ruler: the block every measurement in the game is shown with. */
export function gaugeHTML({ value, unit, label, min = 0, max = 100, major = (max - min) / 4, minor = major / 5, cls = '' }) {
  const f = Math.max(0, Math.min(1, (parseFloat(String(value).replace(/,/g, '')) - min) / (max - min)));
  return `<div class="gauge ${cls}"><div class="gauge-v"><b class="n">${value}</b><i>${unit || ''}</i></div>` +
    `<div class="gauge-r">${rulerSVG({ from: min, to: max, minor, mid: major, major, h: 10, len: [0.5, 1, 1] })}` +
    `<div class="gauge-m" style="transform:translateX(${(f * 100).toFixed(1)}%)"><s></s></div></div>` +
    `<span>${label}</span></div>`;
}
