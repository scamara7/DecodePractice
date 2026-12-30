// Start here. The start picture is part of the page, the menu follows as soon as the code is there, and the stadium is fetched and
// built behind both. What is pressed meanwhile begins by itself when everything stands (App.stands).
import { START } from './app/manifest.js';
import { again, ahead } from './core/bytes.js';

const $ = (id) => document.getElementById(id);
/** What is being done, and how much of the way lies behind us when it begins. */
const STEPS = { title: ['Taping ankles', 0], athletes: ['Taping ankles', 0.1], stadium: ['Turning on the lights', 0.35], kickoff: ['Teams taking the field', 0.7], light: ['Focusing the cameras', 0.8] };

/** One line for all of it: two thirds are the bytes that have come, the browser reports every file it has finished, one third the work done. */
function progress() {
  const base = new URL('.', document.baseURI).href, all = Object.values(START).reduce((a, n) => a + n, 0), seen = new Set(); let got = 0, step = ['Loading', 0], app = null, po = null;
  const show = () => { const f = Math.max(0.03, Math.min(1, 0.65 * got / all + 0.35 * step[1])); $('boot')?.style.setProperty('--p', f.toFixed(3)); app?.ui?.progress(f, step[0]); };
  const take = (list) => { for (const e of list) { const f = e.name.startsWith(base) ? decodeURI(e.name.slice(base.length)).split('?')[0] : ''; if (START[f] && !seen.has(f)) { seen.add(f); got += START[f]; } } show(); };
  try { po = new PerformanceObserver((l) => take(l.getEntries())); po.observe({ type: 'resource', buffered: true }); } catch { /* no bytes on very old browsers, the steps still count */ }
  return { of(a) { app = a; a.parts.bus.on('screen', ({ name }) => { if (name === 'loading') show(); }); a.parts.bus.on('wait', show); }, say(name) { step = STEPS[name] || step; show(); }, stop() { po?.disconnect(); } };
}

/** Play can be pressed from the first picture on, with a hand, a key or a pad: what was pressed before there is a menu is pressed in the menu as soon as it is there. */
function eager() {
  const now = $('now'); let on = false; const press = () => { on = true; now.classList.add('on'); }, key = (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); press(); } };
  const pad = setInterval(() => { for (const p of navigator.getGamepads?.() || []) if (p?.buttons[0]?.pressed || p?.buttons[9]?.pressed) press(); }, 50);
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
  line.of(app); await app.init((step) => { line.say(step); if (step === 'title') { pressed(); leave($('boot')); } });
  line.stop(); app.start(); window.PL = { app, get sim() { return app.session.sim; } };
  requestAnimationFrame(() => requestAnimationFrame(() => { leave($('still')); window.READY = true; }));      // the first living picture is on the canvas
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
