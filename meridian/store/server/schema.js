// The whole database. Runs on D1 and on plain SQLite. Money in cents, times in ms since 1970.
const level = left => `CASE WHEN ${left} IS NULL THEN 'm' WHEN ${left} <= 0 THEN '0' WHEN ${left} <= 3 THEN '1' ELSE '2' END`; // as in shop.js
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pieces (code TEXT PRIMARY KEY, price INTEGER NOT NULL CHECK (price > 0), state TEXT NOT NULL DEFAULT 'on' CHECK (state IN ('on','soon','off')));
CREATE TABLE IF NOT EXISTS stock (sku TEXT PRIMARY KEY, left INTEGER DEFAULT 0, CONSTRAINT enough CHECK (left >= 0));
CREATE INDEX IF NOT EXISTS stock_there ON stock (sku, left) WHERE left IS NULL OR left > 0;
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, key TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('hold','paid','shipped','delivered','lapsed','refunded')),
  created INTEGER NOT NULL, until INTEGER NOT NULL, site TEXT NOT NULL,
  who TEXT, session TEXT, intent TEXT, pending INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL, count INTEGER NOT NULL,
  subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL DEFAULT 0, tax INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL, refunded INTEGER NOT NULL DEFAULT 0,
  email TEXT, name TEXT, phone TEXT, address TEXT, city TEXT, country TEXT,
  paid INTEGER, shipped INTEGER, delivered INTEGER, carrier TEXT, tracking TEXT,
  note TEXT NOT NULL DEFAULT '', flag TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS orders_created ON orders (created);
CREATE INDEX IF NOT EXISTS orders_state ON orders (state, created);
CREATE INDEX IF NOT EXISTS orders_paid ON orders (paid);
CREATE INDEX IF NOT EXISTS orders_intent ON orders (intent);
CREATE INDEX IF NOT EXISTS orders_flag ON orders (id) WHERE flag <> '';
CREATE INDEX IF NOT EXISTS orders_who ON orders (who, created) WHERE state = 'hold';
CREATE TABLE IF NOT EXISTS lines (
  order_id TEXT NOT NULL, sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), price INTEGER NOT NULL, name TEXT NOT NULL,
  took INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL DEFAULT 0, short INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, sku)
);
CREATE TABLE IF NOT EXISTS shelf (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL DEFAULT 1, made TEXT NOT NULL DEFAULT '', pieces TEXT NOT NULL DEFAULT '{}');
INSERT OR IGNORE INTO shelf (id) VALUES (1);
CREATE TRIGGER IF NOT EXISTS stock_moved AFTER UPDATE OF left ON stock WHEN ${level('old.left')} <> ${level('new.left')} BEGIN UPDATE shelf SET version = version + 1; END;
CREATE TRIGGER IF NOT EXISTS stock_new AFTER INSERT ON stock WHEN ${level('new.left')} <> '0' BEGIN UPDATE shelf SET version = version + 1; END;
CREATE TRIGGER IF NOT EXISTS piece_changed AFTER UPDATE ON pieces BEGIN UPDATE shelf SET version = version + 1; END;
CREATE TRIGGER IF NOT EXISTS piece_new AFTER INSERT ON pieces BEGIN UPDATE shelf SET version = version + 1; END;
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_at ON events (at);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hits (who TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (who, what));
CREATE TABLE IF NOT EXISTS list (email TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY (email, code));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, email TEXT NOT NULL, order_id TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, ref TEXT NOT NULL DEFAULT '', what TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS log_ref ON log (ref);
`;
// shelf        one row with what every visitor sees of prices and stock. The triggers move its version when that changes, and the next visit
//              works it out again (shop.js). Cloudflare counts every row a database reads, so a visit reads about 20 and not 600
// stock_there  the sizes that can be bought, without the sold-out ones
// orders.who   whose hold it is (a scrambled address), for as long as nobody has paid it
// lines.took   how many were really taken from counted stock and not yet given back (0 for made to order)
// lines.short  paid for, but the stock was gone

/** SQL that fills pieces and stock from the catalog. Never changes a row that is already there. */
export function seed(catalog) {
  const sizes = Object.fromEntries(catalog.garments.map(g => [g.code, g]));
  const pieces = catalog.pieces.map(p => `('${p.code}',${p.price ?? sizes[p.garment].price},'on')`);
  const skus = catalog.pieces.flatMap(p => catalog.lats.flatMap(lat =>
    sizes[p.garment].sizes.map(size => `('${p.code.toUpperCase()}-${lat}-${size}',0)`)));
  const out = [`INSERT OR IGNORE INTO pieces (code, price, state) VALUES ${pieces.join(',')};`];
  for (let i = 0; i < skus.length; i += 200) out.push(`INSERT OR IGNORE INTO stock (sku, left) VALUES ${skus.slice(i, i + 200).join(',')};`);
  return out.join('\n') + '\n';
}
