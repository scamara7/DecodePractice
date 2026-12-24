"""shared studio for pendant.py and hardware.py. 1 unit = 1 mm. X right, Y away, Z up (things lie on the table)."""
import sys, os, math, time, numpy as np
ROOT = (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()); sys.path.insert(0, ROOT)
W = ROOT+'/world'; TMP = W+'/tmp_silver'
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
import atelier.three as T
T.bpy, T.bmesh, T.Vector, T.Matrix = bpy, bmesh, Vector, Matrix
import cv2, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
pi = math.pi
def hexl(c): return T._hex(c)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); T._REL.clear()
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.gravity = (0, 0, -9.81); return s
SYM = None
def symbol():
    """the TWELVE outline in its own units, Y up, pivot at (0,132.8), nothing altered"""
    global SYM
    if SYM is None:
        import json; m = json.load(open(ROOT+'/brand/logo/marks.json'))['symbol']; SYM = T.outline_svg(m['d'], 'evenodd')
    return SYM
def symbol_at(h, small=False):
    import json; m = json.load(open(ROOT+'/brand/logo/marks.json'))['symbol-small' if small else 'symbol']; g = T.outline_svg(m['d'], 'evenodd'); return T._fit(g, h, True)

# ------------------------------------------------------------------ worn-metal maps (tile = 40 mm)
TILE = 40.0
def _norm(a): a = a-a.mean(); return a/(a.std()+1e-9)
def _wblur(a, sx, sy):
    k = np.fft.rfft2(a); fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.rfftfreq(a.shape[1])[None]
    return np.fft.irfft2(k*np.exp(-2*pi*pi*((fx*sx)**2+(fy*sy)**2)), a.shape)
def metal_maps(n=3072):
    """brush: streaks along Y. scratch: hairlines and dings in every direction. smudge: slow roughness changes"""
    f = TMP+'/maps.npz'
    if os.path.exists(f): return {k: v for k, v in np.load(f).items()}
    r = np.random.default_rng(12); px = n/TILE
    br = sum(a*_norm(_wblur(r.standard_normal((n, n)), sx*px, L*px)) for a, sx, L in ((1, .012, 1.6), (.8, .03, 3.2), (.6, .08, 5.0), (.35, .35, 7.0)))
    br = _norm(br)
    sc = np.zeros((n, n), np.float32)
    def line(x, y, a, L, w, d, bend):
        t = np.linspace(-.5, .5, 14); q = a+bend*t; X = x+np.cumsum(np.cos(q))*L/14*px; Y = y+np.cumsum(np.sin(q))*L/14*px
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                p = np.stack([X+ox, Y+oy], 1)
                if p.max(0).min() < 0 or p.min() > n: continue
                m = np.zeros((n, n), np.uint8) if False else None
                cv2.polylines(sc, [np.round(p*16).astype(np.int32)], False, float(d), w, cv2.LINE_AA, 4)
    for i in range(1500): line(r.uniform(0, n), r.uniform(0, n), r.uniform(0, pi), r.lognormal(.3, .8), 1, -r.uniform(.15, .7), r.normal(0, .25))
    for i in range(70): line(r.uniform(0, n), r.uniform(0, n), r.uniform(0, pi), r.uniform(1.5, 7), 2, -r.uniform(.7, 1.3), r.normal(0, .15))
    for i in range(160):
        cv2.circle(sc, (int(r.uniform(4, n-4)), int(r.uniform(4, n-4))), int(r.uniform(1, 5)), -r.uniform(.5, 1.4), -1, cv2.LINE_AA)
    sc = _wblur(sc, .7, .7)
    sm = _norm(sum(_norm(_wblur(r.standard_normal((n, n)), s*px, s*px*1.3))*a for s, a in ((3, 1), (1, .5), (.25, .3), (.05, .25))))
    d = dict(brush=br.astype(np.float16), scratch=sc.astype(np.float16), smudge=sm.astype(np.float16)); np.savez(f, **d); return d
