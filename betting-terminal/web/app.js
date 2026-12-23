"use strict";
{
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const c = (p, d = 0) => p == null ? "–" : (p * 100).toFixed(d) + "¢";
const pc = (p, d = 0) => p == null ? "–" : p < 0 ? "−" + pc(-p, d) : p > 0 && p < .005 && !d ? "<1%" : (p * 100).toFixed(d) + "%";
const usd = (v, d = 2) => v == null ? "–" : (v < 0 ? "−" : "") + "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const sg = (v, f) => v == null ? "–" : `<span class="${v > 0 ? "up" : v < 0 ? "dn" : ""}">${v > 0 ? "+" : v < 0 ? "−" : ""}${f(Math.abs(v))}</span>`;
const n0 = v => Math.round(v).toLocaleString("en-US");
const when = t => new Date(t * 1000).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const day = t => new Date(t * 1000).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
const lab = s => esc(String(s).replace(/^Not: Over/, "Under"));
const feeOf = p => .07 * p * (1 - p);
const SNAP = window.SNAPSHOT;                       // set only in the read-only published copy

async function api(path, body) {
  if (SNAP) {
    if (body) throw Error("This is a saved snapshot. Run the terminal on your computer to place orders.");
    if (path in SNAP) return SNAP[path];
    throw Error("Not included in this snapshot. Run the terminal to load it live.");
  }
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(typeof j.detail === "string" ? j.detail : "The terminal couldn't do that.");
  return j;
}

let S = null, P = null, view = "nba", ladder = "spreads", down = false;
const pick = { nba: null, cfp: null };
const T = { ticker: null, side: "yes", venue: "paper", label: "" };
const set = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };   // leave the DOM alone when nothing changed
const lg = () => view === "cfp" ? "cfb" : "nba";
const games = () => S.desks[lg()].games;
const game = () => games().find(g => g.id === pick[view]);

function route() {
  const h = location.hash.slice(1);
  view = ["nba", "cfp", "signals", "plays", "combos", "account", "model"].includes(h) ? h : "nba";
  if (view === "nba" || view === "cfp") document.body.dataset.desk = view;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("v-game").hidden = !["nba", "cfp"].includes(view);
  for (const v of ["signals", "plays", "combos", "account", "model"]) $("v-" + v).hidden = view !== v;
  scrollTo(0, 0);
  if (view === "account") loadAccount();
  if (view === "plays") loadPlays();
  if (view === "combos") loadCombos();
  if (S && !$("v-game").hidden) { ensurePick(); aim(); }
  draw();
}

function ensurePick() {
  if (!game()) {
    const g = games(), up = g.filter(x => !x.live && !x.over);
    const po = view === "cfp" && up.find(x => x.notes.includes("Playoff"));
    pick[view] = (po || [...up].sort((a, b) => (b.signals[0]?.ev || 0) - (a.signals[0]?.ev || 0))[0] || g[0])?.id ?? null;
  }
}
/* point the ticket at the selected game's best signal, or its home team */
function aim() {
  const g = game();
  if (!g) return;
  const s = g.signals[0];
  if (s) choose(s.ticker, s.side, s.price, s.count);
  else if (g.k) choose(g.k.home.ticker, "yes", g.k.home.ask);
  loadHistory(g);
}

/* ------------------------------------------------ header */
function drawTop() {
  $("nsig").textContent = S.signals.length + S.arbs.length || "";
  const N = { kalshi: "Kalshi", espn: "ESPN + DraftKings", poly: "Polymarket" };
  set($("feeds"), SNAP ? `<span>Snapshot from ${esc(when(S.at))}</span>` : Object.entries(N).map(([k, n]) => {
    const h = S.health[k], wait = k === "kalshi" ? Object.entries(S.jobs).filter(([j, v]) => /^(game|spread|total|futures)_/.test(j) && v.error).length : 0;
    if (h && wait) return `<span class="off"><i></i>${n}: ${wait} of 8 feeds retrying</span>`;
    return `<span class="${h?.ok ? "" : "off"}"><i></i>${n}${h?.ok ? "" : h?.error ? ": " + esc(h.error) : ": waiting"}</span>`;
  }).join(""));
  const b = $("banner"), msg = down ? "Lost contact with the terminal. Prices below are old. Is it still running?" : S.halted ? "Trading is halted. Turn it back on under Account." : "";
  b.hidden = !msg; b.textContent = msg;
}

/* ------------------------------------------------ slate */
function drawSlate() {
  let last = "";
  const row = g => {
    const p = g.live || g.over ? g.src.kalshi ?? g.live_wp : g.fair, best = g.signals[0];
    const t = (x, q) => `<span class="t">${x.rank ? `<span class="rk">${x.rank}</span>` : ""}${esc(x.name)}</span><span>${g.live || g.over ? x.score ?? "" : esc(x.record || "")}</span><b>${pc(q)}</b>`;
    const head = g.live ? "In play" : g.over ? "Final" : day(g.start), h = head === last ? "" : `<h3>${head}</h3>`;
    last = head;
    return h + `<button class="g" data-game="${esc(g.id)}" aria-pressed="${g.id === pick[view]}">${t(g.away, p == null ? null : 1 - p)}${t(g.home, p)}
      <span class="s"><span class="${g.live ? "live" : ""}">${g.live || g.over ? esc(g.status) : new Date(g.start * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>${best ? `<span class="ev">+${c(best.ev, 1)} edge</span>` : ""}</span></button>`;
  };
  const g = [...games()].sort((a, b) => (b.live - a.live) || (a.over - b.over) || a.start - b.start);
  set($("slate"), g.length ? g.map(row).join("") : `<p class="mute" style="padding:18px">Loading games. This takes up to a minute the first time.</p>`);
}

/* ------------------------------------------------ game detail */
function sources(g) {
  const k = g.k, rows = [];
  const kb = k && k.home.bid && k.home.ask;
  if (kb) rows.push(["Kalshi", g.src.kalshi, [k.home.bid, k.home.ask]]);
  if (g.src.dk) rows.push(["DraftKings", g.src.dk]);
  if (g.src.poly) rows.push(["Polymarket", g.src.poly]);
  if (g.model && !g.live && !g.over) rows.push(["Our ratings", g.model.p]);
  if (g.live_wp != null && g.live) rows.push(["ESPN live", g.live_wp]);
  if (g.fair) rows.push(["Fair price", g.fair, null, 1]);
  if (!rows.length) return "";
  const v = rows.flatMap(r => r[2] || [r[1]]), lo = Math.max(0, Math.floor((Math.min(...v) - .03) * 20) / 20), hi = Math.min(1, Math.ceil((Math.max(...v) + .03) * 20) / 20);
  const x = p => (p - lo) / (hi - lo) * 100;
  return `<div class="blk"><h3>Chance ${esc(g.home.name)} wins</h3><div class="src">${rows.map(([n, p, r, f]) =>
    `<span>${n}</span><div class="trk ${f ? "f" : ""}">${r ? `<i class="rng" style="left:${x(r[0])}%;width:${Math.max(1, x(r[1]) - x(r[0]))}%"></i>` : `<i style="left:${x(p)}%"></i>`}</div><b>${pc(p, 1)}</b>`).join("")}
    <span></span><div class="ax"><span>${pc(lo)}</span><span>${pc(hi)}</span></div><span></span></div></div>`;
}
function rungs(g) {
  const rows = g[ladder].filter(r => (r.bid || 0) > .03 && (r.ask || 1) < .97);
  if (!rows.length && !S.jobs[`${ladder === "spreads" ? "spread" : "total"}_${lg()}`]?.at) return `<p class="mute">Kalshi's ${ladder === "spreads" ? "spread" : "total"} prices haven't loaded yet.</p>`;
  if (!rows.length) return `<p class="mute">No ${ladder === "spreads" ? "spread" : "total"} markets are quoting right now.</p>`;
  return `<div class="scroll"><table><thead><tr><th>Market</th><th>Buy yes</th><th>Buy no</th><th>Fair</th><th>Edge</th><th>24h volume</th></tr></thead><tbody>${rows.map(r => {
    const y = r.fair == null || !r.ask ? null : r.fair - r.ask - feeOf(r.ask), n = r.fair == null || !r.bid ? null : r.bid - r.fair - feeOf(r.bid), e = y == null || n == null ? null : Math.max(y, n);
    return `<tr class="${g.signals.some(s => s.ticker === r.ticker) ? "hit" : ""}"><td>${esc(r.home === undefined ? "Over " + r.strike : (r.home ? g.home : g.away).name + " −" + r.strike)}</td>
      <td><button class="px y" data-t="${esc(r.ticker)}" data-side="yes" data-p="${r.ask}">${c(r.ask)}</button></td><td><button class="px n" data-t="${esc(r.ticker)}" data-side="no" data-p="${r.bid ? (1 - r.bid).toFixed(4) : ""}">${c(r.bid && 1 - r.bid)}</button></td>
      <td>${c(r.fair, 1)}</td><td>${e == null ? "–" : `${sg(e, v => c(v, 1))} ${y > n ? "yes" : "no"}`}</td><td class="mute">${n0(r.volume)}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}
