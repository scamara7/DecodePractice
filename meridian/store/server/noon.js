// Wall-clock time in any zone, using nothing but Intl.

export function safeZone(zone) {
  // Names only: a bare offset such as "+23:00" would let someone invent a zone that opens early.
  if (typeof zone !== 'string' || zone.length > 64 || !/^[A-Za-z]/.test(zone)) return 'UTC';
  try { return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone && zone; } catch { return 'UTC'; }
}

function parts(ms, zone) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  return Object.fromEntries(f.formatToParts(ms).map(p => [p.type, +p.value]));
}

function offset(ms, zone) {
  const p = parts(ms, zone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** The moment a clock in `zone` shows `hour`:00 on `date` ('2027-03-20'). */
export function wall(date, hour, zone) {
  const want = Date.parse(date + 'T00:00:00Z') + hour * 3600000;
  let t = want;
  // The first guess can sit on the other side of a daylight-saving change; repeating settles it.
  for (let i = 0; i < 3; i++) t = want - offset(t, zone);
  return t;
}
export const noon = (date, zone) => wall(date, 12, zone);

/** The first noon a country has on `date`, in its easternmost zone. The last answer is kept: asking about thirty zones takes a while. */
let kept = { key: '', at: 0 };
export function firstNoon(date, country) {
  const key = date + country, about = Date.parse(date + 'T12:00:00Z');
  if (kept.key !== key) {
    let zones = [];
    try { const l = new Intl.Locale('und-' + country); zones = (l.getTimeZones ? l.getTimeZones() : l.timeZones) || []; } catch { /* no such list here */ }
    const [east = 'America/New_York'] = zones.map(z => [z, offset(about, z)]).sort((a, b) => b[1] - a[1]).map(z => z[0]);
    kept = { key, at: noon(date, east) };
  }
  return kept.at;
}

/** Today's date in a zone, `back` days ago. */
export function day(ms, zone, back = 0) {
  const p = parts(ms, zone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day - back)).toISOString().slice(0, 10);
}

export const realDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
