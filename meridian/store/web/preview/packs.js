// The preview has more pictures than its host takes files, so most of them travel in packs: one .json per piece, name → base64.
// p/<code>.json  the photos and the close-up      c/<code>.json  the cloth for the 3D view      k/<garment>.json  thumbs
// The pictures that a first look needs stay files of their own.
export const loose = cat => new Set([...cat.pieces.map(p => `i/${p.code}-${p.lead}-${p.side}`), ...cat.dial.map(d => `i/${d.code}-${d.color}-${d.side}`), 'i/ot06-2-b', 'i/hd12-4-f', 'i/sw18-2-f', 'i/bu00-2-f'])
export const packOf = name => { const code = name.slice(2, 6); return name[0] === 't' ? `c/${code}.json` : name[0] === 'k' ? `k/${code.slice(0, 2)}.json` : `p/${code}.json` }

const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#'
export function pictures(cat) {
  const free = loose(cat), have = {}, packs = {}
  const load = file => packs[file] ||= fetch(file).then(r => { if (!r.ok) throw new Error('pack ' + r.status); return r.json() }).then(all => {
    for (const [name, data] of Object.entries(all)) have[name] = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/webp' }))
    for (const im of document.images) if (im.src.startsWith(EMPTY) && have[im.src.slice(EMPTY.length)]) im.src = have[im.src.slice(EMPTY.length)]
  }).catch(e => { delete packs[file]; console.warn(e) })
  // the address of a picture: its own file, the unpacked one, or an empty picture that is filled in when the pack arrives
  const url = name => { if (free.has(name)) return name + '.webp'; if (have[name]) return have[name]; load(packOf(name)); return EMPTY + name }
  return { url, load, later: name => free.has(name) ? Promise.resolve(name + '.webp') : load(packOf(name)).then(() => have[name]) }
}
