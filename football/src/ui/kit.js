// A team's uniform as a flat drawing, built from the same table that dresses the players in the 3D game.
// Straight on, helmet turned to show its mark and stripe. Two tones per colour, no gradients.
import { logoSVG } from '../football/logos.js';

const dark = (a) => `fill="#000" opacity="${a}"`;
const mirror = (s) => `${s}<g transform="translate(300 0) scale(-1 1)">${s}</g>`;

/**
 * @param {object} team  an entry of TEAMS      @param {'home'|'away'} which
 * @param {{num?:number|string, face?:1|-1}} o  face: which way the helmet looks, 1 = to the right
 */
export function kitSVG(team, which = 'home', { num = 21, face = 1 } = {}) {
  const u = team.uniforms[which], h = u.helmet, j = u.jersey, p = u.pants, id = `k${team.id}${which}`;

  // Everything below is the left half of the man; mirror() draws the other one.
  const leg = `<path d="M99 262C88 292 84 326 93 376H137C143 352 148 326 150 306V262Z" fill="${p.base}"/>
    <path d="M150 306C148 326 143 352 137 376H126C132 350 138 324 139 300L150 292Z" ${dark(0.17)}/>`;
  const stripes = p.stripe || [], sw = stripes.length ? Math.min(6, 13 / stripes.length) : 0;
  const side = stripes.map((c, i) => `<path d="M${(100 + i * sw).toFixed(1)} 266C${(90 + i * sw).toFixed(1)} 298 ${(87 + i * sw).toFixed(1)} 330 ${(96 + i * sw).toFixed(1)} 376" fill="none" stroke="${c}" stroke-width="${(sw + 0.5).toFixed(1)}"/>`).join('');
  const sock = `<path d="M94 374H136C141 396 135 418 128 440H104C95 418 88 396 94 374Z" fill="${u.socks.base}"/>` +
    (u.socks.bands || []).map((c, i) => `<path d="M${91.5 + i * 0.4} ${388 + i * 11}H${138.4 - i * 0.6}L${138 - i} ${395 + i * 11}H${91.6 + i}Z" fill="${c}"/>`).join('') +
    `<path d="M126 374H136C141 396 135 418 128 440H119C127 418 131 396 126 374Z" ${dark(0.17)}/>`;
  const shoe = `<path d="M103 434H129L132 448C133 457 128 461 121 461H84C76 461 74 452 80 449L99 441Z" fill="${u.shoes}"/><path d="M77 454H132C131 459 127 461 121 461H84C80 461 77 458 77 454Z" ${dark(0.35)}/>`;
  const arm = `<path d="M36 216L82 232C80 252 74 272 69 290L43 285C33 264 31 240 36 216Z" fill="${u.under}"/>
    <path d="M42 281L70 287C74 306 69 327 56 328C42 328 35 306 42 281Z" fill="${u.gloves}"/><path d="M60 234L82 232C80 252 74 272 69 290L70 300C71 316 66 327 56 328C64 300 66 262 60 234Z" ${dark(0.2)}/>`;
  const bands = (j.sleeve || []).map((c, i, all) => { const y = 218 - (all.length - i) * 10; return `<path d="M37.5 ${y - 2}Q60 ${y + 3} 84 ${y + 11}V${y + 19}Q60 ${y + 11} 36 ${y + 6}Z" fill="${c}"/>`; }).join('');

  const half = leg + side + sock + shoe + arm;
  const body = `<path d="M118 116C94 118 66 124 52 144C41 162 37 192 33 220L83 236L95 200L99 264H201L205 200L217 236L267 220C263 192 259 162 248 144C234 124 206 118 182 116L150 142Z" fill="${j.base}"/>` +
    (j.yoke ? `<path d="M118 116C94 118 66 124 52 144C46 154 42 166 40 180C70 178 98 168 116 146H184C202 168 230 178 260 180C258 166 254 154 248 144C234 124 206 118 182 116L150 142Z" fill="${j.yoke}"/>` : '') +
    mirror(bands) +
    // Pads: a fold under each one, and the shade the arms throw on the ribs.
    mirror(`<path d="M95 200C92 184 88 172 80 160C88 178 88 206 83 236Z" ${dark(0.24)}/><path d="M95 200L99 264H112C104 240 99 220 95 200Z" ${dark(0.16)}/>`) +
    `<path d="M99 252H201V264H99Z" ${dark(0.3)}/>` +
    `<path d="M114 114L150 146L186 114L194 117L150 157L106 117Z" fill="${j.collar}"/>` +
    `<text x="150" y="237" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="850" style="font-stretch:72%" font-size="86" fill="${j.number}" stroke="${j.outline}" stroke-width="6" paint-order="stroke" stroke-linejoin="round">${num}</text>`;

  let off = 0;
  const crown = (h.stripes || []).map(([c, w], i) => {
    const t = 4 + w * 13, y = off; off += t * 0.62;
    return `<path d="M-46 ${2 + y * 0.4}C-46 ${-36 + y} -18 ${-52 + y} 6 ${-52 + y}S44 ${-36 + y} 45 ${-10 + y}" fill="none" stroke="${c}" stroke-width="${i ? t * 0.55 : t}" clip-path="url(#${id}c)"/>`;
  }).reverse().join('');
  const shell = 'M6-53C-24-53-46-31-46-2C-46 13-41 25-34 32L-31 42C-29 48-25 51-19 51H-4C2 51 5 48 6 42L8 31C14 30 18 27 21 22L28 8C31 3 34 1 39 1H45C49 1 51-2 50-6C47-34 32-53 6-53Z';
  const helmet = `<g transform="translate(150 84) scale(${face} 1)">
    <path d="M22 4H44L49 12L44 38C40 46 26 50 10 48L8 30Z" fill="#14171b"/><path d="M30 6H45L47 13L44 22L28 14Z" fill="#fff" opacity=".18"/>
    <path id="${id}h" d="${shell}" fill="${h.shell}"/><clipPath id="${id}c"><use href="#${id}h"/></clipPath>${crown}
    <path d="M-46-2C-46 13-41 25-34 32L-31 42C-29 48-25 51-19 51H-4C2 51 5 48 6 42L7 35C-16 34-36 18-40-22C-44-16-46-9-46-2Z" ${dark(0.2)}/>
    <circle cx="2" cy="19" r="4.8" ${dark(0.5)}/>
    <path d="M36 2H53C58 2 60 5 59 10L54 41C53 48 49 51 43 51H18M12 30L56 28M30 40H54M47 3L42 50" fill="none" stroke="${h.mask}" stroke-width="5.2" stroke-linejoin="round" stroke-linecap="round"/>
    <g transform="translate(${face < 0 ? 12 : -28} -31) scale(${face} 1)">${logoSVG(team.id, { size: 40 })}</g></g>`;
  // A white cut-out edge, so a green jersey still stands out on a green page.
  const man = 'M99 262C88 292 84 326 93 376C88 396 95 418 103 436L99 441L80 449C74 452 76 461 84 461H121C128 461 133 457 132 448L129 436C137 414 144 370 150 306V262ZM36 216L82 232C80 252 74 272 70 290C73 306 69 327 56 328C42 328 35 306 42 284C33 264 31 240 36 216ZM118 116C94 118 66 124 52 144C41 162 37 192 33 220L83 236L95 200L99 270H150V116Z';
  const edge = `<g fill="#fff" stroke="#fff" stroke-width="13" stroke-linejoin="round">${mirror(`<path d="${man}"/>`)}<g transform="translate(150 84) scale(${face} 1)"><path d="${shell}"/><path d="M36 2H53C58 2 60 5 59 10L54 41C53 48 49 51 43 51H18Z"/></g></g>`;
  return `<svg class="kit" viewBox="0 0 300 470" aria-hidden="true">${edge}${mirror(half)}<path d="M99 258H201L202 270H98Z" fill="${u.under}"/>${body}${helmet}</svg>`;
}

