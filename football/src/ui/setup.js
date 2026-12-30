// What a game is set up as, kept between visits: how it is played, and the words for it. The team screen and the match page share it.
import { safeStore } from '../input/bindings.js';

const STORE = 'padlevel.match', store = safeStore();
export const LEVELS = [
  { id: 'rookie', label: 'Rookie', note: 'Wider windows, slower rush, and defenders bite on every look.' },
  { id: 'pro', label: 'Pro', note: 'Coverages play their rules. Late throws get punished.' },
  { id: 'allpro', label: 'All-Pro', note: 'They disguise it before the snap and remember what you call.' },
  { id: 'real', label: 'Real', note: 'No help at all. Physics, timing and what you can read.' },
];
export const TIMES = [['day', 'Day', 'sun'], ['dusk', 'Dusk', 'dusk'], ['night', 'Night', 'moon']], SKIES = [['clear', 'Clear', 'clear'], ['cloudy', 'Cloudy', 'cloud'], ['rain', 'Rain', 'rain'], ['snow', 'Snow', 'snow']];
const setup = { minutes: 4, difficulty: 'pro', time: 'night', weather: 'clear', watch: false };
try { const s = JSON.parse(store?.getItem(STORE) || '{}'); for (const k in setup) if (typeof s[k] === typeof setup[k]) setup[k] = s[k]; } catch { /* the usual game */ }

export const matchSetup = () => setup;
export function changeSetup(key, value) { setup[key] = value; try { store?.setItem(STORE, JSON.stringify(setup)); } catch { /* this visit only */ } }
const label = (list, id) => list.find((x) => (x.id ?? x[0]) === id), word = (list, id) => { const x = label(list, id) || list[0]; return x.label ?? x[1]; };
/** "Pro, 4-minute quarters, night, rain"; short: only how long it takes. */
export const setupLine = (short = false) => short ? setup.watch ? 'Just watch' : `${setup.minutes}-minute quarters` : [setup.watch ? 'Just watch' : word(LEVELS, setup.difficulty), `${setup.minutes}-minute quarters`, word(TIMES, setup.time).toLowerCase(), word(SKIES, setup.weather).toLowerCase()].join(', ');
/** The message that starts the game. */
export const kickoffOf = (s) => ({ home: s.home, away: s.away, kits: s.kits, userTeam: setup.watch ? null : s.user, quick: !!s.quick, minutes: setup.minutes, difficulty: setup.difficulty, time: setup.time, weather: setup.weather });
