// The officials. They watch the bodies: a rusher who is beaten to the ball by a hand on his shoulder pad, a corner who is on
// the receiver before the ball is, a quarterback who is hit when it is long gone. What they see is contact that really
// happens in the simulation; how often they throw the flag is fitted to the 2025 season (penalties per game by type).
// Fouls that leave no trace in the physics (a lineman who twitches) come from those odds alone.
// The rule book half, what a foul costs, is penalties.js.
import { YD, FIELD } from '../core/units.js';
import { hypot2 } from '../core/math.js';
import { FOULS, enforce, bestChoice } from './penalties.js';
import { isFree } from './rules.js';

/** Chance per snap of the fouls before the ball is live. */
const SNAP = { falseStart: 0.0215, neutralZone: 0.0029, encroachment: 0.0011, delay: 0.0030 };
/** Chance per snap of what is wrong with the formation: the play goes on under a flag. */
const FORM = { offside: 0.0046, illegalFormation: 0.0033, illegalShift: 0.0018 };
/** Chance each time the officials see it (once a play for each man, or once per event). */
const SEE = { holding: 0.031, defHolding: 0.021, illegalContact: 0.016, dpi: 0.2, opi: 0.04, handsFaceO: 0.001, handsFaceD: 0.001, roughPasser: 0.055, faceMask: 0.0058, horseCollar: 0.006, unnecessary: 0.0110, roughKicker: 0.012, blockBack: 0.0006, grounding: 0.2 };

const on = (g) => !!g.drive && !g.sim.settings.practice && g.sim.settings.penalties !== false;
const O_LINE = ['LT', 'LG', 'C', 'RG', 'RT'], tell = (g, k) => { if (g.tally) g.tally[k] = (g.tally[k] || 0) + 1; };
const ruler = (g, z) => 50 + z * g.sim.play.dir / YD;

export function clearFlag(g) { g.flag = null; g.lookT = 0; g.wet = null; g.late = false; (g.cases ||= new Set()).clear(); }
/** An official makes up his mind about a man once a play, not every time he looks. */
const first = (g, kind, id) => { const k = kind * 100 + id; if (g.cases.has(k)) return false; g.cases.add(k); return true; };

/** Somebody saw something. The first flag counts; a later one only if it is worse. */
export function flag(g, foul, who, { a = null, when = 'snap' } = {}) {
  if (!on(g)) return; const sim = g.sim, e = sim.players[who], by = e.team === sim.play.offTeam ? 'A' : 'B', F = FOULS[foul]; if (!F) return;
  if (g.flag && FOULS[g.flag.foul].yards >= F.yards) return; g.flag = { foul, by, who, team: e.team, a: a ?? ruler(g, e.p.z), when }; sim.emit('flag', { foul, by: who, x: e.p.x, z: e.p.z });
}

/** The moment of the snap. Returns true when somebody moved too early and there is no play. */
export function atSnap(g) {
  const sim = g.sim, p = sim.play, r = sim.rng.game, sp = p.special; clearFlag(g); if (!on(g) || p.quick || sp && isFree(sp.kind)) return false; const rare = g.sim.settings.quick ? 0 : sp ? 0.5 : 1; // (a quick game has no whistle before the snap: he has asked for a play, he gets one)
  const line = sim.players.filter((e) => e.side === 'O' && (sp ? e.assign.role === 'wall' || e.assign.role === 'shield' : O_LINE.includes(e.slot) && e.slot !== 'C')), front = sim.players.filter((e) => e.side === 'D' && (sp ? e.assign.role === 'push' || e.assign.role === 'rush' || e.assign.role === 'edge' : e.assign?.do === 'rush'));
  const loud = p.offTeam === 1 ? 1.12 : 0.88; // the visitors hear nothing in this stadium
  if (line.length && r.chance(SNAP.falseStart * loud * rare)) { deadFoul(g, 'falseStart', r.pick(line).id); return true; }
  if (front.length && r.chance(SNAP.neutralZone * rare)) { deadFoul(g, 'neutralZone', r.pick(front).id); return true; }
  if (front.length && r.chance(SNAP.encroachment * rare)) { deadFoul(g, 'encroachment', r.pick(front).id); return true; }
  if (!g.mine(p.offTeam) && r.chance(SNAP.delay * loud * rare)) { deadFoul(g, 'delay', p.qb); return true; }
  const spot = ruler(g, p.losZ);
  if (front.length && r.chance(FORM.offside)) flag(g, 'offside', r.pick(front).id, { a: spot });
  else if (line.length && r.chance(FORM.illegalFormation)) flag(g, 'illegalFormation', r.pick(line).id, { a: spot });
  else if (!sp && r.chance(FORM.illegalShift)) flag(g, 'illegalShift', r.pick(sim.players.filter((e) => e.side === 'O' && !O_LINE.includes(e.slot) && e.slot !== 'QB')).id, { a: spot });
  return false;
}

