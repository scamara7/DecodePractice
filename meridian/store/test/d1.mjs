// D1's interface over Node's own SQLite, plus the store's tables and rows, for tests.
import { DatabaseSync } from 'node:sqlite';
import { D1 } from '../web/preview/sqlite.js';
import { SCHEMA, seed } from '../server/schema.js';
import { catalog } from '../server/catalog.js';

export function nodeD1(path = ':memory:') {
  const raw = new DatabaseSync(path);
  return new D1({ rows: (sql, args) => raw.prepare(sql).all(...args).map(r => ({ ...r })), run: sql => raw.exec(sql) });
}
export async function freshDb(db = nodeD1()) {
  await db.exec(SCHEMA);
  await db.exec(seed(catalog));
  return db;
}
