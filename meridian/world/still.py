"""still.py <scene> draft|final   Meridian still lifes. 1 unit = 1 mm, X right, Y away, Z up."""
import sys, os, math, time, numpy as np, cv2
from silver_common import *
import silver_common as SC_, shapely.affinity as sa
NAME=sys.argv[1]; MODE=sys.argv[2] if len(sys.argv)>2 else 'draft'; DR=MODE=='draft'; mm=np.array
rng=np.random.default_rng(12)
def fbm2(X,Y,sc,seed,o=4,g=.5):
    r=np.random.default_rng(seed); out=0; am=1; s=0
    for i in range(o):
        G=r.standard_normal((64,64)).astype(np.float32); q=sc*2**i; out=out+am*cv2.remap(G,np.mod(X*q+17.3*i+31,64).astype(np.float32),np.mod(Y*q+9.1*i+31,64).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP); s+=am*am; am*=g
    return out/math.sqrt(s)
def sheet(w,h,n,f,mat,cx=0,cy=0,smooth=80):
    x=np.linspace(-w/2,w/2,n)+cx; y=np.linspace(-h/2,h/2,int(n*h/w))+cy; X,Y=np.meshgrid(x,y,indexing='ij'); Z=f(X,Y); a,b=X.shape; V=np.stack([X,Y,Z],-1).reshape(-1,3); i=np.arange(a*b).reshape(a,b); F=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4); return T.mesh(V,F,mat,smooth=smooth)
def box_on(D,x,y,z,az0,el0,w,h,L,soft=3.,col=(1,1,1)):
    """a rectangular light in the painted room. angles in degrees: azimuth from +Y clockwise, elevation"""
    az=np.degrees(np.arctan2(x,y)); el=np.degrees(np.arcsin(np.clip(z,-1,1))); da=(az-az0+180)%360-180; k=lambda d,s: 1/(1+np.exp(np.clip((np.abs(d)-s/2)/soft*3,-40,40))); m=k(da*np.cos(np.radians(el0)),w)*k(el-el0,h); return D+m[...,None]*L*mm(col,float)
def finish(a,out,**kw): y=develop(a,**kw); save(y,f'{W}/{out}_{MODE}.png'); print(out,y.shape,'black',round(float((y.mean(2)<.03).mean()),3),'white',round(float((y.mean(2)>.95).mean()),4),'mean',round(float(y.mean()),3))
def light(L_,loc,aim,E,col='#ffffff',size=60,size_y=None,spot=None,blend=.3,cam=False):
    kind='SPOT' if spot else 'AREA'; li=bpy.data.lights.new('l',kind); li.energy=E; li.color=hexl(col)
    if spot: li.spot_size=math.radians(spot); li.spot_blend=blend; li.shadow_soft_size=size
    else: li.shape='RECTANGLE'; li.size=size; li.size_y=size_y or size
    o=bpy.data.objects.new('l',li); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(aim)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=cam; return o

def pendant():
    reset(); w,h=(400,500) if DR else (1040,1300)
    def cloth(X,Y):
        a=3.4*np.abs(np.sin((X*.9+Y*.42)/27+1.1*fbm2(X,Y,.010,5)))**.7+2.2*fbm2(X,Y,.018,7,3,.45)-2; R=np.hypot((X+1)/22,(Y-2)/30); k=1/(1+np.exp((R-1.15)*7)); return a*(1-k)*1.6-3.1*(1-k)*.0+(-.2)*k
    sheet(420,560,220 if DR else 420,cloth,('velvet',dict(color='#3b0510')),0,40)
    g=symbol_at(46.); face=silver('face',angle=0,brush=.85,rough=.25,aniso=.7,scratch=.55,wave=.010,oxide=.0,tarnish=.10); body=silver('body',angle=0,brush=.35,rough=.10,aniso=0,scratch=.8,oxide=.75,reach=1.2,wall=(.3,2.8),tarnish=.25)
    o=T.solid(g,3.9,.62,8,profile='chamfer',mat=body,floor_mat=face); T.put(o,0,0,.25,1.2,-1.6,-9.)
    a=math.radians(-9); top=mm([-math.sin(a),math.cos(a)])*24.0
    def ctrl(s): return [(s*.2,top[1]-6.4,-1.0),(top[0]*.2+s*5.5,top[1]-4.2,.9),(top[0]+s*13,top[1]+7,1.4),(top[0]*1.4+s*20,top[1]+24,1.6),(top[0]*2+s*15,top[1]+47,2.6),(top[0]*3+s*24,top[1]+78,3.),(top[0]*3+s*46,top[1]+120,3.)]
    L=ctrl(-1)[::-1]; R=ctrl(1)[1:]; P=T.smooth_path(mm([*L,*R],float)+[top[0]*.8,0,0],420); P[:,2]+=1.1; T.chain(P,'curb',wire=1.02,mat=silver('ch',rough=.11,brush=0,scratch=.7,oxide=1.,reach=.9,tarnish=.3),wide=1.05)
    x,y,z=env_dirs(384); D=np.ones(x.shape+(3,))*mm([.010,.011,.013]); D+=np.clip(z,0,1)[...,None]**2*.03*mm([.8,.9,1.1])
    D=box_on(D,x,y,z,-52,46,34,46,9.,1.6,(1,.96,.90)); 
    for q in (-52,): D*=np.where((np.abs(((np.degrees(np.arctan2(x,y))-q+180)%360-180)*np.cos(np.radians(46)))<1.0)&(z>.2),.05,1)[...,None]
    D=box_on(D,x,y,z,70,24,16,60,.9,5,(.75,.86,1.1)); D=box_on(D,x,y,z,8,18,70,9,.55,4,(1,.9,.8)); D=box_on(D,x,y,z,175,58,40,22,.5,8,(1,.95,.9)); set_env(D)
    sun(mm([-.72,.50,.52]),3.0,1.6); camera((1.5,4.5,2),430,31,-5,field=66,fstop=7.5,focus=(-2,-6,4),w=w,h=h); a=shoot(TMP+f'/pendant_{MODE}',20 if DR else 36,clamp=6); finish(a,'pendant',ev=.35,contrast=1.12,glow=.06,grain=.013,black=.003)
