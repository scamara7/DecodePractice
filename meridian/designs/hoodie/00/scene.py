"""blender: a stage, a crowd, a phone held over it. Every light is its own pass so each colourway is lit again, not tinted."""
import bpy, numpy as np, sys, os, math; from mathutils import Vector
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); import vv_people as Q
W,H,SPP,OUT=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; vl=sc.view_layers[0]; g=np.random.default_rng(12)
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=SPP; sc.cycles.use_denoising=False; sc.cycles.max_bounces=3; sc.cycles.diffuse_bounces=2; sc.cycles.glossy_bounces=2; sc.cycles.use_adaptive_sampling=False; sc.cycles.sample_clamp_indirect=4; sc.render.threads_mode='FIXED'; sc.render.threads=3
sc.render.resolution_x,sc.render.resolution_y=W,H; sc.render.resolution_percentage=100; w=bpy.data.worlds.new('w'); sc.world=w; w.color=(0,0,0)
for n in ('key','a','b','phone','screen','lamps','star'): vl.lightgroups.add(name=n)
vl.use_pass_z=True
def mat(name,col,rough=.7,spec=.3,sss=0,sheen=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*col,1); p.inputs['Roughness'].default_value=rough; p.inputs['Specular IOR Level'].default_value=spec; p.inputs['Sheen Weight'].default_value=sheen
    return m
def emit(name,s,col=(1,1,1)): m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=s; o=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0],o.inputs[0]); return m
SK=[mat(f's{i}',c,.42,.45) for i,c in enumerate([(.62,.36,.24),(.46,.25,.15),(.30,.15,.085),(.15,.07,.04),(.07,.033,.02)])]; HR=[mat(f'h{i}',c,.35,.6) for i,c in enumerate([(.012,.010,.009),(.03,.018,.01),(.10,.05,.022),(.30,.19,.08)])]; CL=[mat(f'c{i}',(c,c,c),.85,.15,sheen=.4) for i,c in enumerate([.03,.05,.09,.22,.55])]; HT=[mat('ht0',(.05,.05,.05),.8,.2),mat('ht1',(.35,.35,.35),.8,.2)]; BLK=mat('blk',(.02,.02,.022),.45,.4); DECK=mat('deck',(.035,.035,.04),.25,.5); STEEL=mat('steel',(.35,.35,.37),.35,.6)
def obj(name,v,f,m,smooth=True,lg=None):
    me=bpy.data.meshes.new(name); me.from_pydata(np.asarray(v).tolist(),[],[list(map(int,q)) for q in f]); me.update(); 
    if smooth: me.shade_smooth()
    me.materials.append(m); o=bpy.data.objects.new(name,me); sc.collection.objects.link(o)
    if lg: o.lightgroup=lg
    return o
def box(c,s,m,name='box',rot=0,lg=None): c=np.array(c); s=np.array(s)/2; v=np.array([[x,y,z] for x in(-1,1) for y in(-1,1) for z in(-1,1)])*s; r=np.array([[1,0,0],[0,math.cos(rot),-math.sin(rot)],[0,math.sin(rot),math.cos(rot)]]); return obj(name,v@r.T+c,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,False,lg)
def tube(a,b,r,m): 
    a,b=Vector(a),Vector(b); bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=r,depth=(b-a).length,location=(a+b)/2,rotation=(b-a).to_track_quat('Z','Y').to_euler()); o=bpy.context.object; o.data.materials.append(m); return o
