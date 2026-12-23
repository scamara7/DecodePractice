"""Writes every master file of the Meridian identity. python build.py"""
import sys, os, math, json; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import symbol as Y, wordmark as W
def tf(d, k=1., dx=0., dy=0., rot=0.):
    """similarity transform of an svg path made of absolute M L Q C A Z"""
    import re; t = re.findall(r'[MLQCAZ]|-?\d*\.?\d+(?:e-?\d+)?', d); out = []; i = 0; c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); f = lambda v: ('%.2f' % v).rstrip('0').rstrip('.') or '0'
    def pt(x, y): x, y = x*k, y*k; return f(x*c-y*s+dx)+' '+f(x*s+y*c+dy)
    n = dict(M=2, L=2, Q=4, C=6, A=7, Z=0); cmd = None
    while i < len(t):
        if t[i] in n: cmd = t[i]; i += 1; out.append(cmd)
        if n[cmd] == 0: continue
        a = list(map(float, t[i:i+n[cmd]])); i += n[cmd]
        out.append(' '.join([f(a[0]*k), f(a[1]*k), f(a[2]+rot), str(int(a[3])), str(int(a[4])), pt(a[5], a[6])]) if cmd == 'A' else ' '.join(pt(a[j], a[j+1]) for j in range(0, len(a), 2)))
        if i < len(t) and t[i] not in n: out.append('L' if cmd == 'M' else cmd)
    return ''.join(out)
def poly(n, R, flat=True): o = 180/n if flat else 0; return [(R*math.sin(math.radians(360*i/n+o)), -R*math.cos(math.radians(360*i/n+o))) for i in range(n)]
P = lambda pts: 'M'+'L'.join('%.2f %.2f' % p for p in pts)+'Z'
def letters(R, cap, cut='small'):
    """MERI before noon, DIAN after: eight letters stand where eight hours stood (8 9 10 11 | 1 2 3 4)"""
    keep = {n: getattr(W, n) for n in W._CUTS[cut]}; [setattr(W, k, v) for k, v in W._CUTS[cut].items()]; out = []
    for ch, hr in zip('MERIDIAN', (8, 9, 10, 11, 1, 2, 3, 4)):
        p, w = W.FN[ch](W.OPEN[ch][0]+W.OPEN[ch][1]*(1.0 if ch in 'MN' else .86), W.STEM); b = p.bounds; cx = (b[0]+b[2])/2; out.append(tf(W._d(p, -cx, 50., 1.), cap/100, 0, 0)); out[-1] = tf(tf(out[-1], 1, 0, -R), 1, 0, 0, hr*30)
    [setattr(W, k, v) for k, v in keep.items()]; return ''.join(out)
def symbol(cut='master'): d, ky, b, *_ = Y.d(cut); return d, ky, b
def seal(lettered=True, night=False, cut='master', Rm=None):
    d, ky, b = symbol(cut); m = tf(d, 1, 0, -ky); R = 770 if lettered else 636; rim = 34 if lettered else 38
    if lettered: m += letters(604, 118)
    return (P(poly(12, R))+m) if night else (P(poly(12, R))+P(poly(12, R-rim/math.cos(math.pi/12))[::-1])+m), R
def lockup(kind='horizontal', hour=12):
    d, ky, b = symbol()
    if kind == 'horizontal': w, ww = W.wordmark_path(hour, 100); cap = 468; k = cap/100; x = b[2]+150; return d+tf(w, k, x, 234-cap), (b[0], b[1], x+ww*k, b[3])
    w, ww = W.wordmark_path(hour, 100); k = 1.9; x = -ww*k/2; return d+tf(w, k, x, b[3]+118), (min(x, b[0]), b[1], max(-x, b[2]), b[3]+118+100*k)
ICON = 'M7.5 0L9 6.4V7.2L11.6 5.4L14 7.6V12.6L15 13.4L12.8 16L11 14.2V9.2L10.2 8.6L9 9.6V12.9L9.9 13.6L7.8 16L6 14.2V10.2L4 12V12.9L4.9 13.6L2.8 16L1 14.2V9.2L0 8.4L2.6 5.4L4 6.8V10.1L6 8.3V6.4Z M7.5 7.1A.95 .95 0 1 0 7.5 9A.95 .95 0 1 0 7.5 7.1Z'
def svg(d, box, m=0., title='Meridian', rule='evenodd'): x0, y0, x1, y1 = box; return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0-m:.1f} {y0-m:.1f} {x1-x0+2*m:.1f} {y1-y0+2*m:.1f}"><title>{title}</title><path fill="#000" fill-rule="{rule}" d="{d}"/></svg>\n'
if __name__ == '__main__':
    out = {}
    for c, n in (('master', 'symbol'), ('small', 'symbol-small')): d, ky, b = symbol(c); out[n] = (d, b, 'evenodd')
    for h, n in ((12, 'noon'), (6, 'dawn'), (18, 'dusk'), (0, 'midnight')):
        d, w = W.wordmark_path(h, 100); out['wordmark-'+n] = (d, (0, -1.5, w, 100), 'nonzero')
    d, w = W.wordmark_path(12, 100, 'small'); out['wordmark-small'] = (d, (0, -1.5, w, 100), 'nonzero')
    for n, a in (('seal-am', (True, False)), ('seal-pm', (True, True)), ('dial-am', (False, False)), ('dial-pm', (False, True))): d, R = seal(*a, cut='master'); r = R*math.cos(math.pi/12); out[n] = (d, (-r, -r, r, r), 'evenodd')
    for k in ('horizontal', 'stacked'): d, b = lockup(k); out['lockup-'+k] = (d, b, 'evenodd')
    out['icon-16'] = (ICON, (0, 0, 16, 16), 'evenodd'); meta = {}
    for n, (d, b, r) in out.items(): open(f'{HERE}/{n}.svg', 'w').write(svg(d, b, title='Meridian '+n.replace('-', ' '), rule=r)); meta[n] = dict(d=d, box=[round(v, 2) for v in b], rule=r)
    json.dump(meta, open(f'{HERE}/marks.json', 'w')); print(sorted(out), {n: len(v['d']) for n, v in meta.items()})
