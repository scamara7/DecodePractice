// Every uniform as a man on the field wears it, for judging a design:  OUT=folder node tools/look/kits.mjs [POR,ORL] [night|day] [1920x620] [row|front|back|men|far]
// row = three uniforms, each from the front, on the run and from behind; front, back = one man close; men = nine men of one team side by side
import { open } from '../shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';
const OUT = process.env.OUT || `${os.tmpdir()}/kits`, [, , ids = 'POR,ORL,SAT,SLC,STL,COL,MEM,SAC', time = 'night', size = '1920x620', what = 'row', only = 'home,away,alt', tier = 'ultra'] = process.argv; fs.mkdirSync(OUT, { recursive: true });
const { tab, errors, close } = await open({ page: 'index.html', size, touch: false, dpr: 1, timeout: 120000 }), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 });
  await tab.evaluate(async ({ time, tier }) => {
    const a = PL.app; a.manual = true; a.setSetting('tier', tier); a.setSetting('dynamicRes', false);
    a.bus.emit('startGame', { home: 'POR', away: 'ORL', userTeam: 0, time, weather: 'clear', minutes: 4, difficulty: 'pro' }); await new Promise((r) => setTimeout(r, 300));
    const p = a.post, r = p.render, R = a.renderer, q = R.render, adv = (s) => { p.render = () => {}; R.render = () => {}; try { for (let i = 0; i < Math.round(s * 60); i++) { a.update(1 / 60); a.render(1 / 60); } } finally { p.render = r; R.render = q; } };
    const copy = (W) => ({ p: Array.from(W.p), q: Array.from(W.q), scale: W.scale }), poses = {}; let guard = 0;
    while (guard++ < 900) {
      const G = PL.sim.game; if (a.show?.scene && G.phase !== 'playcall') { a.bus.emit('next', {}); adv(0.1); continue; }
      if (G.choice) { a.bus.emit('choose', { id: G.choice.options[0].id }); adv(0.2); continue; }
      if (a.hud?.m?.mode === 'kick') { const p0 = a.input.poll; a.input.poll = (m) => { const c = p0.call(a.input, m); c.actions.push('kickPower'); return c; }; adv(1 / 60); a.input.poll = p0; adv(0.4); continue; }
      if (PL.sim.play.special && G.phase !== 'dead') { adv(0.5); continue; }
      if (G.phase === 'playcall') { a.bus.emit('callPlay', { id: G.possession === 0 ? 'verts' : 'c3sky' }); adv(0.4); continue; }
      if (G.phase === 'presnap') { adv(3); a.bus.emit('snap', {}); for (let k = 0; k < 40 && PL.sim.game.phase !== 'live'; k++) { const p0 = a.input.poll; a.input.poll = (m) => { const c = p0.call(a.input, m); c.actions.push('snap'); return c; }; adv(1 / 60); a.input.poll = p0; adv(0.05); } adv(1.9); const P = PL.sim.players.filter((e) => e.onField && e.pos === 'WR'), e = P.sort((x, y) => Math.hypot(y.v?.x ?? 0, y.v?.z ?? 0) - Math.hypot(x.v?.x ?? 0, x.v?.z ?? 0))[0]; poses.run = copy(a.session.view(1)[e.id]); break; }
      if (G.phase === 'dead') a.bus.emit('next', {}); adv(0.4);
    }
    const S = a.stage; if (S) { S.open('teams'); p.render = () => {}; R.render = () => {}; S.pick({ home: a.teams[0], away: a.teams[1], window: [0, 0, 1, 1] }); S.render(1 / 60); p.render = r; R.render = q; poses.stand = copy(S.W[2]); poses.hips = copy(S.W[4]); poses.tuck = copy(S.W[0]); S.open(null); }
    // turns a pose to yaw y and puts it at x, z
    const yawOf = (W) => { const [x, yy, z, w] = W.q; return Math.atan2(2 * (x * z + w * yy), 1 - 2 * (x * x + yy * yy)); };
    window.place = (i, name, x, z, yaw, scale) => { const W = poses[name], out = { p: [], q: [], scale }, d = yaw - yawOf(W), c = Math.cos(d), s = Math.sin(d), k = scale / W.scale, X0 = W.p[0], Z0 = W.p[2], hs = Math.sin(d / 2), hc = Math.cos(d / 2);
      for (let b = 0; b < W.p.length / 3; b++) { const X = (W.p[b * 3] - X0) * k, Z = (W.p[b * 3 + 2] - Z0) * k; out.p.push(x + X * c + Z * s, W.p[b * 3 + 1] * k, z - X * s + Z * c); const [qx, qy, qz, qw] = W.q.slice(b * 4, b * 4 + 4); out.q.push(hc * qx + hs * qz, hc * qy + hs * qw, hc * qz - hs * qx, hc * qw - hs * qy); }
      a.athletes.setPose(i, out); };
    window.men = (id) => PL.sim.teams.find((t) => t.id === id)?.roster || null;
  }, { time, tier });
  say('ready');
  for (const id of ids.split(',')) for (const kit of what === 'row' ? ['all'] : only.split(',')) {
    const url = await tab.evaluate(async ({ id, kit, what }) => {
      const a = PL.app, A = a.athletes, { TEAM } = await import(new URL('src/football/teams.js', document.baseURI)), { facesOf } = await import(new URL('src/football/scouting.js', document.baseURI)), team = TEAM[id], faces = facesOf(team), cam = a.camera;
      a.render(1 / 60); a.ground.group.visible = false; a.words?.hide?.(); a.ball.group.visible = false; for (let i = 0; i < A.max; i++) A.setVisible(i, false);
      let n = 0, wide = 8.8, ty = 0.98, fov = 11, cz = 0; const X = 3, Z = -9, D = Math.PI / 180;
      const man = (m, kit, pose, x, yaw, z = 0, more = {}) => { A.setLook(n, { kind: 'player', team, kit, number: m.num, name: m.last, pos: m.pos, height: m.height, bulk: m.ph.bulk, ...m.look, ...more }); place(n, pose, X + x, Z + z, yaw * D, m.height / 1.88); A.setVisible(n, true); n++; };
      if (what === 'row') ['home', 'away', 'alt'].forEach((k, i) => { man(faces[0], k, 'hips', -3.9 + i * 2.95, 14); man(faces[2], k, 'run', -2.95 + i * 2.95, 75); man(faces[1], k, 'stand', -2.05 + i * 2.95, 172); });
      else if (what === 'front') { man(faces[0], kit, 'hips', -0.45, 22); man(faces[1], kit, 'stand', 0.5, -28); wide = 2.0; ty = 1.38; }
      else if (what === 'back') { man(faces[0], kit, 'hips', -0.45, 170); man(faces[2], kit, 'stand', 0.5, 205); wide = 2.0; ty = 1.38; }
      else if (what === 'far') { ['home', 'away', 'alt'].forEach((k, i) => { man(faces[2], k, 'run', -9 + i * 7, 40); man(faces[1], k, 'stand', -6.5 + i * 7, 175); }); wide = 34; ty = 1.6; }
      else { const all = PL.sim.players.filter((p) => p.team === 0).slice(0, 27); ['QB', 'HB', 'WR', 'TE', 'C', 'T', 'DE', 'MLB', 'CB'].forEach((pos, i) => { const e = all.find((p) => p.pos === pos) || PL.sim.players.find((p) => p.pos === pos); man({ num: e.num, last: e.last, pos, height: e.height, ph: e.ph, look: e.appearance }, kit, i % 2 ? 'stand' : 'hips', -3.9 + i * 0.98, i % 3 === 1 ? 160 : i % 3 ? -30 : 20); }); }
      const aspect = a.width / a.height, dist = wide / aspect / (2 * Math.tan(fov * D / 2)); cam.aspect = aspect; cam.fov = fov; cam.clearViewOffset(); cam.position.set(X, ty + dist * 0.02, Z + dist); cam.lookAt(X, ty, Z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); A.update(cam);
      a.world.update(1 / 60, { camera: cam, focus: { x: X, y: 1, z: Z }, excitement: 0.4, homeBias: 1, clock: 600, score: [0, 0] }); a.post.render(1 / 60, { focusDist: dist, dof: what === 'far' ? 0 : 0.6 }); a.ground.group.visible = true;
      return a.canvas.toDataURL('image/jpeg', 0.94);
    }, { id, kit, what });
    fs.writeFileSync(`${OUT}/${id}-${kit}-${what}.jpg`, Buffer.from(url.split(',')[1], 'base64')); say(id, kit);
  }
} catch (e) { say('FAILED', e.message.slice(0, 700)); }
console.log('errors', errors.length, errors.slice(0, 5)); await close(); process.exit(0);
