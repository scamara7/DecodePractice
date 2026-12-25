// A crowd is a few hundred people, so that is how it is built: a few hundred small voices, each with its own pitch, vowel, seat
// and moment, added into one loop. 'talk' is a full stadium between plays, 'roar' is the same people on their feet.
const VOWELS = [[730, 1090], [570, 840], [300, 870], [530, 1840], [660, 1720], [440, 1020]]; // ah aw oo eh ae oh

const KIND = {
  talk: { len: 7.0, voices: 520, pitch: [95, 260], dur: [0.09, 0.34], bend: [0.92, 1.08], air: 0.25, bed: 0.055 },
  roar: { len: 6.0, voices: 420, pitch: [150, 430], dur: [0.7, 2.6], bend: [1.12, 0.86], air: 0.45, bed: 0.16 },
};

/** Renders in slices of a few milliseconds so that a phone never misses a frame while it works. */
export async function crowdBuffer(ctx, kind) {
  const K = KIND[kind], rate = 24000, n = Math.floor(K.len * rate), buf = ctx.createBuffer(2, n, rate), L = new Float32Array(n), R = new Float32Array(n); let until = performance.now() + 5;
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let v = 0; v < K.voices; v++) {
    const [f1, f2] = VOWELS[(Math.random() * VOWELS.length) | 0], woman = Math.random() < 0.42, size = woman ? 1.17 : 1, p0 = rnd(...K.pitch) * (woman ? 1.45 : 1), len = Math.floor(rnd(...K.dur) * rate), at = Math.floor(Math.random() * n), pan = Math.random(), near = Math.pow(Math.random(), 2.6), amp = 0.05 + 0.3 * near;
    voice(L, R, n, at, len, p0, K.bend, f1 * size * rnd(0.92, 1.08), f2 * size * rnd(0.92, 1.08), K.air, amp * Math.sqrt(1 - pan), amp * Math.sqrt(pan), rate, near);
    if (performance.now() > until) { await new Promise((r) => setTimeout(r, 6)); until = performance.now() + 5; }
  }
  // the thousands who are too far away to be anyone: soft noise with the colour of voices, joined at the ends
  for (const [d, seed] of [[L, 1], [R, 2]]) { let a = 0, b = 0, m = 0; for (let i = 0; i < n + 4000; i++) { const w = Math.random() * 2 - 1; a += 0.16 * (w - a); b += 0.035 * (a - b); m = 1 + 0.25 * Math.sin((i / n) * Math.PI * 2 * (3 + seed)); if (i >= 4000) { const k = i - 4000, f = Math.min(1, (n - k) / 4000); d[k] += (a - b) * K.bed * 6 * m * f; if (k < 4000) d[k] += 0; } } }
  let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); const g = 0.85 / (top || 1); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
  // meet at the seam
  const x = 1800; for (const d of [L, R]) for (let i = 0; i < x; i++) { const k = i / x; d[n - x + i] = d[n - x + i] * (1 - k) + d[i] * k * 0.6 + d[n - x + i] * k * 0.4; }
  buf.copyToChannel(L, 0); buf.copyToChannel(R, 1); return buf;
}

function voice(L, R, n, at, len, pitch, bend, f1, f2, air, gl, gr, rate, near) {
  const w1 = Math.exp(-Math.PI * 95 / rate), w2 = Math.exp(-Math.PI * 130 / rate), a1 = 2 * w1 * Math.cos(2 * Math.PI * f1 / rate), a2 = 2 * w2 * Math.cos(2 * Math.PI * f2 / rate), b1 = -w1 * w1, b2 = -w2 * w2, up = Math.min(len * 0.3, rate * 0.12), down = len * 0.45, wob = 4.5 + Math.random() * 2, soft = 0.25 + 0.6 * near;
  let ph = Math.random(), y1 = 0, y2 = 0, z1 = 0, z2 = 0, lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len, p = pitch * (t < 0.3 ? bend[0] + (1 - bend[0]) * (t / 0.3) : 1 + (bend[1] - 1) * ((t - 0.3) / 0.7)) * (1 + 0.012 * Math.sin(i / rate * wob * 6.283)); ph += p / rate; if (ph >= 1) ph -= 1;
    const src = (1 - 2 * ph) * (1 - air) + (Math.random() * 2 - 1) * air, y = src + a1 * y1 + b1 * y2; y2 = y1; y1 = y; const z = src + a2 * z1 + b2 * z2; z2 = z1; z1 = z;
    const env = i < up ? i / up : i > len - down ? (len - i) / down : 1, s = (y * (1 - w1) * 1.6 + z * (1 - w2) * 1.1) * env; lp += soft * (s - lp);
    const k = (at + i) % n; L[k] += lp * gl; R[k] += lp * gr;
  }
}
