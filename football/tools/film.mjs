// Draws a play from above as a strip of moments with trails, so football can be checked by eye.
//   node tools/film.mjs --off stick --def c3sky --seed 3 --times 0,1,2,3 --out play.png   (add --flip, --hash -2.8, --spot 35)
// Offense attacks up the picture. Offense blue, defense red, ball yellow, eyes dashed.
import { createRequire } from 'node:module';
import { scenario, runPlay } from '../src/football/scenario.js';
import { YD, FIELD } from '../src/core/units.js';

import { takeSlot } from './slots.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
export function record({ max = 12, ...o }) {
  const sim = scenario(o), frames = [], events = [], los = sim.play.losZ;
  const snap = () => frames.push({ t: sim.play.t, P: sim.players.map((e) => ({ x: e.p.x, z: e.p.z, vx: e.v.x, vz: e.v.z, s: e.slot, o: e.side === 'O', st: e.state, eng: !!e.engaged, yaw: e.yaw, why: e.ai.why })), b: { x: sim.ball.p.x, y: sim.ball.p.y, z: sim.ball.p.z, st: sim.ball.state }, focus: sim.play.focus, qb: sim.play.qb });
  snap();
  const result = runPlay(sim, { max, events, each: snap });
  return { sim, frames, events, result, los };
}
export function svg({ frames, events, result, los }, times) {
  const S = 8, W = FIELD.HALF_W * 2 / YD * S, back = 14, fwd = 40, H = (back + fwd) * S, X = (x) => (FIELD.HALF_W - x) / YD * S, Y = (z) => H - ((z - los) / YD + back) * S;
  const last = frames[frames.length - 1].t; let out = '';
  times.filter((t) => t <= last + 0.6).forEach((t, k) => {
    const idx = Math.min(frames.length - 1, Math.round(t * 60)), f = frames[idx]; let s = `<rect width="${W}" height="${H}" fill="#1d3b2a"/>`;
    for (let y = -10; y <= fwd; y += 5) s += `<line x1="0" x2="${W}" y1="${Y(los + y * YD)}" y2="${Y(los + y * YD)}" stroke="${y === 0 ? '#7fd0ff' : y === 10 ? '#ffd21f' : '#ffffff40'}" stroke-width="${y === 0 || y === 10 ? 2 : 1}"/>`;
    f.P.forEach((p, i) => {
      let d = ''; for (let j = Math.max(0, idx - 90); j <= idx; j += 4) d += (d ? 'L' : 'M') + X(frames[j].P[i].x).toFixed(1) + ' ' + Y(frames[j].P[i].z).toFixed(1);
      const c = p.o ? '#57a6ff' : '#ff6f61';
      s += `<path d="${d}" fill="none" stroke="${c}" stroke-opacity=".55" stroke-width="2"/><circle cx="${X(p.x)}" cy="${Y(p.z)}" r="6.5" fill="${p.st === 'up' ? c : '#555'}" stroke="${p.eng ? '#fff' : i === f.focus ? '#ffd21f' : 'none'}" stroke-width="1.6"/><line x1="${X(p.x)}" y1="${Y(p.z)}" x2="${X(p.x + Math.sin(p.yaw) * 1.1)}" y2="${Y(p.z + Math.cos(p.yaw) * 1.1)}" stroke="#fff" stroke-width="1.5"/><text x="${X(p.x)}" y="${Y(p.z) + 16}" font-size="8.5" fill="#fff" text-anchor="middle">${p.s}</text>`;
    });
    const q = f.P[f.qb], r = f.P[f.focus]; if (q && r) s += `<line x1="${X(q.x)}" y1="${Y(q.z)}" x2="${X(r.x)}" y2="${Y(r.z)}" stroke="#ffd21f" stroke-opacity=".5" stroke-dasharray="4 4"/>`;
    s += `<circle cx="${X(f.b.x)}" cy="${Y(f.b.z)}" r="${3 + f.b.y * 0.6}" fill="#ffd21f"/><text x="6" y="16" font-size="14" fill="#fff" font-weight="700">${f.t.toFixed(2)} s</text>`;
    out += `<g transform="translate(${k * (W + 8)},0)">${s}</g>`;
  });
  const n = times.filter((t) => t <= last + 0.6).length, w = n * (W + 8), ev = events.filter((e) => !['footstep', 'playCalled'].includes(e.type)).map((e) => `${e.at.toFixed(2)} ${e.type}`).join('  ');
  return { w, h: H + 40, s: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H + 40}" font-family="Arial"><rect width="${w}" height="${H + 40}" fill="#111"/>${out}<text x="8" y="${H + 25}" font-size="15" fill="#fff">${ev}   => ${result ? result.why + ' ' + result.yards.toFixed(1) + ' yds' : ''}</text></svg>` };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const rec = record({ off: arg('off', 'stick'), def: arg('def', 'c3sky'), seed: Number(arg('seed', 1)), flip: process.argv.includes('--flip'), spot: Number(arg('spot', 35)), hash: Number(arg('hash', 0)) });
  const v = svg(rec, arg('times', '0,0.8,1.6,2.4,3.2').split(',').map(Number)), free = await takeSlot('browser', 3), b = await chromium.launch(), p = await b.newPage({ viewport: { width: Math.round(v.w), height: v.h } });
  await p.setContent(`<body style="margin:0">${v.s}</body>`); await p.screenshot({ path: arg('out', '/tmp/film.png') }); await b.close();
  console.log(rec.events.map((e) => `${e.at.toFixed(2)} ${e.type}`).join(' | '), '=>', JSON.stringify(rec.result));
}
