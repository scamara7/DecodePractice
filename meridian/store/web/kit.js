// Small helpers shared by the page templates and the browser code.
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ENT[c])
export const money = (cents, cur = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100)
export const lat = l => l === '0' ? '0°' : `${l.slice(0, -1)}° ${l.slice(-1)}`
export const tagNo = (p, l) => `MRD-${p.garment.toUpperCase()}-${p.hour}00-${l}`
export const hourOf = (cat, id) => cat.hours.find(h => h.id === id)
export const when = (cat, id) => { const h = hourOf(cat, id); return `${h.time}, ${h.name}` }
export const shirt = (cat, p) => cat.garments.find(g => g.code === p.garment)
export const priceOf = (cat, p) => p.price ?? shirt(cat, p).price                 // before the desk changes it
export const piece = (cat, code) => cat.pieces.find(p => p.code === code)
export const SKY = { '06': '#1b2229', 12: '#232425', 18: '#241811', '00': '#0f1014' }          // the color of the browser's own bar, as in shop.css
// The pictures of a piece, in the order you swipe: the better side first, on a man if there is a photo, close up, and last the measurements.
export const VIEW = { f: 'Front', b: 'Back', w: 'Worn', z: 'Detail', m: 'Fit' }
export const viewsOf = p => [p.side, p.side === 'f' ? 'b' : 'f', ...['w', 'z'].filter(v => p.shots.includes(v)), 'm']
export const inches = cm => { const q = Math.round(cm / 2.54 * 4); return Math.floor(q / 4) + ['', '¼', '½', '¾'][q % 4] }
export const skuOf = (cat, code, color, size) => `${code}-${cat.lats[color]}-${size}`.toUpperCase()
export function readSku(cat, sku) {
  const [c, l, size] = String(sku).split('-'), p = piece(cat, c.toLowerCase()), color = cat.lats.indexOf(l)
  return p && color >= 0 ? { p, g: shirt(cat, p), color, size, name: p.colors[color].name } : null
}
