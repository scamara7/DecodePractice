"""pack.py [--force]: dist/ (one file per photo and panel) -> pub/ (the files that get published)
<c> is the two-letter garment code and the hour, for example ot12
m/<c>-f.webp, m/<c>-b.webp   the lead colour, front and back
m/<c>-x.webp                  the other four colours: 4 columns, front over back, 840 x 1050 each
a/<c>-<n>.webp                print art of colour n, all panels on one sheet; the rectangles go into the page data
img/blanks.webp                the thirteen plain garments, 228 x 252 each, in the order of build.G"""
import os, sys, json, glob, shutil, cv2, numpy as np; H=os.path.dirname(os.path.abspath(__file__)); D=H+'/dist'; P=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../p'; F='--force' in sys.argv
from PIL import Image
import build as B
LAT=['66n','23n','0','23s','66s']; new=lambda o,*s: F or not os.path.exists(o) or any(os.path.getmtime(x)>os.path.getmtime(o) for x in s)
rd=lambda p: cv2.imread(p,cv2.IMREAD_UNCHANGED)
def rgba(a): return a if a.shape[2]==4 else np.dstack([a,np.full(a.shape[:2],255,np.uint8)])
def wr(p,a,q): cv2.imwrite(p,a,[cv2.IMWRITE_WEBP_QUALITY,q])
def pack(ids):
    for s in ('m','a','z','img'): os.makedirs(f'{P}/{s}',exist_ok=True)
    R=json.load(open(P+'/.rects.json')) if os.path.exists(P+'/.rects.json') else {}; ok=[]
    for d,ld in ids:
        k=d.replace('/','-'); ph=[[f'{D}/m/{k}-{l}-{v}.webp' for v in 'fb'] for l in LAT]
        if not all(os.path.exists(x) for q in ph for x in q) or not all(os.path.exists(f'{D}/a/.{k}-{l}.done') for l in LAT): continue
        c=B.code(d)
        for v,x in zip('fb',ph[ld]):
            if new(f'{P}/m/{c}-{v}.webp',x): shutil.copyfile(x,f'{P}/m/{c}-{v}.webp')
        o=f'{P}/m/{c}-x.webp'; rest=[ph[i] for i in range(5) if i!=ld]
        if new(o,*[x for q in rest for x in q]): wr(o,np.vstack([np.hstack([rgba(rd(q[r])) for q in rest]) for r in (0,1)]),82)
        for i,l in enumerate(LAT):
            o=f'{P}/a/{c}-{i}.webp'; fs=[(p,f'{D}/a/{k}-{l}-{p}.webp') for p in B.st.panels(d.split('/')[0])]; fs=[f for f in fs if os.path.exists(f[1])]
            if not fs: R[f'{c}-{i}']=[]; continue
            if not new(o,f'{D}/a/.{k}-{l}.done') and f'{c}-{i}' in R: continue
            ims=[(p,rgba(rd(f))) for p,f in fs]; W=max(max(a.shape[1] for _,a in ims),1); rows=[]; 
            for p,a in ims:
                if rows and rows[-1][0]+a.shape[1]+8<=W: r=rows[-1]; r[2].append((p,a,r[0]+8)); r[0]+=a.shape[1]+8; r[1]=max(r[1],a.shape[0])
                else: rows.append([a.shape[1],a.shape[0],[(p,a,0)]])
            H_=sum(r[1] for r in rows)+8*(len(rows)-1); s=np.zeros((H_,W,4),np.uint8); y=0; rc=[]
            for r in rows:
                for p,a,x in r[2]: s[y:y+a.shape[0],x:x+a.shape[1]]=a; rc.append([p,x,y,a.shape[1],a.shape[0]])
                y+=r[1]+8
            Image.fromarray(s[...,[2,1,0,3]]).save(o,'WEBP',quality=80,alpha_quality=40,method=4); R[f'{c}-{i}']=rc
        z=f'{D}/z/{k}.webp'
        if os.path.exists(z) and new(f'{P}/z/{c}.webp',z): shutil.copyfile(z,f'{P}/z/{c}.webp')
        ok.append(d)
    json.dump(R,open(P+'/.rects.json','w')); return ok,R
def rest():
    o=P+'/img/blanks.webp'; b=[f'{D}/img/blank-{g[0]}.webp' for g in B.G]
    if new(o,*b): wr(o,np.hstack([rgba(rd(x)) for x in b]),82)
    for f in glob.glob(D+'/img/*.webp'):
        n=os.path.basename(f)
        if not n.startswith('blank-') and new(f'{P}/img/{n}',f): shutil.copyfile(f,f'{P}/img/{n}')
    for f in glob.glob(D+'/img/avatar-*.png'): shutil.copyfile(f,f'{P}/img/{os.path.basename(f)}')
    shutil.copyfile(D+'/wordmark-hours.json',P+'/wordmark-hours.json')
