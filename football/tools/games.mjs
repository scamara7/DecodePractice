// Whole games on several cores, beside the NFL.  node tools/games.mjs [games] [--w 4] [--seed n] [--q 900]
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
const R = new URL('../', import.meta.url).href;
if (!isMainThread) {
  const { Sim } = await import(R + 'src/sim/sim.js'), { IDS } = await import(R + 'src/football/teams.js').then((m) => ({ IDS: m.TEAM_IDS || Object.keys(m.TEAM) }));
  const out = []; for (const g of workerData.list) {
    const a = IDS[g % IDS.length], b = IDS[(g + 1 + ((g / IDS.length) | 0) % (IDS.length - 1)) % IDS.length], sim = new Sim({ seed: workerData.seed + g, home: a, away: b, settings: { fast: true, quarterLen: workerData.q, auto: true } }); let guard = 0, live = 0;
    while (sim.game.phase !== 'final' && guard++ < 3e6) { sim.step(); sim.takeEvents(); if (sim.game.phase === 'live') live++; }
    const B = sim.game.box; out.push({ a, b, s: [...sim.game.score], q: sim.game.quarter, team: B.team, plays: B.plays, drives: B.drives, live: live / 60, flags: B.flags ? B.flags.length : undefined });
  }
  parentPort.postMessage(out);
} else {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, N = +(A[0] && !A[0].startsWith('--') ? A[0] : 16), W = +opt('w', 4), seed = +opt('seed', 100), q = +opt('q', 900), t0 = Date.now();
  const res = (await Promise.all(Array.from({ length: W }, (_, w) => new Promise((ok, no) => { const k = new Worker(new URL(import.meta.url), { workerData: { list: Array.from({ length: N }, (_, i) => i).filter((i) => i % W === w), seed, q } }); k.on('message', ok); k.on('error', no); })))).flat();
  const S = {}; for (const g of res) for (const t of g.team) for (const k in t) if (typeof t[k] === 'number') S[k] = (S[k] || 0) + t[k];
  const n = res.length, G = 2 * n, P = res.flatMap((g) => g.plays), f = (x, d = 1) => (x ?? NaN).toFixed(d).padStart(6), pts = res.reduce((s, g) => s + g.s[0] + g.s[1], 0), db = S.passAtt + S.sacks + S.scrambles, row = (name, v, nfl, d = 1) => console.log(`${name.padEnd(28)} ${f(v, d)}   NFL ${nfl}`);
  console.log(`${n} games in ${((Date.now() - t0) / 1000).toFixed(0)} s`, res.map((g) => `${g.a} ${g.s.join('-')} ${g.b}`).join('  '));
  row('points, both teams', pts / n, 45.5); row('plays per team', S.plays / G, 62); row('yards per play', (S.passYds + S.rushYds - S.sackYds) / (db + S.rushes - S.scrambles), 5.4, 2);
  row('pass attempts', S.passAtt / G, 32.7); row('completion %', 100 * S.comp / S.passAtt, 65); row('yards per attempt', S.passYds / S.passAtt, 7.1, 2); row('interceptions %', 100 * S.ints / S.passAtt, 2.2); row('sacks % of dropbacks', 100 * S.sacks / db, 6.5); row('scrambles % of dropbacks', 100 * S.scrambles / db, 5.4); row('throwaways %', 100 * S.throwaways / S.passAtt, 4); row('time to throw', S.ttt / S.throws, 2.75, 2);
  row('air yards per throw', S.airYds / (S.passAtt - S.throwaways), 7.7); row('yards after catch', S.yac / S.comp, 5.2);
  row('rushes', S.rushes / G, 27); row('yards per rush', S.rushYds / S.rushes, 4.4, 2); row('first downs', S.first / G, 20); row('third down %', 100 * S.thirdConv / S.third, 39.5); row('fourth down %', 100 * S.fourthConv / S.fourth, 55); row('fumbles lost', S.fumblesLost / G, 0.45, 2); row('interceptions', S.ints / G, 0.72, 2);
  row('pass touchdowns', S.passTD / G, 1.4, 2); row('rush touchdowns', S.rushTD / G, 0.95, 2); row('field goals tried', S.fga / G, 2.05, 2); row('field goal %', 100 * S.fgm / S.fga, 85); row('red zone touchdowns %', 100 * S.redTD / S.red, 57); row('drives', res.reduce((s, g) => s + g.drives.length, 0) / G, 10.8);
  const D = {}; for (const g of res) for (const d of g.drives) D[d.result || 'END'] = (D[d.result || 'END'] || 0) + 1; const dn = Object.values(D).reduce((a, b) => a + b, 0); console.log('drives end   ', Object.entries(D).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / dn).toFixed(0)}%`).join('  '), '  (NFL: punt 36, TD 23, FG 16, turnover 10, downs 7, half/end 7, missed FG 3)');
  row('penalties', (S.penalties ?? S.pen ?? 0) / G, 6.2); row('punts', (S.punts ?? 0) / G, 3.9); row('timeouts', (S.timeouts ?? 0) / G, 3.9);
  const big = P.filter((p) => p.kind !== 'special'), pc = (k, t) => 100 * k.filter((p) => p.yards >= t).length / k.length, run = big.filter((p) => p.res === 'run'), cat = big.filter((p) => p.res === 'comp'), att = big.filter((p) => ['comp', 'inc', 'int'].includes(p.res));
  console.log(`runs  stuffed ${f(100 * run.filter((p) => p.yards <= 0.5).length / run.length)} (18)  10+ ${f(pc(run, 9.5))} (11)  20+ ${f(pc(run, 19.5))} (2.4)  40+ ${f(pc(run, 39.5), 2)} (0.5)    passes 20+ of attempts ${f(100 * cat.filter((p) => p.yards >= 19.5).length / att.length)} (8.9)  40+ ${f(100 * cat.filter((p) => p.yards >= 39.5).length / att.length, 2)} (1.8)`);
}
