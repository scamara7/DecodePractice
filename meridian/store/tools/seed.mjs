// Prints the SQL that creates the tables and adds every piece and SKU. Safe to run again after the catalog grows:
//   node tools/seed.mjs > .wrangler/seed.sql && npx wrangler d1 execute DB --remote --file .wrangler/seed.sql
import { readFileSync } from 'node:fs';
import { SCHEMA, seed } from '../server/schema.js';
const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
process.stdout.write(SCHEMA.trim() + '\n' + seed(catalog));