/** Ten times a second while the ball is live. */
export function officials(g, dt) {
  if (!on(g) || g.sim.play.quick || (g.lookT += dt) < 0.1) return; g.lookT = 0; const sim = g.sim, p = sim.play, r = sim.rng.game, b = sim.ball, d = p.dir, sp = p.special;
  if (sp) return kicks(g, sp, r);
  const c = sim.carrier(), th = p.thrown, sit = th ? 'pass' : 'run', passing = p.off.kind === 'pass';
  if (!th || b.state === 'air') for (const e of sim.players) { // the line: he is beaten and the hand is still there
    const q = e.engaged; if (!q || q.o !== e || e.side !== 'O' || q.lead || q.t < 0.35 || q.grip > 0.3) continue; const t = c || sim.players[p.qb], near = hypot2(q.d.p.x - t.p.x, q.d.p.z - t.p.z); if (near > 4.5 || !first(g, 1, e.id)) continue;
    tell(g, 'holding'); if (r.chance(SEE.holding)) { const a = ruler(g, e.p.z); flag(g, 'holding', e.id, { a, when: passing ? 'snap' : 'run' }); }
    else if (r.chance(SEE.handsFaceO)) flag(g, 'handsFaceO', e.id, { when: 'snap' }); else if (r.chance(SEE.handsFaceD)) flag(g, 'handsFaceD', q.d.id, { when: 'snap' });
  }
  if (passing && !th && p.t > 0.5) for (const id of p.reads) { // the receivers on their way
    const w = sim.players[id], at = (w.p.z - p.losZ) * d / YD; if (at < 0.5 || w.state !== 'up') continue;
    for (const q of sim.players) { if (q.side !== 'D' || q.state !== 'up' || hypot2(q.p.x - w.p.x, q.p.z - w.p.z) > 0.62 || !first(g, at > 5 ? 2 : 3, w.id)) continue; tell(g, at > 5 ? 'contact' : 'chuck'); if (at > 5 && r.chance(SEE.illegalContact)) flag(g, 'illegalContact', q.id, { when: 'snap' }); else if (r.chance(at > 5 ? SEE.defHolding : SEE.defHolding * 0.5)) flag(g, 'defHolding', q.id, { when: 'snap' }); }
  }
  if (b.state === 'air' && b.kind === 'pass' && b.to >= 0 && b.flight - b.t > 0.18 && !g.wet) { // early, before the ball is there
    const w = sim.players[b.to]; if ((w.p.z - p.losZ) * d > 0.9 && hypot2(w.p.x - b.target.x, w.p.z - b.target.z) < 6 && Math.abs(b.target.x) < FIELD.HALF_W + 1) for (const q of sim.players) {
      if (q.side !== 'D' || q.state !== 'up' || hypot2(q.p.x - w.p.x, q.p.z - w.p.z) > 0.66) continue; g.wet = true; tell(g, 'early');
      const ahead = hypot2(q.p.x - b.target.x, q.p.z - b.target.z) < hypot2(w.p.x - b.target.x, w.p.z - b.target.z); if (r.chance(ahead ? SEE.dpi * 0.6 : SEE.dpi * 1.4)) flag(g, 'dpi', q.id, { a: ruler(g, w.p.z), when: 'pass' }); else if (r.chance(SEE.opi)) flag(g, 'opi', w.id, { a: ruler(g, w.p.z), when: 'pass' }); break;
    }
  }
  if (th && !g.late && p.t - th.t > 0.35 && p.t - th.t < 1.1) { const q = sim.players[p.qb]; for (const e of sim.players) if (e.side === 'D' && e.state === 'up' && !e.engaged && hypot2(e.p.x - q.p.x, e.p.z - q.p.z) < 0.75 && hypot2(e.v.x, e.v.z) > 2.6) { g.late = true; tell(g, 'late'); if (r.chance(SEE.roughPasser)) flag(g, 'roughPasser', e.id, { when: 'pass' }); break; } }
}
function kicks(g, sp, r) {
  const sim = g.sim, b = sim.ball, k = sim.players[sp.by];
  if (sp.away && !sp.blocked && !g.wet && !isFree(sp.kind) && b.t > 0.1 && b.t < 0.9) for (const e of sim.players) if (e.side === 'D' && e.state === 'up' && hypot2(e.p.x - k.p.x, e.p.z - k.p.z) < 0.7) { g.wet = true; tell(g, 'kicker'); if (r.chance(SEE.roughKicker)) flag(g, r.chance(0.45) ? 'roughKicker' : 'runKicker', e.id, { when: 'kick' }); break; }
  const c = sim.carrier(); if (!c || !c.ai.runner || c.team === sim.play.offTeam) return;
  for (const e of sim.players) { const q = e.engaged; if (!q || q.o !== e || e.team !== c.team) continue; tell(g, 'return'); if (r.chance(SEE.blockBack)) flag(g, 'blockBack', e.id, { when: 'return' }); else if (r.chance(SEE.blockBack * 0.7)) flag(g, 'holding', e.id, { when: 'return' }); }
}

