"""crops.py <out> z [codes]   close-ups, 1200x1500, all five dyes          w   the photo on a man, 1200x1600
crops.py <out> b   tag and label out of the brand folder               o <Grenze.ttf> <Ysabeau.ttf>   link cards, 1200x630
crops.py <out> x   light copies of the finished black photos, for the preview to carry"""
import sys,os,json,shutil
import cv2,numpy as np; cv2.setNumThreads(1)
from concurrent.futures import ProcessPoolExecutor
import make as M; from make import D,X,Y,src,keep,dye,LIFT,CAT,save
# where to look: middle x, middle y and width in card units (800 wide), and the side
AT=dict(pl06=(404,322,330,'f'),pl12=(396,262,250,'f'),pl18=(452,330,330,'f'),pl00=(400,318,330,'f'),kn06=(640,420,270,'f'),kn12=(400,322,330,'f'),kn18=(400,208,290,'f'),kn00=(486,336,300,'f'),ho06=(486,360,330,'f'),ho12=(400,262,300,'f'),ho18=(388,372,340,'f'),ho00=(446,250,320,'f'),ls06=(610,268,320,'f'),ls12=(400,360,300,'b'),ls18=(560,352,330,'f'),ls00=(566,268,330,'f'))
def cut(a,c):
    cx,cy,w,_=AT[c]; h=w*1.25; k=1200/(w/.452); M_=np.float32([[k,0,-X(cx-w/2)*k],[0,k,-Y(cy-h/2)*k]]); b=a.astype(np.float32); b[...,:3]*=b[...,3:]/255.; o=cv2.warpAffine(b,M_,(1200,1500),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT); al=np.clip(o[...,3:],0,255); f=np.where(al>0,o[...,:3]*255./np.maximum(al,1e-3),0)
    s=cv2.GaussianBlur(f,(0,0),2.2); f=f+(f-s)*.55; n=cv2.GaussianBlur(np.random.default_rng(3).normal(0,1,(1500,1200)).astype(np.float32),(0,0),.8); f=f*(1+.035*(n/n.std()))[...,None]; return np.clip(np.dstack([f,al])+.5,0,255).astype(np.uint8)       # a little sharpness and grain back after enlarging
def one(j):
    c,p,out=j; s=AT[c][3]
    if c=='ls18': I=[src(f'ls18-{n}-{s}') for n in range(5)]
    else: a=src(f'{c}-{s}'); k=keep(c,s,a); I=[a if n==4 else dye(a,p['colors'][n]['hex'],lift=LIFT[p['colors'][n]['hex']],keep=k) for n in range(5)]
    for n,a in enumerate(I): save(f'{out}/z/{c}-{n}.webp',cut(a,c),80)
    return c
LIGHT={'06':('#1b2229','#5b6d7c'),'12':('#232425','#6b6e70'),'18':('#241811','#84583a'),'00':('#0f1014','#43464f')}; INK={'06':'#e9eef1','12':'#efede8','18':'#f4e9db','00':'#e6e8e3'}
def link(out,name,hour,shot,title,sub,head,text,size=112):
    """what people see when they send each other a link: the piece in the light of its hour, the noon line, the name"""
    from PIL import Image,ImageDraw,ImageFont
    s,l=[np.array([int(c[i:i+2],16) for i in (1,3,5)],np.float32) for c in LIGHT[hour]]; y,x=np.mgrid[0:630,0:1200].astype(np.float32); t=np.clip(np.hypot((x-880)/620,(y-290)/470),0,1)[...,None]; t=t*t*(3-2*t); im=Image.fromarray(np.clip(l*(1-t)+s*t+np.random.default_rng(2).normal(0,1.2,(630,1200,1)),0,255).astype(np.uint8))
    if shot.shape[2]==4: g=Image.fromarray(cv2.cvtColor(cv2.resize(shot,(576,720),interpolation=cv2.INTER_AREA),cv2.COLOR_BGRA2RGBA)); im.paste(g,(592,-45),g)
    else:                                                          # a photo: it fades into the dark on its left
        g=cv2.resize(shot,(640,853),interpolation=cv2.INTER_AREA)[60:690,:,::-1]; a=np.asarray(im).astype(np.float32); f=np.clip((np.arange(640)-20)/260,0,1)[None,:,None]; f=f*f*(3-2*f); a[:,560:]=a[:,560:]*(1-f)+g*f; im=Image.fromarray(a.astype(np.uint8))
    d=ImageDraw.Draw(im); f=ImageFont.truetype(head,size); L=[]; cur=''
    for w in title.split():
        q=(cur+' '+w).strip()
        if d.textlength(q,font=f)>520 and cur: L.append(cur); cur=w
        else: cur=q
    L.append(cur); lead=size*.92; cap=-d.textbbox((0,0),'M',font=f,anchor='ls')[1]; y=315-(34+cap+(len(L)-1)*lead+58)/2; d.rectangle((60,y,130,y+2),fill='#b08d3e'); y+=34+cap      # y is the baseline
    for q in L: d.text((58,y),q,font=f,fill=INK[hour],anchor='ls'); y+=lead
    d.text((62,y-lead+58),sub,font=ImageFont.truetype(text,36),fill=INK[hour],anchor='ls'); im.save(f'{out}/o/{name}.jpg',quality=88,optimize=True,progressive=True)
if __name__=='__main__':
    out,what=sys.argv[1:3]; cat=json.load(open(CAT)); pick=sys.argv[3:]; os.makedirs(f'{out}/{what}',exist_ok=True)
    if what=='z':
        with ProcessPoolExecutor(3) as ex:
            for r in ex.map(one,[(p['code'],p,out) for p in cat['pieces'] if p['code'] in AT and (not pick or p['code'] in pick)]): print(r,end=' ',flush=True)
        for p in cat['pieces']:                                    # the camp shirts are printed large by shirts.py
            if p['garment']=='bu' and (not pick or p['code'] in pick):
                for n in range(5): f=f"z/{p['code']}-{n}.webp"; shutil.copyfile(M.SHIRTS+f,f'{out}/{f}')
    if what=='w':
        a=src('kn00-w'); save(f'{out}/w/kn00.webp',cv2.resize(a[...,:3],(1200,1600),interpolation=cv2.INTER_AREA),84)
    if what=='o':
        G={g['code']:g['name'] for g in cat['garments']}; get=lambda f:cv2.imread(f'{out}/{f}.webp',-1)
        for p in cat['pieces']: link(out,p['code'],p['hour'],get(f"i/{p['code']}-{p['lead']}-{p['side']}"),p['name'],G[p['garment']],*pick)
        link(out,'meridian','00',get('w/kn00'),'Meridian',f"{len(cat['pieces'])} pieces for four hours of the day",*pick,size=150)
    if what=='x':
        for k in [f'{c}-{s}' for c in AT if c!='ls18' for s in 'fb']+[f'ls18-{n}-{s}' for n in range(5) for s in 'fb']+['kn00-w']: save(f'{out}/x/{k}.webp',src(k),94)
        shutil.copyfile(D+'done/ls00-b-keep.png',f'{out}/x/ls00-b-keep.png')
    if what=='b':
        W=D+'../meridian/world/'
        for n in ('tag','label'): a=cv2.imread(W+n+'_final.png')[...,:3]; save(f'{out}/b/{n}.webp',a,84); print(n,a.shape)
    print()
