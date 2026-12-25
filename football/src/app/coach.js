// The voice in the headset: which calls fit the moment and why, what just happened, and what to learn from it.
// Everything it says comes from what the simulation really did; nothing here changes the game.
import { OFFENSE, DEFENSE, OFF, DEF } from '../football/playbook/index.js';
import { YD, toMph, toLb } from '../core/units.js';
import { speedOf } from '../sim/player.js';
import { playCard, callCard } from './cards.js';
import { routeTitle } from './hud.js';
import { lineOf } from './airtime.js';
import { rowOf } from '../football/stats.js';

const groupsOf = (list) => { const m = new Map(); for (const p of list) { if (!m.has(p.group)) m.set(p.group, []); m.get(p.group).push(p); } return [...m].map(([name, plays]) => ({ name, plays })); };
export const offenseGroups = () => groupsOf(OFFENSE).map((g) => ({ name: g.name, plays: g.plays.map(playCard) }));
export const defenseGroups = () => groupsOf(DEFENSE).map((g) => ({ name: g.name, plays: g.plays.map((c) => callCard(c)) }));

const yards = (n) => `${Math.max(1, Math.round(Math.abs(n)))} yard${Math.round(Math.abs(n)) === 1 ? '' : 's'}`;
const NTH = ['', 'first', 'second', 'third', 'fourth'];

/** What the other side has shown so far this game: counts by family. */
function habits(g, side) {
  const rows = g.box.plays.slice(-14), out = { n: 0, man: 0, two: 0, one: 0, blitz: 0, run: 0, deep: 0 };
  for (const r of rows) {
    if ((r.team ?? 0) !== side) continue; out.n++;
    const c = DEF[r.def]; if (c) { if (c.group === 'Man') out.man++; if (c.shell === 2) out.two++; else out.one++; if (c.group === 'Pressure') out.blitz++; }
    if (r.kind === 'run') out.run++; if ((r.air ?? 0) > 16) out.deep++;
  }
  return out;
}

/** Up to three calls worth making now, each with its reason. */
export function suggest(sim, side) {
  const g = sim.game, long = g.toGoYards(), red = g.yardsToGoal(), out = [];
  const add = (id, why) => { if ((side === 'O' ? OFF : DEF)[id] && !out.some((x) => x.id === id) && out.length < 3) out.push({ id, why }); };
  if (side === 'O') {
    const h = habits(g, g.possession), last = g.box.plays[g.box.plays.length - 1];
    if (red <= 3) { add('powero', `Goal to go from the ${Math.max(1, Math.round(red))}. A back, a fullback and a pulling guard: win it with mass.`); add('spacing', 'Everything happens in front of the goal line. Three receivers, one defender in between.'); }
    if (long <= 2.5) { add('duo', `${yards(long)} to get. Two double teams push the pile forward.`); add('stick', 'Short and safe: three men open inside six yards.'); add('powero', 'Pull the guard and follow him.'); }
    if (g.down >= 3 && long > 7) { add('dagger', `${yards(long)} to go: the dig breaks open right at the marker.`); add('flood', 'Three receivers at three depths on one side. One of them is past the marker.'); add('verts', 'Send four deep and make the safety choose.'); }
    if (h.n > 3 && h.man / h.n > 0.45) add('mesh', 'They keep playing man. Make them run through traffic.');
    if (h.n > 3 && h.two / h.n > 0.55) { add('izr', 'Two safeties deep again, so the box is light. Run at it.'); add('smash', 'Two deep leaves the corner alone. Put two men on it.'); }
    if (h.n > 3 && h.one / h.n > 0.6) add('verts', 'One safety in the middle of the field and two seams. He cannot cover both.');
    if (last && last.kind === 'run' && last.yards > 6) add(last.off, `${OFF[last.off].name} just went for ${Math.round(last.yards)}. Make them stop it.`);
    if (g.down === 1) { add('ozr', 'Stretch them sideways and look for one cut.'); add('curlflat', 'On time and in rhythm: one defender, two throws.'); add('izr', 'Keep it on schedule. Four yards here makes everything easier.'); }
    if (g.down === 2) { add('drive', 'The shallow cross moves the linebackers, the dig comes in behind.'); add('stick', 'An easy throw to get back on schedule.'); add('draw', 'They are ready to rush. Let them run past you.'); }
    add('slantflat', 'Quick game: the ball is out before the rush arrives.'); add('smash', 'High and low on the same corner.'); add('mesh', 'Crossers beat man and settle against zone.');
  } else {
    const h = habits(g, g.possession);
    if (g.down >= 3 && long > 7) { add('c4', `They need ${yards(long)}. Keep four deep and everything in front of you.`); add('c2man', 'Trail everybody underneath, two safeties over the top.'); add('blitz1', 'Make him throw before anyone reaches the marker.'); }
    if (long <= 2.5) { add('c1', `${yards(long)} to go. Everyone up, everyone has a man.`); add('blitz1', 'Bring the extra man and hit it in the backfield.'); add('c3sky', 'Eight near the line, three on top.'); }
    if (h.n > 3 && h.run / h.n > 0.55) add('c3sky', 'They want to run. Drop the safety into the box.');
    if (h.n > 3 && h.deep / h.n > 0.25) add('c4', 'They keep taking shots. Match every vertical.');
    if (g.down === 1) { add('c3sky', 'Sound against run and pass. Watch the seams.'); add('c4', 'Safeties read number two and carry him if he goes.'); add('c1', 'Take away the easy throw and make him beat a man.'); }
    if (g.down === 2) { add('c3buzz', 'Show two deep, then drop one into the throwing lane.'); add('c2', 'Corners sit on the quick throws outside.'); add('c1', 'Tight on everyone, one safety deep.'); }
    add('c3sky', 'Three deep, four underneath. Hard to beat for free.'); add('c4', 'Nothing over the top.'); add('c2', 'Take the flats away.');
  }
  return out;
}

