// Starts the shop on the real site.
import cat from './cat.js'
import { start } from './app.js'
import { paths } from './paths.js'

const q = new URLSearchParams(location.search), here = new URL('.', import.meta.url).href
start({
  cat, ...paths(cat),
  async api(path, body) {
    let r
    try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }) } catch { throw new Error('You seem to be offline. Please try again in a moment.') }
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j.message || 'The shop is not answering. Please try again in a minute.'), j)
    return j
  },
  words: () => fetch(here + 'word.json').then(r => r.json()),
  trim: code => cat.trims[code],
  lined: code => cat.trims.lined[code],
  go: (url, instead) => instead ? location.replace(url) : location.assign(url),
  here: () => ({ arg: q.get('hour') || location.hash.slice(1).replace(/^s-/, ''), color: q.has('c') ? +q.get('c') : undefined, id: q.get('id'), key: q.get('key'), back: q.get('back') }),
  mark(...to) { history.replaceState(history.state, '', paths(cat).href(...to)) },
})
