import sys, time; sys.path.insert(0, 'lib'); import numpy as np
from body import *; from pattern import *; import sew, quick
def tee(half=31., length=74., neck=10.5, fdrop=9.5, bdrop=2.5, sh=(27.5, 6.0), sl_top=(47.5, 23.5), sl_open=22., sl_ang=46., under=(31., 30.), top=156.5, h=1.0):
    """flat tee including sleeves; returns front, back Panels (z up, HPS at `top`)"""
    a = np.radians(sl_ang); ax = np.array([np.sin(a), -np.cos(a)]); perp = np.array([-ax[1]*-1*-1, -ax[0]]); perp = np.array([-np.cos(a), -np.sin(a)]); st = np.array([sl_top[0], -sl_top[1]]); sb = st+perp*sl_open
    HPS = np.array([neck, 0.]); SH = np.array([sh[0], -sh[1]]); U = np.array([under[0], -under[1]]); HEM = np.array([half, -length])
    shoulder = np.vstack([bez(HPS, HPS+(SH-HPS)*.5, SH-(SH-HPS)*.25, SH, 12)[:-1], bez(SH, SH+(SH-HPS)*.18, st-(st-SH)*.45, st, 16)])
    cuff = line(st, sb); und = np.vstack([bez(sb, sb+(U-sb)*.55, U+np.array([.5, 5.5]), U+np.array([0, -4.5]), 24)]); side = line(U+np.array([0, -4.5]), HEM)
    def mk(drop, nm):
        cn = np.array([0, -drop]); nk = bez(cn, cn+[neck*.62, 0], HPS+[0-.2, -drop*.62], HPS, 24)
        R = [('neckR', nk), ('shR', shoulder), ('cuffR', cuff), ('undR', und), ('sideR', side)]; hem = [('hem', line(HEM, HEM*[-1, 1]))]; L = [(n[:-1]+'L', mirror(p)) for n, p in R[::-1]]
        E = [(n, np.asarray(p)+[0, top]) for n, p in R+hem+L]; return Panel(nm, E, h)
    return mk(fdrop, 'front'), mk(bdrop, 'back')
import json; cfg=json.loads(sys.argv[1]); out=sys.argv[2]
t = time.time(); F, B = tee(); print('verts', len(F.v), len(B.v), round(time.time()-t, 1), 's')
bd = body('top', arm=37, step=1.7); thin = bd['v']-bd['n']*3.2; maps = sew.depth_maps(thin, bd['f'])
sewn = ['shR', 'undR', 'sideR', 'shL', 'undL', 'sideL']; D = sew.Drape()
for P, s in ((F, -1), (B, 1)):
    y = sew.envelope(P, s, maps, clear=2.0, sewn=sewn); D.add(P.name, np.stack([P.v[:, 0]*cfg.get('sx',.87), y, P.v[:, 1]+cfg.get('lift',1.5)], 1), np.stack([P.v[:, 0], np.zeros(len(y)), P.v[:, 1]], 1), P.f if s < 0 else P.f[:, ::-1])
for e in sewn: D.weld('front', F.edge[e], 'back', B.edge[e])
r = D.run(thin, bd['v'], frames=cfg.get('frames',70), body_faces=bd['f'], fabric=cfg.get('fab'), body_friction=cfg.get('bf',.5), quality=cfg.get('q',7), self_coll=cfg.get('sc',False))
np.savez((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../lab/'+out+'.npz', f=r['front'], b=r['back'], ff=F.f, bf=B.f[:, ::-1])
quick.clay([(r['front'], F.f), (r['back'], B.f[:, ::-1])], (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../lab/'+out+'.png'); print('total', round(time.time()-t, 1))
