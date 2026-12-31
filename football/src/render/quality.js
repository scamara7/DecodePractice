// How much picture a machine can afford: four tiers, a first guess, a stopwatch that corrects the guess before anybody
// sees a picture, a governor that trades resolution for frame rate while the game runs, and a tiled renderer for
// stills far larger than any screen.
//
// Everything that costs GPU time in src/render reads its budget from here, so a tier can be judged in one place.

export const TIER_NAMES = ['low', 'medium', 'high', 'ultra'];

export const TIERS = {
  low: {                      // phones from about 2018 on, and laptops without a real GPU
    dpr: 1.5, pixels: 1.0e6,  // canvas limit: device pixel ratio and total pixels
    desk: 1.06e6,             // on a screen that is no phone's, a picture up to this size is painted exactly, dot for dot (1366 x 768 here, 1920 x 1200 on medium): stretched by three hundredths it is soft in stripes
    least: 0.5,               // the smallest render scale worth showing; below it the next tier down is the better picture
    msaa: 2, small: true,     // samples; small = 32-bit HDR colour (R11G11B10) instead of 64-bit
    aniso: 2, turf: 512,      // anisotropy; size of the baked grass tile
    shadow: 0, shadowTaps: 0, // no shadow map: every light uses the soft body shadows instead
    shade: 768, armSteps: 11, // size of the picture of everybody from above (the soft shadows take half), samples toward each group of lamps
    stamp: 512, words: 2048, logo: 512, sky: 2048, // wear map width, end zone lettering, midfield mark, sky picture
    house: 0.5,               // the stands behind the game: how large their own soft picture is (house.js); high and ultra have a real lens
    bloom: 4, ao: 0, motion: 0, dofTaps: 22, sharpen: 0.45, particles: 0.35, env: 256,
  },
  medium: {                   // current iPhones: about 936 x 2026, four fifths of what their screen can show
    dpr: 2.4, pixels: 1.95e6, desk: 2.31e6, least: 0.55, msaa: 4, small: true, aniso: 4, turf: 1024,
    shadow: 1536, shadowTaps: 6, shade: 1024, armSteps: 13,
    stamp: 1024, words: 2048, logo: 1024, sky: 2048,
    house: 0.5, bloom: 5, ao: 0, motion: 0, dofTaps: 30, sharpen: 0.45, particles: 0.6, env: 256,
  },
  high: {                     // laptops and desktops with a real GPU, iPad Pro
    dpr: 2, pixels: 5.0e6, least: 0.6, msaa: 4, small: false, aniso: 8, turf: 1024,
    shadow: 2048, shadowTaps: 12, shade: 1536, armSteps: 15,
    stamp: 1536, words: 4096, logo: 2048, sky: 4096,
    blades: { reach: 7.5, near: 170, far: 70 }, // single blades of grass around the camera: how far, how many in a quarter of a metre
    bloom: 6, ao: 6, motion: 8, dofTaps: 40, sharpen: 0.25, particles: 1, env: 256,
  },
  ultra: {                    // desktop cards with power to spare; 4K and supersampling
    dpr: 3, pixels: 8.9e6, least: 0.6, msaa: 8, small: false, aniso: 16, turf: 2048,
    shadow: 4096, shadowTaps: 16, shade: 2048, armSteps: 16,
    stamp: 2048, words: 4096, logo: 2048, sky: 4096,
    blades: { reach: 11, near: 300, far: 130 },
    bloom: 6, ao: 12, motion: 12, dofTaps: 60, sharpen: 0.20, particles: 1.6, env: 512,
  },
};

/** The settings behind whatever was passed as "quality": a tier name, the object from createQuality, or nothing. */
export function tierOf(quality) {
  const name = typeof quality === 'string' ? quality : quality?.tier;
  return TIERS[name] ? name : 'high';
}
export const tierConfig = (quality) => TIERS[tierOf(quality)];

