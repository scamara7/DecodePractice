// The document around a page. The builder writes one file per page with it.
import { esc, shirt } from './kit.js'
import { frame } from './pages.js'

// Runs before the first paint: the light of your own hour, or the one you chose. Pages about one piece keep the light of that piece.
// It also remembers a button you press before the shop's script is there. The script then presses it for you.
export const LIGHT = `(function(d,h,v){try{v=JSON.parse(localStorage.getItem('meridian.light'))}catch(e){}if(!d.dataset.own)d.dataset.hour=v||(h>4&&h<10?'06':h>9&&h<16?'12':h>15&&h<20?'18':'00')})(document.documentElement,new Date().getHours());addEventListener('click',function(e){var b=!window.awake&&e.target.closest&&e.target.closest('button');if(b){window.tap=b;e.preventDefault()}},true)`
// Right behind the big picture: a link to another color shows that color from the start.
export const EARLY = `(function(c,s){if(c)s.src=s.src.replace(/-[0-4]-([fb])/,'-'+c[1]+'-$1')})(/[?&]c=([0-4])/.exec(location.search),document.getElementById('shot'))`
// Right behind the dial: the piece of your hour is asked for before any other picture.
export const FIRST = `(function(h,p,t,i,m){while(i<p.length&&p[i].dataset.h!==h)i++;if(!p[i])i=0;m=p[i].firstElementChild;m.fetchPriority='high';m.src=m.dataset.src;m.removeAttribute('data-src');t[0].hidden=true;t[i].hidden=false})(document.documentElement.dataset.hour,document.querySelectorAll('.hang'),document.querySelectorAll('#tell article'),0)`
export const FONTS = (dir = 'fonts') => [['Grenze', 600, 'Grenze-600'], ['Ysabeau Office', '400 700', 'YsabeauOffice']].flatMap(([name, w, f]) => [['latin-ext', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0'], ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212']].map(([s, r]) => `@font-face{font-family:"${name}";font-weight:${w};font-display:swap;src:url(${dir}/${f}-${s}.woff2) format("woff2");unicode-range:${r}}`)).join('\n')

const SKY = { '06': '#9db4c4', 12: '#dfe0db', 18: '#d0913f', '00': '#121316' }
export function doc(x, page, { path, v, url = '', mail = '' }) {
  const { cat } = x, p = page.piece, title = page.page === 'home' ? 'Meridian: 52 pieces for four hours of the day' : `${page.title}, Meridian`, hidden = ['bag', 'order', 'lost'].includes(page.page), card = `${url}/o/${p ? p.code : 'meridian'}.jpg`
  const ld = p && { '@context': 'https://schema.org', '@type': 'Product', name: `${p.name}, ${shirt(cat, p).name}`, description: p.line, brand: { '@type': 'Brand', name: 'Meridian' }, material: shirt(cat, p).fabric, color: p.colors.map(c => c.name).join(', '), image: ['f', 'b'].map(s => url + x.pic(p.code, p.lead, s)), url: url + path }
  return `<!doctype html>
<html lang="en" data-page="${page.page}" data-hour="${p ? p.hour : '12'}"${p ? ' data-own="1"' : ''}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(page.desc)}">${hidden ? '\n<meta name="robots" content="noindex">' : `\n<link rel="canonical" href="${url}${path}">
<meta property="og:title" content="${esc(page.page === 'home' ? 'Meridian' : page.title)}"><meta property="og:description" content="${esc(page.desc)}"><meta property="og:type" content="${p ? 'product' : 'website'}"><meta property="og:url" content="${url}${path}"><meta property="og:image" content="${card}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`}
<meta name="theme-color" content="${SKY[p ? p.hour : '12']}">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/touch.png">
<link rel="preload" href="/_/${v}/fonts/Grenze-600-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/_/${v}/fonts/YsabeauOffice-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/_/${v}/shop.css">
<script>${LIGHT}</script>
${['live', 'app', 'kit', 'words', 'dial', 'cat'].map(m => `<link rel="modulepreload" href="/_/${v}/${m}.js">`).join('')}
<script type="module" src="/_/${v}/live.js"></script>${ld ? `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body>
${frame(x, page.html, page.page)}
<noscript><p class="oops">The bag and the checkout need JavaScript. You can still look at everything.</p></noscript>
</body></html>
`
}
