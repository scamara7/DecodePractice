import { S, TF, on, boot, select, selected, market, result, bookOf } from './feed.js';
import { Paper, quote, levels } from './paper.js';
import * as D from './draw.js';
import * as bots from './bots.js';
import * as lab from './lab.js';
import { usd, cents, ui } from './draw.js';

const $ = id => document.getElementById(id), KEY = 'larp9000', reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cash = x => (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = x => (x >= 0 ? '+' : '') + cash(x), cls = x => x >= 0 ? 'up' : 'dn';
const load = k => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* storage blocked: fine */ } };
const html = (id, s) => { const e = $(id); if (e._h !== s) { e._h = s; e.innerHTML = s; } };
const txt = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };

const o = { side: 'yes', action: 'buy', limit: false };
let paper = new Paper(), sound = false;
const persist = () => { if (S.mode === 'live') save('acct', paper); }; // simulated contracts do not survive a reload
const label = m => m.ticker.includes('15M') ? `BTC ≥ ${usd(m.strike, 2)} in 15 min?` : `BTC ≥ ${usd(Math.round(m.strike))} at ${new Date(m.close).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}?`;
const bidOf = (t, side) => {
  if (S.bookFor === t && S.book) return levels(S.book, side, 'sell')[0]?.[0] ?? 0;
  const m = market(t); return m ? (side === 'yes' ? m.bid : Math.max(0, 1 - m.ask)) : null;
};

/* ---- noise ---- */
let ac;
function beep(seq, type = 'sawtooth', vol = 0.07) { if (!sound) return; ac ||= new AudioContext(); let t = ac.currentTime; for (const [f, d] of seq) { const os = ac.createOscillator(), g = ac.createGain(); os.type = type; os.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); os.connect(g).connect(ac.destination); os.start(t); os.stop(t + d); t += d * 0.8; } }
const horn = () => beep([[466, .16], [466, .16], [466, .16], [466, .6]]), sad = () => beep([[311, .3], [294, .3], [277, .3], [262, .8]], 'triangle', 0.12);

/* ---- emoji physics ---- */
const fx = $('fx'), fc = fx.getContext('2d'); let bits = [];
function rain(e, n = 40, big = 28) { if (!ui.chaos || reduced) return; n *= ui.chaos; for (let i = 0; i < n && bits.length < 260; i++) bits.push({ e: e[i % e.length], x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .5, y: innerHeight * .6, vx: (Math.random() - .5) * 17, vy: -9 - Math.random() * 14, r: Math.random() * 6, s: big * (.6 + Math.random()) }); }
function quake() { if (!ui.chaos || reduced) return; document.body.classList.remove('quake'); void document.body.offsetWidth; document.body.classList.add('quake'); }
let fxDirty = false;
function fly() { if (!bits.length && !fxDirty) return; if (fx.width !== innerWidth || fx.height !== innerHeight) { fx.width = innerWidth; fx.height = innerHeight; } fc.clearRect(0, 0, fx.width, fx.height); bits = bits.filter(b => b.y < innerHeight + 60); for (const b of bits) { b.x += b.vx; b.y += b.vy; b.vy += .5; b.r += .08; fc.save(); fc.translate(b.x, b.y); fc.rotate(b.r); fc.font = b.s + 'px serif'; fc.fillText(b.e, 0, 0); fc.restore(); } fxDirty = bits.length > 0; }

