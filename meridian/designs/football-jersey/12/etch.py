"""the etcher's work: oak leaves, acorns and hour numerals bitten into the plates, all vector, laid along the real edges of the harness"""
import sys, os, functools, math; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np, geo as G, warnings; warnings.filterwarnings('ignore')
from atelier.core import path_mask
from atelier.three import outline_text
import shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
def oak(L,bend=.0,lobes=4,fat=1.0):
    """one oak leaf growing from (0,0) along +x: outline, and its veins as thin cuts"""
    t=np.linspace(0,1,130); env=np.sin(np.pi*np.clip(t*.93+.05,0,1)**1.25)**.72; lob=1-.46*np.abs(np.cos(np.pi*(lobes*t**.92)))**2.2*np.clip((1-t)*6,0,1); hw=.27*fat*env*lob*np.clip(t*9,0.10,1); y0=bend*np.sin(np.pi*t)*.28
    up=np.stack([t+.05*lob*0,y0+hw],1); dn=np.stack([t,y0-hw],1)[::-1]; o=sg.Polygon(np.vstack([up,dn])).buffer(.012).buffer(-.004); v=[sg.LineString(np.stack([t[2:118],y0[2:118]],1)).buffer(.013)]
    for k in range(1,lobes+1):
        tk=((k-.5)/lobes)**(1/.92); a=np.interp(tk-.10,t,y0); h=np.interp(tk,t,hw)*.72
        for s in(-1,1): v.append(sg.LineString([(tk-.12,a),(tk-.02,a+s*h*.55),(tk+.03,a+s*h)]).buffer(.009))
    k=lambda g:sa.scale(g,L,L,origin=(0,0)); return k(o),k(so.unary_union(v))
def acorn(L):
    nut=sg.Polygon([(.42+.50*math.cos(a)*(1 if math.cos(a)<0 else 1),.23*math.sin(a)*(1-.12*math.cos(a))) for a in np.linspace(0,2*math.pi,60)]).union(sg.Polygon([(.86,.06),(1.03,0),(.86,-.06)])); cup=sg.Polygon([(.36,.29),(.34,-.29),(.16,-.25),(.02,-.05),(.02,.05),(.16,.25)]).buffer(.025); cut=sg.LineString([(.42,.30),(.41,-.30)]).buffer(.022); hat=[sg.LineString([(.04+.08*i,-.3),(.13+.08*i,.3)]).buffer(.008) for i in range(4)]
    k=lambda g:sa.scale(g,L,L,origin=(0,0)); return k(nut.union(cup).difference(cut)),k(so.unary_union(hat).intersection(cup))
T=lambda g,x,y,r=0,s=1: sa.translate(sa.rotate(sa.scale(g,s,s,origin=(0,0)),r,origin=(0,0)),x,y)
ROM=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI']
def garland(paths,core,big,lam,amp,sw,seed=0,step=.22):
    """one growing branch: a waved stem that stays inside `core`, then leaves and acorns set along it, largest first, each one placed where nothing else is"""
    rng=np.random.default_rng(seed); S=[]; pts=[]
    for P in paths:
        P,L=G.resample(np.asarray(P,float),.04); t=np.gradient(P,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); N=np.stack([t[:,1],-t[:,0]],1); s=np.linspace(0,L,len(P)); n=max(1,round(L/lam*2)); q=P+N*(amp*np.sin(np.pi*n*s/L)*np.minimum(1,3*np.minimum(s,L-s)/lam))[:,None]; S.append(sg.LineString(q).buffer(sw)); tq=np.gradient(q,axis=0); pts+=[(q[i],math.degrees(math.atan2(tq[i,1],tq[i,0])),si) for i in range(0,len(q),max(1,int(step/.04))) for si in(-1,1)]
    stem=so.unary_union(S).intersection(core); O=[]; C=[]; ST=stem.buffer(.35*sw+.02)
    for sc,ac in((1,0),(.84,0),(.44,1),(.68,0),(.54,0),(.36,1),(.42,0)):
        order=rng.permutation(len(pts)) if sc<1 else range(len(pts)); L=big*sc; bank=[acorn(L)] if ac else [oak(L,bend=v,fat=1.12) for v in(-.6,.6)]
        for i in order:
            (x,y),a,si=pts[i]
            for da in ((38,58,24) if sc>.6 else (50,75,30)):
                o,c=bank[0 if len(bank)==1 else int(si>0)]; r=math.radians(a+si*da); k=sw+.05*L if not ac else sw+.10*L; ox,oy=x+k*math.cos(r),y+k*math.sin(r); g=T(o,ox,oy,a+si*da)
                if not core.contains(g) or g.intersection(ST).area>.03*g.area: continue
                h=g.buffer(.035*big)
                if any(h.intersects(p) for p in O): continue
                O.append(g); C.append(T(c,ox,oy,a+si*da)); S.append(sg.LineString([(x,y),(x+(k+.12*L)*math.cos(r),y+(k+.12*L)*math.sin(r))]).buffer(sw*.8)); break
    return so.unary_union(O+S).intersection(core),so.unary_union(C)
