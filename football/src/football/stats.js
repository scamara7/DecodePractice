// The box score, the numbers the realism checks read, and the measurements only a physics game can give.
const teamBox = () => ({ plays: 0, passAtt: 0, comp: 0, passYds: 0, passTD: 0, ints: 0, sacks: 0, sackYds: 0, rushes: 0, rushYds: 0, rushTD: 0, scrambles: 0, first: 0, third: 0, thirdConv: 0, fourth: 0, fourthConv: 0, red: 0, redTD: 0, fumbles: 0, fumblesLost: 0, fga: 0, fgm: 0, punts: 0, airYds: 0, compAir: 0, yac: 0, throwaways: 0, ttt: 0, throws: 0, drops: 0, penalties: 0, penYds: 0, poss: 0, xpa: 0, xpm: 0, twoAtt: 0, twoMade: 0, puntYds: 0, puntNet: 0, puntRet: 0, puntRetYds: 0, fairCatches: 0, kickoffs: 0, kickTB: 0, kickRet: 0, kickRetYds: 0, retTD: 0, blocks: 0, onside: 0, onsideWon: 0, safeties: 0, timeouts: 0 });
export const newBox = () => ({ team: [teamBox(), teamBox()], line: [[0, 0, 0, 0], [0, 0, 0, 0]], players: new Map(), drives: [], plays: [], kicks: [], scores: [], best: { hit: null, speed: null, throwMph: null, air: null } });

const man = () => ({ cmp: 0, att: 0, passYds: 0, passTD: 0, int: 0, sacked: 0, ttt: 0, car: 0, rushYds: 0, rushLong: 0, rushTD: 0, broken: 0, tgt: 0, rec: 0, recYds: 0, recLong: 0, recTD: 0, sep: 0, sepN: 0, tkl: 0, tfl: 0, sack: 0, pick: 0, pd: 0, ff: 0 });
/** The line of numbers belonging to the man who wore this shirt, whoever stands in his place later. */
export function rowOf(box, e) {
  const key = e.team + ':' + e.num;
  let r = box.players.get(key);
  if (!r) { r = { team: e.team, num: e.num, name: `${e.first[0]}. ${e.last}`, pos: e.pos, ...man() }; box.players.set(key, r); }
  return r;
}

export function addScore(g, team, points) {
  g.score[team] += points;
  const q = Math.min(g.quarter, 9) - 1, L = g.box.line;
  while (L[0].length <= q) { L[0].push(0); L[1].push(0); }
  L[team][q] += points; g.box.scores.push({ team, points, q: g.quarter, clock: g.clock, score: [...g.score] });
}

/** Things worth remembering that happen while the ball is live. */
export function noteEvent(g, e) {
  const box = g.box, ps = g.sim.players, B = box.best;
  if (e.type === 'hit' && e.b >= 0 && (!B.hit || e.impulse > B.hit.v)) B.hit = { v: e.impulse, lb: e.force, who: ps[e.a].last, team: ps[e.a].team };
  else if (e.type === 'throw' && !e.away && (!B.throwMph || e.speed > B.throwMph.v)) B.throwMph = { v: e.speed, who: ps[e.by].last, team: ps[e.by].team };
  else if (e.type === 'breakTackle') rowOf(box, ps[e.by]).broken++;
  else if (e.type === 'breakup') { rowOf(box, ps[e.by]).pd++; }
  else if (e.type === 'drop') box.team[ps[e.by].team].drops++;
  else if (e.type === 'fumble') { box.team[ps[e.by].team].fumbles++; if (e.forced !== undefined && e.forced >= 0) rowOf(box, ps[e.forced]).ff++; }
}

