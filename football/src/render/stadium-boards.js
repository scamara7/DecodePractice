// Everything in the building that shines by itself: the floodlights under the roof, two big boards, the ribbons on
// the decks and the strip along the field wall. Two draw calls: lamps and screens. All screens read one small canvas
// that is only redrawn when something on it changes.
import * as THREE from 'three';
import { FASCIA, NORTH, ROOF, SOUTH_BOARD, TERRACE, TUNNEL, WALL_TOP, arc, bayAtArc, plan } from './stadium-shape.js';
import { ring } from './stadium-bowl.js';
import { FRAGMENT_END, stadiumMaterial } from './stadium-shaders.js';
import { logoSVG } from '../football/logos.js';
import { loadFont } from './field.js';

const W = 1024, H = 1024, BOARD = 768, STRIP = 64;            // canvas: the board on top, four ribbons of 64 below it
const A = {}, B = {};

class Quads {
  constructor() { this.p = []; this.u = []; this.k = []; this.i = []; }
  add(a, b, c, d, uv, kind) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let j = 0; j < 4; j++) this.k.push(...kind); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.k, 3)); g.setIndex(this.i); return g; }
}
/** A screen that follows the building. u in metres, so the text keeps its size on every ribbon. */
function strip(q, bs, d, y0, y1, row, speed) {
  const s0 = arc(bs[0], d);
  for (let j = 0; j < bs.length - 1; j++) { plan(bs[j], d, A); plan(bs[j + 1], d, B); q.add([A.x, y0, A.z], [B.x, y0, B.z], [B.x, y1, B.z], [A.x, y1, A.z], [arc(bs[j], d) - s0, 0, arc(bs[j + 1], d) - s0, 1], [1 + row, speed, y1 - y0]); }
}
/** A flat screen facing the field at bay b. */
function flat(q, b, d, y0, y1, half) {
  plan(b, d, A); const tx = -A.nz, tz = A.nx, at = (s, y, o = 0) => [A.x + tx * s * half - A.nx * o, y, A.z + tz * s * half - A.nz * o];
  // seen from the field, left is toward smaller b
  q.add(at(-1, y0), at(1, y0), at(1, y1), at(-1, y1), [0, 0, 1, 1], [0, 0, 1]);
  q.add(at(-1.02, y0 - 0.5, -0.1), at(1.02, y0 - 0.5, -0.1), at(1.02, y1 + 0.5, -0.1), at(-1.02, y1 + 0.5, -0.1), [0, 0, 1, 1], [9, 0, 1]);
  for (const s of [-0.62, 0.62]) q.add(at(s - 0.03, y0 - 9, -0.6), at(s + 0.03, y0 - 9, -0.6), at(s + 0.03, y0, -0.6), at(s - 0.03, y0, -0.6), [0, 0, 1, 1], [9, 0, 1]);
}

