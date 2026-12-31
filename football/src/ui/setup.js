// What a game is set up as, kept between visits: how it is played, and the words for it. The team screen and the match page share it.
import { safeStore } from '../input/bindings.js';
import { nextOn, roadOf } from '../football/road.js';

const STORE = 'padlevel.match', store = safeStore();
export const LEVELS = [
  { id: 'rookie', label: 'Rookie', note: 'Defenders read late, your runner helps himself, moves have more time.' },
  { id: 'pro', label: 'Pro', note: 'Coverages play their rules. Late throws get punished.' },
  { id: 'allpro', label: 'All-Pro', note: 'They disguise it before the snap and remember what you call.' },
  { id: 'real', label: 'Real', note: 'No help at all. Physics, timing and what you can read.' },
];
export const TIMES = [['day', 'Day', 'sun'], ['dusk', 'Dusk', 'dusk'], ['night', 'Night', 'moon']], SKIES = [['clear', 'Clear', 'clear'], ['cloudy', 'Cloudy', 'cloud'], ['rain', 'Rain', 'rain'], ['snow', 'Snow', 'snow']];
const setup = { minutes: 4, difficulty: 'rookie', own: false, won: 0, lost: 0, run: 0, time: 'night', weather: 'clear', watch: false, beat: [], lap: 0, slump: 0 }; // own: he has chosen the level himself; run: wins in a row; beat, lap: how far he is on the road; slump: losses in a row
try { const s = JSON.parse(store?.getItem(STORE) || '{}'); for (const k in setup) if (typeof s[k] === typeof setup[k]) setup[k] = s[k]; } catch { /* the usual game */ }

export const matchSetup = () => setup;
const keep = () => { try { store?.setItem(STORE, JSON.stringify(setup)); } catch { /* this visit only */ } };
export function changeSetup(key, value) { setup[key] = value; if (key === 'difficulty') setup.own = true; keep(); }
/** The road for his team: seven games (src/football/road.js). */
export const road = (own) => roadOf(own, setup.beat, setup.lap);
/** The next one of them, on the level it is played on: his own, if he has chosen one. After two losses in a row it is one easier. */
export function ahead(own) { const s = nextOn(own, setup.beat, setup.lap), k = Math.max(0, s.level - (setup.slump > 1 ? 1 : 0)); return { ...s, difficulty: setup.own ? setup.difficulty : LEVELS[k].id }; }
/** A quick game goes into his books, and what there is to say about it comes back. own, them: the two teams. Everybody begins as a rookie, and the road gets steeper; the second win makes him a pro in a full game too. */
export function book(won, own, them) {
  const was = ahead(own).difficulty; setup[won ? 'won' : 'lost']++; setup.run = won ? setup.run + 1 : 0; setup.slump = won ? 0 : setup.slump + 1; if (won && setup.won > 1 && !setup.own && setup.difficulty === 'rookie') setup.difficulty = 'pro';
  if (won && !setup.beat.includes(them)) setup.beat = [...setup.beat, them]; const all = !nextOn(own, setup.beat, setup.lap); if (all) { setup.beat = []; setup.lap++; } keep(); const now = ahead(own).difficulty;
  return all ? 'You have beaten them all' : now !== was ? `The next one is on ${word(LEVELS, now)}` : setup.run > 1 ? `${setup.run} wins in a row` : `You are ${record()}`;
}
/** "3-1", or nothing before his first game is over. */
export const record = () => (setup.won + setup.lost ? `${setup.won}-${setup.lost}` : '');
const label = (list, id) => list.find((x) => (x.id ?? x[0]) === id), word = (list, id) => { const x = label(list, id) || list[0]; return x.label ?? x[1]; };
/** "Pro, 4-minute quarters, night, rain"; short: only how long it takes. */
export const setupLine = (short = false) => short ? setup.watch ? 'Just watch' : `${setup.minutes}-minute quarters` : [setup.watch ? 'Just watch' : word(LEVELS, setup.difficulty), `${setup.minutes}-minute quarters`, word(TIMES, setup.time).toLowerCase(), word(SKIES, setup.weather).toLowerCase()].join(', ');
/** The message that starts the game. */
export const kickoffOf = (s) => ({ home: s.home, away: s.away, kits: s.kits, userTeam: setup.watch ? null : s.user, quick: !!s.quick, minutes: setup.minutes, difficulty: setup.difficulty, time: setup.time, weather: setup.weather });