def room(boxes,floor=.006,top=.02):
    x,y,z=env_dirs(384); D=np.ones(x.shape+(3,))*mm([.9,1.,1.15])*floor+np.clip(z,0,1)[...,None]**2*top*mm([.85,.95,1.1])
    for b in boxes: D=box_on(D,x,y,z,*b)
    set_env(D)
def bumped(name,img_,size,dist,base,metal=1.,rough=.2,coat=1.,cx=0,cy=0,coat_rough=.02,mult=None):
    t=T._NT(name); p=t.n('TexCoord').outputs['Object']; v=t.vm('ADD',t.vm('MULTIPLY',p,(1/size,1/size,0)),(.5-cx/size,.5-cy/size,0)); lo,hi=float(img_.min()),float(np.ptp(img_)); im=t.n('TexImage',v,_p=dict(image=image(name,(img_-lo)/hi),interpolation='Cubic',extension='EXTEND')); h=im.outputs[0]
    col=t.mix(t.map(h,.0,.8),tuple(.30*c for c in hexl(base)),hexl(base)) if mult is None else mult(t,h); t.P(Base_Color=col,Metallic=metal,Roughness=rough,Normal=t.n('Bump',Height=h,Strength=1.,Distance=dist).outputs[0],Coat_Weight=coat,Coat_Roughness=coat_rough,Coat_IOR=1.6); return t.m
def watch():
    from atelier import metal as M
    reset(); w,h=(400,500) if DR else (1040,1300); K=4.0; R=20.; parts=[]
    pol=('silver',dict(rough=.05,hand=.35)); br=('brushed',dict(metal='steel',rough=.26,angle=90)); r=5.
    parts+=[T.solid(T.ngon(r*1.035),.95,.20,10,mat=pol),T.put(T.bezel12(r,.80,.52,pol,('sunray',dict(rough=.26,metal='steel'))),z=.86)]
    n=1536; H=M.guilloche(n,n,n/3.2,'barley',.80,radius_cm=1.6); yy,xx=np.mgrid[0:n,0:n]; q=np.hypot(xx-n/2,yy-n/2)/(n/2); H=np.where(q<.80,H,H[q<.8].mean()); H=np.where(np.abs(q-.80)<.006,H.max()*1.1,H)
    dm=bumped('enamel',H.astype(np.float32),8.0,.024,'#7c1023',1.,.22,.55)
    parts.append(T.turned([(0,0),(4.0,0),(4.0,-.2),(0,-.2)],mat=dm)); T.put(parts[-1],z=1.02); Z=1.02
    import shapely.affinity as sa
    for i in range(12):
        for dx in ((-.17,.17) if i==0 else (0,)):
            o=T.solid(sa.scale(T.lancet(.25,.80 if i%3 else 1.02,0,0),1,-1,origin=(0,0)),.15,None,profile='chisel',slope=.75,mat=pol); a=-30*i; k=math.radians(a); x,y=dx,3.62; T.put(o,x*math.cos(k)-y*math.sin(k),x*math.sin(k)+y*math.cos(k),Z+.01,rz=a); parts.append(o)
    b=T.sphere(.030,pol); me=b.data; bpy.data.objects.remove(b)
    for i in range(60):
        a=2*pi*i/60; o=bpy.data.objects.new('dot',me); bpy.context.scene.collection.objects.link(o); o.location=(3.80*math.sin(a),3.80*math.cos(a),Z+.01); parts.append(o)
    pl=T.solid(sg.box(-.80,-.17,.80,.17).buffer(.03),.10,.035,6,profile='chamfer',mat=pol,floor_mat=('brushed',dict(metal='steel',rough=.22,angle=0))); parts.append(T.put(pl,0,-1.72,Z+.005))
    parts.append(T.put(T.cathedral_hands(3.85,12,0,None,pol,lume=('enamel',dict(color='#cfe8cf')),thick=.10),z=Z+.16))
    L=T.lathe([(0,.62),(.40,.62),(.50,.54),(.50,0),(.28,-.05),(.28,-.4),(0,-.4)],240,mat=pol,flute=lambda t,y,q: q*(1-.055*(np.cos(24*t)>0)*(y>.02)*(y<.5))); L.rotation_euler=(0,0,-pi/2); L.location=(r*1.035,0,.52); parts.append(L)
    g=T.group(parts); g.scale=(K,)*3; g.location=(0,0,0)
    # bracelet: chevron links falling away from the case
    def chev(wd,ht,t): return sg.Polygon([(-wd/2,-ht/2),(0,-ht/2-t),(wd/2,-ht/2),(wd/2,ht/2),(0,ht/2-t),(-wd/2,ht/2)])
    lk=[]
    for sd in (1,-1):
        for i in range(7):
            th=(i*6.1+1.6)/58.; y=22.3+58*math.sin(th); z=-.4-58*(1-math.cos(th)); W0=22.5-.45*i
            for dx,wd in ((0,W0*.40),(-W0*.355,W0*.27),(W0*.355,W0*.27)):
                sh=chev(wd,5.75,1.25*(wd/9)); o=T.solid(sh,3.0,.50,6,profile='chamfer',mat=pol,floor_mat=('brushed',dict(metal='steel',rough=.27,angle=90))); o.location=(dx,sd*y,z-(0 if dx==0 else .25)); o.rotation_euler=(-sd*th,0,0 if sd>0 else pi); lk.append(o)
    st=T.box(400,500,4,.5,('black_marble',dict(rough=.22)) if False else ('leather',dict(color='#0b0a0a',rough=.5))); T.put(st,0,0,-14)
    room([(-46,40,46,34,3.6,7,(1.,.97,.93)),(4,74,60,20,.62,10,(.95,.98,1.05)),(64,30,7,70,5.5,1.5,(.86,.93,1.08)),(-120,18,10,50,1.2,3,(1,.86,.72)),(180,62,50,14,.9,6,(1,1,1))],.004,.02)
    camera((0,.6,3),330,17,0,field=54,fstop=5.,focus=(0,2,5),w=w,h=h); a=shoot(TMP+f'/watch_{MODE}',20 if DR else 36,clamp=8); finish(a,'watch',ev=.55,contrast=1.10,glow=.07,grain=.011,black=.002)
