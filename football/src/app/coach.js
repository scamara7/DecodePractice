// The voice in the headset: which calls fit the moment and why, what just happened, and what to learn from it.
// Everything it says comes from what the simulation really did; nothing here changes the game.
import { OFFENSE, DEFENSE, DEF, VERSUS } from '../football/playbook/index.js';
import { suggest, withKick } from '../football/advice.js';
import { YD, toMph, toLb, thousands } from '../core/units.js';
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

/** The call sheet for the side the user plays, or null. */
export function playSheet(sim) {
  const g = sim.game, user = sim.settings.user; if (user === null || g.phase !== 'playcall') return null;
  const side = g.possession === user ? 'O' : 'D'; if (g.call[side === 'O' ? 'off' : 'def']) return null;
  const long = g.toGoYards(), goal = Math.abs(g.first) >= 45.7;
  const only = side === 'O' && sim.settings.only, all = side === 'O' ? offenseGroups() : defenseGroups(), groups = only ? [{ name: 'Only these', plays: all.flatMap((x) => x.plays).filter((p) => only.includes(p.id)) }] : all, best = g.lined && g.advice || suggest(sim, side); // the men stand in the look of the first of them already
  const kicks = side === 'O' && g.kicks ? g.kicks() : [];
  if (kicks.length) groups.unshift({ name: g.down === 4 ? 'Kick' : 'Clock', plays: kicks.map((k) => ({ id: k.id, name: k.name, formation: k.note, personnel: '', group: 'Kick', type: 'kick', note: k.note, why: k.why, players: k.players || {} })) });
  const pick = withKick(g, kicks, best);
  return { side, groups, suggested: pick, flip: false, title: `${NTH[g.down][0].toUpperCase()}${NTH[g.down].slice(1)} and ${goal ? 'goal' : Math.max(1, Math.round(long))}` };
}

/** What came of the part of their drive that was only told: the line over the next cards. */
export function toldCard(g) {
  const P = g.told, x = P && (P.rows.find((r) => r.td || r.back) || P.rows.at(-1)); if (!x) return null; const n = P.plays, pts = x.points ? x.points[0] + x.points[1] : 0;
  return { title: P.end.stopped ? `${x.text}${x.y > 0 && x.how !== 'flag' ? ` for ${Math.round(x.y)}` : ''}` : x.text, detail: '', tone: pts ? (x.points[g.sim.settings.user] > 0 ? 'good' : 'bad') : P.end.stopped ? 'info' : 'good', team: P.team, gauges: [], coach: '', note: n > 1 ? `${n} plays, ${Math.round(P.yards)} yards` : '' };
}

/** The end of a half is near: what this drive has to do. Yellow, over the first cards of it. */
export function stakes(sim) {
  const g = sim.game, u = sim.settings.user, over = g.quarter > 4; if (u === null || sim.settings.practice || g.trying !== null || !over && (g.quarter !== 4 || g.clock > (sim.settings.quick ? 60 : 120))) return null;
  const mine = g.possession === u, d = g.score[u] - g.score[1 - u], tie = over ? 'keeps you in it' : 'ties it';
  const line = mine ? d < -8 ? `You need ${d < -16 ? 'three' : 'two'} scores.` : d === -8 ? `A touchdown and two points ${over ? 'keep you in it' : 'tie it'}.` : d === -7 ? `A touchdown ${tie}.` : d < -3 ? 'Only a touchdown wins it.' : d === -3 ? `A field goal ${tie}. A touchdown wins it.` : d < 0 ? 'A field goal wins it.' : d === 0 ? 'Any score wins it.' : d < 9 ? 'Keep the ball and it is over.' : ''
    : d > 0 && d < 9 ? 'One stop wins it.' : d === 0 ? 'Stop them here.' : d < 0 && d > -17 ? 'You need the ball back.' : '';
  return line ? { type: 'strip', hot: true, team: u, title: over ? 'Overtime' : sim.settings.quick ? 'Last minute' : 'Two minutes left', line } : null; // (how many seconds are left the bar above it says, and it goes on counting)
}

// ---- after the whistle --------------------------------------------------------------------------------------------
const nameOf = (e) => (e ? e.last : '');

