// The name of the game as the menus show it. The outlines live with the other marks in src/football/logos.js.
import { PAD, LEVEL, PAD_H, LEVEL_H } from '../football/logos.js';

const word = (d, h, cls) => `<svg class="${cls}" viewBox="0 0 1000 ${h}" aria-hidden="true"><path d="${d}"/></svg>`;

/** The lockup. The line between the words is an element of its own, so a screen can run it edge to edge. */
export const wordmark = () => `<h1 class="mark" aria-label="Pad Level">${word(PAD, PAD_H, 'mark-pad')}<i class="mark-line"></i>${word(LEVEL, LEVEL_H, 'mark-level')}</h1>`;
/** The same as a small sign: the station's mark on the score bar. */
export const badge = () => `${word(PAD, PAD_H, '')}<i></i>${word(LEVEL, LEVEL_H, '')}`;
