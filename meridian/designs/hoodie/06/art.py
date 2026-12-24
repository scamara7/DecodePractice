import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *
from atelier import brand, lettering as L, thread as T
import studio as st, numpy as np, pickle, functools
import rw_robe as RB, rw_letters as LT
from rw_cloth import colour, drop, spline
from shapely.geometry import Point
from shapely.ops import unary_union
G='hoodie'
META=dict(id='hoodie-06', garment=G, hour='06', name='Ring Walk', hood='lining',
  line='A champion\'s robe with a hood. Twelve rounds, before breakfast.',
  story='The walk to the ring, worn to the gym at six. Quilted satin lapels cross over the chest and a satin belt ties at the waist; on the back, twelve letters stand for twelve rounds, and the O is the bell. The rope is real enough that somebody will try to pull it. The hood is lined in the lapel satin with one card stitched inside: round 12. The punchline is below the belt.',
  technique='Cut and sew: diamond-quilted satin lapels, hood edge and cuffs with corded piping; pleated satin belt; chenille on tackle twill with satin-stitched edge; bell in metallic thread. Also prints as one all-over panel.',
  hero='front', lead=2, crop=('back',64.0,25.2),
  print='Front: lapels from neck to waist, belt 45 cm down, tails to the rib. Back: lettering 38 x 25 cm, 10 cm below the neck; bell rope to 64 cm down; script 21 cm wide right under the belt. Hood lining: quilted satin both sides, one 13.6 x 18 cm round card on the wearer\'s left; drawn mirrored on the hood panel so it reads right when you look in.',
  colors=[
    dict(lat='66N', name='Ice Bath',    sheen=1.35, garment='#e6ecee', trim='#d5dfe3', swatch=['#16264a','#a9c8dc','#c9ced6'], satin=('#4f7391','#a9cbe0','#e6f4fb'), belt=('#0b1430','#1d3263','#6f8fc4'), pipe=('#0a1226','#1b2c55','#5d78ad'), felt='#16264a', edge='#0e1a36', pile='#f3f7f8', bell=('#5d6570','#aeb6c0','#f4f8fb'), bellm='metallic', script='#16264a', rope=('#0b1430','#24407c','#8fb0e0'), card='#f6f8f7', num='#16264a', numedge='#7fa9c4', cardedge='#16264a', fringe=('#4f7391','#9cc3dc','#e6f4fb'), shade='#1a2b44'),
    dict(lat='23N', name='Raw Eggs',    sheen=1.3, garment='#f2e7cb', trim='#ead9b2', swatch=['#f2a51d','#23190f','#ffffff'], satin=('#a85a06','#f3a81f','#ffe08a'), belt=('#0d0906','#2a1f16','#7a6552'), pipe=('#0d0906','#231910','#6b5a4a'), felt='#23190f', edge='#120c07', pile='#fff8e6', bell=('#a55a05','#f2a51d','#ffeaa3'), bellm='rayon', script='#23190f', rope=('#a85a06','#f3a81f','#ffe08a'), card='#fffaf0', num='#ee9c14', numedge='#23190f', cardedge='#23190f', fringe=('#a85a06','#f3a81f','#ffe08a'), shade='#4a2c0c'),
    dict(lat='0',   name='Main Event',  sheen=1.4, garment='#cf1a1e', trim='#b31418', swatch=['#f7a3bf','#fff3dc','#e0a53a'], satin=('#a23a5f','#f59ab9','#ffdbe6'), belt=('#9a8560','#faeed4','#ffffff'), pipe=('#8a7a5e','#fbf0d8','#ffffff'), felt='#5a0712', edge='#f59ab9', pile='#fff3dc', bell=('#8a5410','#e0a53a','#fff0b4'), bellm='metallic', script='#fff3dc', rope=('#8a5410','#e0a53a','#fff0b4'), card='#fff7e6', num='#cf1a1e', numedge='#5a0712', cardedge='#f59ab9', fringe=('#8a5410','#e0a53a','#fff0b4'), tie='#a81317', shade='#2a0408'),
    dict(lat='23S', name='Cut Man',     sheen=1.35, garment='#4b2a1c', trim='#3b2015', swatch=['#d8793a','#f0dcb4','#7fa3a0'], satin=('#7c3512','#d67a3c','#ffc58a'), belt=('#2c4a4a','#7da39f','#d3e8e0'), pipe=('#8b795a','#f0dcb4','#fff6e0'), felt='#1f0f0a', edge='#d67a3c', pile='#f0dcb4', bell=('#7a4a18','#cf9440','#ffe2a0'), bellm='metallic', script='#f0dcb4', rope=('#8b795a','#f0dcb4','#fff6e0'), card='#f4e4c2', num='#4b2a1c', numedge='#d67a3c', cardedge='#7da39f', shade='#120805'),
    dict(lat='66S', name='Undisputed',  sheen=1.2, garment='#121216', trim='#0c0c0f', swatch=['#d9a441','#34343c','#f4ead2'], satin=('#0b0b0f','#30313a','#a9abb8'), belt=('#7a4c0c','#d9a441','#fff0b8'), pipe=('#6d4510','#d9a441','#ffeeb0'), felt='#8e6218', edge='#e6b552', pile='#f6eedb', bell=('#7a4c10','#dba540','#fff2bc'), bellm='metallic', script='#e2ad48', rope=('#7a4c0c','#d9a441','#fff0b8'), card='#f6eedb', num='#121216', numedge='#d9a441', cardedge='#d9a441', shade='#000000')])