/** The card shown between plays. facts = what the session wrote down while the play ran. */
export function resultCard(sim, facts) {
  const g = sim.game, r = g.result, play = sim.play, user = sim.settings.user; if (!r) return null;
  const by = r.by >= 0 ? sim.players[r.by] : null, off = play.offTeam, y = r.yards, mineO = user === off, neutral = user === null, th = r.thrown, to = th && th.to >= 0 ? sim.players[th.to] : null, qb = sim.players[play.qb];
  const good = (v) => (neutral ? 'info' : v === mineO ? 'good' : 'bad'), gauges = [], G = (label, value, unit, min, max) => gauges.push({ label, value, unit, min, max });
  let title = '', detail = '', tone = 'info', team = off, coach = '', yd = y, two = false;
  if (r.kick) { title = r.kick.title; detail = r.kick.detail; tone = r.kick.tone === 'big' || r.kick.tone === 'flag' ? r.kick.tone : r.kick.tone === 'good' ? good(true) : r.kick.tone === 'bad' ? good(false) : 'info'; yd = undefined; if (r.kick.gauges) gauges.push(...r.kick.gauges); return { title, detail, tone, team: r.kick.team ?? off, gauges, coach: r.kick.coach || '' }; }
  if (play.quick) return play.quick === 'kneel' ? { title: 'He takes a knee', detail: g.clock > 0 ? 'The clock keeps running' : 'That is the half', tone: 'info', team: off, gauges, coach: '' } : { title: 'Spiked', detail: 'The clock stops', tone: 'info', team: off, gauges, coach: '' };
  if (r.why === 'touchdown') { title = 'Touchdown'; tone = 'big'; team = by ? by.team : off; two = !!sim.settings.quick && team === user; detail = r.turnover ? `${nameOf(by)} takes it all the way back` : th ? `${nameOf(qb)} to ${nameOf(by)}, ${yards(y)}` : `${nameOf(by)}, ${yards(y)}`; }
  else if (r.why === 'safety') { title = 'Safety'; tone = 'big'; team = 1 - off; detail = `${nameOf(by)} goes down in his own end zone`; }
  else if (r.turnover) { title = r.fumble || !th ? 'Fumble' : 'Intercepted'; tone = 'big'; team = by ? by.team : 1 - off; detail = `${nameOf(by)} has it for ${sim.teams[team].city}`; yd = undefined; }
  else if (r.why === 'incomplete') { title = th && th.away ? 'Thrown away' : facts.out >= 0 ? 'Out of bounds' : facts.drop ? 'Dropped' : facts.breakup >= 0 ? 'Broken up' : 'Incomplete'; detail = th && th.away ? 'No sack, no gain' : facts.out >= 0 ? `${nameOf(sim.players[facts.out])} has it, but not inside the lines` : facts.breakup >= 0 ? `${nameOf(sim.players[facts.breakup])} gets a hand in, intended for ${nameOf(to)}` : `Intended for ${nameOf(to)}`; tone = good(false); yd = undefined; }
  else if (facts.sack) { title = 'Sack'; detail = `${nameOf(sim.players[facts.sack.by])} brings down ${nameOf(qb)}`; tone = good(false); }
  else if (th) { title = r.first ? 'First down' : `Complete to ${nameOf(by)}`; detail = `${nameOf(qb)} to ${nameOf(by)} on the ${routeTitle(by?.ai.routeName).toLowerCase() || 'route'}`; tone = good(y > 0 && (r.first || y >= 4)); }
  else { title = r.first ? 'First down' : y < 0.5 ? 'Stopped' : `${nameOf(by)} runs`; detail = `${play.off.name}${facts.tackle !== undefined && facts.tackle >= 0 ? `, tackled by ${nameOf(sim.players[facts.tackle])}` : ''}`; tone = good(r.first || y >= 4); }
  if (th && !th.away && th.sep !== undefined) G('Separation', +th.sep.toFixed(1), 'yd', 0, 6);
  if (th && !th.away && facts.mph) G('Ball speed', Math.round(facts.mph), 'mph', 0, 65);
  if (th && !th.away) G('Time to throw', +th.t.toFixed(1), 's', 0, 5);
  if (!th && facts.top > 4) G('Top speed', +facts.top.toFixed(1), 'mph', 0, 23);
  if (facts.hit > 120 && gauges.length < 3) G('Hit force', thousands(facts.force), 'lb', 0, 2400);
  if (!th && facts.contactAt !== undefined && y > 0 && gauges.length < 3) G('After contact', +Math.max(0, y - facts.contactAt).toFixed(1), 'yd', 0, Math.max(6, y));
  if (r.note) detail += `. ${r.note}`;
  coach = explain(sim, r, facts, to);
  const star = facts.sack ? sim.players[facts.sack.by] : by || (facts.breakup >= 0 ? sim.players[facts.breakup] : null), row = star ? rowOf(g.box, star) : null, line = row ? lineOf(row, star.side === 'D' || r.turnover ? 'def' : th ? 'catch' : 'run') : '';
  const up = next(g, r, off); return { title, detail, up: up && r.note ? `${up}. ${r.note}` : up, tone, yards: yd, team, gauges, coach, two, again: again(sim), who: line ? { team: star.team, num: star.num, name: star.last, line } : null, star: star ? star.id : -1 };
}

