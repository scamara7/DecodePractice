import { refuse, clean, isEmail, note } from './web.js';
import { realDate, noon, firstNoon } from './noon.js';
import { catalog } from './catalog.js';

export const DEFAULTS = {
  mode: 'soon', drop_date: null, currency: 'usd', countries: ['US'],
  ship: { flat: 900, free_over: 20000, min_days: 3, max_days: 7 },
  made_days: 15, made_of: {}, per_sku: 3, per_order: 12, tax: false, company: 'Meridian', address: '', email: '', order_note: '',
};

export const readSettings = c => c.sql('SELECT name, value FROM settings');
export function settingsFrom(rows) {
  const s = { ...DEFAULTS };
  for (const { name, value } of rows) if (name in s) try { s[name] = JSON.parse(value); } catch { /* keep the default */ }
  return s;
}
export const settings = async c => settingsFrom((await readSettings(c).all()).results);

/** Where the law lets a customer call off an online order: the EU, Iceland, Liechtenstein, Norway and the UK. */
export const EUROPE = 'AT BE BG CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' ');

/** True when we know where a visitor is and do not ship there. */
export const away = (c, s) => !!c.cf?.country && !s.countries.includes(c.cf.country);

/** Whether this visitor may buy now, and when they may if not. */
export function opening(c, s) {
  if (s.mode === 'open') return { open: true, opens_at: null };
  if (s.mode !== 'drop' || !realDate(s.drop_date)) return { open: false, opens_at: null };
  let opens_at = noon(s.drop_date, c.tz);
  // Someone we cannot ship to waits for noon at home, the first country on the list. Or a robot in Auckland would empty the shelf while New York sleeps.
  if (away(c, s)) opens_at = Math.max(opens_at, firstNoon(s.drop_date, s.countries[0]));
  return { open: c.now >= opens_at, opens_at };
}

// Only currencies with cents: every amount in the store is in hundredths.
const MONEY = 'usd cad eur gbp aud nzd chf sek nok dkk'.split(' ');
// Where Stripe Checkout can collect a shipping address.
const SHIPS = ('AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH ' +
  'KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL ' +
  'PM PN PR PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG ' +
  'VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const text = (max, lines) => v => typeof v === 'string' && v.length <= max ? clean(v, max, lines) : undefined;

// Each check returns the value to store, or undefined when it is no good.
const CHECK = {
  mode: [v => ['soon', 'drop', 'open'].includes(v) ? v : undefined, 'Choose soon, drop or open.'],
  drop_date: [v => v === null || v === '' ? null : realDate(v) ? v : undefined, 'Use a real date, like 2027-03-20.'],
  currency: [v => MONEY.includes(v) ? v : undefined, `Use one of: ${MONEY.join(', ')}.`],
  countries: [v => Array.isArray(v) && v.length && v.every(x => SHIPS.includes(x)) ? [...new Set(v)] : undefined, 'Use at least one two-letter country code Stripe can ship to, like US.'],
  ship: [v => v && whole(v.flat, 0, 100000) && (v.free_over === null || whole(v.free_over, 0, 10000000)) && whole(v.min_days, 1, 60) && whole(v.max_days, v.min_days, 60)
    ? { flat: v.flat, free_over: v.free_over, min_days: v.min_days, max_days: v.max_days } : undefined, 'Check the shipping price, the free shipping amount and the days (1 to 60, shortest first).'],
  made_days: [v => whole(v, 1, 60) ? v : undefined, 'Use a whole number of working days from 1 to 60.'],
  made_of: [v => v && typeof v === 'object' && Object.entries(v).every(([g, t]) => catalog.garments.some(x => x.code === g) && typeof t === 'string' && t.length <= 200)
    ? Object.fromEntries(Object.entries(v).map(([g, t]) => [g, clean(t, 200)]).filter(([, t]) => t)) : undefined, 'Use up to 200 characters for each garment.'],
  per_sku: [v => whole(v, 1, 20) ? v : undefined, 'Use a whole number from 1 to 20.'],
  per_order: [v => whole(v, 1, 100) ? v : undefined, 'Use a whole number from 1 to 100.'],
  tax: [v => typeof v === 'boolean' ? v : undefined, 'Use on or off.'],
  company: [text(100), 'Use up to 100 characters.'],
  address: [text(300, true), 'Use up to 300 characters.'],
  email: [v => v === '' || isEmail(v) ? v : undefined, 'Use a real email address.'],
  order_note: [text(500, true), 'Use up to 500 characters.'],
};

export async function saveSettings(c, input) {
  const fields = {}, good = {};
  for (const [name, value] of Object.entries(input)) {
    const rule = Object.hasOwn(CHECK, name) && CHECK[name];
    const v = rule ? rule[0](value) : undefined;
    if (v === undefined) fields[name] = rule ? rule[1] : 'There is no such setting.'; else good[name] = v;
  }
  const next = { ...await settings(c), ...good };
  if (!Object.keys(fields).length && next.mode === 'drop' && !next.drop_date) fields.drop_date = 'Choose the day of the drop first.';
  // Shoppers must be able to see who they are buying from.
  const missing = next.mode === 'soon' ? [] : ['company', 'address', 'email'].filter(k => !next[k]);
  if (missing.length && 'mode' in good) fields.mode = 'Add your company name, street address and email first. Shoppers must see them before they pay.';
  else for (const k of missing) if (k in good) fields[k] = 'The shop needs this for as long as it is open.';
  const bad = Object.keys(fields);
  if (bad.length) refuse(400, 'settings', fields[bad[0]], { fields });
  if (Object.keys(good).length) await c.db.batch([
    ...Object.entries(good).map(([name, v]) => c.sql('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value', name, JSON.stringify(v))),
    note(c, '', 'settings', good),
  ]);
  return next;
}
