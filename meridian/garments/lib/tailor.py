"""Meridian tailoring: patterns -> drape -> finish -> shoot.  python tailor.py <stage> <garment> [view]"""
import sys, os, json, time; HERE = os.path.dirname(os.path.abspath(__file__)); G = os.path.dirname(HERE); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(G))
import numpy as np
from body import *; from pattern import *; from finish import *
TOP = 156.5
def lerp(a, b, t): return np.asarray(a, float)*(1-t)+np.asarray(b, float)*t
def off(p, r, toward):
    """parallel curve at distance r on the side of point `toward`"""
    best = None
    for sd in ('left', 'right'):
        q = LineString(p).parallel_offset(r, sd, join_style=1); q = max(q.geoms, key=lambda z: z.length) if hasattr(q, 'geoms') else q
        if q.is_empty: continue
        c = np.asarray(q.coords); d = np.linalg.norm(c.mean(0)-toward); best = (d, c) if best is None or d < best[0] else best
    return best[1]

# ------------------------------------------------------------------ patterns
def top_pattern(half=31., hem_half=None, length=74., neck=10.5, fdrop=9.5, bdrop=2.5, v=False, sh=(27.5, 6.0), sl_top=(47.5, 23.5), sl_open=22., sl_ang=46., under=(31., 30.), h=1.0, rib_hem=0, rib_cuff=0, sleeveless=False, hem_curve=0., counts=None, wrist=None, fhem=0., **_):
    hem_half = hem_half or half; HPS = np.array([neck, 0.]); SH = np.array([sh[0], -sh[1]]); U = np.array([under[0], -under[1]]); HEM = np.array([hem_half, -length]); counts = counts or {}
    if sleeveless:
        shoulder = bez(HPS, lerp(HPS, SH, .33), lerp(HPS, SH, .66), SH, 10); arm = bez(SH, SH+[-1.8, -10.], U+np.array([-7.5, 1.0]), U, 40); parts = [('shR', shoulder), ('armR', arm), ('sideR', bez(U, lerp(U, HEM, .33), lerp(U, HEM, .66), HEM, 20))]
    else:
        a = np.radians(sl_ang); st = np.array([sl_top[0], -sl_top[1]]); perp = np.array([-np.cos(a), -np.sin(a)]); sb = st+perp*sl_open
        shoulder = np.vstack([bez(HPS, lerp(HPS, SH, .5), lerp(SH, HPS, .22), SH, 14)[:-1], bez(SH, SH+(SH-HPS)*.22, lerp(st, SH, .5), st, 26)]); Ue = U+np.array([0, -5.]); und = bez(sb, lerp(sb, U, .60), U+np.array([.35, 6.]), Ue, 34); parts = [('shR', shoulder), ('cuffR', line(st, sb)), ('undR', und), ('sideR', bez(Ue, lerp(Ue, HEM, .33), lerp(Ue, HEM, .66), HEM, 20))]
    def mk(drop, nm, vee):
        cn = np.array([0., -drop]); nk = bez(cn, cn+[neck*.28, drop*.26], HPS+[-.5, -drop*.42], HPS, 30) if vee else bez(cn, cn+[neck*.60, 0], HPS+[-.15, -drop*.60], HPS, 30)
        R = [('neckR', nk)]+parts; hc = hem_curve+(fhem if nm == 'front' else 0); hem = bez(HEM, HEM*[.5, 1]+[0, -hc], HEM*[-.5, 1]+[0, -hc], HEM*[-1, 1], 40); L = [(n[:-1]+'L', mirror(p)) for n, p in R[::-1]]
        c2 = {k+s: v for k, v in counts.get(nm, {}).items() for s in 'RL'}; return Panel(nm, [(n, np.asarray(p)+[0, TOP]) for n, p in R+[('hem', hem)]+L], h, counts=c2)
    return dict(front=mk(fdrop, 'front', v), back=mk(bdrop, 'back', False))
def leg_pattern(waist=36., hip=37., rise=30., inseam=74., hem_c=19., hem_w=28., knee_w=None, h=1.0, z0=109., side_curve=1.0, hem_round=0., fork=(5., 10.), seat=1.5, **_):
    """four leg pieces (front/back x right/left) with curved crotch seams; z0 = waist top height"""
    W = np.array([waist, 0.]); HP = np.array([hip, -rise*.62]); L = rise+inseam; ho = np.array([hem_c+hem_w/2, -L]); hi = np.array([hem_c-hem_w/2, -L]); k = -(rise+inseam*.45); kc = hem_c*.60+4.2; top = bez(W, W+[.2, -rise*.22], HP+[-.1, rise*.2], HP, 16)[:-1]
    out = np.vstack([top, bez(HP, HP+[.25*side_curve, -(L-rise*.62)*.33], ho+[(HP[0]-ho[0])*.25, (L-rise*.62)*.33], ho, 40)]) if not knee_w else np.vstack([top, bez(HP, HP+[.2, -10], np.array([kc+knee_w/2, k+16]), np.array([kc+knee_w/2, k]), 24)[:-1], bez(np.array([kc+knee_w/2, k]), np.array([kc+knee_w/2, k-14]), ho+[0, 12], ho, 24)])
    hem = bez(ho, lerp(ho, hi, .33)+[0, -hem_round], lerp(ho, hi, .66)+[0, -hem_round*.6], hi, 24); n_in = max(8, int(round(inseam*1.02)))
    def mk(ext, drop, side):
        F = np.array([-ext, -rise-drop]); C1 = np.array([0., -rise*.55]); ins = bez(hi, hi+[-(hi[0]+ext)*.10, inseam*.38], F+[ext*.62+1.0, -inseam*.22], F, 50) if not knee_w else np.vstack([bez(hi, hi+[0, 12], np.array([kc-knee_w/2, k-14]), np.array([kc-knee_w/2, k]), 24)[:-1], bez(np.array([kc-knee_w/2, k]), np.array([kc-knee_w/2, k+14]), F+[ext*.62+.8, -10], F, 26)])
        cr = np.vstack([bez(F, F+[ext*.62, .5], C1+[0, -rise*.17], C1, 30)[:-1], line(C1, [0, 0])]); R = [('out', out), ('hem', hem), ('ins', ins), ('cr', cr), ('waist', line([0, 0], W))]
        E = R if side == 'R' else [(n, mirror(p)) for n, p in R[::-1]]; return Panel('leg', [(n, np.asarray(p, float)+[0, z0]) for n, p in E], h, counts=dict(ins=n_in))
    return dict(frontR=mk(fork[0], 0., 'R'), frontL=mk(fork[0], 0., 'L'), backR=mk(fork[1], seat*0, 'R'), backL=mk(fork[1], seat*0, 'L'))
class Pair:
    """both leg pieces seen as one flat front (or back): the canvas artwork is drawn on"""
    def __init__(self, R, L): n = len(R.v); self.v = np.vstack([R.v, L.v]); self.edge = {**{k+'R': v for k, v in R.edge.items()}, **{k+'L': v+n for k, v in L.edge.items()}}; self.poly = R.poly.union(L.poly).buffer(.02).buffer(-.02); self.poly = max(self.poly.geoms, key=lambda g: g.area) if hasattr(self.poly, 'geoms') else self.poly; self.edge['waist'] = np.r_[self.edge['waistL'], self.edge['waistR'][1:]]
def hood_pattern(nf, nb, neck_len, H=36., D=25., h=1.0):
    """one hood side. p: from the face opening back; q: up. edges: open (face), crown (to other side), neck"""
    A = np.array([0., 0.]); T = np.array([1.5, H]); B = np.array([neck_len, 1.5]); op = bez(A, [-.8, H*.33], [-.4, H*.72], T, 36); cr = np.vstack([bez(T, [D*.42, H+1.8], [D+1.5, H*.93], [D+1.2, H*.62], 34)[:-1], bez([D+1.2, H*.62], [D+.9, H*.36], [neck_len+1.0, H*.16], B, 30)]); nk = bez(B, [neck_len*.66, -.9], [neck_len*.33, -1.2], A, 40)
    return Panel('hood', [('open', op), ('crown', cr), ('neck', nk)], h, counts={'neck': nf+nb})