def cached(name,pp,fn):
    f=f'{HERE}/cache/{name}_{pp:g}.pkl'; src=max(os.path.getmtime(f'{HERE}/{k}.py') for k in ('rw_robe','rw_cloth'))
    if os.path.exists(f) and os.path.getmtime(f)>src: return pickle.load(open(f,'rb'))
    r=fn(pp); r=[{k:(np.round(np.clip(v,0,1.25)*200).astype(np.uint8) if isinstance(v,np.ndarray) and v.ndim==2 else v) for k,v in l.items()} for l in r]
    if pp<=40: pickle.dump(r,open(f,'wb'))
    return r
fl=lambda a:a.astype(np.float32)/200
def tassel(c,l,pp):
    """bullion fringe under a wrapped head"""
    rope=l.get('rope'); n=6.6 if rope else 8.0; W=4.4 if rope else 5.2; h=n+3.4; w=W+3; q=int(w*pp),int(h*pp); X,Y=np.meshgrid((np.arange(q[0])+.5)/pp-w/2,(np.arange(q[1])+.5)/pp-1.0); a=np.arctan2(l['ang'][0],l['ang'][1]); X=X-Y*np.tan(a)*.75; r=np.random.default_rng(l['seed'])
    K=c['rope'] if rope else c['fringe']; half=np.interp(Y,[0,.5,1.3,1.6,2.1,2.9,4.2,n],[.70,1.15,1.0,1.0,W*.29,W*.37,W*.43,W*.46]); ln=n+.35*L_n(X*2.2+l['seed'])+.12*L_n(X*9)
    f=((np.abs(X)<half)&(Y>1.25)&(Y<ln)).astype(np.float32); f=blur(f,.35); deg=90-np.degrees(np.arctan2(X/half*(W*.10),1.6)*np.clip(3-Y,0.15,1))+7*np.sin(X*2.3+Y*.9+l['seed'])*np.clip(Y/n-.15,0,1)-np.degrees(a)*.75
    A=T.satin(f,K[1],pp,flow=deg.astype(np.float32),thread_mm=1.15,max_mm=80,raise_mm=1.2,sheen=.8,seed=l['seed'],density=.95)
    hd=blur(((np.abs(X)<half)&(Y>-.05)&(Y<.98)).astype(np.float32),.35); A=over(A,T.satin(hd,K[1],pp,flow=90,thread_mm=.7,raise_mm=2.4,max_mm=20)); bd=blur(((np.abs(X)<half*1.08)&(Y>.95)&(Y<1.55)).astype(np.float32),.35); A=over(A,T.satin(bd,c['tie'],pp,flow=0,thread_mm=.6,raise_mm=1.8,max_mm=30))
    s=drop(A[...,3],pp,.3,.18,.3,.5); return over(ink(s,c['shade']),A),int(round((l['tassel'][0]-w/2)*pp)),int(round((l['tassel'][1]-1.2)*pp))
