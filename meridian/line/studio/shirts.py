"""The four camp shirts on the five dark dyes. The artwork is the first line's; only the inks and the cloth change.
shirts.py <studio folder> <out folder> <06|12|18|00> photo|close   -> i/bu<hour>-<n>-<f|b>.webp and z/bu<hour>-<n>.webp
shirts.py <studio folder> <out folder> <06|12|18|00> print [60]    -> print/bu<hour>-<n>-<front|back>.png for the factory: only the ink, no cloth. 60 pixels per centimeter is 150 dpi, 118 is 300 dpi"""
import sys,os,time; ST,OUT,HR,WHAT=sys.argv[1:5]; PP=float((sys.argv[5:] or [60])[0]); ST,OUT=map(os.path.abspath,(ST,OUT)); sys.path[:0]=[ST,ST+'/site']; os.environ.setdefault('MERIDIAN',ST); os.chdir(ST)
import numpy as np,cv2; cv2.setNumThreads(1)
sys.argv=['pictures.py',ST,OUT]; import pictures as pic; st,mock,hex2rgb,lin,srgb=pic.st,pic.mock,pic.hex2rgb,pic.lin,pic.srgb
INK,ESPRESSO,OXBLOOD,PINE,BLACK='#141c2e','#33241b','#3d1117','#1f2a20','#0f1012'
def recipes(m):
    if HR=='06':
        P=m.P; z=lambda y,c:dict(zones=dict(collar=y,cuffs=c),yk=y,pi=c,button=c)
        return [dict(garment=INK,**z('#222d46','#86d3f4'),**P('#10182a','#eef2f4','#ff5a3c','#86d3f4','#3e6fcb','#a9c6e6','#6b7a92',s='#86d3f4',so='#2a56b0',m='#eef2f4',mo='#ff5a3c',t='#56637c',jk='#ff5a3c',j='#cdd6e2',jd='#46546e',l='#86d3f4')),
          dict(garment=ESPRESSO,**z('#483427','#f0a63c'),**P('#20150e','#f4ead6','#e2532c','#f0a63c','#4f8f8a','#e7b98a','#8a7766',s='#f0a63c',so='#8a2f14',m='#f4ead6',mo='#e2532c',t='#746253',jk='#e2532c',j='#dccdb6',jd='#6a5646',l='#f0a63c')),
          dict(garment=OXBLOOD,**z('#551a21','#f6ead0'),**P('#240a0e','#f6ead0','#ff5a3c','#ffc02e','#3f8fa8','#e8a49a','#8d6f70',s='#ffc02e',so='#1c070a',m='#f6ead0',mo='#ff5a3c',t='#7d5a5c',jk='#ff5a3c',j='#e2d3cc',jd='#74494c',l='#ffc02e')),
          dict(garment=PINE,**z('#2f3d30','#e3b45c'),**P('#131a14','#f2e6c8','#d9622b','#e3b45c','#4f8f7c','#b9c27c','#7f8a76',s='#e3b45c',so='#6b3216',m='#f2e6c8',mo='#d9622b',t='#5f6a57',jk='#d9622b',j='#d8cfb4',jd='#5c5f4c',l='#e3b45c')),
          {**m.META['colors'][4],'garment':'#131417'}]
    if HR=='12':
        B=m.META['colors'][4]; G=['#241604','#7a5414','#d8a236','#f8da80','#fffbe0']
        return [{**B,**dict(garment=INK,iron=['#090d17','#37455c','#8b9bb6','#dfe8f4','#ffffff'],shadow=('#03060d',.82),snow=1,tree=['#070b14','#101a28','#1e2d40','#4a5f78','#d8e4f2'],path='#2b3a54',joint='#586a86',sun='#eef6ff',haze='#1d2942',button='#c9d4e4')},
          {**B,**dict(garment=ESPRESSO,rust=1,iron=['#1c0803','#5e220b','#b0511f','#ea9a58','#ffe2ba'],gilt=G,shadow=('#0d0705',.82),tree=['#120d08','#241a10','#40301a','#80622f','#eec48a'],path='#5d432c',joint='#291b11',sun='#ffe2a0',haze='#48331f',button='#d2782f')},
          {**B,**dict(garment=OXBLOOD,iron=['#0c0607','#33262a','#8d7b80','#eadcde','#ffffff'],shadow=('#120306',.86),tree=['#120507','#260d10','#40181b','#7f4a4a','#f0c8b8'],path='#632429',joint='#2a0b0f',sun='#fff0d0',haze='#541b21',button='#e6d0a8')},
          {**B,**dict(garment=PINE,iron=['#080c08','#323e34','#84927f','#dde6d8','#ffffff'],gilt=G,shadow=('#050905',.84),tree=['#061008','#0f2414','#1f4426','#4f8a4c','#d6f0a8'],path='#3f5343',joint='#182219',sun='#fff6d0',haze='#2d3d2f',button='#c9b27a')},
          B]
    if HR=='18':
        D=m.P['66S']; X={'A':dict(rim='#c3d2e2',plate='#3a5f8c',china='#1c2740',metal=('#eef4fb','#93a5bd','#2a3850'),cap=('#c3d2e2','#5a6f8c')),'B':dict(china='#2c1e16',plate='#8a5a1e'),'C':dict(china='#2f0d12',plate='#8a2a22',rim='#e0b058'),'D':dict(china='#1a241b',rim='#d8b25a',plate='#5f6a2a',leaf=('#8fc070','#3f8a4c','#1a4a2a'))}
        for k,v in X.items(): m.P['dark'+k]={**D,**v}; m.CLOTH['dark'+k]=('#000000',.8)
        b=['#d9e2ec','#e0c79a','#ead7b4','#dccf9e']
        return [dict(lat='dark'+k,garment=g,button=q) for k,g,q in zip('ABCD',(INK,ESPRESSO,OXBLOOD,PINE),b)]+[m.META['colors'][4]]
    q=lambda **k:k; T=m.META['colors'][4]
    N=[dict(garment=INK,button='#dfe6ee',ink=q(K='#080c17',H='#1f2c47',D='#22375a',M='#41709c',L='#93c6dc',W='#f1f4ee',S='#a9bed4',V='#fbfaf0',U='#b5cbe0',N='#f4ecc8',O='#a9bfda',B='#e9f1d0',A='#f2c14e',P='#46c8e6',C='#ef6a50')),
       dict(garment=ESPRESSO,button='#e8cf9e',ink=q(K='#170d07',H='#493220',D='#543619',M='#966428',L='#e4b85c',W='#f7e6c4',S='#cda67a',V='#fbeed6',U='#d8ab7a',N='#ffd98a',O='#e8a452',B='#ffdc8a',A='#ffb62e',P='#3aa6a2',C='#d0492a')),
       dict(garment=OXBLOOD,button='#fbe6cc',ink=q(K='#1a0508',H='#571920',D='#0f3d2c',M='#237a58',L='#74ca92',W='#f8e6cc',S='#d69c8e',V='#fdeedb',U='#e0a094',N='#ffd06a',O='#f08f3a',B='#ffd06a',A='#ffb82a',P='#2fb4c0',C='#ff6a44')),
       dict(garment=PINE,button='#e9dfc0',ink=q(K='#0a100b',H='#2d3f2e',D='#25462b',M='#4f8646',L='#a9cb62',W='#f4ecd0',S='#b3c3a0',V='#fbf4de',U='#b7c79c',N='#f6e39a',O='#d8a24a',B='#efe9a6',A='#efb03a',P='#4fc0a4',C='#e0603c'))]
    C=[{**n,'lat':f'dark{i}'} for i,n in enumerate(N)]; m.META['colors'].extend(C); return C+[T]
