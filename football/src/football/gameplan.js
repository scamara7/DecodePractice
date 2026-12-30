// The week of practice. A team picks one thing to prepare for on each side of the ball and how hard it works; when that
// call comes up in the game, the men who have seen it all week read it a little sooner. Used by the quick simulator and,
// through sim.prep, by the played game (Game.assignOffense calls it for every down).

/** Which family a defensive call belongs to. */
export function coverFamily(call) {
  if (call.group === 'Pressure') return 'pressure'; if (call.group === 'Man') return 'man';
  return Object.values(call.assign).some((a) => a && a.zone === 'deepThird') ? 'three' : 'two';
}
/** Which family an offensive call belongs to. */
export const playFamily = (play) => (play.kind === 'run' ? 'run' : play.group === 'Quick' || play.group === 'Screens' ? 'quick' : play.group === 'Shots' ? 'deep' : 'cross');

export const PRACTICE = {
  off: [
    { id: 'three', label: 'Cover 3', detail: 'Three deep, four under' }, { id: 'two', label: 'Two high', detail: 'Cover 2 and quarters' },
    { id: 'man', label: 'Man', detail: 'Cover 1 and two man' }, { id: 'pressure', label: 'The blitz', detail: 'Hot throws and pickups' },
  ],
  def: [
    { id: 'run', label: 'The run', detail: 'Fits and gaps' }, { id: 'quick', label: 'Quick game', detail: 'Slants, sticks, flats' },
    { id: 'cross', label: 'Crossers and floods', detail: 'Passing routes off' }, { id: 'deep', label: 'Deep shots', detail: 'Verticals and digs' },
  ],
  work: [
    { id: 0, label: 'Light', detail: 'Legs come back faster. Half the benefit.' }, { id: 1, label: 'Normal', detail: 'The usual week.' }, { id: 2, label: 'Hard', detail: 'Half as much again, on tired legs.' },
  ],
};
export const DEFAULT_PLAN = { off: 'three', def: 'run', work: 1, lean: 0, shots: 0 };
/** Rating points a prepared man gains on the plays he prepared for. */
export const prepPoints = (work) => [4, 8, 12][work ?? 1];

const OFF_KEYS = ['awareness', 'routeRun', 'accShort', 'accMid', 'passBlock'], DEF_KEYS = ['awareness', 'playRec', 'pursuit', 'zoneCover', 'manCover'];
/**
 * The first level, as far as the computer's men go: what they see and when, never how fast they run or how hard they hit. They are late to
 * the run and to the ball in the air, and leave a man a step more. For every down that somebody plays, after the week of practice.
 */
const LATE = 38, late = new WeakMap();
export function level(sim) {
  const s = sim.settings, first = s.difficulty === 'rookie' && s.user !== null && !s.auto;
  for (const e of sim.players) {
    if (!e.entry || e.team === s.user) continue; const base = sim.prep ? e.rt : e.entry.rt; let rt = first ? late.get(base) : base;
    if (!rt) { rt = { ...base }; for (const k of DEF_KEYS) if (rt[k] !== undefined) rt[k] = Math.max(20, rt[k] - LATE); late.set(base, rt); } e.rt = rt;
  }
}
/** plans: [home, away], null for a team that did not practise. Returns the hook the simulation calls on every down. */
export function makePrep(plans) {
  const cache = new Map();
  const sharp = (e, keys, pts) => {
    let c = cache.get(e.entry); if (!c || c.base !== e.entry.rt) { const rt = { ...e.entry.rt }; for (const k of keys) if (rt[k] !== undefined) rt[k] = Math.min(99, rt[k] + (k === 'awareness' || k === 'playRec' ? pts : pts / 2)); c = { base: e.entry.rt, rt }; cache.set(e.entry, c); }
    return c.rt;
  };
  return (sim, off, def) => {
    const o = sim.play.offTeam, A = plans[o], B = plans[1 - o], oOn = A && A.off === coverFamily(def), dOn = B && B.def === playFamily(off);
    sim.play.prep = [oOn, dOn];
    for (const e of sim.players) { if (!e.entry) continue; const on = e.team === o ? oOn : dOn; e.rt = on ? sharp(e, e.team === o ? OFF_KEYS : DEF_KEYS, prepPoints((e.team === o ? A : B).work)) : e.entry.rt; }
  };
}