# ------------------------------------------------ camera: an arm up in the air, 3 degrees crooked
CZ=2.02; cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co; co.location=(.10,0,CZ); PITCH=8.0; cam.sensor_fit='VERTICAL'; cam.angle=math.radians(54); cam.clip_end=200; co.rotation_euler=(math.radians(90+PITCH),math.radians(2.2),math.radians(.2)); cam.dof.use_dof=True; cam.dof.focus_distance=9; cam.dof.aperture_fstop=2.2; cam.lens=cam.lens
# ------------------------------------------------ stage
SY=10.6; box((0,SY+4,.75),(15,8,1.5),DECK); 
for x in np.arange(-6.5,7,1.3): box((x,SY-.45,.62),(1.18,.8,1.15),BLK)
def truss(a,b,s=.42,n=22):
    a,b=np.array(a,float),np.array(b,float); 
    for dy in (0,s):
        for dz in (0,s): tube(a+[0,dy,dz],b+[0,dy,dz],.028,STEEL)
    for i in range(n): p=a+(b-a)*i/n; q=a+(b-a)*(i+1)/n; tube(p+[0,0,0],q+[0,0,s],.016,STEEL)
truss((-7.5,SY+1,8.3),(7.5,SY+1,8.3)); truss((-7.5,SY+5.5,9.2),(7.5,SY+5.5,9.2))
for sx in (-1,1):
    for k in range(9): a=.05*k*k*.45; box((sx*5.0,SY-.3-.02*k*k,8.0-k*.40),(1.15,.55,.37),BLK,rot=-.055*k)
LAMP=emit('lamp',60)
def disc(c,r,m,lg,n=12,aim=(0,0,1.9)):
    d=Vector(aim)-Vector(c); q=d.to_track_quat('Z','Y'); v=[Vector(c)+q@Vector((r*math.cos(2*math.pi*i/n+math.pi/12),r*math.sin(2*math.pi*i/n+math.pi/12),0)) for i in range(n)]; return obj('d',[tuple(p) for p in v],[list(range(n))],m,False,lg)
RY,RZ,RR=SY+6.2,4.15,2.75
for i in range(12): a=math.radians(i*30); c=(RR*math.sin(a),RY,RZ+RR*math.cos(a)); box((c[0],RY+.18,c[2]),(.62,.2,.62),BLK); disc((c[0],RY,c[2]),.24,LAMP,'lamps')
TL=[(-6.6+i*1.32,SY+.95,8.12) for i in range(11)]
for x,y,z in TL: box((x,y+.15,z+.02),(.34,.34,.44),BLK,rot=.5); disc((x,y-.09,z-.05),.11,LAMP,'lamps',aim=(x*.6,2,1))
# the headliner: a person made only of light
st=[[0,0,.9,.15,0,0,1.38,.15,.05],[-.16,0,1.40,.07,.16,0,1.40,.07,.06],[0,0,1.45,.055,0,.0,1.64,.105,.03],[-.08,0,.9,.10,-.20,.05,.05,.075,.04],[.08,0,.9,.10,.22,-.05,.05,.075,.04],[.18,0,1.42,.055,.42,0,1.68,.045,.03],[.42,0,1.68,.045,.40,0,1.98,.04,.02],[-.18,0,1.42,.055,-.34,-.1,1.20,.045,.03],[-.34,-.1,1.20,.045,-.13,-.2,1.47,.04,.02]]
v,f=Q.mesh(st,.014); obj('star',v+[0,SY+2.2,1.5],f,emit('star',40),True,'star'); tube((-.12,SY+2.0,1.5),(-.12,SY+2.0,2.95),.018,BLK)
# ------------------------------------------------ light
def light(kind,loc,aim,en,lg,size=.5,spot=40,blend=.4):
    l=bpy.data.lights.new('l',kind); l.energy=en; o=bpy.data.objects.new('l',l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(aim)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); o.lightgroup=lg
    if kind=='SPOT': l.spot_size=math.radians(spot); l.spot_blend=blend; l.shadow_soft_size=size
    if kind=='AREA': l.size=size
    if kind=='POINT': l.shadow_soft_size=size
