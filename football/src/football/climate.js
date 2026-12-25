// The weather a game is played in, from the city and the week. Monthly normals in Fahrenheit: [low, high, share of days with
// rain or snow, share of cloudy days] for September, October, November, December, January.
const CITY = {
  POR: [[53, 76, 0.22, 0.3], [46, 63, 0.42, 0.45], [40, 53, 0.6, 0.6], [36, 47, 0.62, 0.62], [36, 47, 0.6, 0.6]],
  ORL: [[74, 90, 0.5, 0.3], [67, 85, 0.28, 0.3], [59, 79, 0.18, 0.28], [54, 74, 0.18, 0.3], [50, 71, 0.2, 0.3]],
  SAT: [[70, 90, 0.23, 0.25], [61, 82, 0.23, 0.28], [50, 71, 0.2, 0.35], [43, 64, 0.2, 0.38], [41, 63, 0.22, 0.4]],
  SLC: [[56, 80, 0.16, 0.2], [44, 65, 0.2, 0.3], [32, 49, 0.27, 0.42], [24, 38, 0.32, 0.52], [23, 38, 0.33, 0.55]],
  STL: [[61, 80, 0.25, 0.28], [49, 68, 0.27, 0.32], [38, 55, 0.3, 0.45], [28, 43, 0.3, 0.5], [24, 40, 0.3, 0.5]],
  COL: [[57, 78, 0.27, 0.3], [45, 65, 0.3, 0.38], [36, 52, 0.36, 0.52], [27, 41, 0.42, 0.6], [22, 37, 0.43, 0.6]],
  MEM: [[65, 85, 0.25, 0.25], [53, 74, 0.25, 0.28], [42, 62, 0.31, 0.4], [35, 53, 0.33, 0.48], [33, 50, 0.33, 0.48]],
  SAC: [[59, 87, 0.05, 0.12], [53, 77, 0.12, 0.2], [44, 63, 0.27, 0.42], [39, 54, 0.34, 0.5], [40, 55, 0.36, 0.52]],
};
const MONTH = ['September', 'October', 'November', 'December', 'January'], DAYS = [30, 31, 30, 31, 31];
/** Week 0 is the second Sunday of September; the championship is two weeks after the semi-finals. */
export function dateOf(week) { let d = 8 + week * 7 + (week > 14 ? 7 : 0), m = 0; while (d > DAYS[m]) d -= DAYS[m++]; return { month: m, day: d, text: `${MONTH[m]} ${d}` }; }

/** { time: 'day'|'dusk'|'night', weather: 'clear'|'cloudy'|'rain'|'snow', temp } for a game in this city this week. */
export function weatherFor(rng, team, week, slot = null) {
  const time = slot || rng.weighted(['day', 'dusk', 'night'], [5, 3, 2]), c = CITY[team][dateOf(week).month], [lo, hi, wet, cloud] = c;
  const temp = Math.round((time === 'day' ? hi - 2 : time === 'dusk' ? (lo + hi) / 2 + 2 : lo + 4) + rng.normal(0, 5.5, 1.6)), x = rng.next();
  // a wet day is not wet for all of its hours: about half of them catch the game
  const weather = x < wet * 0.55 ? (temp <= 34 ? 'snow' : 'rain') : x < wet * 0.55 + cloud ? 'cloudy' : 'clear';
  return { time, weather, temp };
}
export const WEATHER_WORD = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow' };
export const TIME_WORD = { day: 'afternoon', dusk: 'late afternoon', night: 'night' };
