"""The glazier. Builds the pane map once (no colour), then paints it per colourway and drops the rendered metal on top."""
import os, sys, math, functools, numpy as np, cv2, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import geo as g
from atelier.core import *
HERE=os.path.dirname(os.path.abspath(__file__)); FIT=.985; HALF=g.R/FIT       # the picture is 2*HALF cm wide
LEAD=.105
RM=7.555                       # outer radius of the small roundel, cm in model space
def part(name):
    global HALF; HALF=(g.R if name=='full' else RM)/FIT; return name
lin=lambda c: np.asarray(hex2rgb(c),np.float32)**2.2
def polys(s): return [p for p in getattr(s,'geoms',[s]) if p.geom_type=='Polygon' and p.area>1e-4]
def split(shape,lines):
    """cut a shape along lines -> pieces"""
    ln=so.unary_union([shape.boundary]+list(lines)); return [p for p in so.polygonize(ln) if shape.buffer(1e-6).contains(p.representative_point())]
def arc(r,a0,a1,n=60): return sg.LineString([g.pol(r,a) for a in np.linspace(a0,a1,n)])
def moon(i,r):
    """moon at bay i: full at 12, new at 6, waxing on the left side, waning on the right. Returns (lit, dark); upright, lit limb towards the centre line"""
    ph=i/12*2*math.pi; k=math.cos(ph); t=np.linspace(-math.pi/2,math.pi/2,80); side=-1 if i<6 else 1    # after full: lit on the left
    if i==0: return g.disc(r),None
    if i==6: return None,g.disc(r)
    limb=np.stack([side*r*np.cos(t),r*np.sin(t)],1); term=np.stack([-side*k*r*np.cos(t),r*np.sin(t)],1)[::-1]; lit=sg.Polygon(np.vstack([limb,term])).buffer(0); return lit,g.disc(r).difference(lit)
def plan(name='full'):
    """all panes: (geometry, role, bay, k). y up"""
    P=[]
    if name=='full': body(P)
    c0=g.ann(1.5,5.6); star=g.around(sg.Polygon([(-.62,1.2),(-.60,2.6),(0,4.95),(.60,2.6),(.62,1.2)])).intersection(c0)
    P.append((g.disc(1.5),'sun',0,0)); rad=[sg.LineString([(0,0),g.pol(6,30*i+d)]) for i in range(12) for d in (0,15)]
    for k,s in enumerate(split(star,[sg.LineString([(0,0),g.pol(6,30*i+15)]) for i in range(12)])): P.append((s,'ray',0,k))
    for k,s in enumerate(split(c0.difference(star),rad)): P.append((s,'sky',0,k))
    P.append((g.ann(5.6,7),'slit',0,0)); return P
