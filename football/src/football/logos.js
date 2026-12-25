// Team marks as SVG strings, shared by the UI, the helmets and the field paint.
// Placeholder geometry until the identity pass replaces it; the function signature is the contract.
import { TEAM } from './teams.js';

/**
 * @param {string} id team id
 * @param {{size?:number, mono?:string|null, bg?:string|null}} o mono = draw in one flat colour (field paint),
 *        bg = optional background disc
 * @returns {string} a complete <svg> with viewBox 0 0 100 100
 */
export function logoSVG(id, { size = 100, mono = null, bg = null } = {}) {
  const t = TEAM[id], a = mono || t.colors.primary, b = mono || t.colors.secondary;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">` +
    (bg ? `<circle cx="50" cy="50" r="50" fill="${bg}"/>` : '') +
    `<path d="M50 6 90 24v30c0 22-18 34-40 40C28 88 10 76 10 54V24Z" fill="${a}" stroke="${b}" stroke-width="5"/>` +
    `<text x="50" y="66" font-family="Archivo,Arial Black,sans-serif" font-weight="900" font-size="44" text-anchor="middle" fill="${mono ? 'none' : b}">${t.nick[0]}</text></svg>`;
}