@functools.lru_cache(None)
def cell(Lb,w): return garland([[(0,0),(Lb/2,0),(Lb,0)]],sg.box(-.05*w,-.42*w,Lb+.05*w,.42*w),.80*w,2.6*w,.17*w,.028*w,seed=3,step=.10*w)
def strip(L,w,start=0,seed=0):
    """running border, (u right, v up): an hour, a branch, an hour"""
    O=[]; C=[]; unit=6.6*w; n=max(2,2*int(round(L/unit/2))); un=L/n; Lb=round(un-1.75*w,2); o,c=cell(Lb,w)
    for i in range(n):
        u0=(i+.5)*un; g=outline_text(ROM[(start+i)%12],'OldStandardTT-700',10); b=g.bounds; h=.62*w/(b[3]-b[1]); g=sa.scale(sa.translate(g,-(b[0]+b[2])/2,-(b[1]+b[3])/2),min(h,1.42*w/(b[2]-b[0])),h,origin=(0,0)); O.append(T(g,u0,0))
        if i<n-1: O.append(T(o,u0+un/2-Lb/2,0)); C.append(T(c,u0+un/2-Lb/2,0))
    for u,s in((0,1),(L,-1)):
        q=sg.box(-1,-w,un/2-.9*w,w); O.append(sa.translate(sa.scale(T(o,-Lb/2,0),s,1,origin=(0,0)).intersection(q if s>0 else sa.scale(q,-1,1,origin=(0,0))),u,0)); C.append(sa.translate(sa.scale(T(c,-Lb/2,0),s,1,origin=(0,0)).intersection(q if s>0 else sa.scale(q,-1,1,origin=(0,0))),u,0))
    box=sg.box(-1,-.45*w,L+1,.45*w); return so.unary_union(O).intersection(box),so.unary_union(C).intersection(box)
def bend_(g,Cv,flip=False):
    """lay a flat strip along a curve"""
    P,L=G.resample(Cv,.05); t=np.gradient(P,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); N=np.stack([t[:,1],-t[:,0]],1); s=np.linspace(0,L,len(P))
    def f(x,y,z=None): x=np.asarray(x); y=np.asarray(y); return tuple(np.interp(x,s,P[:,k])+y*np.interp(x,s,N[:,k]) for k in(0,1))
    import shapely; q=so.transform(f,g.simplify(.003).segmentize(.15)); return q if q.is_valid else shapely.make_valid(q,method='structure',keep_collapsed=False)
def number(part):
    """12, one digit each side of the keel: drawn for this plate, pointed like lancets at head and foot"""
    y0,y1=(22.6,45.4) if part=='front' else (20.6,44.8); h=y1-y0; k=h/22.8
    one=sg.Polygon([(-6.2,3.6),(-3.3,1.9),(-1.9,0),(1.75,-.9),(1.75,18.9),(2.5,20.0),(4.4,20.6),(3.1,22.8),(-3.5,22.8),(-4.9,20.6),(-2.95,20.0),(-2.2,18.9),(-2.2,5.0),(-3.6,5.3),(-5.2,5.1)]); one=sa.translate(one,-9.5,0)
    from atelier.three import smooth_path
    a=smooth_path(np.array([(-6.1,6.9),(-5.6,3.0),(-3.2,.35),(.2,-.6),(4.0,.4),(6.0,3.4),(6.2,6.9),(5.1,10.1),(2.4,13.3),(-.5,16.0),(-1.9,18.1)]),160); b=smooth_path(np.array([(1.6,18.3),(-1.0,18.2)]),4)
    inn=smooth_path(np.array([(1.9,8.3),(2.2,5.7),(1.7,3.5),(.2,2.55),(-1.6,3.3),(-2.4,5.2),(-2.3,6.6),(-3.6,8.5)]),120); low=smooth_path(np.array([(-6.6,22.8),(-6.6,20.6),(-5.6,18.6),(-3.6,15.8),(-.9,12.9),(1.0,10.7),(1.9,8.3)]),120)
    base=[(6.4,22.8),(7.2,16.4),(5.5,17.5),(4.0,18.5),(1.2,18.75),(-1.9,18.5)]; two=sg.Polygon(np.vstack([a,base[::-1][0:0] or np.zeros((0,2)),base[::-1],low[:0],np.array([(-6.6,22.8)]),low[1:],inn])).buffer(0); two=max(getattr(two,'geoms',[two]),key=lambda q:q.area); two=sa.translate(two,9.0,0)
    f=lambda g:sa.translate(sa.scale(g,k,k,origin=(0,0)),0,y0); return f(one).buffer(-.12).buffer(.24).buffer(-.12),f(two).buffer(-.2).buffer(.4).buffer(-.2)
