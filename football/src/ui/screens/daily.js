// The row on the title and after a game: today's situation, one tap and it runs, and the way to the thirty others.
import { node, refs, textCell, htmlCell, classCell } from '../dom.js';
import { icon } from '../icons.js';
import { lineOf } from '../../football/moments.js';

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const date = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
/** "Wednesday, December 30", "Wed", and a leaf of the calendar. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayName = (key) => { const d = date(key); return `${DAY[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
export const leaf = (key, week = false) => { const d = date(key); return `<span class="leaf"><i>${week ? DAY[d.getDay()].slice(0, 3) : MONTH[d.getMonth()]}</i><b class="n">${d.getDate()}</b></span>`; };
/** Three stars, the ones he has in yellow. */
export const starRow = (mask) => `<span class="stars">${[0, 1, 2].map((i) => icon('star', mask >> i & 1 ? 'got' : '')).join('')}</span>`;
/** "7:42:10" until the next one. */
export const until = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
/** What fits into the row: how it stands, how long, and the weather. */
const brief = (M, wide) => { const p = lineOf(M).split(', '), sky = p.find((x) => / in /.test(x)); return [...p.slice(0, 2), wide && (sky || p[2])].filter(Boolean).join(', '); };

/** where: 'title' | 'post'. */
export function dailyTile(env, bus, nav) {
  const el = node(`<div class="day"><button class="day-now" data-ref="go" data-focus><span data-ref="leaf"></span><span class="day-t"><b>Daily drive</b><i data-ref="line"></i></span><span class="day-s"><span data-ref="stars"></span><i data-ref="more"></i></span></button>
    <button class="tile day-m" data-go="moments" data-focus>${icon('star')}<b>Moments</b><i data-ref="count"></i></button></div>`);
  const r = refs(el), page = htmlCell(r.leaf), line = textCell(r.line), stars = htmlCell(r.stars), more = textCell(r.more), count = textCell(r.count), won = classCell(el, 'won'); let T = null, at = 0;
  r.go.addEventListener('click', () => { if (!T) return; bus.emit('sound', { name: 'select' }); if (T.mask(T.day()) & 1) nav.show('daily'); else bus.emit('moment', {}); }); // done already: his days, and tomorrow's in a countdown
  return {
    el,
    update(m) {
      T = m.trials; if (!T || performance.now() < at) return; at = performance.now() + 500; const M = T.day(), mask = T.mask(M), run = T.streak;
      page(leaf(M.day)); const days = run ? `${run} day${run > 1 ? 's' : ''} in a row` : '', wait = `Next in ${until(T.wait())}`, small = env.layout.kind !== 'wide' && !env.layout.tablet, did = !!(mask & 1); /* (a phone has room for one of the two) */
      line(small && (did || run > 1) ? (did ? wait : days) : brief(M, env.layout.tablet)); stars(starRow(mask)); won(did); more(small ? '' : did ? wait : days); count(`${T.stars} of 90`);
    },
  };
}