/** The call sheet for the side the user plays, or null. */
export function playSheet(sim) {
  const g = sim.game, user = sim.settings.user; if (user === null || g.phase !== 'playcall') return null;
  const side = g.possession === user ? 'O' : 'D'; if (g.call[side === 'O' ? 'off' : 'def']) return null;
  const long = g.toGoYards(), goal = Math.abs(g.first) >= 45.7;
  const groups = side === 'O' ? offenseGroups() : defenseGroups();
  const kicks = side === 'O' && g.kicks ? g.kicks() : [];
  if (kicks.length) groups.unshift({ name: g.down === 4 ? 'Kick' : 'Clock', plays: kicks.map((k) => ({ id: k.id, name: k.name, formation: k.note, personnel: '', group: 'Kick', type: 'kick', note: k.note, why: k.why, players: k.players || {} })) });
  const pick = kicks.length ? [...kicks.filter((k) => k.best).map((k) => ({ id: k.id, why: k.why })), ...suggest(sim, side)].slice(0, 3) : suggest(sim, side);
  return { side, groups, suggested: pick, flip: false, title: `${NTH[g.down][0].toUpperCase()}${NTH[g.down].slice(1)} and ${goal ? 'goal' : Math.max(1, Math.round(long))}` };
}

// ---- after the whistle --------------------------------------------------------------------------------------------
const nameOf = (e) => (e ? e.last : '');