/** What the browser is willing to say about the machine. */
export function deviceHints(gl) {
  const n = globalThis.navigator || {}, dbg = gl?.getExtension?.('WEBGL_debug_renderer_info');
  const ua = n.userAgent || '', touch = (n.maxTouchPoints || 0) > 1;
  return {
    gpu: String((dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl?.getParameter?.(gl.RENDERER) || ''),
    mobile: /iPhone|iPad|iPod|Android|Mobile/.test(ua) || (/Macintosh/.test(ua) && touch),   // iPads claim to be Macs
    phone: /iPhone|iPod|Android.*Mobile/.test(ua),
    cores: n.hardwareConcurrency || 4, memory: n.deviceMemory || 0,
  };
}

/** First guess at a tier. Names lie and some browsers hide them, so src/app/pace.js times real pictures before it is believed. */
export function guessTier({ gpu = '', mobile = false, phone = mobile, cores = 4, memory = 0 } = {}) {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return 'low';
  if (mobile) {
    if (/Adreno.*\b[3-5]\d\d\b|Mali-[TG][3-6]\d?\b|PowerVR/i.test(gpu) || (memory && memory <= 3)) return 'low';
    return !phone && cores >= 8 ? 'high' : 'medium';          // eight cores in a tablet means an M-class chip
  }
  if (/RTX *(30[789]|40[789]|50[789])\d|RX *(6[89]|7[89]|90)\d\d|Apple M\d+ (Pro|Max|Ultra)|RTX *[A6]\d000/i.test(gpu)) return 'ultra';
  if (/Intel(?!.*\bArc\b)|UHD|Iris|\bHD Graphics|Radeon(\(TM\))? (Vega|Graphics|\d{3}M?\b)|Adreno|Mali|PowerVR|Tegra|MX *\d{3}\b/i.test(gpu)) return 'medium';   // graphics that share their memory with the processor
  return /Apple|NVIDIA|GeForce|Radeon|\bArc\b|Quadro/i.test(gpu) ? 'high' : 'medium';
}

/**
 * What one whole picture costs, in ms. draw() paints it exactly as the game does and one pixel is read back, so the clock
 * stops when the chip has finished and not when it has been asked. A chip that was asleep needs a few pictures to wake
 * up: the quick ones count. A machine far too slow for the picture gives itself away with the first one.
 */
export async function timePicture(gl, draw, { least = 3, most = 16, span = 260, enough = 700, now = () => performance.now(), rest = null } = {}) {
  const pixel = new Uint8Array(4), times = []; let total = 0;
  while (times.length < most && total < enough && (times.length < least || total < span)) {
    const t = now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); const ms = now() - t; times.push(ms); total += ms; await rest?.();          // the menu goes on in between
  }
  times.sort((a, b) => a - b); return times[times.length >> 2];
}

const ROOM = 0.6;             // share of a frame the picture may take: the rest is for the game, the browser and a chip that gets warm
const FIXED = 0.2;            // share of a picture that costs the same at any size: men's bones, shadow maps

/** Real pixels for each pixel of the page that a tier paints at its full size. */
const fullness = (tier, width, height, dpr) => { const c = TIERS[tier], d = Math.min(dpr, c.dpr), all = Math.max(1, width * height * d * d); return dpr < 2 && all <= c.desk ? d : d * Math.min(1, Math.sqrt(c.pixels / all)); };
/** The smallest share of a tier's full size worth showing. page: width, height, pixel ratio. Where one real pixel stands for one of the page, as on most laptops, a smaller
 *  picture is soft everywhere: there the next tier down takes over as soon as its picture is the sharper one. On the screen of a phone hardly anybody sees that. */
const smallest = (tier, page, sharp) => { const i = TIER_NAMES.indexOf(tier), c = TIERS[tier]; return i ? Math.min(1, Math.max(c.least, Math.min(sharp, fullness(TIER_NAMES[i - 1], ...page)) / fullness(tier, ...page))) : c.least; };

/** From what one picture cost to the picture that fits: { tier, scale }. A tier other than the one timed wants to be timed again. */
export function fitPicture(ms, tier, targetFps = 60, scale = 1, page = [390, 844, 3]) {
  const room = 1000 / targetFps * ROOM, i = TIER_NAMES.indexOf(tier), least = smallest(tier, page, 0.85);
  const fit = scale * Math.sqrt(Math.max(0.01, (room / ms - FIXED) / (1 - FIXED)));
  if (fit < least && i > 0) return { tier: TIER_NAMES[ms > room * 9 ? 0 : i - 1], scale: 1 };
  return { tier, scale: fit > 0.9 && fullness(tier, ...page) < 1.5 ? 1 : Math.max(least, Math.min(1, fit)) };      // the room is measured generously: a tenth less of every line is not worth it
}

