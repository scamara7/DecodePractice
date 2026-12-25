// The preview has more pictures than its host takes files, so most of them travel in packs: one .json per piece, name → base64.
// p/<code>.json  front, back and close-up in the color it is shown in      p/<code>-more.json  the other four colors, fetched right after
// k/<garment>.json  thumbs      o.json  the link cards. The preview never shows them: they travel along so that tools/unpack.mjs finds every picture of the shop here.
// The pictures that a first look needs stay files of their own.
const door = f => f.side === 'w' ? `w/${f.code}` : `m/${f.code}-${f.color}-${f.side}`
export const loose = cat => new Set([...cat.pieces.map(p => `i/${p.code}-${p.lead}-${p.side}`), ...cat.pieces.filter(p => p.shots.includes('w')).map(p => 'w/' + p.code), ...cat.dial.map(door), ...cat.four.map(door)])
export const packer = cat => {
  const lead = Object.fromEntries(cat.pieces.map(p => [p.code, String(p.lead)]))
  return name => { const code = name.slice(2, 6); return name[0] === 'k' ? `k/${code.slice(0, 2)}.json` : `p/${code}${name[7] === lead[code] ? '' : '-more'}.json` }
}

const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#'
export function pictures(cat) {
  const free = loose(cat), packOf = packer(cat), have = {}, packs = {}
  const load = file => packs[file] ||= fetch(file).then(r => { if (!r.ok) throw new Error('pack ' + r.status); return r.json() }).then(all => {
    for (const [name, data] of Object.entries(all)) have[name] = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/webp' }))
    for (const im of document.images) for (const at of ['src', 'data-src']) { const a = im.getAttribute(at); if (a?.startsWith(EMPTY) && have[a.slice(EMPTY.length)]) im.setAttribute(at, have[a.slice(EMPTY.length)]) }
    if (/^p\/\w{4}\.json$/.test(file)) load(file.replace('.', '-more.'))
  }).catch(e => { delete packs[file]; console.warn(e) })
  // the address of a picture: its own file, the unpacked one, or an empty picture that is filled in when the pack arrives
  const url = name => { if (free.has(name)) return name + '.webp'; if (have[name]) return have[name]; load(packOf(name)); return EMPTY + name }
  return { url, load }
}
