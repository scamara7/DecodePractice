// Everything the graphics chip needs, handed over before it is needed and beside whatever is on the screen. A driver takes
// milliseconds to seconds to build one shader, and some finish it only when something is drawn with it. So all of them are
// named at once, the driver builds them side by side, and as soon as one stands, what it paints is drawn alone into a small
// picture: one after the other, with a breath for the page in between. What is only seen from close up comes last (later).
import * as THREE from 'three';
import { instead } from '../render/ahead.js';
import { breath, soon } from '../core/breath.js';
import { Session } from './session.js';
import { Extras } from './extras.js';

const LONGEST = 25000, LATE = 1200, ALONE = 31, LESSON = 900;                  // ms until nobody waits for a driver any more; ms of rest before the finest paint; a layer nobody else uses; sixtieths of a second of football played for nobody
const SHADOW = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }, plain = new THREE.MeshDepthMaterial();
const list = (x) => (Array.isArray(x) ? x : [x]);

/** Until the chip has done all it was given. The page goes on meanwhile. */
async function done(gl) {
  if (document.hidden) return breath(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!f) return;
  for (let i = 0; i < 400 && !gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await soon(4);
  gl.deleteSync(f);
}

/** Names the shaders of one thing, in the light and the target of the 3D picture. */
const name = ({ renderer, scene, camera, post }, o) => post.inside(() => renderer.compile({ traverse: (f) => f(o), traverseVisible() {} }, camera, scene));
/** What throws a shadow into the map of the sun is painted there with another material, and without fog. */
function inTheSun(app, o) {
  const { scene } = app, own = o.material, d = o.customDepthMaterial || plain, m = list(own)[0], { fog } = scene; d.side = m.shadowSide ?? SHADOW[m.side]; o.material = d; scene.fog = null;
  try { name(app, o); } finally { o.material = own; scene.fog = fog; }
}
const seen = (o) => !!o.material && !o.isLight && !o.userData.closeUp && !o.userData.dark;

/** The men are the heaviest by far. Their paint is named as soon as there is light, while the stadium is still being put together. */
export async function early(app) { const { athletes } = app, all = []; athletes.group.traverse((o) => { if (seen(o)) all.push(o); }); for (const o of all) { if (app.athletes !== athletes) return; name(app, o); await breath(); } }

/** Names the shaders of everything there is, seen or not, one thing at a time. */
function* naming(app) {
  const { renderer, scene, post, words } = app, things = [], dark = []; words?.show('1st & 10', 0, 0, 0); words?.hide(); scene.traverse((o) => { if (seen(o)) things.push(o); if (o.isMesh && o.castShadow) dark.push(o); });
  for (const o of things) { name(app, o); yield o; }
  if (renderer.shadowMap.enabled) for (const o of dark) { inTheSun(app, o); yield null; }
  // soft shadows, glare, lens, the pictures on the big screens: whatever is painted besides the 3D picture itself
  yield null; for (const f of [...[0, 1, 0].map((dof) => () => post.render(1 / 60, { focusDist: 9, dof })), () => app.render(0), () => app.world.develop?.(), () => app.world.stadium?.boards?.ahead?.(scene)]) { instead(renderer, f, scene); yield null; }
}
export function names(app) { for (const _ of naming(app)); }

/** Draws these jobs and nothing else, whether they are seen just now or not. */
function draw({ renderer, scene, camera, post }, jobs, sun = false) {
  const undo = [], set = (x, k, v) => { if (x[k] !== v) { undo.push([x, k, x[k]]); x[k] = v; } }, on = new Set(jobs.map((j) => j.m)), { mask } = camera.layers;
  for (const { o } of jobs) {
    for (let p = o; p; p = p.parent) set(p, 'visible', true); if (Array.isArray(o.material)) for (const m of o.material) set(m, 'visible', on.has(m));
    const g = o.geometry; set(o, 'frustumCulled', false); if (o.isBatchedMesh) set(o, 'perObjectFrustumCulled', false); if (g.isInstancedBufferGeometry && !g.instanceCount) set(g, 'instanceCount', 1); if (g.drawRange.count === 0) set(g.drawRange, 'count', 3); o.layers.enable(ALONE);
  }
  set(renderer.shadowMap, 'autoUpdate', sun); camera.layers.set(ALONE);
  try { post.inside(() => renderer.render(scene, camera)); } finally { camera.layers.mask = mask; for (const { o } of jobs) o.layers.disable(ALONE); while (undo.length) { const [x, k, v] = undo.pop(); x[k] = v; } }
}

/** The first plays of a game run several times slower than the rest, because the browser translates code only after it has run for a while. So it plays one down for nobody
 *  while the start waits for the driver anyway. The function that comes back goes on for some milliseconds and says whether there is nothing left to learn. */
function rehearsal({ parts: { motion }, teams }) {
  let game = null, crew = null, n = 0;
  return (ms = 5) => {
    if (n >= LESSON) return true; const from = performance.now(); if (!game) { game = new Session({ motion, home: teams[0].id, away: teams[1].id, seed: 7, settings: { user: null, auto: true, quarterLen: 300, quick: true } }); crew = new Extras(motion, { officials: 7, bench: 4 }); return false; }
    do { game.tick(); crew.step(1 / 60, game.sim); } while (++n < LESSON && performance.now() - from < ms); if (n >= LESSON) game = crew = null; return n >= LESSON;
  };
}

/** Shaders, pictures and meshes of everything there is, seen or not; share(0..1) says how far it is. log: compile, wake (ms), slow (what held the chip longest). */
export async function build(app, log = {}, share = () => {}) {
  const { renderer, scene, post, athletes, quality: q } = app, gl = renderer.getContext(), from = performance.now(), jobs = [], sent = new Set(), known = new Set(), slow = [];
  athletes.assets.sharp = false; q.begin(0); const learn = app.learn ||= rehearsal(app);        // the smallest picture will do
  const part = async (what, f) => { const a = performance.now(); f(); await done(gl); slow.push([what, Math.round(performance.now() - a)]); };
  let t = from; const rest = async () => { if (performance.now() - t > 8) { await breath(); t = performance.now(); } }, grade = post.grade?.();
  scene.traverse((o) => { if (o.isLight) o.layers.enable(ALONE); });
  for (const o of naming(app)) { if (o) for (const m of list(o.material)) jobs.push({ o, m, p: renderer.properties.get(m).currentProgram }); else await grade; await rest(); }

  const all = jobs.length, last = () => renderer.info.programs.every((p) => p.isReady()); let ready = 0;
  while (jobs.length && !gl.isContextLost()) {
    const hurry = performance.now() - from > LONGEST, at = jobs.findIndex((j) => hurry || j.p.isReady()); if (!ready && last()) ready = performance.now(); if (at < 0) { if (learn()) await soon(8); else await breath(); continue; }
    const [j] = jobs.splice(at, 1), some = [j]; if (known.has(j.p)) for (let i = 0; i < jobs.length && some.length < 8;) if (known.has(jobs[i].p)) some.push(...jobs.splice(i, 1)); else i++;      // one new shader at a time, the rest in handfuls
    known.add(j.p); let bytes = 0;
    for (const { m } of some) for (const x of [...Object.values(m.uniforms || {}).map((u) => u?.value), ...Object.values(m), ...(j.p.name?.startsWith('men') ? Object.values(athletes.uniforms || {}).map((u) => u.value) : [])]) {
      if (!x?.isTexture || x.isRenderTargetTexture || sent.has(x)) continue; sent.add(x); renderer.initTexture(x); bytes += (x.image?.width || 0) * (x.image?.height || 0) * (x.image?.depth || 1); if (bytes > 1e6) { bytes = 0; await done(gl); }
    }
    await part(j.p.name || j.o.name || j.m.type, () => draw(app, some)); share(0.9 * (1 - jobs.length / all));
  }
  while (!last() && performance.now() - from < LONGEST && !gl.isContextLost()) if (learn()) await soon(8); else await breath(); ready ||= performance.now();
  await part('soft shadows', () => app.world.shadows?.(app.camera)); if (renderer.shadowMap.enabled) await part('sun', () => { const dark = []; scene.traverse((o) => { if (o.isMesh && o.castShadow) dark.push({ o, m: list(o.material)[0] }); }); draw(app, dark, true); });
  for (let i = 0, all = !app.world.develop; i < 60 && !all && !gl.isContextLost(); i++) await part('bench', () => { all = app.world.develop(); });
  await part('picture', () => app.render(1 / 60)); for (const dof of [1, 0]) await part('lens', () => post.render(1 / 60, { focusDist: 9, dof }));
  q.begin(1); share(1);
  log.compile = Math.round((log.compile || 0) + ready - from); log.wake = Math.round((log.wake || 0) + performance.now() - ready); log.slow = slow.sort((a, b) => b[1] - a[1]).slice(0, 6);
  // the page asks for all of them at once here and not one by one (renderer.debug.checkShaderErrors): a shader that did not come out is worth a line in the notes
  for (const p of renderer.info.programs) if (!gl.isContextLost() && !gl.getProgramParameter(p.program, gl.LINK_STATUS)) log.broken = `${p.name}: ${gl.getProgramInfoLog(p.program)}`.slice(0, 300);
}

/** The finest paint of the men, after everything else and one shader at a time: a game that is running already does not feel it. Until then they wear what they wear at ten yards. */
export async function later(app) {
  const { athletes, renderer, scene } = app, gl = renderer.getContext(), here = () => app.athletes === athletes && !gl.isContextLost(); if (athletes.assets.sharp !== false) return;
  (async () => { while (app.screen === 'title' && !app.learn(4)) await soon(12); })(); await soon(LATE);
  const fine = () => { const a = []; scene.traverse((o) => { if (o.userData.closeUp) for (const m of list(o.material)) a.push({ o, m }); }); return a; }, known = new Set();
  for (const { o, m } of fine()) {
    if (!here()) return; const own = o.material; o.material = m; try { name(app, o); } finally { o.material = own; }
    const p = renderer.properties.get(m).currentProgram; if (known.has(p)) continue; known.add(p); for (let i = 0; i < 600 && here() && !p.isReady(); i++) await soon(30);
    if (!here()) return; draw(app, [{ o, m }]); await done(gl);
  }
  athletes.assets.sharp = true;
}

/** Takes something down but leaves its shaders standing until the function that comes back is called: the next stadium is painted by the same ones, and a phone would build them all again. */
export function keepShaders(takeDown) {
  const P = THREE.Material.prototype, { dispose } = P, late = []; P.dispose = function () { late.push(this); }; try { takeDown(); } finally { P.dispose = dispose; }
  return () => { for (const m of late) m.dispose(); };
}
