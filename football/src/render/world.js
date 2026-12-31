// The world around the game: stadium, field, light, sky and weather, put together so that they agree, plus the look
// (exposure, glare, colour grade) that post.js applies. The game only talks to this file.
import { breath } from '../core/breath.js';
import * as THREE from 'three';
import { TIERS, tierOf } from './quality.js';
import { createLights, lookFor, sunOf } from './lights.js';
import { createField } from './field.js';
import { createSky } from './sky.js';
import { createSideline } from './sideline.js';
import { createStadium } from './stadium.js';
import { HOUSE, outside } from './house.js';
import { createFire } from './stadium-fire.js';
import { CONDITIONS, createWeather } from './weather.js';

/** What the house sets off for its own team, and at which end: where he scored, at the tunnel, over the open end. */
const FIRE = { touchdown: (z) => (z < 0 ? -1 : 1), entrance: () => -1, win: () => 1 };
/** How much of a game has been played, 0 to 1, read off the game clock alone: it only runs down, and when it jumps up a quarter begins. */
export function shareOfGame() {
  let quarter = 0, last = 0, longest = 1;
  return (clock) => { if (clock > last + 20) quarter = Math.min(4, quarter + 1); last = clock; longest = Math.max(longest, clock); return Math.max(0, (quarter - clock / longest) / 4); };
}

/**
 * const world = await createWorld(renderer, scene, { home, away, time, weather, quality, athletes });
 *   update(dt, { camera, focus, excitement, homeBias, clock, score, game })   once per frame, before drawing
 *   setConditions({ time, weather })     setChains({ los, first })     stamp({ x, z, r, kind, strength })
 *   react(kind, event)                   dress(kits)                      conditions: { traction, ballGrip, wind }
 *   atOnce: a tool wants the men in the back rows in the very first picture; in a game they are photographed one picture after the other
 *   lit(): called as soon as there are lights, long before the stadium stands
 *   age: null (the field ages with the game clock) or 0..1, how much of a game the turf has been through
 */
