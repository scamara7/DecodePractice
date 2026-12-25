// The box score and the numbers the realism checks read.
const teamBox = () => ({ plays: 0, passAtt: 0, comp: 0, passYds: 0, passTD: 0, ints: 0, sacks: 0, sackYds: 0, rushes: 0, rushYds: 0, rushTD: 0, scrambles: 0, first: 0, third: 0, thirdConv: 0, fumbles: 0, fga: 0, fgm: 0, punts: 0, airYds: 0, compAir: 0, yac: 0, throwaways: 0, ttt: 0, throws: 0, drops: 0 });
export const newBox = () => ({ team: [teamBox(), teamBox()], players: {}, drives: [], plays: [] });

export function creditPlay(g, r, ev) {
  const sim = g.sim, play = sim.play, t = g.box.team[play.offTeam], pass = play.off.kind === 'pass';
  t.plays++;
  const row = { q: g.quarter, down: g.down, toGo: g.toGoYards(), off: play.off.id, def: play.def.id, why: r.why, yards: r.yards, t: r.t, kind: pass ? 'pass' : 'run' };
  if (g.down === 3) { t.third++; if ((r.why !== 'incomplete' && r.yards >= row.toGo - 0.05 && !r.turnover) || r.why === 'touchdown') t.thirdConv++; }
  const qb = sim.players[play.qb];
  if (play.thrown) {
    t.passAtt++; t.throws++; t.ttt += play.thrown.t; row.ttt = play.thrown.t; row.air = play.thrown.air / 0.9144;
    if (play.thrown.away) t.throwaways++; else t.airYds += row.air;
    const caught = r.why !== 'incomplete' && !r.turnover;
    if (caught) { t.comp++; t.passYds += r.yards; t.compAir += row.air; t.yac += r.yards - row.air; row.res = 'comp'; if (r.why === 'touchdown') t.passTD++; }
    else if (r.turnover) { t.ints++; row.res = 'int'; } else row.res = 'inc';
  } else if (pass && r.by === qb.id && r.yards <= 0 && !qb.ai.scrambled) { t.sacks++; t.sackYds -= r.yards; row.res = 'sack'; }
  else { t.rushes++; t.rushYds += r.yards; if (pass) { t.scrambles++; row.res = 'scramble'; } else row.res = 'run'; if (r.why === 'touchdown') t.rushTD++; }
  g.box.plays.push(row);
}
