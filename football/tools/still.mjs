// The pictures everybody sees while the game loads: the title as the game itself draws it, without the menu, once upright, once for
// a phone held sideways, once for a window nearly as wide as it is high, once for a big screen. index.html shows the one that fits; the living title takes over in the same place.
//   node tools/still.mjs [tall,low,square,wide]          run it after the men, the light or the title have changed, commit assets/ui/start-*.webp
import { writeFileSync, mkdirSync } from 'node:fs';
import { open } from './shoot.mjs';
const OUT = new URL('../assets/ui/', import.meta.url).pathname, SHAPES = [['tall', '390x844', 2, 0.62], ['low', '844x390', 1.7, 0.6], ['square', '848x988', 1.25, 0.6], ['wide', '1440x810', 1.2, 0.62]].filter((s) => !process.argv[2] || process.argv[2].split(',').includes(s[0]));
mkdirSync(OUT, { recursive: true });
for (const [name, size, dpr, quality] of SHAPES) {
  const { tab, errors, close } = await open({ size, dpr, touch: name === 'tall' || name === 'low', timeout: 170000, init: "try { localStorage.setItem('padlevel.settings', JSON.stringify({ tier: 'high', dynamicRes: false })); } catch {}" });
  await tab.waitForFunction('window.READY === true');
  const [w, h, url] = await tab.evaluate(async (q) => {
    const a = PL.app; a.manual = true; const s = a.stage; a.render(0); await a.athletes.fetching; s.t = 0; s.cam.fresh = true;
    for (let i = 0; i < 3; i++) a.render(0);                                                                      // the light on the men is one picture behind
    return [a.canvas.width, a.canvas.height, a.canvas.toDataURL('image/webp', q)];
  }, quality);
  const b = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(`${OUT}start-${name}.webp`, b); console.log(name, `${w}x${h}`, `${(b.length / 1024).toFixed(0)} KB`, errors.length ? errors.slice(0, 3) : ''); await close();
}
process.exit(0);