/* ---- orders ---- */
const qty = () => Number($('qty').value.trim()), limit = () => o.limit ? Math.round(Number($('limit').value) * 10) / 1000 : null;
const say = (s, bad) => { txt('msg', s); $('msg').className = bad ? 'dn' : 'up'; };
function party(fills) { for (const f of fills) { if (f.pnl == null) { rain(['💸', '🚀', '💵']); horn(); } else if (f.pnl >= 0) { rain(['🤑', '💎', '🏆', '🍾'], 60, 38); horn(); } else { rain(['💀', '🤡', '📉', '😭'], 60, 38); sad(); } quake(); } if (fills.length) persist(); }
function send() {
  const m = selected(); if (!m) return say('No contract loaded.', true);
  if (S.bookFor !== m.ticker || Date.now() - S.bookAt > 10000) return say('Order book is stale. Wait for the feed.', true);
  const r = paper.place(m, S.book, { side: o.side, action: o.action, qty: qty(), limit: limit() });
  if (r.error) { sad(); return say(r.error, true); }
  if (r.fill) party([r.fill]); persist();
  say([r.fill && `Paper ${o.action === 'buy' ? 'bought' : 'sold'} ${r.fill.qty} ${o.side.toUpperCase()} @ ${cents(r.fill.price)}.`, r.order && `${r.order.qty} resting at ${cents(r.order.limit)}.`, !r.order && r.unfilled && `${r.unfilled} unfilled: book ran out.`].filter(Boolean).join(' ')); slow();
}
async function close(p) {
  const m = market(p.ticker) || p; const n = paper.sellable(p.ticker, p.side); if (n < 1) return 'Shares are tied up in resting orders.';
  try { const r = paper.place(m, p.ticker === S.bookFor && Date.now() - S.bookAt < 10000 ? S.book : await bookOf(p.ticker), { side: p.side, action: 'sell', qty: n }); if (r.fill) party([r.fill]); return r.error; } catch { return 'Could not fetch that order book.'; }
}
let busy = false;
async function panic() { if (busy) return; busy = true; paper.orders = []; let bad = 0; for (const p of Object.values(paper.pos)) if (await close(p)) bad++; persist(); busy = false; say(bad ? `${bad} position(s) could not be sold.` : 'Everything sold. Breathe.', !!bad); slow(); }
async function housekeeping() {
  const now = Date.now();
  for (const t of new Set(paper.orders.map(x => x.ticker))) if (t !== S.bookFor) { try { party(paper.match(t, await bookOf(t))); } catch { /* retry next pass */ } }
  for (const t of new Set(Object.values(paper.pos).filter(p => p.close <= now).map(p => p.ticker))) { try { const r = await result(t); if (r === 'yes' || r === 'no') { const f = paper.settle(t, r); party(f); say(`${t} settled ${r.toUpperCase()}: ${signed(f.reduce((s, x) => s + x.pnl, 0))}`, f.reduce((s, x) => s + x.pnl, 0) < 0); } } catch { /* retry next pass */ } }
}

