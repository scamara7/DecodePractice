// Everything the graphics chip needs, handed over before it is needed and beside whatever is on the screen. A driver takes
// milliseconds to seconds to build one shader, and some finish it only when something is drawn with it. So all of them are
// named at once, the driver builds them side by side, and as soon as one stands, what it paints is drawn alone into a small
// picture: one after the other, with a breath for the page in between. What is only seen from close up comes last (later).
import * as THREE from 'three';

const LONGEST = 25000, LATE = 1200, ALONE = 31;                                // ms until nobody waits for a driver any more; ms of rest before the finest paint; a layer nobody else uses
const SHADOW = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }, plain = new THREE.MeshDepthMaterial();
const soon = (ms) => new Promise((ok) => setTimeout(ok, ms)), list = (x) => (Array.isArray(x) ? x : [x]);

/** The browser paints the menu and answers a finger. In a page nobody looks at timers stand nearly still, messages do not. */
const breath = () => (document.hidden ? new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); }) : soon(0));

/** Until the chip has done all it was given. The page goes on meanwhile. */
async function done(gl) {
  if (document.hidden) return breath(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!f) return;
  for (let i = 0; i < 400 && !gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await soon(4);
  gl.deleteSync(f);
}

/** Names the shaders of one thing, in the light and the target of the 3D picture. */
const name = ({ renderer, scene, camera, post }, o) => post.inside(() => renderer.compile({ traverse: (f) => f(o), traverseVisible() {} }, camera, scene));
/** Names whatever f would paint besides the 3D picture itself: soft shadows, glare, lens. Nothing is painted. */
function instead({ renderer, scene }, f) {
  const { render } = renderer; renderer.render = (s, c) => { if (s !== scene) renderer.compile(s, c); }; try { f(); } finally { renderer.render = render; }
}
/** What throws a shadow into the map of the sun is painted there with another material. */
function inTheSun(app, o) { const own = o.material, d = o.customDepthMaterial || plain, m = list(own)[0]; d.side = m.shadowSide ?? SHADOW[m.side]; o.material = d; try { name(app, o); } finally { o.material = own; } }

/** Draws these jobs and nothing else, whether they are seen just now or not. */
function draw({ renderer, scene, camera, post }, jobs) {
  const undo = [], set = (x, k, v) => { if (x[k] !== v) { undo.push([x, k, x[k]]); x[k] = v; } }, on = new Set(jobs.map((j) => j.m)), { mask } = camera.layers;
  for (const { o } of jobs) {
    for (let p = o; p; p = p.parent) set(p, 'visible', true); if (Array.isArray(o.material)) for (const m of o.material) set(m, 'visible', on.has(m));
    set(o, 'frustumCulled', false); if (o.geometry.isInstancedBufferGeometry && !o.geometry.instanceCount) set(o.geometry, 'instanceCount', 1); if (o.isInstancedMesh && !o.count) set(o, 'count', 1); o.layers.enable(ALONE);
  }
  camera.layers.set(ALONE);
  try { post.inside(() => renderer.render(scene, camera)); } finally { camera.layers.mask = mask; for (const { o } of jobs) o.layers.disable(ALONE); while (undo.length) { const [x, k, v] = undo.pop(); x[k] = v; } }
}

/** Shaders, pictures and meshes of everything there is, seen or not; share(0..1) says how far it is. log: compile, wake (ms), slow (what held the chip longest). */
export async function build(app, log = {}, share = () => {}) {
  const { renderer, scene, post, athletes, quality: q } = app, gl = renderer.getContext(), from = performance.now(), late = new Set(athletes.closeUps?.()), jobs = [], sent = new Set(), known = new Set(), slow = [];
  if (late.size) athletes.sharp = false; q.begin(0);                          // the smallest picture will do
  app.words?.show('1st & 10', 0, 0, 0); app.words?.hide();
  let t = from; const rest = async () => { if (performance.now() - t > 8) { await breath(); t = performance.now(); } }, things = [];
  scene.traverse((o) => { if (o.isLight) o.layers.enable(ALONE); else if (o.material && !late.has(o)) things.push(o); });
  for (const o of things) { name(app, o); for (const m of list(o.material)) jobs.push({ o, m, p: renderer.properties.get(m).currentProgram }); await rest(); }
  if (renderer.shadowMap.enabled) for (const o of things) if (o.isMesh && o.castShadow) { inTheSun(app, o); await rest(); }
  instead(app, () => app.world.shadows?.(app.camera)); await rest(); for (const dof of [0, 1, 0]) { instead(app, () => post.render(1 / 60, { focusDist: 9, dof })); await rest(); }

  const all = jobs.length, last = () => renderer.info.programs.every((p) => p.isReady()); let ready = 0;
  while (jobs.length && !gl.isContextLost()) {
    const hurry = performance.now() - from > LONGEST, at = jobs.findIndex((j) => hurry || j.p.isReady()); if (!ready && last()) ready = performance.now(); if (at < 0) { await soon(8); continue; }
    const [j] = jobs.splice(at, 1), some = [j]; if (known.has(j.p)) for (let i = 0; i < jobs.length && some.length < 8;) if (known.has(jobs[i].p)) some.push(...jobs.splice(i, 1)); else i++;      // one new shader at a time, the rest in handfuls
    known.add(j.p); let bytes = 0;
    for (const { m } of some) for (const x of [...Object.values(m.uniforms || {}).map((u) => u?.value), ...Object.values(m), ...(j.p.name?.startsWith('men') ? Object.values(athletes.uniforms || {}).map((u) => u.value) : [])]) {
      if (!x?.isTexture || x.isRenderTargetTexture || sent.has(x)) continue; sent.add(x); renderer.initTexture(x); bytes += (x.image?.width || 0) * (x.image?.height || 0) * (x.image?.depth || 1); if (bytes > 1e6) { bytes = 0; await done(gl); }
    }
    const a = performance.now(); draw(app, some); await done(gl); slow.push([j.p.name || j.o.name || j.m.type, Math.round(performance.now() - a)]); share(0.9 * (1 - jobs.length / all));
  }
  while (!last() && performance.now() - from < LONGEST && !gl.isContextLost()) await soon(8); ready ||= performance.now();
  for (const f of [() => app.render(1 / 60), () => post.render(1 / 60, { focusDist: 9, dof: 1 }), () => post.render(1 / 60, {})]) { f(); await done(gl); }
  q.begin(1); share(1);
  log.compile = Math.round((log.compile || 0) + ready - from); log.wake = Math.round((log.wake || 0) + performance.now() - ready); log.slow = slow.sort((a, b) => b[1] - a[1]).slice(0, 6);
  // the page asks for all of them at once here and not one by one (renderer.debug.checkShaderErrors): a shader that did not come out is worth a line in the notes
  for (const p of renderer.info.programs) if (!gl.isContextLost() && !gl.getProgramParameter(p.program, gl.LINK_STATUS)) log.broken = `${p.name}: ${gl.getProgramInfoLog(p.program)}`.slice(0, 300);
}

/** The finest paint of the men, after everything else and one shader at a time: a game that is running already does not feel it. Until then they wear what they wear at ten yards. */
export async function later(app) {
  const { athletes, renderer } = app, gl = renderer.getContext(), here = () => app.athletes === athletes && !gl.isContextLost(); if (athletes.sharp || !athletes.closeUps) return; await soon(LATE);
  for (const o of athletes.closeUps()) for (const m of list(o.material)) {
    if (!here()) return; const own = o.material; o.material = m; try { name(app, o); } finally { o.material = own; }
    const p = renderer.properties.get(m).currentProgram; for (let i = 0; i < 600 && here() && !p.isReady(); i++) await soon(30);
    if (!here()) return; draw(app, [{ o, m }]); await done(gl);
  }
  athletes.sharp = true;
}
