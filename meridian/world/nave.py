"""nave.py draft|final  the meridian line in a dark cathedral. metres. X right, Y down the nave, Z up."""
import sys, os, math, time, numpy as np, cv2
W=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[W,os.path.dirname(W)]
import bpy, shapely.geometry as sg, shapely.ops as so, shapely
from mathutils import Vector
MODE=sys.argv[1] if len(sys.argv)>1 else 'draft'; RW,RH,SPP=((480,360,12) if MODE=='draft' else (1280,960,32)); pi=math.pi
bpy.ops.wm.read_factory_settings(use_empty=True); SC=bpy.context.scene; COL=SC.collection
HALF,BAY,NB,SPR,TOP,WT=5.2,6.4,9,13.6,21.6,1.3        # half width of nave, bay length, bays, vault springing, crown, wall thickness
Y0=-5.2                                                # first pier line
LINE_A=math.radians(14); PATCH=np.array([-.55,8.6,0.]); d2=np.array([math.sin(LINE_A),math.cos(LINE_A),0]); HOLE=PATCH+d2*((23.75-PATCH[1])/d2[1])+np.array([0,0,21.35])
def arch(a,r,n=22):
    R=(a*a+r*r)/(2*a); c=R-a; t=np.linspace(pi,pi-math.asin(min(1,r/R)),n); L=np.c_[c+R*np.cos(t),R*np.sin(t)]; return np.vstack([L,(L[::-1]*[-1,1])[1:]])
# ---------------------------------------------------------------- stone
import stone_tex as ST
for k,f in (('ashlar',ST.ashlar),('floor',ST.floor)):
    if not os.path.exists(f'{W}/_cache/{k}.npz'): f()
def img(name,a,color):
    a=a[::2,::2] if MODE=='draft' or name.startswith('wall') or name.endswith('r') else a
    a=np.repeat(a[...,None],3,2) if a.ndim==2 else a; h,w=a.shape[:2]; im=bpy.data.images.new(name,w,h,float_buffer=True,is_data=not color); im.colorspace_settings.name='Linear Rec.709' if color else 'Non-Color'; im.pixels.foreach_set(np.dstack([a,np.ones((h,w),np.float32)]).astype(np.float32)[::-1].ravel()); im.pack(); return im
def stone(name,key,size,tint,rough,bump,box=True):
    z=np.load(f'{W}/_cache/{key}.npz'); H=z['h']; H=(H-H.min())/(np.ptp(H)); rng=float(np.ptp(z['h'])); m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; L=m.node_tree.links; b=N['Principled BSDF']
    g=N.new('ShaderNodeNewGeometry'); mp=N.new('ShaderNodeVectorMath'); mp.operation='SCALE'; mp.inputs['Scale'].default_value=1/size; L.new(g.outputs['Position'],mp.inputs[0])
    def tex(i,c):
        t=N.new('ShaderNodeTexImage'); t.image=img(name+i,c,i=='a'); t.projection='BOX' if box else 'FLAT'; t.projection_blend=.15; L.new(mp.outputs[0],t.inputs[0]); return t
    a=tex('a',z['a']); h=tex('h',H); mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs['Factor'].default_value=1; L.new(a.outputs[0],mx.inputs[6]); mx.inputs[7].default_value=(*tint,1); L.new(mx.outputs[2],b.inputs['Base Color'])
    bp=N.new('ShaderNodeBump'); bp.inputs['Distance'].default_value=rng*bump; L.new(h.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],b.inputs['Normal'])
    if 'r' in z.files:
        r=tex('r',z['r']); ma=N.new('ShaderNodeMath'); ma.operation='MULTIPLY'; ma.inputs[1].default_value=rough; L.new(r.outputs[0],ma.inputs[0]); L.new(ma.outputs[0],b.inputs['Roughness'])
    else: b.inputs['Roughness'].default_value=rough
    return m
WALL=stone('wall','ashlar',6.,(1.,.97,.93),.85,1.2); FLOOR=stone('floor','floor',9.,(.92,.9,.88),.78,1.0,False)
def flat(name,c,rough=.6,metal=0.,emit=None,es=0.):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=es
    return m
