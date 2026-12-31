// What the cameras show, in numbers and without a browser. The real cameras (src/app/show.js, src/render/director.js) film real
// games in Node; ten times a second it is written down how tall the men who matter stand on the glass, and whether they are on
// it, under the score or under a thumb.
//   node tools/eyes.mjs [390x844,844x390] [plays per size] [seed]        ONLY=run,def shows these moments only
import { registerHooks } from 'node:module';
registerHooks({ resolve(spec, ctx, next) { return next(spec === 'three' ? new URL('../vendor/three/three.module.min.js', import.meta.url).href : spec, ctx); } });
const at = (p) => new URL(p, import.meta.url).href;
const THREE = await import('three'), motion = await import(at('../src/anim/motion.js')); await motion.loadMotion(at('../assets/anim/motion.bin'));
const { Session } = await import(at('../src/app/session.js')), { Extras } = await import(at('../src/app/extras.js')), { Show } = await import(at('../src/app/show.js')), { Hud } = await import(at('../src/app/hud.js')), { Director } = await import(at('../src/render/director.js')), { userPlayer } = await import(at('../src/sim/user.js')), { loadSettings } = await import(at('../src/config.js'));

/** The part of the glass that belongs to the players, 0..1 across and down: under the score, clear of both thumbs; on a television over the score. */
export function free(x, y, w, h) {
  if (x < 0.01 || x > 0.99 || y > 0.985) return false; if (w > h && h >= 520) return y < 0.865 || x < 0.21 || x > 0.79; if (w >= 600 && h >= 600) return y > 0.065; // (a window on a desk, about square: the strip lies on top, and nobody's thumbs)
  if (h > w) return y > 0.165 && (y < 0.735 || x > 0.40 && x < 0.52);
  return y > 0.135 && (y < 0.46 || x > 0.27 && x < 0.67 || x >= 0.67 && y < 0.62 && x < 0.71 || x <= 0.27 && y < 0.52);
}
/** A game that is filmed for the user of team `user`, played by the computer. */
export function createView({ size = '390x844', seed = 7, user = 0, home = 'POR', away = 'ORL', auto = true, minutes = 5, roam = true, sim = {} } = {}) {
  const [width, height] = size.split('x').map(Number), camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 400), settings = { ...loadSettings(), camera: 'player', camHeight: 0.5 };
  const app = { trials: { on: false }, width, height, camera, settings, screen: 'game', film: null, replay: null, paused: false, practice: null, userId: -1, manual: true, ui: null, ground: { group: {} }, quality: {}, school: { on: false, holdsCamera: () => false, quiet() {}, model: () => null, campus: () => null }, card: (x) => x, ratings: {}, world: {} };
  app.session = new Session({ motion, home, away, seed, settings: { user, auto, quarterLen: minutes * 60 }, ...sim }); app.teams = app.session.sim.teams; app.director = new Director(camera); app.show = new Show(app); app.extras = new Extras(motion, { officials: 7, bench: 14 }); app.hud = new Hud(app); app.show.open(); app.separation = () => ({ sep: 1, open: 0.5 });
  const g = app.session.sim.game, s = app.session, v = {}, cmd = { moveX: 0, moveY: 0, sprint: 0, camYaw: 0, actions: [] }; let hold = 0, eyeOn = -1, eyeAt = 0;
  /** The computer moves the user's men, but a pass is the user's own business: he looks for the most open man and lets it go after two seconds. */
  function passer() {
    const m = s.sim, P = m.play, q = m.players[P.qb]; cmd.actions = []; cmd.camYaw = app.director.yaw; m.setUser(cmd); if (g.phase !== 'live' || P.special || P.offTeam !== user || P.off?.kind !== 'pass' || !q?.hasBall || q.ai.runner) { hold = 0; return; }
    if (roam && P.t > 0.6 && !P.charge && m.tick % 48 === 0) { let best = -1, bo = -1; for (const id of P.reads) { const e = m.players[id], near = Math.min(...m.players.filter((d) => d.team !== e.team && d.onField).map((d) => Math.hypot(d.p.x - e.p.x, d.p.z - e.p.z))), o = Math.min(near, 5) + Math.max(0, (e.p.z - P.losZ) * P.dir) * 0.08; if (o > bo) { bo = o; best = id; } } if (best >= 0) cmd.actions.push({ look: best }); }
    if (P.t > 1.7 + (g.playNo % 5) * 0.25 || (P.pressure || 0) > 0.75 && P.t > 1) { if (!hold) { hold = 1; cmd.actions.push('chargeStart'); } else if (++hold === 18) cmd.actions.push('chargeEnd'); else if (hold > 60) hold = 0; }
  }
  return {
    app, sim: s.sim, session: s,
    step(dt = 1 / 60) {
      app.show.shown = g.playNo; passer(); s.tick(); app.extras.step(dt, s.sim); if (s.cut) { s.cut = false; app.extras.place(s.sim.play); } const u = userPlayer(s.sim); app.userId = u ? u.id : -1;
      app.show.update(dt); if (app.show.scene) app.show.scene = null; s.view(1); app.show.shot(); app.director.update(dt, app.show.context()); app.hud.m.mode = app.hud.mode(s.sim, user);
    },
    /** One man on the glass: x, y of his middle, top and foot, his height in CSS pixels. */
    see(id) { const p = s.out[id].p, a = app.hud.project(p[15], p[16] + 0.25, p[17], v), top = a.y, tx = a.x, f = a.front, b = app.hud.project(p[0], 0, p[2], v); return { x: (tx + b.x) / 2, top, foot: b.y, h: b.y - top, front: f && b.front, on: f && b.front && b.x > 0 && b.x < width && b.y > 0 && top < height, clear: f && b.front && free(tx / width, top / height, width, height) && free(b.x / width, b.y / height, width, height) }; },
    /** Who stands between the lens and his chest: the id of the first one (22 and up: an official), or -1. A man the picture lets the light through (Director.veil) hides nobody, and one who has his arms around him belongs to him. */
    hides(id) {
      const q = s.out[id].p, C = camera.position, T = [q[0] * 0.4 + q[15] * 0.6, q[1] * 0.4 + q[16] * 0.6, q[2] * 0.4 + q[17] * 0.6], dx = T[0] - C.x, dz = T[2] - C.z, D = dx * dx + dz * dz, veil = app.director.veil; let who = -1, first = 1;
      for (let i = 0; i < 22 + app.extras.men.length; i++) {
        if (i === id || i < 22 && !s.sim.players[i].onField || veil && veil[i] > 0.45) continue; const m = i < 22 ? s.out[i].p : null, e = m ? null : app.extras.men[i - 22]; let near = 9, at = 0;
        for (let k = 0; k <= 6; k++) { const f = k / 6 * 1.12, x = m ? m[0] + (m[15] - m[0]) * f : e.p.x, y = m ? m[1] + (m[16] - m[1]) * f : 0.95 + 0.8 * f, z = m ? m[2] + (m[17] - m[2]) * f : e.p.z, u = ((x - C.x) * dx + (z - C.z) * dz) / D; if (u < 0.02 || u > 1) continue; const g = Math.hypot(C.x + dx * u - x, C.y + (T[1] - C.y) * u - y, C.z + dz * u - z); if (g < near) { near = g; at = u; } }
        const px = m ? m[0] : e.p.x, pz = m ? m[2] : e.p.z; if (near < 0.27 && at < first && Math.hypot(px - q[0], pz - q[2]) > 0.95) { first = at; who = i; }
      }
      return who;
    },
    /** The men who matter now: the user's, the one with the ball, the one he looks at (half a second after he turned to him), the two who come for the runner first. */
    who() {
      const m = s.sim, P = m.play, c = m.carrier(), o = {}; if (app.userId >= 0) o.me = app.userId; if (c) o.ball = c.id; else if (g.phase === 'dead' && g.result?.by >= 0) o.ball = g.result.by; if (P.qb >= 0 && !P.special) o.qb = P.qb; if (!P.special && P.offTeam === user && ['offPre', 'pass', 'air'].includes(app.hud.m.mode) && P.off?.kind !== 'run' && P.focus >= 0) { if (P.focus !== eyeOn) { eyeOn = P.focus; eyeAt = m.t; } if (m.t - eyeAt > 0.5) o.read = P.focus; P.reads.filter((q) => q !== P.focus).forEach((q, i) => { o[`other${i}`] = q; }); }
      if (c && c.ai.runner && g.phase === 'live') { const d = c.team === P.offTeam ? P.dir : -P.dir; m.players.filter((e) => e.onField && e.team !== c.team && e.state === 'up').map((e) => ({ id: e.id, k: (e.p.z - c.p.z) * d, x: Math.abs(e.p.x - c.p.x) })).filter((q) => q.k > 0.5 && q.k < 14 && q.x < 9).sort((a, b) => a.k + a.x - b.k - b.x).slice(0, 2).forEach((q, i) => { o[`threat${i + 1}`] = q.id; }); }
      return o;
    },
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const A = process.argv, sizes = (A[2] || '390x844,844x390').split(','), plays = +(A[3] || 60), seed = +(A[4] || 7), only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const size of sizes) {
    const T = {}, t0 = Date.now(), hid = { n: 0, all: 0, worst: 0, long: 0, by: {} }; let n = 0, streak = 0, behind = -1;
    for (const user of [0, 1]) {
      const view = createView({ size, seed: seed + user, user }), g = view.sim.game; let i = 0, was = null, vel = null, last = ''; const n0 = n;
      while (n < n0 + plays / 2 && g.phase !== 'final' && i++ < 60 * 60 * 40) {
        const before = g.phase; view.step(); if (g.phase === 'live' && before !== 'live') n++; if (!(g.phase === 'live' || g.phase === 'presnap' || g.phase === 'dead' && g.phaseT < 1.6)) { was = null; continue; }
        const key = `${g.phase === 'live' ? view.app.hud.m.mode : g.phase}:${view.app.director.shot}`, R = T[key] ||= { n: 0, shake: 0, k: 0, men: {} };
        const c = view.sim.carrier(); if (g.phase === 'live' && c) { // whoever has the ball: is he to be seen?
          hid.all++; const h = view.hides(c.id); if (h >= 0) { hid.n++; if (!streak) behind = h; streak++; } if (h < 0 || g.phase !== 'live') { if (streak > 15) { hid.long++; const w = `${g.phase === 'live' && user === view.sim.play.offTeam ? 'offense' : 'defense'} ${view.app.director.shot}:${behind >= 22 ? 'official' : view.sim.players[behind].slot}`; hid.by[w] = (hid.by[w] || 0) + 1; } hid.worst = Math.max(hid.worst, streak); streak = 0; } } else streak = 0;
        const me = view.app.userId >= 0 ? view.see(view.app.userId) : null, id = `${view.app.userId}|${view.app.director.cuts}`; if (me && was && id === last) { const v = { x: me.x - was.x, y: me.foot - was.y }; if (vel) { R.shake += Math.hypot(v.x - vel.x, v.y - vel.y) * 3600; R.k++; } vel = v; } else vel = null; was = me ? { x: me.x, y: me.foot } : null; last = id;
        if (i % 6) continue; R.n++; const who = view.who(); for (const w in who) { const e = view.see(who[w]), q = R.men[w.replace(/\d/, '')] ||= { n: 0, on: 0, clear: 0, h: 0 }; q.n++; if (e.on) { q.on++; q.h += e.h; } if (e.clear) q.clear++; if (Math.abs(e.x / view.app.width - 0.5) < 0.3) q.mid = (q.mid || 0) + 1; }
      }
    }
    console.log(`\n== ${size}  ${n} plays, ${((Date.now() - t0) / 1000).toFixed(0)} s`); const pc = (a, b) => `${Math.round(100 * a / Math.max(1, b))}%`.padStart(4);
    for (const [k, R] of Object.entries(T).sort()) { if (R.n < 8 || only && !only.some((o) => k.startsWith(o))) continue; console.log(`  ${k.padEnd(20)}${String((R.n / 10).toFixed(0)).padStart(4)}s  calm ${String(Math.round(R.shake / Math.max(1, R.k))).padStart(4)}  ${Object.entries(R.men).map(([w, q]) => `${w} ${String(Math.round(q.h / Math.max(1, q.on))).padStart(3)}px on ${pc(q.on, q.n)} clear ${pc(q.clear, q.n)} middle ${pc(q.mid || 0, q.n)}`).join('   ')}`); }
    console.log(`  the ball carrier is hidden ${(100 * hid.n / Math.max(1, hid.all)).toFixed(1)} % of the time, ${hid.long} times longer than a quarter of a second, at worst ${(hid.worst / 60).toFixed(2)} s   ${JSON.stringify(hid.by)}`);
  }
}
