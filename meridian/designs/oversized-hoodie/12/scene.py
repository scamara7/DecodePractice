"""OPEN HEART: an unzipped chest. 1 unit = 1 cm. Neutral materials; colour is added per latitude from the id passes."""
import numpy as np, math
X0,YC=82.0,37.0                                   # front frame centre on the garment canvas
FRAMES=dict(front=dict(w=56,h=76,lens=170),back=dict(w=20,h=20,lens=170))
def LIGHTS(part,mode):
    if mode=='glow': return dict(preset='product',strength=0.0)
    return dict(preset='product',front=1.05,key=1.6,left=1.3,right=1.7,rim=1.4,low=1.7)
# ---- the opening: half width against canvas y
_Y=[-2,4,8,14,21,28,35,41,46,50,53,56,60,66,75]; _W=[8.6,10.5,11.6,12.9,13.7,13.2,11.2,8.3,5.2,2.6,1.05,.55,.45,.45,.45]
def edge(n=780):
    from scipy.interpolate import PchipInterpolator as P
    y=np.linspace(-1.5,75.5,4000); w=P(_Y,_W)(y); s=np.r_[0,np.cumsum(np.hypot(np.diff(y),np.diff(w)))]; q=np.linspace(0,s[-1],n); return np.interp(q,s,y),np.interp(q,s,w),q
def strip_(sd,yy,ww):
    """one side of the opened front: body cloth, the roll of the fold, and the turned-back facing, as a grid of points (rows down the opening, columns from the far cloth to the cut edge)"""
    from scipy.interpolate import PchipInterpolator as PI
    from scipy.ndimage import gaussian_filter1d as G
    n=len(yy); y0_=yy; ph=1.7 if sd>0 else .2
    th=PI([0,14,22,30,37,43,48,53,57,80],[188,190,191,188,168,118,62,24,6,0]); Lf=PI([0,8,14,21,28,35,41,47,53,57,80],[9.4,9.0,8.2,7.0,5.6,4.0,2.5,1.4,.7,.35,.35]); rr=PI([0,14,28,40,48,54,80],[1.7,1.6,1.4,1.05,.65,.25,.12])
    wv=np.interp(yy,[4,44,54],[1,.7,0]); wob=.45*np.sin(yy*.33+ph)+.28*np.sin(yy*.71+2*ph); ed=np.stack([sd*(ww+wob*wv),YC-yy],1)
    tg=np.gradient(G(ed,6,axis=0),axis=0); tg/=np.linalg.norm(tg,axis=1,keepdims=True); nout=np.stack([tg[:,1],-tg[:,0]],1); nout*=np.sign(nout[:,:1]*sd+1e-9); nf=np.stack([G(nout[:,0],55),G(nout[:,1],55)],1)*np.array([1,.55]); nf/=np.linalg.norm(nf,axis=1,keepdims=True); nout=G(nout,8,axis=0); nout/=np.linalg.norm(nout,axis=1,keepdims=True)
    yq=np.maximum(yy,0); the=th(yq)+wv*(6*np.sin(yy*.42+ph*2)); r=rr(yq)*(1+.20*wv*np.sin(yy*.5+ph)+.10*wv*np.sin(yy*1.1+ph)); L=Lf(yq)*(1+.08*wv*np.sin(yy*.38+ph*3)); BO=12.; nb,nr,nl=60,30,36; P=np.zeros((n,nb+nr+nl,3))
    for i in range(n):
        t=math.radians(the[i]); a=np.linspace(0,t,nr); d0=r[i]*math.sin(min(t,math.pi/2)); db=d0+BO*(np.linspace(1,0,nb,endpoint=False))**1.35; e=db-d0; y=yy[i]
        # tension folds run from the slider up and out; long soft drags fall from the shoulder
        px=db+max(0,ww[i]); py=y-53.5; an=np.arctan2(px,-py); R=np.hypot(px,py); fan=np.sin(an*17+ph+.10*R)*np.interp(y,[20,38,50,56,60],[0,.5,1,.8,0])*np.clip(R/7,0,1); drag=np.sin(y*.34+db*.30+ph*1.3)*.55+np.sin(y*.62-db*.22+ph*4)*.30; low=np.sin(y*.62+db*.12+ph*3)*np.interp(y,[54,60,74],[0,.55,.35])
        env=np.clip((BO-e)/7,0,1)**1.3*np.clip(e/1.0,.2,1); zb=.75*r[i]*np.exp(-(e/2.6)**2)*min(1,t)+env*(.55*fan+.42*drag*np.interp(y,[4,46,56],[1,.8,0])+.4*low+.55)
        zr=zb[-1]+r[i]*(1-np.cos(a)); dr=d0-r[i]*np.sin(a); l=np.linspace(0,1,nl+1)[1:]*L[i]; q=l/L[i]; bw=np.clip(L[i]/5,0,1)*np.interp(the[i],[60,150],[0,1]); dl=dr[-1]-l*math.cos(t)
        zl=zr[-1]+l*math.sin(t)+bw*(.55*np.sin(np.pi*q)+.38*np.sin(y*.83+ph*2+q*1.4)*q+.16*np.sin(y*1.7+q*2+ph)*q)
        if the[i]>150: f=.9+.35*np.sin(y*.83+ph*2); zl=f+np.logaddexp(0,(zl-f)*4)/4
        D=np.r_[db,dr,dl]; B_=np.clip(1-e/5,0,1); B_=B_*B_*(3-2*B_); dirb=nout[i]*B_[:,None]+nf[i]*(1-B_[:,None]); dirb/=np.linalg.norm(dirb,axis=1,keepdims=True); dd=-np.diff(np.r_[db,d0]); XY=ed[i]+nout[i]*d0+np.cumsum((dirb*dd[:,None])[::-1],0)[::-1]
        P[i,:nb,:2]=XY; P[i,nb:,:2]=ed[i]+nout[i]*np.r_[dr,dl][:,None]; P[i,:,2]=np.r_[zb,zr,zl]
    P=G(P,2.0,axis=0,mode='nearest'); Tn=np.gradient(P,axis=1); Tq=np.gradient(P,axis=0); N=np.cross(Tn,Tq); N/=np.maximum(np.linalg.norm(N,axis=2,keepdims=True),1e-9); N*=np.sign(N[:,:1,2:3]+1e-9)
    return P,N,L,P.shape[1],nl
