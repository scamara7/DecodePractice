// Rosters: 46 men per team, a depth chart, and the eleven that match a set of positions.
import * as Ratings from './ratings-lite.js';

const NEED = { QB: 2, HB: 3, FB: 1, WR: 6, TE: 3, T: 4, G: 3, C: 2, DE: 4, DT: 4, OLB: 3, MLB: 2, CB: 5, FS: 2, SS: 2, K: 1, P: 1, LS: 1 };
/** Who can stand in when a position has run out of bodies. */
const COVER = { FB: ['TE', 'HB'], TE: ['T', 'WR'], WR: ['HB', 'TE'], HB: ['FB', 'WR'], T: ['G'], G: ['C', 'T'], C: ['G'], DE: ['OLB', 'DT'], DT: ['DE'], OLB: ['MLB', 'DE'], MLB: ['OLB'], CB: ['FS', 'SS'], FS: ['SS', 'CB'], SS: ['FS', 'CB'], K: ['P'], P: ['K'], LS: ['C'] };

export function buildRoster(team, rng) {
  const men = [], used = new Set();
  for (const pos in NEED) for (let i = 0; i < NEED[pos]; i++) {
    const level = Math.max(58, Math.min(97, rng.normal(84 - i * 5.5, 5)));
    let e = Ratings.makePlayer(pos, level, rng, { used });
    for (let k = 0; k < 60 && used.has(e.num); k++) e = Ratings.makePlayer(pos, level, rng, { used });
    used.add(e.num); e.id = men.length; e.team = team.id; e.depth = i; e.stamina = 1;
    men.push(e);
  }
  const by = {};
  for (const m of men) (by[m.pos] ||= []).push(m);
  for (const p in by) by[p].sort((a, b) => overall(b) - overall(a));
  return { team: team.id, men, by };
}
const KEY = {
  QB: ['accShort', 'accMid', 'accDeep', 'throwPower', 'awareness'], HB: ['speed', 'elusive', 'carrying', 'trucking'], WR: ['speed', 'routeRun', 'hands', 'release'],
  TE: ['hands', 'runBlock', 'routeRun'], T: ['passBlock', 'runBlock', 'strength'], G: ['runBlock', 'passBlock', 'strength'], C: ['runBlock', 'passBlock', 'awareness'],
  DE: ['passRushPower', 'passRushFinesse', 'blockShed'], DT: ['strength', 'blockShed', 'passRushPower'], OLB: ['tackle', 'pursuit', 'zoneCover'], MLB: ['tackle', 'playRec', 'pursuit'],
  CB: ['manCover', 'zoneCover', 'speed'], FS: ['zoneCover', 'speed', 'playRec'], SS: ['tackle', 'zoneCover', 'hitPower'],
};
export function overall(m) {
  const k = KEY[m.pos] || ['strength', 'awareness'];
  return k.reduce((s, r) => s + (m.rt[r] ?? 60), 0) / k.length;
}

/** Best available men for a list of positions, no man used twice. */
export function lineup(roster, positions) {
  const used = new Set();
  return positions.map((pos) => {
    for (const p of [pos, ...(COVER[pos] || [])]) {
      const m = (roster.by[p] || []).find((q) => !used.has(q) && !q.out);
      if (m) { used.add(m); return m; }
    }
    const m = roster.men.find((q) => !used.has(q)); used.add(m); return m;
  });
}
export const starters = (roster, side) => lineup(roster, side === 'O'
  ? ['QB', 'HB', 'WR', 'WR', 'WR', 'TE', 'T', 'G', 'C', 'G', 'T']
  : ['DE', 'DT', 'DT', 'DE', 'OLB', 'MLB', 'CB', 'CB', 'CB', 'FS', 'SS']);
