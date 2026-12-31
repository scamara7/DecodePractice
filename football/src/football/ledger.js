// The league's books: what every man did, game by game and year by year, small enough to keep on a phone.
// A line of numbers is an object with the field names of stats.js; on disk it is a string such as "a22b31c245" (one letter
// for the field, then the number, noughts left out).
import { thousands } from '../core/units.js';

const FIELDS = ['cmp', 'att', 'passYds', 'passTD', 'int', 'sacked', 'car', 'rushYds', 'rushLong', 'rushTD', 'tgt', 'rec', 'recYds', 'recLong', 'recTD', 'tkl', 'tfl', 'sack', 'pick', 'pd', 'ff', 'fgm', 'fga', 'fgLong', 'xpm', 'xpa', 'punts', 'puntYds', 'g'];
const LETTER = 'abcdefghijklmnopqrstuvwxyzABCDEF';
const LONG = new Set(['rushLong', 'recLong', 'fgLong']);

export const packLine = (r) => { let s = ''; FIELDS.forEach((f, i) => { const v = Math.round(r[f] || 0); if (v) s += LETTER[i] + v; }); return s; };
export function unpackLine(s) { const o = {}; for (const m of (s || '').matchAll(/([a-zA-Z])(-?\d+)/g)) o[FIELDS[LETTER.indexOf(m[1])]] = +m[2]; return o; }
export function addLine(to, r) { for (const f of FIELDS) { const v = r[f]; if (!v) continue; to[f] = LONG.has(f) ? Math.max(to[f] || 0, Math.round(v)) : (to[f] || 0) + Math.round(v); } return to; }

/** What a team did in a game, in this order. */
const TEAM = ['plays', 'passAtt', 'comp', 'passYds', 'passTD', 'ints', 'sacks', 'sackYds', 'rushes', 'rushYds', 'rushTD', 'first', 'third', 'thirdConv', 'fourth', 'fourthConv', 'red', 'redTD', 'fumblesLost', 'fga', 'fgm', 'punts', 'penalties', 'penYds', 'poss'];
export const packTeam = (t) => TEAM.map((f) => Math.round(t[f] || 0));
export const unpackTeam = (a) => Object.fromEntries(TEAM.map((f, i) => [f, a[i] || 0]));
export const addTeam = (to, t) => { for (const f of TEAM) to[f] = (to[f] || 0) + (t[f] || 0); return to; };

/** Passer rating by the league formula: 0 to 158.3. */
export function passerRating(r) {
  if (!r.att) return 0; const c = (x) => Math.max(0, Math.min(2.375, x)), a = r.att;
  return (c(((r.cmp || 0) / a - 0.3) * 5) + c(((r.passYds || 0) / a - 3) * 0.25) + c((r.passTD || 0) / a * 20) + c(2.375 - (r.int || 0) / a * 25)) / 6 * 100;
}
/** One number for a line, so the best day, the best season and the best career can be found: roughly points added. */
export function worth(r) {
  const n = (k) => r[k] || 0;
  return n('passYds') * 0.05 + n('passTD') * 3.4 - n('int') * 4 - n('sacked') * 1.1 - (n('att') - n('cmp')) * 0.42 + n('rushYds') * 0.075 + n('rushTD') * 3 - n('car') * 0.2 + n('recYds') * 0.075 + n('recTD') * 3 + n('rec') * 0.12
    + n('tkl') * 0.5 + n('tfl') * 0.9 + n('sack') * 3.6 + n('pick') * 5.5 + n('pd') * 1.1 + n('ff') * 2.4 + n('fgm') * 0.9 - (n('fga') - n('fgm')) * 1.6;
}
const s = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** The line the way it is said: "22 of 31, 245 yards, 2 touchdowns". side: only the numbers of that kind of work. */
export function sayLine(r, short = false) {
  const n = (k) => r[k] || 0, out = [], td = (k) => (n(k) ? `, ${short ? `${n(k)} TD` : s(n(k), 'touchdown')}` : ''), y = short ? 'yds' : 'yards';
  if (n('att') > 4) out.push(`${n('cmp')} of ${n('att')}, ${thousands(n('passYds'))} ${y}${td('passTD')}${n('int') ? `, ${short ? `${n('int')} int` : s(n('int'), 'interception')}` : ''}`);
  if (n('car') > 3 || n('rushYds') > 25 || (n('car') && !out.length && !n('rec'))) out.push(`${n('car')} for ${thousands(n('rushYds'))} ${short ? 'rushing' : 'on the ground'}${td('rushTD')}`);
  if (n('rec')) out.push(`${n('rec')} for ${thousands(n('recYds'))} ${short ? 'receiving' : 'through the air'}${td('recTD')}`);
  if (!out.length && (n('tkl') || n('sack') || n('pick') || n('pd'))) out.push([n('sack') && s(n('sack'), 'sack'), n('pick') && s(n('pick'), 'interception'), n('tkl') && s(n('tkl'), 'tackle'), n('ff') && s(n('ff'), 'forced fumble'), !n('pick') && !n('sack') && n('pd') && `${n('pd')} broken up`].filter(Boolean).slice(0, 3).join(', '));
  if (!out.length && n('fga')) out.push(`${n('fgm')} of ${n('fga')} field goals, long ${n('fgLong')}`);
  if (!out.length && n('punts')) out.push(`${s(n('punts'), 'punt')}, ${(n('puntYds') / n('punts')).toFixed(1)} net`);
  return out.slice(0, 2).join('; ');
}

