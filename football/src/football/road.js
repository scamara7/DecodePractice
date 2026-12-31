// The road: seven games, one against every other team, the strongest at the end. A win opens the next one, whoever loses meets the same
// team again. Quick games are played along it (src/ui/setup.js keeps the books). Headless, no state.
const ROAD = [
  { id: 'SAT', line: 'They run it, and run it again', time: 'night', sky: 'clear' },
  { id: 'COL', line: 'Big bodies, straight at you', time: 'day', sky: 'cloudy', away: true },
  { id: 'SLC', line: 'No huddle, no rest', time: 'dusk', sky: 'clear' },
  { id: 'STL', line: 'They wait for your mistake', time: 'night', sky: 'rain', away: true },
  { id: 'MEM', line: 'Screens, motion, misdirection', time: 'day', sky: 'clear' },
  { id: 'SAC', line: 'They throw on every down', time: 'dusk', sky: 'clear', away: true },
  { id: 'ORL', line: 'The fastest and the best', time: 'night', sky: 'clear', away: true },
];
const HOME = { id: 'POR', line: 'Short throws, on time' };       // takes the place of the team he plays himself
const LEVEL = [[0, 0, 1, 1, 1, 1, 2], [1, 2, 2, 2, 2, 2, 3], [2, 3, 3, 3, 3, 3, 3]], SKY = [null, ['cloudy', 'rain', 'clear', 'snow', 'clear', 'cloudy', 'snow'], ['clear', 'clear', 'rain', 'clear', 'snow', 'rain', 'clear']];

/** The seven games for a team. beat: ids he has beaten; lap: how often he has been to the end; the level counts from 0, rookie. */
export function roadOf(own, beat = [], lap = 0) {
  const L = ROAD.map((s, i) => { const o = s.id === own ? { ...s, ...HOME } : { ...s }, k = Math.min(lap, 2); o.n = i + 1; o.away = !!s.away; o.level = LEVEL[k][i]; if (k) o.sky = SKY[k][i]; o.done = beat.includes(o.id); return o; });
  const next = L.find((s) => !s.done); if (next) next.next = true; return L;
}
/** How a team plays, in one line. */
export const styleOf = (id) => (ROAD.find((s) => s.id === id) || HOME).line;
/** The next one of them, or null when all are beaten. */
export const nextOn = (own, beat, lap) => roadOf(own, beat, lap).find((s) => s.next) || null;
