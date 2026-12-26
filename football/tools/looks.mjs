// A walk through the real page the way a person would: OUT=folder node tools/looks.mjs 390x844 name [dpr] [tier] [what,what]
import { open } from './shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';
const OUT = process.env.OUT || `${os.tmpdir()}/pad-level`; // pictures land in $OUT/<name>/, which is emptied first
const size = process.argv[2] || '390x844', out = `${OUT}/${process.argv[3] || size}`, dpr = +(process.argv[4] || 2), tier = process.argv[5] || 'high', want = (process.argv[6] || 'title,teams,match,season,school,practice,settings,game').split(',');
fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) fs.unlinkSync(`${out}/${f}`);
const [w] = size.split('x').map(Number), t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: w < 1000, dpr, timeout: 90000 });
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x))); let n = 0;
const ev = (src) => tab.evaluate(async (s) => { const v = await (0, eval)(`(async()=>{ return (${s}) })()`); try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return String(v); } }, src);
const shot = async (name) => { await ev('PL.app.render(1/60)'); await tab.screenshot({ path: `${out}/${String(n++).padStart(2, '0')}-${name}.png` }); say('shot', name); };
const adv = (s) => ev(`(()=>{const a=PL.app;for(let i=0;i<${Math.round(s * 60)};i++)a.update(1/60);return 1})()`);
const run = (s) => ev(`(()=>{const a=PL.app;for(let k=0;k<${Math.round(s * 12)};k++){for(let i=0;i<5;i++)a.update(1/60);a.render(5/60);}return 1})()`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 }); say('ready');
  await ev(`PL.app.manual = true, PL.app.setSetting('tier','${tier}')`); await run(1);
  await tab.mouse.click(w / 2, 60); await wait(400); await run(0.6);
  if (want.includes('title')) await shot('title');
  const go = async (id, name = id) => { if (!want.includes(name)) return false; const ok = await ev(`(()=>{const b=document.querySelector('[data-go="${id}"]');if(!b)return 0;b.click();return 1})()`); await wait(700); await run(0.8); await shot(name); if (!ok) say('no button', id); return true; };
  const back = async () => { await ev(`(PL.app.ui||PL.app.hud)?.screens?.show?.('title'),1`); await wait(500); await run(0.3); };
  if (await go('teams')) await back(); if (await go('season')) await back(); if (await go('school')) await back(); if (await go('practice')) await back(); if (await go('settings')) await back();
  say(await ev('Object.keys(PL.app).join(" ")'));
} catch (e) { say('FAILED', e.message.slice(0, 500)); }
console.log('errors', errors.length, errors.slice(0, 8)); await close(); process.exit(0);