/** A tackle, a throw: things that happen once. */
export function seen(g, e) {
  if (!on(g)) return; const sim = g.sim, r = sim.rng.game, p = sim.play;
  if (e.type === 'tackle' && e.by >= 0) {
    const c = sim.players[e.on], t = sim.players[e.by], when = p.special && c.team !== p.offTeam ? 'return' : 'run'; if (t.team === c.team) return; tell(g, 'tackle'); const behind = Math.cos(t.yaw - c.yaw) > 0.7;
    if (r.chance(SEE.faceMask)) flag(g, 'faceMask', t.id, { when: when === 'return' ? 'after' : 'run', a: ruler(g, c.p.z) }); else if (behind && r.chance(SEE.horseCollar)) flag(g, 'horseCollar', t.id, { when: when === 'return' ? 'after' : 'run', a: ruler(g, c.p.z) });
    else if (r.chance(SEE.unnecessary)) flag(g, 'unnecessary', r.chance(0.72) ? t.id : r.pick(sim.players.filter((x) => x.team === c.team && x !== c)).id, { when: 'after', a: ruler(g, c.p.z) });
  } else if (e.type === 'throw' && e.away) {
    const q = sim.players[e.by], u = Math.abs(q.p.x - p.ballX) / YD; let close = false; for (const d of sim.players) if (d.side === 'D' && hypot2(d.p.x - q.p.x, d.p.z - q.p.z) < 2.4) close = true;
    if (u < 4 && close) { tell(g, 'grounding'); if (r.chance(SEE.grounding)) flag(g, 'grounding', q.id, { a: ruler(g, q.p.z), when: 'pass' }); }
  }
}

// ---- what comes of it --------------------------------------------------------------------------------------------------
const NTH = ['', '1st', '2nd', '3rd', '4th'];
const where = (g, team, spot) => (Math.round(spot) === 50 ? 'midfield' : spot > 50 ? `the ${g.sim.teams[1 - team].abbr} ${Math.max(1, Math.round(100 - spot))}` : `the ${g.sim.teams[team].abbr} ${Math.max(1, Math.round(spot))}`);
/** A ruling in the words of the scoreboard. */
export function inWords(g, n) {
  const o = g.sim.play.offTeam, t = n.team === 'A' ? o : 1 - o, city = g.sim.teams[t].city;
  if (n.score === 'TD') return 'The touchdown stands'; if (n.score === 'FG') return 'The field goal stands'; if (n.score === 'SAFETY') return 'Safety'; if (n.next === 'try') return n.points[0] ? 'The try stands' : `Again from ${where(g, t, n.spot)}`;
  if (n.next !== 'scrimmage') return n.points[0] || n.points[1] ? 'The points stand' : n.rekick ? `Kick again from ${where(g, t, n.spot)}` : 'Kickoff';
  const go = Math.max(1, Math.round(n.line - n.spot)); return `${t !== o || n.turnover ? `${city} ball, ` : ''}${NTH[n.down]} and ${n.line >= 99.9 ? 'goal' : go} at ${where(g, t, n.spot)}`;
}
const manOf = (g, p) => { const e = g.sim.players[p.who]; return p.foul === 'delay' ? g.sim.teams[p.team].city : `${e.last}, No. ${e.num}`; };

/** The book, once the captain has chosen. taken: the yards were walked off. */
function book(g, p, o, taken) { const t = g.box.team[p.team]; if (taken) { t.penalties++; t.penYds += o.paid ?? FOULS[p.foul].yards; } g.box.flags = g.box.flags || []; g.box.flags.push({ foul: p.foul, team: p.team, taken }); }
const paid = (g, before, p, n) => { const F = FOULS[p.foul]; if (F.spot) return Math.max(1, Math.round(n.spot - before.spot)); return F.yards; };