def fill(shape,seed,size=(1.7,2.9)):
    """oak leaves and acorns scattered to fill a letter, none of them touching"""
    rng=np.random.default_rng(seed); O=[]; C=[]; x0,y0,x1,y1=shape.bounds; core=shape.buffer(-.28); taken=None; tries=0
    for lo,n in((size[1],900),((size[0]+size[1])/2,1200),(size[0],1500),(size[0]*.68,2200)):
        for _ in range(n):
            x,y=rng.uniform(x0,x1),rng.uniform(y0,y1); 
            if not core.contains(sg.Point(x,y)): continue
            r=rng.uniform(0,360); s=lo*rng.uniform(.88,1.1); ac=rng.random()<.22; o,c=acorn(s*.52) if ac else oak(s,bend=rng.choice([-.6,.6]),fat=1.1); o=T(o,x,y,r)
            if not core.contains(o): continue
            q=o.buffer(.075)
            if any(q.intersects(p) for p in O if p.distance(sg.Point(x,y))<4): continue
            O.append(o); C.append(T(c,x,y,r))
    return so.unary_union(O),so.unary_union(C)
@functools.lru_cache(4)
def vectors(part):
    import pickle, hashlib; key=hashlib.md5((open(__file__).read()+open(HERE+'/geo.py').read()+part).encode()).hexdigest()[:10]; f=f'{HERE}/cache/etch_{part}_{key}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    gr=[];og=[];cu=[]
    for i,b in enumerate(G.bands(part)):
        P,L=G.resample(b['c'],.05); w=b['w']; o,c=strip(L,w,start=(0,3,6,9,1)[b['i']%5] if b['kind']!='neck' else 0,seed=i); gr.append(bend_(sg.box(0,-w/2,L,w/2),P)); og.append(bend_(o,P)); cu.append(bend_(c,P))
    one,two=number(part); y0,k=(22.6,1.) if part=='front' else (20.6,24.2/22.8); q=lambda P:np.array(P)*k+[0,y0]
    from atelier.three import smooth_path
    sk=[[q([(-9.6,22.0),(-9.7,15),(-9.7,8),(-9.9,3.4),(-10.6,2.6),(-12.5,3.0),(-15.0,4.1)]),q([(-9.7,21.2),(-8.2,21.7),(-6.4,21.6)]),q([(-9.7,21.2),(-11.3,21.7),(-13.6,21.6)])],[q(smooth_path(np.array([(4.3,8.0),(4.9,4.0),(7.6,1.1),(10.6,1.1),(13.0,3.6),(13.2,7.4),(11.6,10.7),(8.6,14.0),(5.6,17.4),(3.9,20.6),(6.5,20.9),(10,20.6),(14.8,19.4)]),260))]]; no=[]; nc=[]
    for j,(dg,paths) in enumerate(zip((one,two),sk)): o,c=garland(paths,dg.buffer(-.30),2.9*k,7.5*k,.62*k,.085*k,seed=11+j,step=.30*k); no.append(o); nc.append(c)
    d=dict(ground=gr,orn=og,cut=cu,num=[one,two],nori=no,ncut=nc); pickle.dump(d,open(f,'wb')); return d
def flat_(g):
    if g.geom_type=='Polygon': yield g
    else:
        for q in getattr(g,'geoms',[]): yield from flat_(q)
def dstr(gs):
    out=[]
    for g in gs:
        for p in flat_(g):
            for r in(p.exterior,*p.interiors): c=np.asarray(r.coords)[:-1]; out.append('M'+'L'.join(f'{x+G.CX:.3f} {y:.3f}' for x,y in c)+'Z')
    return ''.join(out)
def mask(gs,W,H,pp): return path_mask(dstr(gs),W,H,(0,0,W/pp,H/pp),rule='evenodd')
if __name__=='__main__':
    from atelier.core import save; pp=float(sys.argv[2]); part=sys.argv[1]; W,H=int(108.4*pp),int(84*pp); d=vectors(part); g=mask(d['ground'],W,H,pp); o=mask(d['orn'],W,H,pp); c=mask(d['cut'],W,H,pp); n=mask(d['num'],W,H,pp); no=mask(d['nori'],W,H,pp); nc=mask(d['ncut'],W,H,pp)
    im=np.full((H,W),.75,np.float32); 
    for G_,O_,C_ in((g,o,c),(n,no,nc)): im=im*(1-G_)+.1*G_; im=im*(1-O_)+O_*.95; im=im*(1-C_*O_)+.1*C_*O_
    save(HERE+'/cache/etch.png',np.dstack([im]*3+[np.ones_like(im)]))