BAL=(6.1,27.0)                                    # the heart: canvas x offset, canvas y
def build(part,mode):
    import bpy as B, shapely.geometry as sg, shapely.ops as so, shapely.affinity as sa
    from scipy.interpolate import PchipInterpolator as PI
    ID=mode[:2]=='id'; k=int(mode[2]) if ID else 0; GL=mode=='glow'
    CL=['steel','gold','blue','ruby','plate','zip','cloth','lining','tape']
    def M(cls,name,**kw):
        if ID: i=CL.index(cls); on=(i//3+1==k); return ('glow',dict(color=tuple(float(on and j==i%3) for j in range(3)),strength=1.0))
        return (name,kw)
    g=lambda v:(v,v,v)
    pol=M('steel','polished',color=g(.86),rough=.08,edge=.0012,hand=.5); face=M('steel','geneva',color=g(.60),width=.028,angle=62,rough=.25,edge=.0012); facev=M('steel','brushed',color=g(.62),rough=.28,angle=90,edge=.0012)
    gp=M('gold','polished',color=g(.90),rough=.09,edge=.0012,hand=.5); gs=M('gold','snailed',color=g(.80),rough=.22,edge=.001); gr=M('gold','sunray',color=g(.80),rough=.22,edge=.001)
    bl=M('blue','polished',color=g(.88),rough=.09,edge=.001,hand=.3); rb=M('ruby','enamel',color='#d2d2d2',rough=.03); plate=M('plate','perlage',color=g(.42),size=.030,rough=.26); zp=M('zip','polished',color=g(.88),rough=.10,edge=.003,hand=1.2); zd=M('zip','antique',color=g(.85),rough=.16,reach=.012,dark=.9,edge=.003)
    def clothmat(cls,alb,scale,bump,sheen=.25,rough=.9,spec=.1):
        if ID: return M(cls,'glow')
        m=B.data.materials.new('c_'+cls); m.use_nodes=True; t=m.node_tree; b=[n for n in t.nodes if n.type=='BSDF_PRINCIPLED'][0]; b.inputs['Base Color'].default_value=(alb,alb,alb,1); b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=spec; b.inputs['Sheen Weight'].default_value=sheen; b.inputs['Sheen Roughness'].default_value=.4
        c=t.nodes.new('ShaderNodeTexCoord'); n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=3; t.links.new(c.outputs['Object'],n.inputs['Vector']); u=t.nodes.new('ShaderNodeBump'); u.inputs['Distance'].default_value=bump; u.inputs['Strength'].default_value=1; t.links.new(n.outputs[0],u.inputs['Height']); t.links.new(u.outputs[0],b.inputs['Normal']); return m
    outer=clothmat('cloth',.60,7.,.035); lin=clothmat('lining',.62,1.6,.10,.5) ; tape=clothmat('tape',.55,16,.03,.1); thr=clothmat('lining',.95,9,.02,.1)
    F=FRAMES[part]; w,h=F['w']/2,F['h']/2                      # invisible frame: fixes the camera to exact centimetres
    fr=mesh([[-w,-h,0],[w,-h,0],[w,h,0],[-w,h,0]],[[0,1,2,3]],None if False else 'matte',None); fr.hide_render=True
    def solid_(sh,d,b=.2,seg=8,**kw): return solid(sh,d,b,seg,**kw)
    def heart(r,z,cock=None):
        """balance wheel: three curved gothic arms, twelve timing weights, blued overcoil"""
        rim=disc(r).difference(disc(r*.865)); arm=sg.Polygon([(-.05*r,.05*r),(-.030*r,.5*r),(-.085*r,.9*r),(.085*r,.9*r),(.030*r,.5*r),(.05*r,.05*r)]); s=so.unary_union([rim,disc(.15*r)]+[sa.rotate(arm,120*i+20,origin=(0,0)) for i in range(3)]).buffer(-.02*r).buffer(.05*r).buffer(-.03*r)
        p=[solid_(s,.11*r,.022*r,6,profile='chamfer',mat=gp,floor_mat=gs)]
        for i in range(12):
            a=2*math.pi*(i+.5)/12; q=lathe([(0,.115*r),(.030*r,.115*r),(.046*r,.10*r),(.046*r,.02*r),(.022*r,.02*r),(.022*r,-.03*r),(0,-.03*r)],48,mat=pol); q.matrix_world=_mat4(np.array([[math.sin(a),math.cos(a),0],[-math.cos(a),math.sin(a),0],[0,0,1.]]),np.array([math.cos(a)*r,math.sin(a)*r,.055*r])); p.append(q)
        T=8.; th=np.linspace(0,T*2*math.pi,int(T*110)); rr=r*(.15+.57*th/th[-1]); zz=np.full_like(th,.20*r); u=np.clip((th-(th[-1]-1.5*math.pi))/(1.5*math.pi),0,1); q=np.clip(u*5,0,1); zz=zz+.07*r*q*q*(3-2*q); rr=np.where(u>0,rr*(1-.30*u**1.5),rr)
        p.append(tube(np.stack([rr*np.cos(th),rr*np.sin(th),zz],1),1.0,section=np.array([[1,.35],[-1,.35],[-1,-.35],[1,-.35]])*.0145*r,mat=bl,up=(0,0,1),crease=30))
        p.append(turned([(0,.27*r),(.10*r,.27*r),(.13*r,.25*r),(.14*r,.22*r),(.14*r,0),(0,0)],mat=gp,segs=128)); return put(group(p),0,0,z)
    def sweep(P,W,T,ms):
        """vault rib: chamfered bar bent along a 3-D path, face up. ms = (edge material, face material)"""
        P=np.asarray(P,float); n=len(P); Tg=np.gradient(P,axis=0); Tg/=np.linalg.norm(Tg,axis=1,keepdims=True); N=np.array([0,0,1.])-Tg*Tg[:,2:3]; N/=np.linalg.norm(N,axis=1,keepdims=True); S=np.cross(Tg,N); W=np.broadcast_to(W,(n,))[:,None]; c=.20
        sec=[(-1,-T),(-1,-c),(-1+c*1.1,0),(1-c*1.1,0),(1,-c),(1,-T)]; V=np.stack([P+S*(a*W/2)+N*(b*(W if b in(-c,) else 1)*(.55 if b==-c else 1)) for a,b in sec],1).reshape(-1,3); m=len(sec); f=[]; mi=[]
        for i in range(n-1):
            for j in range(m): a,b=i*m+j,i*m+(j+1)%m; f.append([a,b,b+m,a+m]); mi.append(1 if j==2 else 0)
        f+=[list(range(m)),list(range((n-1)*m,n*m))[::-1]]; mi+=[0,0]; o=mesh(V,f,[ms[0],ms[1]],20,mi); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.set_sharp_from_angle(angle=math.radians(20)); return o
    def wheel(t,rp,sp,th,pin=0):
        md=2*rp/t; o=[solid_(gear_shape(t,md,sp,hub=.17,rim=.10,spoke=.075,bore=0) ,th,.022*rp if sp else .03*rp,6,profile='chamfer',mat=gp,floor_mat=gs)]
        o.append(turned([(0,th+.05*rp),(.09*rp,th+.05*rp),(.12*rp,th+.03*rp),(.13*rp,0),(0,0)],mat=gp))
        if pin:
            q=.26*rp; o.append(put(solid_(gear_shape(pin,.52/pin*rp,0,bore=0),q,.012*rp,5,profile='chamfer',mat=pol,floor_mat=M('steel','snailed',color=g(.62),rough=.22,edge=.001)),z=th)); o.append(turned([(0,th+q+.13*rp),(.028*rp,th+q+.125*rp),(.034*rp,th+q+.10*rp),(.034*rp,th+q+.05*rp),(.085*rp,th+q+.035*rp),(.105*rp,th+q+.01*rp),(.105*rp,th),(0,th)],mat=pol,segs=96)); o.append(turned([(.115*rp,th+q),(.12*rp,th+q+.03*rp),(.165*rp,th+q+.03*rp),(.175*rp,th+q),(.175*rp,th),(.115*rp,th)],mat=gp,segs=96))
        return group(o)
    if part=='front':
        yv=lambda y:YC-y
        # ---------------------------------------------------------------- the machine
        put(solid_(sg.Polygon([(sd*min(16.5,w+3.2),yv(y)) for sd,ys_ in ((1,range(-1,53)),(-1,range(52,-2,-1))) for y in ys_ for w in [np.interp(y,_Y,_W)]]),.4,.05,4,mat=plate,floor_mat=plate),z=-7.4)
        A=(-6.6,15.6); Bq=(-4.3,28.75); C=(3.9,36.9); E=(5.6,13.0)
        put(wheel(84,6.55,0,.8),A[0],yv(A[1]),-6.1,rz=2); put(wheel(90,6.75,6,.55,12),Bq[0],yv(Bq[1]),-5.9,rz=1.2); put(wheel(70,4.80,5,.5,10),C[0],yv(C[1]),-5.6,rz=1); put(wheel(78,5.75,6,.5,12),E[0],yv(E[1]),-6.0,rz=1.6)
        put(wheel(44,3.0,5,.4,8),-2.6,yv(43.6),-5.0,rz=3)
        put(turned([(4.6,.80),(4.7,.95),(5.0,.95),(5.1,.80)],mat=gp,segs=256),A[0],yv(A[1]),-6.1)
        # sternum: a long lancet bridge, jewels and screws down the centre line
        sx=-1.3; st=sg.Polygon(smooth_path(np.array([(-2.7,yv(0)),(-2.5,yv(6)),(-1.6,yv(10.8)),(-1.0,yv(16)),(-1.05,yv(24)),(-1.15,yv(31)),(-1.25,yv(36)),(-.85,yv(42)),(0,yv(48.4)),(.85,yv(42)),(1.25,yv(36)),(1.15,yv(31)),(1.05,yv(24)),(1.0,yv(16)),(1.6,yv(10.8)),(2.5,yv(6)),(2.7,yv(0))]),260)); st=sa.translate(st,sx,0)
        ry=[12.6,18.6,24.6,30.4,35.9,40.6]
        lug=so.unary_union([st]+[disc(1.55-.09*i,sx,yv(y)) for i,y in enumerate(ry)]).buffer(-.35).buffer(.7).buffer(-.35); hol=[(sx,yv(y),.80-.05*i) for i,y in enumerate(ry)]+[(sx,yv((a+b)/2),.40) for a,b in zip(ry,ry[1:])]
        lug=lug.difference(lancet(2.0,5.4,sx,yv(9.8)).buffer(-.05).buffer(.05))
        put(bridge(lug,1.0,.26,pol,facev,hol),z=-2.3)
        for i,y in enumerate(ry): put(jewel((.80-.05*i)*.68,True,rb,gp),sx,yv(y),-1.38)
        for i,(a,b) in enumerate(zip(ry,ry[1:])): put(screw(.38,[24,71,118,8,150][i],bl),sx,yv((a+b)/2),-1.62)
        # ribs: bridges bent like a rib vault, falling away to the sides
        for i,y in enumerate(ry):
            for sd in (-1,1):
                near=sd>0 and i in(1,2,3); L=15.6-.55*max(0,i-3)*2.2; t=np.linspace(0,1,70); x=sx+sd*(1.0+L*np.sin(t*math.pi/2*.98)**.93); up=[1.5,1.35,1.2,1.0,.9,.8][i]
                yy=yv(y)+up*np.sin(np.clip(t*1.7,0,1)*math.pi)*1.0-([4.2,5.0,5.8,6.4,6.6,5.8][i])*t**2.3; z0=-1.95 if not near else -3.1; z=z0-(.2 if not near else .6)*t-4.4*t**2.6
                wd=np.interp(t,[0,.12,.55,1],[1.5,1.9,2.6,2.2])*(1-.03*i); put(sweep(np.stack([x,yy,z],1),wd,.62,(pol,face)))
        # the heart
        bx,by=BAL; by=yv(by); r=6.7; put(heart(r,-1.75),bx,by,-1.75); 
        ck=strip(smooth_path([(13.6,by-9.2),(11.6,by-6.6),(8.4,by-3.6),(bx,by)],80),2.0).union(disc(1.62,bx,by)).union(strip([(12.6,by-10.4),(14.6,by-6.8)],2.9)); ck=ck.buffer(.6).buffer(-.6)
        put(bridge(ck,.62,.20,pol,M('steel','geneva',color=g(.66),width=.022,angle=28,rough=.22,edge=.0012),[(bx,by,.98),(12.55,by-7.7,.5)]),z=.22); put(jewel(.70,True,rb,gp),bx,by,.82); put(screw(.47,33,bl),12.55,by-7.7,.62)
        # ---------------------------------------------------------------- the cloth
        yy,ww,qq=edge()
        #th=PI([0,14,22,30,37,43,48,53,57,80],[190,192,193,190,170,118,62,24,6,0]); Lf=PI([0,8,14,21,28,35,41,47,53,57,80],[8.2,7.6,6.9,6.1,5.1,3.8,2.5,1.4,.7,.35,.35]); rr=PI([0,14,28,40,48,54,80],[1.25,1.2,1.1,.9,.6,.25,.12])
        body_t=.42
        for sd in (-1,1):
            P,N,L,m,nl=strip_(sd,yy,ww); n=len(yy)
            # lining sits behind the outer face, thickness closes to nothing under the far edge
            tk=body_t*np.ones(m); lo=P-N*tk[None,:,None]; V=np.concatenate([P,lo[:,::-1]],1); mm=2*m; i,j=np.meshgrid(np.arange(n-1),np.arange(mm),indexing='ij'); j2=(j+1)%mm; Fc=np.stack([i*mm+j,i*mm+j2,(i+1)*mm+j2,(i+1)*mm+j],-1).reshape(-1,4); mi=np.where((j>=m-1)&(j<mm-1),1,0).ravel(); mesh(V.reshape(-1,3),Fc,[outer,lin],50,mi)
            # zip tape, then teeth clamped along it
            e0=P[:,-1]-N[:,-1]*body_t*.5; dv=P[:,-1]-P[:,-3]; dv/=np.linalg.norm(dv,axis=1,keepdims=True); nv=N[:,-1]; tw=np.interp(yy,[4,46,54,80],[1.15,1.0,.45,.30]); g_=np.linspace(-.35,1,9); surface(np.stack([e0+dv*(tw*q)[:,None] for q in g_],1),tape,thick=.16); tube(e0+dv*tw[:,None],.17,mat=tape,sides=12)
            s=qq; pit=.62; ts=_shape([np.array([(-.42,-.17),(.38,-.17),(.52,-.255),(.80,-.255),(.92,-.12),(.92,.12),(.80,.255),(.52,.255),(.38,.17),(-.42,.17)])*1.0]); T=solid(ts,.62,.10,6,mat=zp); me=T.data; B.data.objects.remove(T)
            for c in np.arange(pit*(.25 if sd<0 else .75),s[-1],pit):
                f=lambda A:np.array([np.interp(c,s,A[:,q]) for q in range(3)]); p=f(e0+dv*tw[:,None]); x=f(dv); z=f(nv); x/=np.linalg.norm(x); z-=x*(z@x); z/=np.linalg.norm(z); yv_=np.cross(z,x); o=B.data.objects.new('t',me); B.context.scene.collection.objects.link(o); o.matrix_world=_mat4(np.stack([x,yv_,z],1),p-z*.31-x*.05)
            # double stitch row on the turned-back facing
            for off in (.75,1.25):
                for c in np.arange(.3,s[-1]*.82,.62):
                    lk=np.interp(c,s,L)
                    if lk<2.2: continue
                    pts=[]
                    for q in (c-.2,c,c+.2):
                        ii=int(np.clip(np.searchsorted(s,q),0,n-1)); kk=m-1-int(round(off/L[ii]*nl)); pts.append(P[ii,kk]*1.0-N[ii,kk]*(body_t+(.10 if q==c else .0)))
                    tube(np.array(pts),.062,mat=thr,sides=8)
        # slider and puller
        ys=yv(53.2); s=2.3; zz=1.2; bd=_shape([smooth_path(np.array([(-.30,-1.0),(.30,-1.0),(.52,-.75),(.60,.10),(.92,.62),(.74,.92),(.26,.86),(0,.70),(-.26,.86),(-.74,.92),(-.92,.62),(-.60,.10),(-.52,-.75)])*s,240,True)]); p=[put(solid_(bd,.42,.15,8,mat=zp),z=zz),put(box(.42,.9,1.5,.08,zp),0,.95,zz-.6)]
        p+=[put(solid_(strip([(0,-1.0),(0,.95)],.52),.26,.10,8,mat=zp),z=zz+1.35)]+[put(box(.52,.42,1.0,.1,zp),0,y,zz+.95) for y in (-.95,.92)]
        pl=sa.scale(lancet(2.5,9.2,0,0,1.35),1,-1,origin=(0,0)).union(disc(1.25,0,0)); hole=strip([(0,.26),(0,-.36)],1.0); win=sa.scale(lancet(1.2,5.9,0,1.7,1.4),1,-1,origin=(0,0)); pg=group([solid_(pl.difference(hole).difference(win),.46,.16,8,mat=zp),put(solid_(win.buffer(.03),.18,.02,4,mat=zd),z=.08)]); put(pg,.05,-.85,zz+1.0,rz=7,rx=2); put(group(p+[pg]),0,ys,0)
        if GL:
            for (x,y,z,e,sz) in ((-5,15,-3.9,.07,5),(6,26,-4.2,1.6,6),(-4,30,-4.0,.75,5),(3,38,-4.0,.65,4)): lamp(B,x,yv(y),z,e*900,sz)
    if part=='back':
        r=9.3; put(bezel12(r,.80,1.5,pol,M('steel','sunray',color=g(.66),rough=.26,edge=.0012),notch=.40,inlay=M('plate','enamel',color='#8a8a8a')),z=-.8)
        put(solid_(ngon(r*.97),.3,.05,4,mat=plate,floor_mat=plate),z=-5.2); put(turned([(7.44,-.2),(7.44,-5),(7.2,-5),(7.2,-.6)],mat=facev,segs=256))
        put(wheel(78,3.85,6,.5,12),-3.8,3.1,-4.6,rz=2); put(wheel(75,3.70,5,.5,10),3.75,3.5,-4.4,rz=1); put(wheel(63,3.1,5,.4,8),4.6,-3.25,-4.5,rz=2); put(wheel(70,3.4,6,.4,8),-3.5,-4.2,-4.8,rz=2); put(heart(5.7,-1.75),0,-.3,-1.75)
        ck=strip(smooth_path([(-7.4,-3.6),(-4.6,-2.9),(-2.2,-1.8),(0,-.3)],80),1.8).union(disc(1.5,0,-.3)).union(strip([(-7.0,-5.6),(-7.8,-2.0)],2.4)).buffer(.6).buffer(-.6).intersection(disc(7.2)); put(bridge(ck,.55,.18,pol,M('steel','geneva',color=g(.66),width=.08,angle=28,rough=.22,edge=.0012),[(0,-.3,.90),(-6.0,-3.3,.46)]),z=-.15); put(jewel(.64,True,rb,gp),0,-.3,.38); put(screw(.43,70,bl),-6.0,-3.3,.22)
        if GL:
            for (x,y,z,e,sz) in ((0,0,-3.2,1.0,5),(-4,4,-3.4,.5,3)): lamp(B,x,y,z,e*500,sz)
def lamp(B,x,y,z,e,sz):
    L=B.data.lights.new('g','AREA'); L.shape='DISK'; L.size=sz; L.energy=e; o=B.data.objects.new('g',L); B.context.scene.collection.objects.link(o); o.location=(x,y,z); o.visible_camera=False; o.rotation_euler=(0,0,0)