export async function createBoards({ shared, home, away, quality, renderer }) {
  const group = new THREE.Group(), q = new Quads(), small = quality === 'low';
  const gap = TUNNEL.half / (arc(TUNNEL.bay + 0.5, 0) - arc(TUNNEL.bay - 0.5, 0)) + 0.01, cover = ring(NORTH.to, NORTH.from + 48, quality);
  strip(q, ring(TUNNEL.bay + gap, TUNNEL.bay - gap + 48, quality), -0.075, WALL_TOP.led0, WALL_TOP.led1, 2, 0);
  strip(q, cover, FASCIA.club.d - 0.04, FASCIA.club.y0 + 0.35, FASCIA.club.y1 - 0.35, 0, 1.3);
  for (const part of [ring(NORTH.to, SOUTH_BOARD.from, quality), ring(SOUTH_BOARD.to, NORTH.from + 48, quality)]) strip(q, part, FASCIA.upper.d - 0.04, FASCIA.upper.y0 + 0.5, FASCIA.upper.y1 - 0.4, 1, -1.1);
  flat(q, 12, TERRACE.d1 + 3, 21, 36, 20); flat(q, 36, FASCIA.upper.d + 5, 34, 46, 16);

  // ---- floodlights ----
  const lamps = new Quads();
  for (let k = Math.ceil(NORTH.to) + 1; k < NORTH.from + 48; k += 2) {
    const d = ROOF.d0 - 0.75, half = 5.6, s = arc(k, d); plan(bayAtArc(s - half, d, k), d, A); plan(bayAtArc(s + half, d, k), d, B);
    const y0 = ROOF.y0 - 2.0, y1 = ROOF.y0 + 0.5, t = 0.8;    // tilted toward the grass
    lamps.add([A.x + A.nx * t, y0, A.z + A.nz * t], [B.x + B.nx * t, y0, B.z + B.nz * t], [B.x, y1, B.z], [A.x, y1, A.z], [0, 0, 14, 3], [0, 0, 0]);
  }

  // ---- the canvas behind the screens ----
  const c = document.createElement('canvas'), scale = small ? 0.5 : 1; c.width = W * scale; c.height = H * scale; const g = c.getContext('2d'); g.scale(scale, scale);
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = THREE.RepeatWrapping; texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const face = await loadFont('board-face', new URL('../../assets/ui/archivo.woff2', import.meta.url).href, { weight: '100 900', stretch: '62% 125%' });
  const mark = async (team) => { const i = new Image(), url = URL.createObjectURL(new Blob([logoSVG(team.id, { size: 256 })], { type: 'image/svg+xml' })); try { i.src = url; await i.decode(); return i; } catch { return null; } finally { URL.revokeObjectURL(url); } };
  const marks = await Promise.all([mark(home), mark(away)]);
  const font = (px, w = 800) => { g.font = `${w} ${px}px "${face}", "Arial Black", sans-serif`; };
  let shown = '', flash = null, left = 0;

  function ribbons() {
    const rows = [[home.colors.primary, home.colors.onPrimary, `${home.city}  ${home.nick}`], [home.colors.dark, home.colors.secondary, home.stadium], [home.colors.primary, home.colors.secondary, `${home.nick}   ${home.city}`], [home.colors.accent, '#ffffff', 'touchdown']];
    rows.forEach(([bg, fg, text], i) => {
      const y = BOARD + i * STRIP; g.fillStyle = bg; g.fillRect(0, y, W, STRIP); g.fillStyle = home.colors.accent; if (i < 3) g.fillRect(0, y + STRIP - 5, W, 5);
      font(44); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const twice = text.length < 22; for (let k = 0; k < (twice ? 2 : 1); k++) g.fillText(text.toUpperCase(), W * (twice ? 0.25 + 0.5 * k : 0.5), y + 31, W * (twice ? 0.44 : 0.9));
    });
  }
  const time = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function board(clock, score) {
    const half = W / 2; g.textBaseline = 'middle'; g.textAlign = 'center';
    if (flash) {
      g.fillStyle = flash.team.colors.primary; g.fillRect(0, 0, W, BOARD); g.fillStyle = flash.team.colors.accent; for (let i = -4; i < 14; i += 2) { g.beginPath(); g.moveTo(i * 100, BOARD); g.lineTo(i * 100 + 60, BOARD); g.lineTo(i * 100 + 360, 0); g.lineTo(i * 100 + 300, 0); g.fill(); }
      g.fillStyle = flash.team.colors.dark; g.fillRect(0, 250, W, 270); font(190, 900); g.fillStyle = flash.team.colors.onPrimary; g.fillText(flash.text, half, 392, W - 60); return;
    }
    [home, away].forEach((t, i) => {
      const x = i ? half : 0, m = x + half / 2, sheen = g.createLinearGradient(0, 0, 0, BOARD); sheen.addColorStop(0, t.colors.primary); sheen.addColorStop(1, t.colors.dark); g.fillStyle = sheen; g.fillRect(x, 0, half, BOARD);
      if (marks[i]) g.drawImage(marks[i], m - 105, 34, 210, 210);
      font(70); g.fillStyle = t.colors.onPrimary; g.fillText(t.nick.toUpperCase(), m, 296, half - 50); font(290, 900); g.fillStyle = '#fff'; g.fillText(String(score[i]), m, 468);
    });
    g.fillStyle = '#05070a'; g.fillRect(0, 618, W, 150); font(130, 850); g.fillStyle = '#ffd97a'; g.fillText(time(clock), half, 698);
    g.fillStyle = home.colors.accent; g.fillRect(0, 610, W, 8);
  }

  const screens = new THREE.Mesh(q.build(), stadiumMaterial(shared, {
    side: THREE.DoubleSide, uniforms: { uCanvas: { value: texture }, uShout: { value: 0 } },
    vertex: `attribute vec3 aKind; varying vec2 vUv; varying vec3 vKind; void main() { vUv = uv; vKind = aKind; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    fragment: `varying vec2 vUv; varying vec3 vKind; uniform sampler2D uCanvas; uniform float uTime, uDark, uShout;
      void main() {
        vec3 c;
        if (vKind.x > 8.) c = vec3(.012);
        else {
          bool wide = vKind.x > .5; float row = vKind.x - 1.; if (wide && uShout > .5 && row < 1.5) row = 3.;
          float metres = 16. * vKind.z, u = (vUv.x + uTime * vKind.y * (1. + uShout * 3.)) / metres;
          vec2 dx = dFdx(vec2(wide ? vUv.x / metres : vUv.x, vUv.y * (wide ? ${(STRIP / H).toFixed(4)} : ${(BOARD / H).toFixed(4)}))), dy = dFdy(vec2(wide ? vUv.x / metres : vUv.x, vUv.y * (wide ? ${(STRIP / H).toFixed(4)} : ${(BOARD / H).toFixed(4)})));
          float v = wide ? 1. - (${(BOARD / H).toFixed(4)} + ${(STRIP / H).toFixed(4)} * (row + 1. - clamp(vUv.y, .03, .97))) : 1. - ${(BOARD / H).toFixed(4)} * (1. - vUv.y);
          c = textureGrad(uCanvas, vec2(wide ? u : vUv.x, v), dx, dy).rgb;
          c = c * mix(1.5, wide ? 1.05 : 1.5, uDark) + .006;
          if (wide && uShout > .5) c *= .55 + .75 * step(.5, fract(uTime * 3.));
        }
        gl_FragColor = vec4(c, 1.);
        ${FRAGMENT_END}
      }`,
  }));
  const lights = new THREE.Mesh(lamps.build(), stadiumMaterial(shared, {
    side: THREE.DoubleSide,
    vertex: `varying vec2 vUv; void main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    fragment: `varying vec2 vUv; uniform float uDark; void main() {
        vec2 c = fract(vUv) - .5, w = fwidth(vUv); float far = clamp(max(w.x, w.y) * 1.6 - .3, 0., 1.), lens = mix(smoothstep(.40, .26, length(c)), .32, far);
        gl_FragColor = vec4(mix(vec3(.10), vec3(1., .985, .95) * 46., lens * smoothstep(.1, .5, uDark)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  screens.frustumCulled = lights.frustumCulled = false; screens.name = 'screens'; lights.name = 'floodlights'; group.add(screens, lights);
  ribbons(); board(0, [0, 0]); texture.needsUpdate = true;
  return {
    group,
    update(dt, clock = 0, score = [0, 0]) {
      if (left > 0 && (left -= dt) <= 0) { flash = null; screens.material.uniforms.uShout.value = 0; shown = ''; }
      const now = flash ? flash.text : `${Math.ceil(clock)} ${score[0]} ${score[1]}`; if (now === shown) return;
      shown = now; board(clock, score); texture.needsUpdate = true;
    },
    shout(text, team, seconds = 5) { flash = { text, team }; left = seconds; shown = ''; screens.material.uniforms.uShout.value = team === home ? 1 : 0; },
    dispose() { texture.dispose(); for (const m of [screens, lights]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