_IM = {}
def image(name, a, color=False):
    if name in _IM: return _IM[name]
    a = np.asarray(a, np.float32)
    if a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    if a.shape[2] == 3: a = np.dstack([a, np.ones(a.shape[:2], np.float32)])
    h, w = a.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True, is_data=not color); im.colorspace_settings.name = 'Non-Color' if not color else 'Linear Rec.709'
    im.pixels.foreach_set(a[::-1].ravel()); im.update(); im.pack(); _IM[name] = im; return im

SILVER = (.94, .925, .895)
def silver(name='ag', angle=0., brush=1.0, rough=.24, aniso=.6, scratch=1.0, wave=0.0, oxide=1.0, reach=1.6, wall=None, edge=.06, color=SILVER, grain=0.0, off=(0, 0), blast=0.0, tarnish=.12, coords='Object', local=True, circular=False):
    """sterling. brush = satin strokes along Y turned by angle. grain = sand-cast skin. wall=(z0,z1): sides blacken towards z0. Everything in mm"""
    t = T._NT(name); mp = metal_maps(); pos = t.n('TexCoord').outputs[coords]
    q = t.n('VectorRotate', pos, _p={'rotation_type': 'Z_AXIS'}, Angle=math.radians(-angle)).outputs[0]
    def tex(k, scale=1.0, o=(0, 0), vec=None):
        v = t.vm('ADD', t.vm('MULTIPLY', q if vec is None else vec, (scale/TILE, scale/TILE, 0)), (.5+o[0]+off[0], .5+o[1]+off[1], 0))
        x = t.n('TexImage', v, _p={'image': image(k, mp[k]), 'interpolation': 'Linear', 'extension': 'REPEAT'}); return x.outputs[0]
    if circular:
        s3 = t.n('SeparateXYZ', pos); rad = t.vm('LENGTH', t.n('CombineXYZ', s3.outputs[0], s3.outputs[1], 0.0).outputs[0], out=1); an = t.math('ARCTAN2', s3.outputs[1], s3.outputs[0])
        br = tex('brush', vec=t.n('CombineXYZ', rad, t.math('MULTIPLY', an, 40/(2*pi)), 0.0).outputs[0])
    else: br = tex('brush')
    sc = tex('scratch', .97, (.31, .17)); sm = tex('smudge', .8, (.1, .6))
    nrm = t.n('Bevel', _p={'samples': 4}, Radius=edge).outputs[0]
    def bump(h, d, nn): return t.n('Bump', Height=h, Strength=1.0, Distance=d, Normal=nn).outputs[0]
    if wave: nrm = bump(t.n('TexNoise', pos, Scale=.16, Detail=1).outputs[0], wave, nrm)
    if grain: nrm = bump(t.n('TexNoise', pos, Scale=3.2, Detail=4, Roughness=.62).outputs[0], grain, nrm)
    if blast: nrm = bump(t.n('TexNoise', pos, Scale=9, Detail=2).outputs[0], blast, nrm)
    if brush: nrm = bump(br, .0011*brush, nrm)
    if scratch: nrm = bump(sc, .010*scratch, nrm)
    r = t.math('ADD', rough, t.math('MULTIPLY', sm, rough*.16)); r = t.math('ADD', r, t.math('MULTIPLY', br, .02*min(brush, 1)))
    f = 1.0; col = color
    if oxide:
        a = t.n('AmbientOcclusion', _p={'samples': 6, 'only_local': local}, Distance=reach).outputs['AO']
        g = t.math('ADD', a, t.math('MULTIPLY', sm, .045)); m = t.map(g, .46-.10*(1-oxide), .86); m.node.interpolation_type = 'SMOOTHSTEP'; f = m
        if wall:
            z = t.n('SeparateXYZ', pos).outputs[2]; nz = t.n('SeparateXYZ', t.n('NewGeometry').outputs['True Normal']).outputs[2]
            w = t.map(t.math('ADD', z, t.math('MULTIPLY', sm, .22)), wall[0], wall[1]); w.node.interpolation_type = 'SMOOTHSTEP'
            side = t.map(t.math('ABSOLUTE', nz), .3, .8); f = t.math('MULTIPLY', f, t.math('MAXIMUM', w, side))
        f = t.math('MAXIMUM', t.math('MULTIPLY', f, 1.0), 1-oxide)
        col = t.mix(f, (.018, .016, .016), color); r = t.fmix(f, .5, r)
    if tarnish: col = t.mix(t.math('MULTIPLY', t.map(sm, -.2, 2.2), tarnish), col, (.55, .42, .30), 'MULTIPLY')
    a = math.radians(angle+90)
    tan = t.n('CombineXYZ', math.cos(a), math.sin(a), 0.0).outputs[0]
    t.P(Base_Color=col, Metallic=t.fmix(f, .3, 1.0) if oxide else 1.0, Roughness=r, Normal=nrm, Anisotropic=aniso if brush else 0.0)
    if brush and aniso and not circular: t.P(Tangent=t.n('VectorTransform', tan, _p={'vector_type': 'VECTOR', 'convert_from': 'OBJECT', 'convert_to': 'WORLD'}).outputs[0])
    t.lite(Base_Color=tuple(.8*v for v in color), Metallic=1.0, Roughness=max(rough, .12)); return t.m

