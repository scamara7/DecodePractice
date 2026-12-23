"""BLENDER STUDIO: photoreal Cycles renders on transparent ground, ready to print on cloth.

    from atelier.three import *
    def scene():
        put(from_text('XII', 'Cinzel-900', 10, depth=1.4, bevel=.45), ry=0)
    img = render(scene, 1000, 700, lights='product')

World: X right, Y up, Z towards the viewer. Lay art out as you would on paper; it has depth in +Z.
The scene function runs in a separate Blender process, so it may only use what is in this module, numpy (np), math, and
values reachable from its own globals / args. See docs/THREE.md.
"""
import os, sys, math, re, hashlib, pickle, marshal, subprocess, tempfile, types, json, time, functools
import numpy as np
if __name__ == '__main__': sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_HERE = os.path.abspath(__file__)
_ROOT = os.path.dirname(os.path.dirname(_HERE))
FONT_DIR = os.path.join(_ROOT, 'fonts')
CACHE = os.environ.get('ATELIER_CACHE', os.path.join(_ROOT, '.cache3d'))
bpy = None; bmesh = None; Vector = Matrix = None       # only filled inside the Blender process
pi = math.pi

# =====================================================================================================
#  PARENT SIDE: render()
# =====================================================================================================
def _pack_fn(fn, seen=None):
    """serialise a plain function (code, defaults, closure, the globals it touches) without its source file"""
    seen = {} if seen is None else seen
    def names(c):
        s = set(c.co_names)
        for k in c.co_consts:
            if isinstance(k, types.CodeType): s |= names(k)
        return s
    def val(v):
        if isinstance(v, types.ModuleType): return ('mod', v.__name__)
        if isinstance(v, types.FunctionType):
            if (v.__module__ or '').endswith('atelier.three'): return ('std', v.__name__)
            if id(v) in seen: return ('ref', seen[id(v)])
            return ('fn', _pack_fn(v, seen))
        try: return ('pkl', pickle.dumps(v))
        except Exception: return ('bad', repr(type(v)))
    seen[id(fn)] = key = f'{fn.__name__}#{len(seen)}'
    g = {}
    for n in sorted(names(fn.__code__)):
        if n in fn.__globals__:
            v = fn.__globals__[n]
            if getattr(v, '__module__', None) == __name__ or n in ('bpy', 'bmesh', 'np', 'math'): continue
            g[n] = val(v)
    return dict(key=key, name=fn.__name__, code=marshal.dumps(fn.__code__), g=g, d=[val(v) for v in (fn.__defaults__ or ())],
                kd={k: val(v) for k, v in (fn.__kwdefaults__ or {}).items()}, c=[val(c.cell_contents) for c in (fn.__closure__ or ())])
def _fingerprint(p):
    def code(c): return repr((c.co_code, [code(k) if isinstance(k, types.CodeType) else repr(k) for k in c.co_consts], c.co_names))
    def v(t): return _fingerprint(t[1]) if t[0] == 'fn' else repr(t)
    if isinstance(p, str): return p
    return repr((code(marshal.loads(p['code'])), {k: v(t) for k, t in p['g'].items()}, [v(t) for t in p['d']], {k: v(t) for k, t in p['kd'].items()}, [v(t) for t in p['c']]))
def _unpack_fn(p, seen=None):
    import importlib
    seen = {} if seen is None else seen
    G = dict(globals())
    def val(t):
        k, v = t
        if k == 'mod': return importlib.import_module(v)
        if k == 'std': return globals()[v]
        if k == 'ref': return seen[v]
        if k == 'fn': return _unpack_fn(v, seen)
        if k == 'pkl': return pickle.loads(v)
        raise ValueError(f'your scene uses a value that cannot be sent to Blender: {v}')
    c = tuple(types.CellType(val(t)) for t in p['c'])
    f = types.FunctionType(marshal.loads(p['code']), G, p['name'], None, c or None); seen[p['key']] = f
    f.__defaults__ = tuple(val(t) for t in p['d']) or None
    f.__kwdefaults__ = {k: val(t) for k, t in p['kd'].items()} or None
    for n, t in p['g'].items(): G[n] = val(t)
    G[p['name']] = f
    return f

def render(scene, w, h, samples=None, cam='front', lights='product', transparent=True, look='studio', exposure=0.0,
           floor=None, fit=.92, args=None, clear_glass=False, max_mp=3.2, cache=True, bg=None, verbose=False):
    """Run `scene` (a function, or a string of code) inside Blender and return a float32 HxWx4 straight-alpha sRGB image.
    cam: 'front' 'hero' 'low' 'top' 'side' or dict(az, el, roll, lens, zoom, dx, dy).  lights: 'product' 'rim' 'noir' 'noon' or dict(preset=..., ...).
    floor: None, 'floor' (shadow under upright things), 'wall' (contact shadow behind things lying on the garment).
    clear_glass=True lets the garment show through glass and gems (alpha), otherwise they stay solid.
    look / exposure / bg are applied after the cache, so changing them is instant."""
    w, h = int(round(w)), int(round(h)); mp = w*h/1e6
    k = min(1.0, math.sqrt(max_mp/mp)); rw, rh = max(8, round(w*k)), max(8, round(h*k))
    if samples is None: samples = int(np.clip(36*math.sqrt(1.25/(rw*rh/1e6)), 18, 64))
    src = scene if isinstance(scene, str) else _pack_fn(scene)
    job = dict(scene=src, args=args or {}, w=rw, h=rh, samples=samples, cam=cam, lights=lights, transparent=transparent, floor=floor, fit=fit, clear_glass=clear_glass)
    key = hashlib.sha256(repr((_fingerprint(src), _stable(job['args']), rw, rh, samples, _stable(cam), _stable(lights), transparent, floor, fit, clear_glass,
                               hashlib.sha256(open(_HERE, 'rb').read()).hexdigest())).encode()).hexdigest()[:24]
    os.makedirs(CACHE, exist_ok=True); out = os.path.join(CACHE, key+'.npy')
    if not (cache and os.path.exists(out)):
        jp = os.path.join(CACHE, f'{key}.{os.getpid()}.job'); tmp = os.path.join(CACHE, f'{key}.{os.getpid()}.tmp.npy')
        with open(jp, 'wb') as f: pickle.dump(job, f)
        try:
            p = subprocess.run([sys.executable, '-W', 'ignore', _HERE, jp, tmp], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            if verbose: print(p.stdout)
            if not os.path.exists(tmp): raise RuntimeError('Blender render failed:\n'+p.stdout[-3000:])
            os.replace(tmp, out)
        finally:
            os.path.exists(jp) and os.remove(jp)
    lin = np.load(out).astype(np.float32)
    img = grade(lin, look, exposure)
    if (rw, rh) != (w, h): img = _enlarge(img, w, h)
    if bg is not None:
        from .core import on
        img = on(img, bg)
    return img

def _stable(o):
    if isinstance(o, dict): return repr(sorted((str(k), _stable(v)) for k, v in o.items()))
    if isinstance(o, np.ndarray): return hashlib.sha256(o.tobytes()).hexdigest()+str(o.shape)
    if isinstance(o, (list, tuple)): return repr([_stable(v) for v in o])
    return repr(o)
def _enlarge(img, w, h):
    """print-size enlargement: Lanczos on premultiplied colour, then a light unsharp so edges stay cut"""
    import cv2
    p = img.copy(); p[..., :3] *= p[..., 3:4]; s = w/img.shape[1]
    p = cv2.resize(p, (w, h), interpolation=cv2.INTER_LANCZOS4)
    p += .55*(p-cv2.GaussianBlur(p, (0, 0), .75*s)); p = np.clip(p, 0, 1)
    p[..., :3] = np.where(p[..., 3:4] > 1e-4, p[..., :3]/np.maximum(p[..., 3:4], 1e-4), 0)
    return np.clip(p, 0, 1)
def grade(lin, look='studio', exposure=0.0):
    """linear premultiplied render -> sRGB straight alpha. looks: 'studio' (filmic, deep blacks, soft white shoulder), 'standard' (plain sRGB), 'soft', 'noir' (almost monochrome, crushed)"""
    a = np.clip(lin[..., 3:4], 0, 1); c = np.where(a > 1e-4, lin[..., :3]/np.maximum(a, 1e-4), 0)*2.0**exposure; c = np.maximum(c, 0)
    def film(x, k=.86): x = x*k; return np.clip(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14), 0, 1)
    if look == 'standard': y = np.clip(c, 0, 1)
    elif look == 'soft': y = 1-np.exp(-1.25*c)
    elif look == 'noir':
        l = (c*np.float32([.2126, .7152, .0722])).sum(-1, keepdims=True); y = film(l+(c-l)*.35, .8)**1.18
    else:
        l = (c*np.float32([.2126, .7152, .0722])).sum(-1, keepdims=True)
        y = .72*film(c)+.28*np.clip(c*(film(l)/np.maximum(l, 1e-4)), 0, 1)      # part per-channel, part hue-preserving: gold stays gold in the highlights
    y = np.where(y <= .0031308, 12.92*y, 1.055*np.maximum(y, 1e-8)**(1/2.4)-.055)
    return np.concatenate([np.clip(y, 0, 1)*(a > 1e-4), a], -1).astype(np.float32)
def clear_cache():
    for f in os.listdir(CACHE) if os.path.isdir(CACHE) else []: os.remove(os.path.join(CACHE, f))

# =====================================================================================================
#  2-D OUTLINES  (svg paths, text, shapely shapes): usable in both processes
# =====================================================================================================
def svg_rings(d, tol=.004):
    """SVG path string -> list of closed polylines (Nx2, SVG coordinates). tol = flatness relative to the path's size"""
    tk = re.findall(r'[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?', d)
    nums = [float(t) for t in tk if not t.isalpha()]; size = (max(nums)-min(nums)) if nums else 1
    tol = tol*size*.05; i = 0; cur = np.zeros(2); start = cur; ring = []; rings = []; last = ''; ctrl = None; cmd = ''
    def num():
        nonlocal i; i += 1; return float(tk[i-1])
    def curve(ps):
        ps = [np.asarray(p, float) for p in ps]; L = sum(np.linalg.norm(b-a) for a, b in zip(ps, ps[1:]))
        dev = max(np.linalg.norm(ps[j-1]-2*ps[j]+ps[j+1]) for j in range(1, len(ps)-1))
        n = int(np.clip(math.ceil(math.sqrt(dev/max(tol, 1e-9))), 2, 200)); t = np.linspace(0, 1, n+1)[1:, None]
        if len(ps) == 3: P = (1-t)**2*ps[0]+2*t*(1-t)*ps[1]+t*t*ps[2]
        else: P = (1-t)**3*ps[0]+3*t*(1-t)**2*ps[1]+3*t*t*(1-t)*ps[2]+t**3*ps[3]
        ring.extend(P)
    while i < len(tk):
        if tk[i].isalpha(): cmd = tk[i]; i += 1
        elif cmd in 'Mm': cmd = 'L' if cmd == 'M' else 'l'
        r = cmd.islower(); C = cmd.upper(); o = cur if r else np.zeros(2)
        if C == 'Z':
            if len(ring) > 2: rings.append(np.array(ring))
            ring = [start]; cur = start
        elif C == 'M':
            if len(ring) > 2: rings.append(np.array(ring))
            cur = o+[num(), num()]; start = cur; ring = [cur]
        elif C == 'L': cur = o+[num(), num()]; ring.append(cur)
        elif C == 'H': cur = np.array([o[0]+num(), cur[1]]); ring.append(cur)
        elif C == 'V': cur = np.array([cur[0], o[1]+num()]); ring.append(cur)
        elif C in 'CS':
            c1 = o+[num(), num()] if C == 'C' else (2*cur-ctrl if last in 'CS' and last else cur)
            c2 = o+[num(), num()]; e = o+[num(), num()]; curve([cur, c1, c2, e]); ctrl = c2; cur = e
        elif C in 'QT':
            c1 = o+[num(), num()] if C == 'Q' else (2*cur-ctrl if last in 'QT' and last else cur)
            e = o+[num(), num()]; curve([cur, c1, e]); ctrl = c1; cur = e
        elif C == 'A':
            rx, ry, ph, la, sw = num(), num(), math.radians(num()), num(), num(); e = o+[num(), num()]
            R = np.array([[math.cos(ph), math.sin(ph)], [-math.sin(ph), math.cos(ph)]]); p = R@((cur-e)/2)
            s = (p[0]/rx)**2+(p[1]/ry)**2
            if s > 1: rx *= math.sqrt(s); ry *= math.sqrt(s)
            q = math.sqrt(max(0, (rx*ry)**2-(rx*p[1])**2-(ry*p[0])**2)/((rx*p[1])**2+(ry*p[0])**2))*(1 if la != sw else -1)
            c = q*np.array([rx*p[1]/ry, -ry*p[0]/rx]); m = R.T@c+(cur+e)/2
            a0 = math.atan2((p[1]-c[1])/ry, (p[0]-c[0])/rx); a1 = math.atan2((-p[1]-c[1])/ry, (-p[0]-c[0])/rx); da = a1-a0
            if sw and da < 0: da += 2*pi
            if not sw and da > 0: da -= 2*pi
            n = max(3, int(abs(da)/.05)); t = a0+da*np.linspace(0, 1, n+1)[1:]
            ring.extend((R.T@np.stack([rx*np.cos(t), ry*np.sin(t)])).T+m); cur = e
        last = C
    if len(ring) > 2: rings.append(np.array(ring))
    return rings
def _shape(rings, rule='nonzero'):
    import shapely.geometry as sg, shapely.ops as so
    P = [sg.Polygon(r) for r in rings if len(r) > 2]
    area = [r[:, 0]@np.roll(r[:, 1], -1)-r[:, 1]@np.roll(r[:, 0], -1) for r in rings if len(r) > 2]
    P = [(p if p.is_valid else p.buffer(0), a) for p, a in zip(P, area) if abs(a) > 1e-9]
    if not P: raise ValueError('empty outline')
    sign = np.sign(max(P, key=lambda q: abs(q[1]))[1])
    if rule == 'evenodd' or all(np.sign(a) == sign for _, a in P):
        g = sg.Polygon()
        for p, _ in P: g = g.symmetric_difference(p)
        return g
    return so.unary_union([p for p, a in P if np.sign(a) == sign]).difference(so.unary_union([p for p, a in P if np.sign(a) != sign]))
def outline_svg(d, rule='nonzero'):
    """SVG path string -> shapely shape with Y up, in path units"""
    return _shape([r*[1, -1] for r in svg_rings(d)], rule)
def outline_text(s, font, size=10, tracking=0.0):
    """text -> shapely shape. font = file name in fonts/ without .ttf, e.g. 'GrenzeGotisch-700'. size = cap height. tracking in em"""
    from fontTools.ttLib import TTFont; from fontTools.pens.svgPathPen import SVGPathPen; import uharfbuzz as hb, shapely.affinity as sa, shapely.ops as so
    path = font if os.path.exists(font) else os.path.join(FONT_DIR, font+'.ttf')
    tt = TTFont(path); gs = tt.getGlyphSet(); order = tt.getGlyphOrder(); hf = hb.Font(hb.Face(hb.Blob.from_file_path(path)))
    buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties(); hb.shape(hf, buf, {'kern': True}); x = 0; out = []
    for gi, ps in zip(buf.glyph_infos, buf.glyph_positions):
        pen = SVGPathPen(gs); gs[order[gi.codepoint]].draw(pen); d = pen.getCommands()
        if d: out.append(sa.translate(_shape(svg_rings(d)), x+ps.x_offset, ps.y_offset))
        x += ps.x_advance+tracking*tt['head'].unitsPerEm
    cap = getattr(tt['OS/2'], 'sCapHeight', 0) or tt['head'].unitsPerEm*.7
    return sa.scale(so.unary_union(out), size/cap, size/cap, origin=(0, 0))
def disc(r, x=0, y=0, n=180):
    import shapely.geometry as sg; t = np.linspace(0, 2*pi, n, endpoint=False); return sg.Polygon(np.stack([x+r*np.cos(t), y+r*np.sin(t)], 1))
def ngon(r, n=12, rot=0, x=0, y=0):
    """regular polygon with a flat side at 12 o'clock when rot=0; r = distance to the flats"""
    import shapely.geometry as sg; t = np.arange(n)*2*pi/n+pi/n+pi/2+math.radians(rot); q = r/math.cos(pi/n); return sg.Polygon(np.stack([x+q*np.cos(t), y+q*np.sin(t)], 1))
def spin(shape, n, around=(0, 0)):
    """n copies of a shape in a circle, unioned"""
    import shapely.affinity as sa, shapely.ops as so; return so.unary_union([sa.rotate(shape, 360*i/n, origin=around) for i in range(n)])
def lancet(w, h, x=0, y=0, sharp=1.25):
    """pointed gothic arch shape, base centred at (x,y), width w, total height h"""
    import shapely.geometry as sg; R = w*sharp; a = math.acos((R-w/2)/R); rise = R*math.sin(a); t = np.linspace(0, a, 24)
    r = np.stack([w/2-R+R*np.cos(t), np.maximum(h-rise, 0)+R*np.sin(t)*min(1, h/rise)], 1); l = (r*[-1, 1])[::-1][1:]
    return sg.Polygon(np.concatenate([[[-w/2, 0], [w/2, 0]], r, l])+[x, y])
