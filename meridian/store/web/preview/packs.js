// The preview has more pictures than its host takes files, so most of them travel in packs: one .json per piece, name → base64.
// p/<code>.json  the photos in the color it is shown in, and the close-up      c/<code>.json  the cloth of that color for the 3D view
// p/ and c/<code>-more.json  the other four colors, fetched right after      k/<garment>.json  thumbs
// o.json  the link cards. The preview never shows them: they travel along so that tools/unpack.mjs finds every picture of the shop here.
// The pictures that a first look needs stay files of their own.
export const loose = cat => new Set([...cat.pieces.map(p => `i/${p.code}-${p.lead}-${p.side}`), ...cat.dial.map(d => `m/${d.code}-${d.color}-${d.side}`)])
export const packer = cat => {
  const lead = Object.fromEntries(cat.pieces.map(p => [p.code, String(p.lead)]))
  return name => { const code = name.slice(2, 6), more = name[0] === 'z' || name[7] === lead[code] ? '' : '-more'; return name[0] === 'k' ? `k/${code.slice(0, 2)}.json` : `${name[0] === 't' ? 'c' : 'p'}/${code}${more}.json` }
}

const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#'
export function pictures(cat) {
  const free = loose(cat), packOf = packer(cat), have = {}, packs = {}
  const load = file => packs[file] ||= fetch(file).then(r => { if (!r.ok) throw new Error('pack ' + r.status); return r.json() }).then(all => {
    for (const [name, data] of Object.entries(all)) have[name] = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/webp' }))
    for (const im of document.images) if (im.src.startsWith(EMPTY) && have[im.src.slice(EMPTY.length)]) im.src = have[im.src.slice(EMPTY.length)]
    if (/^[pc]\/\w{4}\.json$/.test(file)) load(file.replace('.', '-more.'))
  }).catch(e => { delete packs[file]; console.warn(e) })
  // the address of a picture: its own file, the unpacked one, or an empty picture that is filled in when the pack arrives
  const url = name => { if (free.has(name)) return name + '.webp'; if (have[name]) return have[name]; load(packOf(name)); return EMPTY + name }
  return { url, load, later: name => free.has(name) ? Promise.resolve(name + '.webp') : load(packOf(name)).then(() => have[name]) }
}
