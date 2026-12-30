// Nothing may ever cover anything else. Plays games in the real page with the player of tools/bot.js and reports every piece
// of the interface that stood on another one, on a man who matters or outside the safe part of the glass; how long tips stay,
// captions that outlive their play, how tall the men are, and how long one waits between plays.
//   node tools/places.mjs [390x844,844x390,848x988] [seconds of game time per size] [seed]   (a window on a desk has no thumbs)       THINK=0.3 plays like somebody in a hurry       OUT=folder keeps a picture of every first offence
import { open } from './shoot.mjs';
import fs from 'node:fs';
const A = process.argv, sizes = (A[2] || '390x844,844x390').split(','), seconds = +(A[3] || 120), seed = +(A[4] || 7), OUT = process.env.OUT || '', budget = +(process.env.BUDGET || 85) * 1000;
/** What a phone of this size keeps for itself: the notch, the round corners, the line to swipe home on. */
export const INSETS = { '390x844': [47, 0, 34, 0], '844x390': [0, 47, 21, 47], '430x932': [59, 0, 34, 0], '932x430': [0, 59, 21, 59], '375x667': [20, 0, 0, 0], '667x375': [0, 0, 0, 0], '390x664': [0, 0, 0, 0], '844x340': [0, 47, 0, 47] };
export const insetCSS = ([t, r, b, l]) => `.ui { --st: ${t}px !important; --sr: ${r}px !important; --sb: ${b}px !important; --sl: ${l}px !important; }`;

for (const size of sizes) {
  const t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: Math.min(...size.split('x')) < 600, dpr: 1, timeout: 90000, init: `addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(insetCSS(INSETS[size] || [0, 0, 0, 0]))}; document.head.append(s); }); localStorage.setItem('padlevel.settings', '{"tier":"low"}');` });
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 });
  await tab.evaluate(async ({ seed, think }) => {
    const { createBot } = await import('./tools/bot.js'); const a = window.PL.app; a.manual = true; a.bus.emit('startGame', { home: 'POR', away: 'ORL', userTeam: 0, time: 'night', weather: 'clear', minutes: 2, difficulty: 'pro', sim: { seed } }); await a.building; await new Promise((r) => setTimeout(r, 60));
    await new Promise((r) => setTimeout(r, 500)); window.BOT = createBot({ seed, think });
  }, { seed, think: +(process.env.THINK || 1) });
  let left = seconds, shots = 0, last = [];
  while (left > 0 && Date.now() - t0 < budget) {
    const r = await tab.evaluate((s) => { const t = window.BOT.clock.now, news = window.BOT.run(s); return { news, used: window.BOT.clock.now - t }; }, Math.min(left, 20)); left -= r.used; last = r.news;
    if (r.news.length && OUT && r.news[0] !== 'final') { fs.mkdirSync(OUT, { recursive: true }); await tab.evaluate(() => { window.BOT.paint(); }); await tab.screenshot({ path: `${OUT}/${size}-${String(shots++).padStart(2, '0')}-${r.news.join('+').replace(/[^\w+-]/g, '_').slice(0, 70)}.png` }); }
    if (r.news[0] === 'final') break;
  }
  const R = await tab.evaluate(() => window.BOT.report()), pct = (a, b) => `${(100 * a / Math.max(1, b)).toFixed(1)}%`, mean = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-');
  console.log(`\n== ${size}  ${R.seconds.toFixed(0)} s of game, ${R.plays} plays, ${((Date.now() - t0) / 1000).toFixed(0)} s of ours, ${last[0] === 'final' ? 'to the final whistle' : 'cut'}, page errors ${errors.length}${errors.length ? ` ${errors[0].slice(0, 200)}` : ''}`);
  console.log(`something wrong in ${pct(R.bad, R.samples)} of the samples; ${Object.values(R.pairs).reduce((a, b) => a + b, 0)} overlaps in ${Object.keys(R.pairs).length} kinds`);
  const list = (x, n = 12) => Object.entries(x).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `   ${String(v).padStart(4)}  ${k}`).join('\n');
  for (const [t, k] of [['on each other', 'pairs'], ['outside the safe area', 'out'], ['text cut off', 'cut'], ['covers a man', 'over'], ['touches that hit something else', 'blocked']]) if (Object.keys(R[k]).length) console.log(` ${t}\n${list(R[k])}`);
  console.log(` tips: ${R.tipS.toFixed(0)} s in all, ${pct(R.liveTipS, R.liveS)} of live time, on ${R.tipPlays} of ${R.plays} plays\n${list(R.tips, 8)}`);
  console.log(` captions: ${R.says} lines, ${R.carried} stood on into the next play (${R.carriedS.toFixed(1)} s)`);
  console.log(` whistle to card ${mean(R.cards)} s, whistle to the next ball ${mean(R.waits)} s, ${(R.taps / Math.max(1, R.plays)).toFixed(1)} touches a play`);
  if (process.env.MEN) for (const [k, v] of Object.entries(R.men).sort()) console.log(`   ${k.padEnd(18)} ${Object.entries(v).map(([w, q]) => `${w} ${(q.h / Math.max(1, q.n - q.off)).toFixed(0)}px${q.off ? ` off ${pct(q.off, q.n)}` : ''}${q.edge ? ` edge ${pct(q.edge, q.n)}` : ''}${q.hid ? ` hidden ${pct(q.hid, q.n)}` : ''} (${q.n})`).join('   ')}`);
  if (process.env.JSON) fs.writeFileSync(process.env.JSON.replace('%', size), JSON.stringify(R, null, 1));
  await close();
}
process.exit(0);