def blade(h=10, w=1.0, flare=.14, tip=1.15, x=0, y=0):
    """one stroke of Meridian's own numerals: a lancet window stretched into a stem, pointed at both ends, with the slightest flare. w = stem width"""
    import shapely.geometry as sg
    H = h/2; hw = w/2; sh = H-tip*w; t = np.linspace(-1, 1, 121); q = np.stack([hw*(1+flare*np.abs(t)**14), sh*t], 1); e = hw*(1+flare); k = np.linspace(0, 1, 16)[1:]
    top = np.stack([e*(1-k), sh+(H-sh)*(k+.55*k*(1-k))], 1); r = np.vstack([(top*[1, -1])[::-1][:-1] if False else (top*[1, -1])[::-1], q, top]); return sg.Polygon(np.vstack([r, (r*[-1, 1])[::-1]])).buffer(0).buffer(1e-4*h) if not (x or y) else sg.Polygon(np.vstack([r, (r*[-1, 1])[::-1]])+[x, y]).buffer(0)
def outline_xii(h=10, w=1.5, gap=1.0):
    """XII in blade strokes: the brand's twelve, drawn from scratch (no font)"""
    import shapely.affinity as sa, shapely.ops as so
    a = 25; L = h/math.cos(math.radians(a))*.985; X = sa.rotate(blade(L, w*1.05), a, origin=(0, 0)).union(sa.rotate(blade(L, w*.62), -a, origin=(0, 0))); wx = X.bounds[2]; e = w*.71; x1 = wx+gap*w*.55+e
    return _fit(so.unary_union([X, blade(h, w, x=x1), blade(h, w, x=x1+2*e+gap*w*.42)]), None, True)
def strip(points, width, round_ends=True):
    """a stroke of the given width along 2-D points"""
    import shapely.geometry as sg; return sg.LineString(points).buffer(width/2, quad_segs=24, cap_style='round' if round_ends else 'flat')
def smooth_path(p, n=200, closed=False):
    """Catmull-Rom through points (2-D or 3-D), resampled evenly to n points"""
    p = np.asarray(p, float); m = len(p)
    q = np.vstack([p[-1], p, p[0], p[1]]) if closed else np.vstack([2*p[0]-p[1], p, 2*p[-1]-p[-2]])
    out = []
    for i in range(1, m+(1 if closed else 0)):
        a, b, c, d = q[i-1:i+3]; t = np.linspace(0, 1, 40, endpoint=False)[:, None]
        out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    P = np.vstack(out+([p[:1]] if closed else [p[-1:]])); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, s[-1], n+1)[:-1] if closed else np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, P[:, k]) for k in range(P.shape[1])], 1)
def helix_arc(n=200, r=5, a0=200, a1=-20, z=0):
    """arc of a circle as a 3-D path, angles in degrees"""
    t = np.radians(np.linspace(a0, a1, n)); return np.stack([r*np.cos(t), r*np.sin(t), np.full(n, z)], 1)

# =====================================================================================================
#  BLENDER SIDE: objects
# =====================================================================================================
_REL = []          # (socket, factor, 'mul'|'div') resolved against the scene radius once everything is built
def _hex(c, lin=True):
    if isinstance(c, str):
        c = c.lstrip('#'); c = np.array([int(c[i:i+2], 16)/255 for i in (0, 2, 4)])
        if lin: c = np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
    return tuple(float(v) for v in np.asarray(c, float)[:3])
def mesh(verts, faces, mat='silver', smooth=28, midx=None, name='m'):
    """raw mesh -> object. smooth = crease angle in degrees (None = faceted)"""
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(verts, float).tolist(), [], [list(map(int, f)) for f in faces] if not isinstance(faces, np.ndarray) else faces.tolist())
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in (mat if isinstance(mat, (list, tuple)) and not (len(mat) == 2 and isinstance(mat[1], dict)) else [mat]): me.materials.append(_mat(m))
    if midx is not None: me.polygons.foreach_set('material_index', np.asarray(midx, np.int32))
    if smooth is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(smooth))
    me.update(); return o
def put(o, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
    """place an object or group: position, rotation in degrees (rz spins it like a clock hand turning anticlockwise), scale"""
    o.location = (x, y, z); o.rotation_euler = tuple(math.radians(a) for a in (rx, ry, rz)); o.scale = (s,)*3 if np.isscalar(s) else s; return o
def group(*objs):
    e = bpy.data.objects.new('grp', None); bpy.context.scene.collection.objects.link(e)
    for o in (objs[0] if len(objs) == 1 and isinstance(objs[0], (list, tuple)) else objs): o.parent = e
    return e
def clone(o):
    """linked copy of an object or a group (cheap: shares the mesh)"""
    c = o.copy(); bpy.context.scene.collection.objects.link(c)
    for k in o.children: q = clone(k); q.parent = c
    return c
def _merge(parts):
    V = []; F = []; M = []; b = 0
    for v, f, m in parts: V.append(v); F += [tuple(int(i)+b for i in q) for q in f]; M += [m]*len(f); b += len(v)
    return np.vstack(V), F, M

# --------------------------------------------------------------------------------- solids from outlines
_PROF = {'round': lambda u: np.sqrt(np.clip(1-(1-u)**2, 0, 1)), 'chamfer': lambda u: u, 'cove': lambda u: 1-np.sqrt(np.clip(1-u**2, 0, 1)), 'ogee': lambda u: u*u*(3-2*u)}
def _unflatten(T, inner):
    """Delaunay likes to cut the corners off a bevel ring with level triangles, which reads as a saw-tooth along the ridge. Flip those edges so every facet climbs from one ring to the next"""
    lev = lambda c: [p in inner for p in c]; area = lambda a, b, c: (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
    E = {}; flat = []
    for i, c in enumerate(T):
        for k in range(3): E[(c[k], c[(k+1) % 3])] = i
        l = lev(c)
        if l[0] == l[1] == l[2]: flat.append(i)
    for _ in range(60):
        rest = []
        for i in flat:
            c = T[i]; l = lev(c)
            if not (l[0] == l[1] == l[2]): continue
            done = False
            for k in range(3):
                a, b, p = c[k], c[(k+1) % 3], c[(k+2) % 3]; j = E.get((b, a))
                if j is None or j == i: continue
                q = [v for v in T[j] if v != a and v != b][0]
                if (q in inner) == l[0]: continue
                if area(p, a, q) <= 1e-14 or area(p, q, b) <= 1e-14: continue
                T[i] = [p, a, q]; T[j] = [p, q, b]
                for n in (i, j):
                    for m in range(3): E[(T[n][m], T[n][(m+1) % 3])] = n
                E.pop((a, b), None); E.pop((b, a), None); done = True; break
            if not done: rest.append(i)
        if len(rest) == len(flat): break
        flat = rest
def solid(shape, depth=1.0, bevel=.2, segments=10, profile='round', slope=.55, mat='silver', floor_mat=None, rings=None, crease=None):
    """Extrude a shapely shape from z=0 to z=depth with a true mitred bevel on the front.
    profile: 'round' 'chamfer' 'cove' 'ogee' (bevel = width and height), or 'chisel' (facets rise at `slope` until they meet in a ridge: gothic jewellery letters; bevel caps the height, None = full ridge),
    or rings=[(inset, z), ...] measured from the outline, z relative to the front rim: rims, steps, recessed fields, e.g. [(0,0),(.1,.1),(.35,.1),(.42,-.25)].
    floor_mat = second material for the flat field left inside the last ring (enamel in a recess)."""
    import shapely
    crease = crease or (13 if profile == 'chisel' and rings is None else 24); polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-10]
    b = shape.bounds; ext = max(b[2]-b[0], b[3]-b[1]); shape = shape.simplify(ext*2e-4).buffer(0)
    if rings is not None: lv = [tuple(map(float, r)) for r in rings]; prof = []
    elif profile == 'chisel':
        rmax = max(shapely.maximum_inscribed_circle(p).length for p in polys(shape)); N = max(48, segments); top = rmax if bevel is None else min(rmax, bevel/slope)
        lv = [(t, t*slope) for t in np.linspace(0, top, N+1)]
    elif bevel <= 0: lv = [(0, 0)]
    else: N = max(segments, 5); lv = [(bevel*(1-math.cos(u*pi/2)) if profile == 'round' else bevel*u, bevel*(math.sin(u*pi/2) if profile == 'round' else float(_PROF[profile](u)))) for u in np.linspace(0, 1, N+1)]
    if rings is not None:      # subdivide each step so corners keep their mitre
        q = [lv[0]]
        for a, c in zip(lv, lv[1:]): q += [(a[0]+(c[0]-a[0])*u, a[1]+(c[1]-a[1])*u) for u in np.linspace(0, 1, 9)[1:]]
        lv = q
    zf = depth-max(z for _, z in lv); V = {}; F = []; M = []
    def vid(x, y, z):
        k = (x, y, z); return V.setdefault(k, len(V))
    def tri(region, zmap, zdef, flip=False, mi=0):
        for P in polys(region):
            T = shapely.get_coordinates(shapely.constrained_delaunay_triangles(P)).reshape(-1, 4, 2)[:, :3]
            cr = (T[:, 1, 0]-T[:, 0, 0])*(T[:, 2, 1]-T[:, 0, 1])-(T[:, 2, 0]-T[:, 0, 0])*(T[:, 1, 1]-T[:, 0, 1]); T[cr < 0] = T[cr < 0][:, ::-1]
            T = [[(x, y) for x, y in t] for t in T.tolist()]
            if zmap: _unflatten(T, zmap)
            for c in T:
                if flip: c = c[::-1]
                F.append([vid(x, y, zmap.get((x, y), zdef)) for x, y in c]); M.append(mi)
    ringpts = lambda g: [r for p in polys(g) for r in [p.exterior, *p.interiors]]
    cur = shape
    for (t0, z0), (t1, z1) in zip(lv, lv[1:]):
        nxt = shape.buffer(-t1, join_style='mitre', mitre_limit=4)
        zm = {(x, y): zf+z1 for r in ringpts(nxt) for x, y in r.coords}
        tri(cur.difference(nxt) if not nxt.is_empty else cur, zm, zf+z0); cur = nxt
        if cur.is_empty: break
    if not cur.is_empty: tri(cur, {}, zf+lv[-1][1], mi=1 if floor_mat else 0)
    tri(shape, {}, 0.0, flip=True)
    for p in polys(shape):
        for r in [p.exterior, *p.interiors]:
            c = list(r.coords)
            if (r.is_ccw) != (r is p.exterior): c = c[::-1]
            if r is not p.exterior and r.is_ccw: c = c[::-1] if False else c
            for a, d in zip(c, c[1:]): F.append([vid(*a, 0.0), vid(*d, 0.0), vid(*d, zf), vid(*a, zf)]); M.append(0)
    o = mesh(np.array(list(V)), F, [mat, floor_mat] if floor_mat else mat, crease, M)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.set_sharp_from_angle(angle=math.radians(crease)); return o
def _fit(shape, size, center):
    import shapely.affinity as sa
    x0, y0, x1, y1 = shape.bounds; k = size/max(x1-x0, y1-y0) if size else 1
    if center: shape = sa.translate(shape, -(x0+x1)/2, -(y0+y1)/2)
    return sa.scale(shape, k, k, origin=(0, 0))
def from_svg_path(d, depth=1.0, bevel=.2, segments=10, size=10, center=True, rule='nonzero', **kw):
    """SVG path -> bevelled solid. size = longest side in scene units (None keeps path units). kw as solid()"""
    return solid(_fit(outline_svg(d, rule), size, center), depth, bevel, segments, **kw)
def from_text(s, font='GrenzeGotisch-700', size=10, depth=1.0, bevel=.2, segments=10, tracking=0, **kw):
    """word -> bevelled solid, centred. size = longest side"""
    return solid(_fit(outline_text(s, font, 10, tracking), size, True), depth, bevel, segments, **kw)

# --------------------------------------------------------------------------------- sweeps and lathes
def tube(path, radius=.3, closed=False, sides=28, section=None, twist=0, caps=True, mat='silver', crease=40, up=None):
    """sweep a round wire (or `section`, Mx2 outline in units of radius) along a 3-D path. radius may be an array (taper). twist in degrees over the length"""
    P = np.asarray(path, float); P = np.c_[P, np.zeros(len(P))] if P.shape[1] == 2 else P
    n = len(P); R = np.broadcast_to(np.asarray(radius, float), (n,)).copy()
    T = (np.roll(P, -1, 0)-np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    N = np.zeros_like(P); a = np.array(up if up is not None else ([0, 0, 1.] if abs(T[0, 2]) < .9 else [0, 1., 0])); N[0] = a-T[0]*(a@T[0]); N[0] /= np.linalg.norm(N[0])
    for i in range(1, n):
        if up is not None: v = np.array(up, float)
        else: v = N[i-1]
        v = v-T[i]*(v@T[i]); N[i] = v/max(np.linalg.norm(v), 1e-9)
    ang = np.radians(twist)*np.linspace(0, 1, n)
    if closed and up is None:
        v = N[-1]-T[0]*(N[-1]@T[0]); e = math.atan2(np.cross(N[0], v)@T[0], N[0]@v); ang = ang-e*np.arange(n)/n
    B = np.cross(T, N); c, s = np.cos(ang)[:, None], np.sin(ang)[:, None]; N, B = N*c+B*s, B*c-N*s
    if section is None: t = np.linspace(0, 2*pi, sides, endpoint=False); S = np.stack([np.cos(t), np.sin(t)], 1)
    else: S = np.asarray(section, float)
    if caps and not closed and section is None:
        k = np.radians(np.linspace(80, 0, 7))[:-1]
        P = np.vstack([P[0]-T[0]*R[0]*np.sin(k)[:, None], P, (P[-1]+T[-1]*R[-1]*np.sin(k)[:, None])[::-1]]); N = np.vstack([np.repeat(N[:1], 6, 0), N, np.repeat(N[-1:], 6, 0)]); B = np.vstack([np.repeat(B[:1], 6, 0), B, np.repeat(B[-1:], 6, 0)])
        R = np.r_[R[0]*np.cos(k), R, (R[-1]*np.cos(k))[::-1]]; n = len(P)
    m = len(S); V = (P[:, None]+R[:, None, None]*(N[:, None]*S[None, :, :1]+B[:, None]*S[None, :, 1:])).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(n if closed else n-1), np.arange(m), indexing='ij'); i2, j2 = (i+1) % n, (j+1) % m
    F = np.stack([i*m+j, i*m+j2, i2*m+j2, i2*m+j], -1).reshape(-1, 4).tolist()
    if not closed: F += [list(range(m))[::-1], list(range((n-1)*m, n*m))]
    return mesh(V, F, mat, crease)
def lathe(profile, segs=192, smooth=False, mat='silver', crease=28, flute=None):
    """revolve [(radius, y), ...] about the vertical axis. smooth=True runs a spline through the points. flute = f(theta, y, r) -> r for fluting"""
    p = np.asarray(profile, float); p = smooth_path(p, max(120, 14*len(p))) if smooth else p; p[:, 0] = np.maximum(p[:, 0], 0)
    if p[0, 0] > 1e-6 and p[-1, 0] > 1e-6: p = np.vstack([p, p[:1]])        # a ring: close the section instead of capping it
    n = len(p); t = np.linspace(0, 2*pi, segs, endpoint=False); r = np.repeat(p[:, :1], segs, 1); y = np.repeat(p[:, 1:2], segs, 1)
    if flute: r = flute(t[None], y, r)
    V = np.stack([r*np.cos(t), y, -r*np.sin(t)], -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(segs), indexing='ij'); j2 = (j+1) % segs
    F = np.stack([i*segs+j, i*segs+j2, (i+1)*segs+j2, (i+1)*segs+j], -1).reshape(-1, 4)
    o = mesh(V, F, mat, None); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.set_sharp_from_angle(angle=math.radians(crease)); return o
def turned(profile, z=0, **kw):
    """lathe whose axis faces the viewer (coins, chatons, bezels, screws): profile = [(radius, z), ...]"""
    o = lathe(profile, **kw); me = o.data; v = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); v = np.stack([v[:, 0], -v[:, 2], v[:, 1]+z], 1); me.vertices.foreach_set('co', v.ravel()); me.update(); return o
def sphere(r=1, mat='silver'):
    t = np.radians(np.linspace(-90, 90, 65)); return lathe(np.stack([r*np.cos(t), r*np.sin(t)], 1), 128, mat=mat)
def box(w, h, d, bevel=.05, mat='silver', segments=5):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:]+bm.verts[:], offset=bevel, segments=segments, profile=.5, affect='EDGES')
    o = mesh([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], mat, 30) if not bm.verts.index_update() else None; bm.free(); return o
def cut(o, *tools):
    """boolean subtract tools (objects) from o; tools are removed"""
    for t in tools:
        bpy.context.view_layer.update(); m = o.modifiers.new('b', 'BOOLEAN'); m.object = t; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        try: m.material_mode = 'TRANSFER'
        except Exception: pass
        dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; bpy.data.objects.remove(t)
    o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.set_sharp_from_angle(angle=math.radians(28)); return o

