// At most a few heavy jobs at a time on this machine, whoever starts them. A browser that renders WebGL on the
// CPU takes a core and half a gigabyte, so ten at once would be slower than three in turn, and could take the machine down.
import { mkdirSync, writeFileSync, readFileSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = join(tmpdir(), 'padlevel-slots');
const read = (f) => { try { return Number(readFileSync(f, 'utf8')) || 0; } catch { return 0; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Clears what somebody left behind who is gone. One at a time, and with a second look: otherwise two who wait both see the dead one, and the slower of them deletes the file of the quicker. */
function sweep(f) {
  const pid = read(f); if (!pid || alive(pid)) return; const broom = join(DIR, 'broom');
  try { mkdirSync(broom); } catch { try { if (Date.now() - statSync(broom).mtimeMs > 5000) rmdirSync(broom); } catch {} return; }
  try { if (read(f) === pid) rmSync(f, { force: true }); } finally { try { rmdirSync(broom); } catch {} }
}

/** Waits for a free slot. Returns a function that gives it back; ending the process does that too. */
export async function takeSlot(kind = 'browser', max = 3) {
  mkdirSync(DIR, { recursive: true });
  for (;;) {
    for (let i = 0; i < max; i++) {
      const f = join(DIR, `${kind}-${i}`);
      try {
        writeFileSync(f, String(process.pid), { flag: 'wx' });
        const free = () => { if (read(f) === process.pid) rmSync(f, { force: true }); };
        process.once('exit', free);
        for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => process.exit(130));
        return free;
      } catch { sweep(f); }
    }
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
  }
}