/**
 * The play is over. Without a flag the ruling n stands. With one the team that was fouled chooses, the user on a card and
 * the computer by what is worth more. done(n, card, wiped): card is what to show instead of the play, wiped means it never happened.
 */
export function judgement(g, before, facts, n, done) {
  const p = g.flag; if (!p) return done(n, null, false); const o = g.sim.play.offTeam, F = FOULS[p.foul], opts = enforce(before, facts, p); g.flag = null; g.lastFlag = p;
  const real = opts.filter((x) => x.id !== 'decline'); if (!real.length) return done(n, null, false);
  const hurt = p.by === 'A' ? 1 - o : o, best = bestChoice(opts, p.by), finish = (x) => {
    const taken = x.id !== 'decline', m = { ...x.n }; if (!taken) { book(g, p, x, false); return done(m, null, false, `${F.name} declined`); }
    book(g, p, { paid: paid(g, before, p, m) }, true); const kept = p.when === 'after' || x.id === 'carry' || m.score || p.when === 'return' || p.when === 'kick' && m.team === 'B' || p.when === 'run' && p.by === 'B';
    if (m.next === 'scrimmage' && m.team === 'A' && !kept && m.clock === 'snap') m.clock = 'ready'; if (g.clock <= 0 && p.by === 'B' && m.next === 'scrimmage' && m.team === 'A') { m.untimed = true; m.clock = 'snap'; } // a half cannot end on their foul
    done(m, { title: F.name, detail: `${manOf(g, p)}. ${inWords(g, m)}`, tone: 'flag', team: p.team, gauges: [], coach: WHY[p.foul] || '' }, !kept, null);
  };
  if (opts.length === 1 || !g.mine(hurt) || g.sim.settings.quick) return finish(best); // no questions in a quick game: his captain takes what is worth more
  g.setPhase('dead'); g.clockRunning = false; g.result = null;
  g.ask({ title: F.name, detail: `${manOf(g, p)}, ${g.sim.teams[p.team].city}.`, options: [...real, ...opts.filter((x) => x.id === 'decline')].map((x) => ({ id: x.id, label: x.id === 'decline' ? 'Decline' : real.length > 1 ? x.label : 'Accept', detail: inWords(g, x.n), primary: x === best })), then: (id) => finish(opts.find((x) => x.id === id)) });
}

/** Whistle before the snap: five yards and the same down. */
export function deadFoul(g, foul, who) {
  const sim = g.sim, play = sim.play, sp = play.special, e = sim.players[who], by = e.team === play.offTeam ? 'A' : 'B', spot = ruler(g, play.losZ), F = FOULS[foul], p = { foul, by, who, team: e.team, a: spot, when: 'dead' };
  const before = { kind: g.trying !== null ? 'try' : sp ? sp.kind : 'scrimmage', down: g.down, spot, line: spot + g.toGoYards() }, n = { ...enforce(before, null, p)[0].n }, ran = g.clockRunning; sim.emit('flag', { foul, by: who, x: e.p.x, z: e.p.z, dead: true });
  if (before.kind === 'try') { n.kick = !!sp; } n.clock = ran ? 'ready' : 'snap'; g.lastFlag = p; play.dead = true; book(g, p, { paid: Math.max(1, Math.round(Math.abs(n.spot - spot))) }, true);
  if (ran && by === 'A' && (g.quarter === 2 || g.quarter >= 4) && g.clock < 120 * g.sim.settings.quarterLen / 900) g.clock = Math.max(0, g.clock - 10 * g.sim.settings.quarterLen / 900); // ten seconds come off
  g.result = { why: 'penalty', yards: 0, by: who, t: 0, turnover: false, kick: { title: F.name, detail: `${manOf(g, p)}. ${inWords(g, n)}`, tone: 'flag', team: e.team, gauges: [], coach: WHY[foul] || '' } };
  g.rule(n, g.ballX, true); sim.emit('whistle', { why: 'penalty' });
}
const WHY = {
  falseStart: 'He moved before the ball did.', delay: 'The play clock ran out.', holding: 'He was beaten and grabbed on.', dpi: 'The hands were there before the ball.', illegalContact: 'Past five yards the receiver may not be touched.', defHolding: 'He had a handful of shirt.',
  roughPasser: 'The ball was long gone.', offside: 'He was across the line at the snap.', grounding: 'No receiver near it, and he was still between the tackles.', faceMask: 'Fingers in the bars.', blockBack: 'He hit him from behind.', roughKicker: 'The kicker is off limits once the ball is away.', neutralZone: 'He jumped and the line jumped with him.',
};