# =====================================================================================================
#  MATERIALS
# =====================================================================================================
class _NT:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name)
        if not s.m.node_tree: s.m.use_nodes = True
        s.t = s.m.node_tree; s.t.nodes.clear(); s.out = s.n('OutputMaterial'); s.p = s.n('BsdfPrincipled'); s.t.links.new(s.p.outputs[0], s.out.inputs[0]); s._q = {}
    def n(s, kind, *a, _p=None, **kw):
        x = s.t.nodes.new('ShaderNode'+kind)
        for k, v in (_p or {}).items(): setattr(x, k, v)
        for i, v in enumerate(a): s.set(x.inputs[i], v)
        for k, v in kw.items(): s.set(x.inputs[k.replace('_', ' ')], v)
        return x
    def set(s, sock, v):
        if v is None: return
        if hasattr(v, 'outputs'): v = v.outputs[0]
        if hasattr(v, 'is_output'): s.t.links.new(v, sock)
        elif isinstance(v, str): sock.default_value = (*_hex(v), 1)
        elif isinstance(v, (tuple, list)) and len(sock.default_value) == 4 and len(v) == 3: sock.default_value = (*v, 1)
        else: sock.default_value = v
    def P(s, **kw):
        for k, v in kw.items(): s.set(s.p.inputs[k.replace('_', ' ')], v)
    def lite(s, **kw):
        """cheap stand-in seen only by secondary rays, so edge rounding and AO are paid for once per pixel"""
        c = s.n('BsdfPrincipled', **kw); x = s.n('MixShader'); s.set(x.inputs[0], s.n('LightPath').outputs['Is Camera Ray']); s.set(x.inputs[1], c); s.set(x.inputs[2], s.p); s.set(s.out.inputs[0], x)
    def math(s, op, a, b=0.0, c=0.0): return s.n('Math', a, b, c, _p={'operation': op}).outputs[0]
    def vm(s, op, a, b=(0, 0, 0), out=0): return s.n('VectorMath', a, b, _p={'operation': op}).outputs[out]
    def q(s, space='world', stretch=None):
        """coordinates in scene radii"""
        k = (space, stretch)
        if k not in s._q:
            src = s.n('NewGeometry').outputs['Position'] if space == 'world' else s.n('TexCoord').outputs['Object']
            v = s.n('VectorMath', src, _p={'operation': 'SCALE'}); _REL.append((v.inputs['Scale'], 1.0, 'div')); r = v.outputs[0]
            if stretch: r = s.vm('MULTIPLY', r, stretch)
            s._q[k] = r
        return s._q[k]
    def noise(s, scale, detail=3, rough=.5, vec=None, **kw): return s.n('TexNoise', vec if vec is not None else s.q(), Scale=scale, Detail=detail, Roughness=rough, **kw).outputs[0]
    def map(s, v, a, b, c=0.0, d=1.0): return s.n('MapRange', v, a, b, c, d).outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        x = s.n('Mix', _p={'data_type': 'RGBA', 'blend_type': mode}); s.set(x.inputs[0], f); s.set(x.inputs[6], a); s.set(x.inputs[7], b); return x.outputs[2]
    def fmix(s, f, a, b): x = s.n('Mix'); s.set(x.inputs[0], f); s.set(x.inputs[2], a); s.set(x.inputs[3], b); return x.outputs[0]
    def bump(s, h, dist, normal=None, strength=1.0):
        x = s.n('Bump', Height=h, Strength=strength); _REL.append((x.inputs['Distance'], dist, 'mul')); s.set(x.inputs['Normal'], normal); return x.outputs[0]
    def edge(s, k=.004):
        x = s.n('Bevel', _p={'samples': 3}); _REL.append((x.inputs['Radius'], k, 'mul')); return x.outputs[0]
    def ao(s, k=.08, inside=False, samples=3):
        x = s.n('AmbientOcclusion', _p={'samples': samples, 'inside': inside, 'only_local': False}); _REL.append((x.inputs['Distance'], k, 'mul')); return x.outputs['AO']

_METAL = {'silver': (.955, .945, .925), 'steel': (.70, .71, .73), 'gold': (1.0, .70, .30), 'rosegold': (.98, .66, .52), 'whitegold': (.86, .83, .77), 'chrome': (.93, .94, .955), 'gunmetal': (.13, .135, .15), 'blued': (.022, .05, .235), 'brass': (.86, .62, .27), 'copper': (.95, .52, .36), 'black': (.02, .02, .022)}
def _hand(t, amt=1.0, edge=.004):
    """hand-polished surface: slow undulation + the faintest wheel marks, on rounded edges"""
    n = t.bump(t.noise(1.7, 0), .0075*amt, t.edge(edge) if edge else None)
    return t.bump(t.noise(7, 0), .0006*amt, n)
def m_polished(t, metal='silver', color=None, rough=.07, hand=1.0, edge=.004):
    r = t.map(t.noise(9, 4), .35, .7, rough*.7, rough*1.6)
    t.P(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=r, Normal=_hand(t, hand, edge)); t.lite(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=rough)
def m_antique(t, metal='silver', color=None, rough=.13, dark=1.0, reach=.10, hand=1.0, oxide='#0b0a0a', edge=.004):
    a = t.ao(reach); w = t.noise(7, 5, .6)
    f = t.math('ADD', a, t.math('MULTIPLY', t.math('SUBTRACT', w, .5), .35)); f = t.map(f, .28+.14*dark, .74+.12*dark)
    f.node.interpolation_type = 'SMOOTHSTEP'
    base = t.mix(f, oxide, color or _METAL[metal]); rr = t.fmix(f, .55, t.map(t.noise(11, 4), .3, .7, rough*.7, rough*1.7))
    t.P(Base_Color=base, Metallic=t.fmix(f, .35, 1.0), Roughness=rr, Normal=t.bump(t.noise(38, 3), .0004, _hand(t, hand, edge))); t.lite(Base_Color=tuple(.62*v for v in _hex(color or _METAL[metal])), Metallic=1.0, Roughness=rough*1.3)
def m_brushed(t, metal='steel', color=None, rough=.30, angle=0.0, grain=1.0, edge=.004):
    q = t.n('VectorRotate', t.q('object'), _p={'rotation_type': 'Z_AXIS'}, Angle=math.radians(-angle)).outputs[0]
    g = t.noise(1.0, 4, .7, t.vm('MULTIPLY', q, (3, 260, 60))); a = math.radians(angle)
    t.P(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=t.map(g, .3, .7, rough*.8, rough*1.25), Anisotropic=.75, Tangent=t.n('CombineXYZ', math.cos(a), math.sin(a), 0.0).outputs[0], Normal=t.bump(g, .0007*grain, t.edge(edge))); t.lite(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=rough*.8)
def m_geneva(t, metal='steel', color=None, width=.16, angle=35.0, rough=.24, edge=.004):
    """Geneva stripes: each stripe is a pass of a grinding wheel, so the scratch direction swings across it"""
    q = t.n('VectorRotate', t.q('object'), _p={'rotation_type': 'Z_AXIS'}, Angle=math.radians(-angle)).outputs[0]
    x = t.n('SeparateXYZ', q); u = t.math('FRACT', t.math('DIVIDE', x.outputs[0], width)); s = t.math('SUBTRACT', u, .5)
    phi = t.math('ADD', t.math('MULTIPLY', s, 2.1), math.radians(angle)); T = t.n('CombineXYZ', t.math('COSINE', phi), t.math('SINE', phi), 0.0).outputs[0]
    r = t.vm('LENGTH', t.n('CombineXYZ', t.math('MULTIPLY', s, width), t.math('SUBTRACT', t.math('FRACT', t.math('DIVIDE', x.outputs[1], .013)), .5), 0.0).outputs[0], out=1)
    arc = t.n('TexNoise', t.n('CombineXYZ', t.math('ADD', t.math('MULTIPLY', x.outputs[1], 210.0), t.math('MULTIPLY', t.math('MULTIPLY', s, s), 210*width*1.6)), t.math('MULTIPLY', s, 1.5), 0.0).outputs[0], Scale=1.0, Detail=3).outputs[0]
    h = t.math('ADD', t.math('MULTIPLY', t.math('MULTIPLY', s, s), 1.0), t.math('MULTIPLY', arc, .05))
    c = _METAL[metal] if color is None else color
    t.P(Base_Color=t.mix(t.map(s, -.5, .5), tuple(.62*v for v in _hex(c)), c), Metallic=1.0, Roughness=rough, Anisotropic=.8, Tangent=T, Normal=t.bump(h, .010*width/.16, t.edge(edge))); t.lite(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=rough*.8)
def m_perlage(t, metal='steel', color=None, size=.10, rough=.24, edge=.004):
    """circular graining: rows of spun dots, each one overlapping the last, as cut with a rotating peg"""
    M = t.math; q = t.n('SeparateXYZ', t.q('object')); x, y = M('DIVIDE', q.outputs[0], size), M('DIVIDE', q.outputs[1], size); a, b = .62, .55
    r = M('FLOOR', M('DIVIDE', M('ADD', y, .5), b))
    def row(r):
        dy = M('SUBTRACT', y, M('MULTIPLY', r, b)); hc = M('SQRT', M('MAXIMUM', M('SUBTRACT', .25, M('MULTIPLY', dy, dy)), 0.0)); xx = M('SUBTRACT', x, M('MULTIPLY', M('PINGPONG', r, 1.0), a/2)); c = M('FLOOR', M('DIVIDE', M('ADD', xx, hc), a)); dx = M('SUBTRACT', xx, M('MULTIPLY', c, a)); return dx, dy, M('LESS_THAN', dx, hc)
    x1, y1, ok = row(r); x2, y2, _ = row(M('SUBTRACT', r, 1.0)); dx, dy = t.fmix(ok, x2, x1), t.fmix(ok, y2, y1); T = t.n('CombineXYZ', M('MULTIPLY', dy, -1.0), dx, 0.0).outputs[0]; d = t.vm('LENGTH', T, out=1)
    g = t.noise(1.0, 2, .6, t.n('CombineXYZ', M('MULTIPLY', d, 30.0), 0.0, 0.0).outputs[0])
    t.P(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=t.map(g, .3, .7, rough*.8, rough*1.25), Anisotropic=.85, Tangent=t.vm('NORMALIZE', T), Normal=t.bump(M('ADD', M('MULTIPLY', d, 1.0), M('MULTIPLY', g, .10)), .0045, t.edge(edge))); t.lite(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=rough*.8)
def m_sunray(t, metal='steel', color=None, rough=.25, circular=False, edge=.004, coat=0.0):
    """spun finish about the object's own centre: sunray (radial brushing) or circular (snailing)"""
    q = t.q('object'); s = t.n('SeparateXYZ', q); x, y = s.outputs[0], s.outputs[1]
    T = t.n('CombineXYZ', *((t.math('MULTIPLY', y, -1.0), x) if circular else (x, y)), 0.0).outputs[0]
    g = t.noise(1.0, 3, .6, t.n('CombineXYZ', t.math('MULTIPLY', t.vm('LENGTH', q, out=1), 260.0) if circular else t.math('MULTIPLY', t.math('ARCTAN2', y, x), 90.0), 0.0, 0.0).outputs[0])
    t.P(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=t.map(g, .3, .7, rough*.8, rough*1.2), Anisotropic=.85, Tangent=t.vm('NORMALIZE', T), Normal=t.bump(g, .0006, t.edge(edge)), Coat_Weight=coat, Coat_Roughness=.03); t.lite(Base_Color=color or _METAL[metal], Metallic=1.0, Roughness=rough*.8)
def m_chrome(t, color=None, rough=.025, edge=0):
    """liquid chrome: a perfect mirror, no polish marks"""
    t.P(Base_Color=color or _METAL['chrome'], Metallic=1.0, Roughness=rough, Normal=t.edge(edge) if edge else None)
def m_mylar(t, color='#d9dce2', rough=.10):
    t.P(Base_Color=color, Metallic=1.0, Roughness=t.map(t.noise(5, 3), .3, .7, rough*.7, rough*1.5), Coat_Weight=.4, Coat_Roughness=.02)
def m_enamel(t, color='#0a1c4a', rough=.05, depth=.5):
    """vitreous enamel: glassy coat over deep colour, tiny orange-peel"""
    c = _hex(color); t.P(Base_Color=t.mix(t.map(t.noise(5, 3), .3, .7), tuple(.7*v for v in c), c), Roughness=.35, Coat_Weight=1.0, Coat_Roughness=rough, Coat_IOR=1.55, Normal=t.bump(t.noise(26, 1), .0009))
def m_gem(t, color='#b0021c', rough=.0, ior=1.76, density=1.0):
    c = _hex(color); t.P(Base_Color=tuple(v**.6 for v in c), Transmission_Weight=1.0, IOR=ior, Roughness=rough, Emission_Color=c, Emission_Strength=.10*density)
def m_glass(t, color='#ffffff', rough=.0, ior=1.47):
    t.P(Base_Color=color, Transmission_Weight=1.0, IOR=ior, Roughness=rough)
def m_frosted(t, color='#e8f0f4', rough=.38, ior=1.45):
    t.P(Base_Color=color, Transmission_Weight=.72, IOR=ior, Roughness=rough, Normal=t.bump(t.noise(120, 2), .0009, t.edge(.006)), Subsurface_Weight=.0)
def m_leather(t, color='#0d0c0c', rough=.38, grain=1.0):
    """box calf / bridle leather: pebbled cells with creases between them"""
    q = t.vm('ADD', t.q(), t.n('VectorMath', t.n('TexNoise', t.q(), Scale=9.0).outputs[1], _p={'operation': 'SCALE'}, Scale=.03).outputs[0])
    v = t.n('TexVoronoi', q, Scale=74.0, _p={'feature': 'SMOOTH_F1'}); h = t.math('SUBTRACT', 1.0, t.math('POWER', v.outputs['Distance'], 2.2)); f = t.noise(7, 4)
    c = _hex(color); t.P(Base_Color=t.mix(t.map(f, .3, .75), c, tuple(min(1, 1.6*x+.004) for x in c)), Roughness=t.map(t.math('ADD', v.outputs['Distance'], f), .5, 1.2, rough*.8, rough*1.5), Specular_IOR_Level=.55, Coat_Weight=.15, Coat_Roughness=.25,
        Normal=t.bump(t.noise(2.2, 1), .012*grain, t.bump(h, .0036*grain, t.edge(.006))))
def m_velvet(t, color='#8a0f2a'):
    c = _hex(color); n = t.noise(260, 2, .8); t.P(Base_Color=t.mix(t.map(n, .3, .7), tuple(.35*x for x in c), c), Roughness=.95, Specular_IOR_Level=.05, Sheen_Weight=1.0, Sheen_Roughness=.42, Sheen_Tint=tuple(min(1, x**.5*1.3) for x in c), Normal=t.bump(n, .003, t.bump(t.noise(5, 2), .01)))
def m_marble(t, color='#eceae4', vein='#4b4a4d', rough=.12, scale=1.0, gold=0.0):
    q = t.q(); w = t.n('TexNoise', q, Scale=1.6*scale, Detail=5); d = t.vm('ADD', q, t.n('VectorMath', t.vm('SUBTRACT', w.outputs[1], (.5, .5, .5)), _p={'operation': 'SCALE'}, Scale=.75).outputs[0])
    def vein_(sc, wd, seed): return t.map(t.math('ABSOLUTE', t.math('SUBTRACT', t.noise(sc*scale, 6, .55, t.vm('ADD', d, (seed, 0, 0))), .5)), 0.0, wd, 1.0, 0.0)
    a = vein_(1.1, .035, 3); b = vein_(2.3, .020, 9); mask = t.map(t.noise(1.3*scale, 2), .42, .62)
    v = t.math('MAXIMUM', t.math('MULTIPLY', a, .8), t.math('MULTIPLY', t.math('MULTIPLY', b, mask), .55)); cloud = t.map(t.noise(1.9*scale, 6, .6, d), .3, .75)
    c = _hex(color); base = t.mix(v, t.mix(cloud, tuple(.72*x for x in c), c), vein)
    t.P(Base_Color=base, Roughness=rough, Subsurface_Weight=.12, Subsurface_Scale=.05, Coat_Weight=.35, Coat_Roughness=.04, Normal=t.bump(t.noise(40, 3), .0006, t.edge(.006)))
def m_resin(t, color='#f2efe6', rough=.12):
    """dense glossy plastic / ivory resin (dice, buttons)"""
    t.P(Base_Color=color, Roughness=rough, Subsurface_Weight=.25, Subsurface_Scale=.08, Subsurface_Radius=(1, .6, .4), Coat_Weight=.6, Coat_Roughness=.03, Normal=t.bump(t.noise(3, 2), .002, t.edge(.006)))
def m_petal(t, color='#8e0a1c', tip=None):
    c = _hex(color); u = t.n('UVMap'); uv = t.n('SeparateXYZ', u.outputs[0]); e = tip or tuple(min(1, x*1.25+.004) for x in c)
    g = t.noise(1.0, 3, .6, t.n('CombineXYZ', t.math('MULTIPLY', uv.outputs[0], 60.0), t.math('MULTIPLY', uv.outputs[1], 3.0), 0.0).outputs[0])
    f = t.math('MULTIPLY', t.map(uv.outputs[1], .15, 1.0), t.map(t.ao(.16, samples=3), .15, .95)); t.P(Base_Color=t.mix(f, tuple(.10*x for x in c), t.mix(t.map(g, .25, .8), tuple(.90*x for x in c), e)), Roughness=.48, Sheen_Weight=.35, Sheen_Roughness=.30, Sheen_Tint=e if not isinstance(e, str) else _hex(e),
        Subsurface_Weight=.30, Subsurface_Scale=.10, Subsurface_Radius=(1, .2, .15), Specular_IOR_Level=.42, Coat_Weight=.12, Coat_Roughness=.35, Normal=t.bump(g, .0022, t.bump(t.noise(4, 2), .010)))
