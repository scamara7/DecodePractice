// Sample life for the private preview: three weeks of a small shop, made up from start to finish.
// demo(db, catalog, now) fills a database that has the tables and the catalog but nothing else.
// The same `now` always gives the same shop. It returns what the stand-in for Stripe has to know about these
// orders, so that refunds and unpaid holds work on them too: pay.load(await demo(db, catalog, now)).
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const LETTERS = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const SHIP = { flat: 900, free_over: 20000, min_days: 3, max_days: 7 };
const MADE = 'oh18';  // The Waiting List: made to order
const SOON = 'wu00';  // shown, not yet for sale

const PEOPLE = [
  ['Ada', 'Brooklyn', 'NY', 'US'], ['Bruno', 'Chicago', 'IL', 'US'], ['Carmen', 'Austin', 'TX', 'US'], ['Dev', 'Oakland', 'CA', 'US'],
  ['Elif', 'Berlin', '', 'DE'], ['Farah', 'Toronto', 'ON', 'CA'], ['Gus', 'Portland', 'OR', 'US'], ['Hana', 'Tokyo', '', 'JP'],
  ['Ines', 'Lyon', '', 'FR'], ['Jonah', 'Atlanta', 'GA', 'US'], ['Kemi', 'London', '', 'GB'], ['Liam', 'Melbourne', 'VIC', 'AU'],
  ['Mei', 'Seattle', 'WA', 'US'], ['Nico', 'Miami', 'FL', 'US'], ['Opal', 'Detroit', 'MI', 'US'], ['Pia', 'Paris', '', 'FR'],
  ['Quinn', 'Boston', 'MA', 'US'], ['Rosa', 'Los Angeles', 'CA', 'US'], ['Sam', 'Philadelphia', 'PA', 'US'], ['Tess', 'Manchester', '', 'GB'],
];
// [state, how long ago in hours, person, [piece, color, size, how many]…]
const ORDERS = [
  ['hold', .1, 12, ['ot12', 2, 'L']], ['hold', .3, 15, ['bu00', 2, 'M'], ['cs00', 2, 'M']],
  ['paid', 1.2, 0, ['ot12', 2, 'M']],
  ['paid', 3.5, 10, ['hd12', 4, 'L'], ['wp12', 2, 'M']],
  ['paid', 9, 3, ['et06', 4, 'S', 2], ['ot06', 2, 'L'], ['cs06', 0, 'L']],
  ['paid', 21, 8, ['sw18', 2, 'S']],
  ['paid', 28, 17, ['bj00', 2, 'XL'], ['bu06', 2, 'XL']],
  ['paid', 47, 5, ['oh18', 1, 'M']],
  ['paid', 66, 13, ['wt00', 2, 'M'], ['wt18', 3, 'M']],
  ['lapsed', 14, 6, ['oh06', 2, 'XL']], ['lapsed', 130, 18, ['fj12', 4, 'L']],
  ['shipped', 75, 1, ['ot18', 1, 'XL'], ['ot00', 4, 'XL']], ['shipped', 92, 7, ['bj12', 0, 'S']],
  ['shipped', 110, 14, ['hd18', 3, 'M']], ['shipped', 121, 4, ['wp06', 1, 'L'], ['et12', 1, 'M', 2]],
  ['shipped', 140, 16, ['sw12', 2, 'L']],
  ['delivered', 190, 2, ['bu18', 2, 'M'], ['wt12', 2, 'M']], ['delivered', 226, 19, ['oh12', 0, 'S']],
  ['delivered', 262, 9, ['fj06', 2, 'XXL']], ['delivered', 318, 0, ['yt06', 1, 'M'], ['yt12', 3, 'L']],
  ['delivered', 371, 11, ['cs12', 4, 'M'], ['ot12', 0, 'M']], ['delivered', 452, 17, ['bj18', 1, 'L']],
  ['refunded', 205, 13, ['wu12', 2, 'S']], ['refunded', 400, 6, ['sw00', 4, 'M']],
];
const NOTES = { 4: 'Two of the tees are a gift. Leave the price slip out of the box.', 7: 'Made to order. Cut this week, goes out next week.' };
const PART = 18;      // this delivered order had some of its money back
const CARRIERS = ['USPS', 'UPS', 'DHL'];
// Nearly gone, or gone: [piece, color, size, left]
const SCARCE = [
  ['ot12', 2, 'M', 1], ['ot12', 2, 'L', 0], ['ot12', 4, 'M', 3], ['hd12', 4, 'M', 0], ['hd12', 4, 'L', 2], ['hd12', 4, 'XL', 1],
  ['sw18', 2, 'S', 2], ['bu00', 2, 'M', 0], ['et06', 4, 'XS', 3], ['bj00', 2, 'XL', 1], ['wt00', 2, 'M', 2],
];