/** The card shown between plays. facts = what the session wrote down while the play ran. */
export function resultCard(sim, facts) {
  const g = sim.game, r = g.result, play = sim.play, user = sim.settings.user; if (!r) return null;
  const by = r.by >= 0 ? sim.players[r.by] : null, off = play.offTeam, y = r.yards, mineO = user === off, neutral = user === null, th = r.thrown, to = th && th.to >= 0 ? sim.players[th.to] : null, qb = sim.players[play.qb];
  const good = (v) => (neutral ? 'info' : v === mineO ? 'good' : 'bad'), gauges = [], G = (label, value, unit, min, max) => gauges.push({ label, value, unit, min, max });
  let title = '', detail = '', tone = 'info', team = off, coach = '', yd = y;
  if (r.kick) { title = r.kick.title; detail = r.kick.detail; tone = r.kick.tone === 'big' || r.kick.tone === 'flag' ? r.kick.tone : r.kick.tone === 'good' ? good(true) : r.kick.tone === 'bad' ? good(false) : 'info'; yd = undefined; if (r.kick.gauges) gauges.push(...r.kick.gauges); return { title, detail, tone, team: r.kick.team ?? off, gauges, coach: r.kick.coach || '' }; }
  if (play.quick) return play.quick === 'kneel' ? { title: 'He takes a knee', detail: g.clock > 0 ? 'The clock keeps running' : 'That is the half', tone: 'info', team: off, gauges, coach: '' } : { title: 'Spiked', detail: 'The clock stops', tone: 'info', team: off, gauges, coach: '' };
  if (r.why === 'touchdown') { title = 'Touchdown'; tone = 'big'; team = by ? by.team : off; detail = r.turnover ? `${nameOf(by)} takes it all the way back` : th ? `${nameOf(qb)} to ${nameOf(by)}, ${yards(y)}` : `${nameOf(by)}, ${yards(y)}`; }
  else if (r.why === 'safety') { title = 'Safety'; tone = 'big'; team = 1 - off; detail = `${nameOf(by)} goes down in his own end zone`; }
  else if (r.turnover) { title = r.fumble || !th ? 'Fumble' : 'Intercepted'; tone = 'big'; team = by ? by.team : 1 - off; detail = `${nameOf(by)} has it for ${sim.teams[team].city}`; yd = undefined; }
  else if (r.why === 'incomplete') { title = th && th.away ? 'Thrown away' : facts.drop ? 'Dropped' : facts.breakup >= 0 ? 'Broken up' : 'Incomplete'; detail = th && th.away ? 'No sack, no gain' : facts.breakup >= 0 ? `${nameOf(sim.players[facts.breakup])} gets a hand in, intended for ${nameOf(to)}` : `Intended for ${nameOf(to)}`; tone = good(false); yd = undefined; }
  else if (facts.sack) { title = 'Sack'; detail = `${nameOf(sim.players[facts.sack.by])} brings down ${nameOf(qb)}`; tone = good(false); }
  else if (th) { title = r.first ? 'First down' : `Complete to ${nameOf(by)}`; detail = `${nameOf(qb)} to ${nameOf(by)} on the ${routeTitle(by?.ai.routeName).toLowerCase() || 'route'}`; tone = good(y > 0 && (r.first || y >= 4)); }
  else { title = r.first ? 'First down' : y < 0.5 ? 'Stopped' : `${nameOf(by)} for ${Math.round(y)}`; detail = `${play.off.name}${facts.tackle !== undefined && facts.tackle >= 0 ? `, tackled by ${nameOf(sim.players[facts.tackle])}` : ''}`; tone = good(r.first || y >= 4); }
  if (th && !th.away && th.sep !== undefined) G('Separation at the throw', +th.sep.toFixed(1), 'yd', 0, 6);
  if (th && !th.away && facts.mph) G('Ball speed', Math.round(facts.mph), 'mph', 0, 65);
  if (th && !th.away) G('Time to throw', +th.t.toFixed(1), 's', 0, 5);
  if (!th && facts.top > 4) G('Top speed', +facts.top.toFixed(1), 'mph', 0, 23);
  if (facts.hit > 120 && gauges.length < 3) G('Hit', Math.round(facts.hit), 'N·s', 0, 900);
  if (!th && facts.contactAt !== undefined && y > 0 && gauges.length < 3) G('Yards after contact', +Math.max(0, y - facts.contactAt).toFixed(1), 'yd', 0, Math.max(6, y));
  if (r.note) detail += `. ${r.note}`;
  coach = explain(sim, r, facts, to);
  const star = facts.sack ? sim.players[facts.sack.by] : by || (facts.breakup >= 0 ? sim.players[facts.breakup] : null), row = star ? rowOf(g.box, star) : null, line = row ? lineOf(row, star.side === 'D' || r.turnover ? 'def' : th ? 'catch' : 'run') : '';
  return { title, detail, tone, yards: yd, team, gauges, coach, who: line ? { team: star.team, num: star.num, name: star.last, line } : null, star: star ? star.id : -1 };
}

/** One sentence: why it worked or did not. */
function explain(sim, r, f, to) {
  const play = sim.play, call = play.def, off = play.off, th = r.thrown; if (!call || !off) return '';
  const zone = call.group !== 'Man' && call.group !== 'Pressure';
  if (th && !th.away) {
    const open = (play.reads || []).map((id) => ({ id, o: f.openAtThrow?.get(id) })).filter((x) => x.o).sort((a, b) => b.o.open - a.o.open), best = open[0], mine = th.to >= 0 ? f.openAtThrow?.get(th.to) : null;
    if (r.turnover) return f.stare > 1.3 ? `He looked at ${nameOf(to)} for ${f.stare.toFixed(1)} seconds before the throw. The defense read his eyes.` : `${call.name} had ${nameOf(to)} covered: ${th.sep !== undefined ? th.sep.toFixed(1) : 'under two'} yards of space when the ball left his hand.`;
    if (mine && best && best.id !== th.to && best.o.open - mine.open > 0.3) return `${nameOf(sim.players[best.id])} was the open man: ${best.o.sep.toFixed(1)} yards of space on the ${routeTitle(sim.players[best.id].ai.routeName).toLowerCase()}.`;
    if (f.pressure > 0.75) return 'The rush got there first. Look for the quicker route or keep the back in to block.';
    if (r.why !== 'incomplete') return zone ? `Good window in ${call.name}: ${off.tip}` : `${nameOf(to)} beat his man against ${call.name}.`;
    return th.sep !== undefined && th.sep < 1.5 ? `Only ${th.sep.toFixed(1)} yards of space against ${call.name}. ${off.tip}` : `The space was there against ${call.name}. The throw has to be on time.`;
  }
  if (f.sack) return play.t > 3.4 ? `${play.t.toFixed(1)} seconds is a long time back there. The first read has to be decided by two and a half.` : call.group === 'Pressure' ? `${call.name} brought more than the line could block. Throw to where the extra man came from.` : 'Somebody lost his block early. Change the protection or get the ball out faster.';
  if (off.kind === 'run') {
    if (r.yards >= 8) return `${off.tip}`;
    if (r.yards < 1) return f.contactAt !== undefined && f.contactAt < 0 ? 'Hit behind the line. The defense had more men there than you had blockers.' : `${call.name} filled the hole. Count the box before the snap: seven or more, think pass.`;
    return f.broken ? `${f.broken} tackle${f.broken > 1 ? 's' : ''} broken. ${off.tip}` : off.tip;
  }
  return '';
}