light('AREA',(0,SY+3.6,4.4),(0,3,1.4),9000,'key',3.4)
for x in (-6.8,-4,-1.5): light('SPOT',(x,SY+1,8.2),(x*.25-.3,3.2,1.5),9000,'a',.15,34)
for x in (6.8,4,1.5): light('SPOT',(x,SY+1,8.2),(x*.25+.3,3.0,1.5),9000,'b',.15,34)
light('AREA',(-5.2,5.0,5.2),(.2,2.6,1.5),420,'a',1.6); light('AREA',(5.0,5.2,5.2),(-.2,2.6,1.5),420,'b',1.6)
# ------------------------------------------------ people
SCR=emit('scr',1.0); GLOW=emit('glow',2.4,(.86,.93,1.0)); phones=[]
def phone(c,rot=0,yaw=0,wide=False,w=.074,h=.155):
    if wide: rot+=math.pi/2
    c=np.array(c,float); cr,sr=math.cos(rot),math.sin(rot); cy,sy=math.cos(yaw),math.sin(yaw); X=np.array([cr*cy,cr*sy,sr]); Z=np.array([-sr*cy,-sr*sy,cr]); Y=np.cross(Z,X); pt=lambda x,y,z:tuple(c+X*x+Y*y+Z*z)
    k=[(-w/2+.004,-h/2),(w/2-.004,-h/2),(w/2,-h/2+.012),(w/2,h/2-.012),(w/2-.008,h/2),(-w/2+.008,h/2),(-w/2,h/2-.012),(-w/2,-h/2+.012)]; n=len(k)
    obj('ph',[pt(x,-.004,z) for x,z in k]+[pt(x,.0045,z) for x,z in k],[list(range(n))[::-1],[n+i for i in range(n)]]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],BLK,False)
    q=[(-w/2+.004,-h/2+.005),(w/2-.004,-h/2+.005),(w/2-.004,h/2-.005),(-w/2+.004,h/2-.005)]; v=[pt(x,-.0052,z) for x,z in q]
    a=obj('sc',v,[(0,1,2,3)],SCR,False,'screen'); a.visible_diffuse=a.visible_glossy=a.visible_shadow=False
    b=obj('gl',[pt(x,-.0060,z) for x,z in q],[(0,1,2,3)],GLOW,False,'phone'); b.visible_camera=False; b.visible_shadow=False; phones.append(v)
def put(x,y,dz=0.,skin=None,**k):
    f=k.pop('ph',None); hs={'short':0,'bun':0,'afro':0,'long':2,'pony':1}; hm=HR[k.pop('hc',int(g.integers(3)))]; cm=CL[k.pop('cc',int(g.choice([0,0,1,1,2,3])))]; sm=SK[int(g.integers(5)) if skin is None else skin]
    for kd,v,fc in Q.person(g,**k): obj(kd,v+[x,y,dz],fc,{'cloth':cm,'skin':sm,'hair':hm,'hat':HT[int(g.integers(2))],'hood':cm}[kd])
    if f:
        sd,wx,wy,wz,rot,yaw=f; phone((x+wx-sd*.022,y+wy-.034,dz+wz+.095),rot,yaw)
