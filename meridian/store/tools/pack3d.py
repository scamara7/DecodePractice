"""Garment as a light 3D model, step 2.   python3 pack3d.py <studio folder> <baked folder> <pictures folder> <node_modules folder> <garment> [triangles]
g/<code>.json   geometry (base64, quantised)      g/<code>.webp   light on the cloth: lamps in front | lamps behind | inside of the cloth"""
import sys, os, json, base64, subprocess, tempfile, shutil, numpy as np, cv2
from scipy.interpolate import LinearNDInterpolator
S, B, OUT, NM, GID = sys.argv[1:6]; TRI = int(sys.argv[6]) if len(sys.argv) > 6 else 18000; HERE = os.path.dirname(os.path.abspath(__file__)); cv2.setNumThreads(2)
CODE = dict(zip('essential-tee youth-tee walking-tee oversized-tee cotton-shorts wide-leg-pants wide-leg-unisex basketball-jersey football-jersey sweatshirt hoodie oversized-hoodie button-up'.split(), 'et yt wt ot cs wp wu bj fj sw hd oh bu'.split()))[GID]
A = json.load(open(f'{OUT}/atlas.json'))[CODE]; sp = json.load(open(f'{S}/garments/{GID}/spec.json')); Z = np.load(f'{B}/{GID}.npz', allow_pickle=True); V, F, UV, M, names = Z['V'].astype(np.float64), Z['F'], Z['UV'].astype(np.float64), Z['M'], list(Z['names']); hp = f'{S}/garments/{GID}/heights.npz'; HT = dict(np.load(hp)) if os.path.exists(hp) else {}
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode(); enc = lambda x: np.clip((np.maximum(x, 0)/2.2)**(1/2.2), 0, 1)      # light 0..2.2, gamma packed
def normals(v, f): n = np.zeros_like(v); c = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); [np.add.at(n, f[:, i], c) for i in range(3)]; return n/np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
def simplify(v, n, uv, f, target, light=None):
    d = tempfile.mkdtemp(); shutil.copy(f'{HERE}/simplify.mjs', d); os.symlink(os.path.abspath(NM), d+'/node_modules'); a = np.hstack([n, uv]+([light] if light is not None else [])).astype(np.float32); json.dump(dict(v=b64(v.astype(np.float32)), a=b64(a), w=[.6, .6, .6, .5, .5, 1.5, 1.5][:a.shape[1]], f=b64(f.astype(np.uint32)), target=target), open(d+'/q.json', 'w'))
    subprocess.run(['node', 'simplify.mjs', 'q.json'], cwd=d, check=True); r = json.load(open(d+'/q.json')); shutil.rmtree(d); return np.frombuffer(base64.b64decode(r['keep']), np.uint32), np.frombuffer(base64.b64decode(r['f']), np.uint32).reshape(-1, 3), r['err']
cv = sp['canvas']; at = lambda nm, uv: np.stack([(A['panels'][nm][0]+uv[..., 0]*A['panels'][nm][2])/A['w'], (A['panels'][nm][1]+uv[..., 1]*A['panels'][nm][3])/A['h']], -1)
# one vertex per panel and position, so the pattern can break at the seams
N = normals(V, F)
def calm(l, rounds=3):                                                          # evens out the grain of a short bake, but not across folds
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); w = np.clip((N[e[:, 0]]*N[e[:, 1]]).sum(1), 0, 1)**12; s = 1+np.bincount(e[:, 0], w, len(V)); l = l.astype(np.float64)
    for _ in range(rounds): l = (l+np.bincount(e[:, 0], w*l[e[:, 1]], len(V)))/s
    return l
Z = {k: calm(Z[k]) if k in ('L0_front', 'L0_back', 'L0_in_front', 'L0_in_back') else Z[k] for k in Z.files}
key = (M[:, None]*len(V)+F).ravel(); u, first, inv = np.unique(key, return_index=True, return_inverse=True); f = inv.reshape(-1, 3); vid = u % len(V); part = u//len(V); puv = UV.reshape(-1, 2)[first]; v, n = V[vid], N[vid]; auv = np.empty_like(puv)
for i, nm in enumerate(names): m = part == i; auv[m] = at(nm, puv[m])
keep, nf, err = simplify(v, n, auv, f, TRI); print(GID, 'cloth', len(f), '->', len(nf), 'triangles', len(keep), 'points, error', round(err, 4), flush=True)
# light on the flat cloth, with ribs and stitches from the relief map
k = .75; W, H = int(A['w']*k), int(A['h']*k); T = {q: np.zeros((H, W), np.float32) for q in ('front', 'back', 'in')}; filled = np.zeros((H, W), np.uint8); Lf = {q: Z['L0_'+q][vid] for q in ('front', 'back')}; Lf['in'] = (Z['L0_in_front']+Z['L0_in_back'])[vid]/2
for nm in dict.fromkeys(names):
    m = np.isin(part, [i for i, q in enumerate(names) if q == nm]); x, y, w, h = [int(round(q*k)) for q in A['panels'][nm]]; w, h = min(w, W-x), min(h, H-y); P = puv[m]*[w, h]; g = LinearNDInterpolator(P, np.stack([Lf[q][m] for q in T], 1)); xx, yy = np.meshgrid(np.arange(w)+.5, np.arange(h)+.5); r = g(xx, yy).astype(np.float32); bad = np.isnan(r[..., 0])
    _, ix = cv2.distanceTransformWithLabels(bad.astype(np.uint8), cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL); ys, xs = np.where(~bad); o = np.zeros((ix.max()+1, 3), np.float32); o[ix[ys, xs]] = r[ys, xs]; r[bad] = o[ix[bad]]; rel = 1.
    if nm in HT:
        c = cv[nm]; z = HT[nm].astype(np.float32); s = z.shape[1]/c['w']; gx, gy = cv2.Sobel(z, cv2.CV_32F, 1, 0, ksize=3)/8*s, cv2.Sobel(z, cv2.CV_32F, 0, 1, ksize=3)/8*s; l = np.array([-.42, -.52, .74]); q = (-gx*l[0]-gy*l[1]+l[2])/np.sqrt(gx*gx+gy*gy+1)/l[2]; rel = np.clip(cv2.resize(q, (w, h), interpolation=cv2.INTER_AREA), .45, 1.5)
    for i, q in enumerate(T): T[q][y:y+h, x:x+w] = r[..., i]*(rel if q != 'in' else 1.)