# ------------------------------------------------------------------ garment book (cm, grams, dyn cm)
BOOK = {
 'essential-tee': dict(kind='top', p=dict(half=26.5, hem_half=27.5, fhem=2.4, length=76.5, neck=8.9, fdrop=9.0, bdrop=2.2, sh=(21.8, 4.9), sl_top=(38.6, 18.4), sl_open=17.0, sl_ang=48, under=(26.5, 25.5), hem_curve=.8), arm=38, gsm=180, bend=55, rib=1.9, armhole=(20.6, 5.2), hem_st=(2.2, 2.75), thick=.12),
 'youth-tee': dict(kind='top', p=dict(half=27.0, hem_half=27.5, fhem=2.4, length=69, neck=8.6, fdrop=8.0, bdrop=2.0, sh=(23.6, 5.2), sl_top=(41.0, 20.0), sl_open=18.6, sl_ang=47, under=(27, 25)), arm=38, gsm=210, bend=95, rib=2.1, armhole=(22.8, 5.0), hem_st=(2.0, 2.6), thick=.14, scale=.92),
 'walking-tee': dict(kind='top', p=dict(half=31.5, hem_half=31.5, fhem=2.4, length=78, neck=10.0, fdrop=9.2, bdrop=2.4, sh=(28.5, 6.2), sl_top=(50.5, 26.5), sl_open=23.0, sl_ang=44, under=(31.5, 31)), arm=38, gsm=280, bend=190, rib=2.6, armhole=(28, 6.2), hem_st=(2.6, 3.2), thick=.18, walk=True, azim=dict(front=-20, back=-20)),
 'oversized-tee': dict(kind='top', p=dict(half=32.5, hem_half=33, fhem=2.4, length=80, neck=10.0, fdrop=9.2, bdrop=2.4, sh=(28.5, 6.2), sl_top=(51.0, 26.0), sl_open=23.5, sl_ang=45, under=(32.5, 31)), arm=38, gsm=280, bend=210, rib=2.6, armhole=(28, 6.2), hem_st=(2.6, 3.2), thick=.18, trunk=1.18),
 'football-jersey': dict(kind='top', p=dict(half=33, hem_half=33.5, fhem=2.4, length=80, neck=10.4, fdrop=14.5, bdrop=2.4, v=True, sh=(28, 6.0), sl_top=(53.2, 26.8), sl_open=22.5, sl_ang=46, under=(33, 32)), arm=40, gsm=200, bend=110, rib=2.4, armhole=(27, 6.0), hem_st=(2.2, 2.8), thick=.14, yoke=(20.5, 17.5), trunk=1.15),
 'basketball-jersey': dict(kind='top', p=dict(half=28.5, hem_half=31, fhem=2.2, length=82, neck=9.6, fdrop=15.0, bdrop=3.4, v=True, sh=(18.6, 3.6), under=(28.5, 27.5), sleeveless=True), arm=50, gsm=170, bend=75, rib=2.2, hem_st=(2.2, 2.8), thick=.13, mesh=True, trunk=1.12),
 'sweatshirt': dict(kind='top', p=dict(half=32, hem_half=31, length=73, neck=9.6, fdrop=8.0, bdrop=2.0, sh=(26.5, 5.6), sl_top=(76.7, 51.3), sl_open=14.5, sl_ang=48, under=(32, 34)), arm=23, gsm=400, bend=420, rib=2.4, armhole=(25.6, 5.6), rib_hem=(6.5, .81), rib_cuff=(7.0, .78), thick=.28, hang=dict(ang=13, fwd=5, elbow=1, elbow_fwd=13)),
 'hoodie': dict(kind='top', p=dict(half=35, hem_half=33, length=71, neck=10.2, fdrop=9.0, bdrop=2.4, sh=(29.5, 6.4), sl_top=(79.0, 51.3), sl_open=15.5, sl_ang=48, under=(35, 36.5)), arm=25, gsm=450, bend=520, rib=0, armhole=(29, 6.4), rib_hem=(6.0, .77), rib_cuff=(6.5, .72), hood='up', hood_h=33.5, hood_d=26.5, hang=dict(ang=16, fwd=5, elbow=1, elbow_fwd=12), pocket=dict(top=11.5, mid=18.5, bot=18.5, h=19.5, y0=-64.0, cut=12.5), thick=.32),
 'oversized-hoodie': dict(kind='top', p=dict(half=33.5, hem_half=32.5, length=76, neck=10.2, fdrop=9.0, bdrop=2.4, sh=(27.8, 6.0), sl_top=(81.0, 54.0), sl_open=15.0, sl_ang=48, under=(33.5, 35.5)), arm=21, gsm=420, bend=430, rib=0, armhole=(27, 6.0), rib_hem=(6.5, .79), rib_cuff=(7.0, .74), hood='down', hang=dict(ang=11, fwd=4, elbow=1, elbow_fwd=12), pocket=dict(top=12.0, mid=18.0, bot=18.0, h=21., y0=-69., cut=13.5), thick=.30, hand=22.),
 'button-up': dict(kind='top', p=dict(half=31.5, hem_half=32.5, fhem=2.4, length=80, neck=9.2, fdrop=17.5, bdrop=2.2, v=True, sh=(25.8, 5.6), sl_top=(51.0, 29.0), sl_open=20.5, sl_ang=43, under=(31.5, 30)), arm=36, gsm=160, bend=130, rib=0, armhole=(25, 5.6), hem_st=(2.6,), thick=.12, camp=True, trunk=1.12),
 'cotton-shorts': dict(kind='leg', p=dict(waist=37, hip=39.5, rise=31.5, inseam=18.5, hem_c=19.8, hem_w=36.5, hem_round=2.2, side_curve=1.2, fork=(6, 11)), spread=3.0, leg_wide=6.0, gsm=240, bend=170, waistband=(4.6, .70), hem_st=(2.0,), thick=.16),
 'wide-leg-pants': dict(kind='leg', p=dict(waist=35, hip=36.5, rise=33, inseam=74, hem_c=16.6, hem_w=30.0, fork=(6, 11)), spread=2.6, leg_wide=4.2, gsm=320, bend=300, waistband=(4.4, .74), hem_st=(2.6,), thick=.2),
 'wide-leg-unisex': dict(kind='leg', p=dict(waist=36, hip=37.5, rise=33, inseam=74, hem_c=19.5, hem_w=23.5, knee_w=28.0, fork=(6, 11)), spread=5.5, leg_wide=2.6, gsm=340, bend=330, waistband=(4.6, .72), leg_cuff=(4.2, .86), thick=.24),
}
ORDER = list(BOOK)

def edge(P, *names): """concatenate edges into one polyline (cm)"""; return np.vstack([P.v[P.edge[n]] for n in names])
def neck_line(P): return np.vstack([P.v[P.edge['neckL']][:-1], P.v[P.edge['neckR']]])