def stone_mat(name,key,size,tint=(1,1,1),bump=1.,rough=.8,step=1,off=(0,0),gain=1.):
    z=np.load(f'{W}/_cache/{key}.npz'); A=np.clip(z['a'][::step,::step]*mm(tint,float)*gain,0,.93).astype(np.float32); H=z['h'][::step,::step]; lo,sp=float(H.min()),float(np.ptp(H)); H=((H-lo)/sp).astype(np.float32); del z
    t=T._NT(name); p=t.n('NewGeometry').outputs['Position']; v=t.vm('ADD',t.vm('MULTIPLY',p,(1/size,)*3),(off[0],off[1],0)); f=lambda n,a,c: t.n('TexImage',v,_p=dict(image=image(name+n,a,c),projection='BOX',projection_blend=.2,extension='REPEAT')).outputs[0]
    grit=t.n('TexNoise',p,Scale=.9,Detail=6,Roughness=.7).outputs[0]; n=t.n('Bump',Height=grit,Strength=1.,Distance=.22).outputs[0]; n=t.n('Bump',Height=f('h',H,False),Strength=1.,Distance=sp*1000*bump,Normal=n).outputs[0]; c=t.mix(t.map(grit,.3,.7),(.80,.79,.78),(1.,1.,1.)); t.P(Base_Color=t.mix(1.,f('a',A,True),c,'MULTIPLY'),Roughness=rough,Specular_IOR_Level=.25,Normal=n); return t.m
def bookcloth(name,c,pitch=.62,depth=.13):
    t=T._NT(name); p=t.n('TexCoord').outputs['Object']; q=t.n('SeparateXYZ',p); k=2*pi/pitch; sn=lambda a: t.math('SINE',t.math('MULTIPLY',a,k)); xy=t.math('ADD',q.outputs[0],0.); zz=t.math('ADD',q.outputs[1],q.outputs[2]); wob=t.math('MULTIPLY',t.n('TexNoise',p,Scale=.35,Detail=3).outputs[0],.5)
    a=t.math('ABSOLUTE',sn(t.math('ADD',xy,wob))); b=t.math('ABSOLUTE',sn(t.math('ADD',zz,wob))); h=t.math('MULTIPLY',t.math('ADD',a,b),.5); slub=t.n('TexNoise',t.vm('MULTIPLY',p,(.06,1.6,1.6)),Scale=1.,Detail=3).outputs[0]; h2=t.math('ADD',h,t.math('MULTIPLY',slub,.5)); base=hexl(c)
    t.P(Base_Color=t.mix(t.map(h2,.3,1.2),tuple(.45*v for v in base),tuple(1.25*v+.002 for v in base)),Roughness=.72,Specular_IOR_Level=.3,Sheen_Weight=0.,Normal=t.n('Bump',Height=h2,Strength=1.,Distance=depth).outputs[0]); return t.m
def relief(mask_fn,w,h,n,depth,soft,mat,edge=0.):
    """flat panel w x h with a pressed-in picture. mask_fn(X,Y) -> 0..1"""
    return sheet(w,h,n,lambda X,Y: -depth*mask_fn(X,Y)-edge*np.maximum(np.clip((np.abs(X)-w/2+edge*1.6)/(edge*1.6),0,1)**2,np.clip((np.abs(Y)-h/2+edge*1.6)/(edge*1.6),0,1)**2) if edge else -depth*mask_fn(X,Y),mat,smooth=40)
def raster(shape,X,Y,soft):
    import shapely; P=shapely.points(X.ravel(),Y.ravel()); d=shapely.distance(shape,P); return np.clip(1-d.reshape(X.shape)/soft,0,1)