/** The shirt alone with its yoke, collar, number and sleeve stripes, over a band of the pants. u: one of team.uniforms. */
export function shirtSVG(u, { num = 1 } = {}) {
  const j = u.jersey, p = u.pants, n = j.sleeve.length, w = 13 / Math.max(3, n);
  const body = 'M33 8 22 12C15 15 11 21 8 30L3 47 17 53 23 41V72H77V41L83 53 97 47 92 30C89 21 85 15 78 12L67 8C62 16 38 16 33 8Z';
  const band = (c, k) => { const t = 9.5 + (n - k) * w - w, q = t + w + 0.4, at = (m) => [`${(3 + m * 0.31).toFixed(1)} ${(47 - m).toFixed(1)}`, `${(17 + m * 0.44).toFixed(1)} ${(53.5 - m).toFixed(1)}`]; const [a, b] = at(q - 6), [d, e] = at(t - 6); return `<path d="M${a}L${b}L${e}L${d}Z" fill="${c}"/>`; };
  const sleeves = j.sleeve.map(band).join('');
  return `<svg class="shirt" viewBox="0 0 100 92" aria-hidden="true"><path d="${body}" fill="${j.base}"/>${j.yoke ? `<path d="M33 8 22 12C15 15 11 21 8 30L22 34C32 33 38 27 41 15 37 14 35 11 33 8ZM67 8 78 12C85 15 89 21 92 30L78 34C68 33 62 27 59 15 63 14 65 11 67 8Z" fill="${j.yoke}"/>` : ''}
    ${sleeves}<g transform="matrix(-1 0 0 1 100 0)">${sleeves}</g><path d="M33 8C38 16 62 16 67 8L62 6C58 11 42 11 38 6Z" fill="${j.collar}"/>
    <text x="50" y="58" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="850" style="font-stretch:80%" font-size="38" fill="${j.number}" stroke="${j.outline}" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${num}</text>
    <path d="M23 75H77V92H23Z" fill="${p.base}"/>${p.stripe.map((c, k) => `<path d="M${23 + k * 3.4} 75h3.6v17h-3.6zM${77 - (k + 1) * 3.4} 75h3.6v17h-3.6z" fill="${c}"/>`).join('')}</svg>`;
}
