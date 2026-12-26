// What the pieces of the athlete shader share: number formatting and the lines that open and close a paint function.
//
// A paint function is GLSL, one per part of the body or the uniform: void paintX(inout Paint o, inout Where w). It gets
// where the pixel lies (Where, filled in athlete-shader.js) and leaves what the light has to know (Paint). ${OPEN}
// unpacks Where into short local names, ${SHUT} writes back what the stains need afterwards.
export const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };
export const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
export const WHERE = 'struct Where { vec3 p, bn, q0; float u, v, side, ax, seed, near, soil, spot; vec4 skin, gear, wear; int part, bits, beardKind, hairKind; };';
export const OPEN = `vec3 p = w.p, bn = w.bn, q0 = w.q0; float u = w.u, v = w.v, side = w.side, ax = w.ax, seed = w.seed, near = w.near, soil = w.soil, spot = w.spot; vec4 skin = w.skin, gear = w.gear, wear = w.wear; int part = w.part, bits = w.bits, beardKind = w.beardKind, hairKind = w.hairKind;`;
export const SHUT = 'w.soil = soil; w.spot = spot;';
