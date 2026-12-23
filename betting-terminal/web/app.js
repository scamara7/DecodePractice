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
const lab = s => esc(Bets.plain(s));
const bare = l => l.replace(/ \([^()]*-[^()]*\)$/, "");
const buyNo = x => x.side === "no" && x.label.startsWith("Not: ") ? `Buy No on ${esc(bare(x.label.slice(5)))}. ` : "";       // how the bet is listed on Kalshi
const feeOf = p => .07 * p * (1 - p);
const SNAP = window.SNAPSHOT;                       // set only in the phone page, where prices don't update
const NOW = SNAP ? "in these prices" : "right now";
const and = l => l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`;

async function api(path, body) {
  if (SNAP) {
    if (body) throw Error("The phone page can't place orders. Run the terminal on your computer for that.");
    if (path in SNAP) return SNAP[path];
    throw Error("Not included in this snapshot. Run the terminal to load it live.");
  }
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(typeof j.detail === "string" ? j.detail : "The terminal couldn't do that.");
  return j;
}

const PAGES = ["plays", "dogs", "combos", "tracker", "theories", "signals", ...(SNAP ? [] : ["account"]), "model"];       // orders and the paper account need the terminal
if (SNAP) document.querySelector('nav a[href="#account"]').remove();
let S = null, P = null, view = "plays", ladder = "spreads", down = false;
const pick = { nba: null, cfp: null };
const T = { ticker: null, side: "yes", venue: "paper", label: "" };
const set = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };   // leave the DOM alone when nothing changed
const lg = () => view === "cfp" ? "cfb" : "nba";
const games = () => S.desks[lg()].games;
const game = () => games().find(g => g.id === pick[view]);

function route() {
  const h = location.hash.slice(1);
  view = ["nba", "cfp", ...PAGES].includes(h) ? h : "plays";
  if (view === "nba" || view === "cfp") document.body.dataset.desk = view;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("v-game").hidden = !["nba", "cfp"].includes(view);
  for (const v of PAGES) $("v-" + v).hidden = view !== v;
  const nav = document.querySelector("nav"), on = nav.querySelector("[aria-current]");
  if (on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  scrollTo(0, 0);
  if (view === "account") loadAccount();
  if (view === "plays") loadPlays();
  if (view === "combos") loadCombos();
  if (view === "dogs") loadDogs();
  if (view === "tracker") loadBets();
  if (view === "theories") loadTheories();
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
  set($("feeds"), SNAP ? `<span>Prices saved ${esc(when(S.at))}. Not live.</span>` : Object.entries(N).map(([k, n]) => {
    const h = S.health[k], wait = k === "kalshi" ? Object.entries(S.jobs).filter(([j, v]) => /^(game|spread|total|futures)_/.test(j) && v.error).length : 0;
    if (h && wait) return `<span class="off"><i></i>${n}: ${wait} of 8 feeds retrying</span>`;
    return `<span class="${h?.ok ? "" : "off"}"><i></i>${n}${h?.ok ? "" : h?.error ? ": " + esc(h.error) : ": waiting"}</span>`;
  }).join(""));
  const b = $("banner"), msg = down ? "Lost contact with the terminal. Prices below are old. Is it still running?" : S.halted ? "Trading is halted. Turn it back on under Account." : "";
  b.hidden = !msg; b.textContent = msg;
}

/* Says so when one of Kalshi's boards never loaded, so an empty list isn't taken for a full search. */
function missing(...more) {
  const F = { game_nba: "NBA winners", spread_nba: "NBA spreads", total_nba: "NBA totals", game_cfb: "football winners", spread_cfb: "football spreads", total_cfb: "football totals", props_kalshi: "NBA player lines" };
  const gone = Object.entries(F).filter(([k]) => (more.includes(k) || k !== "props_kalshi") && !S?.jobs[k]?.at).map(([, n]) => n);
  return S && gone.length ? `<p class="live">Kalshi's prices for ${and(gone)} ${SNAP ? "are missing from this update" : "haven't loaded yet"}, so nothing here has checked them.</p>` : "";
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
  if (!rows.length && !S.jobs[`${ladder === "spreads" ? "spread" : "total"}_${lg()}`]?.at) return `<p class="mute">Kalshi's ${ladder === "spreads" ? "spread" : "total"} prices ${SNAP ? "weren't saved in this update" : "haven't loaded yet"}.</p>`;
  if (!rows.length) return `<p class="mute">No ${ladder === "spreads" ? "spread" : "total"} markets are quoting ${NOW}.</p>`;
  return `<div class="scroll"><table><thead><tr><th>Market</th><th>Buy yes</th><th>Buy no</th><th>Fair</th><th>Edge</th><th class="alone">24h volume</th></tr></thead><tbody>${rows.map(r => {
    const y = r.fair == null || !r.ask ? null : r.fair - r.ask - feeOf(r.ask), n = r.fair == null || !r.bid ? null : r.bid - r.fair - feeOf(r.bid), e = y == null || n == null ? null : Math.max(y, n);
    return `<tr class="${g.signals.some(s => s.ticker === r.ticker) ? "hit" : ""}"><td>${esc(r.home === undefined ? "Over " + r.strike : (r.home ? g.home : g.away).name + " −" + r.strike)}</td>
      <td><button class="px y" data-t="${esc(r.ticker)}" data-side="yes" data-p="${r.ask}">${c(r.ask)}</button></td><td><button class="px n" data-t="${esc(r.ticker)}" data-side="no" data-p="${r.bid ? (1 - r.bid).toFixed(4) : ""}">${c(r.bid && 1 - r.bid)}</button></td>
      <td>${c(r.fair, 1)}</td><td>${e == null ? "–" : `${sg(e, v => c(v, 1))} ${y > n ? "yes" : "no"}`}</td><td class="mute alone">${n0(r.volume)}</td></tr>`;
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
    ${g.k ? `<div class="blk scroll"><table><thead><tr><th>To win</th><th>Buy yes</th><th>Buy no</th><th>Fair</th><th>Offered</th><th class="alone">24h volume</th></tr></thead><tbody>${[["away", g.fair && 1 - g.fair], ["home", g.fair]].map(([s, f]) => { const q = g.k[s];
      return `<tr><td><b>${esc(g[s].name)}</b></td><td><button class="px y" data-t="${esc(q.ticker)}" data-side="yes" data-p="${q.ask}">${c(q.ask)}</button></td><td><button class="px n" data-t="${esc(q.ticker)}" data-side="no" data-p="${q.bid ? (1 - q.bid).toFixed(4) : ""}">${c(q.bid && 1 - q.bid)}</button></td><td>${c(f || null, 1)}</td><td class="mute">${n0(q.ask_size)}</td><td class="mute alone">${n0(q.volume)}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="blk mute">Kalshi has no open market for this game.</p>`}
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
    ${SNAP ? `<button class="go" id="tlog">Log this bet in Tracker</button><p id="msg" class="mute">This page can't place bets. Buy it on Kalshi, then log it here.</p>`
      : `<div class="seg" role="group" aria-label="Account"><button data-venue="paper">Paper</button><button data-venue="demo">Kalshi demo</button></div>
    <button class="go" id="go"></button><p id="msg" role="status"></p>`}<div class="book" id="book"></div>`;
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
  if (!b) return;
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
    <td>${pc(r.model, 1)}</td><td><button class="px y" data-t="${esc(r.ticker)}" data-side="yes" data-p="${r.ask ?? ""}" data-n="1">${c(r.ask)}</button></td><td><button class="px n" data-t="${esc(r.ticker)}" data-side="no" data-p="${r.bid ? (1 - r.bid).toFixed(4) : ""}" data-n="1">${c(r.bid && 1 - r.bid)}</button></td><td>${r.gap == null ? "–" : `${r.gap > 0 ? "+" : r.gap < 0 ? "−" : ""}${c(Math.abs(r.gap), 1)}`}</td></tr>`).join("")}</tbody></table></div></div>`;
}
function drawFutures() {
  const nba = view === "nba", f = nba ? S.desks.nba.futures : S.desks.cfb.cfp, t = f?.tables;
  if (!t) return set($("futures"), nba ? `<p class="mute">Simulating the season. This takes a minute after startup.</p>` : "");
  set($("futures"), `<h2>${nba ? "Season futures" : "Playoff futures"}</h2><p class="mute">Gap is our model minus Kalshi's price. Our model has done worse than the betting prices, so a big gap usually means it's missing something, like an injury or a trade. It isn't a signal.${nba ? ` The model plays out the ${n0(f.games_left)} remaining games and the playoffs ${n0(f.sims)} times.` : ""}<span class="cmpc"> Bars are the model, the white tick is Kalshi's price.</span></p>
    <div class="fg">${nba ? futTable("NBA champion", t.title) + futTable("East champion", t.east, 8) + futTable("West champion", t.west, 8) + futTable("Season wins, widest gaps", t.wins, 12) : futTable("National champion", t.title) + futTable("Reaches the final", t.final) + futTable("Reaches the semifinals", t.semi) + futTable("Title game matchup", t.matchup)}</div>`);
}

/* ------------------------------------------------ signals, model, account */
function drawSignals() {
  const L = { nba: "NBA", cfb: "CFB" }, a = S.arbs, n = S.signals.length;
  set($("v-signals"), `<h2>${n ? `${n} price${n > 1 ? "s" : ""} better than fair` : `Nothing worth buying ${NOW}`}</h2>${missing()}
    ${n ? `<p class="mute">Each beats our fair price by at least a cent after Kalshi's fee. Sizes are quarter Kelly, capped at ${pc(S.limits.order)} of bankroll. Press one to see it in its game.</p>
    <div class="blk">${S.signals.slice(0, 40).map(s => sigBtn(s, `${L[s.league]} ${s.match}, ${when(s.start)}`)).join("")}</div>`
      : `<p class="mute">No price we checked beats our fair price by a cent after the fee. ${SNAP ? "Ask Claude for fresh prices closer to tip-off." : "Check back near tip-off, or when injury news lands."}</p>`}
    ${S.near.length ? `<h2>Closest to fair</h2><p class="mute">The best price in each game. After fee is what you'd gain on a $1 contract, so a minus means the fee costs more than the discount.</p><div class="scroll blk"><table class="top pairs"><thead><tr><th>Bet</th><th>Price</th><th>Fair</th><th>After fee</th></tr></thead><tbody>${S.near.map(x => `<tr><td>${lab(bare(x.label))}<small>${buyNo(x)}${esc(x.match)}</small></td><td>${c(x.price)}</td><td>${c(x.fair, 1)}</td><td>${sg(x.ev, v => c(v, 1))}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <h2>${a.length ? `${a.length} locked-in price conflict${a.length > 1 ? "s" : ""}` : "No price conflicts"}</h2>
    <p class="mute">Sets of Kalshi markets that contradict each other, so buying every leg pays more than it costs. You have to fill all the legs; one leg alone is just a bet. A cancelled game can settle legs at different prices.</p>
    <div class="blk">${a.slice(0, 40).map(x => `<div class="arb"><b>${esc(x.title)}</b><b class="ev">+${c(x.profit, 1)} a set, ${usd(x.total)} available</b><span class="tag">${x.legs.map(l => `${l.side === "yes" ? "Yes" : "No"} on ${esc(l.label)} at ${c(l.price)}`).join(" + ")}. ${esc(x.why)}</span><span class="tag">${pc(x.roi, 1)} on ${c(x.cost, 1)}</span></div>`).join("")}</div>`);
}
function drawModel() {
  const NM = { nba: "NBA", cfb: "College football" };
  const quiet = Object.values(S.backtest).every(b => !(b.lam > 0));
  set($("v-model"), `<h2>${quiet ? "Our own ratings don't beat the betting prices" : "What our own ratings have earned"}</h2><p>${quiet ? "So fair prices don't use them. They come from Kalshi, DraftKings and Polymarket together." : "They move a fair price only as far as they've proved they should."}</p><p class="mute">Tested game by game, using only what was known that morning.</p><div class="two blk">${Object.entries(S.backtest).map(([k, b]) => {
    if (!b.out_of_sample) return `<div><h3>${NM[k]}</h3><p class="mute">No backtest saved. Run <code>python -m edge.backtest ${k}</code>.</p></div>`;
    const v = b.vs_kalshi?.n ? b.vs_kalshi : b.out_of_sample, R = [["Kalshi close", "kalshi"], ["DraftKings close", "dk"], ["Our ratings", "model"]];
    return `<div><h3>${NM[k]}, this season</h3><p style="margin-top:8px">${b.lam > 0 ? `The model gets <b>${pc(b.lam)}</b> of the weight against the market.` : `The model gets <b>no weight</b> in fair prices.`} Fitted on ${n0(b.fit_games)} games from last season: best weight ${pc(b.lam_raw)}, with a 90% range of ${pc(b.lam_ci[0])} to ${pc(b.lam_ci[1])}.${b.lam > 0 ? ` Blending it in also beat DraftKings' close this season.` : b.lam_ci[0] > 0 ? " That looked promising, but blending it in did worse than DraftKings' close this season, so it stays off." : " The range includes zero, so it hasn't proved it knows anything the market doesn't."}</p>
      <details class="blk"><summary>The scores</summary><p class="mute">Lower log loss is better. A coin flip scores 0.693.</p><table><thead><tr><th>Forecaster</th><th>Log loss</th><th>Brier</th></tr></thead><tbody>${R.filter(r => v[r[1]]).map(r => `<tr><td>${r[0]}</td><td>${v[r[1]].logloss.toFixed(4)}</td><td>${v[r[1]].brier.toFixed(4)}</td></tr>`).join("")}</tbody></table>
      <p class="small mute" style="margin-top:6px">${v.n} games${v.kalshi ? " with all three prices" : ""}.</p>
      ${b.calibration.length ? `<h3 style="margin-top:24px">When Kalshi said X, how often did it happen?</h3><table><thead><tr><th>Closing price</th><th>Won</th><th>Games</th></tr></thead><tbody>${b.calibration.map(r => `<tr><td>${pc(r.price)}</td><td>${pc(r.won)}</td><td>${r.n}</td></tr>`).join("")}</tbody></table>` : ""}
      <h3 style="margin-top:24px">Alternate lines: what we said, what happened</h3><div class="scroll"><table><thead><tr><th>Off the close</th><th>Spread said</th><th>Hit</th><th>Total said</th><th>Hit</th></tr></thead><tbody>${b.ladder_check.spread.map((r, i) => { const t = b.ladder_check.total[i]; return `<tr><td>${r.off > 0 ? "+" : "−"}${Math.abs(r.off)} points</td><td>${pc(r.said)}</td><td>${pc(r.hit)}</td><td>${pc(t.said)}</td><td>${pc(t.hit)}</td></tr>`; }).join("")}</tbody></table></div><p class="small mute" style="margin-top:6px">${b.ladder_check.n} games this season, priced with curves fitted on last season.</p></details></div>`; }).join("")}</div>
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
async function loadPlays() {
  if (SNAP) cloudDisk(); else if (!B) await loadBets();
  try { F = await api("/api/plays"); } catch (e) { fmsg = e.message; }
  drawPlays();
}
const x2 = v => v.toFixed(v >= 5 ? 0 : 2) + "x", p1 = p => pc(p, p < .1 ? 1 : 0), payOf = p => 1 / (p + feeOf(p));                 // what $1 comes back as
const plus = (v, f) => (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v)), one = n => "1 in " + n0(n < 20 ? n : n < 60 ? Math.round(n) : Math.round(n / 10) * 10);
/* A measured return gets a color only when its likely range is clear of zero. */
const shown = r => r.lo == null || r.lo <= 0 && r.hi >= 0 ? plus(r.ret, pct1) : sgn(r.ret), near = v => plus(Math.round(v * 100), n => n + "%"), span = r => r.lo == null ? "too few to say" : `${near(r.lo)} to ${near(r.hi)}`;
const playRows = (r, go) => `<div class="scroll"><table class="top pairs"><thead><tr><th>Bet</th><th>Price</th><th>Fair</th><th>EV</th>${go ? "<th></th>" : ""}</tr></thead><tbody>${r.map(p => `<tr class="${p.play ? "hit" : ""}"><td>${lab(p.label)}<small>${buyNo(p)}${when(p.start)}${p.size >= 1 ? `. ${n0(p.size)} on offer` : ""}</small></td><td>${c(p.price)}</td><td>${c(p.fair, 1)}</td><td>${sg(p.roi, pct1)}</td>${go ? `<td>${p.play ? `<button class="px" data-l${SNAP ? "l" : "b"}="${esc(p.ticker)}" data-side="${p.side}">${SNAP ? "Log it" : "Place on paper"}</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
/* What a run does next, in words. L comes from the bets in Tracker, or from the terminal's own paper run. */
function nextStep(L) {
  const shots = Math.ceil(L.balance / { first: 250, second: 500 }[L.step] - 1e-9), small = "A bet that pays under 1.15x can't be 15% ahead, even if it always wins.";
  return [`Next: ${usd(L.stake, 0)} at about ${x2(L.payout)}${L.target ? `, to reach ${usd(L.target, 0)}` : ""}`,
    L.target ? `This one is all in.${L.skip ? ` It skips ${usd(L.skip, 0)}, which is too close to bet for. ${small}` : ""}` : (L.skip ? `You're close enough to ${usd(L.skip, 0)} to skip that all-in bet. ${small} ` : "")
      + (L.step === "first" && shots === 4 ? "You get four of these shots." : L.step === "second" && shots === 7 ? `You get seven of these shots: six at $500, then the last ${usd(L.balance - 3000, 0)}.` : `${shots === 1 ? "One shot" : `${shots} shots`} left.`)];
}
function drawPlays() {
  const el = $("v-plays");
  if (!F || SNAP && !B && !bmsg) return set(el, `<p class="mute">${esc(fmsg || (F ? "Loading the bets you logged." : "Checking the prices."))}</p>`);
  const own = Bets.ladder(B || []), R = SNAP ? own : F.run, P = F.props, C = F.costs?.rows || [], O = F.odds, all = O.real, cheap = F.cheap, big = R.step === "first" || R.step === "second", won100 = o => 1 / o.rungs.at(-1);
  const open = SNAP ? own.open && { what: own.open.what, line: `${usd(own.open.stake, 0)} at ${Bets.american(own.open.pays)}, pays ${usd(own.open.stake * own.open.pays, 0)}. Mark it won or lost in Tracker, and the next step shows here.` }
    : F.open && { what: Bets.plain(F.open.label), line: `${usd(F.open.cost)} at ${c(F.open.price)}, pays ${usd(F.open.count, 0)}. The next step depends on this one.` };
  const [head, note] = nextStep(R), ended = SNAP && own.last && !own.open && own.balance === Bets.START ? (own.last === "done" ? "Your last attempt made it to " + usd(own.end, 0) + ". " : "Your last attempt ran out, so this is a new one. ") : "";
  const list = !SNAP ? F.now : big ? F.scan[R.step].best : (F.climbs || []).filter(p => payOf(p.price) <= R.payout * 1.1 && payOf(p.price) >= Math.max(1.01, R.payout * .95)).sort((a, b) => b.roi - a.roi).slice(0, 6), good = list.filter(p => p.play).length;
  const names = { first: "First hit, about 10x", second: "Second hit, about 12x", climb: "Climb, 1.28x to 1.75x" }, cols = [["real", "Real returns"], ["fair", "Fair bets"], ["edge", "+15% each time"]].filter(([k]) => O[k]);
  const reach = (n, f) => `<tr><td>${n}</td>${cols.map(([k]) => `<td>${p1(f(O[k]))}</td>`).join("")}</tr>`;
  set(el, `<h2>${open ? `Waiting on ${esc(open.what)}` : head}</h2>
    <p>${open ? open.line : `${ended}${note} ${SNAP ? own.used ? `${usd(R.balance, 0)} left, from the bets you logged in Tracker.` : "Log your bet in Tracker with the ladder box ticked, and this moves to the next step." : `Attempt ${F.runs}, balance ${usd(R.balance, 0)}, paper money.`}`}</p>
    ${SNAP && bmsg ? `<p class="live">${esc(bmsg)}</p>` : ""}${!SNAP && own.used ? `<p class="mute">Your own ladder, from Tracker: ${own.open ? `waiting on ${esc(own.open.what)}.` : `${usd(own.balance, 0)} left. ${nextStep(own)[0]}.`}</p>` : ""}
    <ol class="rungs">${[F.start, F.base, ...F.rungs].map(m => `<li class="${R.balance * Bets.SMALL > m ? "on" : ""}">$${m / 1000}K</li>`).join("")}</ol>
    <p role="status" class="${fmsg ? "live" : ""}">${esc(fmsg)}</p>
    <p><b>$100,000 is a long shot.</b> If every bet is fairly priced, about ${one(won100(O.fair))} attempts gets there.${all ? ` At what single Kalshi contracts have really returned, it's about ${one(won100(all))}.` : ""} With a 15% edge every time it would be ${one(won100(O.edge))}, and nothing we've tested has kept an edge like that.</p>
    ${open ? "" : `<h2>${good ? `${good} bet${good > 1 ? "s" : ""} qualif${good > 1 ? "y" : "ies"} for this step` : `Nothing qualifies ${NOW}. Don't bet yet.`}</h2>${missing()}
      <p class="mute">${big ? "This step needs +15% EV, which is what you'd expect to gain per dollar after the fee." : "All-in bets need +15% EV, or +10% when two outside prices agree on a winner. The +10% bar is untested: in seven weeks of real prices it only came up on long shots."}</p>
      ${big ? `<p style="margin-top:10px">A combo can be your ${x2(R.payout)} shot too. <a href="#dogs">Dogs</a> and <a href="#combos">Combos</a> show the odds to hold out for.${cheap ? ` Be careful on Kalshi: the ${n0(cheap.n)} real combos we rated fair or better lost ${pc(-cheap.ret)}.` : ""}</p>` : ""}
      ${list.length ? `<h3>${good ? "Best prices" : "Closest"}</h3>${playRows(list.slice(0, 6), good > 0)}` : `<p class="mute">No price ${NOW} pays the right amount.</p>`}`}
    <h2>Chance of getting there</h2><p class="mute">For one $1,000 attempt. Most attempts end at zero.${all ? " Real returns uses what single contracts at these prices have paid back this season." : ""}</p>
    <div class="scroll blk"><table class="top pairs"><thead><tr><th>Reach</th>${cols.map(([, n]) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${reach("First hit", o => o.first)}${reach("On to the 12x shots", o => o.base)}${reach("Second hit", o => o.second)}${F.rungs.map((r, i) => reach(usd(r, 0), o => o.rungs[i])).join("")}
      <tr><td>Average result, going for $100K</td>${cols.map(([k]) => `<td>${usd(O[k].mean, 0)}</td>`).join("")}</tr></tbody></table></div>
    ${C.length ? `<h2>What bets like these have really returned</h2><p class="mute">Single contracts: winners, spreads, totals, and player points, rebounds, assists and threes, an hour before ${n0(F.costs.games)} games this season. Combos: ones people really bought, at what they paid. All after fees. Under each return is its likely range, 90% of the time.</p>
    <div class="scroll blk"><table class="top pairs"><thead><tr><th>Step</th><th>Return</th><th>Hit</th><th>Needed</th></tr></thead><tbody>${C.map(r => `<tr><td>${{ first: "10x", second: "12x", climb: "Climb" }[r.step]}, ${esc(r.what)}<small>${n0(r.n)} bets</small></td><td>${shown(r)}<small>${r.lo != null && r.lo <= 0 && r.hi >= 0 ? "too few to say" : span(r)}</small></td><td>${pct1(r.hit)}</td><td>${pct1(r.cost)}</td></tr>`).join("")}</tbody></table></div>
    <p class="mute" style="margin-top:10px">All ${n0(F.costs.combos.n)} real combos together ${F.costs.combos.ret < 0 ? "lost" : "made"} ${pct1(Math.abs(F.costs.combos.ret))}.</p>` : ""}
    <h2>More</h2>
    <details class="grp"><summary><span>Prices for the other steps</span></summary>${Object.entries(F.scan).filter(([k]) => k !== R.step).map(([k, b]) => `<h3 class="blk">${names[k]}</h3>${b.best.length ? playRows(b.best.slice(0, 3)) : `<p class="mute">Nothing with a fresh fair price is in this range.</p>`}`).join("")}</details>
    ${P ? `<details class="grp"><summary><span>Why player props aren't priced here</span></summary><p class="mute">We replayed ${n0(P.games)} NBA games at real Kalshi prices, treating DraftKings' line as fair. Big gaps showed up, but they didn't pay what they promised, so ${P.weight ? `only ${pc(P.weight)} of each gap is trusted` : "we don't count the gap as EV"}.</p>
    <div class="scroll blk"><table class="top pairs"><thead><tr><th>EV shown</th><th>Really returned</th><th>Promised</th><th>Bets</th></tr></thead><tbody>${[["close", "Minutes before tip-off"], ["early", "5 to 9 hours before"]].map(([k, w]) => P[k].table.filter(r => r.n && r.floor >= .05).map(r => `<tr><td>+${pc(r.floor)} or more<small>${w}</small></td><td>${shown({ ret: r.realized, lo: r.lo, hi: r.hi })}<small>${span(r)}</small></td><td>${plus(r.claimed, pct1)}</td><td>${n0(r.n)}</td></tr>`).join("")).join("")}</tbody></table></div></details>` : ""}
    <p class="mute" style="margin-top:22px">${F.seen ? `${n0(F.seen)} bet${F.seen > 1 ? "s have" : " has"}` : "No bet has"} qualified since we started counting on ${new Date(F.since * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.</p>`);
}

/* ------------------------------------------------ combos */
let K = null, kg = null, picks = [], kr = null, kmsg = "", odds = "", kturn = 0;                // a pick is [ticker, side, label]
const shut = new Set(), wide = new Set();                                                 // leg groups closed and opened by hand
const legs = () => new Map(K.games.flatMap(g => g.legs.map(l => [l.ticker, { ...l, start: g.start }])));
const side = (l, s) => Bets.plain(s === "yes" ? l.label : "Not: " + l.label);
const odd = (p, s = "yes") => { const v = Math.round(p * 1000); return (s === "yes" ? v : 1000 - v) / 10 + "%"; };                 // half cents stay, so the two sides add up to 100
async function loadCombos() {
  try { K = await api("/api/combos"); kmsg = ""; } catch (e) { kmsg = e.message; }
  if (K && picks.length) { settle(); await reprice(kmsg); } else drawCombos();
}
/* Legs come off the board when a game starts or a line moves. Says which ones went. */
function settle() {
  const on = legs(), gone = picks.filter(p => !on.has(p[0]));
  if (!gone.length) return;
  picks = picks.filter(p => on.has(p[0]));
  kmsg = `${and(gone.map(p => p[2] || "One leg"))} ${gone.length > 1 ? "aren't" : "isn't"} on the board any more, so ${gone.length > 1 ? "they're" : "it's"} out of this combo.`;
}
const decimal = Bets.odds, am = a => (a > 0 ? "+" : "−") + n0(Math.abs(a)), pct1 = v => pc(v, 1), sgn = v => sg(v, pct1);
async function reprice(said = "") {
  const turn = ++kturn;
  let got = null;
  kr = null; kmsg = said; stash();
  if (picks.length > 1) try { got = SNAP ? Pricer.price(picks, K.games, Object.fromEntries(Object.entries(K.corr).map(([k, v]) => [k, v.table]))) : await api("/api/combos/price", { picks: picks.map(p => ({ ticker: p[0], side: p[1] })) }); } catch (e) { if (turn === kturn) kmsg = e.message; }
  if (turn !== kturn) return;                                                             // a newer pick is already being priced
  kr = got; drawCombos();
}
/* EV as it's shown, so "+15.0%" can't fall short of 15% */
const clears = ev => Math.round(ev * 1000) >= 150;
function verdict() {
  const d = decimal(odds);
  if (!kr) return "";
  if (!d) return odds ? "Type odds like +900 or 10x." : "";
  const ev = kr.p * d - 1;
  return `${sgn(ev)} EV at ${d.toFixed(2)}x. ${ev > .4 ? "That's too good to be normal. Check for a typo, a scratched player or stale odds before trusting it." : clears(ev) ? "That clears your 15% bar." : ev > 0 ? "Better than fair, but short of 15%." : "Pass."}${ev >= 0 ? warnKalshi() : ""}`;
}
/* long combos have been the worst ones to buy */
const warnLong = () => { const g = K.test?.groups?.find(x => x.name.startsWith("6 or more")); return picks.length > 5 && g?.n >= 100 && g.ret < 0 ? `<p class="live">Real Kalshi combos with six or more legs lost ${pct1(-g.ret)}. Shorter ones lost much less.</p>` : ""; };
/* three numbers from one player are where our chance is shakiest */
const warnTriple = on => { const n = {}; for (const [t] of picks) { const l = on.get(t); if (l?.var === "stat") n[l.group] = (n[l.group] || 0) + 1; } return Math.max(0, ...Object.values(n)) > 2 ? `<p class="mute">Three stats from one player are the hardest to price. If we say 10%, the real chance could be 9% or 11%.</p>` : ""; };
/* our own record against Kalshi's combo sellers, said right where it matters */
const warnKalshi = () => { const f = K.test?.floors?.find(x => x.floor === 0); return f?.n >= 30 && f.ret < 0 ? ` If this price is on Kalshi, don't trust it. The ${n0(f.n)} real combos we rated fair or better lost ${pc(-f.ret)}${f.lo == null ? "" : ` (likely range ${span(f)})`}.` : ""; };
/* what a star's numbers move with: [what, its link for the underdog's star, the favorite's, and the start of the name for everyone else] */
const own = (what, k) => [what, k + "|dog 1", k + "|fav 1", k], mate = (what, k, a, b) => [what, ...["dog", "fav"].map(s => `teammates|${k}|${s} ${a}|${s} ${b}`)];
const MOVES = [own("Points and his threes", "same player|PTS|3PT"), own("Points and his rebounds", "same player|PTS|REB"), own("Points and his assists", "same player|PTS|AST"), own("Rebounds and his assists", "same player|REB|AST"),
  own("Points and the game going over", "total|PTS"), own("Assists and the game going over", "total|AST"), own("Rebounds and the game going over", "total|REB"),
  mate("Points and the next two scorers' points", "PTS|PTS", 1, 2), mate("Assists and the next two scorers' points", "PTS|AST", 2, 1), mate("Points and the next two scorers' assists", "PTS|AST", 1, 2), mate("Assists and the next two scorers' threes", "AST|3PT", 1, 2),
  ["Points and the other team's star's points", "opponents|PTS|PTS|dog 1|fav 1", "opponents|PTS|PTS|dog 1|fav 1"]];
function moves(t) {
  const r = k => t[k]?.r, rest = k => { const v = ["dog 2", "dog 3", "fav 2", "fav 3"].map(x => r(`${k}|${x}`)).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return `<div class="scroll blk"><table class="top pairs"><thead><tr><th>What goes with what</th><th>Underdog's star</th><th>Favorite's star</th><th>Others</th></tr></thead><tbody>${MOVES.filter(m => r(m[1]) != null).map(([what, dog, fav, all]) => `<tr><td>${esc(what)}</td>${[r(dog), r(fav), all ? rest(all) : null].map(v => `<td>${v != null && Math.abs(v) < .005 ? "0.00" : sg(v, x => x.toFixed(2))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function drawCombos() {
  const el = $("v-combos");
  if (!K) return set(el, `<p class="mute">${esc(kmsg || "Loading the legs.")}</p>`);
  if (document.activeElement?.id === "kodds") return;
  const g = K.games.find(x => x.id === kg) || K.games[0], T = K.test, has = t => picks.find(p => p[0] === t)?.[1], by = {}, on = legs(), f0 = T?.floors?.find(x => x.floor === 0);
  for (const x of g?.legs || []) (by[x.group] ||= []).push(x);
  const best = r => Math.max(0, ...r.filter(x => x.stat === "PTS" && x.p >= .3).map(x => x.strike || 0)), team = r => r[0].var === "stat" ? g.name.split(" at ")[+r[0].home] : "";
  const groups = Object.entries(by).sort((a, b) => ["margin", "total", "stat"].indexOf(a[1][0].var) - ["margin", "total", "stat"].indexOf(b[1][0].var) || best(b[1]) - best(a[1]));          // the winner, the total, then scorers first
  const legRow = x => `<tr class="${has(x.ticker) ? "hit" : ""}"><td>${lab(x.var === "stat" ? x.label.replace(x.group + " ", "") : x.label)}</td>${["yes", "no"].map(s => `<td><button class="px ${s === "yes" ? "y" : "n"}" aria-pressed="${has(x.ticker) === s}" data-leg="${esc(x.ticker)}" data-side="${s}" aria-label="${esc(side(x, s))}, ${odd(x.p, s)}">${odd(x.p, s)}</button></td>`).join("")}</tr>`;
  const build = (b, i, k) => `<div class="band"><p><b>${esc(Bets.join(b.legs.map(l => Bets.plain(l.label))))}</b></p><p class="mute">${esc(b.game)}</p>
    <p>${am(b.need.american)} or better. Our estimate ${pct1(b.p)}, or ${pct1(b.alone)} if you just multiply.</p><button class="px" data-build="${k}:${i}">Check this combo</button></div>`;
  const N = K.corr.nba || {}, chk = N.check || [], few = (r, n = 3) => r.slice(0, n);
  set(el, `<h2>Price a combo</h2><p class="mute">Pick the legs you were offered as one bet. Each leg's chance is Kalshi's own price, and we join them using how these stats have really moved together. Stars and role players are treated differently.</p>${missing("props_kalshi")}
    ${g ? `<div class="kgrid"><div><label class="small" for="kgame">Game</label><select id="kgame">${K.games.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? "selected" : ""}>${esc(x.name)}, ${when(x.start)}</option>`).join("")}</select>
      ${groups.map(([n, r], i) => { const k = g.id + n, open = wide.has(k) || !shut.has(k) && (i < 1 || r.some(x => has(x.ticker))); return `<details data-group="${esc(k)}" ${open ? "open" : ""}><summary>${esc(n)}${team(r) ? ` <span class="mute">${esc(team(r))}</span>` : ""}</summary><div class="scroll"><table><thead><tr><th>Leg</th><th>Happens</th><th>Doesn't</th></tr></thead><tbody>${r.sort((a, b) => !!b.win - !!a.win || (a.var + (a.stat || "") + (a.home ?? "")).localeCompare(b.var + (b.stat || "") + (b.home ?? "")) || (a.strike || 0) - (b.strike || 0)).map(legRow).join("")}</tbody></table></div></details>`; }).join("")}
      ${picks.length ? `<button id="kbar">${picks.length} leg${picks.length === 1 ? "" : "s"}${kr ? `, ${pct1(kr.p)}. Take it at ${am(kr.need.american)}` : picks.length < 2 ? ". Pick one more" : ""}</button>` : ""}</div>
    <div class="kcard"><h3>${picks.length} leg${picks.length === 1 ? "" : "s"}</h3>${picks.length ? `<ul>${picks.map(([t, s, n]) => { const l = on.get(t); return `<li>${esc(l ? side(l, s) : n)} <span class="mute">${l ? odd(l.p, s) : ""}</span></li>`; }).join("")}</ul>` : ""}${picks.length < 2 ? `<p class="mute">Pick two or more. Legs from different games are fine.</p>` : ""}
      <p role="status" class="${kmsg ? "live" : ""}">${esc(kmsg)}</p>
      ${kr ? `<dl><dt>Our estimate</dt><dd><b>${pct1(kr.p)}</b></dd><dt>If you just multiply</dt><dd>${pct1(kr.alone)}</dd><dt>Links change it by</dt><dd>${kr.lift.toFixed(2)}x</dd><dt>Take it at</dt><dd><b>${am(kr.need.american)} or better</b></dd></dl>${warnLong()}${warnTriple(on)}
        <label for="kodds">Odds you were offered</label><input id="kodds" value="${esc(odds)}" placeholder="+900 or 10x" autocomplete="off"><p id="kev">${verdict()}</p>
        <div class="acts"><button id="ktrack">Log this bet in Tracker</button>${SNAP ? "" : `<button id="kladder">Use as the next ladder bet, on paper</button>`}</div>
        ${kr.pairs.length ? `<h3>What's linked</h3><ul>${kr.pairs.map(p => `<li>${lab(p[1])} and ${lab(p[2])} <b>${p[0] > 0 ? "help" : "hurt"}</b> <span class="mute">${plus(p[0], x => x.toFixed(2))}</span></li>`).join("")}</ul>` : `<p class="mute">None of these legs are linked, so multiplying is right.</p>`}` : ""}
      ${picks.length ? `<button id="kclear" class="px">Clear</button>` : ""}</div></div>` : `<p class="mute">No upcoming game has legs priced yet.</p>`}
    <h2>Builds for your ladder</h2><p class="mute">The strongest links near each payout. They're only bets if someone offers you the odds shown.${f0?.n >= 30 && f0.ret < 0 ? ` On Kalshi, the ${n0(f0.n)} real combos we rated fair or better lost ${pc(-f0.ret)}, so shop these at a sportsbook.` : ""}</p>
    ${[["10", "First hit, about 10x"], ["12", "Second hit, about 12x"]].map(([k, n]) => { const r = K.builds[k] || []; return `<h3>${n}</h3>${r.length ? `<div class="cards">${few(r).map((b, i) => build(b, i, k)).join("")}</div>${r.length > 3 ? `<details><summary>${r.length - 3} more</summary><div class="cards">${r.slice(3).map((b, i) => build(b, i + 3, k)).join("")}</div></details>` : ""}` : `<p class="mute">${SNAP ? "None in this update." : "None found yet. This checks every two minutes while props are open."}</p>`}`; }).join("")}
    ${T ? `<h2>Did real combos pay?</h2><p class="mute">${n0(T.n)} NBA combos that people bought on Kalshi over ${T.days} evenings, at the price they paid plus the fee.${T.sat_out ? ` We left out ${n0(T.sat_out)} with a player who sat out.` : ""}${T.charged ? ` Sellers already charge for about ${pc(Math.max(0, T.charged.share))} of the link between legs, then add about ${pc(T.charged.markup)} on top.` : ""} Under each return is its likely range, 90% of the time.</p>
      <div class="scroll blk"><table class="top pairs"><thead><tr><th>Combos</th><th>Return</th><th>Really hit</th><th>We said</th></tr></thead><tbody>${T.groups.filter(r => r.n).map(r => `<tr><td>${esc(r.name)}<small>${n0(r.n)} bought</small></td><td>${shown(r)}<small>${span(r)}</small></td><td>${pct1(r.hit)}</td><td>${pct1(r.fair)}</td></tr>`).join("")}</tbody></table></div>
      <h3>If you only bought the ones we liked</h3><div class="scroll blk"><table class="top pairs"><thead><tr><th>EV we'd have shown</th><th>Return</th><th>Promised</th><th>Won</th></tr></thead><tbody>${T.floors.filter(r => r.n).map(r => `<tr><td>${r.floor ? `+${pc(r.floor)} or more` : "Fair or better"}</td><td>${shown(r)}<small>${span(r)}</small></td><td>${plus(r.promised, pct1)}</td><td>${n0(r.wins)} of ${n0(r.n)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${N.games ? `<h2>What moves together</h2><p class="mute">Measured over ${n0(N.games)} NBA games in ${N.seasons} seasons, with the level set by DraftKings' player lines this season. +1 is lockstep, 0 is unrelated, minus means one makes the other less likely.</p>${moves(N.table || {})}
    <h3>Player and his own team winning</h3><p class="mute">An underdog's best player leans on winning the most. A favorite's leans on it least for points and rebounds.</p>${leans(N.table || {})}
    ${chk.length ? `<h3>Does it hold up?</h3><p class="mute">Links learned from ${n0(N.learned)} older games, then tried on the ${n0(N.check_games)} after them. Players had to clearly beat their usual numbers. The links used here were then adjusted to DraftKings' lines, which moved these by up to 1.3 points. ± covers 90%.</p><div class="scroll blk"><table class="top pairs"><thead><tr><th>Build</th><th>Multiplied</th><th>Those links</th><th>Really landed</th></tr></thead><tbody>${chk.map(r => `<tr><td>${esc(r.name)}</td><td>${pct1(r.alone)}</td><td>${pct1(r.ours)}</td><td>${pct1(r.hit)}<small>±${pct1(r.se * 1.645)}</small></td></tr>`).join("")}</tbody></table></div>` : ""}` : ""}`);
}
document.addEventListener("input", e => { if (e.target.id === "kodds") { odds = e.target.value; $("kev").innerHTML = verdict(); stash(); } });
document.addEventListener("click", e => { const d = e.target.closest?.("summary")?.parentElement, k = d?.dataset.group; if (k) { (d.open ? wide : shut).delete(k); (d.open ? shut : wide).add(k); } });      // remember which groups were opened or closed by hand
document.addEventListener("change", e => { if (e.target.id === "kgame") { kg = e.target.value; e.target.blur(); drawCombos(); } });

/* ------------------------------------------------ underdogs with a clear best player */
let D = null, dmsg = "";
async function loadDogs() { try { D = await api("/api/dogs"); dmsg = ""; } catch (e) { dmsg = e.message; } drawDogs(); }
const ROLES = { "dog 1": "Underdog's best player", "dog 2": "Underdog's 2nd and 3rd", "dog 3": "Underdog's other players", "fav 1": "Favorite's best player", "fav 2": "Favorite's 2nd and 3rd", "fav 3": "Favorite's other players" };
const leans = t => `<div class="scroll blk"><table><thead><tr><th>Who</th><th>Points</th><th>Rebounds</th><th>Assists</th><th>Threes</th></tr></thead><tbody>${Object.entries(ROLES).map(([k, n]) => `<tr><td>${n}</td>${["PTS", "REB", "AST", "3PT"].map(s => { const v = t[`team wins|${s}|${k}`]; return `<td>${v ? sg(v.r, x => x.toFixed(2)) : "–"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
const last = n => String(n).split(" ").slice(1).join(" ") || n;
function drawDogs() {
  const el = $("v-dogs");
  if (!D) return set(el, `<p class="mute">${esc(dmsg || "Looking for underdogs.")}</p>`);
  const n = D.plays.length, t = D.test, k = t?.check?.[0], pair = t?.together?.[0], real = D.real?.n ? { ...D.real, name: "Real Kalshi combos of this kind" } : null, money = [...(real ? [real] : []), ...(t?.moneyline || []).filter(r => r.n), ...(t?.stars || [])];
  const about = o => o.need.pays >= 9 && o.need.pays <= 11 ? "about 10x" : o.need.pays > 11 && o.need.pays <= 13.2 ? "about 12x" : "";
  set(el, `<h2>${n ? `${n} underdog${n > 1 ? "s" : ""} with a clear best player` : D.waiting ? "Loading player prices" : "No underdog on the board has a clear best player"}</h2>
    <p>Each one is a single combo: the team wins and that player scores the points shown. Only take it at the odds shown or better.</p>
    <p class="mute" style="margin:8px 0 16px">Those odds aim for 15% ahead.${pair?.taken ? ` On ${n0(pair.n)} pairs like these at real prices, they'd have returned about ${near(pair.taken.ret)} (likely range ${near(pair.taken.lo)} to ${near(pair.taken.hi)}).` : ""}${real ? ` On Kalshi, ${n0(real.n)} real combos of this kind ${real.ret < 0 ? "lost" : "made"} ${pc(Math.abs(real.ret))}, though that's too few to be sure.` : ""}</p>${missing("props_kalshi")}
    <p role="status" class="${dmsg ? "live" : ""}">${esc(dmsg)}</p>
    ${D.plays.map((g, i) => `<div class="band"><div class="mt"><h3>${esc(g.team)} to win + ${esc(g.player)}</h3><span class="mute">${esc(g.game)}, ${when(g.start)}</span></div>
      <p class="mute">${esc(g.team)} wins ${pc(g.win)} of the time. ${esc(last(g.player))}'s line is about ${Math.round(g.line)} points, ${Math.round(g.gap)} more than any teammate.</p>
      <table class="top"><thead><tr><th>${esc(last(g.player))} scores</th><th>Our estimate</th><th>Take it at</th><th></th></tr></thead><tbody>${g.opts.map((o, j) => `<tr><td>${o.points}+</td><td>${pct1(o.p)}</td><td><b>${am(o.need.american)}</b>${about(o) ? `<small>${about(o)}</small>` : ""}</td><td><button class="px" data-dog="${i}:${j}" aria-label="Log ${esc(g.team)} to win + ${esc(g.player)} ${o.points}+ points in Tracker">Log it</button></td></tr>`).join("")}</tbody></table></div>`).join("")}
    ${!t ? "" : `<h2>Does this pay?</h2>
      ${real ? `<p>Not so far on Kalshi. People bought ${n0(real.n)} real combos of this kind and ${n0(real.wins)} won, a return of ${near(real.ret)}. That's too few to be sure.</p>` : ""}
      ${k ? `<p style="margin-top:10px">The link is real. In games the model never learned from, an underdog won and its clear best player beat his average ${pct1(k.hit)} of the time. Multiplying the two says ${pct1(k.alone)}, and we said ${pct1(k.ours)}.</p>` : ""}
      ${pair ? `<p style="margin-top:10px">The pieces are overpriced on their own, so the odds have to make up for it. At Kalshi's real prices, ${n0(pair.n)} of these pairs landed ${pct1(pair.hit)} of the time against the ${pct1(pair.ours)} we'd have shown.</p>` : ""}
      <p class="mute" style="margin-top:10px">Under each return is its likely range, 90% of the time.</p>
      <div class="scroll blk"><table class="top pairs"><thead><tr><th>If you bought</th><th>Return</th><th>Hit</th><th>Bets</th></tr></thead><tbody>${money.map(r => `<tr><td>${esc(r.name)}</td><td>${shown(r)}<small>${span(r)}</small></td><td>${pct1(r.hit)}</td><td>${n0(r.n)}</td></tr>`).join("")}</tbody></table></div>
      <p class="mute" style="margin-top:14px"><a href="#combos">Combos</a> has how much each kind of player leans on his team winning.</p>`}`);
}

/* ------------------------------------------------ bet tracker */
let B = null, bmsg = "", tmsg = "", draft = {}, editing = null, sure = null, cash = null, disk = null, showAll = false;
const T$ = k => $("t-" + k), FIELDS = ["what", "odds", "stake", "book", "type", "p", "day", "note"], BOOKS = ["Kalshi", "DraftKings", "FanDuel", "BetMGM", "Caesars", "ESPN BET", "Fanatics", "bet365", "PrizePicks", "Underdog"];
const safe = docs => docs.map(d => { try { return Bets.clean(d); } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at);
const newId = () => (self.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).replace(/[^\w-]/g, "");
const dayOf = ms => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/* On your computer, bets live in the terminal's own database. On the phone page they live with Claude, in a folder only you can open. */
const homeDisk = { put: async l => { for (const b of await api("/api/bets", { bets: l })) B = [b, ...B.filter(x => x.id !== b.id)]; B = safe(B); }, drop: async id => { await api("/api/bets/delete", { id }); B = B.filter(b => b.id !== id); } };
let cloudTried = null;
function betsMoved() { drawBets(); if (view === "plays") drawPlays(); }
function cloudDisk() {
  return cloudTried ||= (async () => {
    const use = window.claude?.use, slow = setTimeout(() => { if (!B && !bmsg) { bmsg = "Still connecting to your saved bets."; betsMoved(); } }, 10000);
    try {
      const [db, user] = use ? await Promise.all([use("db"), use("user")]) : [], me = await user?.id();
      if (!db || !me) throw 0;
      const at = "data/users/" + me;
      db.collection(at).onSnapshot(s => {
        clearTimeout(slow);
        if (s.metadata?.fromCache && !s.docs.length && !B) return;       // nothing cached isn't the same as nothing saved
        B = safe(s.docs.map(d => d.data())); bmsg = ""; betsMoved();
      }, () => { clearTimeout(slow); bmsg = "Your saved bets didn't load. Check your connection and open the page again."; betsMoved(); });
      disk = { put: async l => { for (const b of l) await db.doc(`${at}/${b.id}`).set(b); }, drop: id => db.doc(`${at}/${id}`).delete() };
    } catch { clearTimeout(slow); B ||= []; bmsg = "Bets can't be saved here. Open this page while you're signed in to Claude."; }
    betsMoved();
  })();
}
async function loadBets() {
  if (SNAP) { cloudDisk(); return drawBets(); }
  try { B = safe(await api("/api/bets")); disk = homeDisk; bmsg = ""; } catch (e) { bmsg = e.message; }
  drawBets();
}
async function keep(list, said) {
  if (!disk) { tmsg = bmsg || "Still connecting. Try again in a moment."; return drawBets(), false; }
  try { await disk.put(list); tmsg = said; } catch (e) { tmsg = `That didn't save. ${e?.message || "Try again."}`; drawBets(); return false; }
  drawBets();
  return true;
}

/* the form */
const oddsText = d => { const a = Bets.american(d); return Math.abs(Bets.odds(a) - d) < 1e-6 ? a : +d.toFixed(4) + "x"; };
function readForm() {
  const n = v => parseFloat(String(v).replace(/[$,%\s]/g, "")), typed = T$("odds").value, pays = draft.pays && typed === oddsText(draft.pays) ? draft.pays : Bets.odds(typed), stake = n(T$("stake").value), chance = T$("p").value, p = draft.full && chance === String(+(draft.full * 100).toFixed(2)) ? draft.full : n(chance) / 100, d = T$("day").value;
  return { ...draft, what: T$("what").value, book: T$("book").value, note: T$("note").value, type: T$("type").value, ladder: T$("ladder").checked && !T$("paper").checked, paper: T$("paper").checked, pays, stake: stake > 0 ? stake : null,
    p: p > 0 && p < 1 ? p : null, day: d };
}
function judge() {
  const f = readForm(), out = [];
  const how = "Type the odds like +900, 10x or 9¢.";
  if (T$("odds").value && !f.pays && tmsg !== how) out.push(how);
  if (f.pays && f.stake) out.push(`Pays ${usd(f.stake * f.pays)} if it wins.`);
  if (f.pays && f.p) {
    const ev = f.p * f.pays - 1;
    out.push(`That's ${sgn(ev)} EV. ${ev > .4 ? "Too good to be normal, so check for a typo, a scratched player or old odds." : clears(ev) ? "It clears your 15% bar." : `You'd want ${am(Pricer.terms(f.p).american)} or better.`}`);
  } else if (f.p) out.push(`Worth taking at ${am(Pricer.terms(f.p).american)} or better.`);
  if (tmsg) out.unshift(esc(tmsg));
  set($("tev"), out.join(" "));
  stash();
}
function fill(b = {}) {
  for (const k of FIELDS) T$(k).value = b[k] ?? "";
  T$("type").value = b.type || "single"; T$("ladder").checked = !!b.ladder; T$("paper").checked = !!b.paper;
  T$("book").value = b.book ?? B?.[0]?.book ?? "";
  $("t-more").open = !!(b.day || b.note);
  $("thead").textContent = editing ? "Change this bet" : "Log a bet";
  $("tsave").textContent = editing ? "Save changes" : "Save bet";
  $("tcancel").hidden = !editing && !draft.legs;
}
/* loads a bet from another tab into the form */
function track(b) {
  editing = null; tmsg = ""; draft = { legs: b.legs || [], start: b.start || null, full: b.p || null };
  fill({ what: b.what, type: b.type, p: b.p ? +(b.p * 100).toFixed(2) : "", odds: b.odds || "", stake: b.stake || "", book: b.book, ladder: b.ladder });
  history.pushState(null, "", "#tracker"); route();
  $("tform").scrollIntoView({ block: "start" });
  judge();
}
async function saveBet() {
  const f = readForm(), was = editing && B.find(b => b.id === editing);
  tmsg = "";
  try {
    if (!f.what.trim()) throw Error("Say what the bet is.");
    if (!f.pays) throw Error("Type the odds like +900, 10x or 9¢.");
    if (!f.stake) throw Error("Type your stake in dollars.");
    const at = f.day && f.day !== iso(was?.at) ? new Date(f.day + "T12:00").getTime() : was?.at ?? Date.now();
    const b = Bets.clean({ ...was, ...f, id: was?.id || newId(), at, status: was?.status, back: was?.back, done: was?.done });
    $("tsave").disabled = true;
    if (await keep([b], was ? "Changes saved." : "Saved.")) { editing = null; draft = {}; fill(); }
  } catch (e) { tmsg = e.message; }
  $("tsave").disabled = false;
  judge();
}
const iso = ms => { if (!ms) return ""; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const finish = (b, status, back) => keep([Bets.clean({ ...b, status, back, done: null })], { won: "Nice. Marked as won.", lost: "Marked as lost.", void: "Marked as a push. Your stake came back.", cashed: "Marked as cashed out.", open: "Reopened." }[status]);

function drawBets() {
  if (view !== "tracker") return;
  const all = B || [], real = all.filter(b => !b.paper), test = all.filter(b => b.paper), t = Bets.totals(real), q = Bets.totals(test), open = all.filter(b => b.status === "open"), done = all.filter(b => b.status !== "open").sort((a, b) => b.done - a.done || b.at - a.at), L = Bets.ladder(all);
  if (!T$("book").value && !T$("what").value && all[0]) T$("book").value = all[0].book;
  const money = v => sg(v, x => usd(x, Math.abs(x) < 1000 ? 2 : 0)), shown = new Set([...$("tlist").querySelectorAll("details[data-bet][open]")].map(x => x.dataset.bet)), books = Bets.by(real, "book"), kinds = Bets.by(real, "type");
  const head = !B ? "Loading your bets" : t.n ? `${t.profit >= 0 ? "Up" : "Down"} ${usd(Math.abs(t.profit), Math.abs(t.profit) < 1000 ? 2 : 0)} on ${t.n} settled bet${t.n > 1 ? "s" : ""}` : t.open ? `${t.open} open bet${t.open > 1 ? "s" : ""}, ${usd(t.risk, 0)} at risk` : test.length ? "No real-money bets logged yet" : "No bets logged yet";
  const next = { first: "a shot at the first hit", top_up: "all in to reach $3,250", second: "a shot at the second hit", climb: `all in to reach ${usd(L.target, 0)}` }[L.step];
  set($("tsum"), `<h2>${head}</h2>${bmsg ? `<p class="live" role="status">${esc(bmsg)}</p>` : ""}
    ${B && !all.length ? `<p class="mute">Log every bet you make, at any book. This works out your real return, and whether you're beating the odds or just running hot.</p>` : ""}
    ${real.length ? `<div class="kp"><div><b>${money(t.profit)}</b><span class="mute">Profit</span></div><div><b>${t.roi == null ? "–" : sgn(t.roi)}</b><span class="mute">Return on ${usd(t.staked, 0)} staked</span></div>
      <div><b>${t.won}–${t.lost}</b><span class="mute">Won and lost${t.void ? `, ${t.void} pushed` : ""}${t.cashed ? `, ${t.cashed} cashed out` : ""}</span></div><div><b>${usd(t.risk, 0)}</b><span class="mute">Open now, could pay ${usd(t.could, 0)}</span></div></div>` : ""}
    ${t.known ? `<p>On the ${t.known} settled bet${t.known > 1 ? "s" : ""} with an estimated chance logged, you'd expect ${t.wins.toFixed(1)} win${t.wins.toFixed(1) === "1.0" ? "" : "s"} and got ${t.hits}. Luck alone moves that by about ${Math.max(.1, t.sd).toFixed(1)} either way. ${t.known < 100 ? "It takes a few hundred bets for your return to mean much." : ""}</p>` : ""}
    ${t.clvN ? `<p>Your odds averaged ${sgn(t.clv)} EV against the price at tip-off, over ${t.clvN} bet${t.clvN > 1 ? "s" : ""}. That number shows skill long before profit does.</p>` : ""}
    ${test.length ? `<div class="band"><div class="mt"><h3>Practice bets</h3><b>${q.roi == null ? "" : sgn(q.roi)}</b></div><p>${q.n ? `${q.won} of ${q.n} won. With real money you'd be ${q.profit >= 0 ? "up" : "down"} ${usd(Math.abs(q.profit), 0)}.${q.known ? ` We expected ${q.wins.toFixed(1)} win${q.wins.toFixed(1) === "1.0" ? "" : "s"} on the ${q.known} with an estimated chance logged and you got ${q.hits}.` : ""}${q.open ? ` ${q.open} still open.` : ""}` : `${q.open} open, none settled yet.`} They don't count in anything else on this page.</p></div>` : ""}
    ${L.used ? `<div class="band"><div class="mt"><h3>Your $1,000 ladder</h3><span class="mute">Attempt ${L.runs}</span></div><p>${L.last && !L.open && L.balance === Bets.START ? (L.last === "done" ? "The last attempt made it to " + usd(L.end, 0) + ". " : "The last attempt ran out. ") : ""}${L.open ? `Waiting on ${esc(L.open.what)}.` : `${usd(L.balance, 0)} left. Next is ${next}: ${usd(L.stake, 0)} at about ${x2(L.payout)}.`}</p>
      <ol class="rungs">${[Bets.START, Bets.BASE, ...Bets.RUNGS].map(m => `<li class="${L.balance * Bets.SMALL > m ? "on" : ""}">$${m / 1000}K</li>`).join("")}</ol></div>` : ""}`);
  if ($("tlist").contains(document.activeElement) && document.activeElement.tagName !== "BUTTON") return judge();      // don't wipe what's being typed
  const about = b => [`${usd(b.stake)} at ${b.pays >= 1.01 ? Bets.american(b.pays) : b.pays.toFixed(3) + "x"}${b.book ? ` on ${esc(b.book)}` : ""}`, Bets.KINDS[b.type], b.p ? `${pct1(b.p)} estimated chance, ${sgn(Bets.ev(b))} EV` : "", b.ladder ? "Ladder" : "", b.paper ? "Practice" : ""].filter(Boolean).join(". ") + ".";
  const tools = b => `<button data-edit="${esc(b.id)}">Change</button><button data-del="${esc(b.id)}">${sure === b.id ? "Press again to delete" : "Delete"}</button>`;
  const openRow = b => `<div class="bet"><div class="mt"><h3>${esc(b.what)}</h3><span class="mute">${dayOf(b.at)}</span></div><p class="mute">${about(b)}${b.note ? ` ${esc(b.note)}` : ""}</p>${b.legs.some(l => l.won != null) ? `<p class="mute">${b.legs.map(l => `${esc(l.label || l.ticker)}: ${l.won === 1 ? "hit" : l.won === 0 ? "missed" : l.won === .5 ? "voided" : "to play"}`).join(". ")}</p>` : ""}
    ${cash === b.id ? `<div class="acts"><label for="t-cash">How much did you get back, $</label><input id="t-cash" inputmode="decimal"><button data-res="cashed:${esc(b.id)}">Save</button><button data-cash="">Cancel</button></div>`
      : `<div class="acts"><button class="win" data-res="won:${esc(b.id)}">Won</button><button class="lose" data-res="lost:${esc(b.id)}">Lost</button><button data-res="void:${esc(b.id)}">Push</button><button data-cash="${esc(b.id)}">Cashed out</button>${tools(b)}</div>`}</div>`;
  const doneRow = b => `<details class="bet" data-bet="${esc(b.id)}" ${shown.has(b.id) ? "open" : ""}><summary><span>${esc(b.what)}${b.paper ? ` <span class="mute">Practice</span>` : ""}</span><b>${b.status === "void" ? `<span class="mute">Push</span>` : money(b.back - b.stake)}</b></summary><p class="mute">${{ won: "Won", lost: "Lost", void: "Pushed", cashed: `Cashed out for ${usd(b.back)}` }[b.status]} ${dayOf(b.done)}. ${about(b)}${b.note ? ` ${esc(b.note)}` : ""}</p><div class="acts"><button data-res="open:${esc(b.id)}">Reopen</button>${tools(b)}</div></details>`;
  const split = (title, rows, name) => `<h3 class="blk">${title}</h3><div class="scroll"><table><thead><tr><th></th><th>Won</th><th>Profit</th><th>Return</th><th>Staked</th></tr></thead><tbody>${rows.filter(r => r.n).map(r => `<tr><td>${esc(name(r.k))}</td><td>${r.won} of ${r.n}</td><td>${money(r.profit)}</td><td>${r.roi == null ? "–" : sgn(r.roi)}</td><td>${usd(r.staked, 0)}</td></tr>`).join("")}</tbody></table></div>`;
  const page = showAll ? done : done.slice(0, 25);
  set($("tlist"), `${open.length ? `<h2>Open bets</h2>${open.map(openRow).join("")}` : ""}
    ${t.n >= 3 ? `<h2>Profit over time</h2><div id="tchart"></div>` : ""}
    ${t.n ? split("By kind of bet", kinds, k => Bets.KINDS[k]) + (books.length > 1 ? split("By book", books, k => k || "Not given") : "") : ""}
    ${done.length ? `<h2>Settled bets</h2>${page.map(doneRow).join("")}${done.length > page.length ? `<p class="blk"><button id="tall">Show all ${done.length}</button></p>` : ""}` : ""}
    <details class="blk"><summary>Copy your bets somewhere else</summary><p class="mute">${SNAP ? "Bets saved here follow you to any device where you open this page. The terminal on your computer keeps its own list, so" : "The phone page keeps its own list, so"} copy from one and paste into the other. Pasting never makes duplicates.</p>
      <label for="t-paste">Paste bets here</label><textarea id="t-paste" spellcheck="false"></textarea><div class="acts"><button id="tcopy">Copy all my bets</button><button id="tadd">Add pasted bets</button></div><p id="tmove" role="status"></p></details>`);
  drawCurve(done.filter(b => !b.paper)); judge();
}
function drawCurve(done) {
  const el = $("tchart");
  if (!el) return;
  const r = done.filter(b => b.status !== "void").reverse(); let a = 0, e = 0;
  const pts = [{ a: 0, e: 0 }, ...r.map(b => ({ a: a += b.back - b.stake, e: e += b.p ? b.stake * Bets.ev(b) : 0, b }))], exp = r.some(b => b.p);
  const w = el.clientWidth || 600, h = 210, L = 58, R = 12, T = 12, Bm = 26, vals = pts.flatMap(p => exp ? [p.a, p.e] : [p.a]);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 10) { lo -= 5; hi += 5; }
  const stepOf = s => { const m = 10 ** Math.floor(Math.log10(s)); return [1, 2, 5, 10].map(k => k * m).find(k => k >= s); }, st = stepOf((hi - lo) / 3), ticks = []; lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
  for (let v = lo; v <= hi + st / 2; v += st) ticks.push(v);
  const x = i => L + i / (pts.length - 1) * (w - L - R), y = v => T + (hi - v) / (hi - lo) * (h - T - Bm), path = k => pts.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[k]).toFixed(1)).join(""), short = v => (v < 0 ? "−" : "") + "$" + (Math.abs(v) >= 1e4 ? Math.round(Math.abs(v) / 1e3) + "K" : n0(Math.abs(v)));
  set(el, `<p class="keys"><span><i></i>Your profit</span>${exp ? `<span><i class="d"></i>What your EV said to expect</span>` : ""}</p><svg style="height:${h}px" viewBox="0 0 ${w} ${h}" role="img" aria-label="Profit after each settled bet, now ${usd(a)}">${ticks.map(v => `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="${Math.abs(v) < st / 9 ? "var(--mute)" : "var(--line)"}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join("")}
    <text x="${L}" y="${h - 6}">First bet</text><text x="${w - R}" y="${h - 6}" text-anchor="end">Latest</text>${exp ? `<path d="${path("e")}" fill="none" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="6 4"/>` : ""}<path d="${path("a")}" fill="none" stroke="var(--yes)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(pts.length - 1)}" cy="${y(a)}" r="4.5" fill="var(--yes)" stroke="var(--bg)" stroke-width="2"/><line id="tx" y1="${T}" y2="${h - Bm}" stroke="var(--mute)" visibility="hidden"/></svg>`);
  el.onpointermove = ev => {
    const b = el.getBoundingClientRect(), i = Math.max(1, Math.min(pts.length - 1, Math.round((ev.clientX - b.left - L) / (w - L - R) * (pts.length - 1)))), p = pts[i], l = $("tx"), tip = $("tip");
    if (!l) return; l.setAttribute("x1", x(i)); l.setAttribute("x2", x(i)); l.setAttribute("visibility", "visible");
    tip.hidden = false; tip.textContent = `${usd(p.a)} after ${dayOf(p.b.done)}: ${p.b.what.slice(0, 60)} (${p.b.back >= p.b.stake ? "+" : "−"}${usd(Math.abs(p.b.back - p.b.stake))})${exp ? `. Expected ${usd(p.e)}` : ""}`;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, ev.clientX + 12)) + "px"; tip.style.top = ev.clientY - 44 + "px";
  };
  el.onpointerleave = () => { $("tip").hidden = true; $("tx")?.setAttribute("visibility", "hidden"); };
}
async function betClick(b, d) {
  if (d.res || "cash" in d || b.id === "tadd") document.activeElement?.blur?.();          // phones keep focus in the box you were typing in
  if (d.dog) { const [i, j] = d.dog.split(":"), g = D.plays[i], o = g.opts[j]; track({ what: `${g.team} to win + ${g.player} ${o.points}+ points`, type: "dog", p: o.p, legs: o.legs, start: g.start }); }
  else if (d.res) { const i = d.res.indexOf(":"), st = d.res.slice(0, i), x = B.find(q => q.id === d.res.slice(i + 1)), v = st === "cashed" ? parseFloat($("t-cash").value.replace(/[$,\s]/g, "")) : null; if (!x) return true; if (st === "cashed" && !(v >= 0)) { tmsg = "Type how much you got back."; judge(); return true; } b.disabled = true; cash = null; await finish(x, st, v); }
  else if ("cash" in d) { cash = d.cash || null; drawBets(); $("t-cash")?.focus(); }
  else if (d.edit) { const x = B.find(q => q.id === d.edit); if (!x) return true; editing = x.id; tmsg = ""; draft = { legs: x.legs, start: x.start, close: x.close, pays: x.pays }; fill({ ...x, odds: oddsText(x.pays), p: x.p ? +(x.p * 100).toFixed(3) : "", day: iso(x.at) }); $("tform").scrollIntoView({ block: "start" }); judge(); }
  else if (d.del) { if (sure !== d.del) { sure = d.del; drawBets(); setTimeout(() => { if (sure === d.del) { sure = null; drawBets(); } }, 5000); } else { sure = null; b.disabled = true; try { await disk.drop(d.del); tmsg = "Deleted."; if (editing === d.del) { editing = null; draft = {}; fill(); } } catch { tmsg = "That didn't delete. Try again."; } drawBets(); } }
  else if (b.id === "tcancel") { editing = null; draft = {}; tmsg = ""; fill(); judge(); }
  else if (b.id === "tall") { showAll = true; drawBets(); }
  else if (b.id === "tcopy") { const s = JSON.stringify(B); try { await navigator.clipboard.writeText(s); $("tmove").textContent = `Copied ${B.length} bet${B.length === 1 ? "" : "s"}.`; } catch { $("t-paste").value = s; $("t-paste").select(); $("tmove").textContent = "Copying was blocked, so they're in the box above. Copy them from there."; } }
  else if (b.id === "tadd") { const m = $("tmove"); try { let l; try { l = JSON.parse($("t-paste").value); } catch { throw Error("That isn't a copied list of bets."); } l = (Array.isArray(l) ? l : [l]).map(q => Bets.clean(q)); if (!l.length) throw Error("There are no bets in there."); $("t-paste").value = ""; if (await keep(l, "")) $("tmove").textContent = `Added ${l.length} bet${l.length === 1 ? "" : "s"}.`; } catch (x) { m.textContent = x.message; } }
  else return false;
  return true;
}
T$("type").innerHTML = Object.entries(Bets.KINDS).map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
$("t-books").innerHTML = BOOKS.map(b => `<option value="${b}">`).join("");
T$("type").value = "single";
/* What's being typed or picked survives a reload, which is what a new version of the phone page does. */
function stash() { try { sessionStorage.setItem("typing", JSON.stringify({ form: Object.fromEntries(FIELDS.map(k => [k, T$(k).value])), ladder: T$("ladder").checked, paper: T$("paper").checked, draft, editing, picks, kg, odds })); } catch {} }
try {
  const s = JSON.parse(sessionStorage.getItem("typing"));
  if (s) { ({ picks, kg, odds } = s); if (s.form.what || s.form.odds || s.form.stake) { ({ draft, editing } = s); fill({ ...s.form, ladder: s.ladder, paper: s.paper }); judge(); } }
} catch {}

/* ------------------------------------------------ theories */
let Y = null, ymsg = "";
const CALLS = { works: "Held up", watch: "On watch", fell: "Fell apart", unclear: "Unclear", lost: "Lost", few: "Too few bets", fact: "No real price" };
const PRICED = { Kalshi: "Kalshi prices", "Sportsbook close": "sportsbook prices", "Kalshi combos": "real Kalshi combos", "Estimated combo price": "an estimated price", "No price, link only": "no price" };
async function loadTheories() { if (!Y) try { Y = await api("/api/theories"); ymsg = ""; } catch (e) { ymsg = e.message; } drawTheories(); }
const ran = r => r.lo == null ? "" : `${plus(r.lo, pct1)} to ${plus(r.hi, pct1)}`;
const halves = r => r.early == null || r.late == null ? "" : `First part of the games ${plus(r.early, pct1)}, later part ${plus(r.late, pct1)}.`;
const strip = r => { const x = v => Math.min(100, Math.max(0, 50 + v * 100)); return r.lo == null ? "" : `<div class="trk mid" aria-hidden="true"><i class="rng" style="left:${x(r.lo)}%;width:${Math.max(1, x(r.hi) - x(r.lo))}%"></i><i style="left:${x(r.roi)}%"></i></div>`; };
const exam = r => r.fresh ? `<p>Same rule on ${esc(r.fresh.what)}: ${sgn(r.fresh.roi)} on ${n0(r.fresh.n)} bets.</p>` : "";
/* Only a rule that held up gets green. One that fell apart shows how it did on the older games, not the number that fooled us. */
const mark = r => r.call === "fact" ? r.real != null ? pct1(r.real) : "" : !r.n ? "–" : r.call === "works" ? sgn(r.roi) : r.call === "lost" && r.hi < 0 ? sgn(r.roi) : r.call === "fell" && r.fresh ? sgn(r.fresh.roi) : `<span class="${r.call === "watch" || r.call === "unclear" || r.call === "lost" ? "" : "mute"}">${plus(r.roi, pct1)}</span>`;
const EST = "Estimated combo price", tag = r => r.call === "fact" ? r.prices === EST ? `Price is our estimate${r.n ? `, ${n0(r.n)} tries` : ""}` : r.prices in PRICED && r.prices !== "No price, link only" ? "Compares prices, not a bet" : `Counts how often it happens${r.n ? `, ${n0(r.n)} times looked at` : ""}` : `${CALLS[r.call]}, ${r.call === "fell" && r.fresh ? `${n0(r.fresh.n)} older bets, ${plus(r.roi, pct1)} the first time` : `${n0(r.n || 0)} bets`}`;
const basis = r => r.call !== "fact" ? `Tested on ${PRICED[r.prices]}. ` : r.prices === EST ? "Nobody offered this price. We estimated it. " : r.prices === "No price, link only" ? "There was no price to bet at, so this only counts how often it happened. " : `Compared with ${PRICED[r.prices]}. It isn't a bet. `;
const card = r => `<div class="band"><div class="mt"><h3>${esc(r.name)}</h3><b>${r.call === "works" ? sgn(r.roi) : plus(r.roi, pct1)}</b></div>${strip(r)}
  <p class="mute">${n0(r.n)} ${r.prices === "Kalshi combos" ? "" : "bets at "}${PRICED[r.prices]}. Likely range ${ran(r)}.</p>${exam(r)}<p>${esc(r.why)}</p>
  <details><summary>Details</summary><p>${esc(r.rule)}</p>${r.reason ? `<p>${esc(r.reason)}</p>` : ""}${r.could ? `<p>${esc(r.could)}</p>` : ""}<p class="mute">${halves(r)}</p></details></div>`;
const row = r => `<details class="th"><summary><span>${esc(r.name)}<small>${tag(r)}</small></span><b>${mark(r)}</b></summary>
  <p>${esc(r.rule)}</p><p>${esc(r.why)}</p>${r.reason ? `<p>${esc(r.reason)}</p>` : ""}${exam(r)}
  <p class="mute">${basis(r)}${r.alone != null && r.real != null ? `Multiplying says ${pct1(r.alone)}, really ${pct1(r.real)}. ` : ""}${r.call === "fact" ? "" : `${r.lo == null ? "" : `Likely range ${ran(r)}. `}${halves(r)}`}</p></details>`;
const tally = g => { const n = k => g.filter(r => r.call === k).length, bet = g.length - n("few") - n("fact"), lost = n("lost");
  return [`${g.length} idea${g.length > 1 ? "s" : ""}`, bet ? `${lost === bet ? bet > 1 ? `All ${bet}` : "The one" : `${lost ? n0(lost) : "None"} of the ${bet}`} with enough real bets lost money` : "", n("few") ? `${n("few")} had too few bets` : "", n("fact") === g.length ? "None had a real price to bet at" : n("fact") ? `${n("fact")} had no real price to bet at` : ""].filter(Boolean).join(". ") + "."; };
const pairRows = r => r.map(x => `<tr><td>${esc(x.name)}</td><td><b>×${x.boost.toFixed(2)}</b></td><td>${pct1(x.real)}</td><td class="alone">${pct1(x.alone)}</td></tr>`).join("");
function drawTheories() {
  const el = $("v-theories");
  if (!Y?.rows) return set(el, `<p class="mute">${esc(ymsg || (Y ? "No theories have been tested yet." : "Loading the theories."))}</p>`);
  const of = k => Y.rows.filter(r => r.call === k).sort((a, b) => b.proof - a.proof), works = of("works"), watch = of("watch"), fell = of("fell"), X = Y.exam, P = Y.pairs, tips = Y.lessons || [], tip = x => `<li><b>${esc(x.do)}</b> ${esc(x.why)}</li>`;
  const again = Y.rows.filter(r => r.fresh?.n >= 60 && r.n >= 60 && r.roi > 0 && ["watch", "works", "fell"].includes(r.call)).sort((a, b) => a.p - b.p).slice(0, 8);
  const kinds = [...new Set(Y.rows.map(r => r.group))].sort(), top = (P?.rows || []).filter(x => x.boost >= 1.15).slice(0, 12), rest = (P?.rows || []).filter(x => !top.includes(x)), charged = Y.charged;
  const boost = r => `<div class="scroll blk"><table class="top pairs"><thead><tr><th>Legs</th><th>Boost</th><th>Really lands</th><th class="alone">If multiplied</th></tr></thead><tbody>${pairRows(r)}</tbody></table></div>`;
  set(el, `<h2>${n0(Y.tested)} betting theories checked</h2>
    <p>${n0(Y.priced)} had enough real bets to judge${works.length ? `, and ${works.length === 1 ? "one" : works.length} held up.` : ". None of them clearly beats the price."} The typical one ${Y.typical < 0 ? "lost" : "made"} ${pct1(Math.abs(Y.typical))} of the money bet. If every one of them really broke even, luck would still make about ${Y.luck} look good. ${Y.good} did.</p>
    ${tips.length ? `<h2>What to do with this</h2><ul class="do">${tips.slice(0, 4).map(tip).join("")}</ul>${tips.length > 4 ? `<details><summary>${tips.length - 4} more</summary><ul class="do">${tips.slice(4).map(tip).join("")}</ul></details>` : ""}` : ""}
    <h2>How much each theory won or lost</h2><p class="mute" style="margin-bottom:12px">Each bar counts theories. The ones left of the dashed line lost money.</p><div id="spread"></div>
    ${X?.up ? `<h2>${X.again < X.up / 2 ? "The winners didn't repeat" : "How the winners did on older games"}</h2>
      <p>${n0(Y.made)} theories made money the first time. ${n0(X.up)} could be tried again on older games nobody had looked at, and ${X.again} made money again. The typical one went from ${plus(X.first, pct1)} to ${plus(X.then, pct1)}. The others haven't had that test.</p>
      <div class="scroll blk"><table class="top pairs"><thead><tr><th>Best looking</th><th>First test</th><th>Older games</th></tr></thead><tbody>${again.map(r => `<tr><td>${esc(r.name)}</td><td>${plus(r.roi, pct1)}</td><td>${sgn(r.fresh.roi)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${works.length ? `<h2>Held up</h2><p class="mute">Made money in every part of the games and survived a second team trying to break it.</p>${works.map(card).join("")}` : ""}
    ${watch.length ? `<h2>On watch</h2><p class="mute">None of these is proven. They made money in both the early and the late games, but luck could explain them. The best supported come first. Log them as practice bets in <a href="#tracker">Tracker</a> before you risk money.</p>${watch.slice(0, 6).map(card).join("")}${watch.length > 6 ? `<p class="mute">${watch.length - 6} weaker ones are in the full list below.</p>` : ""}` : ""}
    ${P?.rows ? `<h2>What really goes together</h2><p class="mute">To get the real chance of a combo, multiply the chance of every leg, then multiply by the boost. This is an average over ${n0(P.games)} games in ${P.seasons} seasons, and the older and newer seasons give almost the same boost. It only fits a player's line near his usual number, and team totals near the sportsbook's line. For other lines, use <a href="#combos">Combos</a>.</p>
      ${charged ? `<p style="margin-top:8px">This isn't free money. Kalshi's combo sellers already charge for about ${pc(Math.max(0, charged.share))} of the link, then add about ${pc(charged.markup)}.</p>` : ""}${boost(top)}${rest.length ? `<details><summary>${rest.length} weaker links</summary>${boost(rest)}</details>` : ""}` : ""}
    <h2>Every theory</h2><label for="yfind">Find one</label><input id="yfind" type="search" autocomplete="off" placeholder="back-to-back, Christmas, threes"><div id="yhits" aria-live="polite"></div>
    <div id="ykinds">${fell.length ? `<details class="grp" data-kind="*"><summary><span>Looked good, then fell apart<small>${fell.length} made money at first, then broke when we tried to break them or lost on older games.</small></span></summary><div></div></details>` : ""}${kinds.map(k => `<details class="grp" data-kind="${esc(k)}"><summary><span>${esc(k)}<small>${tally(Y.rows.filter(r => r.group === k))}</small></span></summary><div></div></details>`).join("")}</div>
    <p class="mute small" style="margin-top:18px">Kalshi bets pay the ask plus the fee, except rules that post a bid, which pay the bid. Sportsbook bets pay the closing odds, or −110 where no price was kept. Likely ranges cover 90% and come from resampling whole games. ${n0(Y.tried)} versions were tried in all.</p>`);
  drawSpread();
}
/* one bar per 5 points of return, so the pile left of zero is plain to see */
function drawSpread() {
  const el = $("spread");
  if (!el || !Y) return;
  const R = Y.rows.filter(r => !["few", "fact"].includes(r.call)), B = Array.from({ length: 20 }, () => [0, 0]), up = r => r.early > 0 && r.late > 0 && r.roi > 0;
  for (const r of R) B[Math.min(19, Math.max(0, Math.floor((r.roi + .5) * 20 + 1e-9)))][up(r) ? 1 : 0]++;
  const w = el.clientWidth || 600, h = 190, L = 34, D = 24, top = Math.max(...B.map(b => b[0] + b[1])), step = top > 100 ? 50 : top > 40 ? 20 : 10, bw = (w - L - 4) / 20, y = v => h - D - v / top * (h - D - 8), x = i => L + i * bw;
  const bar = (i, a, b, f) => b > a ? `<rect x="${(x(i) + 1).toFixed(1)}" y="${y(b).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(y(a) - y(b)).toFixed(1)}" fill="${f}"/>` : "";
  set(el, `<div class="keys"><span><i class="bx1"></i>Made money in both the early and the late games</span><span><i class="bx2"></i>Everything else</span></div>
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Returns of ${R.length} theories. ${R.filter(r => r.roi <= 0).length} lost money.">${Array.from({ length: Math.floor(top / step) + 1 }, (_, k) => k * step).map(v => `<line x1="${L}" x2="${w - 4}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${B.map((b, i) => bar(i, 0, b[0], "#77756d") + bar(i, b[0], b[0] + b[1], "var(--yes)")).join("")}
    <line x1="${x(10)}" x2="${x(10)}" y1="0" y2="${h - D}" stroke="var(--ink)" stroke-dasharray="4 4"/><text x="${x(10) + 6}" y="12">break-even</text>
    ${[[2, "−40%"], [6, "−20%"], [10, "0"], [14, "+20%"], [18, "+40%"]].map(([i, t]) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle">${t}</text>`).join("")}</svg>`);
  el.onpointermove = e => { const i = Math.floor((e.clientX - el.getBoundingClientRect().left - L) / bw), b = B[i], t = $("tip"); if (!b) return t.hidden = true;
    const s = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%", a = i * 5 - 50; t.textContent = `${i === 0 ? "Worse than −45%" : i === 19 ? "Better than +45%" : `${s(a)} to ${s(a + 5)}`}: ${b[0] + b[1]} theor${b[0] + b[1] === 1 ? "y" : "ies"}, ${b[1]} up in both the early and the late games`; t.hidden = false; t.style.left = Math.min(e.clientX + 12, innerWidth - t.offsetWidth - 8) + "px"; t.style.top = e.clientY - 40 + "px"; };
  el.onpointerleave = () => $("tip").hidden = true;
}
document.addEventListener("toggle", e => { const k = e.target.dataset?.kind; if (k && e.target.open) set(e.target.lastElementChild, Y.rows.filter(r => k === "*" ? r.call === "fell" : r.group === k).sort((a, b) => ORDER.indexOf(a.call) - ORDER.indexOf(b.call) || (b.roi ?? -9) - (a.roi ?? -9)).map(row).join("")); }, true);
const ORDER = Object.keys(CALLS);
function seek(q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean), start = x => new RegExp("(^|[^a-z0-9])" + x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), rx = w.map(start), hit = w.length ? Y.rows.filter(r => { const s = `${r.name} ${r.rule} ${r.group} ${r.why} ${r.reason || ""}`.toLowerCase(); return rx.every(x => x.test(s)); }) : [];
  const named = r => rx.every(x => x.test(r.name.toLowerCase()));                         // a match in the name comes first
  $("ykinds").hidden = !!w.length;
  set($("yhits"), !w.length ? "" : hit.length ? `<p class="mute" style="margin:12px 0">${hit.length} found${hit.length > 40 ? ", first 40 shown" : ""}</p>${hit.sort((a, b) => named(b) - named(a) || ORDER.indexOf(a.call) - ORDER.indexOf(b.call)).slice(0, 40).map(row).join("")}` : `<p style="margin:12px 0">No theory here matches that.</p>`);
}

/* ------------------------------------------------ loop and events */
function draw() {
  if (!S) return;
  drawTop();
  if (view === "nba" || view === "cfp") { drawSlate(); drawBracket(); drawDetail(); drawFutures(); if (T.ticker && $("calc") && !$("go")?._sure) calc(); }
  if (view === "signals") drawSignals();
  if (view === "model") drawModel();
  if (view === "plays") drawPlays();
  if (view === "dogs" && !D) drawDogs();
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
  if (await betClick(b, d)) return;
  if (d.game) { pick[view] = d.game; aim(); draw(); if (innerWidth < 760 || b.classList.contains("bx")) $("detail").scrollIntoView(); }
  else if (d.lad) { ladder = d.lad; drawDetail(); }
  else if ("tside" in d) { T.side = d.side; const f = find(T.ticker), p = d.side === "yes" ? f.q.ask : f.q.bid && 1 - f.q.bid; if (p) $("lim").value = +(p * 100).toFixed(1); calc(); }
  else if (d.venue) { T.venue = d.venue; calc(); loadBook(); }
  else if (d.t) {
    if (d.go) { const v = d.lg === "cfb" ? "cfp" : "nba"; pick[v] = d.go; if (view !== v) { history.pushState(null, "", "#" + v); route(); } }
    choose(d.t, d.side, d.p, d.n); draw();
    if (innerWidth < 1120 || b.closest("#futures")) $("ticket").scrollIntoView({ block: "center" });
  }
  else if (d.leg) { const i = picks.findIndex(p => p[0] === d.leg), same = i >= 0 && picks[i][1] === d.side; if (i >= 0) picks.splice(i, 1); if (!same) picks.push([d.leg, d.side, side(legs().get(d.leg), d.side)]);
    const was = b.getBoundingClientRect().top; await reprice(); const now = $("v-combos").querySelector(`[data-leg="${CSS.escape(d.leg)}"][data-side="${d.side}"]`); if (now && scrollY) scrollBy(0, now.getBoundingClientRect().top - was); }      // the card above grew, so keep the tapped leg under the finger
  else if (b.id === "kbar") $("v-combos").querySelector(".kcard").scrollIntoView({ block: "start" });
  else if (d.build) { const [k, i] = d.build.split(":"), x = K.builds[k][i], on = legs(); picks = x.picks.map(([t, w]) => [t, w, on.has(t) ? side(on.get(t), w) : ""]); kg = K.games.find(g => g.legs.some(l => l.ticker === picks[0][0]))?.id ?? kg; odds = ""; settle(); await reprice(kmsg); $("v-combos").querySelector(".kcard")?.scrollIntoView({ block: "start" }); }
  else if (b.id === "ktrack") track({ what: Bets.join(kr.legs.map(l => Bets.plain(l.label))), type: "combo", p: kr.p, odds, legs: picks.map((p, i) => ({ ticker: p[0], side: p[1], label: Bets.plain(kr.legs[i].label) })),
    start: Math.min(...K.games.filter(g => g.legs.some(l => picks.some(p => p[0] === l.ticker))).map(g => g.start)) });
  else if (b.id === "kclear") { picks = []; odds = ""; reprice(); }
  else if (b.id === "kladder") { const v = decimal(odds); try { if (!v) throw Error("Enter the odds you were offered first."); const r = await api("/api/combos/ladder", { picks: picks.map(p => ({ ticker: p[0], side: p[1] })), pays: v }); kmsg = `Ladder bet placed on paper: ${usd(r.stake)} to win back ${usd(r.pays)}.`; } catch (x) { kmsg = x.message; } drawCombos(); }
  else if (d.ll) { const p = [...F.scan.first.best, ...F.scan.second.best, ...(F.climbs || [])].find(p => p.ticker === d.ll && p.side === d.side), L = Bets.ladder(B || []); if (p) track({ what: Bets.plain(p.label), type: "single", odds: +(p.price * 100).toFixed(2) + "¢", stake: L.stake, book: "Kalshi", p: p.fair, ladder: true, legs: [{ ticker: p.ticker, side: p.side, label: Bets.plain(p.label) }], start: p.start }); }
  else if (d.lb) { b.disabled = true; try { const r = await api("/api/plays/bet", { ticker: d.lb, side: d.side }); fmsg = `Bought ${n0(r.count)} at ${c(r.price)} for ${usd(r.cost)}. Pays ${usd(r.pays, 0)} if it hits.`; } catch (x) { fmsg = x.message; } loadPlays(); }
  else if (b.id === "tlog") { const f = find(T.ticker), q = +$("qty").value, p = +$("lim").value / 100, name = Bets.plain(T.side === "yes" ? f.label : "Not: " + f.label); if (q >= 1 && p > 0 && p < 1) track({ what: f.g && !name.includes(f.g.home.abbr) ? `${name}, ${f.g.away.name} at ${f.g.home.name}` : name, type: "single", odds: +(p * 100).toFixed(2) + "¢", stake: +(q * (p + feeOf(p))).toFixed(2), book: "Kalshi", p: f.fut || f.fair == null ? null : T.side === "yes" ? f.fair : 1 - f.fair, legs: [{ ticker: T.ticker, side: T.side, label: name }], start: f.g?.start }); }
  else if (b.id === "go") submit();
  else if (d.halt) { try { await api("/api/halt", { on: d.halt === "1" }); S = await api("/api/state"); draw(); } catch (x) { $("amsg").textContent = x.message; } }
  else if (d.cancel) { b.disabled = true; try { await api(`/api/cancel/${d.cancel}?ticker=${encodeURIComponent(d.ct)}`, {}); await loadAccount(); } catch (x) { $("amsg").textContent = x.message; b.disabled = false; } }
});
document.addEventListener("input", e => { if (["qty", "lim"].includes(e.target.id)) calc(); else if (e.target.id === "yfind") seek(e.target.value); else if (e.target.closest("#tform")) { const other = { "t-paper": "ladder", "t-ladder": "paper" }[e.target.id]; if (other && e.target.checked) T$(other).checked = false; tmsg = ""; judge(); } });
document.addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.id === "tform") return saveBet();
  const m = $("kmsg"); m.textContent = "Checking with Kalshi demo.";
  try { const r = await api("/api/key", { key_id: $("kid").value, pem: $("pem").value }); $("pem").value = ""; m.textContent = `Connected. Demo balance: ${usd(+r.balance.balance_dollars)}.`; loadAccount(); }
  catch (x) { m.textContent = x.message; }
});
addEventListener("hashchange", route);
addEventListener("resize", () => { if ($("hist")) { $("hist")._h = null; drawHistory(); } if (view === "theories") drawSpread(); });
setInterval(() => { if (!SNAP && T.ticker && !$("v-game").hidden && !document.hidden) loadBook(); }, 5000);
setInterval(() => { if (!SNAP && view === "account") loadAccount(); if (!SNAP && view === "plays" && !document.hidden) loadPlays(); if (!SNAP && view === "combos" && !document.hidden && !picks.length) loadCombos(); if (!SNAP && view === "dogs" && !document.hidden) loadDogs(); if (!SNAP && view === "tracker" && !document.hidden) loadBets(); }, 15000);
route(); tick();
}