const sigBtn = (s, where) => `<button class="sig" data-t="${esc(s.ticker)}" data-side="${s.side}" data-p="${s.price}" data-n="${s.count}" data-go="${esc(s.game || "")}" data-lg="${esc(s.league || "")}">
  <b>${lab(s.label)}</b><b class="ev">+${c(s.ev, 1)} a contract</b>
  <span class="tag">${where ? esc(where) + ". " : ""}Buy ${s.side} at ${c(s.price)}, fair ${c(s.fair, 1)}. ${{ strong: "Two outside books agree", lean: "One outside book agrees", derived: "From our curve, not observed" }[s.grade === "lean" && !s.agree.length ? "derived" : s.grade]}.</span><span class="tag">${n0(s.count)} × ${c(s.price)}</span></button>`;

function drawDetail() {
  const g = game();
  if (!g) return set($("detail"), "");
  const inj = view === "nba" ? [g.away, g.home].map(t => [t, S.desks.nba.injuries[`${t.name} ${t.nick}`] || S.desks.nba.injuries[Object.keys(S.desks.nba.injuries).find(k => k.endsWith(t.nick))] || []]) : [];
  const m = g.model, o = g.odds, spr = v => v == null ? "–" : v === 0 ? "pick" : `${v < 0 ? g.home.abbr : g.away.abbr} −${Math.abs(v)}`;
  const top = [["Bet", "home"], ["Bet", "away"]].map(([, s]) => g.k && g.k[s]);
  set($("detail"), `<div class="mt"><h2>${esc(g.away.name)} ${g.neutral ? "vs" : "at"} ${esc(g.home.name)}</h2><span class="${g.live ? "live" : "mute"}">${g.live || g.over ? `${g.away.score}–${g.home.score}, ${esc(g.status)}` : when(g.start)}</span></div>
    <p class="mute">${esc([g.notes.trim(), g.venue].filter(Boolean).join(", "))}</p>
    ${g.live ? `<p class="blk">In play. Signals are off: these feeds are seconds behind the arena, and people trading live see plays before you do.</p>` : ""}
    ${g.k ? `<div class="blk scroll"><table><thead><tr><th>To win</th><th>Buy yes</th><th>Buy no</th><th>Fair</th><th>Offered</th><th>24h volume</th></tr></thead><tbody>${[["away", g.fair && 1 - g.fair], ["home", g.fair]].map(([s, f]) => { const q = g.k[s];
      return `<tr><td><b>${esc(g[s].name)}</b></td><td><button class="px y" data-t="${esc(q.ticker)}" data-side="yes" data-p="${q.ask}">${c(q.ask)}</button></td><td><button class="px n" data-t="${esc(q.ticker)}" data-side="no" data-p="${q.bid ? (1 - q.bid).toFixed(4) : ""}">${c(q.bid && 1 - q.bid)}</button></td><td>${c(f || null, 1)}</td><td class="mute">${n0(q.ask_size)}</td><td class="mute">${n0(q.volume)}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="blk mute">Kalshi has no open market for this game.</p>`}
    ${g.signals.length ? `<div class="blk"><h3>Signals</h3>${g.signals.slice(0, 4).map(s => sigBtn(s)).join("")}</div>` : !g.live && !g.over && g.fair ? `<p class="blk mute">No edge here after fees. That is the usual answer.</p>` : ""}
    ${sources(g)}
    ${!g.live && !g.over ? `<div class="blk scroll"><table><thead><tr><th>Line</th><th>Spread</th><th>Total</th></tr></thead><tbody><tr><td>DraftKings</td><td>${esc(o ? spr(o.spread) : "–")}</td><td>${esc(o?.total ?? "–")}</td></tr>${m ? `<tr><td>Our ratings</td><td>${esc(spr(-m.margin))}</td><td>${m.total}</td></tr>` : ""}</tbody></table>${m && (m.home_b2b || m.away_b2b) ? `<p class="small mute" style="margin-top:6px">Second night of a back-to-back: ${esc([m.away_b2b && g.away.name, m.home_b2b && g.home.name].filter(Boolean).join(" and "))}. Our ratings include it.</p>` : ""}</div>` : ""}
    <div class="blk"><h3>${esc(g.home.name)} on Kalshi, last 4 days</h3><div id="hist"></div></div>
    <div class="blk"><div class="seg"><button data-lad="spreads" aria-pressed="${ladder === "spreads"}">Spreads</button><button data-lad="totals" aria-pressed="${ladder === "totals"}">Totals</button></div>${rungs(g)}</div>
    ${inj.some(i => i[1].length) ? `<div class="blk two">${inj.map(([t, l]) => `<div><h3>${esc(t.name)} injuries</h3>${l.length ? `<table>${l.map(i => `<tr title="${esc(i.note)}"><td>${esc(i.name)}</td><td>${esc(i.status)}</td></tr>`).join("")}</table>` : `<p class="mute">None listed.</p>`}</div>`).join("")}</div>` : ""}`);
  drawHistory();
}

/* ------------------------------------------------ price history */
let H = { id: null, rows: null, err: null };
async function loadHistory(g) {
  if (!g.k || H.id === g.id && Date.now() - H.at < 60e3) return;
  if (H.id !== g.id) H = { id: g.id, rows: null, at: Date.now() };
  try { const r = await api("/api/history/" + g.k.home.ticker); if (H.id === g.id) H = { id: g.id, rows: r, at: Date.now() }; }
  catch (e) { if (H.id === g.id) H = { id: g.id, rows: null, err: e.message, at: Date.now() }; }
  drawHistory();
}
function drawHistory() {
  const el = $("hist");
  if (!el) return;
  const g = game();
  if (!g?.k || H.id !== g.id || !H.rows || H.rows.length < 2) return set(el, `<p class="mute">${esc(H.err || (H.rows ? "Not enough trading yet to draw a chart." : "Loading prices."))}</p>`);
  const w = el.clientWidth || 600, h = 190, L = 44, B = 24, R = 8, r = H.rows, v = r.flatMap(d => [d.bid, d.ask]);
  let lo = Math.floor(Math.min(...v) * 20) / 20, hi = Math.ceil(Math.max(...v) * 20) / 20; if (hi - lo < .1) { lo = Math.max(0, lo - .05); hi = Math.min(1, hi + .05); }
  const x = t => L + (t - r[0].t) / (r.at(-1).t - r[0].t) * (w - L - R), y = p => 8 + (hi - p) / (hi - lo) * (h - B - 8);
  const line = r.map((d, i) => (i ? "L" : "M") + x(d.t).toFixed(1) + " " + y((d.bid + d.ask) / 2).toFixed(1)).join("");
  const ticks = [lo, (lo + hi) / 2, hi], days = []; let last = "";
  for (const d of r) { const k = new Date(d.t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }); if (k !== last) { days.push([x(d.t), k]); last = k; } }
  const shown = days.filter((d, i) => d[0] < w - 40 && (i === days.length - 1 || days[i + 1][0] - d[0] > 50));
  set(el, `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Kalshi price history, now ${pc((r.at(-1).bid + r.at(-1).ask) / 2)}">${ticks.map(t => `<line x1="${L}" x2="${w - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${c(t, 0)}</text>`).join("")}${shown.map(d => `<text x="${d[0]}" y="${h - 5}">${d[1]}</text>`).join("")}
    ${g.fair ? `<line x1="${L}" x2="${w - R}" y1="${y(g.fair)}" y2="${y(g.fair)}" stroke="var(--ink)" stroke-dasharray="4 4"/><text x="${L + 6}" y="${y(g.fair) - 5}">fair now</text>` : ""}
    <path d="${line}" fill="none" stroke="var(--desk)" stroke-width="2"/><line id="cx" y1="8" y2="${h - B}" stroke="var(--mute)" visibility="hidden"/></svg>`);
  el.onpointermove = e => {
    const b = el.getBoundingClientRect(), px = e.clientX - b.left, d = r.reduce((a, q) => Math.abs(x(q.t) - px) < Math.abs(x(a.t) - px) ? q : a), l = $("cx");
    if (!l) return; l.setAttribute("x1", x(d.t)); l.setAttribute("x2", x(d.t)); l.setAttribute("visibility", "visible");
    const t = $("tip"); t.hidden = false; t.textContent = `${when(d.t)}: ${c(d.bid)} bid, ${c(d.ask)} ask, ${n0(d.vol)} traded`;
    t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 12) + "px"; t.style.top = e.clientY - 38 + "px";
  };
  el.onpointerleave = () => { $("tip").hidden = true; $("cx")?.setAttribute("visibility", "hidden"); };
}

/* ------------------------------------------------ order ticket */
function find(t) {
  for (const d of Object.values(S.desks)) {
    for (const g of d.games) {
      if (g.k) for (const s of ["home", "away"]) if (g.k[s].ticker === t) return { label: `${g[s].name} to win`, q: g.k[s], fair: g.fair ? (s === "home" ? g.fair : 1 - g.fair) : null, g };
      for (const r of g.spreads) if (r.ticker === t) return { label: `${(r.home ? g.home : g.away).name} −${r.strike}`, q: r, fair: r.fair, g };
      for (const r of g.totals) if (r.ticker === t) return { label: `Over ${r.strike}, ${g.away.abbr}–${g.home.abbr}`, q: r, fair: r.fair, g };
    }
    for (const rows of Object.values((d.cfp || d.futures || {}).tables || {})) for (const r of rows) if (r.ticker === t) return { label: r.label, q: r, fair: r.model, fut: 1 };
  }
}
function choose(ticker, side, price, count) {
  const f = find(ticker);
  if (!f) return;
  Object.assign(T, { ticker, side, label: f.label });
  const p = +price || .5;
  $("ticket").innerHTML = `<h3 id="tl">${esc(f.label)}</h3>
    <div class="side" role="group" aria-label="Side"><button data-side="yes" data-tside>Yes</button><button data-side="no" data-tside>No</button></div>
    <div class="f2"><div><label for="qty">Contracts</label><input id="qty" type="number" min="1" step="1" inputmode="numeric" value="${count || Math.max(1, Math.floor(50 / p))}"></div>
    <div><label for="lim">Limit, cents</label><input id="lim" type="number" min="1" max="99" step="1" inputmode="decimal" value="${+(p * 100).toFixed(1)}"></div></div>
    <dl id="calc"></dl>
    <div class="seg" role="group" aria-label="Account"><button data-venue="paper">Paper</button><button data-venue="demo">Kalshi demo</button></div>
    <button class="go" id="go"></button><p id="msg" role="status"></p><div class="book" id="book"></div>`;
  calc(); loadBook();
}
function calc() {
  const f = find(T.ticker), q = +$("qty").value, p = +$("lim").value / 100;
  if (!f) return;
  document.querySelectorAll("[data-tside]").forEach(b => b.setAttribute("aria-pressed", b.dataset.side === T.side));
  document.querySelectorAll("[data-venue]").forEach(b => b.setAttribute("aria-pressed", b.dataset.venue === T.venue));
  const fair = f.fair == null ? null : T.side === "yes" ? f.fair : 1 - f.fair, ok = q >= 1 && p > 0 && p < 1, fee = ok ? q * feeOf(p) : 0, ev = fair != null && ok ? q * (fair - p) - fee : null;
  set($("calc"), `<dt>Cost with fee</dt><dd>${ok ? usd(q * p + fee) : "–"}</dd><dt>Fee</dt><dd>${ok ? usd(fee) : "–"}</dd><dt>Pays if right</dt><dd>${ok ? usd(q) : "–"}</dd><dt>${f.fut ? "Model says" : "Fair price"}</dt><dd>${c(fair, 1)}</dd><dt>Expected profit</dt><dd>${ev == null ? "–" : sg(ev, usd)}</dd>`);
  const b = $("go");
  b.className = "go" + (T.venue === "demo" ? " demo" : "");
  b.disabled = !ok || S.halted;
  b.textContent = S.halted ? "Trading is halted" : `Buy ${ok ? n0(q) : ""} ${T.side} ${T.venue === "demo" ? "on Kalshi demo" : "on paper"}`;
}
async function loadBook() {
  const t = T.ticker, v = T.venue, el = $("book");
  if (!t || !el) return;
  try {
    const b = await api(`/api/book/${t}${v === "demo" ? "?venue=demo" : ""}`);
    if (t !== T.ticker || v !== T.venue) return;
    const a = b.buy_yes.slice(0, 6), d = b.yes_bids.slice(0, 6), mx = Math.max(1, ...a.concat(d).map(l => l[1]));
    const lv = (l, k) => `<div class="lv ${k}"><b>${c(l[0], l[0] * 100 % 1 > .01 && l[0] * 100 % 1 < .99 ? 1 : 0)}</b><span><i style="width:${Math.max(1, l[1] / mx * 100)}%"></i></span><span>${n0(l[1])}</span></div>`;
    set($("book"), `<h3>Yes order book${v === "demo" ? ", demo" : ""}</h3><p class="small mute">Offers above, bids below</p>${a.length || d.length ? [...a].reverse().map(l => lv(l, "a")).join("") + `<div class="lv sp">${a[0] && d[0] ? `${c(a[0][0] - d[0][0], 1)} apart` : "One side is empty"}</div>` + d.map(l => lv(l, "")).join("") : `<p class="mute">Nobody is quoting this market.</p>`}`);
  } catch (e) { if (t === T.ticker) set($("book"), `<p class="mute">${esc(e.message)}</p>`); }
}
async function submit() {
  const m = $("msg"), b = $("go"), q = +$("qty").value, p = +(+$("lim").value / 100).toFixed(4);
  if (T.venue === "demo" && !b._sure) { b._sure = 1; b.textContent = "Press again to send to Kalshi demo"; setTimeout(() => { b._sure = 0; if ($("go") === b) calc(); }, 5000); return; }
  b._sure = 0; b.disabled = true; m.textContent = "Sending.";
  try {
    const r = await api("/api/order", { venue: T.venue, ticker: T.ticker, side: T.side, count: q, price: p });
    m.innerHTML = r.venue === "paper" ? `Bought ${n0(r.filled)} at ${c(r.price, 1)}, fee ${usd(r.fee)}.${r.filled < q ? ` Only ${n0(r.filled)} were offered at your limit.` : ""}` : `Kalshi demo filled ${n0(r.filled)}${r.resting ? ` and ${n0(r.resting)} are waiting in the book` : ""}.`;
  } catch (e) { m.textContent = e.message; }
  calc(); loadBook();
}

/* ------------------------------------------------ CFP bracket */
function drawBracket() {
  const el = $("bracket"), b = view === "cfp" ? S.desks.cfb.cfp : null;
  el.hidden = !b?.ready;
  if (!b?.ready) return;
  const T = Object.fromEntries(b.teams.map(t => [t.id, t])), G = Object.fromEntries(S.desks.cfb.games.map(g => [g.id, g])), half = [[1, 4], [2, 3]].map(s => s.map(k => b.quarters.find(q => q.seed === k)));
  const bar = (t, p) => `<span class="bt ${p === 0 ? "out" : ""}"><em>${t.seed}</em><b>${esc(t.name)}</b><span>${pc(p)}</span><u style="width:${p * 100}%"></u></span>`;
  const qf = q => { const g = G[q.game]; return `<button class="bx" data-game="${esc(q.game)}"><small>${esc((g?.notes.match(/at the (.*)/)?.[1] || "Quarterfinal").replace(/ (Presented|presented) by.*/, ""))}, ${g ? new Date(g.start * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</small>${bar(T[q.a], q.p_a)}${bar(T[q.b], 1 - q.p_a)}</button>`; };
  const semi = h => `<div class="bx"><small>Reaches the final</small>${h.flatMap(q => [T[q.a], T[q.b]]).sort((x, y) => y.final - x.final).map(t => bar(t, t.final)).join("")}</div>`;
  const best = [...b.teams].sort((x, y) => y.title - x.title);
  set(el, `<div class="bh"><h2>${esc(best[0].name)} wins it all ${pc(best[0].title)} of the time</h2><p class="small" style="color:#a3c3b9">Quarterfinals use market prices. Later rounds use our ratings averaged with ESPN's FPI.</p></div>
    <div class="scroll"><div class="br"><div>${half[0].map(qf).join("")}</div><div>${semi(half[0])}</div><div><div class="bx fin"><small>National champion</small>${best.map(t => bar(t, t.title)).join("")}</div></div><div>${semi(half[1])}</div><div>${half[1].map(qf).join("")}</div></div></div>`);
}

/* ------------------------------------------------ futures */
function futTable(title, rows, n = 10) {
  if (!rows?.length) return "";
  const mx = Math.max(...rows.map(r => Math.max(r.model, r.mid || 0)), .01);
  return `<div><h3>${esc(title)}</h3><div class="scroll"><table><thead><tr><th>Market</th><th class="cmpc"></th><th>Model</th><th>Buy yes</th><th>Buy no</th><th>Gap</th></tr></thead><tbody>${rows.slice(0, n).map(r => `<tr><td>${esc(r.label.replace(/ (wins the|makes the).*/, "").replace(/ final$/, ""))}</td><td class="cmpc"><div class="cmp" title="Bar: model. Tick: Kalshi midpoint."><i style="width:${r.model / mx * 100}%"></i>${r.mid ? `<s style="left:${Math.min(99, r.mid / mx * 100)}%"></s>` : ""}</div></td>
    <td>${pc(r.model, 1)}</td><td><button class="px y" data-t="${esc(r.ticker)}" data-side="yes" data-p="${r.ask ?? ""}" data-n="1">${c(r.ask)}</button></td><td><button class="px n" data-t="${esc(r.ticker)}" data-side="no" data-p="${r.bid ? (1 - r.bid).toFixed(4) : ""}" data-n="1">${c(r.bid && 1 - r.bid)}</button></td><td>${sg(r.gap, v => c(v, 1))}</td></tr>`).join("")}</tbody></table></div></div>`;
}
function drawFutures() {
  const nba = view === "nba", f = nba ? S.desks.nba.futures : S.desks.cfb.cfp, t = f?.tables;
  if (!t) return set($("futures"), nba ? `<p class="mute">Simulating the season. This takes a minute after startup.</p>` : "");
  set($("futures"), `<h2>${nba ? "Season futures" : "Playoff futures"}</h2><p class="mute">Bars are the model, the white tick is Kalshi's midpoint. ${nba ? `The model plays out the ${n0(f.games_left)} remaining games and the playoffs ${n0(f.sims)} times. It doesn't know who is injured or about to be traded, so treat a gap as a question, not a signal.` : "A gap here mostly means the market rates a team differently from the power ratings. Treat it as a question, not a signal."}</p>
    <div class="fg">${nba ? futTable("NBA champion", t.title) + futTable("East champion", t.east, 8) + futTable("West champion", t.west, 8) + futTable("Season wins, widest gaps", t.wins, 12) : futTable("National champion", t.title) + futTable("Reaches the final", t.final) + futTable("Reaches the semifinals", t.semi) + futTable("Title game matchup", t.matchup)}</div>`);
}

/* ------------------------------------------------ signals, model, account */
function drawSignals() {
  const L = { nba: "NBA", cfb: "CFB" }, a = S.arbs;
  set($("v-signals"), `<h2>${S.signals.length ? `${S.signals.length} price${S.signals.length > 1 ? "s" : ""} better than fair` : "Nothing is mispriced right now"}</h2>
    <p class="mute">Each beats our fair price by at least a cent after Kalshi's fee. Sizes are quarter Kelly, capped at ${pc(S.limits.order)} of bankroll. Press one to load the ticket.</p>
    <div class="blk">${S.signals.slice(0, 40).map(s => sigBtn(s, `${L[s.league]} ${s.match}, ${when(s.start)}`)).join("") || `<p class="mute">Liquid markets are usually priced right. Check back near tip-off, or when injury news lands.</p>`}</div>
    ${S.near.length ? `<h2>Closest to fair</h2><p class="mute">The best prices on the board, including ones that don't clear the bar. A minus means the fee costs more than the discount.</p><div class="scroll blk"><table><thead><tr><th>Bet</th><th>Game</th><th>Side</th><th>Price</th><th>Fair</th><th>After fee</th></tr></thead><tbody>${S.near.map(x => `<tr><td>${lab(x.label)}</td><td>${esc(x.match)}</td><td>${x.side}</td><td>${c(x.price)}</td><td>${c(x.fair, 1)}</td><td>${sg(x.ev, v => c(v, 1))}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <h2>${a.length ? `${a.length} locked-in price conflict${a.length > 1 ? "s" : ""}` : "No price conflicts"}</h2>
    <p class="mute">Sets of Kalshi markets that contradict each other, so buying every leg pays more than it costs. You have to fill all the legs; one leg alone is just a bet. A cancelled game can settle legs at different prices.</p>
    <div class="blk">${a.slice(0, 40).map(x => `<div class="arb"><b>${esc(x.title)}</b><b class="ev">+${c(x.profit, 1)} a set, ${usd(x.total)} available</b><span class="tag">${x.legs.map(l => `${l.side === "yes" ? "Yes" : "No"} on ${esc(l.label)} at ${c(l.price)}`).join(" + ")}. ${esc(x.why)}</span><span class="tag">${pc(x.roi, 1)} on ${c(x.cost, 1)}</span></div>`).join("")}</div>`);
}
function drawModel() {
  const NM = { nba: "NBA", cfb: "College football" };
  set($("v-model"), `<h2>What the model has earned</h2><p class="mute">Tested game by game, using only what was known that morning. Lower log loss is better; a coin flip scores 0.693.</p><div class="two blk">${Object.entries(S.backtest).map(([k, b]) => {
    if (!b.out_of_sample) return `<div><h3>${NM[k]}</h3><p class="mute">No backtest saved. Run <code>python -m edge.backtest ${k}</code>.</p></div>`;
    const v = b.vs_kalshi?.n ? b.vs_kalshi : b.out_of_sample, R = [["Kalshi close", "kalshi"], ["DraftKings close", "dk"], ["Our ratings", "model"]];
    return `<div><h3>${NM[k]}, this season</h3><table><thead><tr><th>Forecaster</th><th>Log loss</th><th>Brier</th></tr></thead><tbody>${R.filter(r => v[r[1]]).map(r => `<tr><td>${r[0]}</td><td>${v[r[1]].logloss.toFixed(4)}</td><td>${v[r[1]].brier.toFixed(4)}</td></tr>`).join("")}</tbody></table>
      <p class="small mute" style="margin-top:6px">${v.n} games${v.kalshi ? " with all three prices" : ""}.</p>
      <p style="margin-top:14px">${b.lam > 0 ? `The model gets <b>${pc(b.lam)}</b> of the weight against the market.` : `The model gets <b>no weight</b> in fair prices.`} Fitted on ${n0(b.fit_games)} games from last season: best weight ${pc(b.lam_raw)}, with a 90% range of ${pc(b.lam_ci[0])} to ${pc(b.lam_ci[1])}.${b.lam > 0 ? ` Blending it in also beat DraftKings' close this season.` : b.lam_ci[0] > 0 ? " That looked promising, but blending it in did worse than DraftKings' close this season, so it stays off." : " The range includes zero, so it hasn't proved it knows anything the market doesn't."}</p>
      ${b.calibration.length ? `<h3 style="margin-top:24px">When Kalshi said X, how often did it happen?</h3><table><thead><tr><th>Closing price</th><th>Won</th><th>Games</th></tr></thead><tbody>${b.calibration.map(r => `<tr><td>${pc(r.price)}</td><td>${pc(r.won)}</td><td>${r.n}</td></tr>`).join("")}</tbody></table>` : ""}
      <h3 style="margin-top:24px">Alternate lines: what we said, what happened</h3><div class="scroll"><table><thead><tr><th>Off the close</th><th>Spread said</th><th>Hit</th><th>Total said</th><th>Hit</th></tr></thead><tbody>${b.ladder_check.spread.map((r, i) => { const t = b.ladder_check.total[i]; return `<tr><td>${r.off > 0 ? "+" : "−"}${Math.abs(r.off)} points</td><td>${pc(r.said)}</td><td>${pc(r.hit)}</td><td>${pc(t.said)}</td><td>${pc(t.hit)}</td></tr>`; }).join("")}</tbody></table></div><p class="small mute" style="margin-top:6px">${b.ladder_check.n} games this season, priced with curves fitted on last season.</p></div>`; }).join("")}</div>
    <h2>How a fair price is made</h2><ol><li>Take the vig out of DraftKings' moneyline with the power method.</li><li>Average it with the Kalshi and Polymarket midpoints in log-odds: 40% Kalshi, 30% each for the others. These weights are a judgment, not fitted.</li><li>Move toward our ratings by the weight the backtest earned.</li><li>For spreads, bend the margin curve around the scores games actually land on, such as 3 and 7 in football, then average with Kalshi's own price.</li><li>Subtract the ask and the fee, 7% × price × (1 − price). What is left is the edge.</li></ol>
    <h2>What it doesn't know</h2><ol><li>Injuries and lineups. The markets do, usually within seconds. If our ratings disagree with everyone, that is usually why.</li><li>Why a price is stale. The best-looking edge is often one that is about to disappear.</li></ol>`);
}
async function loadAccount() { try { P = await api("/api/portfolio"); } catch (e) { P = { error: e.message }; } drawAccount(); }
function drawAccount() {
  if (!S) return;
  const p = P?.paper, d = P?.demo;
  set($("acct"), !p ? `<p class="mute">${esc(P?.error || "Loading the account.")}</p>` : `<h2>Paper account</h2><div class="kp"><div><b>${usd(p.equity)}</b><span class="mute">Value if sold now</span></div><div><b>${usd(p.cash)}</b><span class="mute">Cash</span></div><div><b>${sg(p.realized, usd)}</b><span class="mute">Settled profit, ${p.settled} bets</span></div><div><b>${p.clv == null ? "–" : sg(p.clv, v => pc(v, 1))}</b><span class="mute">Against the closing price, ${p.clv_n} bets</span></div></div>
    <p class="mute">Watch the last number. Beating the closing price shows skill long before profit does.</p>
    ${p.fills.length ? `<div class="scroll blk"><table><thead><tr><th>Bet</th><th>Side</th><th>Contracts</th><th>Paid</th><th>Fee</th><th>Now</th><th>Close</th><th>Profit</th></tr></thead><tbody>${p.fills.map(f => { const pr = (f.payout ?? (f.mark == null ? null : f.mark * f.count)); return `<tr><td>${lab(f.label)}</td><td>${f.side}</td><td>${n0(f.count)}</td><td>${c(f.price, 1)}</td><td>${usd(f.fee)}</td><td>${f.payout != null ? "settled" : c(f.mark)}</td><td>${c(f.close_mid, 1)}</td><td>${pr == null ? "–" : sg(pr - f.count * f.price - f.fee, usd)}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="blk">No bets yet. Pick a price on a desk and buy it on paper.</p>`}
    <p class="blk"><button data-halt="${S.halted ? 0 : 1}">${S.halted ? "Resume trading" : "Halt all trading"}</button></p>
    ${d ? `<h2>Kalshi demo</h2><div class="kp"><div><b>${usd(+d.balance.balance_dollars)}</b><span class="mute">Demo cash</span></div><div><b>${usd(+(d.balance.portfolio_value_dollars || 0))}</b><span class="mute">Positions</span></div></div>
      ${d.positions.length ? `<div class="scroll"><table><thead><tr><th>Market</th><th>Contracts</th><th>Cost</th></tr></thead><tbody>${d.positions.map(x => `<tr><td>${esc(x.ticker)}</td><td>${n0(Math.abs(x.position_fp))} ${x.position_fp > 0 ? "yes" : "no"}</td><td>${usd(+x.market_exposure_dollars)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${d.orders.length ? `<h3 class="blk">Waiting orders</h3><div class="scroll"><table><tbody>${d.orders.map(x => `<tr><td>${esc(x.ticker)}</td><td>${esc(x.outcome_side)}</td><td>${n0(x.remaining_count_fp)}</td><td><button data-cancel="${esc(x.order_id)}" data-ct="${esc(x.ticker)}">Cancel</button></td></tr>`).join("")}</tbody></table></div>` : ""}` : P.demo_error ? `<h2>Kalshi demo</h2><p class="dn">${esc(P.demo_error)}</p>` : ""}<p id="amsg" role="status"></p>`);
  if (!$("setup")._h) set($("setup"), SNAP ? " " : `<h2>${S.has_key ? "Replace your Kalshi demo key" : "Add your Kalshi demo key"}</h2><p class="mute">Create one at demo.kalshi.co under Account, API Keys. It is saved only on this computer, and this terminal can only send orders to Kalshi's demo exchange.</p>
    <form id="kf"><div><label for="kid">Key ID</label><input id="kid" autocomplete="off" spellcheck="false"></div><div><label for="pem">Private key</label><textarea id="pem" autocomplete="off" spellcheck="false" placeholder="-----BEGIN PRIVATE KEY-----"></textarea></div><button class="go">Save and test key</button><p id="kmsg" role="status"></p></form>`);
}

/* ------------------------------------------------ the $1,000 ladder */
let F = null, fmsg = "";
async function loadPlays() { try { F = await api("/api/plays"); } catch (e) { fmsg = e.message; } drawPlays(); }
const x2 = v => v.toFixed(v >= 5 ? 0 : 2) + "x", p1 = p => pc(p, p < .1 ? 1 : 0);
const playRows = (r, go) => `<div class="scroll"><table><thead><tr><th>Best on the board</th><th>Price</th><th>Fair</th><th>EV</th><th>Needs</th><th>Offered</th>${go ? "<th></th>" : ""}</tr></thead><tbody>${r.map(p => `<tr class="${p.play ? "hit" : ""}"><td>${lab(p.label)}</td><td>${c(p.price)}</td><td>${c(p.fair, 1)}</td><td>${sg(p.roi, v => pc(v, 1))}</td><td class="mute" title="${esc(p.why)}">+${pc(p.need)}</td><td class="mute">${n0(p.size)}</td>${go ? `<td>${p.play ? `<button class="px" data-lb="${esc(p.ticker)}" data-side="${p.side}">Place on paper</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
function drawPlays() {
  const el = $("v-plays");
  if (!F) return set(el, `<p class="mute">${esc(fmsg || "Scanning the board.")}</p>`);
  const R = F.run, P = F.props, good = F.now.filter(p => p.play).length, marks = [F.start, F.base, ...F.rungs];
  const need = R.step === "first" || R.step === "second" ? `Bet ${usd(R.stake, 0)} on something paying about ${x2(R.payout)}` : `Go all in at about ${x2(R.payout)} to reach ${usd(R.target, 0)}`;
  const o = f => F.odds.map(s => `<td>${p1(f(s))}</td>`).join("");
  const names = { first: "First hit, 10x", second: "Second hit, 12x", climb: "Climb, 1.28x to 1.75x" };
  set(el, `<h2>${F.open ? `Waiting on ${lab(F.open.label)}` : need}</h2>
    <p class="mute">${F.open ? `${usd(F.open.cost)} at ${c(F.open.price)}, pays ${usd(F.open.count, 0)}. The next step depends on this one.` : `Attempt ${F.runs}, balance ${usd(R.balance, 0)}, paper money. That payout means a price of ${c(R.band[0], 1)} to ${c(R.band[1], 1)}.`}</p>
    <ol class="rungs">${marks.map(m => `<li class="${R.balance >= m * .97 ? "on" : ""}">${m >= 1000 ? "$" + (m / 1000) + "K" : usd(m, 0)}</li>`).join("")}</ol>
    <p role="status" class="${fmsg ? "live" : ""}">${esc(fmsg)}</p>
    ${F.open ? "" : `<h2>${good ? `${good} bet${good > 1 ? "s" : ""} qualif${good > 1 ? "y" : "ies"} for this step` : "Nothing qualifies for this step right now"}</h2><p class="mute">${n0(F.now_n)} prices pay the right amount. EV is expected profit per dollar staked, after the fee.</p>${F.now.length ? playRows(F.now, true) : ""}`}
    <h2>The rest of the ladder</h2><p class="mute">Big shots need +15% EV. On the climb, +10% is enough when two outside prices agree. ${n0(F.seen)} bets have qualified since this terminal started keeping track.</p>
    ${Object.entries(F.scan).filter(([k]) => k !== R.step).map(([k, b]) => `<div class="band"><div class="mt"><h3>${names[k]}<span>${c(b.band[0], 1)} to ${c(b.band[1], 1)}</span></h3><span class="mute">${n0(b.n)} prices in range</span></div>${b.best.length ? playRows(b.best.slice(0, 3)) : `<p class="mute">Nothing with a fresh fair price is in this range.</p>`}</div>`).join("")}
    <h2>Chance of getting there</h2><p class="mute">Exact odds for one $1,000 attempt, if every bet carries the EV in the column. Most attempts end at zero.</p>
    <div class="scroll blk"><table><thead><tr><th>Reach</th>${F.odds.map(s => `<th>${s.ev > 0 ? "+" : s.ev < 0 ? "−" : ""}${pc(Math.abs(s.ev))} EV</th>`).join("")}</tr></thead><tbody>
      <tr><td>First hit (any of 4)</td>${o(s => s.first)}</tr><tr><td>$3,250</td>${o(s => s.base)}</tr><tr><td>Second hit (any of 7)</td>${o(s => s.second)}</tr>${F.rungs.map((r, i) => `<tr><td>${usd(r, 0)}</td>${o(s => s.rungs[i])}</tr>`).join("")}
      <tr><td>Average result, going for $100K</td>${F.odds.map(s => `<td>${usd(s.mean, 0)}</td>`).join("")}</tr></tbody></table></div>
    ${P ? `<h2>Why player props aren't on this board</h2><p class="mute">We replayed ${n0(P.games)} NBA games at real Kalshi asks, treating DraftKings' line as fair. Big gaps showed up, but they didn't pay what they promised, so ${P.weight ? `only ${pc(P.weight)} of each gap is trusted` : "the gap isn't treated as EV"}.</p>
    <div class="scroll blk"><table><thead><tr><th>When</th><th>EV shown</th><th>Bets</th><th>Promised</th><th>Actual return</th><th>Likely range</th></tr></thead><tbody>${[["close", "Minutes before tip-off"], ["early", "5 to 9 hours before"]].map(([k, w]) => P[k].table.filter(r => r.n && r.floor >= .05).map(r => `<tr><td>${w}</td><td>+${pc(r.floor)} or more</td><td>${n0(r.n)}</td><td>${sg(r.claimed, v => pc(v, 1))}</td><td>${sg(r.realized, v => pc(v, 1))}</td><td class="mute">${r.lo < 0 ? "−" : "+"}${pc(Math.abs(r.lo))} to ${r.hi < 0 ? "−" : "+"}${pc(Math.abs(r.hi))}</td></tr>`).join("")).join("")}</tbody></table></div>` : ""}`);
}

/* ------------------------------------------------ combos */
let K = null, kg = null, picks = [], kr = null, kmsg = "", odds = "";
async function loadCombos() { try { K = await api("/api/combos"); kmsg = ""; } catch (e) { kmsg = e.message; } drawCombos(); }
const decimal = s => { s = String(s).trim().toLowerCase().replace(/[x,\s]/g, ""); const v = parseFloat(s); return !isFinite(v) ? null : /^[+-]/.test(s) ? (v >= 100 ? 1 + v / 100 : v <= -100 ? 1 - 100 / v : null) : v > 1 && v < 1000 ? v : null; };
const am = a => (a > 0 ? "+" : "−") + n0(Math.abs(a)), pct1 = v => pc(v, 1), sgn = v => sg(v, pct1), rng = r => r.lo == null ? "too few wins to say" : `${r.lo < 0 ? "−" : "+"}${pct1(Math.abs(r.lo))} to ${r.hi < 0 ? "−" : "+"}${pct1(Math.abs(r.hi))}`;
async function reprice() {
  kr = null; kmsg = "";
  if (picks.length > 1) { if (SNAP) kmsg = "Pricing runs in the live terminal. This is a read-only copy."; else try { kr = await api("/api/combos/price", { picks: picks.map(p => ({ ticker: p[0], side: p[1] })) }); } catch (e) { kmsg = e.message; } }
  drawCombos();
}
function verdict() {
  const d = decimal(odds);
  if (!kr) return "";
  if (!d) return odds ? "Type odds like +900 or 10x." : "";
  const ev = kr.p * d - 1;
  return `${sgn(ev)} EV at ${d.toFixed(2)}x. ${ev > .4 ? "That's too good to be normal. Check for a typo, a scratched player or stale odds before trusting it." : ev >= .15 ? "That clears your 15% bar." : ev > 0 ? "Better than fair, but short of 15%." : "Pass."}`;
}
const LINK = { "favorite|total": "Favorite covers + over", "team margin": "Player + own team winning", total: "Player + game total over", "same player": "Same player", teammates: "Teammates", opponents: "Opponents" }, ST = { PTS: "points", REB: "rebounds", AST: "assists", "3PT": "threes" };
const linkName = k => { const [a, ...r] = k.split("|"); return LINK[k] || `${LINK[a]}: ${r.map(x => ST[x]).join(" and ")}`; };
function drawCombos() {
  const el = $("v-combos");
  if (!K) return set(el, `<p class="mute">${esc(kmsg || "Loading the legs.")}</p>`);
  if (document.activeElement?.id === "kodds") return;
  const g = K.games.find(x => x.id === kg) || K.games[0], T = K.test, has = t => picks.find(p => p[0] === t)?.[1], by = {};
  for (const x of g?.legs || []) (by[x.group] ||= []).push(x);
  const legRow = x => `<tr class="${has(x.ticker) ? "hit" : ""}"><td>${lab(x.label)}</td>${["yes", "no"].map(s => `<td><button class="px ${s === "yes" ? "y" : "n"}" aria-pressed="${has(x.ticker) === s}" data-leg="${esc(x.ticker)}" data-side="${s}">${pc(s === "yes" ? x.p : 1 - x.p)}</button></td>`).join("")}</tr>`;
  const build = (b, i, k) => `<tr><td>${b.legs.map(l => lab(l.label)).join("<br>")}<br><span class="mute">${esc(b.game)}</span></td><td>${pct1(b.p)}</td><td class="mute">${pct1(b.alone)}</td><td>${b.lift.toFixed(2)}x</td><td>${am(b.need.american)}<br><span class="mute">${c(b.need.kalshi, 1)} on Kalshi</span></td><td><button class="px" data-build="${k}:${i}">Load</button></td></tr>`;
  const links = Object.entries(K.corr.nba?.table || {}).filter(([, v]) => Math.abs(v.r) >= .04).sort((a, b) => b[1].r - a[1].r), chk = K.corr.nba?.check || [];
  set(el, `<h2>Price a combo</h2><p class="mute">Pick legs that you're offered as one bet. The chances are Kalshi's own prices, joined using how these stats really moved together this season.</p>
    ${g ? `<div class="kgrid"><div><label class="small" for="kgame">Game</label><select id="kgame">${K.games.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? "selected" : ""}>${esc(x.name)}, ${when(x.start)}</option>`).join("")}</select>
      ${Object.entries(by).map(([n, r], i) => `<details ${i < 1 || r.some(x => has(x.ticker)) ? "open" : ""}><summary>${esc(n)}</summary><div class="scroll"><table><thead><tr><th>Leg</th><th>Happens</th><th>Doesn't</th></tr></thead><tbody>${r.sort((a, b) => (a.var + (a.stat || "") + (a.home ?? "")).localeCompare(b.var + (b.stat || "") + (b.home ?? "")) || (a.strike || 0) - (b.strike || 0)).map(legRow).join("")}</tbody></table></div></details>`).join("")}</div>
    <div class="kcard"><h3>${picks.length} leg${picks.length === 1 ? "" : "s"}</h3>${kr ? `<ul>${kr.legs.map(l => `<li>${lab(l.label)} <span class="mute">${pc(l.p)}</span></li>`).join("")}</ul>` : `<p class="mute">Pick two or more. Legs from different games are fine.</p>`}
      <p role="status" class="${kmsg ? "live" : ""}">${esc(kmsg)}</p>
      ${kr ? `<dl><dt>True chance</dt><dd>${pct1(kr.p)}</dd><dt>If you just multiply</dt><dd>${pct1(kr.alone)}</dd><dt>Links change it by</dt><dd>${kr.lift.toFixed(2)}x</dd><dt>Take it at</dt><dd>${am(kr.need.american)} or better</dd><dt>On Kalshi</dt><dd>${c(kr.need.kalshi, 1)} or less</dd></dl>
        <label for="kodds">Odds you were offered</label><input id="kodds" value="${esc(odds)}" placeholder="+900 or 10x" autocomplete="off"><p id="kev">${verdict()}</p>
        <button id="kladder" class="px">Use as the next ladder bet, on paper</button>
        ${kr.pairs.length ? `<h3>What's linked</h3><ul>${kr.pairs.map(p => `<li>${lab(p[1])} and ${lab(p[2])} <b>${p[0] > 0 ? "help" : "hurt"}</b> <span class="mute">${p[0] > 0 ? "+" : "−"}${Math.abs(p[0]).toFixed(2)}</span></li>`).join("")}</ul>` : `<p class="mute">None of these legs are linked, so multiplying is right.</p>`}` : ""}
      ${picks.length ? `<button id="kclear" class="px">Clear</button>` : ""}</div></div>` : `<p class="mute">No upcoming game has legs priced yet.</p>`}
    <h2>Builds for your ladder</h2><p class="mute">The strongest links on the board near each payout. These are only bets if someone offers you the odds shown. Kalshi's sellers price links in, so expect less from them.</p>
    ${[["10", "First hit, 10x"], ["12", "Second hit, 12x"]].map(([k, n]) => `<h3>${n}</h3>${(K.builds[k] || []).length ? `<div class="scroll blk"><table class="top"><thead><tr><th>Legs</th><th>True chance</th><th>Multiplied</th><th>Links</th><th>Needs, for +15%</th><th></th></tr></thead><tbody>${K.builds[k].map((b, i) => build(b, i, k)).join("")}</tbody></table></div>` : `<p class="mute">None found yet. This refreshes every two minutes while props are open.</p>`}`).join("")}
    ${T ? `<h2>Did real combos pay?</h2><p class="mute">${n0(T.n)} NBA combos that people bought on Kalshi over ${T.days} evenings, at the price they paid plus the fee.${T.charged ? ` Sellers already charged for about ${pc(Math.max(0, T.charged.share))} of the link between legs, then added about ${pc(T.charged.markup)} on top.` : ""}</p>
      <div class="scroll blk"><table><thead><tr><th>Combos</th><th>Count</th><th>Average price</th><th>Our chance</th><th>Actually hit</th><th>Return</th><th>Likely range</th></tr></thead><tbody>${T.groups.filter(r => r.n).map(r => `<tr><td>${esc(r.name)}</td><td>${n0(r.n)}</td><td>${c(r.paid, 1)}</td><td>${pct1(r.fair)}</td><td>${pct1(r.hit)}</td><td>${sgn(r.ret)}</td><td class="mute">${rng(r)}</td></tr>`).join("")}</tbody></table></div>
      <h3>If you only bought the ones we liked</h3><div class="scroll blk"><table><thead><tr><th>EV we'd have shown</th><th>Count</th><th>Promised</th><th>Return</th><th>Likely range</th></tr></thead><tbody>${T.floors.filter(r => r.n).map(r => `<tr><td>+${pc(r.floor)} or more</td><td>${n0(r.n)}</td><td>${sgn(r.promised)}</td><td>${sgn(r.ret)}</td><td class="mute">${rng(r)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <h2>What moves together</h2><p class="mute">Measured over ${n0(K.corr.nba?.player_games)} NBA games this season. +1 is lockstep, 0 is unrelated, minus means one makes the other less likely.</p>
    <div class="scroll blk"><table><thead><tr><th>Pair</th><th>Link</th></tr></thead><tbody>${links.map(([k, v]) => `<tr><td>${esc(linkName(k))}</td><td>${sg(v.r, x => x.toFixed(2))}</td></tr>`).join("")}</tbody></table></div>
    ${chk.length ? `<h3>Does it hold up?</h3><p class="mute">Correlations learned from the first 60% of the season, then tested on made-up combos from later games.</p><div class="scroll blk"><table><thead><tr><th>Links change it by</th><th>Combos</th><th>Multiplying says</th><th>We say</th><th>Actually hit</th></tr></thead><tbody>${chk.map(r => `<tr><td>${r.hi > 5 ? `${r.lo}x or more` : r.lo ? `${r.lo}x to ${r.hi}x` : `under ${r.hi}x`}</td><td>${n0(r.n)}</td><td>${pct1(r.alone)}</td><td>${pct1(r.ours)}</td><td>${pct1(r.hit)} <span class="mute">±${pct1(r.se)}</span></td></tr>`).join("")}</tbody></table></div>` : ""}`);
}
document.addEventListener("input", e => { if (e.target.id === "kodds") { odds = e.target.value; $("kev").innerHTML = verdict(); } });
document.addEventListener("change", e => { if (e.target.id === "kgame") { kg = e.target.value; e.target.blur(); drawCombos(); } });

/* ------------------------------------------------ loop and events */
function draw() {
  if (!S) return;
  drawTop();
  if (view === "nba" || view === "cfp") { drawSlate(); drawBracket(); drawDetail(); drawFutures(); if (T.ticker && $("calc")) { const b = $("go"); if (!b._sure) calc(); } }
  if (view === "signals") drawSignals();
  if (view === "model") drawModel();
  if (view === "plays") drawPlays();
  if (view === "combos" && !K) drawCombos();
  if (view === "account") drawAccount();
}
async function tick() {
  try { S = await api("/api/state"); down = false; } catch { down = true; }
  if (S) {
    const first = !T.ticker && !$("v-game").hidden;
    if (!$("v-game").hidden) { ensurePick(); if (first && game()?.k) aim(); }
    draw();
    const g = game && !$("v-game").hidden && game();
    if (g) loadHistory(g);
  }
  if (!SNAP) setTimeout(tick, 4000);
}
document.addEventListener("click", async e => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.game) { pick[view] = d.game; aim(); draw(); if (innerWidth < 760 || b.classList.contains("bx")) $("detail").scrollIntoView(); }
  else if (d.lad) { ladder = d.lad; drawDetail(); }
  else if ("tside" in d) { T.side = d.side; const f = find(T.ticker), p = d.side === "yes" ? f.q.ask : f.q.bid && 1 - f.q.bid; if (p) $("lim").value = +(p * 100).toFixed(1); calc(); }
  else if (d.venue) { T.venue = d.venue; calc(); loadBook(); }
  else if (d.t) {
    if (d.go) { const v = d.lg === "cfb" ? "cfp" : "nba"; pick[v] = d.go; if (view !== v) { history.pushState(null, "", "#" + v); route(); } }
    choose(d.t, d.side, d.p, d.n); draw();
    if (innerWidth < 1120 || b.closest("#futures")) $("ticket").scrollIntoView({ block: "center" });
  }
  else if (d.leg) { const i = picks.findIndex(p => p[0] === d.leg), same = i >= 0 && picks[i][1] === d.side; if (i >= 0) picks.splice(i, 1); if (!same) picks.push([d.leg, d.side]); reprice(); }
  else if (d.build) { const [k, i] = d.build.split(":"), x = K.builds[k][i]; picks = x.picks.map(p => [...p]); kg = K.games.find(g => g.legs.some(l => l.ticker === picks[0][0]))?.id ?? kg; if (SNAP) { kr = x; drawCombos(); } else await reprice(); scrollTo({ top: 0 }); }
  else if (b.id === "kclear") { picks = []; odds = ""; reprice(); }
  else if (b.id === "kladder") { const v = decimal(odds); try { if (!v) throw Error("Enter the odds you were offered first."); const r = await api("/api/combos/ladder", { picks: picks.map(p => ({ ticker: p[0], side: p[1] })), pays: v }); kmsg = `Ladder bet placed on paper: ${usd(r.stake)} to win back ${usd(r.pays)}.`; } catch (x) { kmsg = x.message; } drawCombos(); }
  else if (d.lb) { b.disabled = true; try { const r = await api("/api/plays/bet", { ticker: d.lb, side: d.side }); fmsg = `Bought ${n0(r.count)} at ${c(r.price)} for ${usd(r.cost)}. Pays ${usd(r.pays, 0)} if it hits.`; } catch (x) { fmsg = x.message; } loadPlays(); }
  else if (b.id === "go") submit();
  else if (d.halt) { try { await api("/api/halt", { on: d.halt === "1" }); S = await api("/api/state"); draw(); } catch (x) { $("amsg").textContent = x.message; } }
  else if (d.cancel) { b.disabled = true; try { await api(`/api/cancel/${d.cancel}?ticker=${encodeURIComponent(d.ct)}`, {}); await loadAccount(); } catch (x) { $("amsg").textContent = x.message; b.disabled = false; } }
});
document.addEventListener("input", e => { if (["qty", "lim"].includes(e.target.id)) calc(); });
document.addEventListener("submit", async e => {
  e.preventDefault();
  const m = $("kmsg"); m.textContent = "Checking with Kalshi demo.";
  try { const r = await api("/api/key", { key_id: $("kid").value, pem: $("pem").value }); $("pem").value = ""; m.textContent = `Connected. Demo balance: ${usd(+r.balance.balance_dollars)}.`; loadAccount(); }
  catch (x) { m.textContent = x.message; }
});
addEventListener("hashchange", route);
addEventListener("resize", () => { if ($("hist")) { $("hist")._h = null; drawHistory(); } });
setInterval(() => { if (!SNAP && T.ticker && !$("v-game").hidden && !document.hidden) loadBook(); }, 5000);
setInterval(() => { if (!SNAP && view === "account") loadAccount(); if (!SNAP && view === "plays" && !document.hidden) loadPlays(); if (!SNAP && view === "combos" && !document.hidden && !picks.length) loadCombos(); }, 15000);
route(); tick();
}