/** Notes for the film room: when what happened, and whom to watch. */
export function filmNotes(sim, facts) {
  const n = [], play = sim.play, call = play.def, off = play.off; if (!off || !call) return n;
  n.push({ t: 0, text: `${off.name} against ${call.name}. ${call.tip}`, focus: play.reads?.[0] ?? -1 });
  for (const l of facts.looks || []) n.push({ t: l.t, text: `Eyes go to ${nameOf(sim.players[l.id])} on the ${routeTitle(sim.players[l.id].ai.routeName).toLowerCase()}.`, focus: l.id });
  if (facts.throwT !== undefined) { const id = play.thrown?.to ?? -1, o = facts.openAtThrow?.get(id); if (id >= 0) n.push({ t: facts.throwT, text: `The throw to ${nameOf(sim.players[id])}: ${o ? `${o.sep.toFixed(1)} yards of space` : 'on the move'}, ${Math.round(facts.mph || 0)} mph.`, focus: id }); }
  if (facts.breakT !== undefined && facts.breakT.length) for (const b of facts.breakT.slice(0, 3)) n.push({ t: b.t, text: `${nameOf(sim.players[b.by])} runs through ${nameOf(sim.players[b.from])}.`, focus: b.by });
  if (facts.hitT !== undefined && facts.hit > 150) n.push({ t: facts.hitT, text: `${nameOf(sim.players[facts.hitBy])} arrives: ${Math.round(facts.hit)} newton seconds, like stopping a ${Math.round(toLb(facts.hit / 4.47))} pound weight moving at 10 mph.`, focus: facts.hitBy });
  return n.sort((a, b) => a.t - b.t);
}

/** Collects what the cards and the film notes need while a play runs. */
export class Facts {
  constructor() { this.reset(); }
  reset() { this.drop = false; this.breakup = -1; this.sack = null; this.tackle = -1; this.hit = 0; this.hitT = undefined; this.hitBy = -1; this.mph = 0; this.top = 0; this.contactAt = undefined; this.broken = 0; this.breakT = []; this.openAtThrow = null; this.stare = 0; this.pressure = 0; this.throwT = undefined; this.looks = []; this.lastFocus = -1; }
  tick(sim, openness) {
    const g = sim.game, play = sim.play; if (g.phase !== 'live') return;
    const c = sim.carrier(); if (c && c.ai.runner) { const v = toMph(speedOf(c)); if (v > this.top) this.top = v; const B = g.box.best; if (!B.speed || v > B.speed.v) B.speed = { v, who: c.last, team: c.team }; }
    this.pressure = Math.max(this.pressure * 0.97, play.pressure || 0);
    if (c && c.id === play.qb && !c.ai.runner && play.focus !== this.lastFocus && play.focus >= 0 && play.off.kind !== 'run') { this.lastFocus = play.focus; this.looks.push({ t: play.t, id: play.focus }); }
    if (c && c.id === play.qb) this.stare = play.focusT;
  }
  event(e, sim, openness) {
    const play = sim.play;
    if (e.type === 'throw') { this.mph = toMph(e.speed); this.throwT = play.t; this.openAtThrow = new Map((play.reads || []).map((id) => [id, openness(sim, sim.players[id])])); if (e.to >= 0 && play.thrown) play.thrown.sep = this.openAtThrow.get(e.to)?.sep; }
    else if (e.type === 'drop') this.drop = true; else if (e.type === 'breakup') this.breakup = e.by; else if (e.type === 'sack') this.sack = e; else if (e.type === 'tackle') this.tackle = e.by;
    else if (e.type === 'hit') { const c = sim.carrier(); if (c && c.ai.runner && (e.a === c.id || e.b === c.id) && this.contactAt === undefined) this.contactAt = (c.p.z - play.losZ) * play.dir / YD; if (e.impulse > this.hit) { this.hit = e.impulse; this.hitT = play.t; this.hitBy = e.a; } }
    else if (e.type === 'breakTackle') { this.broken++; this.breakT.push({ t: play.t, by: e.by, from: e.from }); }
  }
}
