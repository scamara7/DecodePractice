// Seeded random numbers. The simulation never calls Math.random: the same seed and the same inputs
// must always give the same play, or replays, tests and calibration are worthless.

export class Rng {
  constructor(seed = 1) { this.seed(seed); }

  seed(seed) {
    // splitmix32 to spread small seeds over the xoshiro state
    let a = (typeof seed === 'string' ? hash(seed) : seed) >>> 0;
    const next = () => {
      a = (a + 0x9e3779b9) | 0;
      let t = a ^ (a >>> 16); t = Math.imul(t, 0x21f0aaad);
      t ^= t >>> 15; t = Math.imul(t, 0x735a2d97);
      return (t ^ (t >>> 15)) >>> 0;
    };
    this.s0 = next(); this.s1 = next(); this.s2 = next(); this.s3 = next() || 1;
    this._spare = null;
    return this;
  }

  u32() { // xoshiro128**
    const r = Math.imul(rotl(Math.imul(this.s1, 5), 7), 9) >>> 0;
    const t = this.s1 << 9;
    this.s2 ^= this.s0; this.s3 ^= this.s1; this.s1 ^= this.s2; this.s0 ^= this.s3;
    this.s2 ^= t; this.s3 = rotl(this.s3, 11);
    return r;
  }

  next() { return this.u32() / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  sign() { return this.next() < 0.5 ? -1 : 1; }

  /** Standard normal, optionally scaled and clipped to +-limit standard deviations. */
  normal(mean = 0, sd = 1, limit = 4) {
    let z;
    if (this._spare !== null) { z = this._spare; this._spare = null; }
    else {
      const u = Math.max(1e-12, this.next()), v = this.next();
      const r = Math.sqrt(-2 * Math.log(u));
      z = r * Math.cos(2 * Math.PI * v);
      this._spare = r * Math.sin(2 * Math.PI * v);
    }
    return mean + sd * Math.max(-limit, Math.min(limit, z));
  }

  /** Weighted pick: weights is an array aligned with arr. */
  weighted(arr, weights) {
    let sum = 0; for (const w of weights) sum += Math.max(0, w);
    let r = this.next() * sum;
    for (let i = 0; i < arr.length; i++) { r -= Math.max(0, weights[i]); if (r <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }

  /** Independent stream, so adding a call in one system does not reshuffle another. */
  fork(label) { return new Rng((this.u32() ^ hash(String(label))) >>> 0); }

  save() { return [this.s0, this.s1, this.s2, this.s3, this._spare]; }
  load(s) { [this.s0, this.s1, this.s2, this.s3, this._spare] = s; }
}

function rotl(x, k) { return ((x << k) | (x >>> (32 - k))) >>> 0; }

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
