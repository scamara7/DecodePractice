// Compares what the booth says with what happened: yards, first downs, downs, scores, turnovers. Prints every sentence that does
// not fit, and how many different patterns were used.   node tools/audio/talkcheck.mjs [first seed] [games] [quarter seconds]
import { Sim } from '../../src/sim/sim.js';
import { TEAMS } from '../../src/football/teams.js';
import { Booth } from '../../src/audio/booth.js';
const T = Array.isArray(TEAMS) ? TEAMS : Object.values(TEAMS), first = +(process.argv[2] || 1), games = +(process.argv[3] || 4), len = +(process.argv[4] || 300), b = new Booth(first), W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']; let n = 0, bad = 0, plays = 0, gone = 0, scored = 0;
for (let k = 0; k < games; k++) {
  const h = (first + k) % T.length, sim = new Sim({ seed: first + k, home: T[h].id, away: T[(h + 1 + (k % 3)) % T.length].id, settings: { fast: true, quarterLen: len, auto: true } }); let ph = '', sure = false;
  while (sim.game.phase !== 'final') {
    ph = sim.game.phase; sim.step(); const ev = sim.takeEvents(); b.tick(sim, ev); b.clock(1 / 60); const g = sim.game, r = g.result;
    if (ph !== 'live' && g.phase === 'live') { plays++; sure = false; }
    if (g.phase === 'live') { for (let q; (q = b.next(0)); ) { n++; if (/all alone|grass ahead|in front of|behind him|is chasing/.test(q.text)) sure = true; } continue; }
    if (ph === 'live' && sure) { gone++; if (r?.why === 'touchdown') scored++; else console.log(k + first, 'had nobody in front of him, stopped after', r?.yards, r?.why, sim.play.off?.name, r?.by >= 0 ? sim.players[r.by].pos + ' ' + sim.players[r.by].rt.speed : '', 'own', b.watch.snap?.own.toFixed(0)); }
    for (const q of b.queue.splice(0)) {
      n++; if (q.who !== 'A' || q.pri !== 2 || !r || !b.watch.snap) continue; const s = b.watch.snap, t = q.text, y = Math.round(r.yards), up = g.up, no = (m) => { bad++; console.log(`seed ${k + first}, ${s.down} & ${s.toGo}, ${r.why} ${r.yards.toFixed(1)}: "${t}" (${m})`); }, scr = !s.special && r.why !== 'penalty' && !(r.kick && r.kick.tone === 'flag');
      if (scr && !s.trying) {
        if (/first down|moves? the (chains|sticks)|chains move/i.test(t) && !r.first && !/short|ran it|needed/.test(t)) no('no first down'); if (/fourth down/i.test(t) && !(up && up.down === 4) && s.down !== 4) no('not fourth down'); if (/touchdown|scores|has six/i.test(t) !== (r.why === 'touchdown') && !/takes the points/.test(t) && r.why !== 'touchdown') no('no touchdown');
        if (/intercept|picked off/i.test(t) && !r.turnover) no('no turnover'); const m = t.match(/(?:for|gets|has|got|gain of|loses|loss of|with) (zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\b(?! (?:sacks|tackles|catches|drops|on the board|more|all|time))/); if (m && !/Thrown for/.test(t)) { const v = W.includes(m[1]) ? W.indexOf(m[1]) : +m[1]; if (v !== Math.abs(y) && v !== s.toGo && !/needed/.test(t)) no(`says ${v}, was ${y}`); }
        const d = t.match(/(First|Second|Third|Fourth) and (\w+)/); if (d && up && up.next === 'scrimmage' && !/needed|Third and .* (picked|and )|go for/.test(t)) { const D = ['first', 'second', 'third', 'fourth'].indexOf(d[1].toLowerCase()) + 1; if (D !== up.down && D !== s.down) no(`next is ${up.down}`); }
      }
      const sc = t.match(/([A-Z][a-z. ]+?) (\d+), ([A-Z][a-z. ]+?) (\d+)\.?$/); if (sc && !(g.score.includes(+sc[2]) && g.score.includes(+sc[4]))) no(`score is ${g.score}`);
    }
  }
}
console.log(`${games} games, ${plays} plays, ${n} sentences, ${bad} that do not fit, ${b.said.size} patterns, ${gone} men with nobody in front of them, ${scored} scored`);
