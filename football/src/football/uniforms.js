// Which uniforms go on the field together. Two teams must be told apart at a glance: by a phone in the sun and by eyes that do
// not see red and green. So lightness counts most, and the trousers and helmets help a little.
export const KITS = ['home', 'away', 'alt'];
export const EARNED = ['dark', 'white', 'old', 'gold']; // every team has them, and whoever plays has to earn them (goals.js)
export const KIT_LABEL = { home: 'Home', away: 'Away', alt: 'Alternate' };

const cache = new Map();
/** Colour as [lightness, green to red, blue to yellow] in OKLab, times 100. */
export function lab(hex) {
  if (cache.has(hex)) return cache.get(hex);
  const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122 * c[0] + 0.5363 * c[1] + 0.0515 * c[2]), m = Math.cbrt(0.2119 * c[0] + 0.6807 * c[1] + 0.1074 * c[2]), s = Math.cbrt(0.0883 * c[0] + 0.2817 * c[1] + 0.63 * c[2]);
  const out = [100 * (0.2105 * l + 0.7936 * m - 0.0041 * s), 100 * (1.978 * l - 2.4286 * m + 0.4506 * s), 100 * (0.0259 * l + 0.7828 * m - 0.8087 * s)]; cache.set(hex, out); return out;
}
const apart = (p, q) => { const a = lab(p), b = lab(q); return Math.hypot((a[0] - b[0]) * 1.15, (a[1] - b[1]) * 0.5, (a[2] - b[2]) * 0.9); };
/** How far apart two uniforms look, about 0 (the same) to 80 (black and white). */
export function contrast(a, b) { return apart(a.jersey.base, b.jersey.base) * 0.86 + apart(a.pants.base, b.pants.base) * 0.08 + apart(a.helmet.shell, b.helmet.shell) * 0.06; }
export const ENOUGH = 30;
export const clash = (home, homeKit, away, awayKit) => contrast(home.uniforms[homeKit], away.uniforms[awayKit]) < ENOUGH;

/**
 * What each side wears: [home kit, away kit]. want holds wishes or null. last = whose wish came last (0 home, 1 away): his
 * stands, the other one changes if the two are hard to tell apart.
 */
export function pickKits(home, away, want = [null, null], last = 0) {
  const ok = (k) => (KITS.includes(k) || EARNED.includes(k) ? k : null), kits = [ok(want[0]) || 'home', ok(want[1]) || 'away'];
  if (!clash(home, kits[0], away, kits[1])) return kits;
  const other = 1 - last, team = other ? away : home, mine = (last ? away : home).uniforms[kits[last]];
  const order = other ? ['away', 'home', 'alt'] : ['home', 'away', 'alt'], best = order.find((k) => contrast(team.uniforms[k], mine) >= ENOUGH) || order.reduce((a, b) => (contrast(team.uniforms[b], mine) > contrast(team.uniforms[a], mine) ? b : a));
  kits[other] = best; return kits;
}

/** What a team trains in: a plain shirt in one colour, light on one side of the ball and dark on the other, grey pants, no name and no
 * stripe. The quarterback's is red: nobody hits him. */
export function practiceKit(team, light, pos) {
  const c = team.colors, dark = lab(c.primary)[0] < 72 ? c.primary : c.dark, h = team.uniforms.home, red = pos === 'QB', shirt = red ? '#B0241C' : light ? '#EDEFEF' : dark;
  return { ...h, name: 'Practice', jersey: { ...h.jersey, base: shirt, yoke: null, number: light && !red ? dark : '#F2F3F1', outline: light && !red ? dark : '#F2F3F1', sleeve: [], collar: shirt, cut: 'bands', trim: 'plain', shade: null, weave: 'none' }, pants: { base: '#A9AEB1', stripe: [], cut: 'stripe' }, socks: { base: '#EDEFEF', bands: [] }, practice: true };
}
