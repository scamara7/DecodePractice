"use strict";
/* Bet math for the tracker. Nothing here touches the page, so tests can run it on its own. */
const Bets = (() => {
  const KINDS = { dog: "Underdog + star", combo: "Combo", single: "Single bet", other: "Something else" };
  const STATUS = ["open", "won", "lost", "void", "cashed"];
  const fee = p => .07 * p * (1 - p), cents = v => Math.round(v * 100) / 100;

  /* "+900", "-110", "10x", "10", "9¢" to what $1 comes back as. Cents are Kalshi prices, so the fee goes in. */
  function odds(s) {
    s = String(s ?? "").trim().toLowerCase().replace(/[,\s]/g, "").replace(/[−–]/g, "-");
    const m = s.match(/^([+-]?)(\d*\.?\d+)(x|¢|c)?$/);
    if (!m) return null;
    const v = +m[2], u = m[3];
    if (m[1]) return u || v < 100 ? null : m[1] === "+" ? 1 + v / 100 : 1 + 100 / v;
    if (u === "¢" || u === "c") return v > 0 && v < 100 ? 1 / (v / 100 + fee(v / 100)) : null;
    if (!u && v >= 100) return 1 + v / 100;                    // people leave the plus sign off
    return v > 1 && v < 100000 ? v : null;
  }
  /* "Not: Over 63.5" is the under. Says the other side of a bet in plain words. */
  function plain(s) {
    s = String(s ?? "");
    if (!s.startsWith("Not: ")) return s;
    const t = s.slice(5), over = v => Math.floor(+v) + 1;
    let m;
    if (m = t.match(/^Over (.+)$/)) return `Under ${m[1]}`;
    if (m = t.match(/^(.+) to win$/)) return `${m[1]} to lose`;
    if (m = t.match(/^(.+) [-−]([\d.]+)$/) || t.match(/^(.+) wins by over ([\d.]+) points$/)) return `${m[1]} not to win by ${over(m[2])} or more`;
    if (m = t.match(/^(.+) (\d+)\+ (.+)$/)) return m[2] === "1" ? `${m[1]} with no ${m[3]}` : `${m[1]} under ${m[2]} ${m[3]}`;
    return s;
  }
  /* Several legs as one line, saying each player's name once. */
  function join(legs) {
    const m = new Map();
    for (const l of legs) { const [, who, what] = String(l).match(/^(.+?) ((?:under )?\d+\+? (?:points|rebounds|assists|threes)|with no \w+)$/) || [, l, ""]; m.set(who, [...(m.get(who) || []), what].filter(Boolean)); }
    return [...m].map(([who, w]) => who + (w.length ? " " + (w.length > 1 ? w.slice(0, -1).join(", ") + " and " + w.at(-1) : w[0]) : "")).join(" + ");
  }
  const american = d => d >= 2 ? "+" + Math.round((d - 1) * 100) : "−" + Math.round(100 / (d - 1));

  const text = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  function num(v, lo, hi, what, need = true) {
    if ((v === null || v === undefined || v === "") && !need) return null;
    if (typeof v !== "number" || !isFinite(v) || v < lo || v > hi) throw Error(`Check the ${what}.`);
    return v;
  }
  /* The same checks as edge/tracker.py. Everything saved or pasted goes through here. */
  function clean(b, now = Date.now()) {
    if (!b || typeof b !== "object" || !/^[A-Za-z0-9_-]{6,40}$/.test(String(b.id ?? ""))) throw Error("That isn't a bet.");
    const o = { id: b.id, what: text(b.what, 300), book: text(b.book, 40), note: text(b.note, 500), type: KINDS[b.type] ? b.type : "other", ladder: !!b.ladder, paper: !!b.paper,
      stake: num(b.stake, .01, 1e7, "stake"), pays: num(b.pays, 1.0001, 1e5, "odds"), p: num(b.p, 1e-6, .999999, "chance", false), at: num(b.at, 1e12, 1e13, "date"),
      close: num(b.close, 1e-6, .999999, "closing chance", false), start: num(b.start, 1e9, 1e11, "start time", false) };
    if (!o.what) throw Error("Say what the bet is.");
    o.legs = (Array.isArray(b.legs) ? b.legs : []).slice(0, 12).filter(x => x && /^[A-Z0-9.\-]{4,80}$/.test(String(x.ticker)) && ["yes", "no"].includes(x.side))
      .map(x => ({ ticker: x.ticker, side: x.side, label: text(x.label, 120), won: [0, 1, .5].includes(x.won) ? x.won : null }));
    o.status = STATUS.includes(b.status) ? b.status : "open";
    o.back = { open: null, won: cents(o.stake * o.pays), lost: 0, void: o.stake }[o.status];
    if (o.status === "cashed") o.back = cents(num(b.back, 0, 1e9, "amount you got back"));
    o.done = o.status === "open" ? null : num(b.done || now, 1e12, 1e13, "date");
    return o;
  }

  const ev = b => b.p ? b.p * b.pays - 1 : null;
  /* Everything the summary shows. Voided bets are left out of the record and the return. */
  function totals(bets) {
    const t = { n: 0, won: 0, lost: 0, cashed: 0, void: 0, open: 0, staked: 0, profit: 0, risk: 0, could: 0, known: 0, expected: 0, wins: 0, hits: 0, sd: 0, clv: 0, clvN: 0 };
    for (const b of bets) {
      if (b.status === "open") { t.open++; t.risk += b.stake; t.could += b.stake * b.pays; continue; }
      if (b.status === "void") { t.void++; continue; }
      t.n++; t[b.status]++; t.staked += b.stake; t.profit += b.back - b.stake;
      if (b.close) { t.clvN++; t.clv += b.close * b.pays - 1; }
      if (b.p && b.status !== "cashed") { t.known++; t.expected += b.stake * ev(b); t.wins += b.p; t.hits += b.status === "won"; t.sd += b.p * (1 - b.p); }
    }
    t.sd = Math.sqrt(t.sd); t.roi = t.staked ? t.profit / t.staked : null; t.clv = t.clvN ? t.clv / t.clvN : null;
    return t;
  }
  const by = (bets, key) => { const m = new Map(); for (const b of bets) m.set(b[key] || "", [...(m.get(b[key] || "") || []), b]); return [...m].map(([k, v]) => ({ k, ...totals(v) })).sort((a, b) => b.n - a.n || b.open - a.open); };

  /* The $1,000 ladder, replayed from tracked bets. Same rules as next_step in edge/ladder.py. */
  const START = 1000, BASE = 3250, RUNGS = [7500, 12500, 17500, 22500, 30000, 45000, 78000, 100000], NEAR = .97, SMALL = 1.15, SHOTS = { first: [250, 10], second: [500, 12] };
  function step(results) {
    let bal = START, at = "first", skip = null;                 // skip = a step passed over because the bet to get there would pay too little
    for (const [stake, back] of results) {
      bal += back - stake;
      if (back > 0 && back <= stake) continue;
      const won = back > stake;
      skip = null;
      if (at === "first" && won) { at = bal * SMALL > BASE ? "second" : "top_up"; if (at === "second" && bal < BASE * NEAR) skip = BASE; }
      else if (at === "top_up" && won) at = "second";
      else if (at === "second" && won && (back > 3 * stake || bal * SMALL > RUNGS[0])) at = "climb";
      else if ((at === "top_up" || at === "climb") && !won) at = "out";
      if (bal < 1) at = "out";
      if (bal * SMALL > RUNGS.at(-1)) at = "done";
      if (at === "out" || at === "done") break;
    }
    const o = { balance: cents(bal), step: at, stake: 0, payout: null, target: null, skip: at === "second" ? skip : null };
    if (SHOTS[at]) Object.assign(o, { stake: Math.min(SHOTS[at][0], bal), payout: SHOTS[at][1] });
    else if (at === "top_up" || at === "climb") { const target = at === "top_up" ? BASE : RUNGS.find(r => r >= bal * SMALL); Object.assign(o, { stake: bal, payout: target / bal, target, skip: at === "climb" ? RUNGS.find(r => bal < r * NEAR && r < target) ?? null : null }); }
    o.stake = cents(o.stake);
    return o;
  }
  function ladder(bets) {
    let runs = 1, res = [], open = null, last = null, end = 0;
    for (const b of bets.filter(b => b.ladder && !b.paper).sort((a, b) => a.at - b.at)) {
      if (b.status === "open") { open = b; continue; }
      res.push([b.stake, b.back]);
      const s = step(res);
      if (s.step === "out" || s.step === "done") { last = s.step; end = s.balance; runs++; res = []; }
    }
    return { runs, open, last, end, used: bets.some(b => b.ladder && !b.paper), ...step(res) };
  }
  return { KINDS, STATUS, odds, plain, join, american, clean, ev, totals, by, step, ladder, START, BASE, RUNGS, SMALL };
})();
if (typeof module !== "undefined") module.exports = Bets;
