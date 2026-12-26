// Start here. Loads every part of the game, shows honest progress while it does, and hands them to the app.
import { FILES, TOTAL } from './app/manifest.js';

const $ = (id) => document.getElementById(id);
const MB = (b) => (b / 1048576).toFixed(1);

/** Progress in real bytes: the browser reports every file it has finished, we know how big each one is. */
function watchDownloads() {
  const base = new URL('.', document.baseURI).href, seen = new Set(); let got = 0, step = '';
  const show = () => { $('boot').style.setProperty('--p', Math.max(0.02, Math.min(1, got / TOTAL)).toFixed(3)); $('status').textContent = step || `${MB(got)} of ${MB(TOTAL)} MB`; };
  const take = (list) => { for (const e of list) { const f = e.name.startsWith(base) ? decodeURI(e.name.slice(base.length)).split('?')[0] : ''; if (FILES[f] && !seen.has(f)) { seen.add(f); got += FILES[f]; } } show(); };
  let po = null;
  try { po = new PerformanceObserver((l) => take(l.getEntries())); po.observe({ type: 'resource', buffered: true }); } catch { /* no progress on very old browsers, loading still works */ }
  return { say(t) { step = t; show(); }, stop() { po?.disconnect(); } };
}

const STEPS = { athletes: 'Taping ankles', stadium: 'Turning on the lights', kickoff: 'Teams taking the field', light: 'Focusing the cameras' };

async function boot() {
  const progress = watchDownloads();
  const [{ App }, motion, athlete, world, post, quality, stadium, ui, input, audio, bus] = await Promise.all([
    import('./app/app.js'), import('./anim/motion.js'), import('./render/athlete.js'), import('./render/world.js'), import('./render/post.js'), import('./render/quality.js'),
    import('./render/sideline.js'), import('./ui/ui.js'), import('./input/input.js'), import('./audio/audio.js'), import('./ui/bus.js'),
  ]);
  await motion.loadMotion(new URL('../assets/anim/motion.json', import.meta.url));
  const app = new App($('field'), $('ui'), {
    motion, createQuality: quality.createQuality, renderStill: quality.renderStill, createWorld: world.createWorld, createPost: post.createPost, SIDELINE_SPOTS: stadium.SIDELINE_SPOTS,
    createUI: ui.createUI, createInput: input.createInput, createAudio: audio.createAudio, bus: bus.createBus(),
    quick: new URLSearchParams(location.search).has('quick'),     // for tools: neither timed nor warmed up
    async createAthletes(renderer, q) { const assets = await athlete.loadAthletes(renderer, new URL('../assets/models/', import.meta.url)); return new athlete.AthleteRenderer(assets, { max: 48, quality: q }); },
  });
  await app.init((step) => progress.say(STEPS[step] || step));
  progress.stop();
  app.start();
  window.PL = { app, get sim() { return app.session.sim; } };
  $('boot').classList.add('done'); setTimeout(() => $('boot').remove(), 500);
  window.READY = true;
}

boot().catch((e) => {
  console.error(e);
  $('status').textContent = `The game could not start: ${e.message}. Reload to try again.`;
});
