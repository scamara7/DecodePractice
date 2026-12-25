"""every picture of the store out of the finished photos.   make.py <out> [codes…]
i 1200x1500, m 800x1000, k 320x400, s 2200x1100 (five dyes wide, front over back), z close-ups 1200x1500, w on a man 1200x1600"""
import sys,os,json
import cv2,numpy as np; cv2.setNumThreads(1)
from concurrent.futures import ProcessPoolExecutor
D=''; SHIRTS='shirts/'; CAT='../../store/data/catalog.json'
import serpent; from dye import dye,clean; from card import card
H,W=2240,1680; X=lambda x:x/.452-44.96; Y=lambda y:y/.452+28
SRC={'kn00-f':'ph/seq-4.1.png','kn00-b':'ph/seq-4.2.png','pl00-f':'ph/seq-6.1.png','kn12-f':'ph/seq-7.1.png','ho00-f':'ph/seq-8.1.png','ls00-f':'ph/seq-9.1.png','ho06-f':'done/ho06-c.png','kn00-w':'ph/seq-4.4.png'}
def src(k):                                                          # the finished black photo: as it was made, or the lighter copy that travels with the preview
    f=SRC.get(k,f'done/{k}.png'); f=f if os.path.exists(D+f) else f'done/{k}.webp'; a=cv2.imread(D+f,cv2.IMREAD_UNCHANGED); return clean(a) if f.startswith('ph/') and a.shape[2]==4 else a
def reg(*P):
    m=np.zeros((H,W),np.uint8)
    for p in P:
        if len(p)==3 and not isinstance(p[0],tuple): cv2.circle(m,(int(X(p[0])),int(Y(p[1]))),int(p[2]/.452),255,-1)
        elif len(p)==4 and not isinstance(p[0],tuple): m[int(Y(p[1])):int(Y(p[3])),int(X(p[0])):int(X(p[2]))]=255
        else: cv2.fillPoly(m,[np.array([[X(a),Y(b)] for a,b in p],np.int32)],255)
    return m>0
def metal(a,r,thr=66,close=7,grow=3):
    m=((a[...,:3].max(-1)>thr)&r).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((close,close),np.uint8)); m=cv2.dilate(m,np.ones((grow,grow),np.uint8)); return cv2.GaussianBlur(m.astype(np.float32),(0,0),.9)
def golden(a,r=None):
    f=a[...,:3].astype(np.float32); k=np.clip((cv2.GaussianBlur(f[...,2]-f[...,0],(0,0),.8)-7)/16,0,1); k=np.clip(cv2.dilate(k,np.ones((3,3),np.uint8)),0,1); return k if r is None else k*r
def tapes(back):
    from sleeves import ARM,settle,curve,band,CM
    m=np.zeros((H,W),np.float32); q=ARM if not back else [(311,147),(294,153),(270,165)]+ARM[3:]; w=.48*CM
    for mir in (0,1): off,_=band(settle(curve([(800-x if mir else x,y) for x,y in q],s=0),mir),w/2+6); m=np.maximum(m,np.clip(w/2+1.5-np.abs(off),0,1))
    if back: off,_=band(curve([(400,196),(400,300),(400,500),(400,700),(400,826)]),w/2+6); m=np.maximum(m,np.clip(w/2+1.5-np.abs(off),0,1))
    return m
EYE={'pl06':206,'pl12':206,'pl18':206,'pl00':238,'kn06':182,'kn12':305,'kn18':262,'kn00':182,'ho06':398,'ho12':398,'ho18':398,'ho00':398,'ls06':184,'ls12':184,'ls18':184,'ls00':184}
def keep(c,s,a):
    k=np.zeros((H,W),np.float32); add=lambda m:np.maximum(k,m)
    if s=='b': k=add(metal(a,reg((402.5 if c in('kn06','kn00') else 400.5 if c=='kn12' else 400,EYE[c],12.2)),52,3,3) if c!='kn18' else 0*k)
    t=c+s
    if t=='pl06f': k=add(metal(a,reg((388,186,420,372),(400,388,8)),58,9))
    if t=='pl12f': k=add(metal(a,reg([(330.5,262.5),(370.5,256.5),(357,291),(352.5,291)],[(423.5,243.5),(479,251.5),(447.5,291),(443,291)]),30,25,1))
    if c in('ho18','kn18'): k=add(golden(a))
    if c=='pl18': f=a[...,:3].astype(np.float32); k=add(np.clip((f[...,2]-f[...,0]-10)/18,0,1))      # only the thread: the groove beside it takes the dye
    if t=='kn12f': k=add(metal(a,reg((400.5,305,16)),70,5))
    if t=='kn00f':
        yy,xx=np.mgrid[0:H,0:W]; r=np.hypot(xx-X(399),yy-Y(379))*.452; k=add(np.clip(2.6-np.abs(r-111.5),0,1).astype(np.float32))
    if t=='ho12f': k=add(metal(a,reg((370,176,432,860)),70,11))
    if t=='ho12b': k=add(metal(a,reg((395,402,405,840)),30,11))
    if t=='ho00f': k=add(metal(a,reg([(474,128),(505,128),(503,215),(492,262),(470,286),(438,300),(414,318),(406,345),(403,380),(402,930),(370,930),(371,380),(376,335),(392,302),(420,280),(452,266),(470,240),(476,205)]),60,9))
    if t=='ho00b': k=add(metal(a,reg((391,430,409,820)),60,9))
    if c=='ls06': k=add(tapes(s=='b'))
    if t=='ls12b': k=add(metal(a,reg((330,206,470,594)),46,3))
    if t=='ls12f': k=add(metal(a,reg((462,318,5)),46,3))
    if t=='ls00f': k=add(serpent.mask())
    if t=='ls00b': k=add(cv2.imread(D+'done/ls00-b-keep.png',0).astype(np.float32)/255)
    return np.clip(k,0,1)
