// What a game is set up as, kept between visits: how it is played, and the words for it. The team screen and the match page share it.
import { safeStore } from '../input/bindings.js';

const STORE = 'padlevel.match', store = safeStore();
export const LEVELS = [
  { id: 'rookie', label: 'Rookie', note: 'Defenders read late, your runner helps himself, moves have more time.' },
  { id: 'pro', label: 'Pro', note: 'Coverages play their rules. Late throws get punished.' },
  { id: 'allpro', label: 'All-Pro', note: 'They disguise it before the snap and remember what you call.' },
  { id: 'real', label: 'Real', note: 'No help at all. Physics, timing and what you can read.' },
];
export const TIMES = [['day', 'Day', 'sun'], ['dusk', 'Dusk', 'dusk'], ['night', 'Night', 'moon']], SKIES = [['clear', 'Clear', 'clear'], ['cloudy', 'Cloudy', 'cloud'], ['rain', 'Rain', 'rain'], ['snow', 'Snow', 'snow']];
const setup = { minutes: 4, difficulty: 'rookie', own: false, won: 0, lost: 0, run: 0, time: 'night', weather: 'clear', watch: false }; // own: he has chosen the level himself; run: wins in a row
try { const s = JSON.parse(store?.getItem(STORE) || '{}'); for (const k in setup) if (typeof s[k] === typeof setup[k]) setup[k] = s[k]; } catch { /* the usual game */ }

export const matchSetup = () => setup;
export function changeSetup(key, value) { setup[key] = value; if (key === 'difficulty') setup.own = true; try { store?.setItem(STORE, JSON.stringify(setup)); } catch { /* this visit only */ } }
/** A quick game goes into his books, and what there is to say about it comes back. Everybody begins as a rookie: the second win makes him a pro, unless he has chosen for himself. */
export function book(won) {
  setup[won ? 'won' : 'lost']++; changeSetup('run', won ? setup.run + 1 : 0);
  if (won && setup.won > 1 && !setup.own && setup.difficulty === 'rookie') { changeSetup('difficulty', 'pro'); return 'From now on you play on Pro'; }
  return setup.run > 1 ? `${setup.run} wins in a row` : `You are ${record()}`;
}
/** "3-1", or nothing before his first game is over. */
export const record = () => (setup.won + setup.lost ? `${setup.won}-${setup.lost}` : '');
const label = (list, id) => list.find((x) => (x.id ?? x[0]) === id), word = (list, id) => { const x = label(list, id) || list[0]; return x.label ?? x[1]; };
/** "Pro, 4-minute quarters, night, rain"; short: only how long it takes. */
export const setupLine = (short = false) => short ? setup.watch ? 'Just watch' : `${setup.minutes}-minute quarters` : [setup.watch ? 'Just watch' : word(LEVELS, setup.difficulty), `${setup.minutes}-minute quarters`, word(TIMES, setup.time).toLowerCase(), word(SKIES, setup.weather).toLowerCase()].join(', ');
/** The message that starts the game. */
export const kickoffOf = (s) => ({ home: s.home, away: s.away, kits: s.kits, userTeam: setup.watch ? null : s.user, quick: !!s.quick, minutes: setup.minutes, difficulty: setup.difficulty, time: setup.time, weather: setup.weather });