def m_matte(t, color='#888888', rough=.9): t.P(Base_Color=color, Roughness=rough, Specular_IOR_Level=0.0)
def m_glow(t, color='#ffb347', strength=4.0): t.P(Base_Color='#000000', Emission_Color=color, Emission_Strength=strength, Specular_IOR_Level=0.0)
MATERIALS = dict(silver=(m_polished, {}), gold=(m_polished, dict(metal='gold')), rosegold=(m_polished, dict(metal='rosegold')), whitegold=(m_polished, dict(metal='whitegold')), gunmetal=(m_polished, dict(metal='gunmetal', rough=.12)), brass=(m_polished, dict(metal='brass', rough=.10)),
    blued=(m_polished, dict(metal='blued', rough=.08)), polished=(m_polished, {}), antique=(m_antique, {}), antique_gold=(m_antique, dict(metal='gold', oxide='#1a0d05')), oxide=(m_antique, dict(color=(.115, .112, .112), rough=.32, dark=.6)),
    steel=(m_brushed, {}), brushed=(m_brushed, {}), brushed_gold=(m_brushed, dict(metal='gold')), geneva=(m_geneva, {}), perlage=(m_perlage, {}), sunray=(m_sunray, {}), snailed=(m_sunray, dict(circular=True)), chrome=(m_chrome, {}), mylar=(m_mylar, {}),
    enamel=(m_enamel, {}), ruby=(m_gem, {}), gem=(m_gem, {}), sapphire=(m_gem, dict(color='#1230b8')), emerald=(m_gem, dict(color='#03703a', ior=1.57)), glass=(m_glass, {}), frosted=(m_frosted, {}), leather=(m_leather, {}), velvet=(m_velvet, {}), marble=(m_marble, {}),
    black_marble=(m_marble, dict(color='#0c0c0d', vein='#d8d3c8')), resin=(m_resin, {}), petal=(m_petal, {}), glow=(m_glow, {}), matte=(m_matte, {}))
_MC = {}
def mat(name, **kw):
    """material by name with overrides: mat('antique', metal='gold'), mat('enamel', color='#0b3d2e'), mat('geneva', angle=20)"""
    k = name+_stable(kw)
    if k not in _MC: f, d = MATERIALS[name]; t = _NT(name); f(t, **{**d, **kw}); _MC[k] = t.m
    return _MC[k]
def _mat(m): return mat(m) if isinstance(m, str) else mat(m[0], **m[1]) if isinstance(m, tuple) else m

# =====================================================================================================
#  CHAINS AND BALLOONS
# =====================================================================================================
def _link_h(a, b, p, r, h0):
    """saddle height at which two neighbouring curb links just touch"""
    t = np.linspace(0, 2*pi, 160, endpoint=False)
    for h in np.linspace(h0, 3*r, 60):
        L = np.stack([a*np.cos(t), b*np.sin(t), h*np.sin(2*t)], 1); d = np.linalg.norm(L[:, None]-(L+[p, 0, 0])[None], axis=2).min()
        if d >= 2*r*.985: return h
    return h
def _frames(path, n, up, closed):
    P = np.asarray(path, float); P = np.c_[P, np.zeros(len(P))] if P.shape[1] == 2 else P
    if closed: P = np.vstack([P, P[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; f = lambda u: np.stack([np.interp(u, s, P[:, k]) for k in range(3)], 1)
    k = n(s[-1]) if callable(n) else n; u = (np.arange(k)+.5)*s[-1]/k; e = s[-1]/k*.55; a, b = u-e, u+e
    if closed: a, b = a % s[-1], b % s[-1]
    C = f(u); T = f(b)-f(a); T /= np.linalg.norm(T, axis=1, keepdims=True); U = np.array(up, float)-T*(T@np.array(up, float))[:, None]; U /= np.linalg.norm(U, axis=1, keepdims=True)
    return C, np.stack([T, np.cross(U, T), U], 2), s[-1]/k
def chain(path, kind='curb', wire=.30, closed=False, up=(0, 0, 1), mat='silver', wide=1.0, cut_flat=True, long=1.0):
    """links laid along a 3-D (or 2-D) path; the count is rounded so they fit exactly.
    kind: 'curb' (heavy cuban, interlocked, filed flat on top), 'cable' (oval links, every other one turned 90 degrees), 'rope' (twin ribbed spiral), 'ball' (dog-tag bead chain).
    wire = wire radius. wide / long stretch the link. up = the direction the chain's face looks."""
    r = wire; objs = []; col = bpy.context.scene.collection
    g_ = np.random.default_rng(12)
    def scatter(me, C, B, extra=None):
        for i, (c, b) in enumerate(zip(C, B)):
            if kind != 'rope': j = np.radians(g_.normal(0, 2.3, 3))*[1.3, 1, .6]; b = b@np.array(Matrix.Rotation(j[0], 3, 'X')@Matrix.Rotation(j[1], 3, 'Y')@Matrix.Rotation(j[2], 3, 'Z'))      # no two links hang quite alike
            o = bpy.data.objects.new('link', me); col.objects.link(o); o.matrix_world = _mat4(b if extra is None else b@extra(i), c); objs.append(o)
    if kind == 'curb':
        a, b = 2.75*r*long, 2.25*r*wide; p = 2*a-2.04*r; h = _link_h(a, b, p, r, .35*r); t = np.linspace(0, 2*pi, 96, endpoint=False)
        C, B, step = _frames(path, lambda L: max(3, round(L/p)), up, closed); f = step/p
        L = tube(np.stack([a*np.cos(t)*f, b*np.sin(t), h*np.sin(2*t)], 1), r, closed=True, sides=40, mat=mat); me = L.data
        if cut_flat:
            zc = (h+r)*.74; bm = bmesh.new(); bm.from_mesh(me)
            for sg in (1, -1): bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, sg*zc), plane_no=(0, 0, sg), clear_outer=True); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(12))
        bpy.data.objects.remove(L); scatter(me, C, B)
    elif kind == 'cable':
        a, b = 3.1*r*long, 1.95*r*wide; p = 2*a-2.02*r; C, B, step = _frames(path, lambda L: max(3, 2*round(L/p/2) if closed else round(L/p)), up, closed); st = max(a*step/p-b, 0); t = np.linspace(-pi/2, pi/2, 40)
        R_ = np.stack([st+b*np.cos(t), b*np.sin(t)], 1); q = np.vstack([R_, -R_]); q = smooth_path(q, 120, True); L = tube(q, r, closed=True, sides=32, mat=mat); me = L.data; bpy.data.objects.remove(L)
        def tw(i): g = math.radians(12 if i % 2 else 102); c, s = math.cos(g), math.sin(g); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
        scatter(me, C, B, tw)
    elif kind == 'ball':
        p = 2.7*r; C, B, step = _frames(path, lambda L: max(3, round(L/p)), up, closed); L = sphere(r, mat); me = L.data; bpy.data.objects.remove(L); scatter(me, C, B); objs.append(tube(np.vstack([C, C[:1]]) if closed else C, r*.28, mat=mat, sides=12))
    elif kind == 'rope':
        ro = 1.55*r*3*wide; w = r; Rh = ro*1.02; pitch = ro*7.2*long; p = 1.0*w
        C, B, step = _frames(path, lambda L: max(8, round(L/(p*1.55))), up, closed); L = turned([(0, 0), (.1, 0)]) if False else None
        t = np.linspace(0, 2*pi, 40, endpoint=False); L = tube(np.stack([ro*np.cos(t), ro*np.sin(t), 0*t], 1), w, closed=True, sides=14, mat=mat); me = L.data; bpy.data.objects.remove(L)
        tot = step*len(C); k = round(tot/pitch)*2*pi/len(C) if closed else 2*pi*step/pitch
        for ph in (0, pi):
            CC = []; BB = []
            for i, (c, b) in enumerate(zip(C, B)):
                g = k*i+ph; rad = b[:, 1]*math.cos(g)+b[:, 2]*math.sin(g); tan = b[:, 2]*math.cos(g)-b[:, 1]*math.sin(g); z = b[:, 0]*step+tan*Rh*k; z /= np.linalg.norm(z); z = z*.72+tan*.55; z -= rad*(z@rad); z /= np.linalg.norm(z)
                CC.append(c+rad*Rh); BB.append(np.stack([rad, np.cross(z, rad), z], 1))
            scatter(me, CC, BB)
    return group(objs)
def _outline_pts(shape, step):
    import shapely; out = []
    for p in getattr(shape, 'geoms', [shape]):
        for r in [p.exterior, *p.interiors]: n = max(8, round(r.length/step)); out.append(np.array([r.interpolate(i/n, normalized=True).coords[0] for i in range(n)]))
    return out
def inflate(shape, puff=1.0, detail=90, mat='mylar', seam=.012, frames=26, relax=2, size=None, seed=1):
    """foil balloon. Two flat sheets are welded at the outline and blown up with a real cloth simulation, so the puckers are real.
    shape: shapely shape (outline_text / outline_svg) or a float mask. puff = pressure (.5 soft .. 2 drum tight). detail = cells across the long side (60 draft, 90 good, 130 print). seam = width of the flat welded lip."""
    import shapely; from scipy.spatial import Delaunay
    if isinstance(shape, np.ndarray):
        import cv2
        m = cv2.GaussianBlur((shape > .5).astype(np.float32), (0, 0), 1.0); cs, hi = cv2.findContours((m > .5).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE); shape = _shape([smooth_path(c[::4, 0].astype(float)*[1, -1], len(c)//3+8, True) for c in cs if len(c) > 24], 'evenodd'); size = size or 10
    shape = _fit(shape, size, True); b = shape.bounds; S = max(b[2]-b[0], b[3]-b[1]); st = S/detail; r = np.random.default_rng(seed)
    edge = np.vstack(_outline_pts(shape, st*.8)); nx, ny = int((b[2]-b[0])/st)+2, int((b[3]-b[1])/st/.866)+2; g = np.array([[b[0]+(i+.5*(j % 2))*st, b[1]+j*st*.866] for j in range(ny) for i in range(nx)]); g += r.normal(0, st*.06, g.shape)
    core = shapely.prepared.prep(shape.buffer(-st*.55)); g = g[[core.contains(shapely.Point(p)) for p in g]]; pts = np.vstack([edge, g]); ne = len(edge); tri = Delaunay(pts).simplices; pp = shapely.prepared.prep(shape.buffer(1e-6)); cen = pts[tri].mean(1); tri = tri[[pp.contains(shapely.Point(p)) for p in cen]]
    A = pts[tri]; ar = (A[:, 1, 0]-A[:, 0, 0])*(A[:, 2, 1]-A[:, 0, 1])-(A[:, 2, 0]-A[:, 0, 0])*(A[:, 1, 1]-A[:, 0, 1]); tri = tri[np.abs(ar) > st*st*1e-3]; ar = ar[np.abs(ar) > st*st*1e-3]; tri[ar < 0] = tri[ar < 0][:, ::-1]
    n = len(pts); back = np.arange(n); back[ne:] += n-ne; d = shapely.distance(shapely.boundary(shape), shapely.points(pts)); z = .10*np.sqrt(np.maximum(d, 0)*S)*.3+r.normal(0, st*.02, n)*(d > 0)
    V = np.vstack([np.c_[pts, z], np.c_[pts[ne:], -z[ne:]]]); F = np.vstack([tri, back[tri][:, ::-1]]); k = 1.0/S*2; o = mesh(V*k, F, mat, None)
    m = o.modifiers.new('c', 'CLOTH'); c = m.settings; c.quality = 6; c.mass = .15; c.air_damping = 2.5; c.tension_stiffness = c.compression_stiffness = 60; c.shear_stiffness = 30; c.bending_stiffness = .05; c.tension_damping = c.compression_damping = c.shear_damping = 12; c.bending_damping = .6
    c.use_pressure = True; c.uniform_pressure_force = 7.0*puff; c.effector_weights.gravity = 0; m.collision_settings.use_collision = False; m.collision_settings.use_self_collision = False; m.point_cache.frame_end = frames+2
    s = bpy.context.scene
    for f in range(1, frames+1): s.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg).data; v = np.empty(len(V)*3); ev.vertices.foreach_get('co', v); v = v.reshape(-1, 3)/k; o.modifiers.clear(); bpy.data.objects.remove(o)
    if not np.isfinite(v).all() or np.abs(v).max() > 3*S: raise RuntimeError('balloon simulation blew up: lower puff')
    E = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); dg_ = np.bincount(E.ravel(), minlength=len(v))[:, None]
    for lam in (.5, -.52)*7:       # Taubin: irons out triangle noise, keeps the volume and the big puckers
        q = np.zeros_like(v); np.add.at(q, E[:, 0], v[E[:, 1]]); np.add.at(q, E[:, 1], v[E[:, 0]]); d_ = (q/dg_-v)*lam; d_[:ne] *= .0; v = v+d_
    if seam: # welded lip
        lip = []; i0 = 0; off = 0
        for ring in _outline_pts(shape, st*.8):
            q = v[i0:i0+len(ring)]; i0 += len(ring); t = np.roll(q, -1, 0)-np.roll(q, 1, 0); nr = np.stack([t[:, 1], -t[:, 0]], 1); nr /= np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-9)
            for _ in range(3): nr = (np.roll(nr, 1, 0)+nr*2+np.roll(nr, -1, 0))/4
            a = q.copy(); a[:, :2] += nr*seam*S; L = len(q); i = np.arange(L); j = (i+1) % L; lip.append((np.vstack([q, a]), np.stack([i, i+L, j+L, j], 1)))
    o = mesh(v, F, mat, None); md = o.modifiers.new('s', 'SUBSURF'); md.levels = md.render_levels = relax; o.data.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); parts = [o]
    if seam:
        for vv, ff in lip: q = mesh(vv, ff, mat, None); q.data.polygons.foreach_set('use_smooth', np.ones(len(ff), bool)); sd = q.modifiers.new('t', 'SOLIDIFY'); sd.thickness = seam*S*.12; sd.offset = 0; sb = q.modifiers.new('s', 'SUBSURF'); sb.levels = sb.render_levels = 1; parts.append(q)
    return group(parts)

# =====================================================================================================
#  WATCH PARTS  (all lie in the XY plane facing the viewer; units are yours, 1 = 1)
# =====================================================================================================
def _tooth_ring(teeth, module, style='train', n=9):
    """closed outline of a toothed wheel. 'train' = slim round-tipped watch teeth, 'ratchet' = leaning wolf teeth"""
    rp = teeth*module/2; P = []; pa = 2*pi/teeth
    if style == 'ratchet':
        for i in range(teeth):
            a = i*pa
            for u, r in ((.02, rp-.95*module), (.20, rp-.98*module), (.44, rp-.30*module), (.62, rp+.55*module), (.72, rp+.66*module), (.80, rp+.52*module), (.93, rp-.45*module)): P.append((r, a+u*pa))
        q = np.array(P); return smooth_path(np.stack([q[:, 0]*np.cos(-q[:, 1]), q[:, 0]*np.sin(-q[:, 1])], 1), teeth*24, True)
    for i in range(teeth):
        a = i*pa; hw = .235*pa; root = rp-1.35*module
        P += [(root, a-hw*.98), (rp-.2*module, a-hw)]
        for t in np.linspace(-1, 1, n): P.append((rp+(1.02*module)*(1-abs(t)**2.4), a+hw*t))
        P += [(rp-.2*module, a+hw), (root, a+hw*.98)]
    q = np.array(P); return np.stack([q[:, 0]*np.cos(q[:, 1]), q[:, 0]*np.sin(q[:, 1])], 1)
def gear_shape(teeth=60, module=.1, spokes=6, hub=.16, rim=.13, spoke=.075, bore=.05, style='train', gothic=True):
    """2-D gear outline (shapely). spokes=0 gives a solid disc. gothic=True cuts the windows as pointed arches"""
    import shapely.geometry as sg, shapely.affinity as sa
    rp = teeth*module/2; g = sg.Polygon(_tooth_ring(teeth, module, style)); ro = rp-1.35*module-rim*rp; ri = hub*rp
    if spokes:
        if gothic:      # a rose window: one lancet per bay, a small oculus between the points
            T = math.tan(pi/spokes); e = spoke*rp/2/math.cos(pi/spokes); d = max(ri*1.3, e/T*1.02); f = min(.62, .30+.035*spokes); ys = d+(ro-d)*f; W = 2*(ys*T-e); rise = ro-ys
            if rise > W*.80: ys = ro-W*.80; W = 2*(ys*T-e); rise = ro-ys
            Rr = max((rise**2+W*W/4)/W, W/2); th = math.asin(min(1, rise/Rr)); q = np.linspace(0, th, 24); R_ = np.stack([W/2-Rr+Rr*np.cos(q), ys+Rr*np.sin(q)], 1)
            L = sg.Polygon(np.vstack([[[-(d*T-e), d], [d*T-e, d]], R_, (R_*[-1, 1])[::-1]])).buffer(0).difference(disc(ri*1.3)).buffer(-.02*rp).buffer(.02*rp); g = g.difference(spin(L, spokes))
            c = [(min(sg.Point(x*math.sin(pi/spokes), x*math.cos(pi/spokes)).distance(L), ro*1.03-x), x) for x in np.linspace(.5*ro, ro, 80)]; q, x = max(c); q = (q-.028*rp)
            if q > .025*rp: g = g.difference(spin(sa.rotate(disc(q, 0, x), 180/spokes, origin=(0, 0)), spokes))
        else:
            w = sg.Polygon([(0, 0)]+[(3*ro*math.cos(t), 3*ro*math.sin(t)) for t in np.linspace(-pi/spokes, pi/spokes, 24)]).buffer(-spoke*rp/2, join_style='mitre').intersection(disc(ro)).difference(disc(ri*1.25)); g = g.difference(spin(w.buffer(-.035*rp).buffer(.035*rp), spokes))
    return g.difference(disc(bore*rp)) if bore else g