# ------------------------------------------------------------------ drape
LOW = dict(ang=21, fwd=5, elbow=3, elbow_fwd=9)     # arms let down beside the body, as on the app's blanks
def drape(gid, low=None):
    import sew; from xpbd import Cloth
    t = time.time(); g = BOOK[gid]; C = Cloth(); out = dict()
    if g['kind'] == 'top':
        P = top_pattern(**g['p']); arm = g['arm']; tr = g.get('trunk', 1.05); hood = g.get('hood'); kw = dict(arm=arm, girth=tr, head=bool(hood), head_r=(10.4, 11.4, 12.2), head_c=(0, -1.0, 172.5)) if hood else dict(arm=arm, girth=tr)
        kx0 = .90; hb = g['p']['half']; sqz = lambda x, k: np.sign(x)*np.where(np.abs(x) < hb, np.abs(x)*k, np.abs(x)-hb*(1-k)) if 'rib_cuff' in g else x*k
        if 'rib_cuff' in g:
            Fq = P['front']; res = lambda q, n=60: np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(q)), q[:, k]) for k in (0, 1)], 1)+[0, 1.5]
            shd = Fq.v[Fq.edge['shR']]; shd = shd[shd[:, 0] > g['armhole'][0]]; und = Fq.v[Fq.edge['undR']][::-1]; mid = (res(shd)+res(und))/2; mid[:, 0] = sqz(mid[:, 0], kx0); S0 = np.array([18.2, 145.6]); dm = np.linalg.norm(mid-S0, axis=1); UP = g.get('upper', 34.); E = mid[np.argmin(np.abs(dm-UP))]; W = mid[-1]
            ang = lambda a, b: float(np.degrees(np.arctan2(b[0]-a[0], a[1]-b[1]))); a0 = ang(S0, E); a1 = ang(E, W); A0 = dict(ang=a0, fwd=1.5, elbow=a0-a1, elbow_fwd=1.5, hand=g.get('hand', 19.), upper=UP); kw = {**kw, 'arms': [A0, A0], 'arm_girth': .90, 'wrist': 2.8}; print('  arm aimed', round(a0, 1), round(a1, 1))
        S = body('top', step=1.15, grid_only=True, **kw); bd = body('top', step=2., **{**kw, 'head': False}); wt = lambda x: 1-.86*np.clip((np.abs(x)-17)/8, 0, 1)*float('rib_cuff' in g); maps = sew.depth_maps(bd['v']-bd['n']*(3.*wt(bd['v'][:, 0]))[:, None], bd['f']); sw = ['shR', 'sideR', 'shL', 'sideL']+([] if g['p'].get('sleeveless') else ['undR', 'undL'])
        def shrinker(Q):
            f = np.ones(len(Q.v)); d = np.tile([1., 0.], (len(Q.v), 1)); st = np.ones(len(Q.v))
            if 'rib_hem' in g:
                H, k = g['rib_hem']; z = Q.v[:, 1]-(TOP-g['p']['length']); m = z < H+.2; f[m] = k; st[m] = 1.6; m2 = (z >= H+.2) & (z < H+2.2) ; f[m2] = k+(1-k)*(z[m2]-H-.2)/2.
            if 'rib_cuff' in g:
                H, k = g['rib_cuff']
                for s in 'RL':
                    e = Q.v[Q.edge['cuff'+s]]; a, b = e[0], e[-1]; u = (b-a)/np.linalg.norm(b-a); n = np.array([-u[1], u[0]]); n = n if n@(Q.v.mean(0)-a) > 0 else -n; z = (Q.v-a)@n; m = (z < H+.2) & (np.sign(Q.v[:, 0]) == (1 if s == 'R' else -1)) & (np.abs(Q.v[:, 0]) > g['p']['half']*.9) & (Q.v[:, 1] < a[1]+H*1.4); f[m] = k; d[m] = u; st[m] = 1.6
            if g.get('rib'): dn = cKDTree(neck_line(Q)).query(Q.v)[0]; m = dn < g['rib']; st[m] = 2.2; f[m] = np.minimum(f[m], .97)
            return dict(shrink=f, sdir=d, stiff=st)
        for nm, s in (('front', -1), ('back', 1)):
            Q = P[nm]; y = sew.envelope(Q, s, maps, clear=1.5, sewn=sw); kx = .90 if 'rib_cuff' in g else .88; C.add(nm, np.stack([sqz(Q.v[:, 0], kx), y, Q.v[:, 1]+1.5], 1), Q.v, Q.f if s < 0 else Q.f[:, ::-1], **shrinker(Q))
        for e in sw: C.weld('front', P['front'].edge[e], 'back', P['back'].edge[e])
        if hood:
            nf = len(P['front'].edge['neckR'])-1; nb = len(P['back'].edge['neckR'])-1; LN = lambda q: np.linalg.norm(np.diff(q, axis=0), axis=1).sum(); nl = LN(edge(P['front'], 'neckR'))+LN(edge(P['back'], 'neckR')); hd = hood_pattern(nf, nb, nl, H=g.get('hood_h', 36.), D=g.get('hood_d', 25.)); P['hoodR'] = hd; P['hoodL'] = hd; p0 = np.vstack(C.pos)
            for s, nm in ((1, 'hoodR'), (-1, 'hoodL')):
                k = 'R' if s > 0 else 'L'; fr = P['front'].edge['neck'+k]; bk = P['back'].edge['neck'+k]; fr = fr if k == 'R' else fr[::-1]; bk = bk if k == 'R' else bk[::-1]   # both run CF->HPS / CB->HPS
                ring = np.r_[fr+C.off['front'][0], (bk[::-1]+C.off['back'][0])[1:]]; N = p0[ring]; ne = hd.edge['neck'][::-1]; u = np.clip(hd.v[:, 0]/nl, 0, 1); ut = np.linspace(0, 1, len(N)); base = np.stack([np.interp(u, ut, N[:, j]) for j in range(3)], 1); q = hd.v[:, 1]
                dc = cKDTree(hd.v[hd.edge['crown']]).query(hd.v)[0]; w = 10.8*np.sqrt(np.clip(1-(1-np.clip(dc/10, 0, 1))**2, 0, 1))+.1; top = np.stack([s*w, -12.5+hd.v[:, 0], TOP-2+q], 1); b = np.clip(q/9, 0, 1); b = b*b*(3-2*b); pos = (base+np.c_[0*q, 0*q, np.maximum(q, 0)])*(1-b[:, None])+top*b[:, None]; pos[ne] = N
                fc = hd.f if s < 0 else hd.f[:, ::-1]; C.add(nm, pos, hd.v, fc, stiff=1.25); C.W.append(np.stack([ne+C.off[nm][0], ring], 1))
            C.weld('hoodR', hd.edge['crown'], 'hoodL', hd.edge['crown'])
        C.build(gsm=g['gsm'], bend=g['bend'])
        for nm in C.names: C.tether(nm, P[nm].poly if nm in P else P['hoodR'].poly)
        if low:     # start from the finished drape and only bring the arms down
            hi = f'{G}/{gid}/drape_high.npz'; os.path.exists(hi) or __import__('shutil').copy(f'{G}/{gid}/drape.npz', hi); d0 = np.load(hi)
            for nm in C.names: C.X[C.idx(nm, np.arange(len(d0[nm])))] = d0[nm]
            C.V[:] = 0; A0 = dict(ang=float(arm), fwd=4., elbow=6., elbow_fwd=10.); g = {**g, 'hang': low}
        elif 'rib_cuff' in g:
            Wg = wt(S[1][0]+S[2]*np.arange(S[0].shape[0]))[:, None, None]; K = 13
            for i in range(K): C.run((S[0]+3.*Wg*(1-(i+1)/K), S[1], S[2]), 2, damp=6, g=(0, 0, -981.*min(1, .15+i/K)), verbose=i == K-1)
        else: C.run(S, 25, off=(3., 0), damp=5)
        if g.get('walk'):
            K = 14
            for i in range(1, K+1):
                a = i/K; a = a*a*(3-2*a); A = [dict(ang=38-14*a, fwd=4+44*a, elbow=6, elbow_fwd=10+42*a), dict(ang=38-14*a, fwd=4-26*a, elbow=6, elbow_fwd=10+10*a)]; S = body('top', step=1.15, grid_only=True, girth=tr, arms=A); C.run(S, 4, damp=3, self_r=.5, verbose=i == K)
        if g.get('hang'):
            low or C.run(S, 14, damp=3, self_r=.75); K = 10 if low else 14; h = g['hang']; import body as BM; wS = np.zeros(len(C.X)); tS = np.zeros(len(C.X)); an = np.radians(g['p']['sl_ang']); ax = np.array([np.sin(an), -np.cos(an)]); sh0 = np.array([g['armhole'][0], TOP-g['armhole'][1]-9.])
            for nm in ('front', 'back'): v = P[nm].v; ts = (np.abs(v[:, 0])-sh0[0])*ax[0]+(v[:, 1]-sh0[1])*ax[1]; on = np.abs(v[:, 0]) > g['armhole'][0]-3; k = C.map[np.arange(len(v))+C.off[nm][0]]; u = np.clip((ts+4)/20, 0, 1)*on; wS[k] = np.maximum(wS[k], u*u*(3-2*u))
            def rot(a, b):
                a, b = a/np.linalg.norm(a), b/np.linalg.norm(b); c = np.cross(a, b); s2 = c@c; k = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); return np.eye(3)+k+k@k*((1-a@b)/max(s2, 1e-12))
            A = A0
            for i in range(1, K+1):
                a = i/K; a = a*a*(3-2*a); A1 = {k: A0[k]*(1-a)+h.get(k, A0[k])*a for k in A0}
                for sd in (-1, 1):   # the cloth of each sleeve travels with the arm inside it
                    J, E0, W0 = BM.arm_points(sd, **A); _, E1, W1 = BM.arm_points(sd, **A1); R1 = rot(E0-J, E1-J); R2 = rot(W0-E0, W1-E0+(E0-E1)); k = np.where((np.sign(C.X[:, 0]) == sd) & (wS > 0))[0]; X = C.X[k]; up = J+(X-J)@R1.T; fo = E1+(X-E0)@R2.T; f = np.clip(((X-E0)@((W0-E0)/np.linalg.norm(W0-E0))+6)/12, 0, 1); f = (f*f*(3-2*f))[:, None]; C.X[k] = X+(up*(1-f)+fo*f-X)*wS[k][:, None]
                A = A1; S = body('top', step=1.15, grid_only=True, **{**kw, 'arms': [A, A]}); C.run(S, 4, damp=2.5, self_r=.55, verbose=i == K)
        C.run(S, 30 if low else 45, damp=1.5, self_r=.75); C.run(S, 24 if low else 40, damp=5, self_r=.75)
        if hood == 'down':
            S2 = body('top', step=1.15, grid_only=True, **{**kw, 'head': False, 'arms': [A, A]}); C.run(S2, 34, g=(0, 760., -640.), damp=2.0, self_r=.8); C.run(S2, 40, g=(0, 160, -960.), damp=2., self_r=.8); C.run(S2, 50, damp=4, self_r=.8)
    else:
        P = leg_pattern(**g['p']); bk = dict(spread=g['spread'], girth=.90, leg_girth=g.get('leg_girth', .86), glute=.6, leg_wide=g.get('leg_wide', 0.)); S = body('bottom', step=1.0, grid_only=True, **bk); bd = body('bottom', step=1.8, **bk); maps = sew.depth_maps(bd['v']-bd['n']*2.5, bd['f'], x0=-60, x1=60, z0=0, z1=130); H, k = g['waistband']; z0 = 109.
        for nm in ('frontR', 'frontL', 'backR', 'backL'):
            s = -1 if nm.startswith('front') else 1; sd = 1 if nm.endswith('R') else -1; Q = P[nm]; f = np.ones(len(Q.v)); st = np.ones(len(Q.v)); d = np.tile([1., 0.], (len(Q.v), 1)); z = z0-Q.v[:, 1]; m = z < H+.2; f[m] = k; st[m] = 1.5; m2 = (z >= H+.2) & (z < H+3); f[m2] = k+(1-k)*(z[m2]-H-.2)/2.8
            if 'leg_cuff' in g: Hc, kc = g['leg_cuff']; zb = Q.v[:, 1]-Q.v[:, 1].min(); m = zb < Hc+.2; f[m] = kc; st[m] = 1.6
            x = Q.v[:, 0]*sd; xc = np.maximum(x, 0); q = Q.v.copy(); q[:, 0] = xc*sd; F, B, M, meta = maps; D = F if s < 0 else B; D = np.where(M, np.maximum(D, 0)+1.3, 0); D = sew.gaussian_filter(sew.maximum_filter(D, size=5), 1.6); y = np.maximum(sew.sample(D, meta, q[:, 0], q[:, 1]), .6)
            E = np.vstack([Q.v[Q.edge['out']], Q.v[Q.edge['ins']]]); dd = cKDTree(E).query(Q.v)[0]; tp = np.clip(dd/6, 0, 1); y = y*np.sqrt(np.clip(1-(1-tp)**2, 0, 1))+.15; w = np.clip(1-z/14., 0, 1); X = np.where(x > 0, x*(1-w*(1-k)*.95)*.97, .12)
            C.add(nm, np.stack([X*sd, s*y, Q.v[:, 1]], 1), Q.v, Q.f if s < 0 else Q.f[:, ::-1], shrink=f, sdir=d, stiff=st)
        for a, b2 in (('frontR', 'backR'), ('frontL', 'backL')):
            for e in ('out', 'ins'): C.weld(a, P[a].edge[e], b2, P[b2].edge[e])
        for a, b2 in (('frontR', 'frontL'), ('backR', 'backL')): C.weld(a, P[a].edge['cr'], b2, P[b2].edge['cr'][::-1])
        C.build(gsm=g['gsm'], bend=g['bend'])
        for nm in C.names: C.tether(nm, P[nm].poly)
        # waist top row rides on an ellipse of the finished elastic length
        per = 2*2*g['p']['waist']*k; r = per/(2*np.pi); a, b = r*1.17, r*.80; th = np.linspace(0, 2*np.pi, 4001); q = np.c_[a*np.sin(th), -b*np.cos(th)]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; s *= per/s[-1]
        for nm in C.names:
            sg = -1 if nm.startswith('front') else 1; e = P[nm].edge['waist']; x = P[nm].v[e, 0]*k; pos = np.mod(x if sg < 0 else per/2-x, per); tx = np.interp(pos, s, q[:, 0]); ty = np.interp(pos, s, q[:, 1]); wob = .22*np.sin(np.arange(len(e))*1.9); wob[[0, -1]] = 0; C.pin(nm, e, np.c_[tx, ty*(1+wob/12), np.full(len(e), z0)])
        C.run(S, 25, off=(2.5, 0), damp=5); C.run(S, 20, damp=4); C.run(S, 60, damp=1.5, self_r=.75); C.run(S, 40, damp=5, self_r=.75)
    os.makedirs(f'{G}/{gid}', exist_ok=True); np.savez(f'{G}/{gid}/drape.npz', **{n: C.panel(n) for n in C.names}); print(gid, 'draped', round(time.time()-t, 1), 's'); return P, C