BRASS=flat('brass',(.74,.50,.17),.34,.82)
def mesh(name,V,F,mat,smooth=False,ang=35):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(map(float,v)) for v in V],[],[tuple(map(int,f)) for f in F]); me.materials.append(mat); me.validate(); me.update(); o=bpy.data.objects.new(name,me); COL.objects.link(o)
    if smooth: me.shade_smooth_by_angle(angle=math.radians(ang)) if hasattr(me,'shade_smooth_by_angle') else [setattr(p,'use_smooth',True) for p in me.polygons]
    return o
def inst(o,loc,rz=0,sx=1):
    c=bpy.data.objects.new(o.name+'i',o.data); c.location=loc; c.rotation_euler=(0,0,rz); c.scale=(sx,1,1); COL.objects.link(c); return c
def loft(P,prof,mat,name,cap=False):
    """closed plan P (n,2), prof [(z,offset)...]"""
    P=np.asarray(P); T=np.roll(P,-1,0)-np.roll(P,1,0); T/=np.linalg.norm(T,axis=1)[:,None]+1e-9; Nn=np.c_[T[:,1],-T[:,0]]; n=len(P); V=np.vstack([np.c_[P+Nn*o,np.full(n,z)] for z,o in prof]); F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(prof)-1) for j in range(n)]; return mesh(name,V,F,mat,True,40)
def ring(g,step=.025):
    e=g.exterior; n=int(e.length/step); p=np.array([e.interpolate(i/n,normalized=True).coords[0] for i in range(n)]); 
    if not e.is_ccw: p=p[::-1]
    return p
def plan(r,big,small,rb,rs):
    c=sg.Point(0,0); s=[c.buffer(r)]
    for i in range(big): a=2*pi*i/big; s.append(sg.Point(rb*math.cos(a),rb*math.sin(a)).buffer(.17,quad_segs=10))
    for i in range(small): a=2*pi*(i+.5)/small; s.append(sg.Point(rs*math.cos(a),rs*math.sin(a)).buffer(.115,quad_segs=8))
    g=so.unary_union(s); return g.buffer(.03).buffer(-.05).buffer(.02)
def tor(z,r,k=7,o=0): t=np.linspace(-pi/2,pi/2,k); return [(z+r+r*math.sin(a),o+r*math.cos(a)) for a in t]
base=[(0,.30),(.34,.30),(.36,.26)]+tor(.38,.10,7,.14)+[(.60,.09),(.64,.07)]+tor(.66,.055,6,.03)+[(.79,0)]
def shaft(h,cap=.62): return base+[(h*.36,0)]+tor(h*.36,.04,5,.015)+[(h*.36+.09,0),(h-cap,0)]+tor(h-cap,.045,6,.01)+[(h-cap+.10,.0),(h-cap+.22,.05),(h-cap+.36,.16),(h-cap+.42,.17)]+tor(h-cap+.43,.05,6,.18)+[(h-.06,.26),(h,.26)]
ASP=6.6                                                # arcade springing
pier=loft(ring(plan(.60,4,8,.66,.66)),shaft(ASP),WALL,'pier')
tri=so.unary_union([sg.Point(0,0).buffer(.19),sg.Point(0,.30).buffer(.12),sg.Point(0,-.30).buffer(.12),sg.box(-.02,-.36,.30,.36)]).buffer(.02).buffer(-.02)
vsh=loft(ring(tri),[(ASP+.0,.0),(ASP+.02,.0)]+[(ASP+2.6,0)]+tor(ASP+2.6,.05,5,.02)+[(ASP+2.72,0),(SPR-.66,0)]+tor(SPR-.66,.045,6,.01)+[(SPR-.54,0),(SPR-.40,.05),(SPR-.24,.15),(SPR-.18,.17)]+tor(SPR-.17,.05,6,.17)+[(SPR,.24)],WALL,'vsh')
# arcade wall, one bay, in (y,z), thickness in x
aw=arch(BAY/2-.82,3.5,26); op=sg.Polygon(np.vstack([[-(BAY/2-.82),0],aw+[0,ASP],[BAY/2-.82,0]]))
def lan(cy,z0,w,h): q=arch(w/2,w*.95,14)+[cy,z0+h-w*.95]; return sg.Polygon(np.vstack([[cy-w/2,z0],q,[cy+w/2,z0]]))
WIN=[lan(-.72,14.4,.92,4.6),lan(.72,14.4,.92,4.6)]; bayw=sg.box(-BAY/2,ASP-.02,BAY/2,TOP+.5).difference(op).difference(so.unary_union(WIN))
def slab(g,x0,x1,mat,name):
    import mapbox_earcut as ec
    rs=[np.array(r.coords)[:-1] for r in [g.exterior,*g.interiors]]; v=np.vstack(rs); T=ec.triangulate_float64(v,np.cumsum([len(r) for r in rs]).astype(np.uint32)).reshape(-1,3); n=len(v); V=np.vstack([np.c_[np.full(n,x0),v],np.c_[np.full(n,x1),v]]); F=[tuple(t) for t in T]+[tuple(t[::-1]+n) for t in T]; k=0
    for r in rs: m=len(r); F+=[(k+i,k+(i+1)%m,k+(i+1)%m+n,k+i+n) for i in range(m)]; k+=m
    o=mesh(name,V,F,mat); bpy.context.view_layer.objects.active=o; md=o.modifiers.new('n','NODES') if False else None; return o