export async function createWorld(renderer, scene, { home, away, time = 'night', weather = 'clear', quality = 'high', athletes = null, kits, lit, atOnce = false }) {
  const tier = tierOf(quality), config = TIERS[tier], group = new THREE.Group(); group.name = 'world'; scene.add(group);
  const lights = createLights(renderer, scene, { config, group, colors: home.colors }); scene.fog ||= new THREE.FogExp2('#000', 0.001); lit?.();
  const [field, sky, stadium] = await Promise.all([
    createField(renderer, { home, config, light: lights.field, group }), createSky(scene, { config, group }),
    createStadium({ renderer, scene, home, away, quality: tier, time }),
  ]);
  group.add(stadium.group); outside(stadium.group); outside(sky.dome); for (const l of group.children) if (l.isLight) l.layers.enable(HOUSE);      // (the same lights for both pictures, or every shader would be built twice)
  let host = 0;
  await breath(); const sideline = createSideline({ renderer, home, away, group, athletes, quality: tier, scene, kits, atOnce }), air = createWeather({ config, group }), fire = createFire({ home, group, quality: tier }), conditions = { traction: 1, ballGrip: 1, wind: { x: 0, z: 0 } };
  let version = 0, now = { time, weather }, seed = 5, painted = '';
  // ---- the turf remembers the game: it ages with the clock, and ten linemen dig up every line of scrimmage ----
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, line = { z: null, x: null }, last = { z: 0 }; let played = shareOfGame();
  function digIn() {
    if (line.z !== null && line.x !== null) for (let i = 0; i < 18; i++) field.stamp({ x: line.x + (rnd() - 0.5) * 9, z: line.z + (i % 2 ? 1 : -1) * (0.45 + rnd() * 1.3), r: 0.14 + rnd() * 0.16, kind: 'scuff', strength: 0.12 + rnd() * 0.18, yaw: rnd() * 6.283 });
    line.x = null;
  }

  const seen = { x: 0, z: 0 }, casters = () => [...scene.children.filter((o) => o !== group && !o.isLight), sideline.props, sideline.chains];
  const api = {
    group, stadium, field, lights, sideline, conditions, age: null, get weather() { return now.weather; },
    async setConditions(next = {}) {
      fire.stop(); field.clean(); played = shareOfGame(); line.z = null; stadium.react('begin', 1);       // whoever sets the weather starts something new: fresh turf, and the stand is up
      now = { time: next.time || now.time, weather: next.weather || now.weather }; const { time: t, weather: w } = now, c = CONDITIONS[w] || CONDITIONS.clear; if (painted === t + w) return; painted = t + w;      // the same light: nothing to paint again
      Object.assign(conditions, { traction: c.traction, ballGrip: c.ballGrip }); Object.assign(conditions.wind, c.wind);     // same objects: the simulation may hold them
      stadium.setTime(t); if (sunOf(t)) stadium.shared.uSunDir.value.copy(sunOf(t)); if (w !== 'clear') { stadium.shared.uSun.value.multiplyScalar(w === 'cloudy' ? 0.28 : 0.1); stadium.shared.uSky.value.multiplyScalar(t === 'night' ? 1.6 : 1.35); }
      stadium.crowd.setAir(w === 'rain' ? 1 : 0); { const a = { night: 0.5, dusk: 0.6, day: 0.95 }[t] || 0.6; fire.air(a, a * 1.02, a * 1.08); } lights.set(t, w); sideline.relight(lights.field); field.mesh.receiveShadow = lights.field.uSunMap.value > 0; field.setWeather(w); air.set(t, w);
      scene.userData.look = lookFor(t, w, ++version);
      await sky.set(t, w);
    },
    setChains(o) { sideline.setChains(o); digIn(); line.z = o.los; },
    stamp(o) { field.stamp(o); },
    flag(o) { sideline.flag(o); },
    /** The names of the uniforms both teams wear, for everybody beside the field. */
    dress(kits) { sideline.dress(kits); },
    /** Whose show it is when the flames go up: the home team's, unless a guest has earned the lights of the house (src/app/progress.js). */
    house(side, colors) { host = side; fire.dress(colors || home.colors); },
    /** touchdown, sack, turnover, groan, kickoff, bigplay, thirdDown, wave; entrance and win: the house puts on a show. The event tells whose moment it is. */
    react(kind, event = {}) {
      if (kind === 'score' && event.good === false) kind = 'groan';                       // a kick that missed
      const team = event.team ?? (event.by >= 0 ? (event.by < 11 ? 0 : 1) : 0); if ((team === host || kind === 'entrance') && FIRE[kind]) fire.start(kind, FIRE[kind](last.z));
      stadium.react(kind, team === 0 ? 1 : -1); sideline.react(kind, team === 0 ? 1 : -1);
    },
    update(dt, { camera, focus = { x: 0, z: 0 }, excitement = 0.2, homeBias = 0, clock = 0, score = [0, 0], game = null, film = false }) {
      if (film) fire.stop(); last.z = focus.z; const show = fire.update(dt, camera); stadium.play(show); lights.play(show, focus);
      stadium.update(dt, { camera, focus, excitement, homeBias, clock, score, game }); sideline.update(dt, { camera, focus }, lights); air.update(dt, camera, renderer.domElement.height); line.x ??= focus.x;
      for (const o of scene.children) if (o !== group && !o.isLight) { const marks = o.userData.marks; if (marks) o.userData.plastic = field.plastic; if (marks?.length) { for (const m of marks) field.stamp(m); marks.length = 0; } }   // the effects leave their marks on the turf
      field.setAge(api.age ?? played(clock)); field.update(camera, renderer.domElement.height);
      lights.update(focus, camera, casters());
    },
    /** The soft shadows on the turf and nothing else, for whoever builds shaders ahead of time. */
    shadows(camera) { lights.update(seen, camera, casters()); },
    /** One photograph of the men in the back rows; true when none is left to take. */
    develop() { return sideline.develop(lights); },
    dispose() { scene.remove(group); for (const part of [lights, field, sky, stadium, sideline, air, fire]) part.dispose(); delete scene.userData.look; },
  };
  await breath(); await api.setConditions(now);
  return api;
}
export { SIDELINE_SPOTS } from './sideline.js';
