// Cloudflare D1's interface over any plain SQLite. The preview uses it with sql.js, the tests with node:sqlite.
// A driver has: rows(sql, args) → array of plain objects (empty when the statement returns none), run(sql) for scripts.

const plain = v => {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  return typeof v === 'boolean' ? +v : v;
};

class Statement {
  constructor(db, sql, args = []) { Object.assign(this, { db, sql, args }); }
  bind(...args) { return new Statement(this.db, this.sql, args.map(plain)); }
  now() { // runs at once, without awaiting, so nothing can come between the parts of a batch
    const { driver } = this.db, before = total(driver);
    let results;
    try { results = driver.rows(this.sql, this.args); } catch (e) { throw new Error(`D1_ERROR: ${e.message || e}`); }
    const changes = total(driver) - before;
    return { success: true, results, meta: { changes, changed_db: changes > 0, duration: 0 } };
  }
  async all() { return this.now(); }
  async run() { return this.now(); }
  async raw() { return this.now().results.map(r => Object.values(r)); }
  async first(column) {
    const row = this.now().results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error('D1_ERROR: Column not found');
    return row[column];
  }
}
// The connection's running total: unlike changes(), it does not keep an old number after a SELECT.
const total = driver => driver.rows('SELECT total_changes() AS n', [])[0].n;

export class D1 {
  constructor(driver) { this.driver = driver; }
  prepare(sql) { return new Statement(this, sql); }
  async batch(list) {
    this.driver.run('BEGIN IMMEDIATE');
    try {
      const out = list.map(s => s.now());
      this.driver.run('COMMIT');
      return out;
    } catch (e) {
      try { this.driver.run('ROLLBACK'); } catch { /* SQLite already rolled back */ }
      throw e;
    }
  }
  async exec(sql) { this.driver.run(sql); return { count: 1, duration: 0 }; }
}

/**
 * openD1(SQL, bytes?) → a D1 over sql.js. SQL is what initSqlJs() gives. `db.export()` returns the whole
 * database as bytes to keep; pass them back to openD1 to go on from there.
 */
export function openD1(SQL, bytes) {
  const raw = new SQL.Database(bytes);
  const d1 = new D1({
    rows(sql, args) {
      const st = raw.prepare(sql);
      try {
        st.bind(args);
        const out = [];
        while (st.step()) out.push(st.getAsObject());
        return out;
      } finally { st.free(); }
    },
    run: sql => { raw.exec(sql); },
  });
  d1.export = () => raw.export();
  d1.close = () => raw.close();
  return d1;
}