def box():
    reset(); w,h=(540,360) if DR else (1380,920); garnet='#47030f'; Bw,Bd,Bh,Lh=380.,300.,92.,34.
    st=stone_mat('ledge','floor',2400.,(1.06,1.04,1.0),.55,.8,2,(.31,.12),1.25); wl=stone_mat('wallb','ashlar',2600.,(1.05,1.02,.98),1.,.85,2,(.1,.2),1.15)
    sheet(4200,3000,4,lambda X,Y:X*0,st,0,300); b=T.box(5200,40,2600,6,wl); b.location=(0,1250,1000)
    cl=bookcloth('cloth',garnet); lo=T.box(Bw-5,Bd-5,Bh-Lh+4,1.6,cl); lo.location=(0,0,(Bh-Lh+4)/2); lid=T.box(Bw,Bd,Lh-1.6,1.4,cl); lid.location=(0,0,Bh-Lh+2.6+(Lh-1.6)/2)
    phi=math.radians(45); Y0=-Bd/2+44; top=Bh+2.2                       # the root of the shadow-caster
    def hours(X,Y):
        m=np.zeros_like(X); x=X; y=Y-Y0; r=np.hypot(x,y)
        for k in range(-6,7):
            th=math.atan2(math.sin(phi)*math.sin(math.radians(15*k)),math.cos(math.radians(15*k))); d=np.abs(x*math.cos(th)-y*math.sin(th)); al=x*math.sin(th)+y*math.cos(th); w_=.75 if k%3 else 1.15; end=np.minimum((Bw/2-20)/max(abs(math.sin(th)),1e-3),(Bd/2-Y0-20)/max(math.cos(th),1e-3)); m=np.maximum(m,np.clip((w_-d)/.45+.5,0,1)*(al>34)*(al<end)*(k!=0))
        return m
    s=relief(hours,Bw-.6,Bd-.6,500 if DR else 1500,1.15,.5,cl,1.1); s.location=(0,0,top)
    S=symbol_at(42.); b_=S.bounds; S=sa.translate(S,-(b_[0]+b_[2])/2,-(b_[1]+b_[3])/2-1.); f=relief(lambda X,Y: np.where(np.abs(X)<30,raster(S,np.clip(X,-30,30),Y,.6),0),Bw-6,Bh-Lh-2,900 if DR else 2200,1.9,.5,cl); f.rotation_euler=(pi/2,0,0); f.location=(0,-(Bd-5)/2-1.35,(Bh-Lh)/2+.4)
    br=T.box(2.6,Bd-1,1.0,.25,('brushed',dict(metal='gold',color='#a57c2c',rough=.24,angle=0))); br.location=(0,0,top-.02); b2=T.box(2.6,1.,Lh-3,.25,('brushed',dict(metal='gold',color='#a57c2c',rough=.24,angle=0))); b2.location=(0,-Bd/2-.2,Bh-Lh/2+1)
    ag=silver('ag',brush=.6,rough=.16,aniso=.4,scratch=.6,oxide=.2,tarnish=.05); L=118.
    g=T.solid(handshape(L,15.,3.),2.2,.5,6,profile='chamfer',mat=ag); g.matrix_world=Matrix.Translation((0,Y0,top-.6))@Matrix.Rotation(phi,4,'X')@Matrix.Translation((0,0,-1.1))
    q=sg.Polygon([(Y0+34,0),(Y0+42,0),(Y0+62,60),(Y0+58.5,57)]); 
    r2=T.solid(T.ngon(11.).difference(sg.box(-8.2,-1.6,8.2,2.6)),1.7,.45,5,profile='chamfer',mat=ag); r2.location=(0,Y0,top-.1)
    dec=math.radians(-6); Hh=math.radians(17.5); sa_=math.sin(phi)*math.sin(dec)+math.cos(phi)*math.cos(dec)*math.cos(Hh); al=math.asin(sa_); az=math.asin(math.cos(dec)*math.sin(Hh)/math.cos(al)); D=mm([-math.sin(az)*math.cos(al),-math.cos(az)*math.cos(al),math.sin(al)]); print('sun altitude %.0f azimuth %.0f'%(math.degrees(al),math.degrees(az)))
    x,y,z=env_dirs(256); sky=np.clip(z,0,1)[...,None]; set_env((mm([.30,.42,.62])*(.55+.45*sky)+mm([.5,.42,.34])*(1-sky)**6*.5)*.62*np.where(z>-.02,1,.25)[...,None]); sun(D,5.2,.55,'#ffe9cd')
    camera((14,-2,46),1250,54,24,field=540,fstop=11,focus=(0,-60,70),w=w,h=h); a=shoot(TMP+f'/box_{MODE}',16 if DR else 36,clamp=6); finish(a,'box',ev=-.05,contrast=1.18,glow=.04,grain=.011,sat=1.02)
