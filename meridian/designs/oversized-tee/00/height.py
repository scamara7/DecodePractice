"""the ride-height sign, except the ruler is in hours. sheet 11 x 21.5 cm"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L; import importlib; K=importlib.import_module('atelier.ink')
import shapely, shapely.geometry as sg, shapely.affinity as sa
W,H=11.,21.5
def box(x0,y0,x1,y1,r=0): return sg.box(x0+r,y0+r,x1-r,y1-r).buffer(r,24) if r else sg.box(x0,y0,x1,y1)
def word(t,w,cx,cy,h=None,f='HoltwoodOneSC',track=.02):
    o=L.outline(t,f,400,2,track,optical=.5); k=w/o.width; ky=k if h is None else h/o.height; return shapely.make_valid(L.map_points(o,lambda x,y:(x*k,y*ky)).at(cx,cy).geom)
def hand():
    """a sign painter's hand, pointing right. origin at the fingertip"""
    c=lambda pts,r0,r1:shapely.union_all([sg.Point(*a).buffer(ra,24).union(sg.Point(*b).buffer(rb,24)).convex_hull for (a,ra),(b,rb) in zip(zip(pts[:-1],np.linspace(r0,r1,len(pts))[:-1]),zip(pts[1:],np.linspace(r0,r1,len(pts))[1:]))])
    index=c([(-2.55,-.30),(-1.3,-.34),(-.34,-.26)],.40,.33); palm=box(-3.75,-.80,-1.85,1.18,.42); f=[c([(-2.55,.36+.0),(-1.62,.36)],.33,.33),c([(-2.6,.80),(-1.74,.80)],.29,.29),c([(-2.65,1.16),(-1.96,1.16)],.24,.24)]; thumb=c([(-3.1,-.62),(-2.35,-.98),(-1.68,-.84)],.36,.27)
    cuff=sg.Polygon([(-4.75,-.98),(-3.72,-.84),(-3.72,1.22),(-4.75,1.36)]).buffer(.05); return index,palm,f,thumb,cuff
def plates(pp):
    bx=(0,0,W,H); h,w=int(H*pp),int(W*pp); m=lambda g:np.pad(q:=L.raster(L.shape(g),pp,bx)[:h,:w],((0,h-q.shape[0]),(0,w-q.shape[1])))
    ln=.085; o={}
    head=sg.Polygon(np.r_[[(.6,9.0),(.6,1.85)],np.c_[5.35-np.cos(t:=np.linspace(0,np.pi,40))*2.6,1.62-1.25*np.sin(t)],[(10.1,1.85),(10.1,9.0)]]).buffer(-.25).buffer(.25+.0,24); post=box(6.15,8.6,9.05,20.6,.12)
    bodies=[post,head]; idx,palm,fs,th,cf=[*hand()]; T=lambda g:sa.translate(sa.scale(g,1.12,1.12,origin=(0,0)),6.1,11.05)
    HA=[T(cf),T(palm),T(th)]+[T(g) for g in fs[::-1]]+[T(idx)]; hs=shapely.union_all(HA)
    K_=[]; face=shapely.union_all([post,head,hs]); sil=face.buffer(.13,16)
    line=[head.exterior.buffer(ln*.6),head.buffer(-.30).exterior.buffer(ln*.45)]; pc=post.difference(head.buffer(.1)).difference(hs.buffer(.13)); line.append(pc.exterior.buffer(ln*.6) if pc.geom_type=='Polygon' else pc.boundary.buffer(ln*.6))
    hl=[]; done=sg.Polygon()
    for g in HA[::-1]: hl.append(g.exterior.buffer(ln*.62).difference(done.buffer(-.03))); done=done.union(g)
    nail=T(sg.Point(-.30,-.34).buffer(.19)); hl.append(sa.scale(nail,1.2,.7).exterior.buffer(.035)); hl+= [T(sg.LineString([(x,-.02),(x+.05,.02)])).buffer(.01) for x in (-1.4,)]; hl+=[T(sg.LineString([(-1.45,-.68),(-1.40,-.52)])).buffer(.035),T(sg.LineString([(-1.62,-.70),(-1.58,-.55)])).buffer(.035)]
    txt=[word('YOU MUST BE',6.7,5.35,2.56,.68),word('TO RIDE',5.0,5.35,8.03,.78)]; cres=sg.Point(5.35,1.28).buffer(.44,40).difference(sg.Point(5.60,1.16).buffer(.37,40)); big=[cres,word('THIS',7.9,5.35,4.05,1.72),word('LATE',7.9,5.35,6.25,1.72)]
    nums=[]; ticks=[]
    for i,(t,y) in enumerate((('12',11.05),('11',13.75),('10',16.45),('9',19.15))): nums.append(word(t,{2:1.05,1:.52}[len(t)] if t!='11' else .86,8.15,y,.92)); ticks.append(sg.box(6.25,y-.055,7.35,y+.055))
    for i in range(1,12):
        y=11.05+i*.675
        if i%4 and y<20.3: ticks.append(sg.box(6.25,y-.03,6.25+(.75 if i%2==0 else .5),y+.03))
    tk=shapely.union_all(ticks).difference(hs.buffer(.14)); bolts=shapely.union_all([sg.Point(x,y).buffer(.14) for x,y in ((1.25,2.56),(9.45,2.56),(1.2,8.35),(9.5,8.35))]); 
    n=K.fbm(W,H,pp,(5.,.22),7,angle=0); nv=K.fbm(W,H,pp,(5.,.22),9,angle=90); F=m(face); hm=m(hs); pm=m(post.difference(head))*(1-hm); g=np.where(pm>.5,nv,n); gr=np.clip(1-np.abs(np.mod(g*9,1)-.5)/.055,0,1)*F*(1-hm)*smoothstep(.40,.6,K.fbm(W,H,pp,1.6,3))
    planks=shapely.union_all([sg.LineString([(.6,y),(10.1,y)]).buffer(.03) for y in (3.02,5.14,7.32)]).intersection(head.buffer(-.3)); tx=m(shapely.union_all(txt+nums)); bg=m(shapely.union_all(big)); bo=m(shapely.union_all(big).buffer(.10)); clear=1-np.maximum(bo,m(shapely.union_all(txt+nums).buffer(.08)))
    ld=np.maximum(np.maximum(m(shapely.union_all(line)),m(shapely.union_all(hl))),np.maximum(m(tk),m(bolts))); key=np.maximum(ld*np.maximum(clear,0),np.maximum(tx,(bo-bg).clip(0,1))); key=np.maximum(key,gr*clear*.999*(gr>.3)); key=np.maximum(key,m(planks)*clear)
    o['face']=F; o['key']=key; o['big']=bg; o['cuff']=m(T(cf).buffer(-.02)); X,Y=grid(w,h,pp,False)
    dots=halft_(np.clip(smoothstep(8.4,20.6,Y)*.55,0,1)*pm+hm*np.clip(smoothstep(10.9,12.7,Y)*.6,0,1)*(1-o['cuff'])+(F-pm-hm).clip(0,1)*smoothstep(6.,9.2,Y)*.4,pp); o['tone']=dots*F
    shd=shapely.union_all([sa.translate(sil,d*.48/14,d*.62/14) for d in range(15)]).difference(face.buffer(.05)); o['shade']=m(shd); o['sil']=m(sil); return o
def halft_(t,pp):
    import importlib.util; k='ot00_ride'; return sys.modules[k].halft(t,pp,.13,45)