def gear(teeth=60, module=.1, spokes=6, thick=None, mat='gold', face=None, pinion=0, arbor=True, style='train', **kw):
    """watch wheel with fine rounded teeth, crossed out, chamfered and circular-grained. pinion = leaf count of the steel pinion on top"""
    rp = teeth*module/2; th = thick or .10*rp; m = 'gold'
    if face is None: face = ('snailed', dict(metal=mat if isinstance(mat, str) and mat in _METAL else 'gold', rough=.2))
    parts = [solid(gear_shape(teeth, module, spokes, style=style, **kw), th, .018*rp, 6, profile='chamfer', mat=mat, floor_mat=face)]
    parts.append(turned([(0, th*1.35), (.10*rp, th*1.35), (.13*rp, th*1.2), (.135*rp, -.0), (0, -.0)], mat=mat))
    if pinion: pm = .30*rp/pinion*1.15; o = solid(gear_shape(pinion, pm, 0, bore=0), th*2.4, .02*rp*.4, 5, mat='steel' if False else 'silver'); parts.append(put(o, 0, 0, th*1.3))
    if arbor: z = th*(3.7 if pinion else 1.35); parts.append(turned([(0, z+.12*rp), (.022*rp, z+.115*rp), (.028*rp, z+.10*rp), (.028*rp, z+.02*rp), (.05*rp, z), (.05*rp, z-.1*rp), (0, z-.1*rp)], mat='silver', segs=64))
    return group(parts)
def bridge(shape, thick=.35, bevel=.07, mat='silver', face=('geneva', dict(angle=35)), holes=()):
    """movement bridge: polished 45-degree anglage around a striped face. holes = [(x, y, r), ...] get the same polished chamfer. Build shape from strip()/disc()/shapely unions"""
    for x, y, r in holes: shape = shape.difference(disc(r, x, y))
    r = bevel*.8; shape = shape.buffer(-r*.6).buffer(r*.6)
    return solid(shape, thick, bevel, 10, profile='chamfer', mat=mat, floor_mat=face)
def jewel(r=.2, chaton=True, mat='ruby', metal='gold'):
    """domed synthetic ruby with its oil sink, pressed into a polished gold chaton; front face at z=0, sits into a hole of radius 1.45 r"""
    s = lathe_gem = turned([(0, .02*r), (.10*r, .02*r), (.13*r, .10*r), (.20*r, .17*r), (.45*r, .19*r), (.75*r, .14*r), (.93*r, .04*r), (1.0*r, -.08*r), (1.0*r, -.5*r), (0, -.5*r)], mat=mat, segs=96, crease=50); p = [s, turned([(0, -.51*r), (1.02*r, -.51*r), (1.02*r, -.6*r), (0, -.6*r)], mat=('gold', dict(hand=0)), segs=64)]
    p.append(turned([(0, .04*r), (.06*r, .035*r), (.09*r, -.02*r), (.09*r, -.4*r), (0, -.4*r)], mat='silver', segs=48))
    if chaton: p.append(turned([(1.0*r, -.55*r), (1.0*r, -.02*r), (1.06*r, .06*r), (1.13*r, .10*r), (1.30*r, .11*r), (1.38*r, .06*r), (1.44*r, -.04*r), (1.44*r, -.55*r)], mat=metal, segs=128))
    return group(p)
def screw(r=.2, angle=20, mat='silver', slot=.17, shank=0):
    """polished flat-head screw with a straight slot and a bright chamfer. mat='blued' for heat-blued steel. shank = length of threaded shaft below the head (for exploded views)"""
    import shapely.geometry as sg
    top = disc(r).difference(sg.box(-slot*r, -2*r, slot*r, 2*r)); o = solid(top, .42*r, .10*r, 6, profile='chamfer', mat=mat); lo = turned([(0, .12*r), (.985*r, .12*r), (.985*r, 0), (0, 0)], mat='gunmetal' if mat != 'blued' else 'blued', segs=96)
    q = [o, lo]
    if shank:
        R = .55*r; pt = .30*R; zz = np.linspace(0, shank, int(max(40, shank/pt*14))); fl = lambda t, y, rr: rr*(1+.13*np.cos(t-2*pi*y/pt)*(y > .25*shank))
        s_ = lathe([(0, 0)]+[(R*(1 if z < shank-.5*R else 1-(z-shank+.5*R)/(.5*R)*.35), z) for z in zz]+[(0, shank)], 48, mat=mat if mat != 'blued' else 'silver', flute=fl); s_.rotation_euler = (-pi/2, 0, 0); q.append(s_)
    return put(group(q), rz=angle)
def balance(r=1.0, screws=12, mat='gold', spring='blued', turns=11, angle=20):
    """free-sprung balance wheel with timing screws, a blued (or silver) hairspring with raised outer coil, roller and staff"""
    import shapely.geometry as sg
    rim = disc(r).difference(disc(.86*r)); arms = strip([(-.9*r, 0), (.9*r, 0)], .10*r, False).union(disc(.15*r)); g = rim.union(arms).difference(disc(.05*r)); p = [solid(g, .13*r, .02*r, 6, profile='chamfer', mat=mat, floor_mat=('snailed', dict(metal='gold' if mat == 'gold' else 'steel', rough=.2)))]
    for i in range(screws):
        a = 2*pi*(i+.5)/screws; L = lathe([(0, .10*r), (.028*r, .10*r), (.042*r, .088*r), (.042*r, .02*r), (.02*r, .02*r), (.02*r, -.03*r), (0, -.03*r)], 40, mat='silver' if mat == 'gold' else 'gold'); L.matrix_world = _mat4(np.array([[math.sin(a), math.cos(a), 0], [-math.cos(a), math.sin(a), 0], [0, 0, 1.]]), np.array([math.cos(a)*r, math.sin(a)*r, .065*r])); p.append(L)
    th = np.linspace(0, turns*2*pi, turns*90); rr = .13*r+(.60*r)*th/th[-1]; z = np.full_like(th, .27*r); k = th > th[-1]-1.6*pi; u = np.clip((th-(th[-1]-1.6*pi))/(1.6*pi), 0, 1); z = z+.07*r*np.clip(u*4, 0, 1)**2*(3-2*np.clip(u*4, 0, 1)); rr = np.where(k, rr*(1-.20*u**1.5), rr)
    p.append(tube(np.stack([rr*np.cos(th), rr*np.sin(th), z], 1), 1.0, section=np.array([[1, .28], [-1, .28], [-1, -.28], [1, -.28]])*.030*r, mat=(spring, dict(edge=0, hand=0)), up=(0, 0, 1), crease=30))
    p.append(turned([(0, .34*r), (.05*r, .335*r), (.075*r, .32*r), (.13*r, .31*r), (.14*r, .30*r), (.14*r, .2*r), (.08*r, .19*r), (.08*r, .0), (0, 0)], mat='gold', segs=96)); p.append(turned([(0, .52*r), (.018*r, .515*r), (.022*r, .50*r), (.022*r, .36*r), (.045*r, .335*r), (.045*r, .3*r), (0, .3*r)], mat='silver', segs=48))
    return put(group(p), rz=angle)
def crown_wheel(r=1.0, teeth=34, mat='silver', screws=1, core='gold'):
    """winding wheel: leaning ratchet teeth, two snailed zones divided by a polished groove, cap and screw(s)"""
    m = 2*r/(teeth+1.3); g = _shape([_tooth_ring(teeth, m, 'ratchet')]); b = r-1.6*m; p = [solid(g, .20*r, .035*r, 6, profile='chamfer', mat=mat, floor_mat=('snailed', dict(metal='steel', rough=.2, color=(.80, .80, .81))))]
    p.append(turned([(.52*b, .20*r), (.545*b, .225*r), (.80*b, .225*r), (.83*b, .20*r)], mat=('snailed', dict(metal='steel', rough=.24, color=(.62, .62, .64))))); p.append(turned([(0, .28*r), (.36*b, .28*r), (.40*b, .255*r), (.40*b, .15*r), (0, .15*r)], mat=core))
    if screws == 1: p.append(put(screw(.24*b, 35), z=.26*r))
    else:
        for i in range(screws): a = 2*pi*i/screws+.5; p.append(put(screw(.095*b, 30+i*70, 'blued'), .24*b*math.cos(a), .24*b*math.sin(a), .265*r))
    return group(p)
def bezel12(r=5.0, inner=.80, thick=.7, mat='silver', face=('sunray', dict(rough=.30)), notch=.36, inlay=None):
    """Meridian's own bezel: twelve straight sides, a lancet cut into the middle of each, polished chamfers, brushed top. notch = length of the lancets as a share of the band. inlay = material dropped into the notches (e.g. 'gold', ('enamel', dict(color='#0b0b0c')))"""
    import shapely.affinity as sa
    band = r*(1-inner); w = band*.30; g = ngon(r).difference(disc(inner*r)); L = sa.rotate(lancet(w, band*notch*1.9, 0, 0), 180, origin=(0, 0)); L = sa.translate(L, 0, r*.999); no = spin(L.union(sa.translate(L, 0, .05*r)), 12)
    p = [solid(g.difference(no), thick, .045*band*2.2, 10, profile='chamfer', mat=mat, floor_mat=face)]
    p.append(turned([(inner*r*1.004, thick*.93), (inner*r*.985, thick*.93), (inner*r*.955, thick*.55), (inner*r*.955, 0), (inner*r*1.004, 0)], mat=mat))
    if inlay: p.append(solid(no.intersection(ngon(r*.985)).buffer(-.004*r), thick*.62, .02*r, 6, mat=inlay))
    return group(p)
def cathedral_hands(r=4.0, h=10, m=9, sec=None, mat='silver', lume=None, thick=.10):
    """hour and minute hands with a pointed, traceried window. h, m, sec set the time. lume = material behind the windows, e.g. ('enamel', dict(color='#efe6c8'))"""
    import shapely.geometry as sg, shapely.ops as so
    def body(L, w, y0, y1):         # y0..y1 = where the window swells, w = its half width
        n = 90; k = np.linspace(0, 1, n); sp = y1-w*2.1       # springing line of the arch
        up = np.stack([w*np.sin(k*pi/2)**.8*.86+w*.14, y0+(sp-y0)*k], 1); Rr = ((y1-sp)**2+w*w)/(2*w); th = np.linspace(0, math.asin(min(1, (y1-sp)/Rr)), n); ar = np.stack([w-Rr+Rr*np.cos(th), sp+Rr*np.sin(th)], 1)
        bulb = np.vstack([up, ar]); full = np.vstack([[[w*.24, -.10*L], [w*.20, y0-.02*L]], up[4:], ar[ar[:, 0] > w*.20], [[w*.17, y1+.03*L], [w*.12, y1+.55*(L-y1)], [w*.02, L]]])
        f = lambda q: sg.Polygon(np.vstack([q, (q*[-1, 1])[::-1]])).buffer(0); O = f(full).union(disc(w*.62)); t = w*.17; I = f(bulb).buffer(-t*1.25, join_style='mitre')
        oc = (0, sp+(y1-sp)*.18); q = w*.30; bars = [strip([(0, y0), (0, oc[1]-q)], t), disc(q+t*.55, *oc).difference(disc(q-t*.45, *oc))]
        for s in (1, -1): bars.append(sg.LineString([(s*w*(.5-.5*math.cos(a)), sp-w*.80+w*.62*math.sin(a)) for a in np.linspace(0, pi, 30)]).buffer(t*.5))
        return O, I.difference(so.unary_union(bars))
    out = []
    for L, w, a, b, deg, z in ((.62*r, .066*r, .12*r, .485*r, -(h % 12+m/60)*30, 0), (.92*r, .050*r, .30*r, .715*r, -m*6, thick*1.6)):
        O, win = body(L, w, a, b); ps = [solid(O.difference(win), thick, .15*w, 8, profile='chamfer', mat=mat)]
        if lume: ps.append(put(solid(win.buffer(.03*w), thick*.5, .02*w, 6, mat=lume), z=thick*.12))
        out.append(put(group(ps), z=z, rz=deg))
    if sec is not None: g = _shape([np.array([[-.010*r, -.10*r], [.010*r, -.10*r], [.004*r, .88*r], [-.004*r, .88*r]])]).union(strip([(0, -.08*r), (0, -.17*r)], .014*r)).union(disc(.040*r, 0, -.205*r).difference(disc(.024*r, 0, -.205*r))).union(disc(.036*r)); out.append(put(solid(g, thick*.6, .004*r, 6, mat=mat), z=thick*3.2, rz=-sec*6))
    out.append(turned([(0, thick*4.5), (.015*r, thick*4.45), (.027*r, thick*4.1), (.027*r, 0), (0, 0)], mat='silver', segs=64)); return group(out)
def dial(r=4.0, color='#0a1a3c', metal='silver', markers=True, finish='sunray'):
    """sterile dial: lacquered sunray (or 'enamel') disc, applied lancet markers doubled at twelve, minute track of tiny pearls. No name, on purpose"""
    c = _hex(color); p = [turned([(0, 0), (r, 0), (r, -.05*r), (0, -.05*r)], mat=('sunray', dict(color=tuple(min(1, 1.9*v+.004) for v in c), rough=.34, coat=1.0)) if finish == 'sunray' else ('enamel', dict(color=color)))]
    if markers:
        import shapely.affinity as sa
        for i in range(12):
            for dx in ((-.045*r, .045*r) if i == 0 else (0,)): o = solid(sa.scale(lancet(.062*r, .21*r if i % 3 else .27*r, 0, 0), 1, -1, origin=(0, 0)), .035*r, None, profile='chisel', slope=.7, mat=metal); a = -30*i; q = math.radians(a); x, y = dx, .90*r; put(o, x*math.cos(q)-y*math.sin(q), x*math.sin(q)+y*math.cos(q), 0, rz=a); p.append(o)
        b = sphere(.010*r, metal); me = b.data; bpy.data.objects.remove(b)
        for i in range(60): a = 2*pi*i/60; o = bpy.data.objects.new('dot', me); bpy.context.scene.collection.objects.link(o); o.location = (.945*r*math.sin(a), .945*r*math.cos(a), .004*r); p.append(o)
    return group(p)
def watch_head(r=5.0, dial_color='#0a1a3c', metal='silver', hands='silver', h=10, m=9, sec=36, inlay=None, crystal=False, crown=True):
    """complete twelve-sided watch head with a sterile dial. crystal=True adds glass (slower, barely visible from the front)"""
    f = ('sunray', dict(rough=.3, metal='gold' if 'gold' in str(metal) else 'steel')); p = [solid(ngon(r*1.03), .9, .22, 10, mat=metal), put(bezel12(r, .80, .55, metal, f, inlay=inlay), z=.72), put(dial(.80*r, dial_color, metal), z=.92), put(cathedral_hands(.78*r, h, m, sec, hands, lume=('enamel', dict(color='#efe8d2')), thick=.07), z=1.0)]
    if crystal: p.append(turned([(0, 1.33), (.77*r, 1.30), (.785*r, 1.25), (.785*r, 1.2), (0, 1.22)], mat=('glass', dict(ior=1.12)), segs=128))
    if crown: L = lathe([(0, .62), (.40, .62), (.50, .54), (.50, 0), (.28, -.05), (.28, -.4), (0, -.4)], 240, mat=metal, flute=lambda t, y, q: q*(1-.055*(np.cos(24*t) > 0)*(y > .02)*(y < .5))); L.rotation_euler = (0, 0, -pi/2); L.location = (r*1.03, 0, .45); p.append(L)
    return group(p)