# ------------------------------------------------------------------ light: a painted room (equirect, linear) and one sun
def env_dirs(h=512):
    v, u = np.mgrid[0:h, 0:2*h]; el = pi/2-(v+.5)/h*pi; az = (u+.5)/(2*h)*2*pi-pi      # blender: centre of map = +X? handled below
    x = np.cos(el)*np.cos(az); y = np.cos(el)*np.sin(az); z = np.sin(el); return x, y, z
def set_env(rgb, strength=1.0):
    """rgb painted over the directions returned by env_dirs()"""
    s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; n = w.node_tree.nodes; n.clear(); l = w.node_tree.links
    # Blender equirect: u = -atan2(y,x)/2pi+.5  -> flip horizontally
    im = image('env', rgb[:, ::-1], True); g = n.new('ShaderNodeTexCoord'); e = n.new('ShaderNodeTexEnvironment'); e.image = im; b = n.new('ShaderNodeBackground'); o = n.new('ShaderNodeOutputWorld')
    l.new(g.outputs['Generated'], e.inputs[0]); l.new(e.outputs[0], b.inputs[0]); b.inputs[1].default_value = strength; l.new(b.outputs[0], o.inputs[0])
    w.cycles.sampling_method = 'MANUAL'; w.cycles.sample_map_resolution = 1024; return w
def sun(d, L, angle=.6, color='#fff1dc'):
    li = bpy.data.lights.new('sun', 'SUN'); li.energy = L; li.angle = math.radians(angle); li.color = hexl(color); o = bpy.data.objects.new('sun', li); bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler(); return o
