// Everybody on the field and beside it: players, officials and coaches, drawn with a handful of draw calls.
//
//   const assets = await loadAthletes(renderer, new URL('assets/models/', document.baseURI));
//   const people = new AthleteRenderer(assets, { max: 48, quality });   scene.add(people.group)
//   people.setLook(i, look)      when a man changes (see LookTable.set in athlete-look.js for the fields)
//   people.setPose(i, W)         every frame, W = { p, q, scale } as made by fk()
//   people.setVisible(i, on)     people.update(camera) once per frame before rendering
//
// Each person is one row in a bone texture and one row in a look texture. A mesh per body kind and level of detail
// draws all the people who are at that level this frame, so the cost in draw calls does not depend on the crowd.
// On big screens the cloth and the shoes of the near ones come from a second file with real folds, laces and studs.
import * as THREE from 'three';
import { readAthleteFile, sortTriangles, levelAttributes, crowdGeometry } from './athlete-mesh.js';
import { Rig, TEXELS, BONES } from './athlete-rig.js';
import { Atlas } from './athlete-atlas.js';
import { LookTable } from './athlete-look.js';
import { athleteMaterials, hairMaterial, athleteDepthMaterial, noiseBlock } from './athlete-shader.js';
import { tierOf } from './quality.js';
import { cutPictures } from './athlete-cuts.js';
import { loadFolds, stance, STANCE } from './athlete-folds.js';
import { fetchBytes } from '../core/bytes.js';

const PEOPLE = 64;          // rows in the textures; more than any scene needs, small enough not to matter
const ROW = TEXELS + STANCE / 4;        // texels per person: his bones and how he stands
const REACH = 1.35;         // radius around the pelvis that holds a man in any pose, metres at scale 1
const LEVELS = 3;
const TOWEL = (BONES - 1) * 12, BELT = [0.077, 0.975, 0.120];     // the last bone, and where it leaves the belt

// How many people may use the finest mesh, how tall in pixels a man must be for the finest and the middle one, from how
// many on he has seams, marks and a grain (below it nobody could see them, and the programs for him leave them out), which
// level casts the shadow, and from how many pixels on his cloth comes from the fine file.
const BUDGET = {
  low: { finest: 2, near: 520, mid: 150, close: 520, shadow: 2 },
  medium: { finest: 5, near: 500, mid: 140, close: 540, shadow: 2 },
  high: { finest: 14, near: 330, mid: 90, close: 460, shadow: 1, fine: 420 },
  ultra: { finest: 48, near: 240, mid: 60, close: 460, shadow: 1, fine: 260 },
};

/** Downloads and prepares everything shared between scenes. baseURL ends in assets/models/. */
export async function loadAthletes(renderer, baseURL) {
  const base = new URL(String(baseURL), globalThis.document?.baseURI || import.meta.url);
  const [file, atlas, folds, cuts] = await Promise.all([
    fetchBytes(new URL('athlete.json', base)),
    new Atlas().load(base),
    loadFolds(renderer, base, '-half'),
    cutPictures(128),
  ]);
  const { header, models } = readAthleteFile(file);
  return { base, renderer, header, atlas, folds, cuts, noise: noiseBlock(), rig: new Rig(header.bind, header.bones), levels: Object.fromEntries(Object.entries(models).map(([k, v]) => [k, v.map(levelAttributes)])) };
}

/** What a big screen shows: faces, arms and folds at full size, the finer cloth, and the rest of the man to go with it: the triangles of his finest level that are not cloth. */
async function loadFine(assets) {
  const { base, renderer, atlas } = assets, [[faces, arms], folds, file] = await Promise.all([atlas.skins(base), loadFolds(renderer, base), fetchBytes(new URL('athlete-fine.json', base))]);
  const { header, models } = readAthleteFile(file, assets.header), cloth = models.fine[0], near = assets.levels.player[0];
  const worn = new Set(); for (let i = 0; i < cloth.paint.length; i += 4) worn.add(cloth.paint[i]);
  const paint = near.attributes.aPaint.array, index = near.index.array, rest = new Uint16Array(index.length); let n = 0;
  for (let i = 0; i < index.length; i += 3) if (!worn.has(paint[index[i] * 4])) { rest[n++] = index[i]; rest[n++] = index[i + 1]; rest[n++] = index[i + 2]; }
  const bare = { index: rest.slice(0, n), paint }; sortTriangles(bare, header.paint);
  const sets = [{ ...near, index: new THREE.BufferAttribute(bare.index, 1), ranges: bare.ranges, triangles: n / 3 }, levelAttributes(cloth)];
  // The small pictures go when everything big is there, not a line earlier: a man whose folds and skin are thrown away is black.
  for (const t of [atlas.faces, atlas.arms, assets.folds]) t.dispose(); Object.assign(atlas, { faces, arms }); assets.folds = folds; assets.finer = 1; return sets;
}

