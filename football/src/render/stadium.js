// The stadium: everything around the field, assembled into one group with a small, fixed number of draw calls.
import * as THREE from 'three';
import { capacity } from './stadium-shape.js';
import { bowlMaterial, buildBowl } from './stadium-bowl.js';
import { sharedUniforms } from './stadium-shaders.js';
import { createCrowd } from './crowd.js';

const TIMES = {
  day: { dark: 0, sun: [3.35, 3.15, 2.75], sunDir: [-0.52, 0.72, -0.38], sky: [1.25, 1.55, 2.0], bounce: [0.75, 0.85, 0.6], spill: [0, 0, 0], house: [0.35, 0.3, 0.24] },
  dusk: { dark: 0.6, sun: [1.5, 0.75, 0.32], sunDir: [-0.75, 0.22, -0.55], sky: [0.42, 0.5, 0.85], bounce: [0.5, 0.45, 0.4], spill: [1.5, 1.6, 1.75], house: [1.1, 0.8, 0.5] },
  night: { dark: 1, sun: [0, 0, 0], sunDir: [0.2, 0.9, 0.1], sky: [0.02, 0.03, 0.06], bounce: [0.5, 0.62, 0.42], spill: [2.7, 2.85, 3.1], house: [1.15, 0.86, 0.55] },
};

export async function createStadium({ renderer, scene, home, away, quality = 'high', time = 'day' }) {
  const group = new THREE.Group(); group.name = 'stadium';
  const shared = sharedUniforms();
  const c = (hex) => new THREE.Color(hex);
  const colors = { primary: c(home.colors.primary), secondary: c(home.colors.secondary), accent: c(home.colors.accent), seat: c(home.colors.primary).lerp(c('#8a8f96'), 0.12), club: c(home.colors.dark).lerp(c('#555a62'), 0.25) };
  const bowl = buildBowl({ quality, colors });
  const mesh = new THREE.Mesh(bowl.build(), bowlMaterial(shared)); mesh.frustumCulled = false; group.add(mesh);
  const crowd = createCrowd({ renderer, shared, home, away, quality }); group.add(crowd.group);
  const api = {
    group, capacity: capacity(), lightBanks: [], shared,
    setTime(t) {
      const s = TIMES[t] || TIMES.day;
      shared.uDark.value = s.dark; shared.uSunDir.value.set(...s.sunDir).normalize();
      for (const k of ['Sun', 'Sky', 'Bounce', 'Spill', 'House']) shared['u' + k].value.set(...s[k.toLowerCase()]);
    },
    update(dt, ctx) { shared.uTime.value += dt; crowd.update(dt, ctx); }, crowd,
    react(kind, good) { crowd.react(kind, good); }, setBoard() {}, setChains() {},
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
    stats: { bowl: bowl.triangles },
  };
  api.setTime(time);
  return api;
}