def patterns(gid):
    g = BOOK[gid]
    if g['kind'] == 'leg': return leg_pattern(**g['p'])
    P = top_pattern(**g['p'])
    if g.get('hood'): LN = lambda q: np.linalg.norm(np.diff(q, axis=0), axis=1).sum(); hd = hood_pattern(len(P['front'].edge['neckR'])-1, len(P['back'].edge['neckR'])-1, LN(edge(P['front'], 'neckR'))+LN(edge(P['back'], 'neckR')), H=g.get('hood_h', 36.), D=g.get('hood_d', 25.)); P['hoodR'] = P['hoodL'] = hd
    return P
def faces(P, nm): return P[nm].f if nm in ('front', 'hoodL', 'frontR', 'frontL') else P[nm].f[:, ::-1]
def clay(gid, w=420, h=525):
    import quick; P = patterns(gid); d = np.load(f'{G}/{gid}/drape.npz'); return quick.clay([(d[n], faces(P, n)) for n in d.files], f'{G}/{gid}/clay.png', w=w, h=h, samples=8, azim=(BOOK[gid].get('azim') or {}).get('front', 0))

# ------------------------------------------------------------------ finish
ZONES = ['trim', 'sleeves', 'yoke', 'pocket', 'collar', 'placket', 'waistband', 'cuffs']
def armhole_curve(g, s):
    x, dz = g['armhole']; a = np.array([x, TOP-dz]); u = np.array([g['p']['under'][0], TOP-g['p']['under'][1]-3.]); c = bez(a, a+[-2.2, -8.5], u+np.array([-4.8, 8.]), u, 50); return c*[s, 1]