export async function demo(db, catalog, now) {
  const rnd = random(1200), pick = (a) => a[Math.floor(rnd() * a.length)], word = (n, from) => Array.from({ length: n }, () => pick(from)).join('');
  const garment = Object.fromEntries(catalog.garments.map((g) => [g.code, g])), piece = Object.fromEntries(catalog.pieces.map((p) => [p.code, p]));
  const sku = (code, color, size) => `${code}-${catalog.lats[color]}-${size}`.toUpperCase();
  const bank = { n: 0, sessions: {}, intents: {}, refunds: {}, keys: {} };
  const jobs = [], add = (sql, ...a) => jobs.push(db.prepare(sql).bind(...a));
  const log = (at, ref, what, detail = '') => add('INSERT INTO log (at, ref, what, detail) VALUES (?, ?, ?, ?)', at, ref, what, detail);

  for (const [name, value] of Object.entries({
    mode: 'open', countries: ['US', 'CA', 'GB', 'FR', 'DE', 'JP', 'AU'], ship: SHIP, company: 'Meridian', address: 'Your street address goes here', email: 'help@example.com',
    order_note: 'Every piece is folded by hand. If something is not right, write to us and we fix it.',
  })) add('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value', name, JSON.stringify(value));
  add(`UPDATE pieces SET state = 'soon' WHERE code = ?`, SOON);
  add('INSERT INTO events (id, at) VALUES (?, ?)', 'evt_demo', now); // Stripe is heard

  // Middle sizes sell most, so more of them are made.
  const usual = { XS: 6, S: 12, M: 18, L: 18, XL: 12, XXL: 6 }, left = {};
  for (const p of catalog.pieces) for (let i = 0; i < 5; i++) for (const size of garment[p.garment].sizes)
    left[sku(p.code, i, size)] = p.code === MADE ? null : Math.round(usual[size] * (.7 + rnd() * .7));
  for (const [code, i, size, n] of SCARCE) left[sku(code, i, size)] = n;
  add('INSERT INTO stock (sku, left) SELECT key, value FROM json_each(?) WHERE true ON CONFLICT (sku) DO UPDATE SET left = excluded.left', JSON.stringify(left));

  ORDERS.forEach(([state, ago, who, ...items], n) => {
    const id = 'M' + word(7, LETTERS), created = Math.round(now - ago * HOUR - rnd() * 5 * MINUTE), [first, city, region, country] = PEOPLE[who];
    const known = state !== 'hold' && state !== 'lapsed', name = `${first} Sample`;
    const lines = items.map(([code, i, size, qty = 1]) => ({ sku: sku(code, i, size), qty, price: garment[piece[code].garment].price, name: `${piece[code].name}, ${piece[code].colors[i].name}, ${size}`, made: code === MADE }));
    const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0), shipping = subtotal >= SHIP.free_over ? 0 : SHIP.flat, total = subtotal + shipping;
    const paid = known ? created + Math.round((2 + rnd() * 6) * MINUTE) : null;
    const shipped = state === 'shipped' || state === 'delivered' || n === ORDERS.length - 1 ? paid + Math.round((20 + rnd() * 20) * HOUR) : null;
    const delivered = state === 'delivered' || n === ORDERS.length - 1 ? shipped + Math.round((3 + rnd()) * DAY) : null;
    const refunded = state === 'refunded' ? total : n === PART ? 2500 : 0, carrier = shipped ? country === 'US' ? pick(CARRIERS.slice(0, 2)) : 'DHL' : null;
    const row = {
      id, key: word(43, LETTERS), state, created, until: created + 32 * MINUTE, site: 'https://meridian.example', session: 'cs_demo_' + id, intent: known ? 'pi_demo_' + id : null,
      currency: 'usd', count: lines.reduce((a, l) => a + l.qty, 0), subtotal, shipping, total, refunded,
      ...(known && { email: `${first.toLowerCase()}@example.com`, name, city, country, address: JSON.stringify({ name, line1: `${10 + Math.floor(rnd() * 80)} Example Street`, line2: rnd() < .3 ? `Apartment ${1 + Math.floor(rnd() * 9)}` : '', city, state: region, postal_code: '00000', country }) }),
      paid, shipped, delivered, carrier, tracking: carrier && 'SAMPLE' + word(10, '0123456789'), note: NOTES[n] || '',
    };
    const keys = Object.keys(row);
    add(`INSERT INTO orders (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(row));
    const took = (l) => state === 'lapsed' || state === 'refunded' || l.made ? 0 : l.qty;
    for (const l of lines) add('INSERT INTO lines (order_id, sku, qty, price, name, took, made) VALUES (?, ?, ?, ?, ?, ?, ?)', id, l.sku, l.qty, l.price, l.name, took(l), l.made ? 1 : 0);
    if (paid) log(paid, id, 'paid');
    if (shipped) log(shipped, id, 'shipped', `${carrier} ${row.tracking}`);
    if (delivered) log(delivered, id, 'delivered');
    if (refunded) log(Math.min(now - HOUR, (delivered || paid) + DAY), id, 'refunded', String(refunded));
    if (state === 'lapsed') log(created + 32 * MINUTE, id, 'lapsed', 'not paid');
    remember(bank, row);
    if (n === 14) say(20, 'elif@example.com', id, 'Hello! The tracking has not moved since yesterday. Is it on its way?');
    if (n === 18) say(170, 'jonah@example.com', id, 'The jersey runs big. I would rather keep it than send it back, is there anything you can do?', 1);
  });
  function say(ago, email, order, text, done = 0) { add('INSERT INTO messages (at, email, order_id, text, done) VALUES (?, ?, ?, ?, ?)', Math.round(now - ago * HOUR), email, order, text, done); }
  say(5, 'uma@example.com', '', 'Will Grand Complication come back in Ruby at Noon, size L?\nI missed it by a minute.');

  const waiting = ['uma', 'viktor', 'wren', 'ximena', 'yusuf', 'zoe', 'aldo', 'bea', 'cyrus', 'dina', 'emil', 'fay', 'goran', 'hollis'], want = ['ot12', '', 'hd12', '', 'ot12', '', 'bu00', '', 'wu00', '', '', 'hd12', '', 'wu00'];
  waiting.forEach((name, i) => add('INSERT INTO list (email, code, at) VALUES (?, ?, ?)', `${name}@example.com`, want[i], Math.round(now - (i * 1.4 + rnd()) * DAY)));

  await db.batch(jobs);
  return bank;
}

/** The payment as Stripe would have it. */
function remember(bank, o) {
  const at = Math.floor(o.created / 1000), metadata = { order: o.id }, open = o.state === 'hold';
  bank.sessions[o.session] = { sent: {}, s: {
    id: o.session, object: 'checkout.session', client_reference_id: o.id, metadata, currency: 'usd', created: at, expires_at: at + 31 * 60, url: null, payment_intent: o.intent,
    status: o.paid ? 'complete' : open ? 'open' : 'expired', payment_status: o.paid ? 'paid' : 'unpaid', amount_subtotal: o.subtotal, amount_total: o.total,
  } };
  if (!o.paid) return;
  const charge = 'ch_demo_' + o.id, amounts = { amount: o.total, currency: 'usd', created: at, livemode: false, metadata };
  bank.intents[o.intent] = {
    intent: { id: o.intent, object: 'payment_intent', status: 'succeeded', latest_charge: charge, ...amounts },
    charge: { id: charge, object: 'charge', amount_captured: o.total, amount_refunded: o.refunded, refunded: o.refunded === o.total, captured: true, paid: true, payment_intent: o.intent, status: 'succeeded', ...amounts },
  };
}

/** A small seeded generator (mulberry32), so the sample shop is the same every time. */
function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
