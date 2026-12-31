// A walk through the real page the way a person would: OUT=folder node tools/looks.mjs 390x844 name [dpr] [tier] [what,what]
import { open } from './shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';
const OUT = process.env.OUT || `${os.tmpdir()}/pad-level`; // pictures land in $OUT/<name>/, which is emptied first
const size = process.argv[2] || '390x844', out = `${OUT}/${process.argv[3] || size}`, [w, h] = size.split('x').map(Number), phone = Math.min(w, h) < 500, dpr = +(process.argv[4] || (phone ? 2 : 1)), tier = process.argv[5] || (phone ? 'low' : 'medium'), want = (process.argv[6] || 'title,teams,daily,moments,card,season,league,school,practice,films,settings').split(',');
fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) fs.unlinkSync(`${out}/${f}`);
const t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: phone, dpr, timeout: 90000 });
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x))); let n = 0;
const ev = (src) => tab.evaluate(async (s) => { const v = await (0, eval)(`(async()=>{ return (${s}) })()`); try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return String(v); } }, src);
const shot = async (name) => { await ev('PL.app.render(1/60)'); await tab.screenshot({ path: `${out}/${String(n++).padStart(2, '0')}-${name}.png` }); say('shot', name); };
const run = (s) => ev(`(()=>{const a=PL.app;for(let k=0;k<${Math.round(s * 12)};k++){for(let i=0;i<5;i++)a.update(1/60);a.render(5/60);}return 1})()`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 }); say('ready');
  await ev(`PL.app.manual = true, PL.app.setSetting('tier','${tier}')`); await run(1);
  await tab.mouse.click(w / 2, 60); await wait(400); await run(0.6);
  if (want.includes('title')) await shot('title');
  // a button on the title where there is one, else the page itself
  for (const id of want.filter((x) => x !== 'title')) { await ev(`(()=>{const b=document.querySelector('.title [data-go="${id}"]');if(b)b.click();else PL.app.ui.show('${id}');return 1})()`); await wait(700); await run(0.8); await shot(id); await ev(`(PL.app.ui.show('title'),1)`); await wait(500); await run(0.3); }
} catch (e) { say('FAILED', e.message.slice(0, 500)); }
console.log('errors', errors.length, errors.slice(0, 8)); await close(); process.exit(0);
