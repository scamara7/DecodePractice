import sys, time; sys.path.insert(0, 'lib'); import numpy as np
from body import *; from pattern import *; import sew
from xpbd import Cloth
src = open('test_tee.py').read(); exec(src[src.index('def tee('):src.index('import json')] if 'import json' in src else src[src.index('def tee('):src.index('t = time.time()')])
t = time.time(); F, B = tee(); S = body('top', arm=37, step=1.15, grid_only=True); bd = body('top', arm=37, step=2.); thin = bd['v']-bd['n']*3.0; maps = sew.depth_maps(thin, bd['f']); print('setup', round(time.time()-t, 1))
sewn = ['shR', 'undR', 'sideR', 'shL', 'undL', 'sideL']; C = Cloth()
for P, s in ((F, -1), (B, 1)):
    y = sew.envelope(P, s, maps, clear=1.5, sewn=sewn); C.add(P.name, np.stack([P.v[:, 0]*.88, y, P.v[:, 1]+1.5], 1), P.v, P.f if s < 0 else P.f[:, ::-1])
for e in sewn: C.weld('front', F.edge[e], 'back', B.edge[e])
C.build(gsm=260, bend=float(sys.argv[1]) if len(sys.argv) > 1 else 120); C.tether('front', F.poly).tether('back', B.poly); print('built', len(C.X), len(C.E), len(C.B), len(C.T), round(time.time()-t, 1))
C.run(S, 25, off=(3., 0), damp=5); C.run(S, 50, damp=1.5, self_r=.7); C.run(S, 35, damp=5, self_r=.7)
out = (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../lab/x.png'; np.savez(out.replace('.png', '.npz'), f=C.panel('front'), b=C.panel('back'), ff=F.f, bf=B.f[:, ::-1]); print('total', round(time.time()-t, 1))
import quick; quick.clay([(C.panel('front'), F.f), (C.panel('back'), B.f[:, ::-1])], out); print('rendered', round(time.time()-t, 1))
