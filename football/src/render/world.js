// The world around the game: stadium, field, light, sky and weather, put together so that they agree, plus the look
// (exposure, glare, colour grade) that post.js applies. The game only talks to this file.
import * as THREE from 'three';
import { TIERS, tierOf } from './quality.js';
import { createLights } from './lights.js';
import { createField } from './field.js';
import { createSky } from './sky.js';
import { createSideline, sidelinePeople } from './sideline.js';
import { createStadium } from './stadium.js';
import { CONDITIONS, createWeather } from './weather.js';

const LOOKS = {
  night: { exposure: 1.0, glare: 0.95, vignette: 0.26, grain: 0.016, grade: { contrast: 1.10, saturation: 1.07, tint: [1.0, 1.0, 1.0], shadows: [0.0, 0.0, 0.002], highlights: [1.0, 0.995, 0.98] } },
  dusk: { exposure: 1.30, glare: 1.0, vignette: 0.26, grain: 0.016, grade: { contrast: 1.10, saturation: 1.08, tint: [1.02, 1.0, 0.98], shadows: [0.002, 0.0, 0.012], highlights: [1.0, 0.985, 0.95] } },
  day: { exposure: 0.95, glare: 0.7, vignette: 0.20, grain: 0.011, grade: { contrast: 1.08, saturation: 1.06, tint: [1.0, 1.0, 1.0], shadows: [0.0, 0.002, 0.010], highlights: [1.0, 0.995, 0.975] } },
};
const BY_WEATHER = { clear: {}, cloudy: { exposure: 1.18, saturation: 0.95 }, rain: { exposure: 1.25, saturation: 0.92, glare: 1.25 }, snow: { exposure: 1.22, saturation: 0.88, glare: 1.2 } };

/**
 * const world = await createWorld(renderer, scene, { home, away, time, weather, quality });
 *   update(dt, { camera, focus, excitement, homeBias, clock, score })   once per frame, before drawing
 *   setConditions({ time, weather })     setChains({ los, first })     stamp({ x, z, r, kind, strength })
 *   react(kind, event)                   conditions: { traction, ballGrip, wind }
 */
export async function createWorld(renderer, scene, { home, away, time = 'night', weather = 'clear', quality = 'high' }) {
  const tier = tierOf(quality), config = TIERS[tier], group = new THREE.Group(); group.name = 'world'; scene.add(group);
  const lights = createLights(renderer, scene, { config, group, colors: home.colors });
  const [field, sky, stadium] = await Promise.all([
    createField(renderer, { home, config, light: lights.field, group }), createSky(scene, { config, group }),
    createStadium({ renderer, scene, home, away, quality: tier, time, people: sidelinePeople(home, away) }),
  ]);
  group.add(stadium.group);
  const sideline = createSideline({ home, away, group, walk: stadium.crowd.setCrew }), air = createWeather({ config, group }), conditions = { traction: 1, ballGrip: 1, wind: { x: 0, z: 0 } };
  let version = 0, now = { time, weather };

  const api = {
    group, stadium, field, lights, sideline, conditions, get weather() { return now.weather; },
    async setConditions(next = {}) {
      now = { time: next.time || now.time, weather: next.weather || now.weather }; const { time: t, weather: w } = now, c = CONDITIONS[w] || CONDITIONS.clear;
      Object.assign(conditions, { traction: c.traction, ballGrip: c.ballGrip }); Object.assign(conditions.wind, c.wind);     // same objects: the simulation may hold them
      stadium.setTime(t); if (w !== 'clear') { stadium.shared.uSun.value.multiplyScalar(w === 'cloudy' ? 0.28 : 0.1); stadium.shared.uSky.value.multiplyScalar(t === 'night' ? 1.6 : 1.35); }
      stadium.crowd.setAir(w === 'rain' ? 1 : 0); lights.set(t, w); field.mesh.receiveShadow = lights.field.uSunMap.value > 0; field.setWeather(w); air.set(t, w);
      const look = LOOKS[t] || LOOKS.night, k = BY_WEATHER[w] || {};
      scene.userData.look = { ...look, exposure: look.exposure * (t === 'night' ? Math.sqrt(k.exposure || 1) : k.exposure || 1), glare: look.glare * (k.glare || 1), grade: { ...look.grade, saturation: look.grade.saturation * (k.saturation || 1) }, version: ++version };
      await sky.set(t, w);
    },
    setChains(o) { sideline.setChains(o); },
    stamp(o) { field.stamp(o); },
    /** touchdown, sack, turnover, groan, kickoff, bigplay, thirdDown, wave. The event tells whose moment it is. */
    react(kind, event = {}) {
      const team = event.team ?? (event.by >= 0 ? (event.by < 11 ? 0 : 1) : 0); stadium.react(kind, team === 0 ? 1 : -1);
    },
    update(dt, { camera, focus = { x: 0, z: 0 }, excitement = 0.2, homeBias = 0, clock = 0, score = [0, 0] }) {
      stadium.update(dt, { camera, focus, excitement, homeBias, clock, score }); sideline.update(dt); air.update(dt, camera, renderer.domElement.height); field.update();
      const casters = []; for (const o of scene.children) if (o !== group && !o.isLight) casters.push(o); casters.push(sideline.props, sideline.chains);
      lights.update(focus, camera, casters);
    },
    dispose() { scene.remove(group); for (const part of [lights, field, sky, stadium, sideline, air]) part.dispose(); delete scene.userData.look; },
  };
  await api.setConditions(now);
  return api;
}
export { SIDELINE_SPOTS } from './sideline.js';
