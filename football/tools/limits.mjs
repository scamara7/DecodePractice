// Does every shader fit into what a phone promises? WebGL 2 guarantees 16 pictures per stage, 15 vectors between corners
// and pixels, 16 values per corner; the software renderer used here allows more and says nothing, a phone shows black men.
// Direct3D 11, which draws WebGL on Windows, has two rules of its own: whole numbers at a corner only when they are normalized
// (otherwise it builds the program a second time in the middle of the first picture), and no more programs for the men than MEN:
// its compiler takes longest for them.
// And, because it once went out black: is the grass in the finished picture green, are the men and the stands neither black nor burnt?
// And the sound: not a note before the first tap, awake after it, its words there, something to hear, silent while the page is hidden.
// Whoever has changed the sound plays a whole quick game with it as well: an endless loop in a shout of the crowd once stopped everybody's game on a third down.
//
//   node tools/limits.mjs [--tier low,medium,high] [--weather clear,rain] [--time night,day]
import { execFileSync } from 'node:child_process';
import { open } from './shoot.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const LIMIT = { pixel: 14, corner: 8, both: 20, vectors: 12, values: 16, flat: 0 }, MEN = 12;      // five kinds of cloth and skin near and close, hair, shadow; the numbers: a little under what is promised: where we stand now, so that nobody creeps back up unseen

/** Runs in the page: what every program of the renderer really uses. */
function measure() {
  const gl = PL.app.renderer.getContext(), out = [], size = { [gl.FLOAT]: 1, [gl.FLOAT_VEC2]: 2, [gl.FLOAT_VEC3]: 3, [gl.FLOAT_VEC4]: 4, [gl.FLOAT_MAT3]: 9, [gl.FLOAT_MAT4]: 16, [gl.FLOAT_MAT2]: 4 };
  const samplers = new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D]);
  const lengths = { float: 1, int: 1, uint: 1, vec2: 2, ivec2: 2, vec3: 3, ivec3: 3, vec4: 4, ivec4: 4, mat3: 12, mat4: 16 };
  for (const p of PL.app.renderer.info.programs) {
    const g = p.program; if (!gl.isProgram(g)) continue; const [vs, fs] = [p.vertexShader, p.fragmentShader].map((s) => gl.getShaderSource(s) || ''); const used = { pixel: [], corner: [] };
    // what the preprocessor leaves over: enough of it to tell which stage reads a picture
    const strip = (src) => { const defs = new Map(), out = [], stack = [true]; for (const l of src.split('\n')) { const m = /^\s*#\s*(define|undef|ifdef|ifndef|if|elif|else|endif)\b\s*(.*)$/.exec(l); if (!m) { if (stack.every(Boolean)) out.push(l); continue; } const [, k, r] = m; const val = (e) => { try { const x = e.replace(/\/\/.*$/, '').replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, n) => (defs.has(n) || /^GL_|^__VERSION__/.test(n) ? '1' : '0')).replace(/\b[A-Za-z_]\w*\b/g, (n) => { const v = defs.get(n); return v === undefined || v === '' ? '0' : `(${v})`; }).replace(/\b[A-Za-z_]\w*\b/g, '0'); return !!Function(`return (${x})`)(); } catch { return true; } };
      if (k === 'define') { if (stack.every(Boolean)) { const d = /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(r); if (d && !d[2]) defs.set(d[1], d[3].trim()); out.push(l); } } else if (k === 'undef') defs.delete(r.trim()); else if (k === 'ifdef') stack.push(defs.has(r.trim())); else if (k === 'ifndef') stack.push(!defs.has(r.trim())); else if (k === 'if') stack.push(val(r)); else if (k === 'elif') { const was = stack.pop(); stack.push(was ? false : val(r)); } else if (k === 'else') stack.push(!stack.pop()); else stack.pop(); } return out.join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); };
    const V = strip(vs), F = strip(fs), n = gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS); let corner = 0;
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(g, i); if (!samplers.has(u.type)) continue; const name = u.name.replace(/\[.*$/, '').split('.').pop(), hit = (s) => (s.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length > 1; const f = hit(F), v = hit(V); for (let k = 0; k < u.size; k++) { if (f) used.pixel.push(u.name); if (v) used.corner.push(u.name); if (!f && !v) used.pixel.push('?' + u.name); } }
    for (let i = 0; i < gl.getProgramParameter(g, gl.ACTIVE_ATTRIBUTES); i++) { const a = gl.getActiveAttrib(g, i); corner += /^gl_/.test(a.name) ? 0 : a.type === gl.FLOAT_MAT4 ? 4 : a.type === gl.FLOAT_MAT3 ? 3 : 1; }
    let floats = 0, vectors = 0, flat = 0; const seen = new Set(); for (const m of F.matchAll(/^\s*(flat\s+)?(?:varying|in)\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/gm)) for (const raw of m[3].split(',')) { const d = /(\w+)\s*(?:\[\s*(\w+)\s*\])?/.exec(raw.trim()); if (!d || seen.has(d[1]) || (F.match(new RegExp(`\\b${d[1]}\\b`, 'g')) || []).length < 2) continue; seen.add(d[1]); const k = (lengths[m[2]] || 4) * (d[2] ? parseInt(d[2]) || 1 : 1); floats += k; vectors += Math.ceil(k / 4); if (m[1]) flat++; }
    out.push({ name: p.name || p.type, pixel: used.pixel.length, corner: used.corner.length, both: new Set([...used.pixel, ...used.corner]).size, vectors: Math.ceil(floats / 4), loose: vectors, values: corner, flat, pictures: used.pixel.join(' ') });
  }
  const whole = new Set(); PL.app.scene.traverse((o) => { for (const [k, a] of Object.entries(o.geometry?.attributes || {})) if (!((a.array || a.data.array) instanceof Float32Array) && !a.normalized) whole.add(`${k} of ${o.name || o.parent?.name || o.type}`); });
  return { list: out, whole: [...whole], has: { pixel: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), corner: gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS), vectors: gl.getParameter(gl.MAX_VARYING_VECTORS) } };
}