def movement(r=5.0, explode=0.0, metal='antique', wheels='gold', stripes=35, plate=True):
    """complete openworked calibre: perlage plate, crossed-out train, striped bridges, balance, ratchet and crown wheels, chatons, blued screws.
    explode=0 assembled (shoot it 'front'), explode=1 pulled apart along the axis: cam=dict(el=-58, roll=-12) stacks it upwards, cam=dict(az=-50, el=20) lays it sideways"""
    import shapely.geometry as sg, shapely.ops as so
    e = explode; p = []; A = lambda o, x, y, z, k, **kw: p.append(put(o, x, y, z+k*e*3.3, **kw)); face = ('geneva', dict(angle=stripes, width=.13)); ch = lambda: clone(J)
    BAR, CRN, CEN, THR, FOU, BAL = (-1.50, 1.95), (.80, 2.72), (.30, -.15), (-1.70, -1.05), (-.80, -2.95), (2.20, -2.05)
    if plate:
        pl = disc(5).difference(so.unary_union([disc(1.72, *BAL), disc(.95, *FOU)]+[disc(.28, *q) for q in (CEN, THR)])); A(solid(pl, .45, .09, 8, profile='chamfer', mat=metal, floor_mat=('perlage', dict(size=.15))), 0, 0, 0, 0); p.append(turned([(4.78, .44), (4.80, .52), (4.86, .55), (4.92, .52), (4.94, .44)], mat=wheels))
    A(gear(96, .044, 0, .22, wheels, hub=.3), *BAR, .55, .75); A(gear(80, .042, 6, .14, wheels, pinion=10), *CEN, .62, .80); A(gear(66, .036, 5, .12, wheels, pinion=8), *THR, .85, 1.0); A(gear(60, .032, 5, .11, wheels, pinion=8), *FOU, .60, .62)
    A(balance(1.52, 14, wheels, 'blued', 11, 35), *BAL, .55, .95)
    top = np.vstack([smooth_path([(-5.2, -.10), (-3.6, .10), (-2.2, .62), (-.9, .72), (.4, 1.25), (1.7, 1.15), (2.9, .20), (5.2, -.25)], 120), [[5.2, 5.2], [-5.2, 5.2]]]); bb = sg.Polygon(top).intersection(disc(4.72)).difference(disc(.62, 3.15, 1.75)); arch = [lancet(.62, 1.5, 0, 0)]
    holes = [(-3.9, 1.0, .20), (-1.4, 4.1, .20), (2.35, 3.45, .20), (3.9, .75, .20), (.40, 1.72, .22), (2.0, 1.95, .22)]
    A(bridge(bb, .38, .085, metal, face, holes+[(*BAR, .40), (*CRN, .28)]), 0, 0, 1.10, 2.0)
    f1 = strip(smooth_path([(-4.15, -1.35), (-3.0, -1.40), (-1.70, -1.05), (-.60, -.35), (.30, -.15)], 80), .74).union(disc(.52, *CEN)).union(disc(.50, *THR)).union(disc(.62, -4.0, -1.35)).intersection(disc(4.72)); A(bridge(f1, .36, .08, metal, face, [(*CEN, .27), (*THR, .26), (-4.05, -1.35, .19)]), 0, 0, 1.10, 1.55)
    f2 = strip(smooth_path([(-3.15, -3.05), (-2.2, -3.30), (-.80, -2.95)], 60), .66).union(disc(.46, *FOU)).union(disc(.58, -3.05, -3.05)).intersection(disc(4.72)); A(bridge(f2, .36, .08, metal, face, [(*FOU, .25), (-3.05, -3.05, .19)]), 0, 0, 1.02, 1.15)
    ck = strip(smooth_path([(4.1, -.62), (3.35, -1.05), (2.20, -2.05)], 60), .80).union(disc(.50, *BAL)).union(sg.Polygon(ngon(4.72, 12).exterior).intersection(strip([(4.35, .0), (4.05, -1.75)], 1.1))).intersection(disc(4.72)); A(bridge(ck, .40, .09, metal, face, [(*BAL, .27), (4.10, -.35, .20), (3.95, -1.45, .20)]), 0, 0, 1.36, 2.35)
    A(crown_wheel(1.46, 44, 'silver', 3), *BAR, 1.50, 2.75); A(crown_wheel(.93, 28, 'silver', 1), *CRN, 1.50, 2.75)
    for (x, y), q, z, k in ((CEN, .185, 1.44, 1.80), (THR, .178, 1.44, 1.80), (FOU, .17, 1.36, 1.40), (BAL, .185, 1.74, 2.62), ((.40, 1.72), .15, 1.46, 2.28), ((2.0, 1.95), .15, 1.46, 2.28)): A(jewel(q), x, y, z, k)
    for i, (x, y, q) in enumerate([*holes[:4], (-4.05, -1.35, .19), (-3.05, -3.05, .19), (4.10, -.35, .20), (3.95, -1.45, .20)]): A(screw(q*.92, 23+i*67, 'blued', shank=.95 if e else 0), x, y, 1.34 if i < 6 else 1.62, 2.62 if i < 4 else 2.08 if i == 4 else 1.68 if i == 5 else 2.98)
    g = group(p); g.scale = (r/5,)*3; return group([g])

# =====================================================================================================
#  OBJECTS
# =====================================================================================================
def surface(P, mat='silver', uv=True, thick=0, sub=0, crease=60):
    """grid of 3-D points (rows, cols, 3) -> smooth sheet; thick gives it body"""
    n, m = P.shape[:2]; i, j = np.meshgrid(np.arange(n-1), np.arange(m-1), indexing='ij'); F = np.stack([i*m+j, i*m+j+1, (i+1)*m+j+1, (i+1)*m+j], -1).reshape(-1, 4); o = mesh(P.reshape(-1, 3), F, mat, crease)
    if uv:
        l = o.data.uv_layers.new(name='UVMap'); vi = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', np.stack([(vi % m)/(m-1), (vi//m)/(n-1)], 1).astype(np.float32).ravel())
    if thick: s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = thick; s.offset = 0
    if sub: s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = sub
    return o
def _ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def rose(r=3.0, petals=27, mat='petal', open=.8, seed=4, sepals=True):
    """rose seen from the front (faces the viewer). Works as velvet-soft petals (mat=('petal', dict(color=...))) or cast metal (mat='antique'). open = 0 bud .. 1 blown"""
    g = np.random.default_rng(seed); parts = []; nv, nu = 44, 48; v = np.linspace(0, 1, nv)[:, None]; u = np.linspace(-1, 1, nu)[None]; metal = not (mat == 'petal' or (isinstance(mat, tuple) and mat[0] == 'petal'))
    for i in range(petals):
        t = i/(petals-1); az = i*2.39996+g.normal(0, .12); L = (.60+.56*t**.75)*(1+g.normal(0, .04)); lean = math.radians(3+(22+56*open)*t**1.15+g.normal(0, 2.5)); wrap = np.interp(t, [0, .2, .45, .75, 1], [2.5, 1.65, 1.12, .86, .74])
        au = np.abs(u); vv = v*(1-.30*au**2.3*(.55+.45*t)); vv = vv*(1+.035*np.exp(-(u/.16)**2)*t*v**6+.014*np.sin(2.3*u*pi+g.uniform(0, 6))*_ss(.6, 1, v))      # rounded petal, faint point
        roll = _ss(.72-.10*t, 1.0, v); curl = math.radians(10+105*t**.7*open)*roll*(1-.35*np.exp(-(u/.35)**2)*(1-t))+math.radians(46)*t*au**3.2*_ss(.30, 1, v); ang = lean*(.30+.92*_ss(0, .72, v))-math.radians(24)*(1-.55*t)*_ss(.35, .78, v)*(1-roll)+curl
        dl = np.gradient(vv, axis=0)*L; rho = .02+.055*t+np.cumsum(np.sin(ang)*dl, 0); z = np.cumsum(np.cos(ang)*dl, 0)-.34*t**1.5
        w = np.interp(v, [0, .12, .35, .65, .85, 1], [.42, .60, .92, 1.05, 1.02, .90]); a = az+u*wrap*w+.05*np.sin(5*v+i); rho = rho*(1+u*(.30*(1-t)**3+.06))+.02*(1-t)
        P = np.stack([rho*np.cos(a), rho*np.sin(a), z*(.80 if open > .5 else 1)], -1); parts.append(surface(P*r/1.0, mat, thick=(.022 if metal else .007)*r))
    parts.append(turned([(0, .40*r), (.03*r, .38*r), (.06*r, .28*r), (.07*r, 0), (0, 0)], mat=mat))
    if sepals and not metal:
        for i in range(5):
            a = 2*pi*i/5+.3; q = np.linspace(0, 1, 30)[:, None]; s = np.linspace(-1, 1, 11)[None]; wd = .13*np.sin(pi*np.clip(q*.9+.08, 0, 1))**.8*(1-q*.4); rh = .1+1.05*q; P = np.stack([rh*math.cos(a)-s*wd*math.sin(a), rh*math.sin(a)+s*wd*math.cos(a), -.30-.10*q+.08*(s**2)*wd/.13-.18*q**3+0*s], -1); parts.append(surface(P*r, ('petal', dict(color='#1e3a1c')), thick=.012*r))
    return group(parts)
def leaf(l=2.0, w=1.0, mat=('petal', dict(color='#17351a')), curl=.35, serrate=14, seed=0):
    """rose leaf along +Y with pleated veins and a serrated edge"""
    v = np.linspace(0, 1, 120)[:, None]; u = np.linspace(-1, 1, 61)[None]; saw = (v*serrate) % 1; hw = np.sin(pi*v**.82)**.85*(1-.12*(1-saw)*(np.abs(u) > .9)); x = u*hw*w/2; ph = (v*8-np.abs(u)*1.7); z = .10*w*np.abs(u)*hw+.028*w*np.cos(2*pi*ph)*(1-np.abs(u)**6)*np.minimum(1, np.abs(u)*6)*hw-curl*l*.5*v**2; y = v*l+np.abs(u)*hw*w*.10
    return surface(np.stack([x+0*z, y+0*z, z], -1), mat, thick=.012*w)
def _acanthus(h=1.0, w=.8, out=.32, mat='marble'):
    """one acanthus leaf standing on y=0, facing +Z, tip rolled forward"""
    v = np.linspace(0, 1, 110)[:, None]; u = np.linspace(-1, 1, 71)[None]; lob = np.abs(np.sin(pi*(v*4.6+.12)))**.62; env = np.interp(v, [0, .12, .45, .75, .93, 1], [.50, .74, 1.0, .82, .42, .06]); hw = env*(.60+.40*lob)
    s = np.abs(u); fan = np.cos(2*pi*(v*4.6*1.0-s*1.25+.12)); ridge = np.exp(-(u/.10)**2); z = .075*w*fan*np.minimum(1, s*3)*(1-.25*s)+.10*w*ridge*(1-v*.6)-.10*w*s**2*np.cos(v*2.2)
    a = np.cumsum(np.radians(5+22*v+205*_ss(.68, 1.0, v)), 0)*0+np.radians(4+18*v+190*_ss(.70, 1.0, v)); dl = h*1.18/110; Y = np.cumsum(np.cos(a)*dl, 0); Z = np.cumsum(np.sin(a)*dl, 0)*out*2.2
    ny, nz = -np.sin(a), np.cos(a); return surface(np.stack([u*hw*w/2+0*z, Y+z*ny, Z+z*nz], -1), mat, thick=.035*w)
def column(h=12.0, r=1.0, flutes=20, mat='marble', capital=True, base=True, broken=False, leaves=8):
    """fluted column, upright, centred. Attic base, entasis, leafy capital with corner volutes. h = total height"""
    p = []; y0 = -h/2; hb = .95*r if base else 0; hc = 2.35*r if capital else 0; sh = h-hb-hc; e = lambda y: 1-.14*np.clip(y/sh, 0, 1)**1.7
    y = np.r_[0, .02, .05, np.linspace(.06, .94, 60), .95, .98, 1.0]*sh; pr = [(r*e(q)*(1.10-.10*_ss(0, .04*sh, q))*(1+.05*_ss(.965*sh, .99*sh, q)), y0+hb+q) for q in y]
    def fl(t, yy, q):
        c = np.abs(((t*flutes/(2*pi)) % 1)-.5)*2; s = (yy-y0-hb)/sh; k = np.minimum(_ss(.045, .075, s), 1-_ss(.915, .945, s)); lim = .82; d = np.sqrt(np.clip(1-(c/lim)**2, 0, 1))*k; return q*(1-.105*d*(20/flutes)**.8)
    shaft = lathe([(0, y0+hb)]+pr+[(0, y0+h-hc)], flutes*24, mat=mat, flute=fl, crease=34); p.append(shaft)
    if base:
        tor = lambda cy, R, q: [(R+q*math.cos(a), cy+q*math.sin(a)) for a in np.radians(np.linspace(-90, 90, 18))]
        p.append(lathe([(0, y0+.26*r)]+tor(y0+.40*r, 1.26*r, .14*r)+[(1.22*r, y0+.55*r)]+[(1.12*r+.10*r*(2*q-1)**2, y0+(.57+.14*q)*r) for q in np.linspace(0, 1, 12)]+tor(y0+.80*r, 1.13*r, .085*r)+[(1.10*r, y0+.90*r), (1.10*r, y0+.96*r), (0, y0+.96*r)], 160, mat=mat)); p.append(put(box(3.0*r, .27*r, 3.0*r, .03*r, mat), 0, y0+.135*r))
    if capital:
        yc = y0+h-hc; rt = r*e(sh); q = np.linspace(0, 1, 40); p.append(lathe([(0, yc)]+[(rt*1.10, yc-.02*r), (rt*1.16, yc+.05*r), (rt*1.10, yc+.12*r)]+[(rt*(.98+.42*x**3.2), yc+.12*r+x*(hc-.50*r)) for x in q]+[(0, yc+hc-.38*r)], 128, mat=mat))
        for tier, (n, hh, w, ri, off) in enumerate(((leaves, 1.02*r, .80*r, rt*1.0, 0), (leaves, 1.62*r, .82*r, rt*1.0, .5))):
            A = _acanthus(hh, w*1.02, .40 if tier == 0 else .44, mat)
            for i in range(n):
                o = A if i == 0 else clone(A); a = 2*pi*(i+off)/n; o.rotation_euler = (0, a, 0); o.location = (math.sin(a)*(ri-.02*r*tier), yc+.10*r, math.cos(a)*(ri-.02*r*tier)); p.append(o)
        t = np.linspace(0, 1, 150)
        for i in range(4):       # corner volutes
            a = pi/4+i*pi/2; c, s = math.sin(a), math.cos(a); th = np.maximum(t-.42, 0)/.58*4.6*pi; q = .33*r*np.exp(-.165*th); rise = np.minimum(t/.42, 1); cx = rt*1.72; cy = yc+hc-.80*r
            X = np.where(t < .42, rt*1.0+(cx-rt*1.0)*rise**2.1, cx+q*np.sin(th)); Y = np.where(t < .42, yc+.75*r+(cy+.33*r-yc-.75*r)*np.sin(rise*pi/2), cy+q*np.cos(th)); p.append(tube(np.stack([X*c, Y, X*s], 1), np.interp(t, [0, .42, 1], [.05, .10, .055])*r*1.25, mat=mat, section=None, sides=16))
            e_ = sphere(.085*r, mat); p.append(put(e_, cx*c, cy, cx*s))
        import shapely.geometry as sg
        k = 1.52*r; aa = np.linspace(-1, 1, 24); side = np.stack([aa*k*.93, -(k-.24*r*(1-aa**2))], 1); ab = sg.Polygon(np.vstack([side@np.array([[math.cos(b), math.sin(b)], [-math.sin(b), math.cos(b)]]) for b in np.arange(4)*pi/2]))
        o = solid(ab, .34*r, .07*r, 8, profile='ogee', mat=mat); p.append(put(o, 0, yc+hc-.36*r, rx=-90))
        for i in range(4): a = i*pi/2; L = _acanthus(.42*r, .46*r, .3, mat); L.rotation_euler = (0, a, 0); L.location = (math.sin(a)*1.24*r, yc+hc-.42*r, math.cos(a)*1.24*r); p.append(L)
    return group(p)
def trophy(h=10.0, mat='silver', base='black_marble', handles=True, gadroons=24, plate=True):
    """two-handled loving cup on a stepped plinth, upright and centred"""
    k = h/10; y0 = -h/2; p = []; c = [(.0, 2.15), (.62, 2.15), (.66, 2.30), (.40, 2.52), (.26, 2.80), (.24, 3.2), (.40, 3.42), (.52, 3.50), (.40, 3.60), (.34, 3.78), (.70, 4.02), (1.35, 4.42), (1.85, 5.05), (2.06, 5.80), (2.04, 6.60), (1.92, 7.40), (1.90, 8.10), (2.02, 8.75), (2.22, 9.12)]
    s = smooth_path(np.array(c[1:]), 260); prof = np.vstack([[0, 2.15], s, [2.28, 9.16], [2.28, 9.26], [2.20, 9.28], [2.10, 9.12], smooth_path([(1.96, 8.7), (1.82, 8.0), (1.86, 7.0), (1.95, 6), (1.7, 5.0), (.9, 4.4), (0, 4.2)], 80)])
    fl = lambda t, y, r: r*(1+.055*_ss(3.95, 4.3, y)*(1-_ss(5.25, 5.42, y))*(np.abs(np.cos(t*gadroons/2))**.7-.5)*(r > .5)); p.append(lathe(prof, gadroons*20, mat=mat, flute=fl if gadroons else None))
    for y, rr, q in ((5.50, 2.03, .045), (8.0, 1.90, .035), (8.12, 1.905, .02)): t = np.linspace(0, 2*pi, 160, endpoint=False); p.append(tube(np.stack([rr*np.cos(t), 0*t+y, rr*np.sin(t)], 1), q, closed=True, sides=14, mat=mat))
    if handles:
        q = smooth_path([(1.90, 7.55, 0), (2.35, 8.15, 0), (3.05, 8.20, 0), (3.42, 7.55, 0), (3.20, 6.75, 0), (2.62, 6.05, 0), (2.28, 5.30, 0), (2.42, 4.85, 0), (2.78, 4.95, 0), (2.74, 5.28, 0), (2.56, 5.26, 0)], 160); q2 = smooth_path([(2.32, 5.55, 0), (2.10, 5.25, 0), (1.92, 5.15, 0)], 40); q3 = smooth_path([(3.02, 8.22, 0), (3.35, 8.45, 0), (3.60, 8.32, 0), (3.56, 8.05, 0), (3.40, 8.10, 0)], 60)
        for sg in (1, -1): p.append(tube(q*[sg, 1, 1], np.interp(np.linspace(0, 1, 160), [0, .1, .45, .8, 1], [.17, .11, .17, .10, .075]), mat=mat)); p.append(tube(q2*[sg, 1, 1], .10, mat=mat)); p.append(tube(q3*[sg, 1, 1], np.linspace(.10, .05, 60), mat=mat))
    p.append(lathe([(0, 1.62), (1.12, 1.62), (1.12, 1.72), (.98, 1.80), (.90, 2.0), (.70, 2.14), (0, 2.16)], mat=mat)); p.append(lathe([(0, 0), (1.75, 0), (1.80, .05), (1.80, .30), (1.72, .38), (1.45, .42), (1.40, .46), (1.40, 1.46), (1.34, 1.55), (1.2, 1.62), (0, 1.62)], mat=base))
    if plate: th = np.linspace(-.62, .62, 40); y = np.array([.66, .66, 1.26, 1.26]); P = np.stack([np.stack([np.sin(th)*r_, 0*th+yy, np.cos(th)*r_], 1) for yy, r_ in ((.64, 1.405), (.66, 1.425), (1.26, 1.425), (1.28, 1.405))]); p.append(surface(P, ('brushed', dict(metal='gold' if 'gold' in str(mat) else 'steel')), crease=20))
    g = group(p); g.location = (0, y0, 0); g.scale = (k,)*3; return group([g])
