// How bright is the field, how dark are the shadows, how white is white: measured in the final picture of one fixed play.
//
//   OUT=folder node tools/look/light.mjs [--tier low,medium,high] [--time night] [--weather clear] [--size 390x844]
//                                        [--dpr 1] [--shots set,live,pile] [--teams POR,ORL] [--ui] [--film n] [--maps]
//                                        [--crawl] [--age 0..1]
//
// Every shot is the real page at one exact tick of one exact seed, so two runs can be laid on top of each other. Each is
// drawn three times: as it is, without shadows, and without men. The differences say which pixels are grass, shadow or
// man, so nothing has to be guessed from colours. All numbers are sRGB 0..255 of the finished picture, shadows are shares
// of the same grass without a shadow. The targets for a clear night stand at the end of every line.
//
// --crawl moves the camera like a slow chase for eight frames and follows fixed spots of grass through them: how much a
// spot changes from one frame to the next, against how much neighbouring spots differ. Above about half the turf boils.
// --age shows the turf as it looks after that share of a game.
import { open } from '../shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';

const A = process.argv.slice(2), arg = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const OUT = process.env.OUT || `${os.tmpdir()}/pad-level`, size = arg('size', '390x844'), dpr = +arg('dpr', 1), tiers = arg('tier', 'low').split(','), time = arg('time', 'night'), skies = arg('weather', 'clear').split(',');
const shots = arg('shots', 'set,live,pile').split(','), [home, away] = arg('teams', 'POR,ORL').split(','), ui = A.includes('--ui'), maps = A.includes('--maps'), film = +arg('film', 0), crawl = A.includes('--crawl'), age = arg('age', 'null'), name = arg('name', 'light');
fs.mkdirSync(OUT, { recursive: true });

// Play against call, seconds after the snap (below zero: still at the line), and where the camera stands: null is the
// game's own, otherwise metres from the ball, x to the offense's right and z downfield.
export const SHOTS = {
  set: { off: 'mesh', def: 'c3sky', t: -1 },
  live: { off: 'mesh', def: 'c3sky', t: 1.3 },
  pile: { off: 'izr', def: 'c3sky', t: 'dead' },
  close: { off: 'mesh', def: 'c3sky', t: 1.0, cam: { p: [1.9, 1.25, -9.6], l: [0.1, 0.55, -4.6], fov: 40 } },
  feet: { off: 'mesh', def: 'c3sky', t: 1.0, cam: { p: [2.6, 0.9, -8.3], l: [0.2, 0.15, -4.9], fov: 30 } },
  line: { off: 'mesh', def: 'c3sky', t: 0.7, cam: { p: [5.5, 1.5, -6.5], l: [0, 0.7, 0], fov: 38 } },
  side: { off: 'mesh', def: 'c3sky', t: 1.3, cam: { p: [-41, 14.5, 3], l: [0, 0.8, 3], fov: 26 } },
  bowl: { off: 'mesh', def: 'c3sky', t: 1.0, cam: { p: [0, 4.4, -14], l: [0, 7.5, 30], fov: 52 } },
  back: { off: 'mesh', def: 'c3sky', t: 1.0, cam: { p: [0.4, 3.4, 14], l: [0, 6.5, -40], fov: 50 } },
  stand: { off: 'mesh', def: 'c3sky', t: 1.0, cam: { p: [2, 3.0, -8], l: [24, 6.5, 6], fov: 36 } },
};

