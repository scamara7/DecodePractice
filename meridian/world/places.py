"""places.py stage|banner draft|final   rooms, in metres. X right, Y away, Z up"""
import sys, os, math, time, numpy as np, cv2
W=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(W); sys.path[:0]=[W,ROOT]
import bpy, bmesh, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so, json
from mathutils import Vector, Matrix, Euler
import atelier.three as T; T.bpy,T.bmesh,T.Vector,T.Matrix=bpy,bmesh,Vector,Matrix
from silver_common import develop, save, hexl, image, symbol_at, env_dirs, set_env
import silver_common as SC
NAME=sys.argv[1]; MODE=sys.argv[2] if len(sys.argv)>2 else 'draft'; DR=MODE=='draft'; mm=np.array; pi=math.pi; WF=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../webfonts/'
def fbm2(X,Y,sc,seed,o=4,g=.5):
    r=np.random.default_rng(seed); out=0; am=1; s=0
    for i in range(o): G=r.standard_normal((64,64)).astype(np.float32); q=sc*2**i; out=out+am*cv2.remap(G,np.mod(X*q+17.3*i+31,64).astype(np.float32),np.mod(Y*q+9.1*i+31,64).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP); s+=am*am; am*=g
    return out/math.sqrt(s)
def mt(name,**k):
    t=T._NT(name); t.P(**k); return t.m
def lamp(kind,loc,aim,E,col='#ffffff',**k):
    li=bpy.data.lights.new('l',kind); li.energy=E; li.color=hexl(col)
    for a,v in k.items(): setattr(li,a,v)
    o=bpy.data.objects.new('l',li); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(aim)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=False; return o
def cam(loc,aim,lens,w,h,shift=(0,0),f=None,foc=None):
    s=bpy.context.scene; cd=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',cd); s.collection.objects.link(o); s.camera=o; o.location=loc; o.rotation_euler=(Vector(aim)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); cd.lens=lens; cd.sensor_width=36; cd.sensor_fit='HORIZONTAL'; cd.shift_x,cd.shift_y=shift; cd.clip_end=500
    if f: cd.dof.use_dof=True; cd.dof.aperture_fstop=f; cd.dof.focus_distance=foc
    s.render.resolution_x,s.render.resolution_y,s.render.resolution_percentage=w,h,100; bpy.context.view_layer.update(); return o
def rays(o,w,h):
    """camera origin and unit ray per pixel (no depth of field)"""
    cd=o.data; M=np.array(o.matrix_world)[:3,:3]; jj,ii=np.mgrid[0:h,0:w].astype(np.float32); u=((ii+.5)/w-.5+cd.shift_x)*36/cd.lens; v=((h/2-(jj+.5))/w+cd.shift_y)*36/cd.lens; D=np.stack([u,v,-np.ones_like(u)],-1)@M.T.astype(np.float32); return mm(o.matrix_world.translation),D/np.linalg.norm(D,axis=2,keepdims=True),(M,cd)
def world(c): w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(*c,1)
def shape_mask(sh,x0,y0,x1,y1,n):
    """raster of a shape over a window, row 0 = y1 (top)"""
    k=n/(x1-x0); H=int((y1-y0)*k); m=np.zeros((H,n),np.uint8); P=[np.round((mm(r.coords)[:,:2]-[x0,y1])*[k,-k]*16).astype(np.int32) for g in getattr(sh,'geoms',[sh]) for r in [g.exterior,*g.interiors]]; cv2.fillPoly(m,P,255,cv2.LINE_AA,4); return m.astype(np.float32)/255
def tube(P,r,m,**k): return T.tube(mm(P,float),r,mat=m,**k)