def handshape(L,wd,hole): return sg.Polygon([(-wd*.44,0),(-wd*.5,L*.06),(-wd*.38,L*.14),(-wd*.035,L),(wd*.035,L),(wd*.38,L*.14),(wd*.5,L*.06),(wd*.44,0)]).difference(T.disc(hole,0,L*.075))
def hardware():
    reset(); w,h=(540,360) if DR else (1380,920)
    n=240 if DR else 700; t=T._NT('slab'); p=t.n('NewGeometry').outputs['Position']; N=lambda sc,de=5,ro=.6: t.n('TexNoise',p,Scale=sc,Detail=de,Roughness=ro).outputs[0]
    a_,b_,c_=N(.022,6,.62),N(.35,6,.7),N(1.6,4,.7); vo=t.n('TexVoronoi',t.vm('MULTIPLY',p,(.16,.16,.16)),_p=dict(feature='SMOOTH_F1')).outputs[0]; pit=t.map(b_,.30,.36); k=t.math('ADD',t.math('MULTIPLY',a_,.75),t.math('MULTIPLY',c_,.25)); col=t.mix(t.map(k,.36,.64),(.017,.018,.020),(.046,.047,.050)); col=t.mix(t.map(vo,.0,.16),t.mix(.45,col,(.13,.13,.128)),col); col=t.mix(pit,(.008,.008,.009),col)
    t.P(Base_Color=col,Roughness=t.map(k,.3,.7,.52,.66),Specular_IOR_Level=.35,Normal=t.n('Bump',Height=pit,Strength=1.,Distance=.28,Normal=t.n('Bump',Height=c_,Strength=1.,Distance=.07).outputs[0]).outputs[0]); st=t.m
    sheet(420,320,n,lambda X,Y: -1.1*np.exp(-(Y/1.75)**6)+.10*fbm2(X,Y,.05,3),st)
    br=T.box(420,2.9,1.2,.3,('brushed',dict(metal='gold',color='#8f6a22',rough=.30,angle=0))); br.location=(0,0,-.75)
    ag=silver('ag1',angle=90,brush=.7,rough=.17,aniso=.5,scratch=.7,oxide=.55,reach=1.2,tarnish=.14); ps=silver('ag2',brush=.15,rough=.075,aniso=0,scratch=.8,oxide=.85,reach=1.0,tarnish=.12,wave=.006); ant=silver('ag3',brush=0,rough=.16,aniso=0,scratch=.8,oxide=1.,reach=1.5,grain=.010,tarnish=.2)
    ox=(lambda t:(t.P(Base_Color=(.012,.012,.013),Metallic=.6,Roughness=.45),t.m)[1])(T._NT('ox'))
    def logo(shape,z0,ch,sym,x,y,a,face=None,lift=.75):   # a plate with the TWELVE cut right through it over a blackened floor
        at(T.solid(shape,z0,ch,8,profile='chamfer',mat=ps,floor_mat=ox),x,y,0,a); 
        return at(T.solid(shape.buffer(-ch*.98,join_style='mitre').difference(sym),lift,.10,4,profile='chamfer',mat=ps,floor_mat=face or ag),x,y,0,a)
    def at(o,x,y,z=0.,rz=0.,rx=0.,ry=0.): T.put(o,x,y,z,rx,ry,rz); return o
    # belt buckle: two lancets back to back round a bar, with a hand for a prong
    fr=sa.translate(sa.rotate(T.lancet(44,33,0,0,.9),-90,origin=(0,0)),0,0); fr=fr.union(sa.scale(fr,-1,1,origin=(0,0))); inn=fr.buffer(-6.2,join_style='mitre'); at(T.solid(fr.difference(inn),5.2,None,8,profile='chisel',slope=.62,mat=ps),-64,30,.1,4); at(T.tube([(0,-23,3.2),(0,23,3.2)],1.7,mat=ps),-64,30,0,4)
    p=T.solid(handshape(31,6.4,1.),2.2,.5,6,profile='chamfer',mat=ag); at(p,-65.5,30,3.4,-86,0,0)
    # signet ring standing on its band
    t_=np.linspace(0,2*pi,140); prof=np.stack([10.6*np.cos(t_),0*t_,10.6*np.sin(t_)+10.6+1.4],1)[:-1]; band=T.tube(prof,1.55+1.5*np.clip(np.sin(t_[:-1]),0,1)**3,closed=True,sides=28,mat=ps); at(band,-6,31,0,-24)
    a=T.solid(T.ngon(9.4),3.2,.9,8,profile='chamfer',mat=ps,floor_mat=ox); at(a,-6,31,22.2,-24,7,-9); b=T.solid(T.ngon(8.5).difference(symbol_at(12.6)),.8,.1,4,profile='chamfer',mat=ps,floor_mat=ag); at(b,-6-.5,31-.4,25.35,-24,7,-9)
    # padlock
    bd=T.solid(T.ngon(12.5),8.5,1.3,8,profile='chamfer',mat=ps,floor_mat=ag); at(bd,35,24,.1,-10); u=np.linspace(0,pi,60); sh=np.stack([7.4*np.cos(u),7.4*np.sin(u)+9.5+4,0*u+4.4],1); sh=np.vstack([[7.4,8,4.4],sh,[-7.4,8,4.4]]); at(T.tube(sh,1.75,mat=ps),35,24,.1,-10)
    kh=T.solid(T.disc(1.7,0,1.2).union(sg.Polygon([(-.8,1),(.8,1),(1.5,-3.6),(-1.5,-3.6)])),.3,.05,4,mat=('matte',dict(color='#050505'))); at(kh,35,24,8.55,-10)
    # cufflinks
    for x,y,a in ((72,36,14),(88,24,-28)):
        ov=sa.scale(T.disc(1.),9.6,7.1); at(T.solid(ov,2.2,.8,8,profile='chamfer',mat=ps,floor_mat=ox),x,y,5.6,a,3,-5); at(T.solid(ov.buffer(-.8).difference(symbol_at(9.4)),.7,.1,4,profile='chamfer',mat=ps,floor_mat=ag),x,y,7.75,a,3,-5); at(T.tube([(0,0,0),(0,0,5.8)],1.3,mat=ps),x,y,0,a); at(T.solid(sa.scale(T.disc(1.),7.,2.2),1.8,.5,6,mat=ps),x,y,.05,a+70)
    # zip pullers: the hand itself
    for x,a in ((-88,4),(-74,-7)):
        at(T.solid(handshape(37,9.,1.75),2.3,.55,6,profile='chamfer',mat=ps,floor_mat=ag),x,-47,.1,a); k=math.radians(a); c=mm([x,-47])+37*.075*mm([-math.sin(k),math.cos(k)])-mm([-math.sin(k),math.cos(k)])*3.2; q=np.linspace(0,2*pi,60)[:-1]; at(T.tube(np.stack([0*q+.6*np.sin(q),4.2*np.cos(q),1.3+1.0*np.sin(q)],1),.62,closed=True,mat=ps),c[0],c[1],.6,a)
    # snaps
    for x,y,a in ((-48,-20,8),(-46,-44,-11),(-24,-32,21)):
        at(T.turned([(0,0),(5.2,0),(5.2,1.2),(3.6,1.6),(3.6,2.4),(0,2.4)],mat=ps),x,y,0); tl=dict(rx=(a%5-2)*1.6,ry=-4-(a%3)); at(T.solid(T.ngon(9.4),2.0,.8,8,profile='chamfer',mat=ps,floor_mat=ox),x,y,2.0,a,**tl); at(T.solid(T.ngon(8.6).difference(symbol_at(12.6)),.75,.1,4,profile='chamfer',mat=ps,floor_mat=ag),x,y,3.95,a,**tl)
    # cord tips
    for x,a in ((4,3),(17,-5)):
        o=T.lathe([(0,0),(3.1,0),(3.3,.8),(3.3,3.4),(2.7,3.9),(3.1,4.5),(3.3,5.4),(.65,35),(0,35.6)],12,mat=ps,crease=20); o.rotation_euler=(0,0,0); at(o,x,-50,3.2,a,0,0)
    # rivets: one hand cut in a round head
    for x,y,a in ((40,-20,4),(52,-30,-7),(39,-40,10)):
        hd=T.disc(4.7).difference(sa.translate(handshape(7.0,2.3,.62),0,-2.9)); at(T.solid(hd,2.0,.75,8,mat=ps),x,y,.05,a); at(T.turned([(0,0),(4.4,0),(4.4,.7),(0,.7)],mat=ant),x,y,0)
    # key
    k=T.key(10,ps); k.scale=(5.2,)*3; k.location=(82,-32,2.2); k.rotation_euler=(0,0,math.radians(-14))
    room([(-64,46,60,36,1.5,9,(.90,.96,1.08)),(105,40,46,50,.32,10,(1.,.92,.82)),(20,80,40,16,.55,9,(.95,.98,1.04))],.035,.10)
    al,az=math.radians(23),math.radians(-68); sun(mm([math.sin(az)*math.cos(al),math.cos(az)*math.cos(al)*.55,math.sin(al)]),6.0,.6,'#ffe2bd'); camera((1,0,3),620,24,0,field=205,fstop=9,focus=(0,-8,3),w=w,h=h); a=shoot(TMP+f'/hardware_{MODE}',16 if DR else 36,clamp=6); finish(a,'hardware',ev=.22,contrast=1.10,glow=.06,grain=.011)
WF=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../webfonts/'
def mark_shape(k):
    import json; m=json.load(open(ROOT+'/brand/logo/marks.json'))[k]; return T.outline_svg(m['d'],'evenodd')
