// The game as a person sees it, at real phone sharpness. OUT=folder node tools/gamelook.mjs 390x844 name [dpr] [tier] [seconds] [play,play] [home,away] [weather] [time]
import { open } from './shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';
const OUT = process.env.OUT || `${os.tmpdir()}/pad-level`; // pictures land in $OUT/<name>/, which is emptied first
const A = process.argv, size = A[2] || '390x844', out = `${OUT}/${A[3] || size}`, dpr = +(A[4] || 2), tier = A[5] || 'high', limit = +(A[6] || 95) * 1000, plays = (A[7] || 'flood,izr,mesh,verts').split(','), [home, away] = (A[8] || 'POR,ORL').split(','), weather = A[9] || 'clear', time = A[10] || 'night';
fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) fs.unlinkSync(`${out}/${f}`);
const [w] = size.split('x').map(Number), t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: w < 1000, dpr, timeout: 90000 });
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x))); let n = 0;
const ev = (src) => tab.evaluate(async (s) => { const v = await (0, eval)(`(async()=>{ return (${s}) })()`); try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return String(v); } }, src);
const shot = async (name) => { await ev('(PL.app.render(1/60),1)'); await tab.screenshot({ path: `${out}/${String(n++).padStart(2, '0')}-${name}.png` }); say('shot', name); };
// every frame runs in full (camera, captions, crowd) but only the pictures that are kept are painted
const adv = (s) => ev(`(()=>{const a=PL.app,p=a.post,r=p.render,R=a.renderer,q=R.render;p.render=()=>{};R.render=()=>{};try{for(let i=0;i<${Math.round(s * 60)};i++){a.update(1/60);a.render(1/60);}}finally{p.render=r;R.render=q;}return 1})()`);
const act = (name) => ev(`(PL.app.__acts=(PL.app.__acts||[]).concat(['${name}']),1)`);
const state = () => ev(`(()=>{const a=PL.app,s=PL.sim,g=s.game,m=a.hud?.m||{};return {ph:g.phase,pt:+g.phaseT.toFixed(1),t:+s.play.t.toFixed(1),q:g.quarter,sc:g.score.join('-'),dn:g.down,off:g.possession,sp:s.play.special?.kind||'',mode:m.mode||'',choice:g.choice?g.choice.options.map(o=>o.id).join('/'):'',rep:!!a.replay,air:s.ball.state,scene:a.show?.scene?.name||(a.show?.scene?1:0)}})()`);
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 60000 });
  await ev(`PL.app.manual = true, PL.app.setSetting('tier','${tier}')`);
  await ev(`(()=>{const a=PL.app,p0=a.input.poll.bind(a.input);a.input.poll=(m)=>{const c=p0(m);if(a.__acts&&a.__acts.length)c.actions.push(...a.__acts.splice(0));return c;};return 1})()`);
  await ev(`PL.app.bus.emit('startGame',{home:'${home}',away:'${away}',userTeam:0,time:'${time}',weather:'${weather}',minutes:4,difficulty:'pro'})`); await ev('PL.app.building.then(()=>new Promise(r=>setTimeout(r,60)))');
  // straight to the first scrimmage play: the opening and the kickoff are looked at elsewhere
  let k = 0, seen = {}; const skip = new Set((A[11] || 'choice,kick,return,defcall').split(',')); const once = async (tag, max = 1) => { if (skip.has(tag)) return; seen[tag] = (seen[tag] || 0) + 1; if (seen[tag] <= max) await shot(tag); };
  while (Date.now() - t0 < limit) {
    const s = await state();
    if (s.scene && !['playcall','coin','final'].includes(s.ph)) { await ev("(PL.app.bus.emit('next',{}),1)"); await adv(0.1); continue; }
    if (s.choice) { await once('choice'); await ev(`PL.app.bus.emit('choose',{id:'${s.choice.split('/')[0]}'})`); await adv(0.2); continue; }
    if (s.mode === 'kick') { await once('kick'); await act('kick'); await adv(0.45); continue; }
    if (s.sp && s.ph !== 'dead') { await adv(s.ph === 'live' ? 0.6 : 0.5); if (s.ph === 'live') await once('return', 1); continue; }
    if (s.ph === 'playcall') { if (s.off === 0) { await once('playcall', 1); const id = plays[k++ % plays.length]; await ev(`PL.app.bus.emit('callPlay',{id:'${id}',flip:false})`); } else { await once('defcall', 1); await ev(`PL.app.bus.emit('callPlay',{id:'${['c3sky', 'c1', 'c4'][k++ % 3]}'})`); } await adv(0.5); continue; }
    if (s.ph === 'presnap') { await adv(1.1); await once(s.off === 0 ? 'presnap-off' : 'presnap-def', 1); if (s.off === 0) await act('snap'); await adv(0.35); continue; }
    if (s.ph === 'live') { const tag = s.mode === 'pass' ? 'pass' : s.air === 'air' ? 'ball-in-air' : s.off === 0 ? `run-${s.mode}` : `defense`; if (s.t > 0.8) await once(tag, 2); if (s.mode === 'pass' && s.t > 2.0) { await act('chargeStart'); await adv(0.3); await act('chargeEnd'); await adv(0.45); } else await adv(0.45); continue; }
    if (s.rep) { await once('replay', 3); await adv(0.9); continue; }
    if (s.ph === 'dead') { await once('after', 2); if (s.pt > 5) await ev("PL.app.bus.emit('next',{})"); await adv(0.5); continue; }
    await adv(0.5);
  }
  say(seen);
} catch (e) { say('FAILED', e.message.slice(0, 500)); }
console.log('errors', errors.length, errors.slice(0, 8)); await close(); process.exit(0);