try: import mapbox_earcut
except ImportError:
    sys.modules['mapbox_earcut']=type(sys)('mapbox_earcut')
    def _e(v,ends):
        s=0; R=[]; 
        for e in ends: R.append(v[s:e]); s=e
        from mathutils.geometry import tessellate_polygon as tp
        return np.array(tp([[Vector((*p,0)) for p in r] for r in R]),np.uint32).ravel()
    sys.modules['mapbox_earcut'].triangulate_float64=_e
wall=slab(bayw,-WT/2,WT/2,WALL,'wall')
def sweep(path,prof,mat,name,flip=False):
    """path (n,2) in (y,z) plane, prof closed [(x across, v outward)]"""
    P=np.asarray(path); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; N_=np.c_[-T[:,1],T[:,0]]; m=len(P)//2; N_[m]=[0,1] if N_[m][1]>0 else [0,-1]; pr=np.asarray(prof); k=len(pr); V=[]
    for p,n in zip(P,N_):
        for x,v in pr: V.append((x,p[0]+n[0]*v,p[1]+n[1]*v))
    F=[(i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j) for i in range(len(P)-1) for j in range(k)]; return mesh(name,V,F,mat,True,38)
def rolls(w,lst):
    g=[sg.box(-w/2,.0,w/2,.3)]+[sg.Point(x,v).buffer(r,quad_segs=7) for x,v,r in lst]; u=so.unary_union(g); u=max(u.geoms,key=lambda q:q.area) if u.geom_type!='Polygon' else u; return ring(u,.03)