export function creditPlay(g, r, ev) {
  const sim = g.sim, play = sim.play, box = g.box, t = box.team[play.offTeam], pass = play.off.kind !== 'run', ps = sim.players;
  t.plays++; t.poss += r.t + 26;
  const row = { team: play.offTeam, q: g.quarter, down: g.down, toGo: g.toGoYards(), goal: Math.round(g.yardsToGoal()), off: play.off.id, def: play.def.id, why: r.why, yards: r.yards, t: r.t, kind: pass ? 'pass' : 'run' };
  const made = (r.why !== 'incomplete' && r.yards >= row.toGo - 0.05 && !r.turnover) || (r.why === 'touchdown' && !r.turnover);
  if (g.down === 3) { t.third++; if (made) t.thirdConv++; }
  if (g.down === 4) { t.fourth++; if (made) t.fourthConv++; }
  if (made) t.first++;
  const near = g.drive; if (near && !near.red && g.yardsToGoal() <= 20) { near.red = true; t.red++; }
  if (near?.red && r.why === 'touchdown' && !r.turnover) t.redTD++; if (r.fumble) t.fumblesLost++;
  const qb = ps[play.qb], by = r.by >= 0 ? ps[r.by] : null, td = r.why === 'touchdown' && !r.turnover;
  if (play.thrown) {
    const Q = rowOf(box, qb), to = play.thrown.to >= 0 ? ps[play.thrown.to] : null;
    t.passAtt++; t.throws++; t.ttt += play.thrown.t; Q.att++; Q.ttt += play.thrown.t;
    row.ttt = play.thrown.t; row.air = play.thrown.air / 0.9144; row.sep = play.thrown.sep;
    if (play.thrown.away) t.throwaways++; else t.airYds += row.air;
    if (to) { const R = rowOf(box, to); R.tgt++; if (play.thrown.sep !== undefined) { R.sep += play.thrown.sep; R.sepN++; } }
    if (r.why !== 'incomplete' && !r.turnover) {
      t.comp++; t.passYds += r.yards; t.compAir += row.air; t.yac += r.yards - row.air; row.res = 'comp'; Q.cmp++; Q.passYds += r.yards;
      if (by) { const R = rowOf(box, by); R.rec++; R.recYds += r.yards; R.recLong = Math.max(R.recLong, r.yards); if (td) R.recTD++; }
      if (td) { t.passTD++; Q.passTD++; }
      if (!box.best.air || row.air > box.best.air.v) box.best.air = { v: row.air, who: qb.last, team: qb.team };
    } else if (r.fumble) { t.comp++; Q.cmp++; row.res = 'comp'; if (to) rowOf(box, to).rec++; } // caught, then lost
    else if (r.turnover) { t.ints++; Q.int++; row.res = 'int'; if (by) { rowOf(box, by).pick++; rowOf(box, by).pd++; } } else row.res = 'inc';
  } else if (pass && by === qb && r.yards <= 0 && !qb.ai.scrambled) {
    t.sacks++; t.sackYds -= r.yards; row.res = 'sack'; rowOf(box, qb).sacked++; if (ev && ev.by >= 0) rowOf(box, ps[ev.by]).sack++;
  } else {
    t.rushes++; t.rushYds += r.yards; if (pass) { t.scrambles++; row.res = 'scramble'; } else row.res = 'run';
    if (by && !r.turnover) { const R = rowOf(box, by); R.car++; R.rushYds += r.yards; R.rushLong = Math.max(R.rushLong, r.yards); if (td) { R.rushTD++; } }
    if (td) t.rushTD++;
  }
  if (ev && ev.by >= 0 && ps[ev.by].team !== (by ? by.team : -1)) { const T = rowOf(box, ps[ev.by]); T.tkl++; if (r.yards < 0) T.tfl++; }
  box.plays.push(row);
}

/** Kicks and returns. n = the ruling, r = the result record. */
export function creditKick(g, sp, n, r, ev) {
  const sim = g.sim, o = sim.play.offTeam, box = g.box, t = box.team[o], q = box.team[1 - o], ps = sim.players, returned = sp.changed && sp.retBy !== undefined && !sp.fair, back = returned ? Math.round(Math.max(-20, sp.retFrom - Math.max(0, sp.endA))) : 0, row = { team: o, q: g.quarter, down: g.down, toGo: g.toGoYards(), off: sim.play.off.id, def: sim.play.def.id, kind: 'special', why: r.why, yards: 0, t: r.t, back };
  if (ev && ev.by >= 0) rowOf(box, ps[ev.by]).tkl++;
  if (sp.blocked) q.blocks++; if (r.why === 'touchdown') q.retTD += r.turnover ? 1 : 0; if (n.score === 'SAFETY') q.safeties++;
  const los = 50 + sim.play.losZ * sim.play.dir / YDS;
  if (sp.kind === 'fieldgoal') { t.fga++; if (n.score === 'FG') t.fgm++; row.dist = sp.dist; row.good = n.score === 'FG'; t.poss += 5; }
  else if (sp.kind === 'pat') { t.xpa++; if (n.score === 'PAT') t.xpm++; row.dist = sp.dist; row.good = n.score === 'PAT'; }
  else if (sp.fake) { // a run like any other, only that nobody saw it coming
    const F = rowOf(box, ps[sp.fake]), made = n.team === 'A' || n.score === 'TD' && !r.turnover; row.fake = true; row.yards = r.yards = Math.min(100, sp.endA) - los; t.poss += r.t + 20; t.fourth++; if (made) { t.fourthConv++; t.first++; } t.rushes++; t.rushYds += r.yards; F.car++; F.rushYds += r.yards; F.rushLong = Math.max(F.rushLong, r.yards);
  } else if (sp.kind === 'punt') { t.poss += 8; if (sp.away && !sp.blocked) { const dead = Math.min(100, n.touchback ? 100 : sp.changed ? sp.retFrom : sp.first ?? sp.endA); t.punts++; row.gross = dead - los; row.net = n.next === 'scrimmage' ? (n.team === 'B' ? 100 - n.spot : n.spot) - los : row.gross; t.puntYds += row.gross; t.puntNet += row.net; if (sp.fair) t.fairCatches++; if (returned) { q.puntRet++; q.puntRetYds += back; } row.hang = sp.hang; row.tb = !!n.touchback; } else t.punts++; }
  else { t.kickoffs++; if (n.touchback) t.kickTB++; if (sp.kind === 'onside') { t.onside++; if (n.team === 'A') t.onsideWon++; } else if (returned) { q.kickRet++; q.kickRetYds += back; } row.start = n.next === 'scrimmage' && n.team === 'B' ? n.spot : null; row.tb = !!n.touchback; row.foul = n.foul; }
  row.fair = sp.fair; row.muff = sp.muff; row.blocked = sp.blocked; row.score = n.score; box.kicks.push(row); box.plays.push(row);
}
const YDS = 0.9144;

