// Team colours are chosen for uniforms, not for type. These helpers pick the one that can be read.
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const luminance = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const distance = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** The first of a team's colours that reads on `ground` and does not look like `avoid`. */
export function inkOn(ground, colors, avoid = null) {
  const list = [colors.primary, colors.accent, colors.secondary, colors.dark];
  const ok = list.filter((c) => contrast(c, ground) >= 3 && (!avoid || distance(c, avoid) > 90));
  return ok[0] || list.slice().sort((a, b) => contrast(b, ground) - contrast(a, ground))[0];
}
/** Black or white, whichever reads better on this colour. */
export const bestOn = (ground) => (contrast('#0c0c0d', ground) >= contrast('#ffffff', ground) ? '#0c0c0d' : '#ffffff');