const rate = (a, b, d = 1) => (b ? (a / b).toFixed(d) : '0');
/** The tables of the league page. need: smallest amount of work per team game to be listed when the table is a rate. */
export const LEADERS = [
  { id: 'pass', label: 'Passing', key: 'passYds', cols: [['C-A', (r) => `${r.cmp || 0}-${r.att || 0}`], ['Yds', (r) => thousands(r.passYds || 0)], ['TD', (r) => r.passTD || 0], ['Int', (r) => r.int || 0], ['Rtg', (r) => passerRating(r).toFixed(1)]] },
  { id: 'rush', label: 'Rushing', key: 'rushYds', cols: [['Att', (r) => r.car || 0], ['Yds', (r) => thousands(r.rushYds || 0)], ['Avg', (r) => rate(r.rushYds || 0, r.car)], ['Long', (r) => r.rushLong || 0], ['TD', (r) => r.rushTD || 0]] },
  { id: 'rec', label: 'Receiving', key: 'recYds', cols: [['Rec', (r) => r.rec || 0], ['Yds', (r) => thousands(r.recYds || 0)], ['Avg', (r) => rate(r.recYds || 0, r.rec)], ['Long', (r) => r.recLong || 0], ['TD', (r) => r.recTD || 0]] },
  { id: 'sack', label: 'Sacks', key: 'sack', cols: [['Sack', (r) => r.sack || 0], ['TFL', (r) => r.tfl || 0], ['Tkl', (r) => r.tkl || 0], ['FF', (r) => r.ff || 0]] },
  { id: 'pick', label: 'Interceptions', key: 'pick', cols: [['Int', (r) => r.pick || 0], ['PD', (r) => r.pd || 0], ['Tkl', (r) => r.tkl || 0]] },
  { id: 'tkl', label: 'Tackles', key: 'tkl', cols: [['Tkl', (r) => r.tkl || 0], ['TFL', (r) => r.tfl || 0], ['Sack', (r) => r.sack || 0], ['Int', (r) => r.pick || 0]] },
  { id: 'kick', label: 'Kicking', key: 'fgm', cols: [['FG', (r) => `${r.fgm || 0}-${r.fga || 0}`], ['Long', (r) => r.fgLong || 0], ['XP', (r) => `${r.xpm || 0}-${r.xpa || 0}`], ['Pts', (r) => (r.fgm || 0) * 3 + (r.xpm || 0)]] },
];