/** The shape the interface asks for (BOX SCORE in src/ui/model.js). */
export function boxScore(g) {
  const b = g.box, rows = [...b.players.values()], side = (t) => {
    const x = b.team[t];
    return { plays: x.plays, yards: Math.round(x.passYds + x.rushYds - x.sackYds), pass: Math.round(x.passYds - x.sackYds), rush: Math.round(x.rushYds), first: x.first, third: [x.thirdConv, x.third], fourth: [x.fourthConv, x.fourth], red: [x.redTD, x.red], turnovers: x.ints + x.fumblesLost, sacks: [b.team[1 - t].sacks, Math.round(b.team[1 - t].sackYds)], penalties: [x.penalties, x.penYds], possession: Math.round(x.poss) };
  };
  const by = (k) => (p, q) => q[k] - p[k], N = Math.round, B = b.best;
  const measured = [];
  if (B.hit) measured.push({ label: 'Hardest hit', value: N(B.hit.v), unit: 'N·s', min: 0, max: 900, who: B.hit.who, team: B.hit.team });
  if (B.speed) measured.push({ label: 'Top speed with the ball', value: +B.speed.v.toFixed(1), unit: 'mph', min: 0, max: 24, who: B.speed.who, team: B.speed.team });
  if (B.throwMph) measured.push({ label: 'Fastest throw', value: N(B.throwMph.v / 0.44704), unit: 'mph', min: 0, max: 65, who: B.throwMph.who, team: B.throwMph.team });
  if (B.air) measured.push({ label: 'Longest completion in the air', value: N(B.air.v), unit: 'yd', min: 0, max: 60, who: B.air.who, team: B.air.team });
  return {
    line: b.line, team: [side(0), side(1)], measured,
    players: {
      passing: rows.filter((r) => r.att).sort(by('att')).map((r) => ({ team: r.team, num: r.num, name: r.name, cmp: r.cmp, att: r.att, yds: N(r.passYds), td: r.passTD, int: r.int, sacks: r.sacked, ttt: +(r.ttt / r.att).toFixed(2) })),
      rushing: rows.filter((r) => r.car).sort(by('rushYds')).map((r) => ({ team: r.team, num: r.num, name: r.name, att: r.car, yds: N(r.rushYds), long: N(r.rushLong), td: r.rushTD, broken: r.broken })),
      receiving: rows.filter((r) => r.tgt).sort(by('recYds')).map((r) => ({ team: r.team, num: r.num, name: r.name, tgt: r.tgt, rec: r.rec, yds: N(r.recYds), long: N(r.recLong), td: r.recTD, sep: r.sepN ? +(r.sep / r.sepN).toFixed(1) : null })),
      defense: rows.filter((r) => r.tkl || r.sack || r.pick || r.pd || r.ff).sort((p, q) => q.tkl + q.sack * 2 + q.pick * 3 - p.tkl - p.sack * 2 - p.pick * 3).map((r) => ({ team: r.team, num: r.num, name: r.name, tkl: r.tkl, tfl: r.tfl, sack: r.sack, int: r.pick, pd: r.pd, ff: r.ff })),
    },
  };
}