export class AthleteRenderer {
  constructor(assets, { max = 48, quality = 'high' } = {}) {
    if (max > PEOPLE) throw new Error(`at most ${PEOPLE} people`);
    this.assets = assets; this.max = max; this.quality = quality; this.renderer = assets.renderer;
    this.stains = new Map(); this.who = new Array(PEOPLE).fill(''); this.wet = 0; this.live = true; this.down = new Uint8Array(max);   // live = false while a film runs: stains only come from the game itself
    this.group = new THREE.Group(); this.group.name = 'athletes';
    this.looks = new LookTable(PEOPLE, assets.atlas);
    this.bones = new Float32Array(PEOPLE * ROW * 4);
    this.boneTexture = new THREE.DataTexture(this.bones, ROW, PEOPLE, THREE.RGBAFormat, THREE.FloatType); this.boneTexture.needsUpdate = true;
    this.uniforms = {
      uBones: { value: this.boneTexture }, uLook: { value: this.looks.texture }, uDigits: { value: assets.atlas.digits }, uNames: { value: assets.atlas.names }, ...assets.atlas.uniforms,
      uFolds: { value: assets.folds }, uFiner: { value: assets.finer || 0 }, uCuts: { value: assets.cuts }, uNoise: { value: assets.noise }, uWet: { value: 0 }, uBall: { value: new THREE.Vector3(0, 1, 60) },
    };
    const paint = (how) => athleteMaterials(assets.header, this.uniforms, how); this.paint = { close: paint('close'), near: paint('near'), hair: hairMaterial(assets.header, this.uniforms) };
    this.depthMaterial = athleteDepthMaterial(assets.header, this.uniforms);
    this.visible = new Uint8Array(max); this.posed = new Uint8Array(max); this.kind = new Array(max).fill('player');
    this.level = new Int8Array(max).fill(-1);                 // last frame's level, for hysteresis
    this.worn = new Array(max).fill('');                      // the look of every man as text
    this.centre = new Float32Array(max * 4);                  // pelvis and size
    this.towel = new Float32Array(max * 7);                   // of each man: how far it hangs forward and to his left, how fast, his speed a moment ago (x, z), how far his thigh was raised
    this.order = []; this.distance = new Float32Array(max);
    this.meshes = {}; this.shadows = {};
    const { paint: P } = this;
    for (const [kind, levels] of Object.entries(assets.levels)) {
      if (kind === 'hair' || kind === 'locks') { this.meshes[kind] = levels.map((shared, l) => this.addMesh(`${kind} ${l}`, shared, P.hair)); continue; }
      this.meshes[kind] = levels.map((shared, l) => this.addMesh(`${kind} ${l}`, shared, P.near)); this.meshes[`${kind} close`] = [this.addMesh(`${kind} close`, levels[0], P.close)];
      this.meshes[`${kind} glass`] = levels.map((shared, l) => this.glass(this.addMesh(`${kind} glass ${l}`, shared, P.near)));
      this.shadows[kind] = levels.slice(1).map((shared, l) => this.addMesh(`${kind} shadow ${l + 1}`, shared, null));
    }
    this.meshes.fine = [];
    this.frustum = new THREE.Frustum(); this.matrix = new THREE.Matrix4(); this.sphere = new THREE.Sphere(); this.size = new THREE.Vector2();
    this.stats = { drawn: 0, triangles: 0, calls: 0 };
    for (let i = 0; i < max; i++) this.looks.set(i, { kind: 'player' });
  }