aro=[(.0,-.16,.13),(-.27,-.05,.10),(.27,-.05,.10),(-.52,.0,.085),(.52,.0,.085)]
order=sweep(aw+[0,ASP],rolls(1.1,aro),WALL,'order')
hood=sweep(arch(BAY/2-.45,3.85,26)+[0,ASP],ring(sg.Point(WT/2+.02,0).buffer(.075),.03),WALL,'hood')
wf=[sweep(np.array(w.exterior.coords)[1:-2],ring(sg.Point(WT/2-.03,.0).buffer(.07),.03),WALL,'wf') for w in WIN]
strc=[mesh('str',[(x,y,z) for y in(-BAY/2,BAY/2) for x,z in((WT/2,12.35),(WT/2+.12,12.42),(WT/2+.15,12.55),(WT/2,12.68))],[(0,1,5,4),(1,2,6,5),(2,3,7,6)],WALL)]
# vault, one bay
RA,RB=TOP-SPR,TOP-SPR; n=57; xs=np.linspace(-HALF+.35,HALF-.35,n); ys=np.linspace(-BAY/2,BAY/2,n)
def hgt(u,a): q=arch(a,RA,60); return np.interp(u,q[:,0],q[:,1])
XX,YY=np.meshgrid(xs,ys,indexing='ij'); hA,hB=hgt(xs,HALF-.35)[:,None],hgt(ys,BAY/2)[None]; ZZ=SPR+np.maximum(hA,hB)*1.0
vault=mesh('vault',np.c_[XX.ravel(),YY.ravel(),ZZ.ravel()],[(i*n+j,(i+1)*n+j,(i+1)*n+j+1,i*n+j+1) for i in range(n-1) for j in range(n-1)],WALL,True,30)
def tube3(P,r,mat,name,up=(0,0,1),k=10,rolls3=True):
    P=np.asarray(P); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; S=np.cross(T,np.tile(up,(len(P),1))); bad=np.linalg.norm(S,axis=1)<.05; S[bad]=S[~bad][0] if (~bad).any() else [1,0,0]; S/=np.linalg.norm(S,axis=1)[:,None]; U=np.cross(S,T)
    pf=ring(so.unary_union([sg.Point(0,-r*.55).buffer(r*.62),sg.Point(-r*.72,.05*r).buffer(r*.42),sg.Point(r*.72,.05*r).buffer(r*.42),sg.box(-r,0,r,r)]),r*.22) if rolls3 else ring(sg.Point(0,0).buffer(r),r*.4); m=len(pf); V=np.concatenate([p+pf[:,:1]*s+pf[:,1:]*u for p,s,u in zip(P,S,U)]); F=[(i*m+j,i*m+(j+1)%m,(i+1)*m+(j+1)%m,(i+1)*m+j) for i in range(len(P)-1) for j in range(m)]; return mesh(name,V,F,mat,True,40)
q=arch(HALF-.35,RA,30); trans=tube3(np.c_[q[:,0],np.zeros(len(q)),q[:,1]+SPR-.10],.24,WALL,'trans')
diag=[tube3(np.c_[q[:,0],s*q[:,0]*(BAY/2)/(HALF-.35),q[:,1]+SPR-.07],.15,WALL,'diag') for s in(1,-1)]
qb=arch(BAY/2,RA,24); wrib=tube3(np.c_[np.full(len(qb),-HALF+.42),qb[:,0],qb[:,1]+SPR-.04],.11,WALL,'wrib'); ridge=tube3(np.c_[np.zeros(9),np.linspace(-BAY/2,BAY/2,9),np.full(9,TOP-.06)],.10,WALL,'ridge'); boss=mesh('boss',*(lambda a:(np.array([(r*math.cos(t),r*math.sin(t),TOP+z) for r,z in((.0,-.36),(.16,-.36),(.26,-.28),(.33,-.2),(.33,0)) for t in np.linspace(0,2*pi,24,endpoint=False)]),[(i*24+j,i*24+(j+1)%24,(i+1)*24+(j+1)%24,(i+1)*24+j) for i in range(4) for j in range(24)]))(0),WALL,True,30)
glass=flat('glass',(.0,.0,.0),.4,0,(.40,.55,.85),.38); dim=flat('dim',(0,0,0),.4,0,(.40,.55,.85),.16)
AX=HALF+WT/2; PX=HALF+.35
lead=[]
for w in WIN: 
    x0,z0,x1,z1=w.bounds; lead.append(slab(w,-.02,.02,glass,'pane'))
    grid=[sg.LineString([(x0-1+i*.23,z0),(x0-1+i*.23+5,z0+7.5)]).buffer(.012) for i in range(-26,14)]+[sg.LineString([(x1+1-i*.23,z0),(x1+1-i*.23-5,z0+7.5)]).buffer(.012) for i in range(-26,14)]+[sg.box(x0,z0+k*.9,x1,z0+k*.9+.035) for k in range(1,6)]
    g=so.unary_union(grid).intersection(w)
    for gg in (g.geoms if g.geom_type=='MultiPolygon' else [g]):
        if gg.area>.02: lead.append(slab(gg,.03,.05,flat('lead',(.01,.01,.01),.7),'came'))