os.makedirs(f'{OUT}/g', exist_ok=True); cv2.imwrite(f'{OUT}/g/{CODE}.webp', (enc(np.hstack([T['front'], T['back'], T['in']]))*255+.5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 82])
# pocket, collar, cords, buttons, label: light stays on their points
X = dict(v=[], n=[], uv=[], l=[], f=[], kind=[]); KIND = dict(patch=1, cord=2, button=3, metal=4, label=5); base = 0
for i, e in enumerate(Z['extra']):
    if e['kind'] == 'cloth': continue
    ev, ef = np.asarray(e['v'], float), np.asarray(e['f']); L = np.stack([Z[f'L{i}_front'], Z[f'L{i}_back']], 1); en = normals(ev, ef); euv = np.zeros((len(ev), 2)); 
    if 'uv' in e: euv[ef.ravel()] = e['uv'].reshape(-1, 2); euv = at(e['panel'], euv) if e['kind'] == 'patch' else euv
    if e['kind'] == 'patch': ev = ev+en*.02
    Li = np.stack([Z[f'L{i}_in_front'], Z[f'L{i}_in_back']], 1) if f'L{i}_in_front' in Z else None
    if len(ef) > 900: kp, ef, _ = simplify(ev, en, euv, ef, max(500, min(len(ef)//3, 1500)), L); ev, en, euv, L, Li = ev[kp], en[kp], euv[kp], L[kp], None if Li is None else Li[kp]
    if Li is not None:                                                             # both sides and the edge between them, so the collar has an inside
        q = len(ev); g = np.vstack([ef[:, [0, 1]], ef[:, [1, 2]], ef[:, [2, 0]]]); have = {(a, b) for a, b in g.tolist()}; rim = np.array([(a, b) for a, b in g.tolist() if (b, a) not in have]).reshape(-1, 2); a, b = rim[:, 0], rim[:, 1]
        ef = np.vstack([ef, ef[:, ::-1]+q, np.stack([b, a, a+q], 1), np.stack([b, a+q, b+q], 1)]); ev, en, euv, L = np.vstack([ev, ev-en*(e['thick']+.02)]), np.vstack([en, -en]), np.vstack([euv, euv]), np.vstack([L, Li])
    for a, b in (('v', ev), ('n', en), ('uv', euv), ('l', L), ('f', ef+base), ('kind', np.full(len(ev), KIND.get(e['kind'], 2)))): X[a].append(b)
    base += len(ev)
v, n, auv = v[keep], n[keep], auv[keep]; nc = len(v); cat = lambda a, b: np.concatenate([a]+b) if b else a
v, n, auv, fa = cat(v, X['v']), cat(n, X['n']), cat(auv, X['uv']), cat(nf, [q+nc for q in X['f']]).astype(np.uint32); assert len(v) < 65536
lo, hi = V.min(0), V.max(0); C = (lo+hi)/2; R = np.abs(v-C).max()*1.02          # a collar stands higher than the cloth it is sewn to
sys.path.insert(0, S+'/garments/lib')
Bk = open(S+'/garments/lib/tailor.py').read(); i = Bk.index(f"'{GID}': dict("); az = Bk[i:Bk.index('\n', i)]; az = -20 if 'azim=dict(front=-20' in az else 0
q16 = lambda a: np.clip(np.round(a*65535), 0, 65535).astype(np.uint16); o = dict(points=len(v), cloth=nc, c=[round(float(q), 3) for q in C], r=round(float(R), 3), az=az, light=[round(1/3, 6)], uv=[A['w'], A['h']], span=round(float(max((hi-lo)[2]/.84, (hi-lo)[0]/.8/.90)), 3),
  pos=b64(q16((v-C)/R/2+.5)), nrm=b64(np.round(n*127).astype(np.int8)), tex=b64(q16(auv)), tri=b64(fa.astype(np.uint16)), lit=b64(np.round(enc(np.vstack(X['l']))*255).astype(np.uint8)) if X['l'] else '', kind=b64(np.concatenate(X['kind']).astype(np.uint8)) if X['l'] else '')
json.dump(o, open(f'{OUT}/g/{CODE}.json', 'w'), separators=(',', ':')); print(GID, 'points', len(v), 'triangles', len(fa), 'json', os.path.getsize(f'{OUT}/g/{CODE}.json')//1024, 'KB, light', os.path.getsize(f'{OUT}/g/{CODE}.webp')//1024, 'KB', flush=True)