def fill_mask(shape,W_,H_,ss=4):
    """shapely shape already in pixel coords (y down) -> 0..1 mask"""
    m=np.zeros((H_*ss,W_*ss),np.uint8); P=[]
    for g in getattr(shape,'geoms',[shape]): P+= [np.round(np.array(r.coords)*ss*16).astype(np.int32) for r in [g.exterior,*g.interiors]]
    cv2.fillPoly(m,P,255,cv2.LINE_8,4); return cv2.resize(m,(W_,H_),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def weave(mask,cell,warp,weft,seed=1):
    """damask from a cell mask (ends x picks): satin ground, picture in the weft. returns rgb (linear), height 0..1"""
    H_,W_=mask.shape; r=np.random.default_rng(seed); i,j=np.meshgrid(np.arange(W_),np.arange(H_)); sat=((j*2+i)%5==0); up=np.where(mask>.5,sat,~sat)   # True: warp thread on top
    K=cell; yy,xx=np.mgrid[0:H_*K,0:W_*K]; ci,cj=xx//K,yy//K; fx,fy=(xx%K+.5)/K,(yy%K+.5)/K; U=up[cj,ci]; jit=r.normal(0,.07,W_)[ci]; jf=r.normal(0,.07,H_)[cj]
    ab=lambda dj,di: up[np.clip(cj+dj,0,H_-1),np.clip(ci+di,0,W_-1)]
    ew=np.where(fy<.5,np.where(ab(-1,0),1,np.sin(fy*pi)**.6),np.where(ab(1,0),1,np.sin(fy*pi)**.6)); ef=np.where(fx<.5,np.where(~ab(0,-1),1,np.sin(fx*pi)**.6),np.where(~ab(0,1),1,np.sin(fx*pi)**.6))
    hw=np.sqrt(np.clip(1-(2*fx-1)**2,0,1))*(.45+.55*ew); hf=np.sqrt(np.clip(1-(2*fy-1)**2,0,1))*(.45+.55*ef); h=np.where(U,hw,hf); tw=np.where(U,np.sin((yy*1.0+xx*2.2)/K*2*pi/1.15),np.sin((xx*1.0+yy*2.2)/K*2*pi/1.15))*.05
    fig=(mask>.5)[cj,ci]; c=np.where(U[...,None],mm(warp)*(1+jit)[...,None],np.where(fig[...,None],mm(weft)*(1+jf)[...,None],mm(warp)*1.25*(1+jf)[...,None])); c=c*(.35+.65*h)[...,None]*(1+tw)[...,None]; return c.astype(np.float32),(h+tw).astype(np.float32)
def pic(name,col,hgt,w,h,dist,rough=.55,spec=.4,sheen=0.,normal=None,cx=0,cy=0,metal=None):
    t=T._NT(name); p=t.n('TexCoord').outputs['Object']; v=t.vm('ADD',t.vm('MULTIPLY',p,(1/w,1/h,0)),(.5-cx/w,.5-cy/h,0)); f=lambda n,a,c: t.n('TexImage',v,_p=dict(image=image(name+n,a,c),extension='EXTEND')).outputs[0]
    n=t.n('Bump',Height=f('h',hgt,False),Strength=1.,Distance=dist).outputs[0]; k=dict(Base_Color=f('c',col,True),Roughness=rough,Specular_IOR_Level=spec,Normal=n)
    if sheen: k.update(Sheen_Weight=sheen,Sheen_Roughness=.5)
    if metal is not None: k['Metallic']=f('m',metal,False)
    t.P(**k); return t.m
def label():
    import atelier.ink; I=sys.modules['atelier.ink']
    reset(); w,h=(540,360) if DR else (1380,920); FW,FH=230.,170.
    nc=lambda x: x*x/250.                                       # the neck seam curves up to both sides
    # --- fleece: rib collar above the seam, brushed jersey under it
    P=60 if DR else 130; W_,H_=int(FW/10*P),int(FH/10*P); zz=np.zeros((H_,W_),np.float32)+.012*cv2.resize(np.random.default_rng(3).standard_normal((9,12)).astype(np.float32),(W_,H_),interpolation=cv2.INTER_CUBIC); kn=I._knit_k(W_,H_,1./P,zz,zz,.105,.082,0); kn=(kn-kn.min())/np.ptp(kn); x=(np.arange(W_)+.5)/W_*FW-FW/2; y=FH/2-(np.arange(H_)+.5)/H_*FH; X,Y=np.meshgrid(x,y); V=Y-nc(X)-10
    rib=.5+.5*np.cos(2*pi*(X*(1+V/250.))/3.1); inr=np.clip(V/1.6,0,1); hg=kn*(1-inr*.35)+0*rib; mar=np.random.default_rng(4).standard_normal((H_,W_)).astype(np.float32); mar=cv2.GaussianBlur(mar,(0,0),P*.006,sigmaY=P*.05); mar/=mar.std(); base=mm(hexl('#c9cbc6')); col=base*(np.clip(.60+.50*kn,0,1.1)*(1+.10*mar))[...,None]; col=np.clip(col,.01,.85).astype(np.float32)
    cloth=pic('knit',col,hg.astype(np.float32),FW,FH,.34,.92,.12,.12)
    def shape(X,Y):
        V=Y-nc(X)-10; q=np.clip(V/26.,0,1.35); bulge=5.2*np.sqrt(np.clip(1-(2*np.clip(q,0,1)-1)**2,0,1))**1.1-22*np.clip(q-1,0,1)**1.4; r=.62*(.5+.5*np.cos(2*pi*(X*(1+V/250.))/3.1))*np.clip(V/2.2,0,1)
        f=3.6*np.exp(-((X*.55+Y*.84+46)/15)**2)+2.6*np.exp(-((X*.80-Y*.60-78)/12)**2)+1.4*fbm2(X,Y,.012,3,3); body=f*np.clip(-V/14,0,1)-.8*np.exp(-(V/1.5)**2)+1.1*np.exp(-((V+3.2)/2.6)**2); return np.where(V>0,bulge+r-.4,body)
    n=460 if DR else 1100; sheet(FW,FH,n,shape,cloth,smooth=80)
    zs=lambda x,y: float(shape(mm([[x]],float),mm([[y]],float))[0,0])
    th=lambda c,ro=.5: (lambda t: (t.P(Base_Color=hexl(c),Roughness=ro,Specular_IOR_Level=.5,Sheen_Weight=.3,Sheen_Roughness=.4),t.m)[1])(T._NT('th'+c))
    cream=th('#b9bbb5'); garn=th('#5a0b1a'); gold=(lambda t:(t.P(Base_Color=hexl('#b98f36'),Roughness=.42,Metallic=.25,Specular_IOR_Level=.6),t.m)[1])(T._NT('gold'))
    def stitch(a,b,rad,m,lift=.35,k=9):
        a,b=mm(a,float),mm(b,float); q=np.linspace(0,1,k); xy=a+(b-a)*q[:,None]; z=mm([zs(*p) for p in xy]); z=np.maximum(z,z[0]+(z[-1]-z[0])*q)+lift*np.sin(q*pi)**.6-.12; return T.tube(np.c_[xy,z],rad*(.55+.45*np.sin(q*pi)**.35),sides=10,mat=m)
    for dv in (-2.6,2.9):
        xs=np.arange(-100,100,3.0)
        for a in xs: stitch((a+.25,10+nc(a+.25)+dv),(a+2.75,10+nc(a+2.75)+dv),.30,cream)
    # --- main label
    LW,LH=66.,25.; pit=.21; ex,ey=int(LW/pit),int(LH/pit); wm=mark_shape('wordmark-small'); k=(LW-15.)/524.6; g=sa.affine_transform(wm,[k,0,0,k,-262.3*k,50*k]); g=sa.affine_transform(g,[1/pit,0,0,-1/pit,ex/2,ey/2]); m=fill_mask(g,ex,ey); m=np.pad(m,0); C=6 if DR else 9
    c,hh=weave(m,C,hexl('#64061a'),mm(hexl('#d9d8d2'))*.92,3); L_=pic('lab',c,hh,LW,LH,.13,.46,.34,.03); cy=-20.
    def lz(X,Y): u=np.clip(1-(np.abs(X)/(LW/2))**2,0,1); return shape(X,Y+cy)+.45+1.0*u**.7
    o=sheet(LW,LH,160,lz,L_); o.location=(0,cy,.15)
    for sx in (-1,1):
        for i in range(10): yy=cy-LH/2+1.7+i*2.42; stitch((sx*(LW/2-1.5),yy),(sx*(LW/2-1.5),yy+1.9),.24,garn,1.05)
    # --- size tab, tucked under the lower edge
    TW,TH=15.,17.; ex,ey=int(TW/pit),int(TH/pit); from PIL import Image,ImageDraw,ImageFont; im=Image.new('L',(ex*6,ey*6),0); d=ImageDraw.Draw(im); f1=ImageFont.truetype(WF+'Grenze-600.ttf',int(6*6.6/pit)); f2=ImageFont.truetype(WF+'YsabeauOffice-600.ttf',int(6*3.4/pit)); d.text((ex*3,ey*6*.45),'L',255,f1,anchor='mm'); d.text((ex*3,ey*6*.80),'0°',255,f2,anchor='mm'); mt=np.asarray(im.resize((ex,ey),Image.BOX),np.float32)/255
    c,hh=weave(mt,C,hexl('#64061a'),mm(hexl('#d9d8d2'))*.92,5); ty=cy-LH/2-TH/2+3.2; o=sheet(TW,TH,60,lambda X,Y: shape(X,Y+ty)+.35+.9*np.clip((TH/2-Y)/TH,0,1)**2,pic('tab',c,hh,TW,TH,.13,.46,.34,.03)); o.location=(0,ty,.05)
    # --- the house signature: one vertical bar of gold thread across the seam
    for i in range(60): v=-8.5+i*.42; j=rng.normal(0,.05); s_=1 if i%2 else -1; stitch((-1.25+j,10+v+.12*s_),(1.25+j,10+v-.12*s_),.25,gold,.75,7)
    room([(-60,50,60,40,.9,8,(.92,.97,1.05)),(100,40,60,50,.20,10,(1.,.93,.86))],.05,.20); al,az=math.radians(27),math.radians(-52); sun(mm([math.sin(az)*math.cos(al),math.cos(az)*math.cos(al),math.sin(al)]),4.2,1.1,'#fff0da')
    camera((1.5,-7,2),430,33,6,field=112,fstop=8.5,focus=(0,-16,2),w=w,h=h); a=shoot(TMP+f'/label_{MODE}',16 if DR else 36,clamp=5); finish(a,'label',ev=.0,contrast=1.14,glow=.02,grain=.011)
def tag():
    reset(); w,h=(400,500) if DR else (1040,1300); CW,CH,CT=64.,122.,1.7; R_=12 if DR else 24; PW,PH=int(CW*R_),int(CH*R_)
    from PIL import Image,ImageDraw,ImageFont; im=Image.new('L',(PW*2,PH*2),0); d=ImageDraw.Draw(im); q=2*R_; F=lambda n,s_: ImageFont.truetype(WF+n+'.ttf',int(round(s_*q))); T1=lambda x,y,s_,f,a='ls': d.text((x*q,y*q),s_,255,f,anchor=a)
    x0=7.; T1(x0,54.6,'Grand',F('Grenze-600',9.7)); T1(x0,63.4,'Complication',F('Grenze-600',9.7)); f=F('YsabeauOffice-400',3.6); fb=F('YsabeauOffice-600',3.55)
    for i,(a,b) in enumerate((('Garment','Oversized tee'),('Hour','High noon, 12:00'),('Latitude','0°'),('Cloth','Cotton, 280 gsm'),('Number','MRD-OT-1200-0'))): yy=77.5+i*5.5; T1(x0,yy,a,f); T1(27.,yy,b,fb)
    T1(x0,113.2,'Checked at noon by',f); d.rectangle([int(35.5*q),int(113.6*q),int((CW-7)*q),int(113.6*q+.18*q)],fill=255)
    m=np.asarray(im.resize((PW,PH),Image.LANCZOS),np.float32)/255; wm=mark_shape('wordmark-noon'); k=(CW-14)/491.6; g=sa.affine_transform(wm,[k*R_,0,0,-k*R_,x0*R_,(33.0)*R_]); m=np.maximum(m,fill_mask(g,PW,PH))
    seal=mark_shape('seal-am'); k=19./1488; g=sa.affine_transform(seal,[k*R_,0,0,-k*R_,(CW-7-9.2)*R_,97.*R_]); sl=fill_mask(g,PW,PH)*0
    yy,xx=np.mgrid[0:PH,0:PW]; X=(xx+.5)/R_; Y=(yy+.5)/R_; foil=((np.abs(X-CW/2)<.42)&(Y>14.)&(Y<24.5)).astype(np.float32)+((np.abs(X-CW/2)<.42)&(Y<6.4)).astype(np.float32); foil=cv2.GaussianBlur(foil,(0,0),.05*R_)
    r=np.random.default_rng(2); pap=sum(cv2.GaussianBlur(r.standard_normal((PH,PW)).astype(np.float32),(0,0),s_*R_)*s_*a for s_,a in ((.05,1.),(.16,1.6),(.5,1.2))); pap=pap/pap.std(); press=cv2.GaussianBlur(np.maximum(m,foil),(0,0),.07*R_); hgt=.5+.035*pap*(1-press)-.5*press; ink=np.clip(m*1.02-(pap>1.9)*.25*m,0,1)[...,None]; paper=mm(hexl('#e9e8e1'))*(1+.018*pap)[...,None]; col=paper*(1-ink)+mm(hexl('#15161a'))*ink; col=col*(1-foil[...,None])+mm(hexl('#b98d34'))*foil[...,None]
    pm=pic('card',np.clip(col,0,.95).astype(np.float32),np.clip(hgt,0,1).astype(np.float32),CW,CH,.32,.75,.25,0.,metal=foil)
    out=sg.box(-CW/2,-CH/2,CW/2,CH/2).buffer(-1.2).buffer(1.2); hole=T.disc(2.5,0,CH/2-10.); edge=T.solid(out.difference(hole),CT,.35,5,profile='chamfer',mat=('matte',dict(color='#e4e3dc')),floor_mat=pm); eye=T.turned([(2.05,0),(2.05,.55),(2.4,.75),(3.6,.55),(3.75,.05),(3.75,0)],mat=silver('ey',brush=0,rough=.09,oxide=.6,reach=.8)); eye.location=(0,CH/2-10.,CT)
    g_=T.group([edge,eye]); g_.location=(-2,-3,1.0); g_.rotation_euler=(math.radians(.9),math.radians(1.2),math.radians(7))
    c2=T.solid(out.difference(hole),CT,.35,5,profile='chamfer',mat=bookcloth('b2','#47030f',.5,.10)); c2.location=(16,13,.0-1.2); c2.rotation_euler=(0,0,math.radians(-9))
    under=sheet(520,620,260 if DR else 520,lambda X,Y: 1.6*fbm2(X,Y,.010,8,3,.45)*np.clip((np.hypot(X/60,Y/85)-.9)*1.6,0,1)-1.35,('leather',dict(color='#0d0c0d',rough=.46)))
    a=math.radians(7); H0=mm([-2-math.sin(a)*(CH/2-10),-3+math.cos(a)*(CH/2-10),3.2]); wax=(lambda t:(t.P(Base_Color=hexl('#0c0c0e'),Roughness=.42,Specular_IOR_Level=.5,Normal=t.n('Bump',Height=t.n('TexNoise',t.n('TexCoord').outputs['Object'],Scale=2.2,Detail=2).outputs[0],Strength=1.,Distance=.12).outputs[0]),t.m)[1])(T._NT('wax'))
    c1=T.smooth_path(mm([H0+[0,0,-3.4],H0+[.2,.6,.6],H0+[3.,5.,1.5],H0+[11,16,1.],H0+[13,40,.6],H0+[-8,70,.6]],float),160); T.tube(c1,.85,mat=wax)
    c3=T.smooth_path(mm([H0+[.3,-.4,-3.3],H0+[.9,.2,.7],H0+[6,2.6,1.5],H0+[20,-2.5,1.0],H0+[34.5,-11.5,.5],H0+[43.,-25,-1.0],H0+[46.2,-40,-1.55]],float),240); T.tube(c3,.85,mat=wax); e=c3[-1]; dv=c3[-1]-c3[-4]; ps=silver('ps',brush=0,rough=.10,aniso=0,scratch=.7,oxide=.8,reach=.9)
    o=T.lathe([(0,0),(1.5,0),(1.6,.5),(1.6,2.),(1.25,2.3),(1.5,2.7),(1.6,3.2),(.32,17.5),(0,17.8)],12,mat=ps,crease=20); o.location=tuple(e+[0,0,.2]); o.rotation_euler=(0,0,math.atan2(-dv[0],dv[1]))
    # window light: two tall lancets cut into a card in front of the sun
    al,az=math.radians(38),math.radians(-48); D=mm([math.sin(az)*math.cos(al),math.cos(az)*math.cos(al),math.sin(al)]); sun(D,6.5,.9,'#ffeccf'); L=sg.box(-420,-420,420,420)
    for x in (-37,37): L=L.difference(T.lancet(58,330,x,-150))
    L=L.difference(sg.box(0,0,.1,.1)); gb=T.solid(L,1.,None if False else .1,2,mat=('matte',dict(color='#000000'))); gb.matrix_world=Matrix.Translation(Vector(D)*300+Vector((0,4,0)))@Vector(D).to_track_quat('Z','Y').to_matrix().to_4x4(); gb.visible_camera=False; gb.visible_glossy=False; gb.visible_diffuse=False
    room([(-50,48,50,44,.55,8,(.86,.94,1.1)),(110,35,40,50,.12,10,(1.,.9,.8))],.02,.09); camera((-1,2,2),620,24,-3,field=104,fstop=8,focus=(-2,-6,3),w=w,h=h); a=shoot(TMP+f'/tag_{MODE}',16 if DR else 36,clamp=5); finish(a,'tag',ev=.10,contrast=1.12,glow=.03,grain=.011)
if __name__=='__main__':
    os.makedirs(TMP,exist_ok=True); t=time.time(); globals()[NAME](); print('%.0f s'%(time.time()-t))