protos=[pier,vsh,wall,order,hood,vault,trans,*diag,wrib,ridge,boss,*wf,*strc,*lead]
for b in range(NB+1):
    y=Y0+b*BAY
    for sx in(-1,1):
        inst(pier,(sx*PX,y,0)); inst(vsh,(sx*(HALF-.25),y,0),0 if sx>0 else pi)
        if b<NB:
            yc=y+BAY/2
            for o in(wall,order,hood,*wf,*strc,*lead): inst(o,(sx*PX+ (0 if o not in lead else 0),yc,0),0 if sx<0 else pi)
            inst(wrib,(0,yc,0),0 if sx<0 else pi)
    inst(trans,(0,y,0))
    if b<NB:
        for o in(vault,*diag,ridge,boss): inst(o,(0,y+BAY/2,0))
for o in protos: bpy.data.objects.remove(o)
# aisles
AW=PX+5.2; aisle=sg.box(-BAY/2,0,BAY/2,11).difference(lan(0,3.2,1.5,5.6)); al=slab(aisle,-.3,.3,WALL,'aisle'); ap=slab(lan(0,3.2,1.5,5.6),-.02,.02,dim,'ap'); g=so.unary_union([sg.LineString([(-3+i*.26,3),(2+i*.26,10.5)]).buffer(.014) for i in range(-20,24)]+[sg.LineString([(3-i*.26,3),(-2-i*.26,10.5)]).buffer(.014) for i in range(-20,24)]+[sg.box(-.03,3,.03,9)]).intersection(lan(0,3.2,1.5,5.6)); g=max(g.geoms,key=lambda q:q.area) if g.geom_type=='MultiPolygon' else g; ac=slab(g,-.06,-.04,flat('lead2',(.01,.01,.01),.7),'ac')
for b in range(NB):
    for sx in(-1,1):
        for o in(al,ap,ac): inst(o,(sx*AW,Y0+b*BAY+BAY/2,0),0 if sx>0 else pi)
for o in(al,ap,ac): bpy.data.objects.remove(o)
def quad(a,b,c,d,mat,nm='q'): return mesh(nm,[a,b,c,d],[(0,1,2,3)],mat)
YE=Y0+NB*BAY
for sx in(-1,1): quad((sx*PX,Y0,10.9),(sx*AW,Y0,10.2),(sx*AW,YE,10.2),(sx*PX,YE,10.9),WALL,'ac')
end=sg.box(-HALF-1,0,HALF+1,TOP+1); LE=[lan(-2.05,5.2,1.35,9.4),lan(0,5.2,1.55,11.6),lan(2.05,5.2,1.35,9.4)]; e=slab(end.difference(so.unary_union(LE)),-.5,.5,WALL,'end'); e.rotation_euler=(0,0,pi/2); e.location=(0,YE,0)
for w in LE:
    p=slab(w,-.02,.02,flat('gl3',(0,0,0),.4,0,(.42,.58,.9),.42),'p3'); p.rotation_euler=(0,0,pi/2); p.location=(0,YE,0); x0,z0,x1,z1=w.bounds; g=so.unary_union([sg.LineString([(x0-9+i*.3,z0),(x0-9+i*.3+9,z0+13)]).buffer(.02) for i in range(60)]+[sg.LineString([(x1+9-i*.3,z0),(x1+9-i*.3-9,z0+13)]).buffer(.02) for i in range(60)]+[sg.box(x0,z0+k*1.1,x1,z0+k*1.1+.05) for k in range(1,12)]).intersection(w); g=max(g.geoms,key=lambda q:q.area) if g.geom_type=='MultiPolygon' else g; c=slab(g,-.06,-.04,flat('l3',(.008,.008,.008),.7),'c3'); c.rotation_euler=(0,0,pi/2); c.location=(0,YE-.12,0)