/* ---- DOM panels ---- */
function press(ids, active) { ids.forEach(i => $(i).setAttribute('aria-pressed', String(i === active))); }
function ticket() {
  const m = selected(); press(['yes', 'no'], o.side); press(['buy', 'sell'], o.action); press(['mkt', 'lmt'], o.limit ? 'lmt' : 'mkt'); $('limwrap').hidden = !o.limit; if (!m) return;
  txt('mname', label(m)); txt('minfo', `${m.ticker} · vol ${Math.round(m.vol).toLocaleString()} · OI ${Math.round(m.oi).toLocaleString()}`);
  const b = S.bookFor === m.ticker ? S.book : null, best = s => levels(b, s, o.action)[0]?.[0]; txt('yp', cents(best('yes'))); txt('np', cents(best('no')));
  const n = qty(), okQty = Number.isInteger(n) && n > 0, q = b && okQty ? quote(b, o.side, o.action, n, limit()) : null, f = D.fair(m), fs = f == null ? null : o.side === 'yes' ? f : 1 - f;
  const rows = [['Fills now', q ? `${q.filled} of ${n}` : '—'], ['Average price', q?.filled ? cents(q.avg) : '—'], ['Fee (est.)', q ? cash(q.fee) : '—'], o.action === 'buy' ? ['Total cost', q ? cash(q.value + q.fee) : '—'] : ['You receive', q ? cash(q.value - q.fee) : '—'], ...(o.action === 'buy' ? [['Profit if right', q?.filled ? signed(q.filled - q.value - q.fee) : '—']] : [['You hold', String(paper.held(m.ticker, o.side))]]), ['Toy model says', cents(fs)]];
  html('preview', rows.map(([a, c]) => `<dt>${a}</dt><dd>${c}</dd>`).join('')); const dead = Date.now() >= m.close; $('send').disabled = dead || !b; txt('send', dead ? 'CONTRACT CLOSED ⚰️' : o.action === 'buy' ? 'SEND IT 🚀' : 'DUMP IT 📉');
}
function book() {
  if (!S.book) { html('ladder', 'waiting for book…'); return; } const a = levels(S.book, 'yes', 'buy').slice(0, 8).reverse(), b = levels(S.book, 'yes', 'sell').slice(0, 8), mx = Math.max(1, ...a.concat(b).map(x => x[1])), row = (c, [p, q]) => `<div class="lv ${c}" style="--w:${(q / mx * 100).toFixed(1)}%"><span>${cents(p)}</span><span>${Math.round(q).toLocaleString()}</span></div>`;
  html('ladder', a.map(x => row('a', x)).join('') + `<div class="mid">YES spread ${a.length && b.length ? cents(a.at(-1)[0] - b[0][0]) : '—'}</div>` + b.map(x => row('b', x)).join(''));
}
function blotter() {
  const P = Object.values(paper.pos), now = Date.now(); let s = P.map(p => { const b = bidOf(p.ticker, p.side), v = b == null ? null : b * p.qty - p.cost; return `<div class="pos"><div>${p.qty} <b class="${p.side === 'yes' ? 'up' : 'dn'}">${p.side.toUpperCase()}</b> ${usd(p.strike)}<br>cost ${cash(p.cost)} · ${now >= p.close ? 'awaiting settlement…' : v == null ? 'no mark' : `<span class="${cls(v)}">${signed(v)}</span>`}</div>${now < p.close ? `<button data-close="${esc(p.ticker + '|' + p.side)}">SELL</button>` : ''}</div>`; }).join('') || '<p>No positions. Coward.</p>';
  s += paper.orders.map(x => `<div class="pos"><div>RESTING: ${x.action} ${x.qty} ${x.side.toUpperCase()} @ ${cents(x.limit)} · ${usd(x.strike)}</div><button data-cancel="${x.id}">CANCEL</button></div>`).join('');
  s += paper.fills.slice(0, 30).map(f => `<div>${new Date(f.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${f.action} ${f.qty} ${f.side.toUpperCase()} @ ${cents(f.price)} ${f.pnl == null ? '' : `<span class="${cls(f.pnl)}">${signed(f.pnl)}</span>`}</div>`).join(''); html('blotter', s);
}
function strikes() {
  if (!S.strikes.length || !S.price) return; let i = S.strikes.findIndex(m => m.strike > S.price); if (i < 0) i = S.strikes.length; const a = Math.max(0, i - 6), list = S.strikes.slice(a, a + 12).reverse(), near = S.strikes[i - 1]?.ticker;
  html('strikes', list.map(m => { const f = D.fair(m), g = f - (m.bid + m.ask) / 2; return `<tr class="${m.ticker === near ? 'at' : ''}"><td><button data-t="${esc(m.ticker)}" aria-pressed="${m.ticker === S.sel}">${usd(Math.round(m.strike))}</button></td><td class="up">${cents(m.bid)}</td><td class="dn">${cents(m.ask)}</td><td>${cents(f)}</td><td class="${cls(g)}">${g >= 0 ? '+' : ''}${(g * 100).toFixed(1)}</td></tr>`; }).join(''));
}
function council() { const v = D.council(); if (!v.length) return; const u = v.filter(x => x[1] > 0).length, d = v.filter(x => x[1] < 0).length; html('council', `<h3>${u > d + 5 ? 'EXTREMELY UP' : u > d ? 'KINDA UP' : d > u + 5 ? 'EXTREMELY DOWN' : d > u ? 'KINDA DOWN' : 'HUNG JURY'}<br>${u} up · ${d} down · ${v.length - u - d} asleep</h3>` + v.map(([n, x]) => `<div class="v"><span>${n}</span><span class="${x > 0 ? 'up' : x < 0 ? 'dn' : ''}">${x > 0 ? '⬆ SEND IT' : x < 0 ? '⬇ GET OUT' : '😴 zzz'}</span></div>`).join('')); }
function tape() { const s = [`₿ ${usd(S.price, 2)}`, ...S.strikes.filter(m => Math.abs(m.strike - S.price) < 1200).map(m => `≥${usd(Math.round(m.strike))} YES ${cents(m.bid)}/${cents(m.ask)}`), ...D.feelings().map(([n, v]) => `${n} ${Math.round(v)}`)].map((x, i) => `<span style="color:hsl(${i * 47 % 360} 100% 65%)">${x}</span>`).join(''); html('tape', s + s); }
let line = 0;
function oracle() {
  const f = Object.fromEntries(D.feelings().map(x => [x[0], Math.round(x[1])])), sh = D.shapes()[0], m = selected(); if (!sh || !m) return;
  const L = [`The candles are ${(sh.r * 100).toFixed(0)}% ${sh.n}. I have seen this before. I was not well.`, `COPE at ${f.COPE}, HOPIUM at ${f.HOPIUM}. The ratio is spiritually significant and financially useless.`, `Strike is ${usd(m.strike, 2)}. Price is ${usd(S.price, 2)}. The difference is ${usd(Math.abs(S.price - m.strike), 2)}, and also your personality.`, `Your brother-in-law is ${f['BROTHER-IN-LAW']}% confident. He sold in 2017 and tells everyone he didn't.`, `The moon is ${f['MOON JUICE']}% lit. So is whoever drew these trendlines.`, `${f['JEET RATE']} trades in the last minute. ${f['JEET RATE']} people who should be at work.`, `Price digits reduce to ${Math.round(f.NUMEROLOGY / 11.1)}. Sell your car. Do not actually sell your car.`]; txt('oracle', L[line++ % L.length]);
}
function slow() { ticket(); book(); blotter(); strikes(); }
function head() {
  const now = Date.now(), m = selected(), age = Math.max(now - S.ok.btc, now - S.ok.kalshi) / 1000, stale = age > 15, el = $('mode'), sim = S.mode === 'sim'; el.className = sim ? '' : stale ? 'stale' : 'live'; txt('mode', sim ? '⚠ SIMULATED PRICES. NOTHING HERE IS A REAL MARKET. ⚠' : !S.ok.btc || !S.ok.kalshi ? 'CONNECTING TO THE CASINO…' : stale ? `FEED IS STALE: ${age.toFixed(0)}s OLD. DO NOT TRUST THESE NUMBERS.` : 'LIVE MARKET DATA · PAPER MONEY'); txt('led', sim ? 'simulated' : S.ok.kalshi ? `feed age ${age.toFixed(0)}s` : 'connecting');
  if (m) { const s = Math.max(0, Math.floor((m.close - now) / 1000)); txt('count', `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`); txt('clockname', m.ticker.includes('15M') ? '15-MIN CONTRACT DIES IN' : 'HOURLY STRIKE DIES IN'); document.querySelector('.clock').classList.toggle('hurry', s < 60); }
  const e = paper.equity(bidOf); ui.pnl = e - paper.start; txt('eq', cash(e)); txt('pnl', signed(ui.pnl)); $('pnl').className = cls(ui.pnl);
}