if __name__=='__main__':
    gid='button-up'; m=st.load_design(gid+'/'+HR); K=recipes(m)
    for n,c in enumerate(K): c.setdefault('lat',f'dark{n}')
    import atelier.brand as brand; brand.noonstitch=lambda *a,**k:np.zeros((4,4,4),np.float32)      # the first line was signed with a gold stitch at the neck, this one with the silver eyelet
    if WHAT=='print':
        os.makedirs(OUT+'/print',exist_ok=True)
        for n,c in enumerate(K):
            for p in st.panels(gid):
                a=st.render(m,p,c,PP); w,h=st.size(gid,p,1)
                if a is not None and a[...,3].max()>.02: st.save(f'{OUT}/print/bu{HR}-{n}-{p}.png',a); print(f'bu{HR}-{n}-{p}.png',a.shape[1],'x',a.shape[0],'px,',round(w,1),'x',round(h,1),'cm',flush=True)
    elif WHAT=='photo':
        sh={v:mock.Shot(gid,v) for v in ('front','back')}; b=sh['back']; i=b.names.index('back')+1; b.c[b.c==2*i+1]=2*i; ps=st.panels(gid); pp=min(2400/max(max(st.size(gid,p,1)) for p in ps),30)
        for n,c in enumerate(K):
            t=time.time(); A={p:st.render(m,p,c,pp) for p in ps}; A={p:None if a is None else np.array(a,np.float32) for p,a in A.items()}; P_={p:pic.cloth(sh['front'],p,c,A[p],*st.size(gid,p,pp)) for p in ps}
            for v in ('front','back'): pic.put(f'{OUT}/i/bu{HR}-{n}-{v[0]}',pic.frame(pic.photo(sh[v],P_,c),1200,1500),92)
            print(HR,n,round(time.time()-t,1),flush=True)
    else:
        import atelier.ink; I=sys.modules['atelier.ink']; p,x,y=m.META['crop']; w,h,pp=16,20,60; q=None
        for n,c in enumerate(K):
            t=time.time(); im=st.flat(gid,p,st.render(m,p,c,pp),c,pp)[int(y*pp):int((y+h)*pp),int(x*pp):int((x+w)*pp),:3].copy()
            if q is None: q=cv2.resize(I.knit(w,h,pp).astype(np.float32),(im.shape[1],im.shape[0])); yy,xx=np.mgrid[0:im.shape[0],0:im.shape[1]].astype(np.float32); v=1.04-.36*np.clip(np.hypot(xx/im.shape[1]-.42,yy/im.shape[0]-.36)-.18,0,1)
            im=np.clip(im*(1+.08*(q-q.mean()))[...,None]*v[...,None],0,1); cv2.imwrite(f'{OUT}/z/bu{HR}-{n}.webp',cv2.resize((im[...,::-1]*255+.5).astype(np.uint8),(1200,1500),interpolation=cv2.INTER_CUBIC),[cv2.IMWRITE_WEBP_QUALITY,82]); print(HR,'z',n,round(time.time()-t,1),flush=True)