/** What stands under the big number for the second in which it is seen: the next down, or who made the new one. */
function next(g, r, off) {
  const n = g.up, by = r.by >= 0 ? nameOf(g.sim.players[r.by]) : ''; if (!n || n.next !== 'scrimmage' || n.t !== off || r.kick || r.turnover) return ''; if (r.first) return r.thrown ? `Caught by ${by}` : `${by} runs`;
  const to = n.line - n.spot; return `${['', '1st', '2nd', '3rd', '4th'][n.down]} & ${n.line >= 100 ? 'goal' : to < 0.5 ? 'inches' : Math.max(1, Math.round(to))}`;
}

/** The same call once more, when the same men line up again: on offense that is a no-huddle, on defense it saves a look at the sheet. */
function again(sim) {
  const g = sim.game, n = g.up, P = sim.play, user = sim.settings.user; if (!n || user === null || sim.settings.practice || n.next !== 'scrimmage' || n.t !== P.offTeam || n.fresh || n.down > 3 || g.clock <= 0 || g.trying !== null || P.special || P.quick || !P.off || !P.def) return null;
  return user === P.offTeam ? { id: P.off.id, flip: !!P.flip, label: 'No huddle', side: 'O' } : { id: P.def.id, flip: false, label: 'Same call', side: 'D' };
}

