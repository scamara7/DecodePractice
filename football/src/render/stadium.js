// The stadium: everything around the field, assembled into one group with a small, fixed number of draw calls.
import * as THREE from 'three';
import { capacity } from './stadium-shape.js';
import { HOMES, bowlMaterial, buildBowl, createFlags } from './stadium-bowl.js';
import { sharedUniforms } from './stadium-shaders.js';
import { createCrowd } from './crowd.js';
import { createBoards } from './stadium-boards.js';
import { createCity } from './stadium-city.js';
import { breath } from '../core/breath.js';

// haze: the air between the lens and the far stand, colour and share per metre. It is what makes a building look big.
// spill: what the lamps over the field leave for the seats. Measured on a photo of a night game the crowd is (120, 103, 88), as bright as
// the grass and warmer: the men stand out because they are sharp and clean, not because the house is dark.
const TIMES = {
  day: { dark: 0, sun: [5.6, 5.15, 4.3], sunDir: [-0.52, 0.72, -0.38], sky: [0.98, 1.26, 1.72], bounce: [0.75, 0.85, 0.6], spill: [0, 0, 0], house: [0.35, 0.3, 0.24], haze: [0.42, 0.53, 0.70, 0.0009] },
  dusk: { dark: 0.6, sun: [2.3, 1.15, 0.50], sunDir: [-0.75, 0.22, -0.55], sky: [0.27, 0.34, 0.60], bounce: [0.52, 0.43, 0.36], spill: [2.70, 2.50, 2.55], house: [1.0, 0.72, 0.45], haze: [0.24, 0.135, 0.105, 0.0011] },
  night: { dark: 1, sun: [0, 0, 0], sunDir: [0.2, 0.9, 0.1], sky: [0.02, 0.03, 0.06], bounce: [0.56, 0.66, 0.49], spill: [5.3, 4.75, 4.1], house: [1.36, 1.03, 0.70], haze: [0.062, 0.072, 0.088, 0.0027] },
};

export async function createStadium({ renderer, scene, home, away, quality = 'high', time = 'day' }) {
  await breath(); const group = new THREE.Group(); group.name = 'stadium';      // a breath for the page between any two parts: it shows the menu meanwhile
  const shared = sharedUniforms(); await breath();
  const c = (hex) => new THREE.Color(hex);
  const colors = { primary: c(home.colors.primary), secondary: c(home.colors.secondary), accent: c(home.colors.accent), seat: c(home.colors.primary).lerp(c('#8a8f96'), 0.12), club: c(home.colors.dark).lerp(c('#555a62'), 0.25) };
  const look = HOMES[home.id] || HOMES.POR, fine = quality === 'high' || quality === 'ultra'; shared.uRoof.value = look.roof === 'none' ? 0 : 1;
  const bowl = buildBowl({ quality, colors, look }); await breath();
  const mesh = new THREE.Mesh(bowl.build(), bowlMaterial(shared, { fine, skin: look.skin[1] })); mesh.frustumCulled = false; group.add(mesh); await breath();
  const crowd = await createCrowd({ renderer, shared, home, away, quality }); group.add(crowd.group); await breath();
  const boards = await createBoards({ shared, home, away, quality, renderer, open: look.roof === 'none' }); group.add(boards.group); await breath(); group.add(createFlags({ shared, colors, quality, look })); await breath(); group.add(createCity({ shared, home, fine })); await breath();
  const LIT = ['uSpill', 'uHouse', 'uBounce'], FIRE = new THREE.Vector3(1.5, 0.62, 0.18); let calm = null;
  const api = {
    group, capacity: capacity(), shared, crowd, boards,
    /** The lamps go down and fire lights the stands (stadium-fire.js). null: it is over. */
    play(show) {
      if (!show && !calm) return; calm ||= LIT.map((k) => shared[k].value.clone()); const { dim, heat } = show || { dim: 1, heat: 0 }; shared.uLamps.value = dim;
      LIT.forEach((k, i) => shared[k].value.copy(calm[i]).multiplyScalar(dim)); shared.uSpill.value.addScaledVector(FIRE, heat * 1.1); if (!show) calm = null;
    },
    setTime(t) {
      calm = null; shared.uLamps.value = 1; const s = TIMES[t] || TIMES.day;
      shared.uDark.value = s.dark; shared.uSunDir.value.set(...s.sunDir).normalize();
      for (const k of ['Sun', 'Sky', 'Bounce', 'Spill', 'House', 'Haze']) shared['u' + k].value.set(...s[k.toLowerCase()]);
    },
    update(dt, ctx) { shared.uTime.value += dt; crowd.update(dt, ctx); boards.update(dt, { ...ctx, scene }); },
    react(kind, good) { crowd.react(kind, good); const words = { touchdown: 'TOUCHDOWN', sack: 'SACK', turnover: 'TURNOVER', score: "IT'S GOOD" }[kind]; if (words) boards.shout(words, good >= 0 ? home : away, kind === 'touchdown' ? 7 : 4); },
    dispose() { boards.dispose(); crowd.dispose(); shared.uPlan.value.dispose(); group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
    stats: { bowl: bowl.triangles },
  };
  api.setTime(time);
  return api;
}
