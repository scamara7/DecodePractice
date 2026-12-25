// The eight teams: every uniform is complete and readable, and two teams on the field can always be told apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS } from '../src/football/teams.js';
import { KITS, contrast, clash, pickKits, lab } from '../src/football/uniforms.js';
import { scouting } from '../src/football/scouting.js';

const hex = /^#[0-9A-Fa-f]{6}$/;
test('every team has three complete uniforms with numbers that can be read', () => {
  const names = new Set();
  for (const t of TEAMS) for (const k of KITS) {
    const u = t.uniforms[k], j = u.jersey, who = `${t.id} ${k}`; assert.ok(u.name && !names.has(u.name), `${who} needs a name of its own`); names.add(u.name);
    for (const c of [u.helmet.shell, u.helmet.mask, ...u.helmet.stripes.map((s) => s.color ?? s[0] ?? s.c), j.base, j.number, j.outline, j.collar, ...j.sleeve, u.pants.base, ...u.pants.stripe, u.socks.base, ...u.socks.bands, u.shoes, u.gloves, u.under]) assert.match(c, hex, who);
    assert.ok(j.sleeve.length <= 3 && u.pants.stripe.length <= 3 && u.socks.bands.length <= 2, who);
    assert.ok(Math.abs(lab(j.number)[0] - lab(j.base)[0]) > 28 || contrast({ ...u, jersey: { base: j.number } }, u) > 28, `${who}: the number is lost on the jersey`);
  }
});
test('whatever is picked, the last wish stands and the two teams look different', () => {
  for (const h of TEAMS) for (const a of TEAMS) {
    if (h === a) continue;
    assert.equal(pickKits(h, a)[0], 'home', `${h.id} wears its home uniform at home`);
    for (const x of KITS) for (const y of KITS) for (const last of [0, 1]) { const k = pickKits(h, a, [x, y], last); assert.equal(k[last], [x, y][last]); assert.ok(!clash(h, k[0], a, k[1]), `${h.id} ${k[0]} and ${a.id} ${k[1]}`); }
  }
});
test('every team has three names to watch and two lines about it', () => {
  for (const t of TEAMS) { const s = scouting(t); assert.equal(s.men.length, 3); assert.equal(s.men[0].pos, 'QB'); assert.ok(s.men.every((m) => m.rating > 50 && m.rating <= 99)); assert.equal(s.lines.length, 2); assert.ok(s.lines.join(' ').length < 170, s.lines.join(' ')); }
});
