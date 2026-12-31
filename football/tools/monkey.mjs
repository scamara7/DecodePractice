// Somebody who presses everything, at any moment: random taps on whatever can be tapped, sticks, keys, a turned phone, a hidden
// page, other picture qualities, half finished games. Nothing is painted, so a minute here is about ten minutes of play. Reports
// errors, numbers that are none, and moments in which the game stood still although nobody had stopped it.
//   node tools/monkey.mjs [seed,seed,...] [seconds of our time per seed] [WxH]
import { open } from './shoot.mjs';
const A = process.argv, seeds = (A[2] || '1,2').split(',').map(Number), budget = +(A[3] || 45) * 1000, size = A[4] || '390x844'; let bad = 0;
for (const seed of seeds) {
  const t0 = Date.now(), { tab, errors: all, close } = await open({ page: 'index.html', size, touch: true, dpr: 1, timeout: 90000 });
  const errors = { get list() { return all.filter((e) => !/voice\.json/.test(e)); }, get length() { return this.list.length; }, push: (e) => all.push(e) };   // the booth's recorded lines are allowed to be missing
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 });
  await tab.evaluate((seed) => {
    const app = window.PL.app, bus = app.bus, root = app.ui.root; app.manual = true; let s0 = seed >>> 0, vt = performance.now(); app.setSetting('tier', 'low');
    const rnd = () => { s0 = (s0 + 0x6d2b79f5) >>> 0; let x = Math.imul(s0 ^ (s0 >>> 15), s0 | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }, pick = (a) => a[(rnd() * a.length) | 0];
    Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};   // these fingers are not real
    Element.prototype.requestFullscreen = () => Promise.resolve();                              // a full screen cannot be given another size
    app.post.render = () => {}; app.renderer.render = () => {}; const M = window.MONKEY = { did: [], counts: {}, stuck: [], still: 0, key: '', seconds: 0, plays: 0, scores: '', screens: {} };
    const note = (k, v = '') => { M.did.push(`${k} ${v}`.trim()); if (M.did.length > 14) M.did.shift(); M.counts[k] = (M.counts[k] || 0) + 1; };
    const fire = (type, t, x, y, id) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0 }));
    let id = 50; const held = [];
    const tap = (x, y, hold) => { const t = document.elementFromPoint(x, y) || root; id++; fire('pointerdown', t, x, y, id); const up = () => { fire('pointerup', t.isConnected ? t : root, x, y, id); if (t.isConnected) t.click?.(); }; if (hold) held.push({ left: rnd() * 0.8, up }); else up(); return t; };
    const act = () => {
      const r = rnd(), can = [...root.querySelectorAll('button, [data-ui], [role=button], .card')].filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 4);
      if (r < 0.52 && can.length) { const b = pick(can), q = b.getBoundingClientRect(); note('tap', (b.dataset.ui || b.textContent || b.className).trim().slice(0, 24)); tap(q.x + q.width * (0.2 + rnd() * 0.6), q.y + q.height * (0.2 + rnd() * 0.6), rnd() < 0.3); }
      else if (r < 0.66) { note('field'); tap(rnd() * innerWidth, rnd() * innerHeight, rnd() < 0.5); }
      else if (r < 0.86) { const code = pick(['Space', 'Enter', 'Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'KeyJ', 'KeyK', 'KeyL', 'KeyI', 'KeyE', 'KeyQ', 'KeyR', 'KeyF', 'Tab', 'Digit1', 'Digit2', 'Digit3']); note('key', code); window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); held.push({ left: rnd() * 1.5, up: () => window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })) }); }
      else if (r < 0.992) { const e = pick([['next', {}], ['next', {}], ['resume', {}], ['resume', {}], ['callPlay', { id: pick(['izr', 'mesh', 'verts', 'powero']) }], ['act', { name: 'snap', id: 'snap', device: 'touch' }], ['pause', {}], ['timeout', {}], ['flipPlay', {}], ['replay', {}], ['choose', { id: 'x' }], ['callPlay', { id: pick(['izr', 'mesh', 'c1', 'nothing', 'verts']), flip: rnd() < 0.5 }], ['film', { on: rnd() < 0.5 }], ['adjust', { open: 'coverage' }], ['adjust', { close: true }], ['filmSeek', { t: rnd() * 9 }], ['nav', { dir: pick(['up', 'down', 'left', 'right']) }]]); note(e[0]); bus.emit(...e); }
      else { const e = pick([['moment', {}], ['moment', { id: pick(['two', 'goal', 'back', 'hold', 'deep']) + pick([1, 2, 3, 4, 5, 6]) }], ['goOn', {}], ['school', { act: 'lesson', id: pick(['safeties', 'coverage', 'highlow', 'flood', 'blitz', 'zone']) }], ['quit', {}], ['quit', {}], ['again', {}], ['startGame', { time: pick(['day', 'night', 'dusk']), weather: pick(['clear', 'rain', 'snow']), minutes: 1 }], ['startPractice', { off: 'izr', def: 'c1' }]]); note(e[0]); bus.emit(...e); }
    };
    M.run = async (seconds) => {
      for (let k = 0; k < seconds * 60; k++) {
        if (rnd() < 0.045) act(); for (let i = held.length - 1; i >= 0; i--) if ((held[i].left -= 1 / 60) <= 0) held.splice(i, 1)[0].up();
        if (app.building) await app.building; app.update(1 / 60); app.render(1 / 60); M.seconds += 1 / 60;
        const g = app.session.sim.game, b = app.session.sim.ball.p; M.screens[app.screen + ' ' + (app.menu || '')] = 1; if (!Number.isFinite(b.x + b.y + b.z)) throw new Error('the ball is nowhere');
        const key = [g.phase, g.playNo, app.screen, app.paused, app.menu, !!app.film, !!app.replay, app.practice].join(); if (key !== M.key) { M.key = key; M.still = 0; } else if (!app.paused && !app.film && app.screen === 'game' && !app.ui.menuOpen && (M.still += 1 / 60) > 75 && M.still < 75.02 && !(g.phase === 'playcall' || g.phase === 'presnap' || g.phase === 'final' || g.choice)) M.stuck.push(`${key} after ${M.did.join(' | ')}`);
      }
      return { seconds: M.seconds, did: M.did.join(' | '), stuck: M.stuck.splice(0) };
    };
  }, seed);
  let r = { seconds: 0 }; const shapes = [size, size.split('x').reverse().join('x')]; let turn = 0;
  try {
    while (Date.now() - t0 < budget && !errors.length) {
      r = await tab.evaluate(() => window.MONKEY.run(8)); for (const s of r.stuck) { bad++; console.log(`seed ${seed}: STOOD STILL ${s}`); }
      const h = (seed * 7 + Math.round(r.seconds)) % 11; if (h === 3) { const [w, q] = shapes[++turn % 2].split('x').map(Number); await tab.setViewportSize({ width: w, height: q }); }
      if (h === 5) await tab.evaluate(async (t) => { await window.PL.app.setSetting('tier', t); }, ['low', 'medium'][turn % 2]);
      if (h === 7) await tab.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); window.dispatchEvent(new Event('visibilitychange')); });
    }
  } catch (e) { errors.push(String(e.message).slice(0, 700)); }
  const end = await tab.evaluate(() => { const m = window.MONKEY, g = window.PL.sim.game; return { counts: m.counts, screens: Object.keys(m.screens), did: m.did.join(' | '), at: `${g.phase} play ${g.playNo} ${g.score.join('-')}`, heap: Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576) }; }).catch(() => ({}));
  console.log(`seed ${seed}: ${Math.round(r.seconds)} s of play in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${errors.length} errors, ${end.at}, ${end.heap} MB, screens: ${(end.screens || []).join(', ')}`);
  if (errors.length) { bad++; console.log(`  ${errors.list.slice(0, 3).map((e) => e.slice(0, 900)).join('\n  ')}\n  before it: ${end.did}`); } await close();
}
console.log(bad ? `${bad} THINGS TO REPAIR` : 'nothing broke'); process.exit(bad ? 1 : 0);