  /** paint: a material, a list of them for the parts of a man, or none for a mesh that only throws a shadow. */
  addMesh(name, shared, paint) {
    const g = crowdGeometry(shared, PEOPLE, Array.isArray(paint)), m = new THREE.Mesh(g, paint || this.paint.near[0]), shadowOnly = !paint;
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = shadowOnly; m.receiveShadow = !shadowOnly; m.customDepthMaterial = this.depthMaterial;
    m.userData.count = 0; m.userData.triangles = shared.triangles; m.userData.closeUp = paint === this.paint.close; m.userData.dark = shadowOnly;
    if (shadowOnly) {
      // People outside the picture still throw shadows into it, and shadows need less detail than the picture: these
      // meshes exist only while a shadow map is being drawn.
      m.onBeforeShadow = () => { g.instanceCount = m.userData.count; };
      m.onAfterShadow = () => { g.instanceCount = 0; };
    }
    this.group.add(m);
    return m;
  }

  /** look = { kind, team, kit, number, name, skin, height, bulk, sleeves, visor, towel, dirt, sweat, helmet, strap: 'open', hair, nose }. */
  setLook(i, look) {
    this.kind[i] = look.kind === 'official' || look.kind === 'coach' ? 'staff' : 'player';
    const who = this.who[i] = `${look.team?.id || ''}${look.number ?? i}${look.name || ''}`; let s = this.stains.get(who);
    if (!s) this.stains.set(who, s = [0, 0, 0.6 + ((i * 37) % 10) * 0.08]);
    const key = JSON.stringify({ ...look, team: look.team?.id, plate: look.name ? this.assets.atlas.plate(String(look.name)).row : 0 });
    if (key !== this.worn[i]) { this.worn[i] = key; this.looks.set(i, look); }        // before every play all of them are set again, and most have not changed
    this.looks.soil(i, s[0], s[1]);
  }

  /** names: everybody who may be needed. Resolves when their names are ready to be worn. */
  expect(names) { return this.assets.atlas.expect(names); }

  /** The day the game is played on: wet 1 in rain, -1 in snow. fresh = a new game, clean uniforms. */
  setConditions({ weather = 'clear' } = {}, fresh = false) { this.wet = weather === 'rain' ? 1 : weather === 'snow' ? -1 : 0; if (fresh) this.stains.clear(); }

  /** Man i has been on the ground for dt seconds, or hit it (amount). Stains stay with the man, not with the row. */
  soil(i, amount) {
    const s = this.stains.get(this.who[i]); if (!s || this.kind[i] !== 'player') return;
    s[0] += (1 - s[0]) * amount * 0.10 * s[2]; s[1] += (1 - s[1]) * amount * (this.wet > 0.5 ? 0.16 : 0.045) * s[2]; this.looks.soil(i, s[0], s[1]);
  }

  setPose(i, W) {
    const s = W.scale ?? 1, o = i * 4, was0 = this.centre[o], was2 = this.centre[o + 2];
    this.assets.rig.write(W, this.bones, i * ROW * 4); stance(W, this.bones, (i * ROW + TEXELS) * 4);
    this.centre[o] = W.p[0]; this.centre[o + 1] = W.p[1]; this.centre[o + 2] = W.p[2]; this.centre[o + 3] = s;
    if (this.posed[i] && this.visible[i]) this.swing(i, W.p[0] - was0, W.p[2] - was2);
    if (this.live && this.visible[i]) {           // on the ground: a stain for the fall, more for every metre he slides
      const low = W.p[1] < 0.46 * s; if (low) this.soil(i, this.down[i] ? Math.min(0.4, Math.hypot(W.p[0] - was0, W.p[2] - was2) * 0.5) : 0.8); this.down[i] = low ? 1 : 0;
    }
    this.posed[i] = 1;
  }

