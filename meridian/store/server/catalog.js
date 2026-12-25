// The only place that imports the catalog, so the preview can swap this one file.
import catalog from '../data/catalog.json' with { type: 'json' };
export { catalog };

const garments = new Map(catalog.garments.map(g => [g.code, g]));
export const pieces = new Map(catalog.pieces.map(p => [p.code, p]));
export const garmentOf = piece => garments.get(piece.garment);

/** 'LS12-23N-M' → everything about it, or null when no such thing is made. */
export function item(sku) {
  const m = typeof sku === 'string' && /^([A-Z]{2}\d{2})-([0-9A-Z]{1,3})-([A-Z]{1,4})$/.exec(sku);
  const piece = m && pieces.get(m[1].toLowerCase());
  if (!piece) return null;
  const garment = garmentOf(piece), color = catalog.lats.indexOf(m[2]), size = m[3];
  if (color < 0 || !piece.colors[color] || !garment.sizes.includes(size)) return null;
  return {
    sku, piece, garment, color, size,
    name: `${piece.name}, ${piece.colors[color].name}, ${size}`,
    tag: `MRD-${m[1].slice(0, 2)}-${m[1].slice(2)}00-${m[2]}`,
    image: `/i/${piece.code}-${color}-${piece.side}.webp`,
  };
}

/** Every SKU of a piece: one array per color, in lats order, sizes in the garment's order. */
export const skusOf = piece => catalog.lats.map(lat => garmentOf(piece).sizes.map(size => `${piece.code.toUpperCase()}-${lat}-${size}`));

/** A number that changes when the list of SKUs does. */
export const EDITION = [...[...pieces.values()].flatMap(skusOf).join()].reduce((n, x) => Math.imul(n, 31) + x.charCodeAt(0) | 0, 7);
