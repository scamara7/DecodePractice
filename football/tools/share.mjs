// Several people change the simulation at once. Each works in a private copy and shares only what passes the check.
//   node tools/share.mjs start <area>              make my private copy (an existing one is left alone), prints its path
//   node tools/share.mjs pull <area> <my files..>   take everyone's latest shared work, keeping my own files
//   node tools/share.mjs deliver <area> <my files..> test my files on top of the latest shared work, then share them
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative } from 'node:path';
const MAIN = '/home/user/DecodePractice/football', BASE = process.env.SHARE_DIR || '/tmp/claude-0/s/702652787206/scratchpad/work';
const [cmd, area, ...files] = process.argv.slice(2);
if (!cmd || !area) { console.log('usage: share.mjs start|pull|deliver <area> [files]'); process.exit(2); }
const mine = join(BASE, area, 'football');
const copy = (from, to) => cpSync(from, to, { recursive: true, preserveTimestamps: true });
const expand = (root, list) => list.flatMap((f) => { const p = join(root, f); if (!existsSync(p)) return []; return statSync(p).isDirectory() ? readdirSync(p, { recursive: true }).map((q) => join(f, q)).filter((q) => statSync(join(root, q)).isFile()) : [f]; });
if (cmd === 'start') {
  if (existsSync(mine)) console.log('already there, nothing copied. Use pull to bring in the latest shared work.');
  else { mkdirSync(dirname(mine), { recursive: true }); copy(MAIN, mine); }
  console.log(mine);
}
else if (cmd === 'pull') {
  const keep = new Set(expand(mine, files));
  cpSync(MAIN, mine, { recursive: true, preserveTimestamps: true, filter: (s) => !keep.has(relative(MAIN, s)) });
  console.log(`pulled; kept ${keep.size} of my files`);
} else if (cmd === 'deliver') {
  const list = expand(mine, files), tmp = join(BASE, area, 'merge');
  if (!list.length) { console.log('nothing to deliver'); process.exit(2); }
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  for (const d of ['src', 'tools', 'tests', 'assets/anim', 'package.json']) if (existsSync(join(MAIN, d))) copy(join(MAIN, d), join(tmp, d));
  for (const f of list) { mkdirSync(dirname(join(tmp, f)), { recursive: true }); cpSync(join(mine, f), join(tmp, f)); }
  try { console.log(execFileSync('node', ['tools/check.mjs'], { cwd: tmp, encoding: 'utf8', timeout: 170000 }).trim()); }
  catch (e) { console.log((e.stdout || '') + (e.stderr || '').slice(0, 2000)); console.log('NOT delivered'); process.exit(1); }
  for (const f of list) { mkdirSync(dirname(join(MAIN, f)), { recursive: true }); cpSync(join(mine, f), join(MAIN, f)); }
  console.log(`delivered ${list.length} files`);
}
