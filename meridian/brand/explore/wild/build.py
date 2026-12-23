from final import *; from atelier import *; import numpy as np, shutil
opts=[swap(),arch(),noon()]
for i,m in enumerate(opts,1): open(f'option{i}.svg','w').write(src(m))
open('alt_thorn.svg','w').write(src(thorn())); shutil.copy('option1.svg','best.svg')
WW,HH=1800,1200
sh=np.ones((HH,WW,4),np.float32); sh[...,:3]=hex2rgb('#ffffff')[:3]
def put(im,x,y):
    h,w=im.shape[:2]; a=im[...,3:4]; sh[y:y+h,x:x+w,:3]=im[...,:3]*a+sh[y:y+h,x:x+w,:3]*(1-a)
for i,m in enumerate(opts):
    x=i*400
    put(svg(src(m,'#000','#fff',.11,True),400,400),x,0); put(svg(src(m,'#fff','#000',.11,True),400,400),x,400)
    for r,(f,b) in enumerate((('#000','#fff'),('#fff','#000'))):
        sh[800+r*200:1000+r*200,x:x+400,:3]=0 if r else 1
        xx=x+40
        for p in (96,48,24,16):
            put(svg(src(m,f,b,.03,True),p,p),xx,852+r*200+(96-p)); xx+=p+36
# context: garment 56 x 72 cm
P=7.6
def tee(back):
    n='C24 9 32 9 40 3' if back else 'C22 13 34 13 40 3'
    bone='#d8d2c4'
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 0 84 78"><path d="M16 3 {n} L56 8 L69 28 L58 34 L56 30 L56 75 L0 75 L0 30 L-2 34 L-13 28 L0 8Z" fill="#17181a"/><path d="M0 30L1.5 14 M56 30L54.5 14 M0 73.4H56" stroke="#2c2e31" stroke-width=".35" fill="none"/><path d="M16 3 {n}" fill="none" stroke="#33363a" stroke-width="1.6"/></svg>'
    im=svg(s,int(84*P),int(78*P))
    d,(x0,y0,x1,y1)=opts[0]; w,h=(x1-x0)*10,(y1-y0)*10
    if back: S=45/h; cx,cy=28,38
    else: S=3/w; cx,cy=39,22
    q=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 0 84 78"><g transform="translate({cx-S*(x0+x1)*5} {cy}) scale({S})"><path fill="{bone}" d="{d}"/></g></svg>',int(84*P),int(78*P))
    return over(im,q,0,0)
sh[:,1200:,:3]=hex2rgb('#b9b5ab')[:3]
B=tee(True); F=tee(False)
put(resize(B,int(B.shape[1]*.93),int(B.shape[0]*.93)) ,1204,8)
k=.50; F=resize(F,int(F.shape[1]*k),int(F.shape[0]*k)); put(F,1212,760)
# 30 mm one-thread satin close-up
n=196; pad=22; N=n+2*pad
m=svg(src(opts[0],'#000',None,0,False),n*3,int(n*3*108/102.5))[...,3]
M=np.zeros((N*3,N*3),np.float32); oy=(N*3-m.shape[0])//2; M[oy:oy+m.shape[0],pad*3:pad*3+n*3]=m
yy,xx=np.mgrid[0:N*3,0:N*3]
rng=np.random.default_rng(4); row=yy//6; amp=rng.normal(0,.05,N*3)[row]
hgt=blur(M,7); gx=np.gradient(hgt,axis=1); gy=np.gradient(hgt,axis=0)
th=.62+.38*np.sin(np.pi*((yy+.12*xx)%6)/6)**.6
lum=np.clip((.86+amp)*th*(1-3.2*gx-4.5*gy),.12,1.08)
cloth=.085+.012*np.sin(xx*1.05)*np.sin(yy*1.05)+rng.normal(0,.008,M.shape)
cloth*=1-.55*blur(np.roll(M,(6,5),(0,1)),6)
edge=M
im=np.ones((N*3,N*3,4),np.float32); c=np.array(hex2rgb('#e4dece')[:3])
im[...,:3]=np.clip(cloth[...,None]*(1-edge[...,None])+edge[...,None]*lum[...,None]*c,0,1)
im=resize(im,N,N); put(im,1800-N-14,838)
save('sheet.png',sh,40)
