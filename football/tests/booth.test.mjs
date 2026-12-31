import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim/sim.js';
import { Booth } from '../src/audio/booth.js';
import { SHOUT, CALLS, REASONS, MARKS } from '../src/audio/booth/aloud.js';
import { lines } from '../src/audio/caption.js';

const play = (seed, booth, len = 240) => {
  const sim = new Sim({ seed, settings: { fast: true, quarterLen: len, auto: true } }), said = []; let i = 0, hash = 0;
  while (sim.game.phase !== 'final' && i++ < 6e5) { sim.step(); const ev = sim.takeEvents(); hash = (hash * 31 + Math.round(sim.ball.p.x * 1000) + Math.round(sim.ball.p.z * 1000)) | 0; if (booth) { booth.tick(sim, ev); booth.clock(1 / 60); if (sim.game.phase !== 'live') for (const q of booth.queue.splice(0)) said.push(q); else for (let q; (q = booth.next(0)); ) said.push({ ...q, live: true }); } }
  return { sim, said, hash };
};
test('the booth talks about whole games without a broken sentence, a lie about the score, or the same words over and over', () => {
  const b = new Booth(5), all = []; for (const seed of [31, 32, 33]) { const { sim, said } = play(seed, b); const S = sim.game.score, last = said.filter((q) => q.who === 'A').pop().text; assert.ok(S[0] === S[1] || last.includes(String(Math.max(...S))), `the final score is in the last call: ${last}`); all.push(...said); }
  for (const q of all) { assert.ok(!/undefined|NaN|null|\[object|  | \.|\.\./.test(q.text), q.text); assert.ok(/^[A-Z0-9]/.test(q.text) && /[.!]$/.test(q.text), q.text); assert.ok(q.text.length < 150, q.text); if (q.live) assert.ok(q.text.length < 46, `short while the ball is live: ${q.text}`); }
  const many = new Map(); for (const q of all) many.set(q.text, (many.get(q.text) || 0) + 1); assert.ok(many.size > all.length * 0.86, `${many.size} different of ${all.length}`);
  assert.ok(b.said.size >= 260, `${b.said.size} patterns heard in three games`);
});
test('listening changes nothing in the game', () => assert.equal(play(41, new Booth(1), 60).hash, play(41, null, 60).hash));
test('captions fit the line', () => { for (const t of ['One on one with Kowalczyk, and Middlebrook won it.', 'That is nine catches with Middlebrook on him. I would keep going there until somebody stops it.']) for (const l of lines(t, 39)) assert.ok(l.length <= 43, l); });

// ---- the recorded men -----------------------------------------------------------------------------------------------------
const CLIPS = new Map(Object.values(JSON.parse(readFileSync(new URL('../assets/audio/voice.json', import.meta.url), 'utf8'))).flatMap((f) => Object.entries(f).map(([k, c]) => [k, c[3]])));
test('everything he may shout is recorded', () => { for (const [k, [, lines]] of Object.entries(SHOUT)) for (const l of lines) assert.ok(CLIPS.has(l), `${k}: ${l}`); for (const [, lines] of MARKS) for (const l of lines) assert.ok(CLIPS.has(l), l); for (const [, , lines] of REASONS) assert.ok(lines.some((l) => CLIPS.has(l)), lines.join(' | ')); assert.ok(CALLS.length > 20); });
test('the recorded men say what is true, at once, nothing twice, and nothing over the snap', () => {
  const b = new Booth(3), NTH = ['', 'First', 'Second', 'Third', 'Fourth'], N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']; b.speak({ seconds: (c) => CLIPS.get(c) || 0 }); let lines = 0, plays = 0, names = 0; const late = [], wait = [], big = []; let shout = 0;
  for (const seed of [51, 52, 55]) {
    const sim = new Sim({ seed, home: seed % 2 ? 'POR' : 'MEM', away: 'SLC', settings: { quarterLen: 75, auto: true } }), g = sim.game, heard = new Map(); let phase = '', now = null, until = 0, t = 0, td = null, lost = -1, got = -1, picked = false;
    while ((g.phase !== 'final' || b.queue.length || now) && t < 4000) {
      const down = g.down; sim.step(); const ev = sim.takeEvents(); for (const e of ev) { if (e.type === 'snap') picked = false; if (e.type === 'intercept') picked = true; if (e.type === 'fumble' || e.type === 'muff') lost = sim.players[e.by].team; if (e.type === 'recover') got = sim.players[e.by].team; if (e.type === 'touchdown') td = { e, s: [...g.score] }; if (/^(touchdown|intercept|sack|fumble|blocked|safety)$/.test(e.type)) big.push({ type: e.type, seed, at: t, said: '' }); } b.tick(sim, ev); b.clock(1 / 60); t += 1 / 60; if (phase !== 'live' && g.phase === 'live') { plays++; if (now && now.pri < 3) now = null; assert.ok(!b.queue.some((q) => q.pri < 3), 'nothing of the last play waits when the ball is snapped'); } phase = g.phase;
      if (now && t > until) now = null; b.busy = now ? now.pri : 0; const it = b.next(b.busy); if (!it) continue; lines++; now = it; until = t + it.clips.reduce((a, c) => a + CLIPS.get(c) + 0.15, 0); if (it.pri > 3) { if (it.pri > 3.1) wait.push(b.t - it.at); /* (a flag is told behind the sack, not over it) */ late.push(b.t - Math.max(it.at, shout)); shout = b.t + until - t; /* one shout waits for the end of the one before it, and for nothing else */ } if (it.pri > 3.5) for (const x of big) if (x.seed === seed && t - x.at < 0.4) x.said ||= it.text; const r = g.result, T = sim.teams;
      for (const c of it.clips) {
        assert.ok(CLIPS.has(c), `recorded: ${c}`); const again = (heard.get(c) || 0) + 1; heard.set(c, again); let m; if (/^[A-Z][\w'-]+[.!]$/.test(c) && !/^(Incomplete|Overthrown|Complete|Touchback|Touchdown|Flattened|Unbelievable|Intercepted)/.test(c)) { names++; assert.ok(sim.players.some((p) => p.last === c.slice(0, -1)), `${c} plays here`); continue; }
        if (again > 1) assert.match(c, /^((First|Second|Third|Fourth) and|A (gain|loss) of|.* takes over|(He's at the|To the|The) (five|ten|twenty|thirty|forty)|Touchback|Fair catch)/, `twice in a game: ${c}`);
        if ((m = c.match(/^A (gain|loss) of (\w+)/))) assert.equal(N[Math.abs(Math.round(r.yards))], m[2], `${c} ${r.yards}`); if (/first down/i.test(c) && it.pri < 3) assert.ok(r.first || r.why === 'touchdown', c); if (/ncomplete/.test(c)) assert.equal(r.why, 'incomplete', c);
        if ((m = c.match(/^Touchdown, (.*)!$/))) assert.ok([T[td.e.team].city, T[td.e.team].nick].includes(m[1]), c); if (/ties the game/.test(c)) assert.equal(td.s[td.e.team] + 6, td.s[1 - td.e.team]); if (/take the lead/.test(c)) assert.ok(td.s[td.e.team] + 6 > td.s[1 - td.e.team] && td.s[td.e.team] <= td.s[1 - td.e.team]); if (/win it/.test(c)) assert.notEqual(g.score[0], g.score[1]);
        if (/got it! Turnover|defense has it/.test(c)) assert.notEqual(got, lost, c); if (/Pick six/.test(c)) assert.ok(picked, c);
        if ((m = c.match(/^(First|Second|Third|Fourth) and (\w+)\.$/)) && g.phase === 'presnap') assert.equal(NTH[g.down], m[1], c);
      }
    }
  }
  const missed = big.filter((x) => !x.said); assert.ok(big.length > 8 && missed.length <= big.length * 0.1, `called out within 0.4 s: ${big.length - missed.length} of ${big.length}, not: ${missed.map((x) => x.type)}`);
  for (const [l, part, most] of [[late, 0.97, 0.1], [wait, 0.85, 0.1], [wait, 0.99, 2]]) { l.sort((a, c) => a - c); const x = l[Math.floor(l.length * part)]; assert.ok(x < most, `a call comes ${x} s late`); } assert.ok(lines > plays * 1.3, `${lines} lines in ${plays} plays`); assert.ok(names > 6, `${names} names`);
});
