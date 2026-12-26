// The stadium: everything around the field, assembled into one group with a small, fixed number of draw calls.
import * as THREE from 'three';
import { capacity } from './stadium-shape.js';
import { HOMES, bowlMaterial, buildBowl, createFlags } from './stadium-bowl.js';
import { sharedUniforms } from './stadium-shaders.js';
import { createCrowd } from './crowd.js';
import { createBoards } from './stadium-boards.js';
import { createCity } from './stadium-city.js';

const TIMES = {
  day: { dark: 0, sun: [3.35, 3.15, 2.75], sunDir: [-0.52, 0.72, -0.38], sky: [1.25, 1.55, 2.0], bounce: [0.75, 0.85, 0.6], spill: [0, 0, 0], house: [0.35, 0.3, 0.24] },
  dusk: { dark: 0.6, sun: [1.5, 0.75, 0.32], sunDir: [-0.75, 0.22, -0.55], sky: [0.42, 0.5, 0.85], bounce: [0.5, 0.45, 0.4], spill: [1.5, 1.6, 1.75], house: [1.1, 0.8, 0.5] },
  night: { dark: 1, sun: [0, 0, 0], sunDir: [0.2, 0.9, 0.1], sky: [0.02, 0.03, 0.06], bounce: [0.42, 0.50, 0.36], spill: [2.10, 2.18, 2.30], house: [0.95, 0.72, 0.48] },
};

export async function createStadium({ renderer, scene, home, away, quality = 'high', time = 'day' }) {
  const group = new THREE.Group(); group.name = 'stadium';
  const shared = sharedUniforms();
  const c = (hex) => new THREE.Color(hex);
  const colors = { primary: c(home.colors.primary), secondary: c(home.colors.secondary), accent: c(home.colors.accent), seat: c(home.colors.primary).lerp(c('#8a8f96'), 0.12), club: c(home.colors.dark).lerp(c('#555a62'), 0.25) };
  const look = HOMES[home.id] || HOMES.POR, fine = quality === 'high' || quality === 'ultra'; shared.uRoof.value = look.roof === 'none' ? 0 : 1;
  const bowl = buildBowl({ quality, colors, look });
  const mesh = new THREE.Mesh(bowl.build(), bowlMaterial(shared, { fine, skin: look.skin[1] })); mesh.frustumCulled = false; group.add(mesh);
  const crowd = await createCrowd({ renderer, shared, home, away, quality }); group.add(crowd.group);
  const boards = await createBoards({ shared, home, away, quality, renderer, open: look.roof === 'none' }); group.add(boards.group); group.add(createFlags({ shared, colors, quality, look })); group.add(createCity({ shared, home, fine }));
  const api = {
    group, capacity: capacity(), shared, crowd, boards,
    setTime(t) {
      const s = TIMES[t] || TIMES.day;
      shared.uDark.value = s.dark; shared.uSunDir.value.set(...s.sunDir).normalize();
      for (const k of ['Sun', 'Sky', 'Bounce', 'Spill', 'House']) shared['u' + k].value.set(...s[k.toLowerCase()]);
    },
    update(dt, ctx) { shared.uTime.value += dt; crowd.update(dt, ctx); boards.update(dt, { ...ctx, scene }); },
    react(kind, good) { crowd.react(kind, good); const words = { touchdown: 'TOUCHDOWN', sack: 'SACK', turnover: 'TURNOVER', score: "IT'S GOOD" }[kind]; if (words) boards.shout(words, good >= 0 ? home : away, kind === 'touchdown' ? 7 : 4); },
    dispose() { boards.dispose(); crowd.dispose(); shared.uPlan.value.dispose(); group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
    stats: { bowl: bowl.triangles },
  };
  api.setTime(time);
  return api;
}
