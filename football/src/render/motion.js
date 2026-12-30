// How far everything in the picture moves while the shutter is open: the source of motion blur (post.js).
//
// The camera's own movement follows from the depth picture. Men and ball are drawn a second time, small and with the thin
// bodies that throw shadows, once where they are and once where they were a frame ago: a man's bones of the last frame
// are kept for that. Like the shadow picture this needs to know nothing about the men except which texture bends them.
import * as THREE from 'three';
import { castersIn } from './shade.js';

const SHUTTER = 1 / 120;                                      // seconds: what a camera at a night game can afford
const LEAP = 0.9;                                             // metres in one frame: nobody moves that far, he was put there

const FRAGMENT = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uNearFar, uSize, uOpen; varying vec4 vNow, vWas;
void main() {
  float d = textureLod(tDepth, gl_FragCoord.xy / uSize, 0.).r, scene = uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
  if (vNow.w > scene * 1.012 + .10) discard;                  // somebody else stands in front
  gl_FragColor = vec4((vNow.xy / vNow.w - vWas.xy / vWas.w) * .5 * uOpen, vNow.w, 1.);
}`;

/**
 * const motion = createMotion(renderer, scene);
 *   aim(camera, dt, target, depth, shot)   compares this frame with the last one (shot: another number after a cut) and fills in:
 *     back                           { value }: matrix from this camera's view into last frame's picture, for everything that stands still
 *     open                           { value }: share of the frame the shutter is open, times the size of the target
 *   draw(target, camera)             adds men and ball to a picture of velocities: red and green in its pixels, blue the distance
 *   keep(camera)                     remembers this frame; call it last
 */
export function createMotion(renderer, scene) {
  const shared = { uWas: { value: new THREE.Matrix4() }, uOpen: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, tDepth: { value: null }, uNearFar: { value: new THREE.Vector2() } };
  const bones = new Map(), matrices = new WeakMap(), materials = new Map(), stage = new THREE.Scene(), own = [];
  const back = { value: new THREE.Matrix4() }, was = new THREE.Matrix4(), at = new THREE.Vector3(), way = new THREE.Vector3(), nowAt = new THREE.Vector3(), nowWay = new THREE.Vector3(); let known = false, cut = true, shown = 0;

  /** The caster's own shadow material (it knows how the body bends), asked twice: with the bones of now and of a frame ago. */
  function materialOf(o) {
    const source = o.customDepthMaterial || null, key = source || o; let m = materials.get(key); if (m) return m;
    const model = { value: new THREE.Matrix4() }, name = `motion ${source?.customProgramCacheKey() || ''}`; materials.set(key, m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, toneMapped: false })); m.defines = { OWN_CAMERA: 1 }; m.userData.model = source ? null : model;
    m.onBeforeCompile = (s, r) => {
      source?.onBeforeCompile(s, r); Object.assign(s.uniforms, shared, { uModelWas: model }); let steps = 'vNow = gl_Position; vWas = uWas * (uModelWas * vec4(transformed, 1.));', head = '';
      const now = s.uniforms.uBones?.value;
      if (now) {
        let copy = bones.get(now); if (!copy) { copy = new THREE.DataTexture(now.image.data.slice(), now.image.width, now.image.height, now.format, now.type); copy.needsUpdate = true; bones.set(now, copy); }
        s.uniforms.uBonesWas = { value: copy }; steps = `vec3 here = athPosition; before = true; athlete(); vNow = projectionMatrix * (viewMatrix * vec4(here, 1.)); vWas = uWas * vec4(distance(here, athPosition) > ${LEAP.toFixed(1)} ? here : athPosition, 1.); if (aWho.y > .5) gl_Position = vec4(2., 2., 2., 1.);`;      // who has made way for the lens (athlete.js, veil) must not smear the grass behind him
        head = 'uniform highp sampler2D uBonesWas; bool before = false; vec4 boneAt(highp sampler2D s, ivec2 p, int l) { return before ? texelFetch(uBonesWas, p, l) : texelFetch(s, p, l); }\n';
        s.vertexShader = s.vertexShader.replace(/texelFetch\(\s*uBones\b/g, 'boneAt(uBones');
      }
      s.vertexShader = head + 'uniform mat4 uWas, uModelWas; varying vec4 vNow, vWas;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + steps); s.fragmentShader = FRAGMENT;
    };
    m.customProgramCacheKey = () => name; return m;
  }

  return {
    back, open: shared.uOpen,
    aim(camera, dt, target, depth, shot = 0) {
      const u = shared; nowAt.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(nowWay);
      cut = !known || shot !== shown || nowAt.distanceTo(at) > 2.5 || nowWay.dot(way) < 0.96; shown = shot; // another shot, or the first picture: nothing has moved
      if (cut) u.uWas.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); else u.uWas.value.copy(was);
      back.value.multiplyMatrices(u.uWas.value, camera.matrixWorld); u.uSize.value.set(target.width, target.height); u.uNearFar.value.set(camera.near, camera.far);
      u.uOpen.value.copy(u.uSize.value).multiplyScalar(cut ? 0 : Math.min(1, SHUTTER / Math.max(dt, 1e-3))); u.tDepth.value = depth;
    },
    draw(target, camera) {
      if (cut) return;
      const found = castersIn(scene.children.filter((o) => o.name !== 'world' && !o.isLight)); own.length = 0;
      for (const o of found) { const m = materialOf(o); if (m.userData.model) m.userData.model.value.copy(matrices.get(o) || o.matrixWorld); own.push(o.material); o.onBeforeShadow(renderer, o, camera, camera, o.geometry, m, null); o.material = m; }
      stage.children = found; const shadows = renderer.shadowMap.enabled, auto = renderer.autoClear, sort = scene.matrixWorldAutoUpdate;
      renderer.shadowMap.enabled = false; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.clearDepth(); renderer.render(stage, camera);
      renderer.shadowMap.enabled = shadows; renderer.autoClear = auto; scene.matrixWorldAutoUpdate = sort; stage.children = [];
      found.forEach((o, i) => { o.material = own[i]; o.onAfterShadow(renderer, o, camera, camera, o.geometry, null, null); });
    },
    keep(camera) {
      was.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); at.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(way); known = true;
      for (const [now, copy] of bones) { copy.image.data.set(now.image.data); copy.needsUpdate = true; }
      for (const o of materials.keys()) if (o.isMesh) matrices.set(o, (matrices.get(o) || new THREE.Matrix4()).copy(o.matrixWorld));
    },
    dispose() { for (const t of bones.values()) t.dispose(); for (const m of materials.values()) m.dispose(); bones.clear(); materials.clear(); },
  };
}
