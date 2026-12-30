// Open a page in headless Chromium, run steps, save screenshots, and report every console error.
//
//   node tools/shoot.mjs --page tests/pages/world.html --size 1280x720 --out /path/shot.png \
//        --wait "window.READY" --eval "PL.camera('broadcast')" --eval "PL.advance(60)"
//
// Options: --page (default index.html), --query "a=1", --size WxH, --dpr n, --touch, --wait <js expr that turns true>,
//          --eval <js> (repeatable, awaited in order), --out <png> (repeatable: the n-th --eval is followed by the
//          n-th --out when the counts match; otherwise a single shot is taken at the end), --timeout ms.
// WebGL runs on the CPU here (SwiftShader), so a heavy frame takes seconds: drive the game with fixed
// ticks (PL.advance) rather than real time, and keep the size small unless you need detail.
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
import { takeSlot } from './slots.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/usr/local/lib/node_modules/playwright')); }

function args(argv) {
  const o = { eval: [], out: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k === 'touch') { o.touch = true; continue; }
    const v = argv[++i];
    if (k === 'eval' || k === 'out') o[k].push(v); else o[k] = v;
  }
  return o;
}

// The game times the graphics chip and warms it up before it starts (src/app/pace.js); here that only costs time, so it is left out unless query says something else.
export async function open({ page = 'index.html', query = page === 'index.html' ? 'quick' : '', size = '1280x720', dpr = 1, touch = false, timeout = 60000, init = null } = {}) {
  const own = process.env.PAD_SLOT, free = await takeSlot(own || 'browser', own ? 1 : 3); // the machine is shared: three browsers at a time, the rest wait their turn (PAD_SLOT=name: one more, for whoever puts the parts together)
  const { server, port } = await serve(0);
  const [width, height] = size.split('x').map(Number);
  // Where this container has it, Mesa's software renderer paints the same picture in a quarter of the time (PAD_RENDERER=swiftshader-llvm-fast
  // goes back). Two threads each, so that three browsers share four cores; a film that has the machine to itself takes PAD_THREADS=4.
  const env = { ...process.env, CHROMIUM_WEBGL_RENDERER: process.env.PAD_RENDERER || 'lavapipe-patched', CHROMIUM_LAVAPIPE_THREADS: process.env.PAD_THREADS || '2', SWIFTSHADER_THREADS: process.env.PAD_THREADS || '2' };
  const browser = await chromium.launch({ env, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(dpr), hasTouch: touch, isMobile: touch });
  if (init) await ctx.addInitScript(init); // what a host page would put there before ours runs
  const tab = await ctx.newPage();
  tab.setDefaultTimeout(Number(timeout));
  const errors = [];
  tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().startsWith('Failed to load') ? `${m.text()} ${m.location().url}` : m.text()); });   // a missing file is only worth something with its name
  tab.on('pageerror', (e) => errors.push(String(e.stack || e)));
  await tab.goto(`http://127.0.0.1:${port}/${page}${query ? '?' + query : ''}`);
  return { tab, errors, close: async () => { await browser.close(); server.close(); free(); } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const o = args(process.argv.slice(2));
  const s = await open(o);
  let code = 0;
  try {
    if (o.wait) await s.tab.waitForFunction(o.wait, null, { timeout: Number(o.timeout || 60000) });
    const paired = o.out.length > 1 && o.out.length === o.eval.length;
    for (let i = 0; i < o.eval.length; i++) {
      const r = await s.tab.evaluate(async (src) => { const v = await (0, eval)(`(async()=>{ return (${src}) })()`); try { return JSON.stringify(v); } catch { return String(v); } }, o.eval[i]);
      if (r !== undefined && r !== 'null') console.log(`eval ${i}: ${r}`);
      if (paired) { await s.tab.screenshot({ path: o.out[i] }); console.log('saved', o.out[i]); }
    }
    if (!paired && o.out.length) { await s.tab.screenshot({ path: o.out[0] }); console.log('saved', o.out[0]); }
  } catch (e) { console.error('FAILED', e.message); code = 1; }
  if (s.errors.length) { console.error(`page errors (${s.errors.length}):\n` + s.errors.slice(0, 12).join('\n')); code = 1; }
  await s.close();
  process.exit(code);
}