def L_n(x): return np.sin(x)*.5+np.sin(x*2.7+1)*.3+np.sin(x*6.1+2)*.2
def off(panel): return st.spec(G)['landmarks'][panel]['centre_x']-RB.CX    # the art is drawn round x 70.4 and follows the pattern
def dress(cv,layers,c,pp,dx=0.):
    for l in layers:
        if 'tassel' in l: a,x,y=tassel(c,l,pp); cv=over(cv,a,x+int(round(dx*pp)),y); continue
        ox,oy=dx,0
        if 'cuff' in l: q=st.spec(G)['landmarks']['front']['cuff_centres_left_right'][l['cuff']]; ox=q[0]-(134.6 if l['cuff'] else 6.2); oy=q[1]-49.4
        x,y=int(round((l['box'][0]+ox)*pp)),int(round((l['box'][1]+oy)*pp)); r=l['role']
        if l.get('s') is not None: cv=over(cv,ink(fl(l['s'])*c.get('sh',1.),c['shade']),x,y)
        cv=over(cv,colour(fl(l['t']),fl(l['g']),fl(l['m']),c[r],1. if r in('satin','belt') else .6),x,y)
    return cv
def plug(g,least=1.1):
    """close the pinholes a cutter would never cut"""
    from shapely.geometry import Polygon
    g=g.buffer(.12,join_style=2,mitre_limit=2).buffer(-.12,join_style=2,mitre_limit=2); return unary_union([Polygon(p.exterior,[h for h in p.interiors if Polygon(h).area>least and not Polygon(h).buffer(-.27).is_empty]) for p in getattr(g,'geoms',[g])])
@functools.lru_cache(2)
def type_masks(pp):
    A,B,o=LT.build(); j=A[0]
    for g in A[1:]+B: j=j+g
    box=(41,8,100,44); bell=L.shape(Point(o[0],o[1]).buffer(o[2],128)); m=L.raster(j,pp,box=box); u=L.raster(L.shape(plug(L.grow_shape(j,.62,corner='mitre').geom.union(Point(o[0],o[1]).buffer(o[2]+.45,96)))),pp,box=box); bg=L.raster(L.grow_shape(bell,.45,corner='round'),pp,box=box); return box,m*(1-L.raster(L.grow_shape(bell,.25,corner='round'),pp,box=box)),np.maximum(u,bg),o
def bell(c,o,pp):
    R=o[2]; w=int(2*(R+1)*pp); X,Y=np.meshgrid((np.arange(w)+.5)/pp-R-1,(np.arange(w)+.5)/pp-R-1); r=np.hypot(X,Y); th=np.arctan2(Y,X); ring=lambda a,b:np.clip((r-a)*pp+.5,0,1)*np.clip((b-r)*pp+.5,0,1)
    tan=np.degrees(th)+90; d,b,h=c['bell']; ang=lambda ph:.5+.5*np.cos(2*(th-ph)); sp=lambda ph,k:np.clip(np.cos(2*(th-ph)),0,1)**k
    def met(ph,lo,hi): g=np.clip(lo+(hi-lo)*(.62*sp(ph,1.6)+.5*sp(ph,9)+.18*sp(ph+1.1,5)),0,1); return ramp(g,[d,b,h])[...,:3].astype(np.float32)
    M=c['bellm']; A=T.satin(ring(0,R),mix(d,'#000000',.45),pp,flow=tan,raise_mm=.3,material='rayon')
    A=over(A,T.satin(ring(R-1.55,R),met(-2.35,.42,1.0),pp,flow=np.degrees(th),raise_mm=1.3,max_mm=20,material=M))
    for a0,a1,lo,hi,rm in ((R-3.35,R-1.85,.30,1.,.9),(2.6,R-3.75,.38,1.,.9)): A=over(A,T.satin(ring(a0,a1),met(-2.35,lo,hi),pp,flow=np.degrees(th),raise_mm=rm,max_mm=17,thread_mm=.45,material=M))
    A=over(A,T.satin(ring(R-3.72,R-3.38),mix(d,b,.55),pp,flow=np.degrees(th),raise_mm=1.0,material='rayon'))
    A=over(A,T.satin(ring(2.1,2.75),met(.8,.35,1.),pp,flow=np.degrees(th),raise_mm=1.4,material=M)); A=over(A,T.satin(ring(0,1.12),met(-2.35,.3,1.),pp,flow=35,raise_mm=1.8,max_mm=24,material=M))
    for i in range(12):   # twelve studs on the flange, one per round; the first is the long one
        a=np.radians(i*30-90); p=X*np.cos(a)+Y*np.sin(a); q=-X*np.sin(a)+Y*np.cos(a); L0=.62 if i else .78; mk=np.clip((L0/1-np.abs(p-(R-.78)))*pp+.5,0,1)*np.clip(((.17 if i else .3)-np.abs(q))*pp+.5,0,1); A=over(A,T.satin(mk,c['felt'] if c['lat']!='66S' else '#1a1208',pp,flow=float(np.degrees(a)+90),raise_mm=.9))
    s=drop(A[...,3],pp,.35,.2,.32,.55); return over(ink(s,c['shade']),A),R+1
