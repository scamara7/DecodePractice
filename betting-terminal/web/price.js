"use strict";
/* Prices a combo on the page itself, so it works on a phone. The same math as edge/combo.py, and tests hold the two together. */
const Pricer = (() => {
  const STATS = ["PTS", "REB", "AST", "3PT"];

  /* Which measured link joins two legs, and its sign. A leg is { game, var, home, stat, player, role, win, over, p }. */
  function key(a, b) {
    if (a.game !== b.game) return null;
    const va = a.var, vb = b.var;
    if (va === "margin" && vb === "margin") return ["same", a.home === b.home ? 1 : -1];
    if (va === "total" && vb === "total") return ["same", 1];
    if (va !== "stat" && vb !== "stat") { const m = va === "margin" ? a : b; return ["favorite|total", (m.fav || 0) * (m.home ? 1 : -1)]; }
    if (va !== "stat" || vb !== "stat") {
      const [s, o] = va === "stat" ? [a, b] : [b, a], role = s.role ? "|" + s.role : "";
      return o.var === "total" ? [`total|${s.stat}${role}`, 1] : [`${o.win ? "team wins" : "team margin"}|${s.stat}${role}`, s.home === o.home ? 1 : -1];
    }
    const [x, y] = [a, b].sort((p, q) => STATS.indexOf(p.stat) - STATS.indexOf(q.stat) || (p.role < q.role ? -1 : p.role > q.role ? 1 : 0)), stats = `${x.stat}|${y.stat}`;
    if (a.player === b.player) return x.stat === y.stat ? ["same", 1] : [`same player|${stats}${a.role ? "|" + a.role : ""}`, 1];
    return [`${a.home === b.home ? "teammates" : "opponents"}|${stats}${a.role && b.role ? `|${x.role}|${y.role}` : ""}`, 1];
  }
  function strength(name, table) {
    if (name === "same") return 1;
    if (!(name in table)) { const p = name.split("|"); name = p.slice(0, /^t(otal|eam )/.test(name) ? 2 : 3).join("|").replace("team wins", "team margin"); }
    return table[name]?.r ?? 0;
  }
  function matrix(legs, corr) {
    const m = legs.map((_, i) => legs.map((_, j) => +(i === j)));
    for (let i = 0; i < legs.length; i++) for (let j = 0; j < i; j++) {
      const k = key(legs[i], legs[j]);
      if (k) m[i][j] = m[j][i] = strength(k[0], corr[legs[i].league] || {}) * k[1] * (legs[i].over === legs[j].over ? 1 : -1);
    }
    return m;
  }

  /* where a bell curve has this much below it */
  function cut(p) {
    p = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
    const tail = q => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    if (p < .02425) return tail(Math.sqrt(-2 * Math.log(p)));
    if (p > .97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
    const q = p - .5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  /* Eigenvalues and vectors of a small symmetric matrix. Measured links may not fit together perfectly, so negative ones get dropped. */
  function loadings(m) {
    const n = m.length, a = m.map(r => [...r]), v = m.map((_, i) => m.map((_, j) => +(i === j)));
    for (let s = 0; s < 60; s++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        off += a[p][q] ** 2;
        if (Math.abs(a[p][q]) < 1e-14) continue;
        const h = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (h < 0 ? -1 : 1) / (Math.abs(h) + Math.sqrt(h * h + 1)), c = 1 / Math.sqrt(t * t + 1), k = t * c;
        for (let i = 0; i < n; i++) { const x = a[i][p], y = a[i][q]; a[i][p] = c * x - k * y; a[i][q] = k * x + c * y; }
        for (let i = 0; i < n; i++) { const x = a[p][i], y = a[q][i]; a[p][i] = c * x - k * y; a[q][i] = k * x + c * y; }
        for (let i = 0; i < n; i++) { const x = v[i][p], y = v[i][q]; v[i][p] = c * x - k * y; v[i][q] = k * x + c * y; }
      }
      if (off < 1e-20) break;
    }
    return v.map(r => { const w = r.map((x, j) => x * Math.sqrt(Math.max(a[j][j], 0))), z = Math.hypot(...w); return w.map(x => x / z); });
  }
  /* Exact chance of two linked legs: multiply them, then add what the link is worth. */
  function pairUp(p, q, r) {
    if (Math.abs(r) > 1 - 1e-9) return r > 0 ? Math.min(p, q) : Math.max(0, p + q - 1);
    const a = cut(p), b = cut(q), w = Math.asin(r); let s = 0;
    for (let i = 0; i < 400; i++) { const t = (i + .5) / 400 * w; s += Math.exp(-(a * a + b * b - 2 * a * b * Math.sin(t)) / (2 * Math.cos(t) ** 2)); }
    return Math.min(p, q, Math.max(0, p + q - 1, p * q + s / 400 * w / (2 * Math.PI)));
  }
  /* Chance every leg lands. Exact for two legs or when nothing is linked, simulated with a fixed seed otherwise, so a price never flickers. */
  function joint(ps, m, draws = 200000) {
    if (m.every((r, i) => r.every((x, j) => i === j || Math.abs(x) < 1e-9))) return ps.reduce((a, b) => a * b, 1);
    if (ps.length === 2) return pairUp(...ps, Math.max(-1, Math.min(1, m[0][1])));
    const n = ps.length, L = loadings(m), t = ps.map(cut), z = new Float64Array(n + 1);
    let s = 20261223, hit = 0;
    const rnd = () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    for (let k = 0; k < draws / 2; k++) {
      for (let i = 0; i < n; i += 2) { const r = Math.sqrt(-2 * Math.log(1 - rnd())), w = 2 * Math.PI * rnd(); z[i] = r * Math.cos(w); z[i + 1] = r * Math.sin(w); }
      let up = 1, dn = 1;
      for (let i = 0; i < n && (up || dn); i++) { let x = 0; for (let j = 0; j < n; j++) x += L[i][j] * z[j]; if (x >= t[i]) up = 0; if (-x >= t[i]) dn = 0; }
      hit += up + dn;
    }
    const p = hit / (2 * Math.floor(draws / 2));
    return p < .03 && draws < 1e6 ? joint(ps, m, 1e6) : p;                    // a long shot lands too rarely for so few tries to settle
  }
  /* The worst odds that still leave the EV you want, rounded so that they really clear it. */
  function terms(p, ev = .15) {
    const pays = (1 + ev) / p, up = v => Math.ceil(v - 1e-9);
    return { pays: up(pays * 100) / 100, american: up(pays >= 2 ? (pays - 1) * 100 : -100 / (pays - 1)) };
  }
  /* picks: [[ticker, "yes"|"no"], …]. Gives back exactly what the terminal's /api/combos/price does. */
  function price(picks, games, corr) {
    if (picks.length < 2 || picks.length > 10) throw Error("Pick from 2 to 10 legs.");
    const known = new Map(games.flatMap(g => g.legs.map(l => [l.ticker, l])));
    if (picks.some(([t]) => !known.has(t))) throw Error("One of those legs isn't on the board any more. Take it out and try again.");
    const legs = picks.map(([t, side]) => { const x = known.get(t); return { ...x, over: side === "yes", p: side === "yes" ? x.p : 1 - x.p }; });
    const m = matrix(legs, corr), p = joint(legs.map(l => l.p), m), alone = legs.reduce((a, l) => a * l.p, 1), names = legs.map(l => l.over ? l.label : "Not: " + l.label), pairs = [];
    if (p < 1e-4) throw Error("Those legs can't realistically all happen together.");
    for (let i = 0; i < legs.length; i++) for (let j = 0; j < i; j++) if (Math.abs(m[i][j]) >= .01) pairs.push([Math.round(m[i][j] * 1000) / 1000, names[i], names[j]]);
    return { p, alone, lift: p / alone, legs: legs.map((l, i) => ({ label: names[i], p: l.p })), pairs: pairs.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 8), need: terms(p) };
  }
  return { key, matrix, joint, terms, price, cut };
})();
if (typeof module !== "undefined") module.exports = Pricer;
