"""THE WORKS: a pair of forged tower-clock hands and the great wheel. 1 unit = 1 cm.
 modes: gilt (gold leaf over iron) | iron (bare metal) | sun (louvre light only, back) | id1"""
import numpy as np, math
FRAMES=dict(front=dict(w=36,h=68,lens=170,floor='wall',floor_modes=('gilt',)),back=dict(w=64,h=64,lens=120,floor='wall',floor_modes=('gilt',)))
YC=41.0
def LIGHTS(part,mode):
    if part=='front': return dict(preset='product',front=.75,key=1.5,left=.8,right=1.3,rim=1.2,low=1.2,sun=dict(dir=(-.62,.95,1.15),L=3.2,angle=2.2,color='#fff2dc'))
    if mode=='sun': return dict(preset='product',strength=0.0,sun=dict(dir=(-.75,.95,1.25),L=7,angle=2.0,color='#ffffff'))
    return dict(preset='product',front=.8,key=1.1,left=.7,right=1.3,low=1.3)
def build(part,mode):
    import bpy as B, shapely.geometry as sg, shapely.ops as so, shapely.affinity as sa
    ID=mode[:2]=='id'; rng=np.random.default_rng(12); g=lambda v:(v,v,v)
    def idm(j,k): return ('glow',dict(color=tuple(float(j==i) for i in range(3)) if mode=='id%d'%k else (0,0,0),strength=1.0))
    def metal(name,alb,met,r0,r1,ham,pit,sc=.55,cloudy=.0):
        """hammered plate: overlapping hammer faces, then pits and dirt"""
        m=B.data.materials.new(name); m.use_nodes=True; t=m.node_tree; b=[n for n in t.nodes if n.type=='BSDF_PRINCIPLED'][0]; N=t.nodes.new; K=t.links.new
        c=N('ShaderNodeTexCoord'); v=N('ShaderNodeTexVoronoi'); v.feature='SMOOTH_F1'; v.inputs['Scale'].default_value=sc; v.inputs['Smoothness'].default_value=.35; K(c.outputs['Object'],v.inputs['Vector'])
        n=N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=5.5; n.inputs['Detail'].default_value=8; n.inputs['Roughness'].default_value=.68; K(c.outputs['Object'],n.inputs['Vector']); n2=N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=.55; n2.inputs['Detail'].default_value=6; K(c.outputs['Object'],n2.inputs['Vector'])
        u=N('ShaderNodeBump'); u.inputs['Distance'].default_value=ham; u.inputs['Strength'].default_value=1; K(v.outputs['Distance'],u.inputs['Height']); w=N('ShaderNodeBump'); w.inputs['Distance'].default_value=pit; w.inputs['Strength'].default_value=1; K(n.outputs[0],w.inputs['Height']); K(u.outputs[0],w.inputs['Normal']); bv=N('ShaderNodeBevel'); bv.inputs['Radius'].default_value=.06; bv.samples=4; K(bv.outputs[0],u.inputs['Normal']); K(w.outputs[0],b.inputs['Normal'])
        r=N('ShaderNodeMapRange'); r.inputs[1].default_value=.35; r.inputs[2].default_value=.65; r.inputs[3].default_value=r0; r.inputs[4].default_value=r1; K(n.outputs[0],r.inputs[0]); K(r.outputs[0],b.inputs['Roughness'])
        a=N('ShaderNodeAmbientOcclusion'); a.inputs['Distance'].default_value=.9; a.samples=6; q=N('ShaderNodeMapRange'); q.inputs[1].default_value=.25; q.inputs[2].default_value=.85; q.inputs[3].default_value=alb*.22; q.inputs[4].default_value=alb; K(a.outputs['AO'],q.inputs[0]); x=N('ShaderNodeMapRange'); x.inputs[1].default_value=.3; x.inputs[2].default_value=.7; x.inputs[3].default_value=1-cloudy; x.inputs[4].default_value=1; K(n2.outputs[0],x.inputs[0]); mu=N('ShaderNodeMath'); mu.operation='MULTIPLY'; K(q.outputs[0],mu.inputs[0]); K(x.outputs[0],mu.inputs[1]); cc=N('ShaderNodeCombineColor'); [K(mu.outputs[0],cc.inputs[i]) for i in range(3)]; K(cc.outputs[0],b.inputs['Base Color']); b.inputs['Metallic'].default_value=met; return m
    if ID: H,MN,RV,ST,EG=idm(0,1),idm(1,1),idm(2,1),idm(0,2),idm(1,2)
    elif mode=='sun': H=MN=metal('dust',.62,0.,.5,.7,.06,.02,cloudy=.35); RV=metal('dustr',.7,0.,.4,.6,.02,.01)
    elif mode=='iron': H=MN=metal('iron',.46,.75,.34,.62,.05,.030,cloudy=.5); RV=metal('ironr',.55,.8,.28,.5,.02,.02,cloudy=.3)
    else: H=MN=metal('gilt',.92,1.0,.10,.24,.085,.006,cloudy=.12); RV=metal('giltr',.92,1.0,.10,.2,.03,.004)
    F=FRAMES[part]; w,h=F['w']/2,F['h']/2; fr=mesh([[-w,-h,0],[w,-h,0],[w,h,0],[-w,h,0]],[[0,1,2,3]],'matte',None); fr.hide_render=True
    yv=lambda y:YC-y; sym=lambda P:sg.Polygon(np.vstack([P,np.array(P)[::-1]*[-1,1]])).buffer(0)
    rnd=lambda s,a:s.buffer(-a).buffer(2*a).buffer(-a)
    def rivet(x,y,z,r=.42,mat=None): return put(turned([(0,.62*r),(.30*r,.60*r),(.62*r,.46*r),(.88*r,.22*r),(1.0*r,0),(1.0*r,-.4),(0,-.4)],mat=mat or RV,segs=48),x+rng.uniform(-.05,.05),y+rng.uniform(-.05,.05),z,rx=rng.uniform(-5,5),ry=rng.uniform(-5,5))
    if part=='front':
        py=52.0; P0=yv(py)
        # ---- hour hand: a pointed window with the glass out, forged from one plate
        prof=smooth_path(np.array([(1.7,P0),(1.6,yv(48.4)),(2.3,yv(46.9)),(5.8,yv(45.4)),(8.9,yv(42.4)),(10.1,yv(38.8)),(9.7,yv(35.2)),(7.9,yv(31.2)),(5.4,yv(27.6)),(3.0,yv(24.4)),(1.3,yv(21.6)),(0,yv(18.6))]),320); leaf=sym(prof)
        inn=leaf.intersection(sg.box(-14,yv(46.4),14,yv(24.4))).buffer(-1.25); bars=[sg.box(-1.65,yv(60),1.65,yv(10))]
        for y0,x1,y1,bw in ((46.2,9.4,42.8,.85),(43.8,10.6,38.2,.9),(40.6,10.0,33.4,.85),(36.8,8.0,29.4,.8),(32.8,5.4,26.0,.75)):
            c=smooth_path(np.array([(0,yv(y0)),(x1*.36,yv(y0-.27*(y0-y1))),(x1*.74,yv(y0-.70*(y0-y1))),(x1,yv(y1))]),60); bars+=[strip(c,bw),strip(c*[-1,1],bw)]
        op=rnd(inn.difference(so.unary_union(bars)),.18); op=so.unary_union([p for p in getattr(op,'geoms',[op]) if p.area>.7]); leaf=leaf.difference(op)
        tail=sym(np.array([(1.6,P0),(1.4,yv(56)),(1.7,yv(58)),(3.9,yv(60.2)),(4.4,yv(62.2)),(2.9,yv(63.9)),(0,yv(62.4))])); hour=rnd(so.unary_union([leaf,tail,disc(4.7,0,P0)]),.25)
        put(solid(hour,1.05,.34,8,profile='round',mat=H,crease=35),z=1.6)
        for sx in (-1,1):
            for y,x in ((41.9,3.3),(35.2,2.15+.0),(46.4,.0)): 
                if x: pass
            for y,x,r in ((42.6,8.15,.40),(38.8,9.45,.40),(35.0,9.0,.40),(31.0,7.15,.36),(27.4,4.55,.32)): rivet(sx*x,yv(y),2.62,r)
        # ---- minute hand: two forged bars lapped and riveted, a long spear with a slot of daylight in it
        prof=smooth_path(np.array([(1.5,P0),(1.2,yv(48)),(1.15,yv(40)),(1.05,yv(32)),(.98,yv(24.6)),(1.5,yv(23.4)),(3.0,yv(21.9)),(3.45,yv(19.8)),(2.8,yv(17.4)),(1.5,yv(14.8)),(.6,yv(12.9)),(0,yv(11.2))]),320); bl=sym(prof)
        hd=bl.intersection(sg.box(-5,yv(23.0),5,yv(14.6))).buffer(-.85); hd=rnd(hd.difference(so.unary_union([sg.box(-.32,yv(30),.32,yv(10))])),.10); hd=so.unary_union([p for p in getattr(hd,'geoms',[hd]) if p.area>.12]); bl=bl.difference(hd)
        fl=[rnd(sym(np.array([(.34,yv(40.6)),(.40,yv(36)),(.34,yv(29.4)),(0,yv(28.6))])),.1)]; bl=bl.difference(fl[0])
        ta=sym(np.array([(1.3,P0),(1.0,yv(56)),(1.05,yv(63)),(1.5,yv(66))])); wt=ngon(5.0,12,0,0,yv(67.8)); mi=rnd(so.unary_union([bl,ta,disc(2.9,0,P0)]),.25).union(wt).difference(disc(1.35,0,yv(67.8)))
        put(solid(mi,1.15,.40,9,profile='round',mat=MN,crease=35),z=3.6)
        put(solid(ngon(4.1,12,0,0,yv(67.8)).difference(ngon(2.25,12,0,0,yv(67.8))),.45,.14,6,mat=MN),z=4.70)
        for i in range(12): a=math.radians(30*i+15); rivet(3.0*math.sin(a),yv(67.8)+3.0*math.cos(a),5.12,.27)
        put(solid(rnd(sym(np.array([(1.62,yv(47.2)),(1.62,yv(42.4)),(0,yv(41.8))])),.15),.42,.14,6,mat=MN),z=4.62)
        for y in (46.5,45.0,43.5): 
            for x in (-.78,.78): rivet(x,yv(y),5.02,.30)
        put(solid(rnd(sg.box(-1.5,yv(60.6),1.5,yv(56.8)),.2),.42,.14,6,mat=MN),z=4.62)
        for y in (57.7,59.7):
            for x in (-.75,.75): rivet(x,yv(y),5.02,.30)
        # ---- the boss: collar, washer, squared arbor, and a taper pin through it
        put(turned([(0,.9),(2.5,.9),(2.75,.75),(2.8,.45),(2.62,.3),(2.62,0),(0,0)],mat=RV),0,P0,4.7); put(turned([(0,1.75),(1.55,1.75),(1.75,1.6),(1.85,1.2),(1.95,.8),(2.1,.7),(2.1,0),(0,0)],mat=MN),0,P0,5.0); put(box(1.7,1.7,1.7,.16,RV),0,P0,7.0,rz=9)
        q=np.linspace(-2.9,2.7,40); put(tube(np.stack([q,.07*np.sin(q),0*q],1),np.linspace(.20,.32,40),mat=RV),0,P0,7.25,rz=-24)
    else:
        R=27.; T=72; md=2*R/(T+2.); gs=gear_shape(T,md,0,bore=0); ro=R-3.3*md; W=group([])
        rim=gs.difference(disc(R-6.4)); parts=[solid(rim,3.6,.24,6,profile='chamfer',mat=H)]
        face=disc(R-2.6).difference(disc(R-5.7)); parts.append(put(solid(face,.35,.14,5,mat=H),z=3.5))
        arm=sym(smooth_path(np.array([(2.6,3.2),(1.75,6),(1.35,11),(1.45,16),(2.2,19.2),(4.2,21.6)]),120)); parts+=[solid(so.unary_union([rnd(so.unary_union([sa.rotate(arm,60*i+30,origin=(0,0)) for i in range(6)]+[disc(5.2)]),.5)]),2.4,.62,8,profile='round',mat=H,crease=35)]
        for o in parts[2:]: put(o,z=.5)
        parts.append(turned([(0,4.6),(2.0,4.6),(2.3,4.3),(2.3,3.6),(3.6,3.4),(3.9,3.0),(4.3,2.4),(4.3,0),(0,0)],mat=MN)); parts.append(put(box(2.1,2.1,3.4,.2,RV),0,0,5.4,rz=14))
        for i in range(6):
            a=math.radians(60*i+30)
            for d,rr in ((R-4.15,.62),): 
                for k in (-4.6,0,4.6): q=a+math.radians(k); parts.append(rivet(d*math.sin(q),d*math.cos(q),3.8,rr))
        for i in range(12): a=math.radians(30*i+15); parts.append(rivet(3.25*math.sin(a),3.25*math.cos(a),3.5,.3))
        # the winding ratchet, its click and spring, riding on the spokes
        rt=_shape([_tooth_ring(36,.52,'ratchet')]); parts.append(put(solid(rt.difference(disc(6.9)).union(so.unary_union([sa.rotate(sg.box(-.75,3,.75,7.6),60*i,origin=(0,0)) for i in range(6)])).union(disc(4.6)),1.0,.22,6,profile='chamfer',mat=MN),z=2.95))
        ck=sym(np.array([(0,0),(1.05,.6),(1.0,2.4),(.62,4.2),(.30,5.7),(0,6.1)])).union(disc(1.25,0,1.0)); parts.append(put(solid(rnd(ck,.12),.8,.2,6,mat=H),14.66,.0,2.98,rz=49)); parts.append(rivet(13.9,.66,3.75,.80))
        bs=smooth_path(np.array([(20.9,4.6,4.15),(17.6,5.3,4.1),(14.4,4.7,3.6),(11.9,3.3,3.5)]),60); parts.append(tube(bs,.26,mat=RV)); parts.append(rivet(20.9,4.6,4.0,.62))
        put(group(parts),0,0,2.5,rz=33.5,rx=-13,ry=17)
        # ---- somebody lives here: a sparrow's nest on the inside of the rim, four eggs
        if ID: SW,EGG=ST,EG
        else:
            def org(name,alb,rough,spots=False):
                m=B.data.materials.new(name); m.use_nodes=True; t=m.node_tree; b=[n for n in t.nodes if n.type=='BSDF_PRINCIPLED'][0]; b.inputs['Roughness'].default_value=rough; c=t.nodes.new('ShaderNodeTexCoord'); n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=4.2 if spots else 2.; n.inputs['Detail'].default_value=5; t.links.new(c.outputs['Object'],n.inputs['Vector']); r=t.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value=.42 if spots else .3; r.inputs[2].default_value=.50 if spots else .7; r.inputs[3].default_value=alb*.30; r.inputs[4].default_value=alb; t.links.new(n.outputs[0],r.inputs[0]); cc=t.nodes.new('ShaderNodeCombineColor'); [t.links.new(r.outputs[0],cc.inputs[i]) for i in range(3)]; t.links.new(cc.outputs[0],b.inputs['Base Color']); return m
            SW=org('straw',.62,.6); EGG=org('egg',.86,.32,True)
        meshes=[]
        for i in range(14):
            L=rng.uniform(5,10); k=rng.uniform(.10,.17); q=np.linspace(-.5,.5,22)*L; ph=rng.uniform(0,6); o=tube(np.stack([np.sin(q*k)/k,(np.cos(q*k)-1)/k,.12*np.sin(q*1.3+ph)],1),np.interp(np.linspace(0,1,22),[0,.5,1],[.03,.075,.035])*rng.uniform(.7,1.5),mat=SW,sides=6); meshes.append(o.data); B.data.objects.remove(o)
        nest=[]
        for i in range(900):
            a=rng.uniform(0,2*math.pi); lv=rng.uniform(0,1); rr=3.5+2.3*lv**.7+rng.normal(0,.28); z=-3.3*(1-lv)**1.6+rng.normal(0,.25)+.4*lv; o=B.data.objects.new('s',meshes[int(rng.integers(14))]); B.context.scene.collection.objects.link(o); o.location=(rr*math.cos(a),rr*math.sin(a),z); o.rotation_euler=(rng.normal(0,.35),rng.normal(0,.35),a-math.pi/2+rng.normal(0,.30)); nest.append(o)
        for i in range(70):
            a=rng.uniform(0,2*math.pi); o=B.data.objects.new('s',meshes[int(rng.integers(14))]); B.context.scene.collection.objects.link(o); o.location=(5.6*math.cos(a),5.6*math.sin(a),rng.uniform(-2,.6)); o.rotation_euler=(rng.normal(0,.9),rng.normal(0,.9),rng.uniform(0,6)); nest.append(o)
        nest.append(put(turned([(0,-2.3),(2.4,-2.1),(4.2,-1.0),(4.6,-1.6),(3,-3.4),(0,-3.8)],mat=SW,segs=64),0,0,0))
        for x,y,z,rz in ((-1.45,.75,-.35,20),(1.15,1.15,-.4,-35),(-.35,-1.5,-.3,75),(1.9,-1.05,-.4,8)):
            t=np.linspace(-math.pi/2,math.pi/2,40); e=lathe(np.stack([1.18*np.cos(t)*(1-.13*np.sin(t)),1.58*np.sin(t)],1),64,mat=EGG); nest.append(put(e,x,y,z,rx=24,ry=rz*.3,rz=rz))
        put(group(nest),-7.0,-12.6,6.6,rx=-38,ry=10,rz=4,s=1.22)