def die(size=2.0, up=6, front=2, mat='resin', pip=('enamel', dict(color='#0a0a0a')), rough=.16):
    """casino die with drilled, inked pips. up / front choose the faces you see (opposite faces add to seven)"""
    s = size/2; o = box(size, size, size, rough*s, mat, 8); bm = bmesh.new(); d = .50*s
    fc = {6: ((0, 1, 0), (1, 0, 0), (0, 0, 1)), 1: ((0, -1, 0), (1, 0, 0), (0, 0, 1)), 2: ((0, 0, 1), (1, 0, 0), (0, 1, 0)), 5: ((0, 0, -1), (1, 0, 0), (0, 1, 0)), 3: ((1, 0, 0), (0, 0, 1), (0, 1, 0)), 4: ((-1, 0, 0), (0, 0, 1), (0, 1, 0))}; pat = {1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 4: [(-1, 1), (1, 1), (-1, -1), (1, -1)], 5: [(-1, 1), (1, 1), (0, 0), (-1, -1), (1, -1)], 6: [(-1, 1), (-1, 0), (-1, -1), (1, 1), (1, 0), (1, -1)]}
    for k, (n, a, b) in fc.items():
        n, a, b = map(np.array, (n, a, b)); q = .185*s*(1.45 if k == 1 else 1)
        for x, y in pat[k]: bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=q, matrix=Matrix.Translation(Vector((n*(s+q*.35)+a*x*d+b*y*d).tolist())))
    t = mesh([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], pip, 180) if not bm.verts.index_update() else None; bm.free(); o = cut(o, t)
    N = {k: np.array(v[0], float) for k, v in fc.items()}; 
    if up in (front, 7-front): raise ValueError('up and front must be neighbouring faces')
    A = np.stack([np.cross(N[up], N[front]), N[up], N[front]], 0); v = np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co', v); o.data.vertices.foreach_set('co', (v.reshape(-1, 3)@A.T).ravel()); o.data.update(); return group([o])
def key(l=10.0, mat='antique', teeth='XII', gem=None):
    """gothic key, upright, bow at the top. The bow is a rose window of lancets; the bit is cut with three wards that read XII. gem = material for a stone in the bow's centre"""
    import shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
    R = 1.62; ring = disc(R).difference(disc(R*.80)); foils = spin(disc(.40, 0, R*1.03, 60), 12).difference(disc(R*.9)); hub = disc(.46); rays = spin(strip([(0, .3), (0, R*.9)], .15, False), 6)
    arches = spin(sa.rotate(lancet(.86, .80, 0, .52, 1.0).difference(lancet(.58, .60, 0, .52, 1.0)), 30, origin=(0, 0)), 6); trefoil = spin(disc(.115, 0, R*.76, 40).difference(disc(.055, 0, R*.76, 30)), 6); bow = so.unary_union([ring, foils, hub, rays, arches, trefoil]).difference(spin(disc(.17, 0, R*1.13, 40), 12)).difference(sg.box(-.52, -9, .52, -R*.97)).buffer(.02).buffer(-.02)
    if gem: bow = bow.difference(disc(.29))
    p = [solid(bow, .36, .085, 10, mat=mat), put(solid(so.unary_union([ring.buffer(-.045), hub.buffer(-.10) if not gem else ring.buffer(-.045)]), .14, .06, 8, mat=mat), z=.33)]; q = p[0]
    p.append(put(clone(p[0]), ry=180, z=.02)); p.append(turned([(R*.865, .44), (R*.875, .53), (R*.90, .56), (R*.925, .53), (R*.935, .44)], mat=mat))
    if gem: p.append(put(jewel(.24, True, gem, 'gold'), z=.34))
    y = -R*1.07; s = [(0, y+.34), (.13, y+.33), (.20, y+.24), (.23, y+.17), (.34, y+.09), (.36, y-.02), (.24, y-.14), (.20, y-.22), (.42, y-.32), (.46, y-.42), (.42, y-.52), (.22, y-.60), (.19, y-.74), (.30, y-.84), (.32, y-.92), (.24, y-1.0), (.185, y-1.12)]; L = 6.3
    p.append(lathe([(0, y+.34)]+list(smooth_path(s[1:], 160))+[(.18, y-1.3), (.175, y-L+.75), (.25, y-L+.70), (.27, y-L+.62), (.25, y-L+.54), (.18, y-L+.50), (.18, y-L+.10), (.25, y-L+.03), (.27, y-L-.05), (.22, y-L-.18), (.11, y-L-.30), (0, y-L-.34)], 96, mat=mat, crease=40))
    w, hb = 1.65, 1.75; yb = y-L+.62+hb*.5+.12; b = sg.box(.10, -hb/2, .10+w, hb/2); X = so.unary_union([strip([(-.24, -.44), (.24, .44)], .13, False), strip([(-.24, .44), (.24, -.44)], .13, False)]); I = strip([(0, -.44), (0, .44)], .13, False)
    cuts = [sa.translate(X, .56, 0), sa.translate(I, 1.02, 0), sa.translate(I, 1.34, 0)] if teeth == 'XII' else [sa.translate(lancet(.26, 1.0, 0, -.5), .5+.42*i, 0) for i in range(3)]
    edge = [sg.box(1.0+.0, hb/2-.30, 1.22, hb), sg.box(.52, -hb, .74, -hb/2+.30), sg.box(1.30, -hb, 1.48, -hb/2+.24), sa.rotate(lancet(.30, .34, 0, 0), 90, origin=(0, 0))]; edge[3] = sa.translate(edge[3], .10+w+.001, 0); b = b.difference(so.unary_union(cuts+edge[:3]))
    p.append(put(solid(b, .19, .045, 6, profile='chamfer', mat=mat), 0, yb, 0)); p.append(put(clone(p[-1]), 0, yb, 0)); p[-1].scale = (1, 1, -1)
    g = group(p); tot = R*1.43+(-(y-L-.34)); k = l/tot; g.scale = (k,)*3; g.location = (0, l/2-R*1.43*k, 0); return group([g])
def padlock(w=5.0, mat='brass', shackle='silver', open=0.0, face='brushed_gold'):
    """twelve-sided padlock with a lancet keyhole. open = 0 shut .. 1 swung"""
    import shapely.affinity as sa
    k = w/5; b = ngon(2.5, 12, 0); esc = lancet(1.05, 1.75, 0, -.85, 1.0).union(sa.scale(lancet(1.05, .8, 0, -.85, 1.0), 1, -.7, origin=(0, -.85))); kh = disc(.22, 0, .18, 60).union(_shape([np.array([[-.10, .1], [.10, .1], [.19, -.62], [-.19, -.62]])])); p = [solid(b, .55, .20, 10, mat=mat, floor_mat=face), put(solid(b, 1.0, .2, 10, mat=mat), z=.0, ry=180)]
    p.append(turned([(2.05, .54), (2.07, .60), (2.12, .62), (2.17, .60), (2.19, .54)], mat=mat)); p.append(put(solid(esc.difference(kh), .16, .05, 8, mat=shackle), z=.54)); p.append(put(solid(kh.buffer(.02), .02, 0, mat=('glow', dict(color='#000000', strength=0))), z=.55))
    for x, y in ((0, 1.30), (0, -1.42)): p.append(put(screw(.13, 25 if y > 0 else -40, shackle), x, y, .54))
    t = np.linspace(0, pi, 90); arc = np.stack([1.42*np.cos(t), 3.35+1.42*np.sin(t), 0*t-.22], 1); sh = np.vstack([[[1.42, 1.6+(1.35 if open else 0), -.22]], arc, [[-1.42, .9, -.22]]]); o = tube(smooth_path(sh, 4*len(sh)) if False else sh, .36, mat=shackle, sides=48); g = group([o]); 
    if open: g.location = (-1.42*(1-math.cos(math.radians(38*open))), .95*open, 0); o.location = (0, 0, 0); q = group([g]); q.location = (0, 0, 0); g.rotation_euler = (0, math.radians(-38*open), 0)
    else: q = g
    for x in (1.42, -1.42): L = lathe([(.37, -.12), (.52, -.12), (.56, -.02), (.52, .08), (.40, .10)], 96, mat=mat); p.append(put(L, x, 2.52, -.22))
    g = group(p+[q]); g.scale = (k,)*3; g.location = (0, -.9*k, 0); return group([g])
def m_twill(t, color='#0c0c0e', scale=1.0):
    q = t.q('object'); s = t.n('SeparateXYZ', q); f = 95*scale; h = t.math('ABSOLUTE', t.math('SINE', t.math('MULTIPLY', t.math('ADD', s.outputs[0], t.math('MULTIPLY', s.outputs[1], .5)), f))); th = t.math('ABSOLUTE', t.math('SINE', t.math('MULTIPLY', s.outputs[1], f*1.9))); hh = t.math('MULTIPLY', h, t.math('ADD', .7, t.math('MULTIPLY', th, .3)))
    c = _hex(color); t.P(Base_Color=t.mix(hh, tuple(.35*v for v in c), tuple(min(1, 1.25*v+.003) for v in c)), Roughness=.8, Sheen_Weight=.35, Sheen_Roughness=.4, Specular_IOR_Level=.25, Normal=t.bump(hh, .006/scale))
MATERIALS['twill'] = (m_twill, {}); MATERIALS['canvas'] = (m_twill, dict(color='#cfc4a8', scale=.6))
def zipper(l=10.0, open=.35, mat='silver', tape='#0c0c0e', puller='lancet', tooth=.26, spread=1.0):
    """heavy metal zipper, upright, opened from the top by `open` (0..1), with a lancet puller. Tapes splay apart above the slider"""
    import shapely.geometry as sg, shapely.affinity as sa
    p = []; ys = l/2-open*l; n = int(l/tooth); X = lambda y: spread*1.15*(lambda q: np.sqrt(q*q+1.0)-1.0+.10*q*q/max(l*open, .5))(np.maximum(0, y-ys-.25))*(1 if open else 0); w = 1.15
    ts = _shape([np.array([(-.20, -.075), (.16, -.075), (.24, -.115), (.38, -.115), (.44, -.05), (.44, .05), (.38, .115), (.24, .115), (.16, .075), (-.20, .075)])]); T = solid(ts, .30, .045, 6, mat=mat); me = T.data; bpy.data.objects.remove(T)
    for sd in (-1, 1):
        y = np.linspace(-l/2, l/2, 160); x = sd*(X(y)+.10); dx = np.gradient(x, y); nn = np.stack([np.ones_like(y), -dx], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True); u = np.linspace(0, 1, 14); z = -.02+0*y
        P = np.stack([np.stack([x+sd*q*w*nn[:, 0], y+sd*q*w*nn[:, 1], z-.05*np.sin(q*3)*(np.abs(X(y))*.6)], 1) for q in u], 1); P = P if sd > 0 else P[:, ::-1]; p.append(surface(P, ('twill', dict(color=tape)), thick=.05)); C = np.stack([x, y, z+.0], 1); p.append(tube(C, .085, mat=('twill', dict(color=tape)), sides=14))
        yq = np.linspace(-l/2, l/2, 4000); sq = np.r_[0, np.cumsum(np.hypot(np.diff(yq), np.diff(X(yq))))]
        for i in range(int(sq[-1]/tooth)):
            yy = float(np.interp((i+(.5 if sd > 0 else 0)+.25)*tooth, sq, yq))
            if abs(yy) > l/2-.05: continue
            xx = sd*(X(yy)+.10); sl = math.atan((X(yy+.01)-X(yy-.01))/.02); o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o); a = (pi if sd > 0 else 0)-sd*sl; o.matrix_world = _mat4(np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1.]]), np.array([xx, yy, -.15])); p.append(o)
    body = _shape([smooth_path(np.array([(-.26, -.62), (.26, -.62), (.44, -.45), (.50, .10), (.72, .50), (.60, .74), (.20, .70), (0, .56), (-.20, .70), (-.60, .74), (-.72, .50), (-.50, .10), (-.44, -.45)]), 200, True)]); s = [put(solid(body, .16, .06, 8, mat=mat), z=.22), put(solid(body, .16, .06, 8, mat=mat), z=-.22, ry=180), put(box(.22, .5, .4, .04, mat), 0, .42, 0)]
    s.append(put(solid(strip([(0, -.40), (0, .36)], .20), .10, .04, 6, mat=mat), z=.62)); s += [put(box(.20, .16, .36, .05, mat), 0, y, .50) for y in (-.40, .36)]
    if puller:
        pl = sa.scale(lancet(.86, 2.55, 0, 0, 1.35), 1, -1, origin=(0, 0)).union(disc(.43, 0, 0)); hole = strip([(0, .10), (0, -.12)], .34); win = sa.scale(lancet(.40, 1.50, 0, .52, 1.4), 1, -1, origin=(0, 0)); s.append(put(solid(pl.difference(hole).difference(win), .17, .06, 8, mat=mat), 0, -.36, .44, rx=2)); s.append(put(solid(win.buffer(.02), .06, .02, mat=('enamel', dict(color='#0a0a0b'))), 0, -.36, .47, rx=2))
    p.append(put(group(s), 0, ys, 0)); return group(p)
def buckle(w=5.0, h=6.0, mat='antique', leather='leather', strap=True, l=14.0):
    """belt buckle with a chiselled frame pointed at both ends like two lancets back to back, centre bar, prong and a stitched leather strap running left to right"""
    import shapely.geometry as sg, shapely.affinity as sa
    p = []; fr = sa.translate(sa.rotate(lancet(h*1.10, w*1.32, 0, 0, .86), -90, origin=(0, 0)), -w*.62, 0); fr = fr.union(sa.scale(fr, -1, 1, origin=(0, 0))); fr = fr.intersection(sg.box(-w, -h, w, h)); inner = fr.buffer(-.92, join_style='mitre'); p.append(put(solid(fr.difference(inner), .75, None, profile='chisel', slope=.75, mat=mat), z=.10)); sh = h*.52
    bar = tube([(-w*.02-.4, -h*.46, .32), (-w*.02-.4, h*.46, .32)], .17, mat=mat); p.append(bar); xb = -w*.02-.4; q = smooth_path([(xb-.1, 0, .34), (xb+.15, 0, .74), (xb+.8, 0, .86), (w*.70-.95, 0, .96), (w*.70-.30, 0, .98), (w*.70-.02, 0, .84)], 80); p.append(tube(q, np.interp(np.linspace(0, 1, 80), [0, .1, .85, 1], [.20, .24, .17, .13]), mat=mat)); p.append(tube(np.stack([xb+.30*np.cos(np.linspace(0, 2*pi, 60)), 0*np.linspace(0, 1, 60), .32+.30*np.sin(np.linspace(0, 2*pi, 60))], 1), .5, section=np.array([[.12, .5], [-.12, .5], [-.12, -.5], [.12, -.5]]), mat=mat))
    if strap:
        import shapely.ops as so
        tip = so.unary_union([sg.box(-l/2, -sh/2, l/2-1.3, sh/2), sa.translate(sa.rotate(lancet(sh, sh*.80, 0, 0, .8), -90, origin=(0, 0)), l/2-1.4, 0)]); holes = [disc(.13, x, 0, 40) for x in np.arange(w*.70+.75, l/2-1.2, .95)]; o = solid(tip.difference(so.unary_union(holes)), .30, .11, 8, mat=leather); y = o.data.vertices; v = np.empty(len(y)*3); y.foreach_get('co', v); v = v.reshape(-1, 3); p.append(put(o, z=-.12))
        line = tip.buffer(-.27).exterior; n = int(line.length/.30)
        for i in range(n):
            a = np.array(line.interpolate((i+.18)*line.length/n).coords[0]); b = np.array(line.interpolate((i+.82)*line.length/n).coords[0]); m = (a+b)/2; p.append(tube([(*a, .155), (*(a*.7+m*.3), .20), (*m, .215), (*(b*.7+m*.3), .20), (*b, .155)], .045, sides=8, mat=('resin', dict(color='#d8cfb8', rough=.6))))
        kx = -w*.70-1.0; ky = sh/2+.16; p.append(put(solid(sg.box(-.34, -ky, .34, ky), .16, .07, 8, mat=leather), kx, 0, .28))
    return group(p)

