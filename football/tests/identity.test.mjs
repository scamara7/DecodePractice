// The eight teams: every uniform is complete and readable, and two teams on the field can always be told apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS } from '../src/football/teams.js';
import { KITS, contrast, clash, pickKits, lab } from '../src/football/uniforms.js';
import fs from 'node:fs';
import { SOUNDS, SECTIONS, THANKS } from '../src/ui/credits.js';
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
test('the credits page names everybody docs/credits asks for', () => {
  const read = (f) => fs.readFileSync(new URL(`../docs/credits/${f}.md`, import.meta.url), 'utf8'), audio = read('audio'), all = JSON.stringify(SECTIONS), [by, free] = audio.split('## CC0');
  const need = [...by.matchAll(/^\* "(.*)" by (.*?), https:\/\/freesound\.org\/s\/(\d+)\/ \(CC BY ([\d.]+)\)/gm)]; assert.ok(need.length >= 18); assert.equal(SOUNDS.length, need.length);
  for (const [, , who, id, v] of need) assert.ok(SOUNDS.some((s) => s[1] === who && s[2] === +id && s[3] === v), `${who} ${id}`);
  for (const [, who] of free.matchAll(/^\* ".*" by (.*?), https/gm)) assert.ok(THANKS.includes(who), who);
  for (const s of ['100STYLE', 'Ian Mason', 'https://www.ianxmason.com/100style/', 'CC BY 4.0', 'Changed: cut to one cycle, retargeted, reshaped.', 'mocap.cs.cmu.edu', 'NSF EIA-0196217', 'MakeHuman', 'mindfront', 'Poly Haven', 'Versilian']) assert.ok(all.includes(s), s);
  for (const [, font] of read('look').matchAll(/fonts\/\w+\.woff2` \| ([\w ]+?)(?:, digits only)? \|/g)) assert.ok(all.includes(font), font);
});
