// Paper trading against a real (or simulated) order book. No order ever leaves the browser.
// book: { yes: [[price, qty]...], no: [[price, qty]...] }, bids only, ascending, as Kalshi sends them.
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const r4 = x => Math.round(x * 10000) / 10000;

// Kalshi's general taker formula, rounded up to the cent. An estimate: some series differ.
export const fee = (qty, p) => Math.ceil(r4(0.07 * qty * p * (1 - p) * 100)) / 100;

// Price levels you could take, best first.
export function levels(book, side, action) {
  if (!book) return [];
  const other = side === 'yes' ? 'no' : 'yes';
  const src = action === 'buy' ? book[other].map(([p, q]) => [r4(1 - p), q]) : book[side].map(([p, q]) => [p, q]);
  return src.sort((a, b) => action === 'buy' ? a[0] - b[0] : b[0] - a[0]);
}
export function quote(book, side, action, qty, limit = null) {
  let left = qty, value = 0, worst = null;
  for (const [p, q] of levels(book, side, action)) {
    if (left <= 0 || (limit != null && (action === 'buy' ? p > limit : p < limit))) break;
    const n = Math.min(left, Math.floor(q));
    if (n <= 0) continue;
    left -= n; value += n * p; worst = p;
  }
  const filled = qty - left, avg = filled ? value / filled : 0;
  return { filled, avg, value: r4(value), worst, fee: filled ? fee(filled, avg) : 0 };
}

export class Paper {
  constructor(saved, start = 10000) {
    Object.assign(this, { start, cash: start, pos: {}, orders: [], fills: [], realized: 0, seq: 1 }, saved);
  }
  toJSON() { const { start, cash, pos, orders, fills, realized, seq } = this; return { start, cash, pos, orders, fills: fills.slice(0, 100), realized, seq }; }
  held(ticker, side) { return this.pos[ticker + '|' + side]?.qty || 0; }
  // Shares already promised to resting sells cannot be sold twice.
  sellable(ticker, side) {
    return this.held(ticker, side) - this.orders.filter(o => o.ticker === ticker && o.side === side && o.action === 'sell').reduce((s, o) => s + o.qty, 0);
  }
  place(mkt, book, { side, action, qty, limit = null }, now = Date.now()) {
    if (!Number.isInteger(qty) || qty < 1) return { error: 'Quantity must be a whole number, 1 or more.' };
    if (limit != null && !(limit > 0 && limit < 1)) return { error: 'Limit must be between 0.1¢ and 99.9¢.' };
    if (now >= mkt.close) return { error: 'This contract has closed.' };
    if (action === 'sell' && this.sellable(mkt.ticker, side) < qty) return { error: `You only have ${this.sellable(mkt.ticker, side)} ${side.toUpperCase()} free to sell.` };
    const q = quote(book, side, action, qty, limit);
    if (limit == null && !q.filled) return { error: 'Nobody on the other side of the book.' };
    const need = action === 'buy' ? q.value + q.fee + (limit != null ? (qty - q.filled) * limit : 0) : 0;
    if (need > this.cash + 1e-9) return { error: `Costs $${need.toFixed(2)}, you have $${this.cash.toFixed(2)}.` };
    const fill = q.filled ? this.#fill(mkt, side, action, q, now) : null;
    let order = null;
    if (limit != null && q.filled < qty) this.orders.push(order = { id: this.seq++, ticker: mkt.ticker, strike: mkt.strike, close: mkt.close, side, action, qty: qty - q.filled, limit });
    return { fill, order, unfilled: qty - q.filled };
  }
  #fill(mkt, side, action, q, now) {
    const key = mkt.ticker + '|' + side; let pnl = null;
    if (action === 'buy') {
      const p = this.pos[key] ||= { ticker: mkt.ticker, strike: mkt.strike, close: mkt.close, side, qty: 0, cost: 0 };
      p.qty += q.filled; p.cost = r4(p.cost + q.value + q.fee); this.cash = r4(this.cash - q.value - q.fee);
    } else {
      const p = this.pos[key], basis = p.cost * q.filled / p.qty;
      pnl = r4(q.value - q.fee - basis);
      p.qty -= q.filled; p.cost = r4(p.cost - basis); if (!p.qty) delete this.pos[key];
      this.cash = r4(this.cash + q.value - q.fee); this.realized = r4(this.realized + pnl);
    }
    const f = { at: now, ticker: mkt.ticker, side, action, qty: q.filled, price: q.avg, fee: q.fee, pnl };
    this.fills.unshift(f); return f;
  }
  // Try resting orders on this ticker against a fresh book.
  match(ticker, book, now = Date.now()) {
    const done = [];
    for (const o of [...this.orders]) {
      if (now >= o.close) { this.cancel(o.id); continue; }
      if (o.ticker !== ticker) continue;
      const q = quote(book, o.side, o.action, o.qty, o.limit);
      if (!q.filled) continue;
      if (o.action === 'buy' && q.value + q.fee > this.cash) { this.cancel(o.id); continue; }
      done.push(this.#fill(o, o.side, o.action, q, now));
      o.qty -= q.filled; if (!o.qty) this.cancel(o.id);
    }
    return done;
  }
  cancel(id) { this.orders = this.orders.filter(o => o.id !== id); }
  settle(ticker, result, now = Date.now()) {
    const done = [];
    this.orders = this.orders.filter(o => o.ticker !== ticker);
    for (const [key, p] of Object.entries(this.pos)) {
      if (p.ticker !== ticker) continue;
      const pay = p.side === result ? p.qty : 0, pnl = r4(pay - p.cost);
      this.cash = r4(this.cash + pay); this.realized = r4(this.realized + pnl); delete this.pos[key];
      const f = { at: now, ticker, side: p.side, action: 'settle', qty: p.qty, price: pay ? 1 : 0, fee: 0, pnl };
      this.fills.unshift(f); done.push(f);
    }
    return done;
  }
  // bidOf(ticker, side) -> best bid or null when unknown (then the position is carried at cost).
  equity(bidOf) {
    return r2(this.cash + Object.values(this.pos).reduce((s, p) => { const b = bidOf(p.ticker, p.side); return s + (b == null ? p.cost : b * p.qty); }, 0));
  }
}