F=lambda sd,x,y,z,rot=0,yaw=0: dict(ph=(sd,x,y,z,rot,yaw),**({'aR':(x,y,z),'hR':'grip'} if sd>0 else {'aL':(x,y,z),'hL':'grip'}))
# front rank, placed by hand
put(-.46,1.45,.02,skin=1,top='hoodie',head='beanie',cc=1,**F(1,.20,.34,1.86,.05,.10))
put(.52,1.75,.0,skin=2,top='tee',head='long',hc=2,cc=3,aR=(.30,.20,1.94),hR='open',aL=(-.22,.24,1.98),hL='open')
put(.02,1.95,-.10,skin=3,top='tee',head='afro',hc=0,cc=0)
put(-.95,2.5,.02,skin=0,top='tee',head='short',cc=2,aR=(.26,.10,1.96),hR='fist')
put(.98,2.7,.04,skin=0,top='hoodie',head='cap',cc=0,**F(-1,-.24,.36,1.84,-.06,-.08))
put(-.30,2.95,-.03,skin=4,top='tee',head='bun',cc=4,aL=(-.30,.10,1.97),hL='relax',aR=(.26,.15,1.95),hR='point')
put(.42,3.2,-.02,skin=1,top='tee',head='pony',hc=3,cc=1,**F(1,.18,.36,1.88,.0,.05))
hd=['short','bun','afro','long','pony','cap','beanie','hood','short','long']; hp=['open','relax','fist','point','open']
y=3.75; i=0
while y<9.6:
    hw=.32*y+.7; n=int(hw*2/.60)
    for k in range(n):
        x=-hw+(k+.5+.5*(i%2)+g.uniform(-.18,.18))*2*hw/n; r=g.random(); a={}
        if abs(x)<.35 and y<9 and r<.75: r=.9
        if r<.20: a=F(int(g.choice([1,-1])),0,0,0); s=1 if 'aR' in a else -1; wx,wy,wz=s*g.uniform(.12,.24),.34,g.uniform(1.80,1.95); a=F(s,wx,wy,wz,g.uniform(-.08,.08),g.uniform(-.2,.2))
        elif r<.42: a=dict(aR=(g.uniform(.2,.38),g.uniform(0,.2),1.97),hR=str(g.choice(hp)))
        elif r<.55: a=dict(aL=(-g.uniform(.2,.38),g.uniform(0,.2),1.97),hL=str(g.choice(hp)))
        elif r<.68: a=dict(aL=(-g.uniform(.2,.36),.1,1.97),aR=(g.uniform(.2,.36),.1,1.97),hL=str(g.choice(hp)),hR=str(g.choice(hp)))
        put(x,y+g.uniform(-.12,.12),g.uniform(-.14,.09),top=str(g.choice(['tee','tee','hoodie'])),head=str(g.choice(hd)),turn=0. if 'ph' in a else g.uniform(-.3,.3),**a)
    y+=.66+.03*i; i+=1
bpy.context.view_layer.update(); from bpy_extras.object_utils import world_to_camera_view as wc
P=np.array([[tuple(wc(sc,co,Vector(p)))[:3] for p in q] for q in phones]); star=[tuple(wc(sc,co,Vector((0,SY+2.2,z)))) for z in (1.5,2.6,3.3)]; tl=[tuple(wc(sc,co,Vector(p))) for p in TL]; ring=[tuple(wc(sc,co,Vector((RR*math.sin(math.radians(i*30)),RY,RZ+RR*math.cos(math.radians(i*30)))))) for i in range(12)]
np.savez(OUT+'_pts.npz',phones=P,star=star,truss=tl,ring=ring)
import OpenEXR
r=sc.render.image_settings
try: r.media_type='MULTI_LAYER_IMAGE'
except Exception: pass
r.file_format='OPEN_EXR_MULTILAYER'; r.color_depth='16'; D={}
def go(tag,spp,den):
    sc.cycles.samples=spp; sc.cycles.use_denoising=den; sc.cycles.denoiser='OPENIMAGEDENOISE'; sc.render.filepath=f'{OUT}_{tag}.exr'; bpy.ops.render.render(write_still=True); P={}
    for p in OpenEXR.File(f'{OUT}_{tag}.exr').parts: P[p.name().split('.')[-1].replace('Combined_','')]=np.asarray(list(p.channels.values())[0].pixels).astype(np.float32)
    os.remove(f'{OUT}_{tag}.exr'); return P
LI=[o for o in bpy.data.objects if o.type=='LIGHT']; GL=[o for o in bpy.data.objects if o.name.startswith('gl')]; EM=[o for o in bpy.data.objects if o.lightgroup in('screen','lamps','star')]
for tag in ('key','a','b','phone'):
    for o in LI: o.hide_render=o.lightgroup!=tag
    for o in GL: o.hide_render=tag!='phone'
    for o in EM: o.hide_render=True
    D[tag]=go(tag,SPP if tag!='phone' else max(SPP//2,4),True)['Combined'][...,:3]; np.savez(OUT+'.npz',**D)
for o in LI: o.hide_render=True
for o in EM: o.hide_render=False
sc.cycles.max_bounces=0; P=go('em',SPP,False)
for k in ('screen','lamps','star'): D[k]=P[k][...,:3]
D['z']=P['Depth']; np.savez(OUT+'.npz',**D); print('DONE')