/** Runs in the page: the first snap of a quick game as a person sees it. The grass to both sides of the passer, how dark and how bright the whole picture gets, and how much of the men is black. */
async function colours() {
  await PL.app.athletes.fetching; const a = PL.app, gl = a.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, all = new Uint8Array(W * H * 4), at = (x, y) => { const i = ((y * H | 0) * W + (x * W | 0)) * 4; return [all[i], all[i + 1], all[i + 2]]; };
  for (let i = 0; i < 8; i++) a.update(1 / 60); for (let i = 0; i < 3; i++) a.render(1 / 60); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, all);
  const mid = (list) => list.sort((p, q) => p - q)[list.length >> 1], spots = []; for (let x = 0.03; x < 0.98; x += 0.02) for (let y = 0.2; y < 0.42; y += 0.02) if (Math.abs(x - 0.5) > 0.2) spots.push(at(x, y));
  const light = []; for (let i = 0; i < all.length; i += 44) light.push(0.21 * all[i] + 0.72 * all[i + 1] + 0.07 * all[i + 2]); light.sort((p, q) => p - q); const part = (q) => Math.round(light[Math.floor(light.length * q)]);
  // the same picture without the men tells which pixels are theirs
  const with_ = all.slice(), group = a.athletes.group; group.visible = false; a.render(1 / 1000); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, all); group.visible = true; let theirs = 0, black = 0;
  for (let i = 0; i < all.length; i += 4) if (Math.abs(all[i] - with_[i]) + Math.abs(all[i + 1] - with_[i + 1]) + Math.abs(all[i + 2] - with_[i + 2]) > 60) { theirs++; if (Math.max(with_[i], with_[i + 1], with_[i + 2]) < 22) black++; }
  return { men: Math.round(1000 * theirs / (W * H)) / 10, black: Math.round(1000 * black / Math.max(1, theirs)) / 10, grass: [0, 1, 2].map((c) => mid(spots.map((p) => p[c]))), dark: part(0.02), middle: part(0.5), bright: part(0.995) };
}
/** Runs in the page after a tap. The machine may be slow, so everything gets a minute. */
async function ears() {
  const a = PL.app.audio, wait = (ms) => new Promise((r) => setTimeout(r, ms)), till = async (s) => { for (let i = 0; i < 300 && a.state !== s; i++) await wait(200); return a.state; }, hide = (h) => { Object.defineProperty(document, 'hidden', { get: () => h, configurable: true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); };
  const tap = await till('running'); await a.loading; await a.reel.load(); const R = a.reel, keys = [...(R.index || new Map()).keys()], ms = [], ear = a.context.createAnalyser(), y = new Float32Array(ear.fftSize = 8192); let level = 0, dumb = 0;
  for (let i = 1; i < 30 && keys.length; i++) { const k = keys[i * 37 % keys.length], t = performance.now(); R.bufs.delete(k); const c = await R.buffer(a.context, k); ms.push(performance.now() - t); if (!c || c.b.duration < c.at + c.d - 0.02) dumb++; }
  a.output.connect(ear); const said = a.say(keys.filter((k) => /^Touchdown, /.test(k)).slice(0, 1), [0]); for (let i = 0; i < 120; i++) { PL.app.update(1 / 60); PL.app.after(1 / 60, 0); if (i % 10 < 9) continue; await wait(50); ear.getFloatTimeDomainData(y); level = Math.max(level, Math.hypot(...y.subarray(0, 4096)) / 64); } a.output.disconnect(ear);
  ms.sort((p, q) => p - q); hide(true); const hidden = await till('suspended'); hide(false); return { tap, hidden, back: await till('running'), lines: keys.length, dumb: said ? dumb : keys.length, unpack: Math.round(ms[ms.length >> 1]), slowest: Math.round(ms.at(-1)), level: Math.round(20 * Math.log10(level + 1e-6)) };
}
/** Runs in the page after ears(): a quick game from the first snap to the last whistle, everything heard, nothing painted, as fast as it goes. It plays itself, but between two plays the men belong to a person: so the drives of the others are told, as he gets them. */
async function evening() {
  const a = PL.app, from = performance.now(), rest = (ms) => new Promise((r) => setTimeout(r, ms)); await a.startGame({ home: 'MEM', away: 'STL', userTeam: 0, quick: true, again: true }); const s = a.session.sim, g = s.game; let n = 0, end = 0, worst = 0, at = '', told = 0, shown = 0, phase = '', film = null;
  for (; end < 480 && performance.now() - from < 420000; n++) {
    s.settings.auto = g.phase !== 'dead'; if (g.phase !== phase) { phase = g.phase; if (phase === 'paper') told++; } if (g.choice) g.choose(g.choice.options[0].id); if (a.replay !== film) { film = a.replay; if (film) shown++; }
    const t = performance.now(); film?.update(1 / 60); a.update(1 / 60); a.after(1 / 60, 0); const d = performance.now() - t; if (d > worst) { worst = d; at = `${g.phase}, play ${g.playNo}`; } if (g.phase === 'final') end++; if (a.show.wiping) await rest(16); else if (n % 30 === 29) await rest(0); // (a wipe takes real time, a replay moves on with the picture)
  }
  const seconds = Math.round(n / 60), took = Math.round((performance.now() - from) / 1000), score = g.score.join('-'); a.bus.emit('quit', {}); for (let i = 0; i < 1200 && !a.audio.theme; i++) { a.update(1 / 60); a.after(1 / 60, 0); await rest(16); } // back in the menus their theme begins (it is unpacked only then)
  return { over: end > 0, theme: a.audio.theme, seconds, took, plays: g.box.plays.length, told, shown, score, phase, worst: Math.round(worst), at, state: a.audio.state };
}
const tuned = () => { try { return process.argv.includes('--evening') || !!execFileSync('git', ['diff', '--name-only', 'wt-merge...HEAD', '--', 'src/audio', 'assets/audio'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return false; } };
const WANT = { clear: ([r, g, b]) => g > 60 && g < 190 && g > r && g > b * 1.4, rain: ([r, g, b]) => g > 45 && g < 190 && g > r * 0.98 && g > b * 1.15, snow: ([r, g, b]) => r + g + b > 330 };

const t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size: '390x700', dpr: 1, touch: true, timeout: 600000 }); let bad = 0; const worst = new Map();      // a slow start is the fault of a busy machine, not of the page: land.sh sets the limit
try {
  await tab.waitForFunction('window.READY === true'); await tab.evaluate('PL.app.manual = true');
  for (const tier of arg('tier', 'medium,low').split(',')) for (const weather of arg('weather', 'clear').split(',')) for (const time of arg('time', 'night').split(',')) {
    await tab.evaluate(async ({ tier, weather, time }) => { const a = PL.app; await a.setSetting('tier', tier); a.setSetting('dynamicRes', false); a.quality.begin?.(0); await a.startGame({ home: 'POR', away: 'ORL', userTeam: 0, time, weather, minutes: 4, difficulty: 'pro' }); await new Promise((r) => setTimeout(r, 60)); for (let i = 0; i < 100 && a.loading; i++) await new Promise((r) => setTimeout(r, 100)); a.update(1 / 60); a.render(1 / 60); await a.post.compile?.(); }, { tier, weather, time });
    const { list, has, whole } = await tab.evaluate(measure), men = new Set(list.map((p) => p.name).filter((n) => /^men /.test(n)));
    if (whole.length) { bad++; console.log(`WHOLE NUMBERS that are not normalized ${tier}: ${whole.join(', ')}`); } if (men.size > MEN) { bad++; console.log(`TOO MANY programs for the men ${tier}: ${[...men].join(', ')}`); }
    for (const p of list) { const over = Object.keys(LIMIT).filter((k) => p[k] > LIMIT[k]); const key = p.name + p.pixel + p.vectors; if (over.length) bad++; if (over.length || !worst.has(key)) { worst.set(key, 1); if (over.length || p.pixel > 11 || p.vectors > 11) console.log(`${over.length ? 'TOO MUCH ' + over.join('+') : 'fits'}  ${tier} ${weather} ${time}  ${p.name}: ${p.pixel} pictures per pixel, ${p.corner} per corner, ${p.vectors} vectors (${p.loose} loose), ${p.values} values${p.flat ? `, ${p.flat} flat` : ''}\n    ${p.pictures}`); } }
    const c = await tab.evaluate(async (o) => { await PL.app.startGame({ home: 'POR', away: 'ORL', userTeam: 0, minutes: 4, quick: true, ...o }); return null; }, { time, weather }).then(() => tab.evaluate(colours)), wrong = !(WANT[weather] || WANT.clear)(c.grass) || c.middle < 40 || c.bright < 130 || c.dark > 90 || c.men < 1 || c.black > 5;
    if (wrong) bad++; console.log(`${wrong ? 'WRONG COLOURS' : 'colours'} ${tier} ${weather} ${time}: grass ${c.grass}, darkest ${c.dark}, middle ${c.middle}, brightest ${c.bright}, men ${c.men} % of it, ${c.black} % of them black`);
    console.log(`${tier} ${weather} ${time}: ${list.length} programs, this renderer allows ${JSON.stringify(has)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  if (/medium/.test(arg('tier', 'medium,low'))) {
    const before = await tab.evaluate(() => { // the first press of all is a button, and wakes the sound: when is it heard?
      const S = AudioBufferSourceNode.prototype, was = S.start; addEventListener('pointerdown', () => { const t = performance.now(); S.start = function (...a) { if (a.length === 3 && this.buffer.duration > 9) { PL.first = Math.round(performance.now() - t); S.start = was; } return was.apply(this, a); }; PL.app.bus.emit('sound', { name: 'start' }); }, { once: true }); return PL.app.audio.state;
    }); await tab.touchscreen.tap(195, 300); const s = await tab.evaluate(ears), first = await tab.evaluate('PL.first'), wrong = before !== 'locked' || s.tap !== 'running' || s.hidden !== 'suspended' || s.back !== 'running' || !s.lines || s.dumb || s.level < -60;
    if (wrong) bad++; console.log(`${wrong ? 'WRONG SOUND' : 'sound'}: ${before} before the first tap, ${s.tap} after it (${first === undefined ? 'its own click came too late to be heard, as on a very slow machine' : `its own click is heard after ${first} ms`}), ${s.hidden} while the page is hidden, ${s.back} afterwards; ${s.lines} lines${s.dumb ? `, ${s.dumb} of them cannot be read` : ''}, one is unpacked in ${s.unpack} ms (the slowest ${s.slowest}); ${s.level} dB`);
    if (tuned()) {
      const e = await Promise.race([tab.evaluate(evening), new Promise((r) => setTimeout(r, 480000, null))]), fine = e && e.over && e.theme && e.state === 'running'; if (!fine) bad++;
      console.log(e ? `${fine ? 'a whole quick game' : 'WRONG: a quick game that does not end, or no theme behind it,'} with the sound on: ${e.seconds} s, ${e.plays} plays, ${e.told} told drives and ${e.shown} replays in ${e.took} s, ${e.score} (${e.phase}), the longest step ${e.worst} ms (${e.at}), the sound is ${e.state}` : 'STOOD STILL in a quick game with the sound on');
    }
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); bad++; }
if (errors.length) { console.log('page errors', errors.length, errors.slice(0, 6).map((x) => x.slice(0, 700)).join('\n')); bad++; }
await close(); console.log(bad ? `${bad} to repair` : 'everything fits'); process.exit(bad ? 1 : 0);