def back(c,pp):
    cv=st.canvas(G,'back',pp); box,m,u,o=type_masks(pp); D=off('back'); x,y=int(round((box[0]+D)*pp)),int(round(box[1]*pp))
    cv=dress(cv,cached('back0',pp,lambda p:RB.collarback(p)+RB.cuff(p,0)+RB.cuff(p,1)+RB.beltback(p)),c,pp,D)
    t=T.tackle_twill(u,c['felt'],c['edge'],pp,width_mm=2.6); cv=over(cv,ink(drop(t[...,3],pp,.4,.2,.3,.45),c['shade']),x,y); cv=over(cv,t,x,y); cv=over(cv,T.chenille(m,c['pile'],pp,yarn_mm=1.6,loop_mm=2.7,pile_mm=3.4),x,y)
    b,r=bell(c,o,pp); cv=over(cv,b,int(round((o[0]+D-r)*pp)),int(round((o[1]-r)*pp)))
    s=L.outline('before breakfast','Yesteryear',400,5).fit(w=21.4); s=L.map_points(s,lambda X,Y:(X,Y-.045*X)).at(75.0,52.7); bb=(60,46,94,60); cv=over(cv,T.satin(L.raster(L.grow_shape(s,.03,corner='round'),pp,box=bb),c['script'],pp,raise_mm=1.0),int(round((60+D)*pp)),int(46*pp))
    cv=dress(cv,cached('ropeb',pp,lambda p:RB.bellrope(p,o[0],o[1]+o[2]-.9)),c,pp,D); return cv
def front(c,pp): return dress(st.canvas(G,'front',pp),cached('front',pp,lambda p:RB.front(p)+RB.cuff(p,0)+RB.cuff(p,1)),c,pp,off('front'))
def hood(c,pp,right):
    p='hoodR' if right else 'hoodL'; cv=dress(st.canvas(G,p,pp),cached(p+'lin',pp,lambda q:RB.hoodlining(q,right)),c,pp)
    if not right: return cv            # one card only: the last round, on the side the cornerman sees
    cx=20.6 if right else 9.5; W,H=13.6,18.0; bb=(cx-10,6,cx+10,31); w,h=int(20*pp),int(25*pp)
    from shapely import affinity as AF; from shapely.geometry import box as bxx
    tilt=4 if right else -4; cy=18.6; rot=lambda g:AF.rotate(AF.scale(g,-1,1,origin=(cx,cy)),tilt,origin=(cx,cy))   # lining: drawn from the wrong side of the panel, so it reads right when you look into the hood
    card=L.raster(L.shape(rot(bxx(cx-W/2,cy-H/2,cx+W/2,cy+H/2).buffer(-.5).buffer(.5,8))),pp,box=bb)
    n=L.numerals('12' if right else '1',height=10.6,width=.62,stroke=.235,chamfer=.2,gap=.11); n=n.fit(w=10.2) if right else n; n=n.at(cx,cy+1.9); n=L.shape(rot(n.geom)); r=L.outline('ROUND','AlfaSlabOne',400,3,.05,optical=.6).fit(w=9.6).at(cx,cy-6.1); r=L.shape(rot(r.geom)); R=lambda g:L.raster(g,pp,box=bb)
    a=T.patch(card,pp,'twill',c['card'],[T.satin(R(r),c['num'],pp,raise_mm=.8),T.tackle_twill(R(L.grow_shape(n,.30,corner='mitre')),c['numedge'],c['numedge'],pp,width_mm=1.8),T.satin(R(n),c['num'],pp,raise_mm=1.2,max_mm=14)],c['cardedge'],border_mm=3.4)
    return over(over(cv,ink(drop(a[...,3],pp,.45,.2,.3,.5),c['shade']),int(round(bb[0]*pp)),int(round(bb[1]*pp))),a,int(round(bb[0]*pp)),int(round(bb[1]*pp)))
def art(panel,c,pp):
    c=dict(c); c.setdefault('fringe',c['rope']); c.setdefault('tie',c['belt'][1])
    return front(c,pp) if panel=='front' else back(c,pp) if panel=='back' else hood(c,pp,panel=='hoodR')