def camera(target, dist, tilt, az=0., lens=100, field=70., fstop=16., focus=None, w=1600, h=2000):
    """looks down at target; tilt = degrees away from straight down, field = width in mm seen at the target"""
    s = bpy.context.scene; cd = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cd); s.collection.objects.link(o); s.camera = o
    t = math.radians(tilt); a = math.radians(az); d = Vector((math.sin(t)*math.sin(a), -math.sin(t)*math.cos(a), math.cos(t))); o.location = Vector(target)+d*dist; o.rotation_euler = Euler((t, 0, a))
    cd.sensor_fit = 'HORIZONTAL'; cd.sensor_width = 36; cd.lens = 36*dist/field; cd.clip_start = 1; cd.clip_end = 1e5
    if fstop: cd.dof.use_dof = True; F = o.location; cd.dof.focus_distance = (Vector(focus or target)-F).dot(-d); cd.dof.aperture_fstop = cd.lens*1e-3/(2*fstop) ; cd.dof.aperture_blades = 9; cd.dof.aperture_rotation = .3
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100; return o, d      # fstop here = radius of the opening in mm
def shoot(out, samples, thr=.02, clamp=10, border=None):
    s = bpy.context.scene; c = s.cycles; c.device = 'CPU'; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = thr; c.adaptive_min_samples = min(24, samples)
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'ACCURATE'
    c.max_bounces = 7; c.diffuse_bounces = 3; c.glossy_bounces = 5; c.transmission_bounces = 2; c.sample_clamp_indirect = clamp; c.sample_clamp_direct = 0; c.caustics_reflective = False; c.caustics_refractive = False; c.blur_glossy = .3; c.filter_width = 1.3
    s.render.use_persistent_data = False; s.render.threads_mode = 'FIXED'; s.render.threads = 2; s.view_settings.view_transform = 'Raw'
    if border: s.render.use_border = True; s.render.use_crop_to_border = True; s.render.border_min_x, s.render.border_min_y, s.render.border_max_x, s.render.border_max_y = border
    s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '16'; s.render.filepath = out+'.exr'
    t = time.time(); bpy.ops.render.render(write_still=True); im = bpy.data.images.load(out+'.exr'); w, h = im.size; a = np.empty(w*h*im.channels, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, -1)[::-1, :, :3]; os.remove(out+'.exr')
    np.save(out+'.npy', a.astype(np.float16)); print('render %.0fs  mean %.3f p1 %.4f p50 %.3f p99 %.2f' % (time.time()-t, a.mean(), *np.percentile(a.max(2), (1, 50, 99)))); return a

# ------------------------------------------------------------------ the darkroom
def develop(a, ev=0., contrast=1.0, warm=.03, cool=.03, sat=1.0, grain=.012, glow=.05, black=.0, toe=0.0, seed=3, sharpen=.35):
    a = np.maximum(a.astype(np.float32), 0)*2**ev; h, w = a.shape[:2]; k = w/1600
    if glow:       # lens: a breath of halation around real highlights
        hi = np.clip(a-1.0, 0, 6); a = a*(1-0)+glow*(.6*cv2.GaussianBlur(hi, (0, 0), 5*k)+.4*cv2.GaussianBlur(hi, (0, 0), 28*k)*np.array([1.1, .95, .85], np.float32))
    # filmic curve on luminance-ish mix, keeps colour in the highlights
    def curve(x): x = np.maximum(x-black, 0); return (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)
    lum = a@np.array([.2126, .7152, .0722], np.float32); lum = np.maximum(lum, 1e-6)
    pc = curve(a*.75); pl = a/lum[..., None]*curve(lum*.75)[..., None]; y = np.clip(.65*pc+.35*np.clip(pl, 0, 1), 0, 1)
    y = np.where(y <= .0031308, 12.92*y, 1.055*np.power(np.maximum(y, 1e-7), 1/2.4)-.055)
    if contrast != 1: y = np.clip(.42*np.power(np.maximum(y, 0)/.42, contrast), 0, None); y = np.where(y > .8, .8+(1-np.exp(-(y-.8)/.2))*.2, y)
    L = (y@np.array([.2126, .7152, .0722], np.float32))[..., None]
    y = L+(y-L)*sat; hiw = np.clip((L-.45)/.55, 0, 1)**1.2; low = np.clip(1-L/.45, 0, 1)**1.5*np.clip(L/.05, 0, 1)
    y = y*(1+hiw*np.array([warm, .2*warm, -1.2*warm], np.float32))+low*np.array([-.25*cool, 0, .35*cool], np.float32)
    if sharpen: y = y+sharpen*(y-cv2.GaussianBlur(y, (0, 0), .9*max(k, .6)))
    g = np.random.default_rng(seed); n = g.standard_normal((h, w, 3)).astype(np.float32); m = n.mean(2, keepdims=True)*1.5; n = .75*m+.25*n; n = cv2.GaussianBlur(n, (0, 0), .55)*1.6
    y = y+n*grain*(.45+.9*np.clip(L*(1-L)*4, 0, 1)); return np.clip(y, 0, 1)
def save(y, f): cv2.imwrite(f, (np.clip(y[..., ::-1], 0, 1)*255+.5).astype(np.uint8))