/** One sentence: why it worked or did not. */
function explain(sim, r, f, to) {
  const play = sim.play, call = play.def, off = play.off, th = r.thrown; if (!call || !off) return '';
  if (play.known > 0.55 && r.yards < 4 && sim.settings.user === play.offTeam) return `They have seen ${off.name} too often today, and ${call.name} was waiting for it. Show them something else first.`;
  // Some calls are made for some plays. Which ones is measured, not guessed (VERSUS): the one thing a beginner cannot see on the field
  const V = VERSUS[off.id], mine = sim.settings.user === play.offTeam, stops = V && V[1].includes(call.id), names = (L) => L.map((x) => x.name).join(' or ');
  if (V && !mine && r.yards < 3 && stops) return `${call.name} is the call against ${off.name}.`;
  if (V && !mine && r.yards > 9 && V[0].includes(call.id)) return `${off.name} is made for ${call.name}. When you expect it, ${names(V[1].map((id) => DEF[id]))} takes it away.`;
  const wrong = () => { const up = OFFENSE.filter((p) => p.kind === off.kind && VERSUS[p.id]?.[0].includes(call.id)).slice(0, 2); return `${call.name} takes ${off.name} away.${up.length ? ` Against it, try ${names(up)}.` : ''}`; };
  const O = off.option, K = O && play.key >= 0 ? sim.players[play.key] : null; if (K) { // he read one man: was it the right answer?
    const came = K.ai.crash, who = `${K.num} ${nameOf(K)}`;
    if (play.kept !== undefined) return came ? `${who} ran after the back, so the way round him was free. Right read.` : `${who} had waited for that. When he stays outside, the back is the one to have it.`;
    if (play.pulled !== undefined) return came ? `${who} stepped up for the run and left the window behind him. Right read.` : `${who} had stayed where he was. Then the run is the better half of the play.`;
    return came ? `${who} went for the back. Next time ${O.keep ? 'pull it out and go where he came from' : 'throw it over his head'}.` : `${who} waited for the quarterback, so the back had one man less to beat.`;
  }
  const zone = call.group !== 'Man' && call.group !== 'Pressure';
  if (th && !th.away) {
    const open = (play.reads || []).map((id) => ({ id, o: f.openAtThrow?.get(id) })).filter((x) => x.o).sort((a, b) => b.o.open - a.o.open), best = open[0], mine = th.to >= 0 ? f.openAtThrow?.get(th.to) : null;
    if (r.turnover && th.sep > 2.4 && f.stare <= 1.3) return `${nameOf(to)} was open when the ball left. ${nameOf(sim.players[r.by])} read the throw and got there first.`;
    if (r.turnover) return f.stare > 1.3 ? `He looked at ${nameOf(to)} for ${f.stare.toFixed(1)} seconds before the throw. The defense read his eyes.` : `${call.name} had ${nameOf(to)} covered: ${th.sep !== undefined ? th.sep.toFixed(1) : 'under two'} yards of space when the ball left his hand.`;
    const won = r.why === 'touchdown' || r.first || r.yards >= 6; // it worked: then say why, not what else there was
    const C = f.cleared, under = C && (!won && mine && best && best.id !== th.to && best.id !== C.by && best.o.open - mine.open > 0.3 ? best : mine && mine.sep > 2 ? { id: th.to, o: mine } : null), U = under && sim.players[under.id]; // the deep man is never there to catch it: say what he did for the others
    if (U && C) return `${call.name}: ${nameOf(sim.players[C.by])} went deep and took ${sim.players[C.took].num} with him. The ${routeTitle(U.ai.routeName).toLowerCase() || 'man'} under it ${under.o.sep > 9 ? 'had nobody near' : `${under.id === th.to ? 'had' : 'was open:'} ${under.o.sep.toFixed(1)} yards of space`}.`;
    if (!won && mine && best && best.id !== th.to && best.o.open - mine.open > 0.3) return `${nameOf(sim.players[best.id])} was the open man: ${best.o.sep.toFixed(1)} yards of space${sim.players[best.id].ai.routeName ? ` on the ${routeTitle(sim.players[best.id].ai.routeName).toLowerCase()}` : ''}.`;
    if (!won && f.pressure > 0.75) return 'The rush got there first. Look for the quicker route or keep the back in to block.';
    if (r.why !== 'incomplete') return zone ? `Good window in ${call.name}: ${off.tip}` : `${nameOf(to)} beat his man against ${call.name}.`;
    if (mine && stops) return wrong();
    return th.sep !== undefined && th.sep < 1.5 ? `Only ${th.sep.toFixed(1)} yards of space against ${call.name}. ${off.tip}` : `The space was there against ${call.name}. The throw has to be on time.`;
  }
  if (f.sack) return play.t > 3.4 ? `${play.t.toFixed(1)} seconds is a long time back there. The first read has to be decided by two and a half.` : call.group === 'Pressure' ? `${call.name} brought more than the line could block. Throw to where the extra man came from.` : 'Somebody lost his block early. Change the protection or get the ball out faster.';
  if (off.kind === 'run') {
    if (r.yards >= 8) return `${off.tip}`;
    if (r.yards < 1 && mine && stops) return wrong();
    if (r.yards < 1) return f.contactAt !== undefined && f.contactAt < 0 ? 'Hit behind the line. The defense had more men there than you had blockers.' : `${call.name} filled the hole. Count the box before the snap: seven or more, think pass.`;
    return f.broken ? `${f.broken} tackle${f.broken > 1 ? 's' : ''} broken. ${off.tip}` : off.tip;
  }
  return '';
}

