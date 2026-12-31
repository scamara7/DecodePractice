// Rosters: 46 men per team, a depth chart, and the eleven that match a set of positions.
import * as Ratings from './ratings.js';
import { Rng } from '../core/rng.js';

/** The 46: how many men a team carries at each position. */
export const NEED = { QB: 2, HB: 3, FB: 1, WR: 6, TE: 3, T: 4, G: 3, C: 2, DE: 4, DT: 4, OLB: 3, MLB: 2, CB: 5, FS: 2, SS: 2, K: 1, P: 1, LS: 1 };
/** Who can stand in when a position has run out of bodies. */
const COVER = { FB: ['TE', 'HB'], TE: ['T', 'WR'], WR: ['HB', 'TE'], HB: ['FB', 'WR'], T: ['G'], G: ['C', 'T'], C: ['G'], DE: ['OLB', 'DT'], DT: ['DE'], OLB: ['MLB', 'DE'], MLB: ['OLB'], CB: ['FS', 'SS'], FS: ['SS', 'CB'], SS: ['FS', 'CB'], K: ['P'], P: ['K'], LS: ['C'] };

// What each team is built around: better or worse than a normal starter, by position. It follows the style in teams.js.
const BUILT = {
  POR: { QB: 5, C: 3, FS: 4, SS: 3, HB: 1, WR: -2, DT: -3 }, ORL: { WR: 6, CB: 4, DE: 3, QB: 1, G: -4, TE: -2 },
  SAT: { HB: 6, G: 5, C: 3, DT: 5, WR: -5, CB: -2 }, SLC: { QB: 3, HB: 2, FS: 4, SS: 2, T: -2, DT: -4 },
  STL: { TE: 4, MLB: 5, SS: 4, QB: 1, CB: -2 }, COL: { T: 5, G: 3, TE: 3, DE: 5, WR: -4, FS: -2 },
  MEM: { HB: 4, TE: 3, OLB: 4, CB: 2, QB: -1, T: -3 }, SAC: { WR: 5, QB: 4, MLB: 2, CB: 1, G: -4, DT: -3, DE: -1 },
};

/** The same 46 men every time: a team is its people, not a roll of the dice. */
const made = new Map();
export function buildRoster(team) {
  const rng = new Rng(`roster:${team.id}:3`), men = [], used = { nums: new Set(), names: new Set() }, lean = BUILT[team.id] || {};
  for (const pos in NEED) for (let i = 0; i < NEED[pos]; i++) {
    const level = Math.max(58, Math.min(97, rng.normal(84.5 - i * 5.2 + (lean[pos] || 0), 4)));
    const e = Ratings.makePlayer(pos, level, rng, used);
    e.id = men.length; e.team = team.id; e.depth = i; e.stamina = 1; men.push(e);
  }
  const by = {};
  for (const m of men) (by[m.pos] ||= []).push(m);
  for (const p in by) by[p].sort((a, b) => overall(b) - overall(a));
  return { team: team.id, men, by };
}
/** For screens that only read: one shared copy per team. */
export function rosterOf(team) { if (!made.has(team.id)) made.set(team.id, buildRoster(team)); return made.get(team.id); }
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

/** Backs and the men in front of them play in turns: whoever is out of breath sits down until he has it back. */
const TURNS = { HB: 0.82, DE: 0.8, DT: 0.82, WR: 0.66, TE: 0.62 };
const blown = (m, pos) => TURNS[pos] !== undefined && (m.sits = m.stamina < (m.sits ? 0.92 * (m.top ?? 1) : TURNS[pos]));
/** Best available men for a list of positions, no man used twice. */
export function lineup(roster, positions) {
  const used = new Set();
  return positions.map((pos) => {
    for (const p of [pos, ...(COVER[pos] || [])]) {
      const L = (roster.by[p] || []).filter((q) => !used.has(q) && !q.out), m = L.find((q) => !blown(q, p)) || L[0];
      if (m) { used.add(m); return m; }
    }
    const m = roster.men.find((q) => !used.has(q)); used.add(m); return m;
  });
}
export const starters = (roster, side) => lineup(roster, side === 'O'
  ? ['QB', 'HB', 'WR', 'WR', 'WR', 'TE', 'T', 'G', 'C', 'G', 'T']
  : ['DE', 'DT', 'DT', 'DE', 'OLB', 'MLB', 'CB', 'CB', 'CB', 'FS', 'SS']);