quad((-14,-12,0),(14,-12,0),(14,60,0),(-14,60,0),FLOOR,'floor'); quad((-14,-9,0),(-14,-9,24),(14,-9,24),(14,-9,0),flat('blk',(.02,.02,.02)),'behind')
s=np.array([d2[1],-d2[0],0])*.050; a=PATCH-d2*14; b=PATCH+d2*30; mesh('brass',[a-s+[0,0,.004],a+s+[0,0,.004],b+s+[0,0,.004],b-s+[0,0,.004]],[(0,1,2,3)],BRASS)
nt=BRASS.node_tree; bn=nt.nodes['Principled BSDF']; gm=nt.nodes.new('ShaderNodeNewGeometry'); di=nt.nodes.new('ShaderNodeVectorMath'); di.operation='DISTANCE'; di.inputs[1].default_value=tuple(PATCH); nt.links.new(gm.outputs['Position'],di.inputs[0]); mr=nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type='SMOOTHERSTEP'; mr.inputs['From Min'].default_value=.3; mr.inputs['From Max'].default_value=9.; mr.inputs['To Min'].default_value=.34; mr.inputs['To Max'].default_value=.02; nt.links.new(di.outputs['Value'],mr.inputs['Value']); bn.inputs['Emission Color'].default_value=(1.,.62,.20,1); nt.links.new(mr.outputs[0],bn.inputs['Emission Strength'])
# ---------------------------------------------------------------- light
def lamp(kind,loc,aim,E,color,**k):
    li=bpy.data.lights.new(kind,kind); li.energy=E; li.color=color
    for a_,v in k.items(): setattr(li,a_,v)
    o=bpy.data.objects.new('l',li); o.location=loc; o.rotation_euler=(Vector(aim)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); COL.objects.link(o); o.visible_camera=False; return o
R=.46; dist=np.linalg.norm(HOLE-PATCH); H2=HOLE-(HOLE-PATCH)/dist*1.2
lamp('SPOT',H2,PATCH,2.6e5*1.0,(1.,.93,.80),spot_size=2*math.atan(R/dist)*1.02,spot_blend=.10,shadow_soft_size=.02)
lamp('AREA',PATCH+[0,0,.05],PATCH+[0,0,5],430,(1.,.86,.66),shape='DISK',size=1.0)          # what the patch throws back into the room
for b in range(NB):
    for sx in(-1,1): lamp('AREA',(sx*(PX-.75),Y0+b*BAY+BAY/2,16.8),(-sx*2,Y0+b*BAY+BAY/2,7.),7.5,(.42,.56,.95),shape='RECTANGLE',size=2.2,size_y=4.4)
lamp('AREA',(0,YE-.8,10.5),(0,YE-20,3),55,(.45,.6,1.),shape='RECTANGLE',size=5.5,size_y=10)
w=bpy.data.worlds.new('w'); SC.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.0012,.0016,.0026,1)
# ---------------------------------------------------------------- camera
CAM=np.array([-1.05,-3.2,1.62]); F=23.; SX,SY=.012,.205     # shift keeps every pier upright
cd=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cd); COL.objects.link(co); SC.camera=co; co.location=CAM; yaw=math.radians(-3.2); co.rotation_euler=(pi/2,0,yaw); cd.lens=F; cd.sensor_width=36; cd.shift_x=SX; cd.shift_y=SY; cd.clip_end=200
r=SC.render; r.engine='CYCLES'; r.resolution_x,r.resolution_y=RW,RH; r.threads_mode='FIXED'; r.threads=2; c=SC.cycles; c.samples=SPP; c.use_adaptive_sampling=True; c.adaptive_threshold=.03; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=5; c.diffuse_bounces=3; c.glossy_bounces=2; c.sample_clamp_indirect=1.5; c.caustics_reflective=False; c.caustics_refractive=False; SC.view_settings.view_transform='Raw'; r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_mode='RGB'; r.image_settings.color_depth='16'
out=f'{W}/_cache/nave_{MODE}'; r.filepath=out+'.exr'; t=time.time(); bpy.ops.render.render(write_still=True); print('render %.0f s'%(time.time()-t))
im=bpy.data.images.load(out+'.exr'); a=np.empty(RW*RH*im.channels,np.float32); im.pixels.foreach_get(a); a=a.reshape(RH,RW,-1)[::-1,:,:3]
np.savez(out+'.npz',a=a.astype(np.float16),cam=CAM,f=F,sx=SX,sy=SY,yaw=yaw,hole=HOLE,patch=PATCH,R=R); print('mean %.4f p50 %.4f p99 %.3f'%(a.mean(),np.median(a),np.percentile(a,99)))
