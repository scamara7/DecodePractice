// One question at a time: runs a matrix of plays against calls many times and prints what happened.
//   node tools/lab.mjs run|pass [n per pair] [--off a,b] [--def a,b] [--workers 6]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { scenario, runPlay } from '../src/football/scenario.js';
import { OFFENSE, DEFENSE } from '../src/football/playbook/index.js';
import { YD } from '../src/core/units.js';

function work({ jobs, n, seed }) {
  const rows = [];
  for (const [off, def] of jobs) {
    let sim = null;
    for (let k = 0; k < n; k++) {
      if (!sim || k % 8 === 0) sim = scenario({ seed: seed + k * 7 + rows.length * 131, off, def, spot: 40, flip: k % 2 === 1 }); else sim = scenario({ off, def, spot: 40, flip: k % 2 === 1, sim });
      const ev = [], r = { off, def, first: null, touch: null, at: 0, free: 0 }; let hand = 0, press = 0;
      const res = runPlay(sim, { events: ev, each: (s) => { const c = s.carrier(); if (c && c.touched !== undefined && r.first === null) { r.first = s.toPlay(c.p.x, c.p.z, {}).d / YD; r.touch = s.players[c.touchedBy]?.slot; r.at = s.play.t; } if (!press && s.play.pressure > 0.6 && !s.play.thrown) press = s.play.t; } });
      for (const e of ev) { if (e.type === 'handoff') hand = e.at; if (e.type === 'tackle') r.by = sim.players[e.by]?.slot; if (e.type === 'miss') r.miss = (r.miss || 0) + 1; if (e.type === 'breakTackle') r.broke = (r.broke || 0) + 1; if (e.type === 'sack') r.sack = 1; if (e.type === 'fumble') r.fum = 1; if (e.type === 'intercept') r.int = 1; if (e.type === 'drop') r.drop = 1; if (e.type === 'catch') { r.cmp = 1; } if (e.type === 'throw') { r.throwAt = e.at; r.away = e.away; r.dist = e.dist; } }
      r.after = r.first === null ? null : res.yards - r.first; r.held = r.first === null ? null : res.t - r.at; Object.assign(r, { hand, press, yards: res.yards, why: res.why, t: res.t, air: sim.play.thrown?.air / YD }); rows.push(r);
    }
  }
  return rows;
}
if (!isMainThread) parentPort.postMessage(work(workerData));
else {
  const arg = process.argv.slice(2), kind = arg[0] || 'run', n = +(arg[1] || 40), opt = (k) => { const i = arg.indexOf('--' + k); return i < 0 ? null : arg[i + 1]; };
  const offs = opt('off') ? opt('off').split(',') : OFFENSE.filter((p) => p.kind === kind).map((p) => p.id), defs = opt('def') ? opt('def').split(',') : DEFENSE.map((d) => d.id), W = +(opt('workers') || 6);
  const jobs = offs.flatMap((o) => defs.map((d) => [o, d])), parts = Array.from({ length: W }, (_, i) => jobs.filter((_, j) => j % W === i)), t0 = Date.now();
  const rows = (await Promise.all(parts.filter((p) => p.length).map((jobs, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { jobs, n, seed: 1000 + i * 977 } }); w.on('message', ok); w.on('error', no); })))).flat();
  const avg = (a, f) => { const v = a.map(f).filter((x) => x !== null && x !== undefined && !Number.isNaN(x)); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : NaN; }, pct = (a, f) => 100 * a.filter(f).length / (a.length || 1), F = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-').padStart(6);
  const line = (name, a) => { if (kind === 'run') { const by = {}; for (const r of a) by[r.touch] = (by[r.touch] || 0) + 1; console.log(name.padEnd(12), 'ypc', F(avg(a, (r) => r.yards), 2), 'stuffed', F(pct(a, (r) => r.yards <= 0), 0), '10+', F(pct(a, (r) => r.yards >= 10), 0), 'before contact', F(avg(a, (r) => r.first)), 'at', F(avg(a, (r) => r.first === null ? null : r.at), 2), 'after', F(avg(a, (r) => r.after), 1), 'in', F(avg(a, (r) => r.held), 2), 'hand', F(avg(a, (r) => r.hand || null), 2), 'broke', F(avg(a, (r) => r.broke || 0), 2), 'miss', F(avg(a, (r) => r.miss || 0), 2), 'fum', F(pct(a, (r) => r.fum), 1), ' first:', Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => k + ' ' + v).join(' ')); }
    else { const att = a.filter((r) => r.throwAt && !r.away), all = a.length; console.log(name.padEnd(12), 'n', F(all, 0), 'comp', F(100 * att.filter((r) => r.cmp).length / (att.length || 1)), 'ypa', F(avg(a.filter((r) => r.throwAt), (r) => (r.int ? 0 : r.yards)), 2), 'int', F(pct(att, (r) => r.int)), 'sack', F(pct(a, (r) => r.sack)), 'press', F(pct(a, (r) => r.press), 0), 'ttt', F(avg(a, (r) => r.throwAt || null), 2), 'air', F(avg(att, (r) => r.air)), 'yac', F(avg(att.filter((r) => r.cmp && !r.int), (r) => r.yards - r.air)), 'run', F(pct(a, (r) => !r.throwAt && !r.sack), 1), 'away', F(pct(a, (r) => r.away), 1), 'drop', F(pct(att, (r) => r.drop)), '20+', F(pct(a, (r) => !r.int && r.yards >= 20)), 'ypp', F(avg(a, (r) => (r.int ? -45 : r.yards)), 2)); } };
  line('ALL', rows); console.log(''); for (const o of offs) line(o, rows.filter((r) => r.off === o)); console.log(''); for (const d of defs) line(d, rows.filter((r) => r.def === d));
  console.log(`${rows.length} plays in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
