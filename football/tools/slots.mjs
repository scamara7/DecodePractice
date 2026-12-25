// At most a few heavy jobs at a time on this machine, whoever starts them. A browser that renders WebGL on the
// CPU takes a core and half a gigabyte, so ten at once would be slower than three in turn, and could take the machine down.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = join(tmpdir(), 'padlevel-slots');
const read = (f) => { try { return Number(readFileSync(f, 'utf8')) || 0; } catch { return 0; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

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
      } catch { const pid = read(f); if (pid && !alive(pid)) rmSync(f, { force: true }); }
    }
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
  }
}