/** Notes for the film room: when what happened, and whom to watch. */
export function filmNotes(sim, facts) {
  const n = [], play = sim.play, call = play.def, off = play.off; if (!off || !call) return n;
  n.push({ t: 0, text: `${off.name} against ${call.name}. ${call.tip}`, focus: play.reads?.[0] ?? -1 });
  for (const l of facts.looks || []) { const on = routeTitle(sim.players[l.id].ai.routeName).toLowerCase(); n.push({ t: l.t, text: `Eyes go to ${nameOf(sim.players[l.id])}${on ? ` on the ${on}` : ''}.`, focus: l.id }); }
  if (facts.throwT !== undefined) { const id = play.thrown?.to ?? -1, o = facts.openAtThrow?.get(id); if (id >= 0) n.push({ t: facts.throwT, text: `The throw to ${nameOf(sim.players[id])}: ${o ? `${o.sep.toFixed(1)} yards of space` : 'on the move'}, ${Math.round(facts.mph || 0)} mph.`, focus: id }); }
  if (facts.breakT !== undefined && facts.breakT.length) for (const b of facts.breakT.slice(0, 3)) n.push({ t: b.t, text: `${nameOf(sim.players[b.by])} runs through ${nameOf(sim.players[b.from])}.`, focus: b.by });
  if (facts.hitT !== undefined && facts.hit > 150) n.push({ t: facts.hitT, text: `${nameOf(sim.players[facts.hitBy])} arrives: ${Math.round(facts.hit)} newton seconds, like stopping a ${Math.round(toLb(facts.hit / 4.47))} pound weight moving at 10 mph.`, focus: facts.hitBy });
  return n.sort((a, b) => a.t - b.t);
}

/** Who cleared the way: a receiver who ran deep and has a safety with him while the ball leaves the hand. { by, took } or null. */
function clearedBy(sim, to) {
  const play = sim.play, deep = (e) => (e.p.z - play.losZ) * play.dir / YD; let best = null;
  for (const id of play.reads || []) { const r = sim.players[id], R = deep(r); if (id === to || R < 11) continue; for (const d of sim.defense()) { if (d.slot !== 'FS' && d.slot !== 'SS' || deep(d) < 10) continue; const gap = Math.hypot(d.p.x - r.p.x, d.p.z - r.p.z) / YD; if (gap < 7 && (!best || gap < best.gap)) best = { by: id, took: d.id, gap, deep: R }; } }
  return best;
}

/** Collects what the cards and the film notes need while a play runs. */
export class Facts {
  constructor() { this.reset(); }
  reset() { this.drop = false; this.out = -1; this.breakup = -1; this.sack = null; this.tackle = -1; this.hit = 0; this.force = 0; this.hitT = undefined; this.hitBy = -1; this.mph = 0; this.top = 0; this.contactAt = undefined; this.broken = 0; this.breakT = []; this.openAtThrow = null; this.stare = 0; this.pressure = 0; this.throwT = undefined; this.looks = []; this.lastFocus = -1; this.cleared = null; }
  tick(sim, openness) {
    const g = sim.game, play = sim.play; if (g.phase !== 'live') return;
    const c = sim.carrier(); if (c && c.ai.runner) { const v = toMph(speedOf(c)); if (v > this.top) this.top = v; const B = g.box.best; if (!B.speed || v > B.speed.v) B.speed = { v, who: c.last, team: c.team }; }
    this.pressure = Math.max(this.pressure * 0.97, play.pressure || 0);
    if (c && c.id === play.qb && !c.ai.runner && play.focus !== this.lastFocus && play.focus >= 0 && play.off.kind !== 'run') { this.lastFocus = play.focus; this.looks.push({ t: play.t, id: play.focus }); }
    if (c && c.id === play.qb) this.stare = play.focusT;
  }
  event(e, sim, openness) {
    const play = sim.play;
    if (e.type === 'throw') { this.mph = toMph(e.speed); this.throwT = play.t; this.cleared = clearedBy(sim, e.to); this.openAtThrow = new Map((play.reads || []).map((id) => [id, openness(sim, sim.players[id])])); if (e.to >= 0 && play.thrown) play.thrown.sep = this.openAtThrow.get(e.to)?.sep; }
    else if (e.type === 'drop') this.drop = true; else if (e.type === 'incomplete') this.out = e.out ? e.by : -1; else if (e.type === 'breakup') this.breakup = e.by; else if (e.type === 'sack') this.sack = e; else if (e.type === 'tackle') this.tackle = e.by;
    else if (e.type === 'hit') { const c = sim.carrier(); if (c && c.ai.runner && (e.a === c.id || e.b === c.id) && this.contactAt === undefined) this.contactAt = (c.p.z - play.losZ) * play.dir / YD; if (e.impulse > this.hit) { this.hit = e.impulse; this.force = e.force || e.impulse / 0.085 / 4.448; this.hitT = play.t; this.hitBy = e.a; } }
    else if (e.type === 'breakTackle') { this.broken++; this.breakT.push({ t: play.t, by: e.by, from: e.from }); }
  }
}
