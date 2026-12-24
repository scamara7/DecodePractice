import sys, time, os, json; sys.path.insert(0, 'lib'); sys.path.insert(0, '..'); import numpy as np
from finish import *; import shoot
sys.argv=['x','120']; t=time.time(); src=open('test_x.py').read(); exec(src[:src.index("import quick; quick.clay")])
g = Garment('oversized-tee-test')
for P in (F, B): g.panel(P.name, C.panel(P.name), P.v, P.f if P.name == 'front' else P.f[:, ::-1], P.poly)
g.weld(); print('welded', len(g.V), len(g.F), round(time.time()-t, 1)); H = {}
for P in (F, B):
    h = Height(g, P.name); nk = np.vstack([P.v[P.edge['neckL']][:-1], P.v[P.edge['neckR']]]); band = h.offset(nk, 2.4, -1); band = band if len(band) else nk
    b1 = [LineString(nk).parallel_offset(r, sd, join_style=1) for r in (2.4,) for sd in ('left', 'right')]; b1 = [np.asarray(q.coords) for q in b1]; inside = max(b1, key=lambda q: -q[:, 1].mean()); h.ribs(nk, .25, 2.35).seam(inside, .07, .10); s2 = [np.asarray(LineString(nk).parallel_offset(r, sd, join_style=1).coords) for r in (2.75, 3.25) for sd in ('left', 'right')]
    for a, b in ((0, 1), (2, 3)): h.stitches(min(s2[a], s2[b], key=lambda q: q[:, 1].mean()))
    for e in ('cuffR', 'cuffL', 'hem'):
        p = P.v[P.edge[e]]
        for r in (2.3, 2.9):
            q = [np.asarray(LineString(p).parallel_offset(r, sd).coords) for sd in ('left', 'right')]; c0 = np.array([0, 118.]); h.stitches(min(q, key=lambda z: np.linalg.norm(z.mean(0)-c0)))
    for sd in (1, -1):
        sh = np.array([sd*27.5, 156.5-6.]); un = np.array([sd*31, 156.5-32]); h.seam(bez(sh, sh+[-sd*1.5, -8], un+[-sd*3.2, 7], un, 40), .06, .11, .03)
    h.knit(); H[P.name] = h.a
np.savez('oversized-tee-test.npz', V=g.V, F=g.F, UV=g.UV, M=g.M, names=[p['name'] for p in g.parts], extra=np.array(g.extra, dtype=object)); print('heights', round(time.time()-t, 1))
shoot.shoot('oversized-tee-test.npz', 'oversized-tee-test/raw', res=(960, 1200), samples=24, heights=H, views=('front',))
k = 1200*.84/((g.V[:, 2].max()-g.V[:, 2].min())); json.dump(dict(panels=['front', 'back'], canvas=g.canvas, pxcm=k), open('oversized-tee-test/spec.json', 'w')); import mock; mock.pack('oversized-tee-test'); s = mock.Shot('oversized-tee-test', 'front')
from atelier.core import *
c = g.canvas['front']; W, Hh = int(c['w']*40), int(c['h']*40); X, Y = grid(W, Hh, 40, center=False); chk = ink((((X//4).astype(int)+(Y//4).astype(int)) % 2).astype(np.float32), '#e9e4d6')
save((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../lab/m1.png', contact([mock.on_bg(s.compose(color='#ececea')), mock.on_bg(s.compose(color='#16171a')), mock.on_bg(s.compose(art={'front': chk}, color='#4a0d18'))], 3, bg='#d9dad7', pad=0)); print('all', round(time.time()-t, 1))
