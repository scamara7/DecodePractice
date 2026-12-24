// The front page dial. The hand stands still at noon and the day turns under it.
// A native sideways scroller does the moving (three copies of the twelve, so it never ends); everything you see follows its position.
const HOURS = [5, 6.25, 7.5, 9, 11, 12, 13, 17, 18.5, 22.5, 24, 25.5]           // where the sun is for each of the twelve
const mod = (a, n) => ((a % n) + n) % n
export function dial(box, { start = 0, words, onPiece }) {
  const $ = s => box.querySelector(s), track = $('#track'), rim = $('.rim'), sun = $('.sun'), word = $('#word'), path = word.firstElementChild, hangs = [...box.querySelectorAll('.hang')], N = hangs.length, still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const own = [...track.children], copy = () => own.map(li => { const c = li.cloneNode(true); c.setAttribute('aria-hidden', 'true'); c.firstElementChild.tabIndex = -1; return c })
  track.prepend(...copy()); track.append(...copy())
  let W = track.clientWidth, now = -1, frame = -1, frames = null, raf = 0, idle = 0, ring = .6   // ring: how near the front a picture has to be to load
  words?.().then(f => { frames = f; frame = -1; draw() }).catch(() => {})
  const at = () => track.scrollLeft / W - N
  const to = (i, smooth = !still) => track.scrollTo({ left: (i + N) * W, behavior: smooth ? 'smooth' : 'instant' })
  function draw() {
    raf = 0
    if (track.clientWidth !== W) return
    const t = mod(at(), N); if (Math.abs(t - start) > .05) ring = 3.2
    hangs.forEach((h, i) => {
      const d = mod(i - t + N / 2, N) - N / 2, a = Math.abs(d), on = a < 2.7
      h.style.visibility = on ? 'visible' : 'hidden'
      if (a < ring) { const im = h.firstElementChild; if (im.dataset.src) { im.src = im.dataset.src; delete im.dataset.src } }
      if (on) { h.style.transform = `rotate(${d * 30}deg)`; h.style.zIndex = 9 - Math.round(a); h.firstElementChild.style.transform = `scale(${1 - Math.min(a, 1) * .24})` }
    })
    rim.style.transform = `rotate(${-t * 30}deg)`
    const i = Math.floor(t), f = t - i, h0 = HOURS[i], h1 = i === N - 1 ? HOURS[0] + 24 : HOURS[i + 1], hour = mod(h0 + (h1 - h0) * f, 24)
    sun.style.setProperty('--sx', Math.max(-1, Math.min(1, (hour - 12) / 7)).toFixed(3))
    const q = Math.round(hour * 2) % 48
    if (frames && q !== frame) { frame = q; path.setAttribute('d', frames[q][0]); word.style.setProperty('--gap', (frames[q][1] / 4.92).toFixed(2) + '%') }
    const near = Math.round(t) % N
    if (near !== now) { now = near; onPiece(now) }
  }
  const rest = () => { const p = at(); if (p < -.5 || p >= N - .5) { track.scrollLeft += (p < 0 ? N : -N) * W } }   // jump to the same place in the middle copy
  track.addEventListener('scroll', () => { raf ||= requestAnimationFrame(draw); clearTimeout(idle); idle = setTimeout(rest, 160) }, { passive: true })
  const step = k => to(Math.round(at()) + k)
  $('#back').onclick = () => step(-1); $('#next').onclick = () => step(1)
  box.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); step(k); track.querySelectorAll('a')[mod(now + k, N) + N].focus({ preventScroll: true }) } })
  // a mouse can drag it too; a tap on a neighbour turns to it instead of opening the piece in front
  let held = null
  track.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) held = { x: e.clientX, s: track.scrollLeft, moved: false } })
  addEventListener('pointermove', e => { if (!held) return; const d = e.clientX - held.x; if (Math.abs(d) > 5 && !held.moved) { held.moved = true; track.classList.add('held') } if (held.moved) track.scrollLeft = held.s - d * 1.15 })
  addEventListener('pointerup', () => { if (!held) return; const h = held; if (h.moved) { const d = track.scrollLeft - h.s, i = Math.round(at() + Math.sign(d) * Math.min(.35, Math.abs(d) / W)); to(i); setTimeout(() => { track.classList.remove('held'); held = null }, still ? 0 : 420) } else held = null })
  track.addEventListener('click', e => { if (held?.moved) return e.preventDefault(); const r = track.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, edge = Math.min(.24, 90 / r.width + .1); if (e.detail && (x < edge || x > 1 - edge)) { e.preventDefault(); step(x < .5 ? -1 : 1) } })
  // the browser moves the scroller itself when the width changes, so go by the piece that was in front, not by the old position
  const size = new ResizeObserver(() => { const w = track.clientWidth; if (w && w !== W) { const i = now; W = w; track.scrollLeft = (i + N) * W; draw() } }); size.observe(track)
  track.scrollLeft = (start + N) * W; draw()
  // the piece in front first, then its neighbours, then the ones you would turn to
  const front = hangs[start].firstElementChild, wide = r => { if (r > ring) { ring = r; draw() } }, next = () => { wide(1.6); setTimeout(wide, 1200, 3.2) }
  front.complete ? next() : ['load', 'error'].forEach(e => front.addEventListener(e, next, { once: true }))
  return () => size.disconnect()
}