def stage():
    SC.reset(); w,h=(540,360) if DR else (1380,920); S=symbol_at(5.6); S=sa.translate(S,0,0); g=S; bx=g.bounds; print('patch',[round(v,2) for v in bx])
    m=json.load(open(ROOT+'/brand/logo/marks.json'))['symbol']; k=5.6/856.; piv=(0.,(132.8-178.)*k)          # pivot hole relative to the centre of the mark
    S=sa.translate(S,-piv[0],-piv[1]); STR=1.45; S=sa.scale(S,1,STR,origin=(0,0))                          # the microphone stands in the hole; longer in depth because we look from the balcony
    # deck: painted panels, scuffed
    n=1024 if DR else 2048; FX,FY=20.,14.; H=int(n*FY/FX); xx,yy=np.meshgrid((np.arange(n)+.5)/n*FX-FX/2,FY-2-(np.arange(H)+.5)/H*FY-4.8); r=np.random.default_rng(3)
    sx=np.abs((xx+1.22)%2.44-1.22); sy=np.abs((yy+.61)%1.22-.61); seam=np.exp(-(np.minimum(sx,sy)/.008)**2); pid=np.floor((xx+1.22)/2.44)*7+np.floor((yy+.61)/1.22)*13; tone=(np.sin(pid*12.9898)*43758.5453)%1
    sc=np.zeros((H,n),np.float32)
    for i in range(1500 if not DR else 700): p=mm([r.uniform(0,n),r.uniform(0,H)]); a=r.uniform(0,2*pi); l=r.exponential(.35)*n/FX; b=r.normal(0,.6); q=np.linspace(0,1,8); P=p+np.stack([np.cos(a+b*q),np.sin(a+b*q)],1)*(q*l)[:,None]; cv2.polylines(sc,[np.round(P*16).astype(np.int32)],False,float(r.uniform(.15,.9)),1,cv2.LINE_AA,4)
    dust=fbm2(xx,yy,.5,5,6,.6); alb=np.clip(.020+.006*tone+.010*np.clip(dust,0,2)+.030*sc-.012*seam,.004,.2)[...,None]*mm([1,.98,.96]); rough=np.clip(.30+.07*dust+.10*tone+.22*sc,.16,.8)
    tape=(np.abs(xx)<.026)&(yy<-.28)&(yy>-4.7); al=np.where(tape[...,None],mm(hexl('#a8822f'))*(.9+.12*dust[...,None]),alb); rg=np.where(tape,.34,rough)
    t=T._NT('deck'); p=t.n('NewGeometry').outputs['Position']; v=t.vm('ADD',t.vm('MULTIPLY',p,(1/FX,1/FY,0)),(.5,.5-(FY-2-4.8-FY/2)/FY,0)); f=lambda nn,a,c: t.n('TexImage',v,_p=dict(image=image(nn,a,c),extension='EXTEND')).outputs[0]
    hg=np.clip(.6-.5*seam-.12*sc+.05*dust+.25*tape,0,1); t.P(Base_Color=f('da',al.astype(np.float32),True),Roughness=f('dr',rg.astype(np.float32),False),Specular_IOR_Level=.5,Normal=t.n('Bump',Height=f('dh',hg.astype(np.float32),False),Strength=1.,Distance=.006).outputs[0]); d=T.box(FX,9.6,.5,.01,t.m); d.location=(0,.0,-.25)
    # drape
    n=700; x=np.linspace(-10,10,n); z=np.linspace(0,7,30); X,Z=np.meshgrid(x,z,indexing='ij'); Y=4.55+.16*np.sin(X*9+1.3*np.sin(X*1.7)+.12*Z)+.05*np.sin(X*23); T.surface(np.stack([X,Y,Z],-1),mt('drape',Base_Color=(.012,.012,.014),Roughness=.95,Sheen_Weight=.5,Sheen_Roughness=.4,Specular_IOR_Level=.05),smooth=80) if False else T.mesh(np.stack([X,Y,Z],-1).reshape(-1,3),(lambda i: np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4))(np.arange(n*30).reshape(n,30)),mt('drape',Base_Color=(.085,.010,.018),Roughness=.92,Sheen_Weight=.5,Sheen_Roughness=.35,Sheen_Tint=(1.,.35,.4,1.),Specular_IOR_Level=.08),smooth=80)
    # microphone in the open hole
    st=mt('steel',Base_Color=(.32,.32,.33),Metallic=1.,Roughness=.24); bk=mt('blk',Base_Color=(.014,.014,.015),Metallic=.2,Roughness=.38); ch=mt('grille',Base_Color=(.5,.5,.52),Metallic=1.,Roughness=.36)
    b=T.turned([(0,.022),(.03,.034),(.128,.024),(.135,.014),(.135,0),(0,0)],mat=bk); tube([(0,0,.02),(0,0,.86)],.016,st); tube([(0,0,.84),(0,0,.90)],.024,bk); tube([(0,0,.88),(0,0,1.52)],.0115,st)
    A=Matrix.Translation((0,0,1.53))@Matrix.Rotation(math.radians(38),4,'X')@Matrix.Scale(1.35,4); q=T.turned([(0,-.02),(.012,-.02),(.0135,.0),(.0165,.10),(.0225,.125),(.0225,.128),(0,.128)],mat=bk); q.matrix_world=A; s=T.turned([(.0215,.128),(.0255,.134),(.0265,.150),(.0245,.170),(.017,.184),(0,.189)],mat=ch); s.matrix_world=A
    # cable from the stand to the wing
    P=T.smooth_path(mm([(0,.012,1.52),(.03,.06,1.42),(.02,.02,1.2),(.02,.0,.8),(.03,.02,.3),(.12,.10,.03),(.5,.45,.012),(1.2,.3,.012),(1.9,.9,.012),(3.2,1.1,.012),(4.6,2.1,.012),(7.,2.4,.012)],float),500); T.tube(P,.0042,mat=bk)
    q=np.linspace(0,2*pi*5,500); T.tube(np.stack([-4.1+(.27+.008*q)*np.cos(q),.2+(.27+.008*q)*np.sin(q)*.95,.012+.0045*q/2],1),.006,mat=bk)
    # flight cases, one of them stencilled
    from PIL import Image,ImageDraw,ImageFont; im=Image.new('L',(1200,800),0); dd=ImageDraw.Draw(im); f_=ImageFont.truetype(WF+'Grenze-600.ttf',470); dd.text((600,410),'TBA',255,f_,anchor='mm'); M_=np.asarray(im,np.float32)/255; ny=fbm2(*np.meshgrid(np.linspace(0,12,1200),np.linspace(0,8,800)),1.4,9,5,.6); M_=M_*np.clip(1.25-np.clip(ny,0,2)*.55,0,1); M_[:,[*range(424,440)]]*=1
    def case(x,y,z,W_,D_,H_,rz,sten):
        lam=mt('lam',Base_Color=(.028,.028,.031),Roughness=.40,Specular_IOR_Level=.5); al_=mt('alu',Base_Color=(.62,.63,.65),Metallic=1.,Roughness=.33); o=[T.box(W_,D_,H_,.004,lam)]
        for a in(-1,1):
            for b_ in(-1,1): o+=[T.put(T.box(W_,.032,.032,.004,al_),0,a*(D_/2-.012),b_*(H_/2-.012)),T.put(T.box(.032,D_,.032,.004,al_),a*(W_/2-.012),0,b_*(H_/2-.012)),T.put(T.box(.032,.032,H_,.004,al_),a*(W_/2-.012),b_*(D_/2-.012),0)]+[T.put(T.sphere(.030,al_),a*(W_/2-.008),b_*(D_/2-.008),c*(H_/2-.008)) for c in(-1,1)]
        o.append(T.put(T.box(W_,.012,.03,.003,al_),0,-D_/2-.002,H_*.16))
        for a in(-.28,.28): o.append(T.put(T.box(.10,.012,.12,.004,al_),a*W_,-D_/2-.004,H_*.16))
        if sten:
            t=T._NT('st'); p=t.n('TexCoord').outputs['Object']; q=t.n('SeparateXYZ',p); v=t.n('CombineXYZ',t.math('ADD',t.math('DIVIDE',q.outputs[0],W_*.62),.5),t.math('ADD',t.math('DIVIDE',q.outputs[1],W_*.62*2/3),.5),0.).outputs[0]; a_=t.n('TexImage',v,_p=dict(image=image('tba',M_.astype(np.float32),False),extension='CLIP')).outputs[0]; t.P(Base_Color=t.mix(a_,(.028,.028,.031),(.42,.42,.40)),Roughness=.5); s=T.mesh(mm([(-W_*.31,-W_*.62/3,0),(W_*.31,-W_*.62/3,0),(W_*.31,W_*.62/3,0),(-W_*.31,W_*.62/3,0)],float),[(0,1,2,3)],t.m); s.rotation_euler=(pi/2,0,0); s.location=(0,-D_/2-.0015,-H_*.14); o.append(s)
        g=T.group(o); g.location=(x,y,z+H_/2+.0); g.rotation_euler=(0,0,rz); return g
    case(3.05,.55,.12,1.45,.72,.92,-.30,True); case(3.2,.66,1.04,1.02,.62,.44,-.20,False); case(-3.9,2.2,.12,1.2,.62,.95,.42,False)
    for x_,y_,a in ((3.05,.55,-.30),(-3.9,2.2,.42)):
        for u in(-.48,.48):
            for v_ in(-.22,.22): c=T.turned([(0,.02),(.05,.02),(.05,-.02),(0,-.02)],mat=bk); c.rotation_euler=(pi/2,0,a); c.location=(x_+u*math.cos(a)-v_*math.sin(a),y_+u*math.sin(a)+v_*math.cos(a),.055)
    # wedges facing the singer
    for x_,a in ((-1.55,-.28),(1.55,.28)): o=T.solid(sg.Polygon([(-.28,0),(.28,0),(.28,.10),(.02,.42),(-.28,.42)]),.62,.012,3,mat=mt('wedge',Base_Color=(.013,.013,.014),Roughness=.7)); o.matrix_world=Matrix.Translation((x_,-3.7,0))@Matrix.Rotation(a,4,'Z')@Matrix.Rotation(pi/2,4,'Z')@Matrix.Rotation(pi/2,4,'X')@Matrix.Translation((0,0,-.31))
    # the light: a gobo spot high behind the microphone
    LP=mm([0.,3.3,8.2]); N_=1200; b0=S.bounds; R0=max(abs(v) for v in b0)*1.10; gm=shape_mask(S,-R0,-R0,R0,R0,N_)       # what the light should draw on the floor
    ring_=T.solid(sg.box(-9,-9,9,9).difference(sa.scale(S,.5,.5,origin=(0,0))),.002,None if False else .0005,1,mat=mt('gobo',Base_Color=(0,0,0),Roughness=1.)); zg=LP[2]*.5
    ring_.matrix_world=Matrix.Translation(((LP[0])*.5,(LP[1])*.5,zg)); ring_.visible_camera=False; ring_.visible_glossy=False; ring_.visible_diffuse=False; ring_.visible_volume_scatter=False
    lamp('SPOT',LP,(0,0,0),12500,'#eaf0ff',spot_size=math.radians(100),spot_blend=.2,shadow_soft_size=.035)
    lamp('AREA',(0,.0,.05),(0,0,3),260,'#dfe8ff',shape='ELLIPSE',size=2.6,size_y=4.5)                                                    # bounce off the deck
    for x_ in (-6.6,-4.4,-2.2,0.,2.2,4.4,6.6): l=lamp('SPOT',(x_,3.55,.10),(x_*1.02,4.5,3.4),62,'#ff4a55',spot_size=math.radians(74),spot_blend=1.,shadow_soft_size=.08); l.visible_glossy=False
    l=lamp('AREA',(.9,-4.6,3.0),(3.05,.5,.55),58,'#ffe9d2',shape='RECTANGLE',size=.9,size_y=.9,spread=math.radians(38)); l.visible_glossy=False
    l=lamp('AREA',(-6.5,-2.5,4.2),(-3.9,2.2,.6),45,'#dfe8ff',shape='RECTANGLE',size=.9,size_y=.9,spread=math.radians(40)); l.visible_glossy=False
    world((.0010,.0012,.0018)); c=cam((-.85,-10.5,5.35),(.28,-.30,.98),42,w,h); a=SC.shoot(SC.TMP+f'/stage_{MODE}',20 if DR else 40,clamp=3)
    # haze, integrated through the beam
    O,D,_=rays(c,w,h); im=a.astype(np.float32); acc=np.zeros((h,w),np.float32); acc2=acc.copy(); ts=np.linspace(5.0,19,150); dt=ts[1]-ts[0]; j=np.random.default_rng(1).uniform(0,1,(h,w)).astype(np.float32); hit=np.where(D[...,2]<-1e-4,-O[2]/np.minimum(D[...,2],-1e-4),1e3); gb=[cv2.GaussianBlur(gm,(0,0),s) for s in (2.5,7)]
    for t_ in ts:
        tt=t_+j*dt; P=O+tt[...,None]*D; q=(P-LP); k=LP[2]/np.maximum(LP[2]-P[...,2],.25); gx,gy=LP[0]+q[...,0]*k,LP[1]+q[...,1]*k; u,v=((gx+R0)/(2*R0)*N_).astype(np.float32),((R0-gy)/(2*R0)*N_).astype(np.float32); s_=cv2.remap(gb[0],u,v,cv2.INTER_LINEAR,borderValue=0)*(P[...,2]>0)*(tt<hit)*(P[...,2]<LP[2]-.15); r2=(q**2).sum(-1); dn=1+.45*fbm2(P[...,0]+.3*P[...,1],P[...,2]-.2*P[...,1],.42,11,3,.55); acc+=s_*np.clip(dn,.2,2.5)/np.maximum(r2,.5)*dt*4
        rr=np.hypot(P[...,0],P[...,1]-LP[1]*(P[...,2]/LP[2])); acc2+=np.exp(-(rr/2.6)**2)*(P[...,2]>0)*(tt<hit)*np.clip(dn,.3,2)*dt*.02
    blue=mm([.86,.93,1.1],np.float32); im+=acc[...,None]*blue*.50+acc2[...,None]*blue*.030
    M,cd=_; q=(LP-O)@M; ux,uy=(q[0]/-q[2]*cd.lens/36-cd.shift_x+.5)*w,h/2-(q[1]/-q[2]*cd.lens/36-cd.shift_y)*w; print('lamp at',round(ux),round(uy)); np.save(SC.TMP+f'/stage_{MODE}_c.npy',im.astype(np.float16)); y=develop(im,ev=.45,contrast=1.10,warm=.0,cool=.02,glow=.12,grain=.012,black=.002); save(y,f'{W}/stage_{MODE}.png'); print('stage',y.shape,'black',round(float((y.mean(2)<.03).mean()),3),'mean',round(float(y.mean()),3))