def sleeve_poly(g, P, s): a = armhole_curve(g, 1); e = P.v; o = np.vstack([a, e[P.edge['undR']][::-1][4:], e[P.edge['cuffR']][::-1], [[200, 0]]][:3]); o = np.vstack([o, e[P.edge['shR']][::-1]]); o = o[np.r_[True, ~((o[1:, 0] < g['armhole'][0]-.2) & (o[1:, 1] > TOP-g['armhole'][1]-.1))]]; return o*[s, 1]
def band(P, names, r): L = LineString(np.vstack([P.v[P.edge[n]] for n in names])); return L.buffer(r, cap_style=2).intersection(P.poly.buffer(.6))
def pocket_poly(g): k = g['pocket']; y = TOP+k['y0']; return Polygon([(-k['bot'], y), (k['bot'], y), (k['mid'], y+k['h']-k['cut']), (k['top'], y+k['h']), (-k['top'], y+k['h']), (-k['mid'], y+k['h']-k['cut'])])
class Null:
    """stands in for a height map when only measurements are wanted"""
    a = np.zeros((2, 2), np.float32); k = 1; H = W = 2
    def __getattr__(self, n): return lambda *a, **k: self
def flats(gid, P=None):
    """canvas name -> flat piece(s) it covers"""
    P = P or patterns(gid); return dict(front=Pair(P['frontR'], P['frontL']), back=Pair(P['backR'], P['backL'])) if BOOK[gid]['kind'] == 'leg' else dict(P)
def canvases(gid, FL=None):
    M = Garment(gid)
    for n, q in (FL or flats(gid)).items(): M.frame(n, q.poly, flip=n in ('back', 'hoodL'))
    return M