// ---- runs in the page -----------------------------------------------------------------------------------------------
const PAGE = (() => {
  const YD = 0.9144, app = window.PL.app, L = window.LOOK = {};
  const quiet = (fn) => { const p = app.post, r = p.render, R = app.renderer, q = R.render; p.render = () => {}; R.render = () => {}; try { fn(); } finally { p.render = r; R.render = q; } };
  L.play = async ({ off, def, t, cam, spot = 36 }, seed) => {
    app.practice = true; app.open({ seed, settings: { user: 0, auto: false, quarterLen: 900, difficulty: 'pro', practice: { off, def, flip: false, spot, hash: 0 } } }); app.enter('pass'); app.speed = 1;
    const g = () => app.session.sim.game, step = () => { app.update(1 / 60); app.render(1 / 60); };
    quiet(() => {
      for (let i = 0; i < 600 && g().phase !== 'presnap'; i++) step();
      for (let i = 0; i < 90; i++) step();
      if (t !== -1) { g().snap(); for (let i = 0; i < 60 * 14; i++) { step(); if (t === 'dead' ? g().phase === 'dead' && g().phaseT > 0.25 : app.session.sim.play.t >= t) break; } }
    });
    const Q = app.session.sim.play, put = ([x, y, z]) => [Q.ballX - x * Q.dir, y, Q.losZ + z * Q.dir]; L.cam = cam ? { p: put(cam.p), l: put(cam.l), fov: cam.fov, step: Q.dir } : null; return { t: app.session.sim.play.t, phase: g().phase };
  };
  /** One finished picture with things switched off, as rows from the bottom. */
  L.draw = ({ men = true, shadows = true, paint = false, dt = 0 } = {}) => {
    const { camera, world, athletes, post, renderer } = app, F = world.lights.field, keep = [F.uShade.value, F.uSunMap.value], ground = app.ground.group.visible, fx = app.fx.group.visible;
    if (L.cam) { camera.position.set(...L.cam.p); camera.fov = L.cam.fov; camera.lookAt(...L.cam.l); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); athletes.update(camera); }
    if (!men) { athletes.group.visible = false; app.ball.group.visible = false; } if (!paint) app.ground.group.visible = false; app.fx.group.visible = false;
    const f = app.session.sim.ball.p; renderer.info.reset(); renderer.info.autoReset = false; world.update(dt, { camera, focus: { x: f.x, z: f.z }, excitement: 0.3, homeBias: 0.5, clock: 134, score: [17, 14] });
    if (!shadows) { F.uShade.value = L.blank(); F.uSunMap.value = 0; }
    post.render(dt, { focusDist: 10, dof: 0 }); L.calls = renderer.info.render.calls; L.tris = renderer.info.render.triangles; renderer.info.autoReset = true;
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    F.uShade.value = keep[0]; F.uSunMap.value = keep[1]; athletes.group.visible = true; app.ball.group.visible = true; app.ground.group.visible = ground; app.fx.group.visible = fx;
    return { w, h, px };
  };
  /** The two shadow pictures behind the turf (what stands where, and what light is left) as one PNG. */
  L.maps = () => {
    const { shade } = app.world.lights, c = document.createElement('canvas'); let n = 0;
    for (const k of ['slabs', 'shade']) { const t = shade.targets[k], w = t.width, d = new Uint8Array(w * w * 4), g = c.getContext('2d'); if (!n) { c.width = w * 2; c.height = w; } const b = new Uint8Array(w * w * 4); app.renderer.readRenderTargetPixels(t, 0, 0, w, w, b); const im = new ImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, q = ((w - 1 - y) * w + x) * 4; for (let i = 0; i < 3; i++) im.data[q + i] = b[o + i]; im.data[q + 3] = 255; } g.putImageData(im, w * n++, 0); }
    return c.toDataURL('image/png').split(',')[1];
  };
  const mid = (a, q = 0.5) => { if (!a.length) return NaN; a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))]; };
  const rgb = (list, q = 0.5) => [0, 1, 2].map((c) => Math.round(mid(list.map((v) => v[c]), q)));
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lab = (r, g, b) => { r = lin(r); g = lin(g); b = lin(b); const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  L.crawl = () => {
    const frames = [], base = L.cam || (() => { const c = app.camera, d = new c.position.constructor(0, 0, -1).applyQuaternion(c.quaternion), k = -c.position.y / Math.min(-0.05, d.y); return { p: c.position.toArray(), l: [c.position.x + d.x * k, 0, c.position.z + d.z * k], fov: c.fov }; })(), keep = L.cam, spots = { near: [], mid: [], far: [] };
    const cam = app.camera, project = (x, z) => { const v = cam.matrixWorldInverse.elements, pr = cam.projectionMatrix.elements, y = 0.018, vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], vz = v[2] * x + v[6] * y + v[10] * z + v[14]; return vz > -0.3 ? null : [(pr[0] * vx / -vz + 1) / 2, (pr[5] * vy / -vz + 1) / 2, -vz]; };
    for (let i = 0; i < 8; i++) {
      const s = Math.sign(base.l[2] - base.p[2]) || 1; L.cam = { ...base, p: [base.p[0] + 0.013 * i, base.p[1] - 0.004 * i, base.p[2] + s * 0.045 * i], l: [base.l[0] + 0.011 * i, base.l[1], base.l[2] + s * 0.045 * i] };
      const f = L.draw({ men: false, shadows: false }); if (!i) for (let u = 0.03; u < 1; u += 0.013) for (let v = 0.02; v < 0.62; v += 0.0061) {     // spots spread evenly over the picture, not over the field
        const e = cam.matrixWorld.elements, pr = cam.projectionMatrix.elements, vx = (u * 2 - 1) / pr[0], vy = (v * 2 - 1) / pr[5], dx = e[0] * vx + e[4] * vy - e[8], dy = e[1] * vx + e[5] * vy - e[9], dz = e[2] * vx + e[6] * vy - e[10]; if (dy > -1e-3) continue; const k = (0.018 - e[13]) / dy, x = e[12] + dx * k, z = e[14] + dz * k, d = k * Math.hypot(dx, dy, dz);
        const cell = z / (5 * YD), line = Math.abs(cell - Math.round(cell)) * 5 * YD; if (Math.abs(x) > 24 || Math.abs(z) > 45 || line < 0.4 || Math.abs(Math.abs(x) - 3) < 0.7 || (Math.abs(x) > 10.4 && Math.abs(x) < 13.6) || Math.hypot(x, z) < 6.5) continue; spots[d < 9 ? 'near' : d < 24 ? 'mid' : 'far'].push({ x, z, y: [] });
      }
      const { w, h, px } = f; for (const k in spots) for (const s of spots[k]) { const q = project(s.x, s.z); if (!q) { s.y.push(NaN); continue; } const X = q[0] * w - 0.5, Y = q[1] * h - 0.5, x = Math.floor(X), y = Math.floor(Y), a = X - x, b = Y - y; if (x < 0 || y < 0 || x > w - 2 || y > h - 2) { s.y.push(NaN); continue; } const g = (i, j) => { const o = ((y + j) * w + x + i) * 4; return lum(px[o], px[o + 1], px[o + 2]); }; s.y.push((g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b); }
    }
    L.cam = keep; const out = {}; for (const k in spots) { const s = spots[k].filter((v) => v.y.every(Number.isFinite)); if (s.length < 60) continue; let move = 0, n = 0; for (const v of s) for (let i = 1; i < 8; i++) { move += (v.y[i] - v.y[i - 1]) ** 2; n++; } const m = s.reduce((a, v) => a + v.y[0], 0) / s.length; let grain = 0, c = 0; for (let i = 1; i < s.length; i++) if (Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z) < 1.5) { grain += (s[i].y[0] - s[i - 1].y[0]) ** 2 / 2; c++; } out[k] = { change: +(Math.sqrt(move / n) / m * 100).toFixed(1), grain: +(Math.sqrt(grain / Math.max(1, c)) / m * 100).toFixed(1), n: s.length }; }
    return out;
  };
  L.measure = () => {
    L.draw(); const P = L.draw(), S = L.draw({ shadows: false }), N = L.draw({ shadows: false, men: false }), { w, h } = P, cam = app.camera, e = cam.matrixWorld.elements, pr = cam.projectionMatrix.elements, sim = app.session.sim, W = app.session.view(1);
    const at = (x, y) => { const vx = ((x + 0.5) / w * 2 - 1) / pr[0], vy = ((y + 0.5) / h * 2 - 1) / pr[5], dx = e[0] * vx + e[4] * vy - e[8], dy = e[1] * vx + e[5] * vy - e[9], dz = e[2] * vx + e[6] * vy - e[10]; if (dy > -1e-4) return null; const k = -e[13] / dy; return [e[12] + dx * k, e[14] + dz * k, k * Math.hypot(dx, dy, dz)]; };
    const stripe = { near: [], mid: [], far: [] }, soft = [], shade = [], contact = [], white = [], all = [], bowl = [], black = [0, 0], men = [];
    const feet = []; sim.players.forEach((p, i) => { if (!p.onField) return; const q = W[i].p; for (const j of [16, 20]) feet.push({ i, x: q[j * 3], y: q[j * 3 + 1], z: q[j * 3 + 2], ratio: [], rgb: [] }); men.push({ i, x: q[0], z: q[2], y: q[1], team: p.team }); });
    const isMan = (o) => Math.abs(S.px[o] - N.px[o]) + Math.abs(S.px[o + 1] - N.px[o + 1]) + Math.abs(S.px[o + 2] - N.px[o + 2]) > 14;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, p = at(x, y), man = isMan(o), c = [P.px[o], P.px[o + 1], P.px[o + 2]], Y = lum(...c);
      if (man) { all.push(c); if (Math.max(...c) - Math.min(...c) < 34) white.push(c); }
      if (!p || Math.abs(p[0]) > 41 || Math.abs(p[1]) > 68) { if (p === null && !man) bowl.push(c); continue; }
      black[1]++; if (Y < 24) black[0]++;
      if (man || Math.abs(p[0]) > 24 || Math.abs(p[1]) > 45) continue;
      const ratio = lum(...c) / Math.max(1, lum(S.px[o], S.px[o + 1], S.px[o + 2])), cell = p[1] / (5 * YD), edge = Math.abs(cell - Math.round(cell)) * 5 * YD, painted = Math.min(N.px[o], N.px[o + 1], N.px[o + 2]) > 105 || Math.abs(Math.abs(p[0]) - 3.0) < 0.6 || (Math.abs(p[0]) > 10.6 && Math.abs(p[0]) < 13.4);
      if (!painted && Math.abs(edge - 1.14) > 0.12 && edge > 0.25 && ratio > 0.97) { const band = p[2] < 9 ? 'near' : p[2] < 24 ? 'mid' : 'far'; stripe[band].push([cell, c, Y]); }
      if (!painted && edge > 0.12) for (const f of feet) { const d = Math.hypot(p[0] - f.x, p[1] - f.z); if (d < 0.75 && f.y < 0.2) { f.ratio.push(ratio); f.rgb.push(c); if (d > 0.22 && ratio < 0.94) { soft.push(ratio); shade.push(c); } } }
    }
    for (const f of feet) if (f.ratio.length > 60) contact.push(mid(f.ratio, 0.03));
    // how far every man stands out from what is right around him, in Lab units: 10 is a hint, 40 is plain
    const sep = []; for (const m of men) {
      const top = project(m.x, 1.9, m.z), low = project(m.x, 0, m.z); if (!top || !low) continue; const H = Math.abs(top[1] - low[1]), cx = low[0], x0 = Math.max(0, Math.round(cx - H * 0.45)), x1 = Math.min(w - 1, Math.round(cx + H * 0.45)), y0 = Math.max(0, Math.round(low[1] - H * 0.12)), y1 = Math.min(h - 1, Math.round(top[1] + H * 0.12)); if (H < 14 || x1 - x0 < 6 || y1 - y0 < 10) continue;
      const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = (y * w + x) * 4, c = lab(P.px[o], P.px[o + 1], P.px[o + 2]), k = isMan(o) ? a : b; k[0] += c[0]; k[1] += c[1]; k[2] += c[2]; k[3]++; }
      if (a[3] > 20 && b[3] > 20) sep.push({ team: m.team, d: Math.hypot(a[0] / a[3] - b[0] / b[3], a[1] / a[3] - b[1] / b[3], a[2] / a[3] - b[2] / b[3]), l: a[0] / a[3] - b[0] / b[3] });
    }
    function project(x, y, z) { const v = cam.matrixWorldInverse.elements, vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], vz = v[2] * x + v[6] * y + v[10] * z + v[14]; if (vz > -0.3) return null; const X = (pr[0] * vx / -vz + 1) / 2 * w, Y = (pr[5] * vy / -vz + 1) / 2 * h; return X < 0 || X >= w || Y < 0 || Y >= h ? null : [X, Y]; }
    const out = { size: [w, h], calls: L.calls, tris: L.tris };
    // the mowing may change on the five-yard lines or half way between them: whichever tells two kinds of grass apart
    const side = (v, off) => (((Math.floor(v[0] + off) % 2) + 2) % 2), everything = [...stripe.near, ...stripe.mid], apart = (off) => { const s = [[], []]; for (const v of everything) s[side(v, off)].push(v[2]); return Math.abs(mid(s[0]) - mid(s[1])); }, off = apart(0) >= apart(0.5) ? 0 : 0.5; out.on = off ? 'between the lines' : 'on the lines';
    for (const k of ['near', 'mid', 'far']) { const a = [], b = []; for (const v of stripe[k]) (side(v, off) ? a : b).push(v[1]); if (a.length > 60 && b.length > 60) { const A = rgb(a), B = rgb(b), [lit, dark] = lum(...A) > lum(...B) ? [A, B] : [B, A]; out[k] = { lit, dark, darker: +(1 - lum(...dark) / lum(...lit)).toFixed(3) }; } else if (a.length + b.length > 60) out[k] = { lit: rgb(a.length > b.length ? a : b) }; }
    out.soft = { share: +mid(soft).toFixed(2), low: +mid(soft, 0.1).toFixed(2), high: +mid(soft, 0.9).toFixed(2), rgb: rgb(shade) }; out.contact = +mid(contact).toFixed(2);
    out.white = Math.round(mid(white.map((c) => lum(...c)), 0.985)); out.whiteRGB = rgb(white.filter((c) => lum(...c) >= out.white - 6)); out.whiteMid = Math.round(mid(white.map((c) => lum(...c)).filter((v) => v > 90), 0.5));
    out.bowl = rgb(bowl); out.sunk = +(black[0] / black[1] * 100).toFixed(2);
    const part = (t) => { const s = sep.filter((v) => v.team === t).map((v) => v.d); return s.length ? [Math.round(mid(s, 0.15)), Math.round(mid(s))] : null; }; out.apart = { home: part(0), away: part(1) };
    return out;
  };
  return 1;
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: +size.split('x')[0] < 1000, dpr, timeout: 95000 });
  const ev = (src) => tab.evaluate(async (s) => { const v = await (0, eval)(`(async()=>{ return (${s}) })()`); return JSON.parse(JSON.stringify(v ?? null)); }, src), say = (...a) => console.log(...a);
  let failed = 0;
  try {
    await tab.waitForFunction('window.READY === true', null, { timeout: 90000 });
    await ev(`(PL.app.manual = true, PL.app.quality.set({ dynamic: false }), 1)`); await ev(`(${PAGE})()`);
    await ev(`(async()=>{ const T = await import('three'); LOOK.blank = () => (LOOK.t1 ||= (() => { const t = new T.DataTexture(new Uint8Array([255,255,255,255]), 1, 1); t.needsUpdate = true; return t; })()); return 1; })()`);
    for (const tier of tiers) for (const weather of skies) {
      await ev(`(async()=>{ const a = PL.app; a.stage.open(null); a.settings.tier='${tier}'; a.quality.setTier('${tier}'); a.settings.time='${time}'; a.settings.weather='${weather}'; a.match({ home:'${home}', away:'${away}', userTeam: 0, time:'${time}', weather:'${weather}' }); if (a.world) { a.world.dispose(); a.world = null; } await a.buildWorld(); a.world.age = ${+age || +age === 0 && age !== 'null' ? +age : 'null'}; a.resize(); return 1; })()`);
      for (const s of shots) {
        const spec = SHOTS[s]; await ev(`LOOK.play(${JSON.stringify(spec)}, 7)`);
        const m = await ev('LOOK.measure()'), file = `${OUT}/${name}-${s}-${time}-${weather}-${tier}.png`;
        const hide = (on) => ev(`(document.getElementById('ui').style.display = ${on} ? 'none' : '', 1)`); if (!ui) await hide(true); await ev(`(LOOK.draw({ paint: ${ui} }), 1)`); await tab.screenshot({ path: file });
        const c = (v) => (v ? v.join(',') : '-'), g = (b, k) => (m[b] ? `${k} lit ${c(m[b].lit)} dark ${c(m[b].dark)}${m[b].darker !== undefined ? ` (-${Math.round(m[b].darker * 100)}%)` : ''}` : `${k} -`);
        say(`${s} ${time} ${weather} ${tier} ${m.size.join('x')}  ${m.calls} calls ${Math.round(m.tris / 1000)}k tris  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
        say(`  grass   ${g('near', 'near')} | ${g('mid', 'mid')} | ${g('far', 'far')}     want 95..115,128..150,58..80, dark -12..20%, mown ${m.on}`);
        say(`  shadow  ${Math.round(m.soft.share * 100)}% (${Math.round(m.soft.low * 100)}..${Math.round(m.soft.high * 100)}) as ${c(m.soft.rgb)}     want 60..78%, green      contact ${Math.round(m.contact * 100)}%     want 30..45%`);
        say(`  white   ${m.white} as ${c(m.whiteRGB)}, middle ${m.whiteMid}     want 225..245     stands ${c(m.bowl)}     sunk ${m.sunk}% of the field below 24     apart home ${c(m.apart.home)} away ${c(m.apart.away)}`);
        if (crawl) { const k = await ev('LOOK.crawl()'); say(`  crawl   ${Object.entries(k).map(([b, v]) => `${b} ${v.change}% from frame to frame, ${v.grain}% from spot to spot`).join(' | ')}     want the first well below the second`); }
        if (maps) fs.writeFileSync(file.replace('.png', '-maps.png'), Buffer.from(await ev('LOOK.maps()'), 'base64'));
        for (let i = 0; i < film; i++) { await ev(`(LOOK.cam ? (LOOK.cam.p[2] += 0.02 * LOOK.cam.step, LOOK.draw({}), 1) : (PL.app.update(1/60), PL.app.render(1/60), LOOK.draw({}), 1))`); await tab.screenshot({ path: file.replace('.png', `-f${i}.png`) }); }
        if (!ui) await hide(false);
      }
    }
  } catch (e) { failed = 1; say('FAILED', e.message.slice(0, 900)); }
  if (errors.length) { say(`page errors ${errors.length}:\n` + errors.slice(0, 6).join('\n').slice(0, 3000)); failed = 1; }
  await close(); process.exit(failed);
}
