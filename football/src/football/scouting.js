// A team on one page: how good each part is against the league, its three best men, and two lines a scout would say.
import { TEAMS } from './teams.js';
import { rosterOf, overall } from './roster.js';
import { habits } from './scout.js';

// what a part of a team is made of: [positions and how many of each], said as a strength, said as a weakness
const PARTS = [
  [['QB', 1], 'quarterback'], [['WR', 3], 'receiver'], [['HB', 2], 'running back'], [['TE', 1], 'tight end'], [['T', 2, 'G', 2, 'C', 1], 'offensive line'],
  [['DE', 2, 'DT', 2], 'defensive line'], [['OLB', 1, 'MLB', 1], 'linebacker'], [['CB', 3], 'cornerback'], [['FS', 1, 'SS', 1], 'safety'],
];
const LOOKS = { 'Two high': 'two deep safeties', 'The blitz': 'the blitz', 'Cover 3': 'Cover 3', Man: 'man coverage' };
let league = null, pages = new Map();
const level = (team, list) => { let s = 0, n = 0; const by = rosterOf(team).by; for (let i = 0; i < list.length; i += 2) for (const m of by[list[i]].slice(0, list[i + 1])) { s += overall(m); n++; } return s / n; };

/** The faces of a team: the quarterback, its best man on offense and its best on defense. */
export function facesOf(team) {
  const by = rosterOf(team).by, best = (list) => list.map((p) => by[p][0]).sort((a, b) => overall(b) - overall(a))[0];
  return [by.QB[0], best(['HB', 'WR', 'TE']), best(['DE', 'DT', 'OLB', 'MLB', 'CB', 'FS', 'SS'])];
}

/** { men: [{ pos, num, last, rating }], lines: [two sentences] } */
export function scouting(team) {
  if (pages.has(team.id)) return pages.get(team.id);
  league ||= PARTS.map(([list]) => { const v = TEAMS.map((t) => level(t, list)), m = v.reduce((a, b) => a + b) / v.length; return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1]; });
  const z = PARTS.map(([list, name], i) => ({ name, z: (level(team, list) - league[i][0]) / league[i][1] })).sort((a, b) => b.z - a.z), H = habits(team.id), low = z[z.length - 1].name;
  const run = Math.round(H.run * 100), look = H.def[0].label;
  const out = {
    men: facesOf(team).map((m) => ({ pos: m.pos, num: m.num, last: m.last, rating: Math.round(overall(m)) })),
    lines: [`Best at ${z[0].name}, thinnest at ${low}.`, `Runs on ${run}% of downs, ${H.runs[0].call.name.toLowerCase()} above all. Defense: mostly ${LOOKS[look] || look.toLowerCase()}.`],
  };
  pages.set(team.id, out); return out;
}
