// What the pieces of the athlete shader share: number formatting, the lines that open and close a paint function, who paints
// which parts, and the picking of the functions one program needs.
//
// A paint function is GLSL, one per part of the body or the uniform: void paintX(inout Paint o, inout Where w). It gets
// where the pixel lies (Where, filled in athlete-shader.js) and leaves what the light has to know (Paint). ${OPEN}
// unpacks Where into short local names, ${SHUT} writes back what the stains need afterwards.
// near: 1 when a millimetre covers a pixel; px: metres of the man under one pixel. Both are fixed in the programs for men who are not
// close, so whatever hangs on near > 0 or on a small px costs nothing there.
export const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };
export const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
export const WHERE = 'struct Where { vec3 p, bn, q0; float u, v, side, ax, seed, near, px, soil, spot; vec4 skin, gear, wear; int part, bits, beardKind, hairKind; };';
export const OPEN = `vec3 p = w.p, bn = w.bn, q0 = w.q0; float u = w.u, v = w.v, side = w.side, ax = w.ax, seed = w.seed, near = w.near, px = w.px, soil = w.soil, spot = w.spot; vec4 skin = w.skin, gear = w.gear, wear = w.wear; int part = w.part, bits = w.bits, beardKind = w.beardKind, hairKind = w.hairKind;`;
export const SHUT = 'w.soil = soil; w.spot = spot;';

/** Which parts share a program. One program for the whole man asked for sixteen pictures and more registers than a phone has.
 *  This is also the order in which a man is drawn: what covers others first, so that nobody paints the arm inside a sleeve or the skull inside a helmet. */
export const PAINTERS = [['JERSEY', 'SHIRT'], ['PANTS', 'SLACKS', 'BELT', 'TOWEL'], ['SOCK', 'SHOE'], ['SHELL', 'MASK', 'STRAP', 'VISOR', 'CAP', 'HEADSET'], ['SKIN', 'EYE']];
/** Men who are small in the picture get by with two: what is worn, and the head and the arms. */
export const FEW = [[0, 1, 2], [3, 4]];

const read = new Map(), WORD = /[A-Za-z_]\w*/g;
/** A text of GLSL as single declarations: { text, names, words }. No preprocessor lines outside of functions. */
function pieces(source) {
  let list = read.get(source); if (list) return list; read.set(source, list = []);
  const s = source.replace(/\/\*[^]*?\*\/|\/\/.*/g, ''); let depth = 0, from = 0;
  const add = (to) => {
    const text = s.slice(from, to).trim(); from = to; if (!text) return; if (text[0] === '#') throw new Error(`no preprocessor lines here: ${text.slice(0, 60)}`);
    const whole = /^struct\s+(\w+)|^(?:\w+\s+)+?(\w+)\s*\([^()]*\)\s*[{;]/.exec(text), put = (text, name) => list.push({ text, name, words: new Set(text.match(WORD)) }); if (whole) { put(text, whole[1] || whole[2]); return; }
    let bare = text; while (/\([^()]*\)/.test(bare)) bare = bare.replace(/\([^()]*\)/g, '');
    const names = bare.replace(/;$/, '').split(',').map((x) => /(\w+)\s*(?:\[[^\]]*\]\s*)?(?:=|$)/.exec(x.trim())[1]), head = /^((?:uniform|varying)\s[^,]*?)\w+\s*(?:,|;)/.exec(text)?.[1];
    if (head) for (const n of names) put(`${head}${n};`, n); else for (const n of names) put(text, n);
  };
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '(' || c === '{') depth++; else if (c === ')') depth--; else if (c === '}') { if (!--depth && !/^\s*struct\b/.test(s.slice(from, i))) add(i + 1); } else if (c === ';' && !depth) add(i + 1); }
  return list;
}
/** Of all the declarations in source the ones that main needs, in their old order. A phone then reads and builds a quarter of the text. */
export function pick(source, main) {
  const all = pieces(source), named = new Map(), take = new Set(), todo = [...new Set(main.match(WORD))], seen = new Set(todo);
  for (const p of all) named.set(p.name, [...(named.get(p.name) || []), p]);
  while (todo.length) for (const p of named.get(todo.pop()) || []) if (!take.has(p.text)) { take.add(p.text); for (const w of p.words) if (!seen.has(w)) { seen.add(w); todo.push(w); } }
  const out = new Set(); for (const p of all) if (take.has(p.text)) out.add(p.text); return [...out].join('\n');
}
