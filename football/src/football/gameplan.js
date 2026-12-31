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

const OFF_KEYS = ['awareness', 'routeRun', 'accShort', 'accMid', 'passBlock'], DEF_KEYS = ['awareness', 'playRec', 'pursuit', 'zoneCover', 'manCover'], HANDS = ['blockShed', 'passRushPower', 'passRushFinesse'];
/**
 * What men see and when, never how fast they run or how hard they hit. The computer's men by level: a beginner's opponents are late to the run
 * and to the ball in the air, leave a man a step more and stay in a block longer, so his holes are wider and his passer has time; the best ones read
 * it a moment sooner. And whoever defends a play that has come again
 * and again today knows it (callsheet.js, known). For every down, after the week of practice.
 */
const EYES = { rookie: -38, pro: 0, allpro: 5, real: 10 }, KNOWN = 24, sharp = new WeakMap();
export function level(sim) {
  const s = sim.settings, by = s.user !== null && !s.auto ? EYES[s.difficulty] ?? 0 : 0, k = Math.round(KNOWN * (sim.play.known || 0));
  for (const e of sim.players) {
    if (!e.entry) continue; const base = sim.prep ? e.rt : e.entry.rt, add = (e.team === s.user ? 0 : by) + (e.side === 'D' ? k : 0); if (!add) { e.rt = base; continue; }
    let M = sharp.get(base); if (!M) sharp.set(base, M = new Map()); let rt = M.get(add); if (!rt) { rt = { ...base }; for (const q of DEF_KEYS) if (rt[q] !== undefined) rt[q] = Math.max(20, Math.min(99, rt[q] + add)); if (add < 0) for (const q of HANDS) if (rt[q] !== undefined) rt[q] = Math.max(20, rt[q] - 11); M.set(add, rt); } e.rt = rt;
  }
}
/**
 * The better teams do not show what they are going to play: one deep safety hides behind the picture of two, two behind the picture of one. It costs
 * them the way they have to run when the ball is snapped. Motion makes them show it (motion.js), and so does a second look after the snap.
 */
const HIDE = { allpro: 0.35, real: 0.5 };
export function hide(sim, B, call) {
  const p = HIDE[sim.settings.difficulty], { FS, SS } = B; if (!p || !FS || !SS || call.id === 'goal' || call.id === 'prevent' || FS.assign.do === 'rush' || SS.assign.do === 'rush' || sim.game.yardsToGoal() < 22 || !sim.rng.game.chance(p)) return;
  const s = Math.sign(SS.u) || 1; if (call.shell === 1) { FS.u = -s * 7; FS.d = 12.5; SS.u = s * 7.5; SS.d = 11; } else if (call.shell === 2) { FS.u = -s * 3; FS.d = 13; SS.u = s * 7; SS.d = 9; }
}
const THIRD = [['passBlock', 16], ['strength', 6], ['routeRun', 14], ['release', 12], ['hands', 8], ['accShort', 6], ['accMid', 6], ['awareness', 8]];
/** plans: [home, away], null for a team that did not practise. focus: this week's decision (focus.js) with its team, or null. Returns the hook the simulation calls on every down. */
export function makePrep(plans, focus = null) {
  const cache = new Map();
  const ready = (e, keys, pts) => {
    let c = cache.get(e.entry); if (!c || c.base !== e.entry.rt) { const rt = { ...e.entry.rt }; for (const k of keys) if (rt[k] !== undefined) rt[k] = Math.min(99, rt[k] + (k === 'awareness' || k === 'playRec' ? pts : pts / 2)); c = { base: e.entry.rt, rt }; cache.set(e.entry, c); }
    return c.rt;
  };
  const third = new WeakMap(), better = (rt) => { let r = third.get(rt); if (!r) { r = { ...rt }; for (const [k, n] of THIRD) if (r[k] !== undefined) r[k] = Math.min(99, r[k] + n); third.set(rt, r); } return r; };
  return (sim, off, def) => {
    const o = sim.play.offTeam, A = plans[o], B = plans[1 - o], oOn = A && A.off === coverFamily(def), dOn = B && B.def === playFamily(off);
    sim.play.prep = [oOn, dOn];
    for (const e of sim.players) { if (!e.entry) continue; const on = e.team === o ? oOn : dOn; e.rt = on ? ready(e, e.team === o ? OFF_KEYS : DEF_KEYS, prepPoints((e.team === o ? A : B).work)) : e.entry.rt; }
    sim.play.fresh = false; if (!focus || focus.team !== o) return; if (focus.id === 'third' && sim.game.down >= 3) for (const e of sim.players) if (e.entry && e.team === o) e.rt = better(e.rt);
    if (focus.id === 'trick') sim.play.fresh = off.id === focus.play && !focus.used; // used: he has shown it once (src/app/career.js)
  };
}