/**
 * Keeps the game at its target frame rate by moving one number, the render scale, as rarely as it can: a picture whose sharpness
 * comes and goes is as bad as one that jerks.
 *
 * A browser only tells us when pictures were shown, and those times snap to the display's refresh. How many came late says whether
 * there is trouble, and their mean says what a picture costs: a chip that needs 19 ms shows every seventh one a refresh later. So
 * the size that fits is worked out and taken in one step. It looks at half seconds:
 *   - More than a third late, twice in a row: a smaller picture at once. Nobody can play like this.
 *   - One in seven late, twice in a row, or one in thirty over some seconds: at the next calm moment, where nobody sees the change.
 *   - A smaller picture that did not help: the size was not to blame, but the processor, the browser or a battery saver that shows
 *     30 or 40 a second. The old size comes back, and nothing is tried for minutes unless it gets much worse.
 *   - All well for a minute: a little larger. If that was too much, the next try waits twice as long.
 * slow: for how long (ms) it has been too slow with nothing left to give. Then this tier has too much in it for the machine.
 */
export class Governor {
  constructor({ targetFps = 60, min = 0.5, max = 1, start = max } = {}) {
    this.target = this.budget = this.median = 1000 / targetFps; this.min = min; this.max = max; this.scale = Math.min(max, Math.max(min, start));
    this.frames = []; this.span = 0; this.skip = 250; this.long = 0;
    this.past = [];                                           // the half seconds at this size
    this.wish = null; this.last = null;                       // wish: { to, now, up, over }, taken when the moment is right. last: { from, over, up }, until it is clear what it was good for
    this.vain = null; this.wait = 60000; this.still = 0; this.seen = 0;      // vain: { over, left, wait }: smaller did not help. wait: before the next try upwards. still, seen: ms since the last change, and those of them it has judged
    this.slow = 0; this.stuck = false;
  }

  /** Feed the time between two shown pictures, in ms. calm: a change of size would not be noticed now. idle: nobody is playing (the call sheet, a menu), so what comes late does not count. Returns true when the scale has changed. */
  push(ms, calm = true, idle = false) {
    if (!(ms > 0) || ms > 1500) { this.forget(); return false; }                            // a hidden tab or a loading pause
    this.long = ms > 250 ? this.long + 1 : 0;
    if (this.long === 1 || this.long === 2) { this.forget(); return false; }                // a hiccup; three in a row are a machine that cannot keep up
    if (this.skip > 0) { this.skip -= ms; return false; }
    this.still += ms; if (this.vain) this.vain.left -= ms;
    if (idle) this.forget(); else { this.frames.push(ms); this.span += ms; if (this.frames.length >= 30 || this.span >= 450 && this.frames.length >= 4) this.judge(); }
    return !!this.wish && (calm || this.wish.now) && this.take();
  }