/* ---- wiring ---- */
const bind = (id, f) => $(id).addEventListener('click', () => { f(); ticket(); });
for (const s of ['yes', 'no']) bind(s, () => o.side = s); for (const a of ['buy', 'sell']) bind(a, () => o.action = a); bind('mkt', () => o.limit = false); bind('lmt', () => o.limit = true); bind('send', send); $('panic').addEventListener('click', panic);
let armed = 0; $('reset').addEventListener('click', () => { if (Date.now() - armed > 4000) { armed = Date.now(); $('reset').textContent = 'REALLY? TAP AGAIN'; setTimeout(() => $('reset').textContent = 'RESET ACCOUNT', 4000); return; } armed = 0; $('reset').textContent = 'RESET ACCOUNT'; paper = new Paper(); ui.equity = []; persist(); say('Fresh $10,000. Same you.'); slow(); });
$('presets').innerHTML = ['1', '10', '69', '100', '420', 'MAX'].map(x => `<button data-q="${x}">${x}</button>`).join('');
$('presets').addEventListener('click', e => { const q = e.target.dataset.q; if (!q) return; let n = q; if (q === 'MAX') { const m = selected(); if (!m || !S.book) return; if (o.action === 'sell') n = paper.sellable(m.ticker, o.side); else { let a = 0, b = 1e6; while (a < b) { const x = Math.ceil((a + b) / 2), z = quote(S.book, o.side, 'buy', x, limit()), cost = z.value + z.fee + (o.limit ? (x - z.filled) * limit() : 0); cost <= paper.cash && (o.limit || z.filled === x) ? a = x : b = x - 1; } n = a; } } $('qty').value = n; prefs(); ticket(); });
for (const i of ['qty', 'limit']) $(i).addEventListener('input', () => { prefs(); ticket(); });
$('strikes').addEventListener('click', e => { const t = e.target.dataset.t; if (t) { select(t === S.sel ? S.m15.ticker : t); slow(); } });
$('blotter').addEventListener('click', async e => { const { close: c, cancel } = e.target.dataset; if (cancel) paper.cancel(Number(cancel)); if (c && paper.pos[c]) { const err = await close(paper.pos[c]); if (err) say(err, true); } persist(); slow(); });
const prefs = () => save('ui', { qty: $('qty').value, limit: $('limit').value, chaos: ui.chaos, off: [...ui.off], tf: ui.tf });
function tfs() { $('tfs').innerHTML = Object.keys(TF).map(t => `<button data-tf="${t}" aria-pressed="${t === ui.tf}">${t}</button>`).join('') + '<button data-z="0.75" aria-label="Zoom in">＋</button><button data-z="1.33" aria-label="Zoom out">－</button>'; }
const setTf = t => { ui.tf = t; tfs(); prefs(); }; $('tfs').addEventListener('click', e => { const { tf, z } = e.target.dataset; if (tf) setTf(tf); if (z) zoom(+z); });
const zoom = f => ui.bars = Math.round(Math.min(280, Math.max(24, ui.bars * f)));
function chips() { $('overlays').innerHTML = D.OVERLAYS.map(x => `<button data-o="${x}" aria-pressed="${!ui.off.has(x)}">${x}</button>`).join(''); }
$('overlays').addEventListener('click', e => { const x = e.target.dataset.o; if (!x) return; ui.off.has(x) ? ui.off.delete(x) : ui.off.add(x); chips(); prefs(); });
const setChaos = n => { ui.chaos = n; document.body.dataset.chaos = n; $('chaos').value = n; $('chaos').setAttribute('aria-valuetext', ['calm', 'gross', 'maximum'][n]); }; $('chaos').addEventListener('input', e => { setChaos(+e.target.value); prefs(); });
const setSound = () => { sound = !sound; txt('sound', sound ? '🔊 SOUND ON' : '🔇 SOUND OFF'); $('sound').setAttribute('aria-pressed', sound); if (sound) horn(); }; $('sound').addEventListener('click', setSound);
function boss() { const s = $('sheet'); s.hidden = !s.hidden; document.title = s.hidden ? 'LARP Terminal 9000' : 'Q4 facilities budget'; if (!s.hidden) s.innerHTML = `<h3>Q4 facilities budget (draft)</h3><table><tr><th>Cost centre</th><th>Oct</th><th>Nov</th><th>Dec</th><th>Variance</th></tr>${['Carpet tiles', 'Printer toner', 'Meeting room chairs', 'Window cleaning', 'Bottled water', 'Lanyards', 'Car park signage', 'Ficus maintenance'].map((n, i) => `<tr><td>${n}</td>${[1, 2, 3].map(j => `<td>${(i * 137 + j * 211) % 900 + 100}.00</td>`).join('')}<td>${((i * 7) % 9 - 4).toFixed(1)}%</td></tr>`).join('')}</table>`; }
$('boss').addEventListener('click', boss); $('sheet').addEventListener('click', boss);
const cv = $('main'); cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); ui.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; }); cv.addEventListener('pointerleave', () => ui.hover = null); cv.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') return boss(); if (/INPUT/.test(e.target.tagName) || !$('sheet').hidden) return; const k = e.key.toLowerCase(), t = Object.keys(TF)[k - 1], id = { y: 'yes', n: 'no', b: 'buy', s: 'sell' }[k]; if (k === 'l') $('golab').click(); else if (id && !$('grid').hidden) $(id).click(); else if (k === 'm') setSound(); else if (t) setTf(t); });

