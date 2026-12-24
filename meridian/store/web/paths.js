// Where things live on the real site.
export const paths = cat => ({
  href(page, arg, color) {
    if (page === 'home') return '/'
    if (page === 'piece') return `/p/${arg}${Number.isInteger(color) && color !== cat.pieces.find(p => p.slug === arg).lead ? '?c=' + color : ''}`
    if (page === 'shop') return arg ? `/shop?hour=${arg}` : '/shop'
    if (page === 'sizes') return arg ? `/sizes#s-${arg}` : '/sizes'
    if (page === 'order') return arg ? `/order?id=${encodeURIComponent(arg.id)}&key=${encodeURIComponent(arg.key)}` : '/order'
    return `/${page}${arg ? '#' + arg : ''}`
  },
  pic: (code, color, side) => `/i/${code}-${color}-${side}.webp`,
  mid: (code, color, side) => `/m/${code}-${color}-${side}.webp`,
  small: (code, color) => `/k/${code}-${color}.webp`,
  sheet: code => `/s/${code}.webp`,
  close: code => `/z/${code}.webp`,
  img: name => `/b/${name}`,
  mesh: g => `/g/${g}.json`,
  light: g => `/g/${g}.webp`,
  cloth: (code, color) => `/t/${code}-${color}.webp`,
})