def iron(gid, P, d, R=5.5):
    """press the neckline: rebuild a band of cloth R cm wide round the neck as one smooth surface, front and back together, using the calmer side for both"""
    g = BOOK[gid]
    if g['kind'] != 'top' or g.get('hood'): return d
    from scipy.sparse import coo_matrix, diags; from scipy.sparse.linalg import splu
    nF = len(d['front']); X = np.vstack([d['front'], d['back']]).astype(float); root = np.arange(len(X))
    for e in ('shR', 'shL', 'sideR', 'sideL'):
        if e in P['front'].edge: root[np.asarray(P['back'].edge[e])+nF] = np.asarray(P['front'].edge[e])
    loops = []; dn = np.empty(len(X))
    for n, o in (('front', 0), ('back', nF)):
        ix = np.r_[np.asarray(P[n].edge['neckL'])[:-1], np.asarray(P[n].edge['neckR'])]; q = X[ix+o].copy(); m = q[::-1]*[-1, 1, 1]; c = len(ix)//2; rough = lambda z: np.abs(np.diff(z, 3, axis=0)).sum(); L, Rr = rough(q[:c+1]), rough(q[c:]); w = Rr**2/(L**2+Rr**2+1e-9)   # w = weight of the left half
        t = np.linspace(0, 1, len(ix))[:, None]; wl = np.where(t < .5, w, 1-w); s = q*wl+m*(1-wl)
        from scipy.ndimage import gaussian_filter1d; k = len(ix)*.05; ends = s[[0, -1]].copy(); s2 = gaussian_filter1d(s, k, axis=0, mode='nearest'); f = np.clip(np.minimum(t, 1-t)/.10, 0, 1); s = s*(1-f)+s2*f; loops.append((root[ix+o], s)); dn[o:o+len(P[n].v)] = cKDTree(neck_line(P[n])).query(P[n].v)[0]; print('  neck', n, 'roughness L %.2f R %.2f' % (L, Rr))
    for k in (0, -1): p = (loops[0][1][k]+loops[1][1][k])/2; loops[0][1][k] = p; loops[1][1][k] = p     # shoulder points meet
    F = root[np.vstack([P['front'].f, P['back'].f+nF])]; E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = np.unique(np.sort(E, 1), axis=0); N = len(X); A = coo_matrix((np.ones(2*len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (N, N)).tocsr(); deg = np.asarray(A.sum(1)).ravel(); Lp = diags(np.ones(N))-diags(1/np.maximum(deg, 1))@A; B = (Lp.T@Lp).tocsr()
    Y = X.copy(); fixed = np.zeros(N, bool)
    for ix, s in loops: Y[ix] = s; fixed[ix] = True
    free = np.where((dn < R) & (root == np.arange(N)) & ~fixed & (deg > 0))[0]; rest = np.setdiff1d(np.where(deg > 0)[0], free); lu = splu(B[free][:, free].tocsc()); Z = lu.solve(-(B[free][:, rest]@Y[rest])); b = np.clip((R-dn[free])/2.0, 0, 1)[:, None]; b = b*b*(3-2*b); Y[free] = X[free]*(1-b)+Z*b; Y = Y[root]; print('  neck ironed: moved up to %.1f cm' % np.linalg.norm(Y-X, axis=1).max())
    return {**d, 'front': Y[:nF], 'back': Y[nF:]}
def seal_hood(M, P):
    """after subdivision: smooth the neck seam and bring the hood's edge exactly onto it (no cracks)"""
    from scipy.ndimage import gaussian_filter1d
    part = {p['name']: p for p in M.parts}; ring = []; ids = []
    def rim(p):  # vertices on the open edge of a panel
        e = np.sort(np.vstack([p['f'][:, [0, 1]], p['f'][:, [1, 2]], p['f'][:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); m = np.zeros(len(p['v']), bool); m[u[c == 1].ravel()] = True; return m
    for n in ('front', 'back'):
        p = part[n]; ln = LineString(neck_line(P[n])); pt = shapely.points(p['uv']); p['dn'] = shapely.distance(ln, pt); b = np.where(rim(p) & (p['dn'] < .4))[0]; o = b[np.argsort(shapely.line_locate_point(ln, pt[b]))]; o = o if n == 'front' else o[::-1]; ring.append(p['v'][o]); ids.append((n, o))
    X = np.vstack(ring); nf = len(ring[0]); keep = np.ones(len(X), bool); keep[nf] = False; keep[-1] = False     # shoulder points are shared
    Y = gaussian_filter1d(X[keep], 3.2, axis=0, mode='wrap'); S = np.empty_like(X); S[keep] = Y; S[nf] = S[nf-1]; S[-1] = S[0]
    for (n, o), q in zip(ids, (S[:nf], S[nf:])):
        p = part[n]; dv = q-p['v'][o]; near = np.where(p['dn'] < 1.6)[0]; _, j = cKDTree(p['uv'][o]).query(p['uv'][near]); w = (1-p['dn'][near]/1.6)[:, None]**2; p['v'][near] += dv[j]*w; p['v'][o] = q
    C = np.vstack([Y, Y[:1]]); D = np.vstack([np.linspace(C[i], C[i+1], 9)[:-1] for i in range(len(C)-1)]); T = cKDTree(D)
    for n in ('hoodR', 'hoodL'):
        p = part[n]; ln = LineString(P[n].v[P[n].edge['neck']]); dn = shapely.distance(ln, shapely.points(p['uv'])); b = np.where(rim(p) & (dn < .4))[0]; _, j = T.query(p['v'][b]); dv = D[j]-p['v'][b]; print('  ', n, 'edge moved', np.linalg.norm(dv, axis=1).max().round(2), 'cm'); near = np.where(dn < 2.2)[0]; _, k = cKDTree(p['uv'][b]).query(p['uv'][near]); w = (1-dn[near]/2.2)[:, None]**2; p['v'][near] += dv[k]*w; p['v'][b] = D[j]
def trim_cuffs(P, d, reach=8., tol=.25):
    """short sleeves: the underarm corner of a lowered sleeve can droop past the hem in a little tail; bring it back to the plane of the hem"""
    d = {k: v.copy() for k, v in d.items()}
    for sd in 'RL':
        L = [(n, P[n].edge['cuff'+sd], P[n].edge['und'+sd]) for n in d if hasattr(P.get(n), 'edge') and 'cuff'+sd in P[n].edge and 'und'+sd in P[n].edge]
        if len(L) < 2: continue
        U = []
        for n, c, u in L:
            q = P[n].v; near = min((c[0], c[-1]), key=lambda i: np.linalg.norm(q[u]-q[i], axis=1).min()); U.append(np.linalg.norm(q[c]-q[near], axis=1))
        A = np.vstack([d[n][c][w > 6] for (n, c, _), w in zip(L, U)]); m = A.mean(0); nn = np.linalg.svd(A-m)[2][2]; ins = np.vstack([d[n][np.linalg.norm(P[n].v-P[n].v[c].mean(0), axis=1) < 12] for n, c, _ in L]).mean(0); nn = nn if nn@(ins-m) < 0 else -nn; big = 0
        for (n, c, _), w in zip(L, U):
            o = (d[n][c]-m)@nn; fix = np.where(o > tol, tol-o, 0)*np.clip((14-w)/6, 0, 1); big = min(big, fix.min()); h, j = cKDTree(P[n].v[c]).query(P[n].v); k = np.clip(1-h/reach, 0, 1); k = k*k*(3-2*k); d[n] = d[n]+(fix[j]*k)[:, None]*nn
        print('   cuff', sd, 'pulled back', round(float(-big), 2), 'cm')
    return d
def finish(gid, only_spec=False):
    import cv2; t = time.time(); g = BOOK[gid]; P = patterns(gid); FL = flats(gid, P); M = canvases(gid, FL); names = list(FL); canv = lambda n: n[:-1] if n[:-1] in ('front', 'back') and n[-1] in 'RL' else n; parts = []
    if not only_spec:
        d = {k: v for k, v in np.load(f'{G}/{gid}/drape.npz').items()}; parts = list(d); d = iron(gid, P, d); d = trim_cuffs(P, d) if g.get('low') is not False and g['kind'] == 'top' and 'rib_cuff' not in g and gid not in ('basketball-jersey', 'walking-tee') else d
        for n in parts: M.panel(n, d[n], P[n].v, faces(P, n), canvas=canv(n))
        if g.get('hood'): seal_hood(M, P)
        M.weld()
    Z = {n: np.zeros((int(M.canvas[n]['h']*12), int(M.canvas[n]['w']*12)), np.uint8) for n in names}
    def zone(n, poly, z):
        for q in (poly.geoms if hasattr(poly, 'geoms') else [poly]):
            if q.is_empty or q.geom_type != 'Polygon': continue
            im = np.zeros_like(Z[n]); cv2.fillPoly(im, [np.round(M.to_canvas(n, np.asarray(q.exterior.coords))*12).astype(np.int32)], 1); Z[n] |= im*(1 << ZONES.index(z))
    H = {}; lm = {}
    for n in names:
        q = FL[n]; h = Height(M, n, 40 if g['kind'] == 'top' else 34) if not only_spec else Null(); amp = .012 if g['gsm'] > 380 else .007
        if n.startswith('hood'):
            e = q.v[q.edge['open']]; c0 = q.v.mean(0); h.stitches(off(e, 2.6, c0)); h.seam(off(e, 2.75, c0), .03, .1); h.seam(q.v[q.edge['neck']], .06, .16); h.seam(q.v[q.edge['crown']], .06, .14); h.stitches(off(q.v[q.edge['crown']], .5, c0)); h.knit(amp); H[n] = h.a; continue
        if g['kind'] == 'top':
            nk = neck_line(q); low = np.array([0, TOP-45.])
            if g.get('rib'): r = g['rib']; h.ribs(nk, .22, r-.05, pitch=.36).seam(off(nk, r, low), .075, .10, .03).stitches(off(nk, r+.45, low)); zone(n, band(q, ['neckL', 'neckR'], r), 'trim')
            if g.get('rib') and g['rib'] > 2.3: h.stitches(off(nk, g['rib']+.9, low))
            if g.get('hood'): h.seam(nk, .05, .2)
            if 'armhole' in g:
                for s in (1, -1): h.seam(armhole_curve(g, s), .07, .11, .04); zone(n, Polygon(sleeve_poly(g, q, s)).buffer(0), 'sleeves')
            else:
                for s in 'RL': e = q.v[q.edge['arm'+s]]; h.ribs(e, .2, g['rib']-.05, pitch=.4, amp=.03).seam(off(e, g['rib'], low+[0, 20]), .07, .1, .03); zone(n, band(q, ['arm'+s], g['rib']), 'trim')
            ends = [] if 'rib_hem' in g else ['hem']
            if not g['p'].get('sleeveless') and 'rib_cuff' not in g: ends += ['cuffR', 'cuffL']
            for e in ends:
                for r in g.get('hem_st', ()): h.stitches(off(q.v[q.edge[e]], r, np.array([0, TOP-38.])))
            if 'rib_hem' in g: e = q.v[q.edge['hem']]; r = g['rib_hem'][0]; h.ribs(e, .15, r-.1, pitch=.42, amp=.06).seam(off(e, r, np.array([0, TOP-20])), .09, .14, .04); zone(n, band(q, ['hem'], r), 'trim'); zone(n, band(q, ['hem'], r), 'cuffs')
            if 'rib_cuff' in g:
                for s in 'RL': e = q.v[q.edge['cuff'+s]]; r = g['rib_cuff'][0]; h.ribs(e, .15, r-.1, pitch=.42, amp=.06).seam(off(e, r, np.array([0, TOP-20])), .09, .14, .04); zone(n, band(q, ['cuff'+s], r), 'trim'); zone(n, band(q, ['cuff'+s], r), 'cuffs')
            if 'yoke' in g:
                dz = g['yoke'][0 if n == 'front' else 1]; y = TOP-dz; L = np.array([[-29.6, y], [29.6, y]]); h.seam(L, .07, .11, .04).stitches(L-[0, .45]); a = armhole_curve(g, 1); a = a[a[:, 1] > y]; zone(n, Polygon(np.vstack([a[::-1]*[1, 1], a*[-1, 1]])[np.argsort(np.r_[np.arange(len(a)), np.arange(len(a), 2*len(a))])]).buffer(0).union(Polygon([(-a[-1, 0], y), (a[-1, 0], y), (a[0, 0], a[0, 1]), (-a[0, 0], a[0, 1])]).buffer(0)).intersection(q.poly), 'yoke')
            if g.get('mesh') and not only_spec:
                k = h.k; yy, xx = np.mgrid[0:h.H, 0:h.W].astype(np.float32)/k; pit = .42; rw = np.floor(yy/(pit*.86)); u = (xx+np.where(rw % 2 == 0, 0, pit/2)) % pit-pit/2; v = yy-(rw+.5)*pit*.86; hole = np.exp(-((u*u+v*v)/.0085)); keep = ~((Z[n] & 1) > 0); keep = cv2.resize(keep.astype(np.float32), (h.W, h.H)); h.a -= .10*hole*keep; M.meta['mesh'] = True
            if g.get('pocket') and n == 'front':
                K = pocket_poly(g); c = np.asarray(K.exterior.coords); h.seam(c[[4, 3]] if False else np.array([c[3], c[4]]), .05, .1).stitches(np.array([c[3]-[0, .5], c[4]-[0, .5]])).stitches(np.array([c[1]+[-.5, .5], c[0]+[.5, .5]])); zone(n, K, 'pocket')
                for (a, b) in ((c[2], c[3]), (c[4], c[5])): w = (K.centroid.coords[0]-(a+b)/2); w = w/np.linalg.norm(w)*1.4; h.stitches(np.array([a+w, b+w])); h.seam(np.array([a+w*1.05, b+w*1.05]), .03, .08)
        else:
            z0 = 109.; r = g['waistband'][0]; w = q.v[q.edge['waist']]; low = np.array([0, 60.]); h.ribs(w, .1, r-.1, pitch=.9, amp=.13); 
            for f in ((.33, .66) if gid != 'wide-leg-pants' else (.5,)): h.seam(off(w, r*f, low), .06, .10)
            h.seam(off(w, r, low), .10, .16, .05); zone(n, band(q, ['waist'], r), 'waistband'); zone(n, band(q, ['waist'], r), 'trim'); crv = q.v[q.edge['crR']]; crv = crv[(crv[:, 1] < z0-r) & (np.abs(crv[:, 0]) < .5)]; h.seam(crv, .09, .14, .05).stitches(crv+[.45, 0]); h.seam(crv*[-1, 1]+[0, 0], .09, .14, .05)
            for s in 'RL':
                e = q.v[q.edge['hem'+s]]
                for rr in g.get('hem_st', ()): h.stitches(off(e, rr, low+[0, 20]))
                if 'leg_cuff' in g: r2 = g['leg_cuff'][0]; h.ribs(e, .1, r2-.1, pitch=.8, amp=.10).seam(off(e, r2, low+[0, 20]), .09, .14, .04); zone(n, band(q, ['hem'+s], r2), 'cuffs'); zone(n, band(q, ['hem'+s], r2), 'trim')
        h.knit(amp); H[n] = h.a
    # ---- sewn-on parts
    th = g['thick']
    if only_spec: M.patch = M.button = lambda *a, **k: M; M.maps = {n: (lambda q: (np.c_[np.atleast_2d(q), np.zeros(len(np.atleast_2d(q)))], np.tile([0., -1., 0.], (len(np.atleast_2d(q)), 1)))) for n in names}
    if g.get('pocket'):
        K = pocket_poly(g); c = np.asarray(K.exterior.coords); O = [LineString([c[2], c[3]]), LineString([c[4], c[5]])]; S = [LineString([c[3], c[4]]), LineString([c[0], c[1]]), LineString([c[1], c[2]]), LineString([c[5], c[0]])]
        def lift(v):
            pt = shapely.points(v); do = np.min([shapely.distance(o, pt) for o in O], 0); ds = np.min([shapely.distance(o, pt) for o in S], 0); r = np.clip(ds/3.2, 0, 1); r = r*r*(3-2*r); return .10+.26*r+.62*np.exp(-(do/4.2)**2)*r
        M.patch('front', K, lift, h=.4, name='pocket', thick=th*.8)
    if g.get('camp'):
        fr, bk = P['front'], P['back']; NF = lambda s: fr.v[fr.edge['neckR']]*[s, 1]; HPS = np.array([g['p']['neck'], TOP]); slope = (np.array([g['p']['sh'][0], TOP-g['p']['sh'][1]])-HPS); slope /= np.linalg.norm(slope); fd = g['p']['fdrop']
        ptn = lambda t: NF(1)[int(round(t*(len(NF(1))-1)))]     # t=0 bottom of V, 1 HPS
        gt = .60; ig = int(round(gt*(len(NF(1))-1))); STAND = 2.5; sh = HPS+slope*5.6; notch = np.array([7.5, TOP-8.1]); ctip = np.array([12.6, TOP-8.7]); ltip = np.array([10.2, TOP-12.0])
        leafF = np.vstack([NF(1)[ig:], [sh], bez(sh, sh+[.9, -1.9], ctip+[-.2, 2.2], ctip, 12), [ctip+[-.35, -.30]], [notch]]); lap = np.vstack([NF(1)[1:ig+1], [notch], [ltip], bez(ltip, ltip+[-2.9, -2.4], ptn(0)+[3.0, 1.0], ptn(0)+[.55, -.75], 16)])
        nb = bk.v[bk.edge['neckR']]; zc_ = nb[:, 1].min()-5.5; outer = bez(sh, sh+[-1.3, -2.3], np.array([5.2, zc_]), np.array([0, zc_]), 24); leafB = np.vstack([nb, [sh], outer]); leafB = np.vstack([leafB, (leafB*[-1, 1])[::-1]])
        nline = {}
        for n in ('front', 'back'): pts = np.vstack([P[n].v[P[n].edge['neckL']][:-1], P[n].v[P[n].edge['neckR']]]); p3, n3 = M.maps[n](pts); nline[n] = (cKDTree(pts), pts, p3, n3)
        ctr = np.array([0., (nline['back'][2][:, 1].mean()+nline['front'][2][:, 1].mean())/2, 0.])
        def near(n, v2):     # foot of each point on the neckline: distance, pattern point, 3-D point, fold height, outward direction
            _, pts, p3, n3 = nline[n]; ln = LineString(pts); ac = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; t = shapely.line_locate_point(ln, shapely.points(v2)); I = lambda A: np.stack([np.interp(t, ac, A[:, j]) for j in range(A.shape[1])], 1); sm = lambda A: np.stack([np.convolve(np.pad(A[:, j], 4, mode='edge'), np.ones(9)/9, 'valid') for j in range(A.shape[1])], 1)
            q2, q3 = I(pts), I(sm(p3)*.5+p3*.5); o = (q3-ctr)*[1, 1, 0]; o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6); u = np.clip((q2[:, 1]-(TOP-fd))/fd, 0, 1); S = np.full(len(v2), STAND) if n == 'back' else .42+(STAND-.42)*np.clip((u-.10)/.72, 0, 1)**1.35
            return np.linalg.norm(v2-q2, axis=1), q2, q3, S, o
        def leaf(n, f):      # fall of the collar: over the fold, down beside the neck, then flat on the garment
            def go(v2, v, p, nn):
                dd, q2, q3, S, o = near(n, v2); R = .30+.62*(S-f); A = np.hypot(R, S-f)*1.06+.12; u = np.clip(dd/A, 0, 1); d1 = np.where(dd < A, R*u, R+dd-A); dr = v2-q2; dr = dr/np.maximum(np.linalg.norm(dr, axis=1, keepdims=True), 1e-6); w2 = q2+dr*d1[:, None]; q, qn = M.maps[n](w2)
                sx = np.sign(v2[:, 0]); sx[sx == 0] = 1; m2 = w2*np.c_[sx, np.ones(len(sx))]; a = np.clip((m2-HPS)@slope, 0, 9); sp = HPS+slope*a[:, None]; ds = np.linalg.norm(m2-sp, axis=1); sp = sp*np.c_[sx, np.ones(len(sx))]; na = M.maps['front'](sp)[1]+M.maps['back'](sp)[1]; na /= np.maximum(np.linalg.norm(na, axis=1, keepdims=True), 1e-6); w = np.exp(-(ds/1.3)**2)[:, None]; qn = qn*(1-w)+na*w; qn /= np.maximum(np.linalg.norm(qn, axis=1, keepdims=True), 1e-6)     # front and back leaves meet on the shoulder seam
                h = f+(S-f)*(1+np.cos(np.pi*u**1.25))/2; k = (S/STAND)[:, None]; up = np.array([0, 0, 1.])*k+qn*(1-k); return q+qn*f+up*(h-f)[:, None]-o*(.55*k*(1-u[:, None])**2)
            return go
        def inner(n):        # the stand, seen from the front inside the neck
            def go(v2, v, p, nn):
                dd, q2, q3, S, o = near(n, v2); u = np.clip(dd/1.8, 0, 1); k = (S/STAND)[:, None]; return q3+np.array([0, 0, 1.])*((S-.16)*(1-u)-.25*u)[:, None]-o*(.72*k+.14*np.sin(np.pi*u)[:, None])
            return go
        def strip(e, w): return LineString(e).buffer(w, single_sided=False, cap_style='flat')
        for s in (1, -1):
            M.patch('front', Polygon(lap*[s, 1]).buffer(0), .20, h=.3, name='lapel', thick=.12, post=leaf('front', .22)); M.patch('front', Polygon(leafF*[s, 1]).buffer(0), .42, h=.3, name='collar', thick=.14, post=leaf('front', .44)); zone('front', Polygon(lap*[s, 1]).buffer(0), 'collar'); zone('front', Polygon(leafF*[s, 1]).buffer(0), 'collar')
            e = NF(s)[int(.45*len(NF(s))):]; M.patch('front', strip(e, 1.8).intersection(Polygon(np.vstack([e, e[::-1]+np.array([s*-0., 0])+np.array([s*4., -2.])])).buffer(.01)), 0, h=.3, name='stand', thick=.06, post=inner('front'))
        M.patch('back', Polygon(leafB).buffer(0), .42, h=.3, name='collarB', thick=.14, post=leaf('back', .44)); zone('back', Polygon(leafB).buffer(0), 'collar'); e = np.vstack([nb, (nb*[-1, 1])[::-1]]); e = e[np.argsort(e[:, 0])]; M.patch('back', strip(e, 1.8).intersection(Polygon(np.vstack([e, e[::-1]-[0, 4.]])).buffer(.01)), 0, h=.3, name='standB', thick=.06, post=inner('back'))
        zb = TOP-g['p']['length']; K = Polygon([(-1.7, zb), (1.7, zb), (1.7, TOP-fd-.3), (-1.7, TOP-fd-.3)]); M.patch('front', K, .10, h=.4, name='placket', thick=.09); zone('front', K, 'placket')
        for x in (-1.35, 1.35): h2 = None
        M.meta['buttons'] = [round(TOP-fd-2.2-i*10.4, 1) for i in range(6)][:6]
        for z in M.meta['buttons']: M.button('front', (0, z), lift=.34, r=.78)
    if g.get('hood'):
        fd = g['p']['fdrop']; hp = P['hoodR']
        for s, hn in ((1, 'hoodR'), (-1, 'hoodL')):
            a, na = M.maps[hn]([(1.6, 3.4)]); f = np.array([[s*1.9, TOP-fd-1.2], [s*2.5, TOP-fd-5], [s*3.0, TOP-fd-10], [s*2.7, TOP-fd-15], [s*3.2, TOP-fd-20]]); p, n = M.maps['front'](f); r = .30; path = np.vstack([a+na*.18, a+na*(r+.25), p+n*(r+.18)]); M.extra.append(dict(kind='tube', name='cord', p=path, r=r, code='cord')); e = p[-1]+n[-1]*(r+.18); dr = p[-1]-p[-2]; dr /= np.linalg.norm(dr); M.extra.append(dict(kind='tube', name='tip', p=np.array([e-dr*.3, e+dr*.6, e+dr*1.6, e+dr*2.5]), r=r*1.22, code='metal'))
    if g['kind'] == 'top':
        r = g.get('rib', 0) or .6; zc = TOP-g['p']['bdrop']-r-1.75; w, hh = (5.4, 2.5); q = Polygon([(-w/2, zc-hh/2), (w/2, zc-hh/2), (w/2, zc+hh/2), (-w/2, zc+hh/2)]); M.patch('back', q, -(th+.10), h=.35, code='label', name='label', thick=.05, own_uv=True)
    os.makedirs(f'{G}/{gid}', exist_ok=True); np.savez_compressed(f'{G}/{gid}/trim.npz', **Z)
    if not only_spec: np.savez(f'{G}/{gid}/mesh.npz', V=M.V, F=M.F, UV=M.UV, M=M.M, names=[canv(n) for n in parts], extra=np.array(M.extra, dtype=object)); np.savez(f'{G}/{gid}/heights.npz', **H)
    # ---- spec for designers
    cv = M.canvas; T = lambda n, pts: M.to_canvas(n, np.atleast_2d(np.asarray(pts, float))).round(1).tolist(); info = {}
    for n in names:
        e = FL[n]; I = dict(canvas_cm=[round(cv[n]['w'], 1), round(cv[n]['h'], 1)], centre_x=round(cv[n]['w']/2, 1))
        if g['kind'] == 'top' and not n.startswith('hood'):
            I['neck_edge_y'] = T(n, e.v[e.edge['neckR'][0]])[0][1]; I['neck_body_y'] = round(I['neck_edge_y']+(g.get('rib') or 0), 1); I['hem_y'] = T(n, e.v[e.edge['hem']].mean(0))[0][1]; I['body_x'] = [T(n, (-g['p']['half'], TOP-40))[0][0], T(n, (g['p']['half'], TOP-40))[0][0]]; I['body_x'].sort()
            if 'rib_hem' in g: I['rib_top_y'] = round(I['hem_y']-g['rib_hem'][0], 1)
            if 'armhole' in g: I['armhole'] = [T(n, armhole_curve(g, s)[::7]) for s in ((1, -1) if n == 'back' else (-1, 1))]; ca = e.v[e.edge['cuffR']]; cc = ca.mean(0); I['cuff_centres_left_right'] = sorted(T(n, cc)+T(n, cc*[-1, 1])); I['cuff_width'] = round(float(np.linalg.norm(ca[0]-ca[-1])), 1); I['sleeve_angle_from_vertical'] = g['p']['sl_ang']
            else: I['armhole'] = [T(n, e.v[e.edge['armL']][::6]), T(n, e.v[e.edge['armR']][::6])]
            if 'yoke' in g: I['yoke_seam_y'] = T(n, (0, TOP-g['yoke'][0 if n == 'front' else 1]))[0][1]
            if g.get('pocket') and n == 'front': I['pocket_polygon'] = T(n, np.asarray(pocket_poly(g).exterior.coords)[:-1])
            if g.get('camp') and n == 'front': I['button_y'] = [T(n, (0, z))[0][1] for z in M.meta['buttons']]; I['placket_x'] = [round(cv[n]['w']/2-1.7, 1), round(cv[n]['w']/2+1.7, 1)]
        elif g['kind'] == 'leg':
            I['waist_y'] = 1.0; I['waistband_bottom_y'] = round(1+g['waistband'][0], 1); I['crotch'] = T(n, (0, 109-g['p']['rise']))[0]; I['hem_y'] = T(n, e.v[e.edge['hemR']].mean(0))[0][1]; I['leg_hem_centres_x'] = sorted([T(n, e.v[e.edge['hemR']].mean(0))[0][0], T(n, e.v[e.edge['hemL']].mean(0))[0][0]]); I['leg_width_at_hem'] = g['p']['hem_w']
        else: I['note'] = 'side of hood; face opening edge at ' + ('left' if n == 'hoodR' else 'right') + ' of canvas, neck seam at bottom'
        info[n] = I
    if only_spec:
        json.dump(dict(id=gid, panels=names if g['kind'] == 'top' else ['front', 'front', 'back', 'back'], canvas=cv, pxcm=14., zones=ZONES, landmarks=info, outline=M.meta['outline']), open(f'{G}/{gid}/spec.json', 'w'), indent=1); print(gid, 'spec', {n: info[n]['canvas_cm'] for n in names}); return
    span = max((M.V[:, 2].max()-M.V[:, 2].min())/.84, (M.V[:, 0].max()-M.V[:, 0].min())/.8/.90); json.dump(dict(id=gid, panels=[canv(n) for n in parts], canvas=cv, pxcm=1500/span, zones=ZONES, landmarks=info, outline=M.meta['outline']), open(f'{G}/{gid}/spec.json', 'w'), indent=1)
    print(gid, 'finished', len(M.V), 'verts', round(time.time()-t, 1), 's')
def shoot_(gid, view, res=(1200, 1500), samples=40, threads=4):
    import shoot, mock; g = BOOK[gid]; H = dict(np.load(f'{G}/{gid}/heights.npz')); shoot.shoot(f'{G}/{gid}/mesh.npz', f'{G}/{gid}/raw', views=(view,), res=res, samples=samples, heights=H, thick=g['thick'], azim=g.get('azim'), sheen=.45 if g['gsm'] > 380 else .30, threads=threads); mock.pack(gid)
if __name__ == '__main__':
    st, gid = sys.argv[1:3]
    if st == 'drape': drape(gid); clay(gid)
    if st == 'clay': clay(gid)
    if st == 'lower': drape(gid, {**LOW, **BOOK[gid].get('low', {})}); clay(gid)
    if st == 'finish': finish(gid)
    if st == 'spec': finish(gid, only_spec=True)
    if st == 'shoot': [shoot_(gid, v) for v in (sys.argv[3:] or ['front', 'back'])]
    if st == 'draft': finish(gid); [shoot_(gid, v, res=(800, 1000), samples=16) for v in (sys.argv[3:] or ['front', 'back'])]
