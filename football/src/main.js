// Start here. The start picture is part of the page, the menu follows as soon as the code is there, and the stadium is fetched and
// built behind both. What is pressed meanwhile begins by itself when everything stands (App.stands).
import { START } from './app/manifest.js';
import { again, ahead } from './core/bytes.js';

const $ = (id) => document.getElementById(id);
/** What is being done, and how much of the way lies behind us when it begins. */
const STEPS = { title: ['Taping ankles', 0], athletes: ['Taping ankles', 0.05], stadium: ['Turning on the lights', 0.15], kickoff: ['Teams taking the field', 0.35], light: ['Focusing the cameras', 0.4, 0.6] };      // the third number: how much of the way is in the step itself

/** One line for all of it: two thirds are the bytes that have come, the browser reports every file it has finished, one third the work done. */
function progress() {
  const base = new URL('.', document.baseURI).href, all = Object.values(START).reduce((a, n) => a + n, 0), seen = new Set(); let got = 0, step = ['Loading', 0], app = null, po = null;
  const show = () => { const f = Math.max(0.03, Math.min(1, 0.65 * got / all + 0.35 * step[1])); $('boot')?.style.setProperty('--p', f.toFixed(3)); app?.ui?.progress(f, step[0]); };
  const take = (list) => { for (const e of list) { const f = e.name.startsWith(base) ? decodeURI(e.name.slice(base.length)).split('?')[0] : ''; if (START[f] && !seen.has(f)) { seen.add(f); got += START[f]; } } show(); };
  try { po = new PerformanceObserver((l) => take(l.getEntries())); po.observe({ type: 'resource', buffered: true }); } catch { /* no bytes on very old browsers, the steps still count */ }
  return { of(a) { app = a; a.parts.bus.on('screen', ({ name }) => { if (name === 'loading') show(); }); a.parts.bus.on('wait', show); }, say(name, share = 0) { const s = STEPS[name]; if (s) step = [s[0], s[1] + share * (s[2] || 0)]; show(); }, stop() { po?.disconnect(); } };
}

/** Play can be pressed from the first picture on, with a hand, a key or a pad: what was pressed before there is a menu is pressed in the menu as soon as it is there. */
function eager() {
  const now = $('now'); let on = false; const press = () => { on = true; now.classList.add('on'); }, key = (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); press(); } };
  const pad = setInterval(() => { try { for (const p of navigator.getGamepads?.() || []) if (p?.buttons[0]?.pressed || p?.buttons[9]?.pressed) press(); } catch { clearInterval(pad); } }, 50); // (a page inside another one may be forbidden to look at the pads)
  now.addEventListener('click', press); addEventListener('keydown', key);
  return () => { clearInterval(pad); removeEventListener('keydown', key); if (on) document.querySelector('.title .go-now')?.click(); };
}

async function boot() {
  const pressed = eager(), line = progress(), parts = await again(() => import('./app/parts.js')), { App, motion, athlete } = parts;
  ahead(Object.keys(START).filter((f) => /^assets\/.*(json|webp|jpg)$/.test(f)).map((f) => new URL('../' + f, import.meta.url)));      // the code is here: now everything else at once, while it is being set up
  const moves = motion.loadMotion(new URL('../assets/anim/motion.json', import.meta.url));
  const app = new App($('field'), $('ui'), {
    motion, createQuality: parts.createQuality, renderStill: parts.renderStill, createWorld: parts.createWorld, createPost: parts.createPost, SIDELINE_SPOTS: parts.SIDELINE_SPOTS,
    createUI: parts.createUI, createInput: parts.createInput, createAudio: parts.createAudio, bus: parts.createBus(),
    quick: new URLSearchParams(location.search).has('quick'),     // for tools: neither timed nor warmed up
    sorry,
    async createAthletes(renderer, q) { const [assets] = await Promise.all([athlete.loadAthletes(renderer, new URL('../assets/models/', import.meta.url)), moves]); return new athlete.AthleteRenderer(assets, { max: 48, quality: q }); },
  });
  line.of(app); await app.init((step, share) => { line.say(step, share); if (step === 'title') { pressed(); leave($('boot')); } });
  line.stop(); app.start(); window.PL = { app, get sim() { return app.session.sim; } };
  // The start picture stays until the living one looks the same: the finest paint of the men is the last thing to be built (warm.js). Whoever goes somewhere else sees that at once.
  const twice = (f) => requestAnimationFrame(() => requestAnimationFrame(f)), same = () => app.athletes.assets.sharp !== false || app.screen !== 'title' || app.menu !== 'title';
  app.covered = !same(); const uncover = () => { if (!same()) return void setTimeout(uncover, 60); app.covered = false; twice(() => leave($('still'))); }; twice(() => { window.READY = true; uncover(); });
}
function leave(el) { el?.classList.add('done'); setTimeout(() => el?.remove(), 600); }

/** What went wrong and what to do about it. */
function sorry(e) {
  console.error(e); const gl = /WebGL/i.test(e.message);
  $('boot') || document.body.append(Object.assign(document.createElement('div'), { id: 'boot' }));
  $('boot').className = 'broken'; $('boot').innerHTML = `<div class="sorry"><b>${gl ? 'No 3D picture here' : 'That did not load'}</b><p>${gl ? 'This browser does not draw 3D right now. Close other tabs, or open the page in Safari or Chrome.' : 'The connection dropped on the way. Check it, then try again.'}</p><button>Try again</button></div>`;
  $('boot').querySelector('button').onclick = () => location.reload();
}

boot().catch(sorry);