# =====================================================================================================
#  CAMERA, LIGHTS, MAIN  (all light positions are in camera space, in units of the framed radius R)
# =====================================================================================================
CAMS = dict(front=dict(), hero=dict(az=-24, el=16), low=dict(az=-14, el=-12, lens=60), top=dict(el=62), side=dict(az=-55, el=8), lay=dict(az=-8, el=-26))
# name: (position, (width, height), radiance, tint, falloff)   falloff 0 = flat panel, 1 = strong centre
def _P(pos, size, L, col='#ffffff', fall=.5): return dict(pos=pos, size=size, L=L, color=col, fall=fall)
RIGS = dict(
    product=dict(lights=dict(key=_P((-2.6, 2.7, 2.2), (4.0, 3.8), 6.5, '#fffaf2', .9), left=_P((-3.4, .5, 1.25), (3.3, 5.0), 3.4, '#f6f9ff', .95), top=_P((.7, 3.7, .5), (5.0, 2.0), 4.4, '#ffffff', .8),
        right=_P((3.2, -.5, 1.4), (2.4, 4.4), .62, '#d3dfff', 1.0), rim=_P((3.5, .7, -1.1), (.7, 5.0), 7.0, '#eef3ff', .3), low=_P((.6, -3.4, 1.3), (4.4, 1.3), .8, '#ffe4c4', .9),
        backl=_P((-2.6, 1.6, -3.2), (3.0, 4.4), 2.6, '#f4f7ff', .8), backr=_P((2.3, -1.2, -3.4), (2.2, 3.6), 1.0, '#ffeedd', .8)), front=1.7, world=(.22, .05)),
    rim=dict(lights=dict(left=_P((-3.3, .7, 1.2), (3.2, 5.2), 5.5, '#eaf1ff', 1.05), right=_P((3.3, .2, 1.2), (3.2, 5.0), 4.5, '#ffe9cc', 1.05), top=_P((0, 3.7, -.1), (5.0, 1.8), 6.0, '#ffffff', .9), backl=_P((-2.4, 1.6, -3.2), (3.0, 4.4), 5.0, '#eaf1ff', .8), backr=_P((2.4, -.8, -3.2), (2.6, 4.0), 4.0, '#fff0dc', .8)), front=.20, world=(.03, .006)),
    noir=dict(lights=dict(key=_P((-2.7, 2.5, 2.0), (3.0, 3.0), 7.5, '#ffffff', 1.05), left=_P((-3.3, .3, 1.35), (2.9, 4.6), 2.8, '#f2f5ff', 1.1), rim=_P((3.5, .2, -1.0), (.5, 4.8), 5.0, '#dfe9ff', .3), backl=_P((-2.4, 2.0, -3.2), (1.6, 3.6), 2.0, '#f4f7ff', .9)), front=.42, world=(.02, .003)),
    noon=dict(lights=dict(key=_P((-2.4, 2.9, 2.3), (2.9, 2.9), 13, '#ffe3b0', .95), left=_P((-3.5, .5, 1.0), (2.6, 4.8), 3.2, '#fff0d4', .95), sky=_P((.9, 3.7, .2), (4.8, 2.0), 2.2, '#cfe2ff', .8), right=_P((3.2, -.3, 1.3), (2.2, 4.4), .7, '#a9c4f2', 1.0), bounce=_P((.8, -3.3, 1.3), (4.4, 1.4), 1.3, '#ffc987', .9), rim=_P((3.5, .6, -.9), (.6, 5.0), 5.0, '#ffe6c4', .3), backl=_P((-2.6, 1.6, -3.2), (3.0, 4.4), 2.4, '#dce9ff', .8)), front=.95, world=(.16, .03),
        sun=dict(dir=(-1.0, 1.25, 1.05), L=4.2, color='#fff0d6', angle=.6), shaft=dict(L=22)))
def _rig(spec):
    import copy
    if isinstance(spec, str): spec = dict(preset=spec)
    r = copy.deepcopy(RIGS[spec.get('preset', 'product')])
    for k, v in spec.items():
        if k == 'preset': continue
        if k in ('front', 'world', 'sun', 'shaft', 'flags', 'streak'): r[k] = v
        elif k == 'strength':
            for q in r['lights'].values(): q['L'] *= v
            r['front'] *= v; r['world'] = tuple(v*x for x in r['world'])
            if r.get('sun'): r['sun']['L'] *= v
        elif isinstance(v, str): r['lights'].get(k, {}).update(color=v)
        elif v is None or v == 0: r['lights'].pop(k, None)
        elif isinstance(v, (int, float)): r['lights'][k]['L'] *= v
        else: r['lights'].setdefault(k, _P((0, 3, 1), (1, 1), 3)).update(v)
    return r
def _basis(az, el, roll):
    a, e, r = (math.radians(v) for v in (az, el, roll))
    z = np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)]); x = np.array([math.cos(a), 0, -math.sin(a)]); y = np.cross(z, x)
    return np.stack([x*math.cos(r)+y*math.sin(r), y*math.cos(r)-x*math.sin(r), z], 1)     # columns: right, up, towards camera
def _mat4(B, p): M = np.eye(4); M[:3, :3] = B; M[:3, 3] = p; return Matrix(M.tolist())
def _light_nodes(L):
    if not L.node_tree: L.use_nodes = True
    t = L.node_tree; e = [n for n in t.nodes if n.type == 'EMISSION'][0]; return t, e
def _panel(name, B, C, R, spec, front=False, streak=None, base=1.0):
    L = bpy.data.lights.new(name, 'AREA'); L.shape = 'RECTANGLE'; L.normalize = False; L.energy = 1.0; L.color = _hex(spec['color'])
    p = np.array(spec['pos'], float)*R; o = bpy.data.objects.new(name, L); bpy.context.scene.collection.objects.link(o); L.size, L.size_y = spec['size'][0]*R, spec['size'][1]*R
    z = p/np.linalg.norm(p); up = np.array([0, 1., 0]) if abs(z[1]) < .93 else np.array([0, 0, -1.]); x = np.cross(up, z); x /= np.linalg.norm(x); y = np.cross(z, x)
    o.matrix_world = _mat4(B@np.stack([x, y, z], 1), C+B@p); o.visible_camera = False
    t, e = _light_nodes(L); g = t.nodes.new('ShaderNodeNewGeometry'); s = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(g.outputs['Parametric'], s.inputs[0])
    def m(op, a, b=0.0, c=0.0):
        n = t.nodes.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b, c)):
            if hasattr(v, 'is_output'): t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[0]
    u, v = s.outputs[0], s.outputs[1]
    if front:       # the card behind the camera, what every flat face mirrors: diagonal fade with crisp-edged streaks
        d = m('ADD', m('MULTIPLY', u, -.80), m('MULTIPLY', v, .60)); d = m('ADD', d, .40)        # ~0 (bottom right) .. 1 (top left) after orientation
        def ss(a, b, x): n = t.nodes.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; t.links.new(x, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b; return n.outputs[0]
        val = m('ADD', .07*base, m('MULTIPLY', m('POWER', m('MAXIMUM', d, 0.0), 1.5), 1.25*base))
        for a, b, amt in (streak if streak is not None else ((.60, .72, 1.9), (.36, .40, 1.3), (.16, .175, .6))): val = m('ADD', val, m('MULTIPLY', m('MULTIPLY', ss(a-.012, a+.012, d), m('SUBTRACT', 1.0, ss(b-.03, b+.05, d))), amt))
    else:
        du, dv = m('SUBTRACT', u, .5), m('SUBTRACT', v, .5); r2 = m('ADD', m('MULTIPLY', du, du), m('MULTIPLY', dv, dv)); val = m('SUBTRACT', 1.0+spec['fall']*.3, m('MULTIPLY', r2, 4.6*spec['fall']))
        val = m('MAXIMUM', val, .06)
    t.links.new(m('MULTIPLY', val, float(spec['L'])), e.inputs['Strength']); return o
def _world(B, lo_hi):
    w = bpy.data.worlds.new('studio'); bpy.context.scene.world = w
    if not w.node_tree: w.use_nodes = True
    t = w.node_tree; bg = [n for n in t.nodes if n.type == 'BACKGROUND'][0]; g = t.nodes.new('ShaderNodeTexCoord'); d = t.nodes.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'
    t.links.new(g.outputs['Generated'], d.inputs[0]); d.inputs[1].default_value = tuple(float(v) for v in B@(np.array([-.35, .85, .4])/1.0)); r = t.nodes.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'
    t.links.new(d.outputs['Value'], r.inputs[0]); r.inputs[1].default_value = -.25; r.inputs[2].default_value = .9; r.inputs[3].default_value = lo_hi[1]; r.inputs[4].default_value = lo_hi[0]; t.links.new(r.outputs[0], bg.inputs['Strength']); bg.inputs[0].default_value = (.93, .96, 1, 1)
def _verts():
    dg = bpy.context.evaluated_depsgraph_get(); out = []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.get('noframe'): continue
        me = o.evaluated_get(dg).data; v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); M = np.array(o.matrix_world)
        if len(v) > 40000: v = v[::len(v)//20000]
        out.append(v@M[:3, :3].T+M[:3, 3])
    return np.vstack(out)
def _run(job, out):
    global bpy, bmesh, Vector, Matrix
    t0 = time.time()
    import bpy as b_, bmesh as m_; from mathutils import Vector as V_, Matrix as M_
    bpy, bmesh, Vector, Matrix = b_, m_, V_, M_
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'
    if isinstance(job['scene'], str):
        import textwrap; ns = dict(globals()); ns.update(job['args']); exec(compile(textwrap.dedent(job['scene']), 'scene', 'exec'), ns)
    else: _unpack_fn(job['scene'])(**job['args'])
    bpy.context.view_layer.update(); V = _verts(); C0 = (V.min(0)+V.max(0))/2; R0 = float(np.percentile(np.linalg.norm(V-C0, axis=1), 99.5))
    # ---- camera: fitted to what you built
    cam = job['cam']; cam = dict(CAMS[cam]) if isinstance(cam, str) else {**CAMS.get(cam.get('preset', 'front'), {}), **cam}; w, h = job['w'], job['h']
    B = _basis(cam.get('az', 0), cam.get('el', 0), cam.get('roll', 0)); lens = cam.get('lens', 135); f = lens/36.0; asp = h/w; fit = job['fit']
    q = V@B; c = (q.min(0)+q.max(0))/2; D = 9*R0
    for _ in range(40):
        p = q-c; dz = np.maximum(D-p[:, 2], .02*R0); u = f*p[:, 0]/dz; v = f*p[:, 1]/dz; su, sv = np.ptp(u), np.ptp(v)
        c[0] += (u.max()+u.min())/2*D/f; c[1] += (v.max()+v.min())/2*D/f; D *= max(su/fit, sv/(fit*asp))
    D /= cam.get('zoom', 1); fw = D/f; R = .5*max(np.ptp(q[:, 0]), np.ptp(q[:, 1])); c[0] -= cam.get('dx', 0)*fw; c[1] -= cam.get('dy', 0)*fw*asp; C = B@c
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); s.collection.objects.link(co); s.camera = co; cd.sensor_width = 36; cd.sensor_fit = 'HORIZONTAL'; cd.lens = lens; cd.clip_start = D*.001; cd.clip_end = D*100; co.matrix_world = _mat4(B, C+B@np.array([0, 0, D]))
    if cam.get('fstop'): cd.dof.use_dof = True; cd.dof.focus_distance = D-cam.get('focus', 0)*R; cd.dof.aperture_fstop = cam['fstop']*.02*R
    for sock, k, how in _REL: sock.default_value = k*R if how == 'mul' else k/R
    # ---- lights
    rig = _rig(job['lights']); _world(B, rig['world'])
    for n, sp in rig['lights'].items(): _panel(n, B, C, R, sp)
    if rig['front']: _panel('front', B, C, R, dict(pos=(0, 0, D*1.03/R), size=(4.4*max(1, fw/2/R), 4.4*max(1, fw*asp/2/R)), L=rig['front'], color='#ffffff'), front=True, streak=rig.get('streak'))
    if rig.get('sun'):
        sn = rig['sun']; L = bpy.data.lights.new('sun', 'SUN'); L.energy = sn['L']; L.angle = math.radians(sn.get('angle', .6)); L.color = _hex(sn.get('color', '#ffffff')); o = bpy.data.objects.new('sun', L); s.collection.objects.link(o); z = B@(np.array(sn['dir'], float)/np.linalg.norm(sn['dir'])); o.rotation_euler = Vector(z).to_track_quat('Z', 'Y').to_euler()
    if rig.get('shaft'):
        sh = {**dict(angle=24, width=.22, pos=0.0, L=60.0, color='#ffe2a8', dir=(-.8, 1.1, 1.6), soft=.12), **(rig['shaft'] if isinstance(rig['shaft'], dict) else {})}
        w_ = sh['width']*.16; c_ = .56-sh['pos']*.30       # the same line of sun as polished metal sees it
        _panel('sunline', B, C, R, dict(pos=(0, 0, D*1.02/R), size=(4.4*max(1, fw/2/R), 4.4*max(1, fw*asp/2/R)), L=sh['L']*.30, color=sh['color']), front=True, streak=((c_-w_, c_+w_, 1.0),), base=0.0)
        dist = 9*R; L = bpy.data.lights.new('shaft', 'SPOT'); L.shadow_soft_size = .02*R; L.spot_size = math.radians(40); L.spot_blend = 0; L.color = _hex(sh['color']); L.energy = sh['L']*dist**2*.55*pi; o = bpy.data.objects.new('shaft', L); s.collection.objects.link(o)
        z = B@(np.array(sh['dir'], float)/np.linalg.norm(sh['dir'])); y = B[:, 1]-z*(B[:, 1]@z); y /= np.linalg.norm(y); x = np.cross(y, z); o.matrix_world = _mat4(np.stack([x, y, z], 1), C+z*dist)
        t, e = _light_nodes(L); g = t.nodes.new('ShaderNodeTexCoord'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(g.outputs['Normal'], sx.inputs[0])
        def m(op, a, b=0.0):
            n = t.nodes.new('ShaderNodeMath'); n.operation = op
            for i, v in enumerate((a, b)):
                if hasattr(v, 'is_output'): t.links.new(v, n.inputs[i])
                else: n.inputs[i].default_value = v
            return n.outputs[0]
        a = math.radians(sh['angle']); px, py = m('DIVIDE', sx.outputs[0], sx.outputs[2]), m('DIVIDE', sx.outputs[1], sx.outputs[2]); d = m('ABSOLUTE', m('SUBTRACT', m('SUBTRACT', m('MULTIPLY', px, -math.cos(a)), m('MULTIPLY', py, -math.sin(a))), sh['pos']*R/dist)); hw = sh['width']*R/dist/2
        n = t.nodes.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; t.links.new(d, n.inputs[0]); n.inputs[1].default_value = hw*(1-sh['soft']); n.inputs[2].default_value = hw*(1+sh['soft']); n.inputs[3].default_value = 1; n.inputs[4].default_value = 0; t.links.new(n.outputs[0], e.inputs['Strength'])
    for fl in rig.get('flags', []):      # black cards: dict(pos=, size=) only seen in reflections
        p = np.array(fl['pos'], float)*R; z = p/np.linalg.norm(p); up = np.array([0, 1., 0]) if abs(z[1]) < .93 else np.array([0, 0, -1.]); x = np.cross(up, z); x /= np.linalg.norm(x); y = np.cross(z, x); a, b = fl['size'][0]*R/2, fl['size'][1]*R/2
        o = mesh([[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]], [[0, 1, 2, 3]], mat('glow', color='#000000', strength=0), None); o.matrix_world = _mat4(B@np.stack([x, y, z], 1), C+B@p); o.visible_camera = o.visible_shadow = o.visible_diffuse = False; o['noframe'] = 1
    fl = job['floor']
    if fl:
        k = 60*R0; lo = V.min(0)
        P = [[-k, lo[1], -k], [-k, lo[1], k], [k, lo[1], k], [k, lo[1], -k]] if fl == 'floor' else [[-k, -k, lo[2]], [k, -k, lo[2]], [k, k, lo[2]], [-k, k, lo[2]]]
        o = mesh(P, [[0, 1, 2, 3]], mat('matte'), None); o.is_shadow_catcher = True; o.visible_glossy = False
    # ---- cycles
    c = s.cycles; c.device = 'CPU'; c.samples = job['samples']; c.use_adaptive_sampling = True; c.adaptive_threshold = .028; c.adaptive_min_samples = min(16, job['samples']); c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'ACCURATE'
    c.max_bounces = 10; c.diffuse_bounces = 2; c.glossy_bounces = 5; c.transmission_bounces = 10; c.transparent_max_bounces = 8; c.sample_clamp_indirect = 6; c.caustics_reflective = False; c.caustics_refractive = False; c.use_light_tree = False; c.blur_glossy = .4; c.filter_width = 1.35
    c.film_transparent_glass = bool(job['clear_glass']); c.film_transparent_roughness = .1; s.render.film_transparent = bool(job['transparent']); s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100; s.render.threads_mode = 'AUTO'
    s.view_settings.view_transform = 'Raw'; s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'; s.render.image_settings.exr_codec = 'NONE'
    s.render.filepath = out+'.exr'; t1 = time.time(); bpy.ops.render.render(write_still=True); t2 = time.time()
    im = bpy.data.images.load(out+'.exr'); a = np.empty(w*h*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1]; os.remove(out+'.exr')
    if fl:      # drop the last breath of ambient shadow and let it die before the frame edge
        a = a.copy(); al = a[..., 3]; k = np.clip((al-.045)/.955, 0, 1); yy, xx = np.mgrid[0:h, 0:w]; e = np.minimum(np.minimum(xx, w-1-xx)/w, np.minimum(yy, h-1-yy)/h); f = _ss(0, (1-fit)*.45, e); k = np.where(al > .97, k, k*f); a *= (k/np.maximum(al, 1e-5))[..., None]
    np.save(out, np.clip(a, 0, 6e4).astype(np.float16)); print(f'build {t1-t0:.1f}s render {t2-t1:.1f}s cpu {time.process_time():.0f}s verts {len(V)} R {R:.2f} D {D:.2f}')
if __name__ == '__main__' and len(sys.argv) == 3:
    with open(sys.argv[1], 'rb') as f: _job = pickle.load(f)
    _run(_job, sys.argv[2])