  judge() {
    const f = this.frames, n = f.length, ms = this.span, late = count(f, (t) => t > this.budget * 1.3), mid = this.median = [...f].sort((a, b) => a - b)[n >> 1], now = { n, late, ms, even: count(f, (t) => Math.abs(t - mid) < mid * 0.12) > n * 0.85 }, { past, last, vain } = this, before = past.at(-1);
    past.push(now); if (past.length > 24) past.shift(); this.seen += ms;
    if (this.budget > this.target && this.median < this.budget * 0.75) { this.budget = this.target; past.length = 0; this.forget(); return; }        // the battery saver has let go
    const all = add(past), both = (s) => !!before && before.late > before.n * s && late > n * s, spread = count(past, (w) => w.late) * 2 >= past.length;
    const T = both(0.35) ? now : both(0.14) ? add([before, now]) : all.ms > 4000 && all.late > all.n * 0.035 && spread ? all : null, urgent = T === now, over = T ? T.ms / T.n - this.budget : 0;
    const least = this.scale <= this.min * 1.02, share = T ? T.late / T.n : 0;
    this.slow = T && (least || this.stuck) && share > (least ? 0.05 : 0.14) ? this.slow + ms : Math.max(0, this.slow - ms);
    if (last && (T || this.seen > (last.up ? 15000 : 30000))) {
      this.last = null;
      if (T && last.up) { this.wait = Math.min(600000, this.wait * 2); this.wish = { to: last.from, now: urgent }; }                                 // too much of a good thing
      else if (T && over > last.over * 0.6) {                                                                                                        // it was not the size
        if (mid > this.target * 1.3 && mid < 36 && now.even && before?.even) { this.budget = mid; past.length = 0; this.slow = 0; } else this.stuck = true;
        const wait = vain ? Math.min(600000, vain.wait * 2) : 120000; this.vain = { over, wait, left: wait }; this.wish = { to: last.from, now: urgent }; this.forget(); return;
      }
    }
    this.forget(); if (vain && vain.left < 0 && !T) this.stuck = false;
    if (T && !least && !this.wish && (!this.vain || this.vain.left < 0 || over > this.vain.over * 2 + 1)) this.wish = { to: this.fit(T.ms / T.n), now: urgent, over };
    else if (T && this.wish) this.wish.now ||= urgent; else if (!T && this.wish?.over && all.late < all.n * 0.02) this.wish = null;                    // it has gone by itself
    if (!this.wish && !T && this.scale < this.max && this.still > this.wait && all.ms > 10000 && all.late < all.n * 0.015) this.wish = { to: this.scale * 1.07, up: true };
  }

  /** The size at which a picture that costs so many ms now takes seven eighths of a refresh. */
  fit(ms) { return Math.max(this.min, this.scale * Math.sqrt(Math.max(0.02, (this.budget * 0.88 / ms - FIXED) / (1 - FIXED)))); }

  take() {
    const { to, up, over } = this.wish, from = this.scale; this.wish = null; if (!this.set(to)) return false;
    this.last = up || over ? { from, over, up } : null; return true;
  }

  forget() { this.frames.length = 0; this.span = 0; }

  set(scale) {
    scale = Math.min(this.max, Math.max(this.min, scale));
    if (Math.abs(scale - this.scale) < 0.012) return false;
    this.scale = scale; this.skip = 200; this.still = this.seen = 0; this.past.length = 0; this.forget();       // let the resize itself pass before judging again
    return true;
  }
}
const count = (list, f) => list.reduce((k, x) => k + (f(x) ? 1 : 0), 0), add = (list) => list.reduce((s, w) => { s.n += w.n; s.late += w.late; s.ms += w.ms; return s; }, { n: 0, late: 0, ms: 0 });

/**
 * The live quality object handed to createWorld and createPost.
 *
 *   const quality = createQuality({ renderer, tier: 'auto', renderScale: 1, targetFps: 60 });
 *
 * tier 'auto' guesses from the device. renderScale (0.5 to 2) is the ceiling, above 1 it supersamples; with dynamic
 * on, the governor moves between 0.5 and that ceiling. post.render() feeds the clock, nobody else has to.
 */
