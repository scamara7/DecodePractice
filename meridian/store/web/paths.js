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
  worn: code => `/w/${code}.webp`,
  close: (code, color) => `/z/${code}-${color}.webp`,
  img: name => `/b/${name}`,
})
