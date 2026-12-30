// A game put down in the middle and picked up again. It is taken while the ball is dead, when the ruling on the last play
// is known and nothing is moving: then the whole situation is a page of numbers.
const KEEP = ['quarter', 'clock', 'clockRunning', 'score', 'timeouts', 'possession', 'down', 'toGo', 'los', 'first', 'ballX', 'attack', 'receiving2', 'playNo', 'up', 'trying', 'had', 'warned', 'lastFree', 'carry'];
const copy = (x) => JSON.parse(JSON.stringify(x ?? null));

/** @returns {object|null} null when the game is not at a point where it can be put down */
export function takeSnapshot(g) {
  if (g.phase !== 'dead' && g.phase !== 'halftime') return null;
  const o = { phase: g.phase }; for (const k of KEEP) o[k] = copy(g[k]); const b = g.box, at = g.drive ? b.drives.indexOf(g.drive) : -1;
  o.box = copy({ team: b.team, line: b.line, players: [...b.players], drives: b.drives, plays: b.plays, scores: b.scores, best: b.best }); o.drive = at; return o;
}
/** Put a new simulation of the same two teams into the saved situation. The next thing that happens is the next play. */
export function restore(sim, o) {
  const g = sim.game; g.choice = null; g.kickCalled = null; g.fresh = true; sim.play.special = null; sim.play.quick = null;
  for (const k of KEEP) g[k] = copy(o[k]); g.carry = o.carry || null; g.warned = o.warned || {};
  g.box = { scores: [], ...copy(o.box), players: new Map(copy(o.box.players)) }; g.box.kicks = g.box.plays.filter((p) => p.kind === 'special'); g.drive = g.box.drives[o.drive] || null;
  g.result = null; g.sinceWhistle = 99; g.playClock = 25; sim.takeEvents();
  if (o.phase === 'halftime') g.secondHalf(); else { g.setPhase('dead'); g.next(); }
  return sim;
}
/** The same situation for the quick simulator (its `from`): only what a game on paper needs. */
export function toPaper(o) {
  const half = o.phase === 'halftime', n = o.up || {}, own = half || n.next !== 'scrimmage' ? 25 : n.spot, t = half ? 1 - o.receiving2 : n.next === 'scrimmage' ? n.t : n.next === 'try' ? 1 - n.t : 1 - (n.t ?? 0), score = [...o.score], line = o.box.line.map((l) => [...l]);
  if (n.next === 'try') { score[n.t]++; line[n.t][Math.min(line[0].length, o.quarter) - 1]++; }
  // `second` receives after halftime: whoever kicked off to start the game
  return { score, line, quarter: half ? 3 : Math.min(4, o.quarter), clock: half ? undefined : Math.max(1, o.clock), possession: half ? o.receiving2 : t, timeouts: [...o.timeouts], ytg: 100 - own, down: n.next === 'scrimmage' ? n.down || 1 : 1, togo: n.next === 'scrimmage' ? Math.max(1, Math.round(n.line - n.spot)) : 10, second: o.receiving2 };
}