def body(P):
    op=g.cusped(.0).buffer(.10); inner=g.cusped(.0).buffer(-.40,join_style='mitre').buffer(-.05).buffer(.05); fil=op.difference(inner)
    ym,rm=13.35,1.62; yl,rl=9.75,.72; med=g.disc(rm+.50,0,ym); med0=g.disc(rm,0,ym); low=g.disc(rl,0,yl)
    cuts=[]; L=inner.exterior if inner.geom_type=='Polygon' else polys(inner)[0].exterior; n=int(round(L.length/1.45)); 
    for j in range(n):
        p=np.array(L.interpolate((j+.5)/n,normalized=True).coords[0]); q=np.array(L.interpolate((j+.5)/n+1e-3,normalized=True).coords[0]); t=(q-p)/np.linalg.norm(q-p); nn=np.array([t[1],-t[0]]); cuts.append(sg.LineString([p-nn*.02,p+nn*1.3])); 
    fp=split(fil,cuts); field=inner.difference(med).difference(low)
    fl=[sg.LineString([(0,0),(0,30)]),arc(ym,-15,15),arc(yl+.0,-15,15),arc(11.35,-15,15),arc(16.0,-15,15),sg.LineString([(0,11.35),(3.4,8.2)]),sg.LineString([(0,11.35),(-3.4,8.2)]),sg.LineString([(0,11.35),(3.6,14.2)]),sg.LineString([(0,11.35),(-3.6,14.2)])]
    ff=split(field,fl); ring=split(med.difference(med0),[sg.LineString([(0,ym),(9*math.sin(a),ym+9*math.cos(a))]) for a in np.radians(np.arange(12)*30+15)])
    for i in range(12):
        r=lambda s: g.rot(s,30*i)
        for k,s in enumerate(fp): P.append((r(s),'edge',i,k))
        for k,s in enumerate(ff): P.append((r(s),'field',i,k))
        for k,s in enumerate(ring): P.append((r(s),'halo',i,k))
        P.append((r(low),'low',i,0)); cx,cy=g.pol(ym,30*i); a,b=moon(i,rm)
        if a is not None: P.append((sa.translate(a,cx,cy),'moon',i,0))
        if b is not None: P.append((sa.translate(b,cx,cy),'dark',i,0))
    wh=[(g.disc(4.13,*g.pol(g.RA,15+30*i)),i) for i in range(12)]; pet=g.around(g.petal(-.3)); belt=g.ann(12,23.95).difference(pet)
    for w,i in wh:
        c=g.pol(g.RA,15+30*i); core=w.intersection(g.disc(1.75,*c)); rays=[sg.LineString([c,(c[0]+9*math.sin(math.radians(a)),c[1]+9*math.cos(math.radians(a)))]) for a in np.arange(6)*60+15+30*i]
        for k,s in enumerate(split(w.difference(pet).difference(g.disc(1.75,*c)),rays)): P.append((s,'wheel',i,k))
        P.append((core,'hub',i,0))
    sp=belt.difference(so.unary_union([w for w,_ in wh])); rl_=[sg.LineString([g.pol(17,30*i+d),g.pol(24.5,30*i+d*.8)]) for i in range(12) for d in (-3.6,3.6)]+[arc(22.2,0,360,900)]
    for k,s in enumerate(split(sp,rl_)): x,y=s.representative_point().coords[0]; P.append((s,'span',int(round(math.degrees(math.atan2(x,y))/30))%12,k))
    for kind,i,s in g.track_holes(): P.append((s.buffer(.08),kind,i if kind=='hour' else ((i%4+1+i//4*5)//5)%12,i))
def _px(ring,N): s=N/2/HALF; return np.round((np.array(ring.coords)*[s,-s]+N/2-.5)*16).astype(np.int32)
def fill(im,s,val):
    for p in polys(s): cv2.fillPoly(im,[_px(r,N_(im)) for r in [p.exterior,*p.interiors]],val,cv2.LINE_8,4)
N_=lambda im: im.shape[0]
def _noise(N,cm,seed,oc=3): return noise(N,N,max(2.,cm*N/2/HALF),seed,oc)
@functools.lru_cache(2)
def panes(N,name):
    f=f'{HERE}/cache/panes_{name}_{N}.npz'
    P=plan(name)
    if os.path.exists(f) and os.path.getmtime(f)>os.path.getmtime(__file__): z=np.load(f); return P,z['idx'],z['lum'],z['lead'],z['paint']
    pp=N/2/HALF; idx=np.zeros((N,N),np.int32)-1; lead=np.zeros((N,N),np.uint8); W=max(1,int(round(LEAD*pp)))
    for k,(s,role,b,j) in enumerate(P): fill(idx,s,k)
    for k,(s,role,b,j) in enumerate(P):
        w=int(round(W*.7)) if role=='halo' else W if role in('halo','moon','dark','ray','sky','sun','edge') else int(round(W*1.35))
        for p in polys(s):
            for r in [p.exterior,*p.interiors]: cv2.polylines(lead,[_px(r,N)],True,255,w,cv2.LINE_AA,4)
    rng=np.random.default_rng(12); V=rng.random((len(P)+1,4)).astype(np.float32); yy,xx=np.mgrid[0:N,0:N].astype(np.float32); xx/=pp; yy/=pp
    th=V[idx,2]*np.pi; st=((xx+V[idx,0]*40)*np.cos(th)+(yy+V[idx,1]*40)*np.sin(th))*3.4+(_noise(N,1.1,1)-.5)*13; st=np.sin(st)*.5+.5
    wav=_noise(N,.34,3,2); lum=.80+.20*st+.34*(wav-.5)+.30*(_noise(N,2.6,5,2)-.5)
    lum*=1+.62*(V[idx,3]-.5)                                               # no two pieces the same
    # seeds and reams
    n=int((2*HALF)**2*1.1); bx,by=rng.integers(0,N,n),rng.integers(0,N,n); bub=np.zeros((N,N),np.float32); br=.022*pp
    for i in range(n): cv2.ellipse(bub,(int(bx[i]*16),int(by[i]*16)),(int(br*16*(1+rng.random()*1.6)),int(br*16)),float(V[idx[by[i],bx[i]],2]*180),0,360,1.,-1,cv2.LINE_AA,4)
    lum+=.30*bub-.22*np.roll(bub,(max(1,int(br*.8)),0),(0,1))
    # grime and matting: glass is darker into its leads, more so low in each piece
    L=lead.astype(np.float32)/255; mat=1-np.clip(blur(L,.09*pp)*1.5,0,1)*.42-np.clip(blur(L,.30*pp)*1.6,0,1)*.24; lum*=mat*(1+.10*(grain(N,N,4)-.5)*(1-mat)*3)
    np.savez(f,idx=idx,lum=lum.astype(np.float16),lead=lead,paint=paintwork(N,pp,name)); return panes.__wrapped__(N,name)
def paintwork(N,pp,name):
    """grisaille: fine vitreous line painting. 1 = opaque"""
    M=np.zeros((N,N),np.uint8); q=lambda w: max(1,int(round(w*pp)))
    def line(pts,w): s=pp; a=np.round((np.asarray(pts,float)*[s,-s]+N/2-.5)*16).astype(np.int32); cv2.polylines(M,[a],False,255,q(w),cv2.LINE_AA,4)
    ym=13.35
    for i in range(12 if name=='full' else 0):
        ro=lambda P: np.array([[x*math.cos(math.radians(30*i))+y*math.sin(math.radians(30*i)),-x*math.sin(math.radians(30*i))+y*math.cos(math.radians(30*i))] for x,y in P])
        # minute ticks on the medallion ring, engine turning in the field: arcs of a rose engine that follow the window's own centre
        for k in range(60):
            a=k*6; r0=1.78 if k%5 else 1.72; r1=1.96 if k%5 else 2.02; line(ro([(r0*math.sin(math.radians(a)),ym+r0*math.cos(math.radians(a))),(r1*math.sin(math.radians(a)),ym+r1*math.cos(math.radians(a)))]),.03 if k%5 else .07)
        for k in range(24):
            a=np.radians(k*15); line(ro([(.30*math.sin(a),9.75+.30*math.cos(a)),(.62*math.sin(a),9.75+.62*math.cos(a))]),.032)
        c=np.linspace(0,2*np.pi,60); line(ro(np.stack([.26*np.sin(c),9.75+.26*np.cos(c)],1)),.035)
    for k in range(60): a=k*6+3; line([g.pol(4.95,a),g.pol(5.25,a)],.03)
    return M
def rosework(N,pp):
    """engine-turned waves painted in the petal fields"""
    yy,xx=np.mgrid[0:N,0:N].astype(np.float32); x=(xx-N/2+.5)/pp; y=(N/2-.5-yy)/pp; r=np.hypot(x,y); a=np.arctan2(x,y); w=np.abs(((r+.16*np.cos(a*72)*np.minimum(1,r/12))/.27)%1-.5)*.27; return np.clip((.022-np.abs(w))*pp+.5,0,1)
BAY=np.array([math.cos(math.radians(30*i)) for i in range(12)])             # +1 at noon, -1 at midnight
def glass(N,c,name):
    """linear light image of the glass, HxWx3"""
    P,idx,lum,lead,paint=panes(N,name); lum=lum.astype(np.float32); pp=N/2/HALF; col=np.zeros((len(P)+1,3),np.float32); gl=c['glass']; rng=np.random.default_rng(3)
    for k,(s,role,b,j) in enumerate(P):
        v=gl.get((role,b),gl.get(role,'#808080'))
        if isinstance(v,(list,tuple)): v=v[(j if role in('edge','ray','halo') else b if role in('low','moon','dark','hour','hub') else (b*7+j*5+(j*j)//3))%len(v)]
        if callable(v): v=v(b,j)
        q=lin(v); col[k]=q*(1+.10*rng.normal(size=3)*[1,.6,1])*c.get('bay',lambda b:1.)(b) if role not in('ray','sky','sun','slit') else q
    col=np.maximum(col,0); C=col[idx]; yy,xx=np.mgrid[0:N,0:N].astype(np.float32); xx/=N; yy/=N; sun=1. if name!='full' else .70+.62*np.exp(-(((xx-.47)/.33)**2+((yy-.33)/.36)**2)); lum*=1+(sun-1)*c.get('sunny',1.); l=lum[...,None]
    C=C**(1+.45*np.clip(1-l,-.35,.8))*l*c.get('gain',1.9); rw=rosework(N,pp); fld=np.array([r in('field',) for _,r,_,_ in P]+[False])[idx]
    pt=np.maximum(paint.astype(np.float32)/255,rw*fld*c.get('rose',.75)); C*=(1-.88*pt)[...,None]; return C,lead.astype(np.float32)/255,idx
def film(x): return 1-np.exp(-1.25*x)
def metal(N,name,c):
    b,i=[cv2.resize(load_np(name,m,N),(N,N),interpolation=cv2.INTER_AREA if m_big(name,m,N) else cv2.INTER_CUBIC) for m in('beauty','id')]
    a=np.clip(b[...,3],0,1); w=np.clip(i[...,:3],0,1); s=w.sum(-1); w/=np.maximum(np.maximum(s,i[...,3].clip(0,1)),1e-3)[...,None]; j=np.clip(1-w.sum(-1),0,1)*(a>.02)
    M=c['metal']; T=w[...,:1]*lin(M['frame'])+w[...,1:2]*lin(M['wheels'])+w[...,2:3]*lin(M['blued'])+j[...,None]*lin(M['jewel']); L=np.maximum(b[...,:3],0)/np.maximum(a,1e-3)[...,None]
    L=L*c.get('expo',1.6); ct=c.get('contrast',1.9); pv=c.get('pivot',.30); L=pv*(L/pv)**ct; L=np.minimum(L,1.8); L=L*T
    return L,a,j
@functools.lru_cache(4)
def _raw(f): return np.load(f).astype(np.float32)
def _best(name,m):
    import glob,re; F=[(int(re.findall(r'_(\d+)\.npy',f)[0]),f) for f in glob.glob(f'{HERE}/cache/{name}_{m}_*.npy') if re.search(r'_'+m+r'_\d+\.npy$',f)]; return max(F)
def load_np(name,m,N): return _raw(_best(name,m)[1])
def m_big(name,m,N): return _best(name,m)[0]>N
def window(N,c,name='full'):
    """finished window, straight alpha sRGB, NxN; plus the bare glass light for the spill"""
    part(name); C,lead,idx=glass(N,c,name); pp=N/2/HALF; L,a,j=metal(N,name,c); yy,xx=np.mgrid[0:N,0:N].astype(np.float32); r=np.hypot(xx-N/2+.5,yy-N/2+.5)/pp; inside=np.clip(((g.R-.4 if name=='full' else 7.2)-r)*pp+.5,0,1)
    sh=blur(a,.13*pp); G=C*(1-.55*np.clip(sh*1.3-.25,0,1))[...,None]; ld=lead[...,None]; LC=lin(c.get('lead','#17171b'))*(.6+.9*np.clip(np.roll(lead,(1,1),(0,1))-lead+.35,0,1))[...,None]
    G=G*(1-ld)+LC*ld; op=np.clip(1-a,0,1)*(idx>=0)
    f=max(1,int(.05*pp)); q=cv2.resize(C*(op*(1-lead))[...,None],(N//f,N//f),interpolation=cv2.INTER_AREA); B=sum(k*np.stack([blur(q[...,z],s*pp/f) for z in range(3)],-1) for k,s in((.5,.16),(.35,.55),(.15,1.6))); B=cv2.resize(B.astype(np.float32),(N,N),interpolation=cv2.INTER_LINEAR)
    h=c.get('halation',.30); X=G+B*h*.45; Y=L+B*h*.42; out=film(X)*(1-a)[...,None]+film(Y)*a[...,None]
    al=np.maximum(inside,a); return np.dstack([np.clip(out,0,1)**(1/2.2),al]).astype(np.float32),C*(1-lead)[...,None]*(1-a)[...,None]