def banner():
    from PIL import Image,ImageDraw,ImageFont
    SC.reset(); w,h=(540,360) if DR else (1380,920); BW,BL,TIP=2.0,3.25,.62; R_=260 if DR else 620; PW,PH=int(BW*R_),int((BL+TIP)*R_)
    # artwork: wool felt, sewn twill numbers, one blank strip where a name would go
    ss=2; ft=ImageFont.truetype(WF+'Grenze-600.ttf',int(1.62*R_*ss)); im=Image.new('L',(PW*ss,PH*ss),0); d=ImageDraw.Draw(im); d.text((PW*ss/2,1.60*R_*ss),'12',255,ft,anchor='mm'); num=np.asarray(im.resize((PW,PH),Image.LANCZOS),np.float32)/255
    wm=json.load(open(ROOT+'/brand/logo/marks.json'))['wordmark-noon']; g=T.outline_svg(wm['d'],'evenodd'); k=1.36/491.6; g=sa.affine_transform(g,[k*R_,0,0,-k*R_,(BW-1.36)/2*R_,.50*R_]); wd=np.zeros((PH,PW),np.uint8); P=[np.round(mm(r.coords)*16).astype(np.int32) for q in getattr(g,'geoms',[g]) for r in [q.exterior,*q.interiors]]; cv2.fillPoly(wd,P,255,cv2.LINE_AA,4); wd=wd.astype(np.float32)/255
    yy,xx=np.mgrid[0:PH,0:PW]; X=(xx+.5)/R_-BW/2; Y=(yy+.5)/R_; strip=np.clip((np.minimum(.66-np.abs(X),.135-np.abs(Y-2.78)))*R_+.5,0,1).astype(np.float32)
    tw=np.maximum(np.maximum(num,strip),wd); D_=cv2.distanceTransform((tw>.5).astype(np.uint8),cv2.DIST_L2,5)/R_; edge=np.clip(1-np.abs(D_-.011)/.010,0,1)*(D_>0)*(wd<.5); r=np.random.default_rng(8); felt=sum(a*cv2.GaussianBlur(r.standard_normal((PH,PW)).astype(np.float32),(0,0),s_*R_/620)*s_ for a,s_ in ((1.,.8),(1.,2.2),(.9,7.))); felt/=felt.std(); dg=np.sin((X*1.0+Y*1.0)*2*pi/.0075)*.5+.5
    th=np.sin((np.arctan2(*np.gradient(cv2.GaussianBlur(D_,(0,0),3))[::-1])*0+(X-Y)*2*pi/.012))*.5+.5; gar=mm(hexl('#4c0613')); lim=mm(hexl('#c9c8bf')); fab=gar*(1+.13*felt)[...,None]; twc=lim*(.80+.22*dg*(R_>400)+.0*felt)[...,None]*(1+.03*felt)[...,None]; edc=mm(hexl('#8d9196'))*(.55+.75*th)[...,None]
    col=fab*(1-tw[...,None])+twc*tw[...,None]; col=col*(1-edge[...,None])+edc*edge[...,None]; hem=np.exp(-((np.abs(X)-(BW/2-.045))/.004)**2)*.6; col=col*(1-.5*hem[...,None]); hg=.30+.02*felt+tw*.35*np.clip(D_/.006,0,1)+edge*.25*(.6+.4*th)-hem*.12
    pin=sum(np.exp(-(((X-px)/.006)**2+((Y-2.78)/.006)**2)) for px in np.linspace(-.6,.6,5)); col=col*(1-.8*np.clip(pin,0,1)[...,None]); t=T._NT('felt'); uv=t.n('TexCoord').outputs['UV']; f=lambda n,a_,c: t.n('TexImage',uv,_p=dict(image=image('bn'+n,a_,c),extension='EXTEND')).outputs[0]
    t.P(Base_Color=f('c',np.clip(col,.002,.85).astype(np.float32),True),Roughness=.88,Specular_IOR_Level=.12,Sheen_Weight=.22,Sheen_Roughness=.5,Normal=t.n('Bump',Height=f('h',np.clip(hg,0,1).astype(np.float32),False),Strength=1.,Distance=.012).outputs[0])
    def hang(cx,cy,cz,m,sc=1.,seed=0,amp=1.):
        nu,nv=(90,150) if DR else (170,280); u=np.linspace(0,1,nu); v=np.linspace(0,1,nv); U,V=np.meshgrid(u,v,indexing='ij'); x=(U-.5)*BW; L=BL+TIP*(1-np.abs(2*U-1))**.9; yv=V*L; wv=amp*(.050*np.sin(U*7.0+.7*V+seed)*(.25+.75*V)+.030*np.sin(U*15.+1.9*V+2*seed)*(.45+.55*(1-V))+.045*np.sin(V*3.1+U*1.2+seed)*V); xx_=x*(1-.012*np.abs(np.sin(U*7+.7*V))); Q=np.stack([cx+xx_*sc,cy+wv*sc-.05*V*sc,cz-yv*sc],-1); i=np.arange(nu*nv).reshape(nu,nv); F=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4)
        o=T.mesh(Q.reshape(-1,3),F,m,smooth=80); me=o.data; uvl=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',li); T_=np.stack([U.ravel(),1-(yv.ravel()/(BL+TIP))],1).astype(np.float32); uvl.data.foreach_set('uv',T_[li].ravel()); md=o.modifiers.new('t','SOLIDIFY'); md.thickness=.007*sc; return o
    hang(0,0,0,t.m,1.,.4,1.35); st=mt('steel',Base_Color=(.10,.105,.11),Metallic=.85,Roughness=.42); ga=mt('galv',Base_Color=(.33,.34,.35),Metallic=1.,Roughness=.38); cu=mt('wire',Base_Color=(.22,.22,.23),Metallic=1.,Roughness=.4)
    tube([(-1.12,.0,.03),(1.12,.0,.03)],.024,ga)
    for x in (-.86,.86): tube([(x,0,.03),(x*.98,.05,3.2)],.0042,cu); c=T.box(.05,.07,.09,.006,st); c.location=(x,0,.035)
    # roof: trusses, purlins, deck
    def truss(y,z,x0=-16,x1=16,H_=1.35,bay=1.5,rad=.055):
        tube([(x0,y,z),(x1,y,z)],rad,st); tube([(x0,y-.35,z+H_),(x1,y-.35,z+H_)],rad*.9,st); tube([(x0,y+.35,z+H_),(x1,y+.35,z+H_)],rad*.9,st); n_=int((x1-x0)/bay)
        for i in range(n_):
            xa=x0+i*bay
            for s_ in(-.35,.35): tube([(xa,y,z),(xa+bay/2,y+s_,z+H_)],rad*.5,st,sides=10); tube([(xa+bay/2,y+s_,z+H_),(xa+bay,y,z)],rad*.5,st,sides=10)
    for j,y in enumerate((.05,5.,10.,15.,21.,28.)): truss(y,3.2+.32*j*0,-18,18)
    for x in np.arange(-18,18.1,2.4): tube([(x,-6,4.72),(x,34,4.72)],.05,st,sides=8)
    dk=mt('deck',Base_Color=(.035,.036,.039),Roughness=.75); nx=260; x=np.linspace(-20,20,nx); y=mm([-8,36.]); X2,Y2=np.meshgrid(x,y,indexing='ij'); Z2=4.86+.045*np.sign(np.sin(X2*2*pi/.62)); T.mesh(np.stack([X2,Y2,Z2],-1).reshape(-1,3),(lambda i: np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4))(np.arange(nx*2).reshape(nx,2)),dk,smooth=20)
    # older banners further back, out of focus and unlit enough to stay anonymous
    pl=[mt('p%d'%i,Base_Color=hexl(c),Roughness=.9,Sheen_Weight=.2) for i,c in enumerate(('#2a2d31','#4c0613','#77797a'))]
    for i,(x_,y_) in enumerate(((-4.4,5.),(-1.9,5.05),(4.6,5.),(-7.2,10.),(1.6,10.),(6.9,10.05),(-3.2,15.),(3.6,15.),(8.8,15.))): hang(x_,y_,-.05,pl[(i*2+1)%3],.92,i*1.3); tube([(x_-1.05,y_,-.03),(x_+1.05,y_,-.03)],.02,ga); [tube([(x_+q,y_,-.03),(x_+q,y_,3.2)],.004,cu,sides=6) for q in(-.8,.8)]
    # arena lamps
    gl=T._NT('lampglass'); gl.P(Base_Color='#000000',Emission_Color='#fff3e2',Emission_Strength=26.)
    for x_,y_ in ((-6.3,5.),(-2.9,10.),(5.6,5.),(9.4,10.),(-9.6,10.),(.4,15.),(6.4,15.),(-6.6,21.),(2.9,21.),(-1.6,28.),(8.,28.)):
        q=T.turned([(0,.0),(.20,0),(.22,-.06),(.13,-.36),(.07,-.42),(0,-.42)],mat=st); q.rotation_euler=(pi/2+.0,0,0); q.matrix_world=Matrix.Translation((x_,y_,2.75))@Matrix.Rotation(pi,4,'X'); g_=T.turned([(0,.002),(.185,.002),(.185,-.01),(0,-.01)],mat=gl.m); g_.matrix_world=Matrix.Translation((x_,y_,2.742))@Matrix.Rotation(pi,4,'X'); tube([(x_,y_,3.15),(x_,y_,3.2)],.03,st)
    lamp('SPOT',(-4.8,-6.5,-6.),(0,0,-2.0),4300,'#fff0dc',spot_size=math.radians(38),spot_blend=.7,shadow_soft_size=.12); lamp('AREA',(3.6,2.6,2.2),(0,0,-1.2),210,'#dfe9ff',shape='RECTANGLE',size=1.6,size_y=.6); lamp('AREA',(0,4,-9),(0,6,3),900,'#c8d4e6',shape='RECTANGLE',size=14,size_y=9)
    world((.0015,.0018,.0026)); c=cam((-1.75,-8.2,-5.6),(.60,0,-1.86),47,w,h,f=1.15,foc=9.4); a=SC.shoot(SC.TMP+f'/banner_{MODE}',20 if DR else 40,clamp=4)
    im=a.astype(np.float32); y=develop(im,ev=.35,contrast=1.12,warm=.03,cool=.03,glow=.16,grain=.014,black=.002); save(y,f'{W}/banner_{MODE}.png'); print('banner',y.shape,'black',round(float((y.mean(2)<.03).mean()),3),'mean',round(float(y.mean()),3))
if __name__=='__main__': t=time.time(); globals()[NAME](); print('%.0f s'%(time.time()-t))