  /** A towel is a pendulum with a leg behind it: it lies on the thigh that comes up and flies on when the thigh stops, hangs plumb when the leg goes
   *  back, trails a man who runs. x, z: metres he moved since the last picture. Its bone comes in as a copy of the thigh's. */
  swing(i, x, z) {
    const t = this.towel, o = i * 7, m = this.bones, b = i * ROW * 4 + TOWEL, s = this.centre[i * 4 + 3]; if (Math.abs(x) + Math.abs(z) > 0.6) x = z = 0;        // a cut to another place
    const flex = Math.atan2(m[b + 6] / s, m[b + 5] / s), rate = Math.max(-12, Math.min(12, (flex - t[o + 6]) * 60)), c0 = Math.cos(flex), s0 = Math.sin(flex); t[o + 6] = flex;        // how far the thigh is raised, and how fast it comes up
    const f = [m[b + 2] * c0 - m[b + 1] * s0, m[b + 10] * c0 - m[b + 9] * s0], l = [m[b] / s, m[b + 8] / s], v = [x * 60, z * 60], pull = [0, 0];        // level ground ahead of the leg and to its left
    for (let k = 0; k < 2; k++) { const a = Math.max(-1.6, Math.min(1.6, v[k] - t[o + 4 + k])); t[o + 4 + k] += (v[k] - t[o + 4 + k]) * 0.15; pull[0] -= f[k] / s * (1.4 * v[k] + 30 * a); pull[1] -= l[k] * (1.4 * v[k] + 30 * a); }
    const room = 1.1 * Math.max(0, Math.min(1, (this.centre[i * 4 + 1] / s - 0.45) / 0.3));        // nothing hangs from a man on the ground
    t[o + 2] += (-50 * Math.sin(t[o]) - 6.5 * t[o + 2] + pull[0] * Math.cos(t[o])) / 60; t[o] += t[o + 2] / 60;
    if (t[o] < flex) { t[o] = flex; t[o + 2] = Math.max(t[o + 2], rate * 0.5); } else if (t[o] > flex + room) { t[o] = flex + room; t[o + 2] = Math.min(t[o + 2], rate); }
    const plumb = Math.max(-0.2, Math.min(0.2, -m[b + 4] / s)) * Math.max(0, c0);
    t[o + 3] += (-50 * (t[o + 1] - plumb) - 6.5 * t[o + 3] + pull[1]) / 60; const wide = 0.05 + 0.5 * (t[o] - flex); t[o + 1] = Math.max(-wide, Math.min(wide, t[o + 1] + t[o + 3] / 60));        // on the leg it hardly slides
    // turned where it leaves the belt, in the pose the men are modelled in: off the thigh by a, to his left by e
    const e = t[o + 1], a = Math.max(t[o] - flex, 0.4 * e), ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), [px, py, pz] = BELT;
    for (let k = b; k < b + 12; k += 4) {
      const m0 = m[k], m1 = m[k + 1], m2 = m[k + 2], n0 = m0 * ce + m1 * se, n1 = (m1 * ce - m0 * se) * ca - m2 * sa, n2 = (m1 * ce - m0 * se) * sa + m2 * ca;
      m[k] = n0; m[k + 1] = n1; m[k + 2] = n2; m[k + 3] += (m0 - n0) * px + (m1 - n1) * py + (m2 - n2) * pz;
    }
  }

  setVisible(i, on) { this.visible[i] = on ? 1 : 0; }

  /** Whoever stands in the lens lets the light through: this.veil[i] is the share of him that is left out (src/render/sight.js). He is painted by the
   *  programs of everybody else; only a switch of the graphics chip is thrown, and it reads from his alpha how many samples of a pixel he covers.
   *  (three.js would build programs of their own for that, so the switch is thrown behind its back; it is off again before three.js draws the next mesh.) */
  glass(mesh) {
    const gl = this.renderer.getContext(); mesh.onBeforeRender = () => gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); mesh.onAfterRender = () => gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); return mesh;
  }

  /** Decides who is drawn and how finely, and sends this frame's bones to the GPU. ball: what everybody looks at, {x, y, z}. */
  update(camera, ball) {
    if (ball) this.uniforms.uBall.value.copy(ball);
    const b = BUDGET[tierOf(this.quality)], { centre, distance, order } = this, e = camera.matrixWorld.elements;
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem);
    this.renderer.getDrawingBufferSize(this.size);
    this.uniforms.uWet.value = this.wet;
    const lens = camera.projectionMatrix.elements[5] * this.size.y * 0.5 * 1.9;     // pixels per man at one metre
    order.length = 0;
    for (const set of [this.meshes, this.shadows]) for (const k in set) for (const m of set[k]) m.userData.count = 0;
    for (let i = 0; i < this.max; i++) {
      if (!this.visible[i] || !this.posed[i]) { this.level[i] = -1; continue; }
      const o = i * 4, dx = centre[o] - e[12], dy = centre[o + 1] - e[13], dz = centre[o + 2] - e[14];
      distance[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      this.sphere.center.set(centre[o], centre[o + 1], centre[o + 2]); this.sphere.radius = REACH * centre[o + 3];
      if (this.frustum.intersectsSphere(this.sphere)) order.push(i); else this.level[i] = -1;
      const gone = this.veil ? this.veil[i] : 0; if (gone <= 0.94) this.put(this.shadows[this.kind[i]][(distance[i] < 14 ? b.shadow : 2) - 1], i, gone); // (somebody who is gone from the picture leaves no black feet in the grass; motion.js reads the share)
    }
    if (b.fine && !this.fetching) this.fetching = (this.assets.fine ??= loadFine(this.assets)).then((sets) => {
      const { atlas, folds } = this.assets, u = this.uniforms; u.uFaces.value = atlas.faces; u.uArms.value = atlas.arms; u.uFolds.value = folds; u.uFiner.value = 1; this.meshes.fine = sets.map((shared, k) => this.addMesh(`fine ${k}`, shared, this.paint.close));
    }, (e) => console.error('no fine cloth', e));
    order.sort((x, y) => distance[x] - distance[y]);                                 // near ones first: less overdraw
    let finest = b.finest; const sharp = this.assets.sharp !== false;                  // false while the finest paint is still being built (src/app/warm.js)
    for (const i of order) {
      const px = lens * centre[i * 4 + 3] / Math.max(0.3, distance[i]), was = this.level[i], keep = (k) => (was >= 0 && was <= k ? 0.88 : 1);
      let l = px > b.near * keep(0) ? 0 : px > b.mid * keep(1) ? 1 : LEVELS - 1;
      if (l === 0 && finest-- <= 0) l = 1;
      this.level[i] = l; const gone = this.veil ? this.veil[i] : 0; if (gone > 0.94) continue; if (gone > 0.02) { this.put(this.meshes[`${this.kind[i]} glass`][l], i, gone); continue; }
      if (l === 0 && px > b.fine && sharp && this.kind[i] === 'player' && this.meshes.fine.length) for (const m of this.meshes.fine) this.put(m, i); else this.put(l === 0 && px > b.close && sharp ? this.meshes[this.kind[i] === 'staff' ? 'staff close' : 'player close'][0] : this.meshes[this.kind[i]][l], i);
      const hair = this.looks.hair[i]; if (hair === 2) this.put(this.meshes.locks[l ? 1 : 0], i); else if (hair && !l) this.put(this.meshes.hair[0], i);
    }
    const st = this.stats; st.drawn = order.length; st.triangles = 0; st.calls = 0;
    for (const k in this.meshes) for (const m of this.meshes[k]) {
      const n = m.userData.count; m.geometry.instanceCount = n; m.visible = n > 0; this.send(m);
      if (n) { st.calls += m.geometry.groups.length || 1; st.triangles += n * m.userData.triangles; }
    }
    for (const k in this.shadows) for (const m of this.shadows[k]) { m.visible = m.userData.count > 0; m.geometry.instanceCount = 0; this.send(m); }
    this.boneTexture.needsUpdate = true;
  }

  put(mesh, i, gone = 0) { const a = mesh.geometry.attributes.aWho.array, o = mesh.userData.count++ * 2; a[o] = i; a[o + 1] = gone; }
  send(mesh) { if (mesh.userData.count) mesh.geometry.attributes.aWho.needsUpdate = true; }

  dispose() {
    for (const set of [this.meshes, this.shadows]) for (const k in set) for (const m of set[k]) m.geometry.dispose();
    for (const m of Object.values(this.paint).flat()) m.dispose(); this.depthMaterial.dispose(); this.boneTexture.dispose(); this.looks.dispose(); this.group.removeFromParent();
  }
}
