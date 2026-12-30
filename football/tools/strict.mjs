// Finds arithmetic in the shaders that GLSL leaves undefined: pow of a negative number, the root of one, a normal without
// a length, reading beside a texture, a picture with a hole in its numbers. The software renderer used here shrugs such
// things off, a phone turns them into black spots.
//
//   node tools/strict.mjs [--tier medium] [--time night|dusk|day] [--weather clear|rain|snow] [--moments menu,huddle,line,run,replay] [--home POR --away ORL]
//
// Every shader of the page is rewritten while it is compiled: each risky call carries the number of its line. After a
// normal picture every draw call is repeated with nothing written, once for all lines together and then line by line,
// and a query tells whether any pixel or corner did the forbidden thing. Hidden surfaces are looked at too.
import { open } from './shoot.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const [tier, time, weather, home, away] = [arg('tier', 'medium'), arg('time', 'night'), arg('weather', 'clear'), arg('home', 'POR'), arg('away', 'ORL')], moments = arg('moments', 'menu,line,run').split(','), size = arg('size', '390x844');

/** Runs in the page before anything else does. */
function strict() {
  const P = WebGL2RenderingContext.prototype, own = {}, sources = new WeakMap(), programs = new WeakMap();
  for (const k of ['shaderSource', 'attachShader', 'linkProgram', 'useProgram', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'uniform1i', 'getUniformLocation', 'createQuery', 'beginQuery', 'endQuery', 'getQueryParameter', 'beginQuery', 'colorMask', 'depthMask', 'getParameter', 'isEnabled', 'enable', 'disable']) own[k] = P[k];
  const FLOATS = ['float', 'vec2', 'vec3', 'vec4'], any = (t, e) => (t === 'float' ? e : `any(${e})`);
  const cmp = (t, op, a, b) => (t === 'float' ? `${a} ${{ lessThan: '<', lessThanEqual: '<=', greaterThan: '>', equal: '==', greaterThanEqual: '>=' }[op]} ${b}` : `any(${op}(${a}, ${b}))`);
  const one = (name, bad) => FLOATS.map((t) => `${t} s_${name}(${t} a, int l) { if (sAsk(l) && (${bad(t)})) sHit = true; return ${name}(a); }`).join('\n');
  const lib = (stage) => `
uniform highp int uStrict${stage}; bool sHit = false; bool sAsk(int l) { return uStrict${stage} == -1 || uStrict${stage} == l; }
${FLOATS.map((t) => `${t} s_pow(${t} a, ${t} b, int l) { if (sAsk(l) && (${cmp(t, 'lessThan', 'a', `${t}(0.0)`)} || (${t === 'float' ? 'a == 0.0 && b <= 0.0' : `any(bvec${t[3]}(${[...'xyzw'].slice(0, +t[3]).map((c) => `a.${c} == 0.0 && b.${c} <= 0.0`).join(', ')}))`}))) sHit = true; return pow(a, b); }`).join('\n')}
${one('sqrt', (t) => cmp(t, 'lessThan', 'a', `${t}(0.0)`))}
${one('inversesqrt', (t) => cmp(t, 'lessThanEqual', 'a', `${t}(0.0)`))}
${one('acos', (t) => cmp(t, 'greaterThan', 'abs(a)', `${t}(1.0)`))}
${one('asin', (t) => cmp(t, 'greaterThan', 'abs(a)', `${t}(1.0)`))}
${one('log', (t) => cmp(t, 'lessThanEqual', 'a', `${t}(0.0)`))}
${one('log2', (t) => cmp(t, 'lessThanEqual', 'a', `${t}(0.0)`))}
${FLOATS.map((t) => `${t} s_normalize(${t} a, int l) { if (sAsk(l) && !(dot(a, a) > 0.0)) sHit = true; return normalize(a); }`).join('\n')}
float s_atan(float y, float x, int l) { if (sAsk(l) && x == 0.0 && y == 0.0) sHit = true; return atan(y, x); }
float s_atan(float y, int l) { return atan(y); }
${FLOATS.map((t) => `${t} s_mod(${t} a, float b, int l) { if (sAsk(l) && b == 0.0) sHit = true; return mod(a, b); }`).join('\n')}
${FLOATS.slice(1).map((t) => `${t} s_mod(${t} a, ${t} b, int l) { if (sAsk(l) && any(equal(b, ${t}(0.0)))) sHit = true; return mod(a, b); }`).join('\n')}
${FLOATS.map((t) => `${t} s_smoothstep(float a, float b, ${t} x, int l) { if (sAsk(l) && a == b) sHit = true; return smoothstep(a, b, x); }`).join('\n')}
${FLOATS.slice(1).map((t) => `${t} s_smoothstep(${t} a, ${t} b, ${t} x, int l) { if (sAsk(l) && any(equal(a, b))) sHit = true; return smoothstep(a, b, x); }`).join('\n')}
${FLOATS.map((t) => `${t} s_clamp(${t} x, float a, float b, int l) { if (sAsk(l) && a > b) sHit = true; return clamp(x, a, b); }`).join('\n')}
${FLOATS.slice(1).map((t) => `${t} s_clamp(${t} x, ${t} a, ${t} b, int l) { if (sAsk(l) && any(greaterThan(a, b))) sHit = true; return clamp(x, a, b); }`).join('\n')}
int s_clamp(int x, int a, int b, int l) { if (sAsk(l) && a > b) sHit = true; return clamp(x, a, b); }
${[2, 3, 4].map((n) => `ivec${n} s_clamp(ivec${n} x, ivec${n} a, ivec${n} b, int l) { return clamp(x, a, b); }\nivec${n} s_clamp(ivec${n} x, int a, int b, int l) { return clamp(x, a, b); }`).join('\n')}
vec4 s_texelFetch(highp sampler2D s, ivec2 p, int d, int l) { if (sAsk(l) && (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, textureSize(s, d))))) sHit = true; return texelFetch(s, p, d); }
uvec4 s_texelFetch(highp usampler2D s, ivec2 p, int d, int l) { if (sAsk(l) && (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, textureSize(s, d))))) sHit = true; return texelFetch(s, p, d); }
vec4 s_texelFetch(highp sampler2DArray s, ivec3 p, int d, int l) { if (sAsk(l) && (any(lessThan(p, ivec3(0))) || any(greaterThanEqual(p, textureSize(s, d))))) sHit = true; return texelFetch(s, p, d); }
#define pow(a, b) s_pow(a, b, __LINE__)
#define sqrt(a) s_sqrt(a, __LINE__)
#define inversesqrt(a) s_inversesqrt(a, __LINE__)
#define acos(a) s_acos(a, __LINE__)
#define asin(a) s_asin(a, __LINE__)
#define log(a) s_log(a, __LINE__)
#define log2(a) s_log2(a, __LINE__)
#define normalize(a) s_normalize(a, __LINE__)
#define texelFetch(a, b, c) s_texelFetch(a, b, c, __LINE__)
`;
  // atan has one or two arguments, mod/smoothstep/clamp are left to macros only where the page's own code calls them
  const more = '#define smoothstep(a, b, c) s_smoothstep(a, b, c, __LINE__)\n#define clamp(a, b, c) s_clamp(a, b, c, __LINE__)\n#define mod(a, b) s_mod(a, b, __LINE__)\n';
  const RISKY = /\b(pow|sqrt|inversesqrt|acos|asin|log|log2|normalize|texelFetch|smoothstep|clamp|mod|atan)\s*\(/;
  const NAN = 100001, NEG = 100002, BIG = 100003;
  const rewrite = (type, src) => {
    if (!/^\s*#version 300 es/.test(src)) return src;
    const vertex = type === 0x8B31, stage = vertex ? 'V' : 'F', lines = src.split('\n'); let at = 0;
    lines.forEach((l, i) => { if (/^\s*precision\s/.test(l) && i < 400) at = i + 1; }); if (!at) at = lines.findIndex((l) => /#version/.test(l)) + 1;
    let head = lines.slice(0, at).join('\n'), body = lines.slice(at).join('\n');
    if (!/precision\s+highp\s+float/.test(head)) head += '\nprecision highp float; precision highp int;';
    if (!/precision\s+highp\s+sampler2DArray/.test(head)) head += '\nprecision highp sampler2D; precision highp sampler2DArray;';
    const out = vertex ? null : (body.match(/out\s+(?:highp\s+|mediump\s+)?vec4\s+(\w+)/) || head.match(/out\s+(?:highp\s+|mediump\s+)?vec4\s+(\w+)/) || [])[1];
    body = body.replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/, 'void strictMain()').replace(/\batan\s*\(/g, (m) => 's_atan(');
    // atan( got its line number by hand: find the closing bracket
    body = body.split('\n').map((l, i) => { let from = 0; for (;;) { const k = l.indexOf('s_atan(', from); if (k < 0) return l; let d = 0, j = k + 6; for (; j < l.length; j++) { if (l[j] === '(') d++; else if (l[j] === ')' && --d === 0) break; } l = l.slice(0, j) + ', __LINE__' + l.slice(j); from = k + 7; } }).join('\n');
    const tail = vertex
      ? `\nout highp float vStrict;\nvoid main() { strictMain(); vStrict = 0.0; if (uStrictV != 0) { if ((uStrictV == -1 || uStrictV == ${NAN}) && any(isnan(gl_Position))) sHit = true; if (sHit) { vStrict = 1.0; gl_Position = vec4(0.0, 0.0, 0.0, 1.0); } } }`
      : `\nin highp float vStrict; uniform highp int uStrictV;\nvoid main() { strictMain(); if (uStrictV != 0 || uStrictF != 0) {${out ? ` if ((uStrictF == -1 || uStrictF == ${NAN}) && (any(isnan(${out})) || any(isinf(${out})))) sHit = true; if ((uStrictF == -1 || uStrictF == ${NEG}) && any(lessThan(${out}, vec4(-0.02)))) sHit = true; if ((uStrictF == -1 || uStrictF == ${BIG}) && any(greaterThan(${out}, vec4(60000.0)))) sHit = true;` : ''} if (!sHit && vStrict < 0.5) discard; } }`;
    return head + lib(stage) + more + body + tail;
  };
  P.shaderSource = function (sh, src) {
    const type = this.getShaderParameter(sh, this.SHADER_TYPE); let s = src; try { s = rewrite(type, src); } catch (e) { console.log('strict: not rewritten', e.message); }
    sources.set(sh, { type, src: s, plain: src }); own.shaderSource.call(this, sh, s);
  };
  P.attachShader = function (p, sh) { const o = programs.get(p) || {}; o[sources.get(sh)?.type === 0x8B31 ? 'v' : 'f'] = sources.get(sh); programs.set(p, o); own.attachShader.call(this, p, sh); };
  let current = null; P.useProgram = function (p) { current = p; own.useProgram.call(this, p); };
  const S = window.STRICT = { mode: '', found: new Map(), seen: new Set(), index: 0, jobs: [], guilty: new Set(), tried: new Map() };
  const nameOf = (o) => { const own_ = o.f.plain.split('\n').filter((l) => /^\s*uniform/.test(l) && !/viewMatrix|cameraPosition|isOrthographic|toneMappingExposure/.test(l)).map((l) => l.trim().slice(0, 70)); return ((o.f.src.match(/#define SHADER_NAME (.+)/) || o.f.src.match(/#define SHADER_TYPE (.+)/) || ['', ''])[1] + ' ' + (own_[0] || '')).trim(); };
  const ask = (gl, kind, args, loc, value) => { // counts the corners and pixels of this draw call that did it; the answer comes when the page has had a rest
    const q = own.createQuery.call(gl); own.uniform1i.call(gl, loc, value); own.beginQuery.call(gl, gl.ANY_SAMPLES_PASSED, q); own[kind].apply(gl, args); own.endQuery.call(gl, gl.ANY_SAMPLES_PASSED); own.uniform1i.call(gl, loc, 0); return q;
  };
  for (const kind of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) P[kind] = function (...args) {
    own[kind].apply(this, args); if (!S.mode || !current) return;
    const o = programs.get(current), gl = S.gl = this; if (!o?.f || !o.v) return;
    if (o.locV === undefined) { o.locV = own.getUniformLocation.call(gl, current, 'uStrictV'); o.locF = own.getUniformLocation.call(gl, current, 'uStrictF'); o.name = nameOf(o); }
    const index = S.index++; S.seen.add(o); if (!o.locV && !o.locF) { S.blind = (S.blind || 0) + 1; return; }
    const mask = gl.getParameter(gl.COLOR_WRITEMASK), dmask = gl.getParameter(gl.DEPTH_WRITEMASK), depth = gl.isEnabled(gl.DEPTH_TEST), cull = gl.isEnabled(gl.CULL_FACE);
    gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    for (const [stage, loc, sh] of [['V', o.locV, o.v], ['F', o.locF, o.f]]) {
      if (!loc) continue; const id = index + stage;
      if (S.mode === 'all') { S.jobs.push({ id, q: ask(gl, kind, args, loc, -1) }); continue; }
      const often = o.name + stage; if (!S.guilty.has(id) || (S.tried.get(often) || 0) >= 2) continue; S.tried.set(often, (S.tried.get(often) || 0) + 1);
      const lines = sh.src.split('\n'), first = lines.findIndex((l) => /^#define mod\(a, b\)/.test(l)) + 1, tries = [];
      lines.forEach((l, i) => { if (i > first && RISKY.test(l) && !/^\s*#define/.test(l)) tries.push(i + 1); }); tries.push(NAN, NEG, BIG);
      for (const n of tries) S.jobs.push({ id, o, stage, n, text: n === NAN ? 'NaN or infinity comes out' : n === NEG ? 'negative light comes out' : n === BIG ? 'more than 60000 comes out' : lines[n - 1].trim(), q: ask(gl, kind, args, loc, n) });
    }
    gl.colorMask(...mask); gl.depthMask(dmask); if (depth) gl.enable(gl.DEPTH_TEST); if (cull) gl.enable(gl.CULL_FACE);
  };
  const rest = () => new Promise((r) => setTimeout(r, 30)), answers = async () => { const out = []; for (const j of S.jobs) { while (!own.getQueryParameter.call(S.gl, j.q, S.gl.QUERY_RESULT_AVAILABLE)) await rest(); if (own.getQueryParameter.call(S.gl, j.q, S.gl.QUERY_RESULT)) out.push(j); S.gl.deleteQuery(j.q); } S.jobs = []; return out; };
  /** Draws the same picture twice more: once to find the guilty draw calls, once to find their lines. */
  S.check = async (draw) => {
    S.found.clear(); S.tried.clear(); S.index = 0; S.mode = 'all'; draw(); S.mode = ''; const draws = S.index; S.guilty = new Set((await answers()).map((j) => j.id));
    S.index = 0; S.mode = 'lines'; draw(); S.mode = ''; const named = new Set();
    for (const j of await answers()) { named.add(j.id); const key = `${j.o.name} | ${j.stage === 'V' ? 'vertex' : 'pixel'} | ${j.text}`; S.found.set(key, (S.found.get(key) || 0) + 1); }
    return { draws, programs: S.seen.size, guilty: S.guilty.size, blind: S.blind || 0, f: [...S.found] };
  };
}

const t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const s = await open({ page: 'index.html', size, dpr: 1, touch: +size.split('x')[0] < 1000, timeout: 600000, init: `(${strict})()` }); let bad = 0;
try {
  await s.tab.waitForFunction('window.READY === true', null, { timeout: 600000 }); say('page ready');
  await s.tab.evaluate(async (tier) => { PL.app.manual = true; await PL.app.setSetting('tier', tier); await PL.app.setSetting('dynamicRes', false); }, tier);
  for (const moment of moments) {
    const r = await s.tab.evaluate(async ({ moment, time, weather, home, away }) => {
      const a = PL.app, go = (n) => { for (let i = 0; i < n; i++) a.update(1 / 60); }, quiet = (n, stop) => { const r = a.post.render; a.post.render = () => {}; try { for (let i = 0; i < n && !stop?.(); i++) { a.update(1 / 60); } } finally { a.post.render = r; } };
      if (moment !== 'menu' && !window.__game) { window.__game = true; await a.startGame({ home, away, userTeam: 0, time, weather, minutes: 4, difficulty: 'pro', sim: { seed: 7 } }); }
      if (moment !== 'menu') {
        const g = () => PL.sim.game, tap = () => { a.bus.emit('next', {}); const c = g().choice; if (c) a.bus.emit('choose', { id: c.options[0].id }); if (g().phase === 'playcall' || g().phase === 'huddle') a.bus.emit('callPlay', { id: 'izr', flip: false }); };
        const want = moment === 'line' ? () => g().phase === 'presnap' : moment === 'run' ? () => g().phase === 'live' && g().phaseT > 1.2 : moment === 'replay' ? () => g().phase === 'dead' && g().phaseT > 0.5 : () => g().phase !== 'live';
        for (let k = 0; k < 400 && !want(); k++) { tap(); if (g().phase === 'presnap' && moment !== 'line') a.bus.emit('snap'); quiet(15, want); }
        if (moment === 'replay') { a.bus.emit('replay', {}); quiet(20); }
      } else quiet(30);
      a.update(1 / 60); a.render(1 / 60); return { phase: PL.sim ? PL.sim.game.phase : 'menu', ...await STRICT.check(() => a.render(0)) };
    }, { moment, time, weather, home, away });
    say(`${moment} (${r.phase}): ${r.draws} draw calls, ${r.programs} kinds of shader, ${r.guilty} draw calls with something undefined${r.blind ? `, ${r.blind} could not be asked` : ''}`); for (const [k, n] of r.f) { bad++; console.log('       ', n + 'x', k.slice(0, 420)); }
  }
} catch (e) { say('FAILED', e.message.slice(0, 900)); bad++; }
const red = s.errors.filter((e) => !/favicon/.test(e)); if (red.length) { console.log('page errors', red.length, red.slice(0, 3).map((e) => e.slice(0, 1200))); bad++; }
await s.close(); console.log(bad ? `${bad} findings` : 'nothing undefined found'); process.exit(bad ? 1 : 0);