export function createQuality({ renderer = null, tier = 'auto', renderScale = 1, targetFps = 60, dynamic = true, hints = null } = {}) {
  const known = hints || deviceHints(renderer?.getContext?.()), listeners = new Set();
  let governor, last = 0, cost = null;                        // cost: { ms, px: what the stopwatch found at that many pixels, at: the size the scale was last chosen for }
  const q = {
    hints: known, targetFps, dynamic, version: 0, guess: guessTier(known), page: [globalThis.innerWidth || 390, globalThis.innerHeight || 844, globalThis.devicePixelRatio || 1],
    hold: false,                                              // true while pictures are timed or built: nothing may change size then
    calm: true, idle: false,                                  // calm: nobody would notice a change of size now (a menu, the call sheet, a cut). idle: nobody plays. src/app/app.js says so
    tier: TIERS[tier] ? tier : guessTier(known),                // guess: what 'auto' means here, corrected by src/app/pace.js
    get config() { return TIERS[q.tier]; },
    get scale() { return governor.scale; },
    /** Size of the canvas and of the 3D picture behind it, in real pixels, for a viewport in CSS pixels. To the very pixel: the owner's window is 987 high, and a canvas of 988 in it is soft in its middle. */
    sizeFor(width, height, ratio = globalThis.devicePixelRatio || 1) {
      const px = (v) => Math.max(2, Math.round(v)), k = fullness(q.tier, width, height, ratio), w = px(width * k), h = px(height * k); q.page[0] = width; q.page[1] = height; q.page[2] = ratio; const full = w * h;
      if (cost && Math.abs(Math.log(full / cost.at)) > 0.2) { cost.at = full; restart(foreseen(full)); }      // the window has become the whole screen, or a phone was turned: what a picture will cost now is known without making him wait for the first late ones
      return { width: w, height: h, renderWidth: px(w * governor.scale), renderHeight: px(h * governor.scale) };
    },
    /** Called once per shown frame with performance.now(). Returns true when the render size changed. */
    tick(now) {
      const ms = now - last; last = now;
      if (!q.dynamic || q.hold || !(ms > 0)) return false;
      if (!governor.push(ms, q.calm, q.idle)) return false;
      q.version++;
      return true;
    },
    /** The clock stood still on purpose: a menu, a new stadium, a hidden page. */
    pause() { last = 0; governor.forget(); },
    /** A lower tier when even the smallest picture stays too slow for a few seconds, else null. Changing it is the caller's move. */
    suggestTier() { const i = TIER_NAMES.indexOf(q.tier); return q.dynamic && governor.slow > 3500 && i > 0 ? TIER_NAMES[i - 1] : null; },
    /** Nothing left to give and still too slow: an even 30 looks better than an uneven 40. */
    suggestSteady() { return q.dynamic && q.tier === 'low' && governor.slow > 5000 && governor.median < 45 && q.targetFps > 30; },
    setTier(name) {
      const next = TIERS[name] ? name : q.guess;
      if (next === q.tier) return;
      q.tier = next; cost = null; q.version++; restart();
      for (const fn of listeners) fn(q);
    },
    /** Player settings: render scale ceiling 0.5..2, target frame rate, dynamic resolution on or off. */
    set({ renderScale: s = renderScale, targetFps: fps = q.targetFps, dynamic: d = q.dynamic } = {}) {
      const start = s === renderScale && d ? governor.scale : Infinity; renderScale = s; q.targetFps = fps; q.dynamic = d; q.version++; restart(start);
    },
    /** The stopwatch: one picture took this long at the full size of the page as it is now. */
    timed(ms) { const [w, h, d] = q.page, k = fullness(q.tier, w, h, d), px = Math.max(1, w * h * k * k); cost = { ms, px, at: px }; },
    /** Begin at this scale instead of the ceiling: what the stopwatch found, or what the last visit ended with. */
    begin(scale) { restart(scale); q.version++; },
    onTier(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  /** The scale for a page of so many pixels: a picture grows dearer with every one of them, but for its fixed share. */
  function foreseen(px) { const f = fitPicture(cost.ms * (FIXED + (1 - FIXED) * px / cost.px), q.tier, q.targetFps, 1, q.page); return f.tier === q.tier ? f.scale : 0; }
  function restart(start = Infinity) {
    const max = Math.min(2, Math.max(0.5, renderScale));
    governor = new Governor({ targetFps: q.targetFps, min: Math.min(smallest(q.tier, q.page, 0.7), max), max, start });
  }
  restart();
  return q;
}

// ---- stills -------------------------------------------------------------------------------------------------

/** Cut a picture into tiles of at most size pixels, in rows from the top. */
export function tilePlan(width, height, size) {
  const rows = [];
  for (let y = 0; y < height; y += size) {
    const row = [];
    for (let x = 0; x < width; x += size) row.push({ x, y, w: Math.min(size, width - x), h: Math.min(size, height - y) });
    rows.push(row);
  }
  return rows;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(...parts) {
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC[(c ^ p[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * PNG written strip by strip through the browser's own deflate, so an 8K still never needs an 8K canvas (iPhones stop
 * at 16.7 million pixels). push() takes whole rows of RGBA from the top; finish() returns the Blob.
 */
export class PngWriter {
  constructor(width, height) {
    this.width = width; this.previous = new Uint8Array(width * 3);
    const deflate = new CompressionStream('deflate');
    this.writer = deflate.writable.getWriter();
    this.chunks = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', header(width, height)), chunk('sRGB', Uint8Array.of(0))];
    this.done = (async () => {
      const reader = deflate.readable.getReader();
      for (;;) { const { value, done } = await reader.read(); if (done) break; this.chunks.push(chunk('IDAT', value)); }
    })();
  }
  async push(rgba, rows) {
    const w = this.width, line = w * 3 + 1, out = new Uint8Array(line * rows); let up = this.previous;
    for (let y = 0; y < rows; y++) {
      const o = y * line, cur = new Uint8Array(w * 3);
      for (let x = 0, i = y * w * 4, k = 0; x < w; x++, i += 4, k += 3) { cur[k] = rgba[i]; cur[k + 1] = rgba[i + 1]; cur[k + 2] = rgba[i + 2]; }
      out[o] = 2;                                             // filter "up": cheap, and good for photographs of grass
      for (let k = 0; k < cur.length; k++) out[o + 1 + k] = cur[k] - up[k];
      up = cur;
    }
    this.previous = up;
    await this.writer.write(out);
  }
  async finish() {
    await this.writer.close(); await this.done;
    return new Blob([...this.chunks, chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
  }
}
function header(w, h) { const b = new Uint8Array(13), v = new DataView(b.buffer); v.setUint32(0, w); v.setUint32(4, h); b[8] = 8; b[9] = 2; return b; }
function chunk(name, data) {
  const out = new Uint8Array(data.length + 12), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8); v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/**
 * Render one frame at any size up to 7680 x 4320 and return it as a Blob.
 *
 *   const blob = await renderStill({ post, camera, options: { dof: 0.6, focusDist: 9 }, samples: 8 }, 7680, 4320);
 *
 * view.post     the object from createPost (it knows the renderer, the scene and the grade)
 * view.camera   camera to shoot with (default: the one post was made with); its aspect is handled here
 * view.options  the same options post.render takes
 * view.samples  sub-pixel positions averaged per tile on top of MSAA (default 4)
 * view.type     'image/jpeg' (default) or 'image/png'; JPEG falls back to PNG where no canvas that large exists
 * view.progress called with 0..1
 */
export async function renderStill(view, width, height) {
  width = Math.round(Math.min(7680, Math.max(16, width))); height = Math.round(Math.min(4320, Math.max(16, height)));
  const { post, options = {}, samples = 4, type = 'image/jpeg', quality = 0.95, progress = null } = view;
  const shot = post.beginStill(width, height, { ...options, camera: view.camera });
  const rows = tilePlan(width, height, shot.tile), total = rows.reduce((n, r) => n + r.length, 0);
  let canvas = null, png = null, n = 0;
  if (type !== 'image/png') canvas = bigCanvas(width, height);
  if (!canvas) png = new PngWriter(width, height);
  const g = canvas?.getContext('2d');
  try {
    for (const row of rows) {
      const strip = png ? new Uint8Array(width * row[0].h * 4) : null;
      for (const t of row) {
        const pixels = shot.draw(t, samples);                 // RGBA rows, top row first
        if (g) g.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, 0, t.w * t.h * 4), t.w, t.h), t.x, t.y);
        else for (let y = 0; y < t.h; y++) strip.set(pixels.subarray(y * t.w * 4, (y + 1) * t.w * 4), (y * width + t.x) * 4);
        progress?.(++n / total);
        await new Promise((r) => setTimeout(r, 0));           // keep the page alive between tiles
      }
      if (png) await png.push(strip, row[0].h);
    }
  } finally { shot.end(); }
  if (png) return png.finish();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('the browser could not encode the still'))), type, quality));
}

/** A canvas of the wanted size, or null when this browser cannot really hold one (it would come out blank). */
function bigCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return null;
  g.fillStyle = '#f00'; g.fillRect(w - 1, h - 1, 1, 1);
  try { return g.getImageData(w - 1, h - 1, 1, 1).data[0] === 255 ? c : null; } catch { return null; }
}
