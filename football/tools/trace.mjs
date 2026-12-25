// Prints one play as numbers: who is where (yards across, yards downfield), who blocks whom, what happens.
//   node tools/trace.mjs izr c3sky [seed] [--every 0.2] [--who RB,DT1] [--flip]
import { scenario, runPlay } from '../src/football/scenario.js';
import { YD } from '../src/core/units.js';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, sim = scenario({ seed: +(a[2] || 1), off: a[0], def: a[1], spot: 40, flip: a.includes('--flip') });
const every = +opt('every', 0.2), who = opt('who', '').split(',').filter(Boolean), ev = []; let next = 0;
const show = (s) => { const P = (e) => { const q = s.toPlay(e.p.x, e.p.z, {}); return `${e.slot}${e.engaged ? '=' + (e.engaged.lead ? '+' : '') + (e.engaged.o === e ? e.engaged.d : e.engaged.o).slot : ''}${e.state === 'up' ? '' : '(' + e.state + ')'}${e.hasBall ? '*' : ''} ${(q.u / YD).toFixed(1)},${(q.d / YD).toFixed(1)}`; }; const L = (l) => l.filter((e) => !who.length || who.includes(e.slot)).map(P).join('  '); console.log(s.play.t.toFixed(2), 'O', L(s.offense())); console.log('     D', L(s.defense())); };
show(sim);
const r = runPlay(sim, { events: ev, each: (s) => { if (s.play.t >= next) { next += every; show(s); } while (ev.length) { const e = ev.shift(); if (!['bounce'].includes(e.type)) console.log('   >>', e.at.toFixed(2), e.type, Object.entries(e).filter(([k]) => !['type', 't', 'at', 'x', 'y', 'z'].includes(k)).map(([k, v]) => k + '=' + (['a', 'b', 'by', 'on', 'from', 'to', 'forced'].includes(k) && v >= 0 ? s.players[v]?.slot : typeof v === 'number' ? v.toFixed(1) : v)).join(' ')); } } });
show(sim); console.log('RESULT', r.why, r.yards.toFixed(1));
