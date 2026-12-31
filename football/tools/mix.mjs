// Plays drawn the way the two computers would call them, with situations as they occur in a season. Compared with the NFL.
//   node tools/mix.mjs [plays] [--w 3] [--by def,off,group,kind,route] [--only pass|run] [--off a,b] [--def a,b] [--seed n] [--spot 80-97] [--sit 3,8] [--json file]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
const ROOT = new URL('../', import.meta.url).href;
const { scenario, runPlay } = await import(ROOT + 'src/football/scenario.js');
const { callOffense, callDefense } = await import(ROOT + 'src/football/callsheet.js');
const { OFF, DEF } = await import(ROOT + 'src/football/playbook/index.js');
const { YD } = await import(ROOT + 'src/core/units.js');
const { RNG } = await import(ROOT + 'src/core/rng.js').catch(() => ({}));
const lcg = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)) >>> 0) / 4294967296;

// every team has its own favourite calls: all of them take turns on both sides
const IDS = ['POR', 'ORL', 'SAT', 'SLC', 'STL', 'COL', 'MEM', 'SAC'];
// how often each situation comes up on a normal drive (nflverse 2024, plays from scrimmage, first three quarters roughly)
const SIT = [ [1, 10, 41], [2, 10, 9], [2, 8, 8], [2, 6, 7], [2, 4, 5], [2, 2, 4], [3, 1, 3], [3, 3, 4], [3, 5, 4], [3, 7, 4], [3, 10, 5], [3, 14, 2], [1, 15, 1], [2, 15, 2] ];
function work({ n, seed, only, off, def, spots, fixed }) {
  let s0 = seed * 7919 + 13; const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return (s0 >>> 8) / 16777216; }; for (let i = 0; i < 9; i++) rnd();
  const total = SIT.reduce((a, x) => a + x[2], 0), rows = []; let sim = null, k = 0;
  while (rows.length < n) {
    let r = rnd() * total, sit = SIT[0]; for (const x of SIT) { r -= x[2]; if (r <= 0) { sit = x; break; } }
    if (fixed) sit = fixed; const spot = Math.round(spots[0] + rnd() * (spots[1] - spots[0])), togo = Math.min(sit[1], 100 - spot), flip = rnd() < 0.5;
    if (!sim || k % 8 === 0) sim = scenario({ seed: seed * 101 + k, off: 'stick', def: 'c1', spot, toGo: togo, down: sit[0], flip, home: IDS[(k / 8 + seed) % 8], away: IDS[(k / 8 + seed + 1 + (k / 64 | 0) % 7) % 8] }); k++;
    const g = sim.game; g.possession = sim.play.offTeam; let o, d;
    // the call sheet looks at the game: give it this situation
    g.down = sit[0]; g.los = g.first = undefined; g.box && (g.box.plays.length = 0);
    const dir = g.dir ?? 1; g.los = dir * (spot - 50) * YD; g.first = g.los + dir * togo * YD; g.quarter = 2; g.clock = g.sim.settings.quarterLen * 0.8;
    o = off ? OFF[off[Math.floor(rnd() * off.length)]] : callOffense(g); d = def ? DEF[def[Math.floor(rnd() * def.length)]] : callDefense(g); if (only && o.kind !== only) continue;
    sim = scenario({ off: o.id, def: d.id, spot, toGo: togo, down: sit[0], flip, sim }); const ev = [], R = { off: o.id, def: d.id, kind: o.kind, group: o.group, down: sit[0], togo, spot };
    let press = 0; const res = runPlay(sim, { events: ev, each: (s) => { if (o.kind === 'pass' && !press && s.play.pressure > 0.5 && s.players[s.play.qb].hasBall) press = s.play.t; if (s.play.caught && R.sep === undefined && s.carrier()) { const c = s.carrier(); let m = 99, m2 = 99; for (const d of s.players) if (d.team !== c.team && d.onField && d.state === 'up') { const q = Math.hypot(d.p.x - c.p.x, d.p.z - c.p.z) / YD; if (q < m) { m2 = m; m = q; } else if (q < m2) m2 = q; } R.sep = m; R.sep2 = m2; R.ct = s.play.t; } if (R.first === undefined) { const c = s.carrier(); if (c && c.touched !== undefined && (!s.play.caught || c.touched >= s.t - 0.02) && (c.ai.runner || c.slot !== 'QB') ) { R.first = s.toPlay(c.p.x, c.p.z, {}).d / YD; R.ft = s.play.t; } } } });
    R.yards = res.yards; R.why = res.why; R.t = res.t; R.press = press;
    for (const e of ev) { const S = (i) => sim.players[i]?.slot; if (e.type === 'throw') { R.throwAt = e.at; R.away = e.to < 0; R.to = S(e.to); R.route = sim.players[e.to]?.ai.routeName; } if (e.type === 'catch') { R.cmp = true; const c = sim.players[e.by]; R.caught = e.by; } if (e.type === 'intercept') R.int = true; if (e.type === 'drop') R.drop = true; if (e.type === 'sack') R.sack = true; if (e.type === 'fumble') R.fum = true; if (e.type === 'miss') R.miss = (R.miss || 0) + 1; if (e.type === 'breakTackle') R.broke = (R.broke || 0) + 1; }
    const th = sim.play.thrown; if (th) R.air = th.air / YD; if (sim.play.caught && R.cmp) R.yac = R.yards - sim.toPlay(0, sim.play.caught.z, {}).d / YD; if (o.kind === 'pass' && !R.throwAt && !R.sack) R.scr = true; R.flip = flip; R.seed = seed; rows.push(R);
  }
  return rows;
}
if (!isMainThread) parentPort.postMessage(work(workerData));
else {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf('--' + k); return i < 0 ? null : a[i + 1]; }, N = +(a[0] && !a[0].startsWith('--') ? a[0] : 600), W = +(opt('w') || 3), t0 = Date.now(), seed = +(opt('seed') || 1);
  const rows = (await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { n: Math.ceil(N / W), seed: seed * 50 + i, only: opt('only'), off: opt('off')?.split(','), def: opt('def')?.split(','), spots: (opt('spot') || '12-88').split('-').map(Number), fixed: opt('sit')?.split(',').map(Number) } }); w.on('message', ok); w.on('error', no); })))).flat();
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(rows));
  const avg = (v) => v.length ? v.reduce((x, y) => x + y, 0) / v.length : NaN, pct = (n, d) => 100 * n / (d || 1), F = (x, w = 6, k = 1) => (Number.isFinite(x) ? x.toFixed(k) : '-').padStart(w), med = (v, q = 0.5) => { const s = [...v].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const runs = rows.filter((r) => r.kind === 'run'), pas = rows.filter((r) => r.kind === 'pass');
  const R = (name, v) => { const y = v.map((r) => r.yards); console.log(name.padEnd(13), 'n', F(v.length, 5, 0), 'ypc', F(avg(y), 6, 2), 'stuffed', F(pct(y.filter((x) => x <= 0).length, y.length), 5, 0), '10+', F(pct(y.filter((x) => x >= 10).length, y.length), 5), 'p10/25/50/75/90/95', [0.1, 0.25, 0.5, 0.75, 0.9, 0.95].map((q) => F(med(y, q), 5)).join(''), 'before', F(avg(v.filter((r) => r.first !== undefined).map((r) => r.first)), 5), 'fum', v.filter((r) => r.fum).length); };
  const P = (name, v) => { const at = v.filter((r) => r.throwAt && !r.away), db = v.length, y = (x) => (x.int ? 0 : x.cmp ? x.yards : 0); console.log(name.padEnd(13), 'n', F(db, 5, 0), 'sack', F(pct(v.filter((r) => r.sack).length, db), 5), 'scr', F(pct(v.filter((r) => r.scr).length, db), 5), 'away', F(pct(v.filter((r) => r.away).length, db), 4), 'comp', F(pct(at.filter((r) => r.cmp).length, at.length), 5), 'Y/A', F(avg(v.filter((r) => r.throwAt).map(y)), 5), 'INT', F(pct(at.filter((r) => r.int).length, at.length), 4), 'air', F(avg(at.map((r) => r.air)), 5), 'yac', F(avg(at.filter((r) => r.cmp && r.yac !== undefined).map((r) => r.yac)), 5), F(med(at.filter((r) => r.cmp && r.yac !== undefined).map((r) => r.yac)), 5), '20+', F(pct(v.filter((r) => r.yards >= 20).length, db), 5), 'ttt', F(avg(at.map((r) => r.throwAt)), 5, 2), 'press', F(pct(v.filter((r) => r.press && (!r.throwAt || r.press < r.throwAt)).length, db), 4, 0), 'yds/db', F(avg(v.map((r) => r.yards)), 5, 2)); };
  if (runs.length) { R('RUNS', runs); console.log('  NFL                 4.40 stuffed    18 10+   11.0                      -1.0  1.0  3.0  6.0 10.0 15.0 before   1.5'); }
  if (pas.length) {
    P('PASSES', pas); console.log('  NFL                sack   6.5 scr   5.4 away  4.0 comp  68.0 Y/A   7.1 INT  2.2 air   7.7 yac   5.2   3.0 20+   8.9 ttt  2.75 press   33 yds/db  6.25');
    const at = pas.filter((r) => r.throwAt && !r.away), B = [['<0', -99, 0, 18.1, 81, 4.5, 9.3], ['0-4', 0, 5, 26.3, 78, 5.3, 4.7], ['5-9', 5, 10, 23, 71, 6.6, 3.4], ['10-14', 10, 15, 12.1, 58, 8.6, 3.3], ['15-19', 15, 20, 9.1, 53, 10.8, 4], ['20-29', 20, 30, 7.2, 41, 11.2, 5.2], ['30-39', 30, 40, 2.7, 32, 12.2, 5.7], ['40+', 40, 99, 1.6, 27, 13.5, 7]];
    for (const [n, lo, hi, sh, c, ya, yc] of B) { const v = at.filter((r) => r.air >= lo && r.air < hi); console.log('  ', n.padEnd(6), 'share', F(pct(v.length, at.length), 5), `(${sh})`.padEnd(7), 'comp', F(pct(v.filter((r) => r.cmp).length, v.length), 5), `(${c})`.padEnd(5), 'int', F(pct(v.filter((r) => r.int).length, v.length), 4), 'Y/A', F(avg(v.map((r) => (r.cmp ? r.yards : 0))), 5), `(${ya})`.padEnd(7), 'yac', F(avg(v.filter((r) => r.cmp && r.yac !== undefined).map((r) => r.yac)), 5), `(${yc})`, v.length); }
  }
  { const T = (nm, v) => { const m = v.reduce((a, r) => a + (r.miss || 0), 0), b = v.reduce((a, r) => a + (r.broke || 0), 0), t = v.filter((r) => r.why === 'down').length; console.log(nm.padEnd(8), 'missed', (m / v.length).toFixed(2), 'broken', (b / v.length).toFixed(2), 'per play; missed+broken / all tries', F(pct(m + b, m + b + t), 5), '(NFL 10-14)'); };
    if (runs.length) T('runs', runs); const c = pas.filter((r) => r.cmp); if (c.length) { T('catches', c); const S = (nm, v) => console.log('  ', nm.padEnd(8), 'n', F(v.length, 4, 0), 'nearest man at the catch', F(avg(v.map((r) => r.sep)), 5), 'second', F(avg(v.map((r) => r.sep2)), 5), 'yards before first touch', F(avg(v.filter((r) => r.first !== undefined).map((r) => r.first - (r.yards - r.yac))), 5), 'after', F(avg(v.filter((r) => r.first !== undefined).map((r) => r.yards - r.first)), 5), 'never touched', v.filter((r) => r.first === undefined).length); S('all', c); S('screens', c.filter((r) => r.air < 0)); S('0-9', c.filter((r) => r.air >= 0 && r.air < 10)); S('10-19', c.filter((r) => r.air >= 10 && r.air < 20)); S('20+', c.filter((r) => r.air >= 20)); } }
  for (const by of (opt('by') || '').split(',').filter(Boolean)) { console.log('-- by ' + by); const G = {}; for (const r of rows) (G[r[by]] ||= []).push(r); for (const [k, v] of Object.entries(G).sort((x, y) => y[1].length - x[1].length)) (v[0].kind === 'run' && v.every((r) => r.kind === 'run') ? R : v.every((r) => r.kind === 'pass') ? P : (nm, vv) => { const q = vv.filter((r) => r.kind === 'run'), w = vv.filter((r) => r.kind === 'pass'); if (q.length) R(nm, q); if (w.length) P(nm, w); })(k, v); }
  console.log(`${rows.length} plays in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
