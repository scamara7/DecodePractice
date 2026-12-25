"""The pictures of the line for the brand page.   pack.py <store pictures> <out> [codes]
t/<code>.webp      lead color, lead side, 800 x 1000: the wall and the first twelve
i/<code>-f|b.webp  lead color, 1200 x 1500
x/<code>.webp      the other four colors, 4 columns, front over back, 840 x 1050 each
z/<code>.webp      five close-ups in a row, 800 x 1000 each
w/<code>.webp      on a man, where there is one
img/dye-0..4.webp  the five dyes, cut from the close-ups of Vault. img/tag.webp and img/label.webp come along
Everything else in <out>/img, wordmark-hours.json and thumb.jpg come from a copy of the private page, or from floor.py, hours.py, avatars.py and ../world."""
import sys, os, json, shutil; H=os.path.dirname(os.path.abspath(__file__))
import cv2, numpy as np; cv2.setNumThreads(1)
from concurrent.futures import ProcessPoolExecutor
rd=lambda p: cv2.imread(p,cv2.IMREAD_UNCHANGED)
def small(a,w,h):
    """down in size without a dark or light rim: color weighted by how solid it is"""
    if a.shape[2]==3: return cv2.resize(a,(w,h),interpolation=cv2.INTER_AREA)
    f=a.astype(np.float32); k=f[...,3:]/255; f=cv2.resize(np.dstack([f[...,:3]*k,k]),(w,h),interpolation=cv2.INTER_AREA); k=f[...,3:]
    return np.clip(np.dstack([f[...,:3]/np.maximum(k,1e-3)*(k>1e-3),k*255])+.5,0,255).astype(np.uint8)
def wr(p,a,q): cv2.imwrite(p,a,[cv2.IMWRITE_WEBP_QUALITY,q])
def one(job):
    p,P,O=job; c,l=p['code'],p['lead']
    for v in 'fb': shutil.copyfile(f'{P}/i/{c}-{l}-{v}.webp',f'{O}/i/{c}-{v}.webp')
    wr(f'{O}/t/{c}.webp',small(rd(f'{P}/i/{c}-{l}-{p["side"]}.webp'),800,1000),84)
    wr(f'{O}/x/{c}.webp',np.vstack([np.hstack([small(rd(f'{P}/i/{c}-{n}-{v}.webp'),840,1050) for n in range(5) if n!=l]) for v in 'fb']),80)
    wr(f'{O}/z/{c}.webp',np.hstack([small(rd(f'{P}/z/{c}-{n}.webp'),800,1000) for n in range(5)]),80)
    if 'w' in p['shots']: shutil.copyfile(f'{P}/w/{c}.webp',f'{O}/w/{c}.webp')
    return c
if __name__=='__main__':
    P,O=sys.argv[1:3]; only=sys.argv[3:]; [os.makedirs(f'{O}/{d}',exist_ok=True) for d in ('t','i','x','z','w','img')]
    Q=[p for p in json.load(open(H+'/../store/data/catalog.json'))['pieces'] if not only or p['code'] in only]
    with ProcessPoolExecutor(4) as ex: print(*ex.map(one,[(p,P,O) for p in Q]))
    for i in range(5): wr(f'{O}/img/dye-{i}.webp',small(rd(f'{P}/z/kn12-{i}.webp')[420:1480,280:920,:3],640,1060),84)
    for f in ('tag','label'): shutil.copyfile(f'{P}/b/{f}.webp',f'{O}/img/{f}.webp')