LIFT={'#141c2e':.60,'#2f3236':.56,'#33241b':.54,'#3d1117':.60,'#1f2a20':.58}
THREAD={'pl18#3d1117':(.80,1.02,1.45)}                                   # blue, green, red: a thin gold thread on dark red looks green unless it is a little redder
def dyed(a,c,h,k): return dye(a,h,lift=LIFT[h],keep=k,metal=THREAD.get(c+h,(1.,1.,1.)))
def colors(c,s,p):
    if c[:2]=='bu':
        out=[]
        for n in range(5):
            a=cv2.imread(SHIRTS+f'i/{c}-{n}-{s}.webp',cv2.IMREAD_UNCHANGED)
            if s=='b':                                              # the eyelet, from the photo of the sweater's back
                b=src('kn00-b').astype(np.float32); ex,ey=X(402.5),Y(182); q=.74; R=22; g=np.mgrid[-R:R+1,-R:R+1].astype(np.float32); e=cv2.remap(b,ex+g[1]/q,ey+g[0]/q,cv2.INTER_AREA if False else cv2.INTER_LINEAR); r=np.hypot(g[0],g[1]); m=np.clip(24.5*q-r+.5,0,1)[...,None]; x,y=600,int({'bu06':150,'bu12':163,'bu18':150,'bu00':156}[c]*1.5); w=a[y-R:y+R+1,x-R:x+R+1,:3].astype(np.float32); sh=np.clip(1-np.abs(np.hypot(g[0]-2,g[1]-1.5)-25*q)/5,0,1)[...,None]*.5; w=w*(1-sh*(1-m)); a[y-R:y+R+1,x-R:x+R+1,:3]=np.clip(w*(1-m)+e[...,:3]*m,0,255)
            out.append(a)
        return out
    if c=='ls18': return [card(src(f'ls18-{n}-{s}')) for n in range(5)]
    a=src(f'{c}-{s}'); k=keep(c,s,a); out=[]
    for n in range(5): h=p['colors'][n]['hex']; out.append(card(a if n==4 else dyed(a,c,h,k)))
    return out
def save(f,a,q): cv2.imwrite(f,a,[cv2.IMWRITE_WEBP_QUALITY,q])
def small(a,w,h):
    b=a.astype(np.float32); b[...,:3]*=b[...,3:]/255.; b=cv2.resize(b,(w,h),interpolation=cv2.INTER_AREA); al=b[...,3:]; b[...,:3]=np.where(al>0,b[...,:3]*255./np.maximum(al,1e-3),0); return np.clip(b+.5,0,255).astype(np.uint8)
def one(j):
    c,s,p,out,mid=j; I=colors(c,s,p)
    for n,a in enumerate(I):
        save(f'{out}/i/{c}-{n}-{s}.webp',a,86)
        if s==p['side']: save(f'{out}/k/{c}-{n}.webp',small(a,320,400),82)
        if f'{c}-{n}-{s}' in mid: save(f'{out}/m/{c}-{n}-{s}.webp',small(a,800,1000),85)
    np.save(f'{out}/.{c}-{s}.npy',np.hstack([small(a,440,550) for a in I])); return c+s
if __name__=='__main__':
    out=sys.argv[1]; cat=json.load(open(CAT)); pick=sys.argv[2:]; P=[p for p in cat['pieces'] if not pick or p['code'] in pick]; mid={f"{d['code']}-{d['color']}-{d['side']}" for d in cat['dial']+cat.get('four',[])}
    for d in 'imksz': os.makedirs(f'{out}/{d}',exist_ok=True)
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(one,[(p['code'],s,p,out,mid) for p in P for s in 'fb']): print(r,end=' ',flush=True)
    for p in P: c=p['code']; save(f'{out}/s/{c}.webp',np.vstack([np.load(f'{out}/.{c}-{s}.npy') for s in 'fb']),80); [os.remove(f'{out}/.{c}-{s}.npy') for s in 'fb']
    print()