function view() { const on = location.hash === '#lab'; $('grid').hidden = on; $('lab').hidden = !on; $('golab').textContent = on ? '📺 BACK TO TERMINAL' : '🧪 STRATEGY LAB'; $('golab').href = on ? '#terminal' : '#lab'; if (on) lab.open(); scrollTo(0, 0); }
addEventListener('hashchange', view);

/* ---- go ---- */
if (innerWidth < 700) ui.bars = 48;
const pf = load('ui') || {}; if (pf.qty) $('qty').value = pf.qty; if (pf.limit) $('limit').value = pf.limit; if (pf.tf in TF) ui.tf = pf.tf; (pf.off || []).forEach(x => ui.off.add(x)); setChaos(pf.chaos ?? (reduced ? 0 : 1)); tfs(); chips();
for (const [id, fps] of Object.entries({ main: 12, osc: 4, gauges: 15, yesline: 2, dist: 2, surface: 20, rsiheat: 1, radar: 20, duck: 6, vibe: 12, gann: 5, sky: 8, road: 1, fft: 12, attractor: 15, equity: 2, depth: 2 })) D.panel(id, fps, D[id]);
let prev = null, day = null;
on('tick', p => { const up = prev == null || p >= prev; prev = p; txt('price', usd(p, 2)); document.querySelector('.spot').classList.toggle('dn', !up); const h = S.candles['5m']; day = h[0]; if (day) { const d = (p / day.o - 1) * 100; txt('chg', `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}% / ${Math.round((Date.now() / 1000 - day.t) / 3600)}h`); $('chg').className = cls(d); } });
on('book', () => { party(paper.match(S.bookFor, S.book)); ticket(); book(); });
on('trades', xs => { html('prints', S.trades.slice(0, 22).map(row).join('')); if (xs.some(x => x.q > 5000)) { rain(['🐋'], 8, 50); beep([[90, .5]], 'sine', .2); } });
on('select', () => { html('prints', ''); book(); ticket(); });
const row = t => `<div class="${t.side === 'yes' ? 'up' : 'dn'}"><span>${t.side.toUpperCase()} ${cents(t.side === 'yes' ? t.p : 1 - t.p)}</span><span>${t.q < 10 ? t.q.toFixed(1) : Math.round(t.q).toLocaleString()}</span></div>`;
boot().then(mode => {
  txt('src', mode === 'live' ? 'BTC-USD · Coinbase' : 'BTC-USD · made up');
  if (mode === 'live') { paper = new Paper(load('acct')); bots.start(); } view(); head(); slow(); tape();
  setInterval(() => { head(); if (S.trades.length && !$('prints')._h) html('prints', S.trades.slice(0, 22).map(row).join('')); }, 500); setInterval(() => { strikes(); blotter(); council(); }, 1500); setInterval(() => { ui.model.push({ t: S.sel, at: Date.now(), f: D.fair() }); if (ui.model.length > 900) ui.model.shift(); ui.equity.push(paper.equity(bidOf)); if (ui.equity.length > 600) ui.equity.shift(); }, 2000);
  setInterval(tape, 20000); setTimeout(tape, 5000); setInterval(oracle, 9000); setTimeout(oracle, 4000);
  const chores = async () => { await housekeeping(); setTimeout(chores, 4000); }; chores();
});
const loop = t => { D.frame(t); fly(); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
