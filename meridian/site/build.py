"""Build the site. python3 build.py photos|art|close|data [garment/hour ...] [--force]
photos: dist/m/<id>-<lat>-<f|b>.webp   art: dist/a/<id>-<lat>-<panel>.webp (cropped, transparent)   close: dist/z/<id>.webp   data: dist/index.html"""
import sys, os, json, glob, time, re; H=os.path.dirname(os.path.abspath(__file__)); S=os.path.dirname(H); sys.path.insert(0,S); D=H+'/dist'
import numpy as np, cv2; import studio as st; from atelier.core import *
G=[('essential-tee','Essential Unisex Tee','Essential tee','Light jersey, about 180 gsm, close fit.'),('youth-tee','Youth Crew Tee','Youth tee','Mid-weight jersey, about 210 gsm.'),('walking-tee','Walking Tee','Walking tee','Heavy jersey, about 280 gsm, shown in motion.'),('oversized-tee','Oversized Tee','Oversized tee','Heavy jersey, about 280 gsm, boxy and dropped.'),('cotton-shorts','Cotton Shorts','Cotton shorts','Mid-weight cotton, elastic waist.'),('wide-leg-pants','Wide-Leg Pants','Wide-leg pants','Heavy cotton, straight from hip to hem.'),('wide-leg-unisex','Wide-Leg Pant Unisex','Unisex pants','Heavy cotton with a gathered hem.'),('basketball-jersey','Basketball Jersey','Basketball','Open mesh, V-neck.'),('football-jersey','Football Jersey','Football','Smooth athletic knit with a shoulder yoke.'),('sweatshirt','Cotton Sweatshirt','Sweatshirt','Heavy loopback, about 400 gsm.'),('hoodie','Hoodie','Hoodie','Heavy fleece, about 450 gsm, hood up.'),('oversized-hoodie','Oversized Cotton Hoodie','Big hoodie','Heavy fleece, about 420 gsm, dropped shoulder.'),('button-up','Button-Up Shirt','Button-up','Camp collar, short sleeve, light woven cloth.')]
import functools; _load=st.load_design; st.load_design=functools.lru_cache(2)(_load)
CODE=dict(zip([g[0] for g in G],'et yt wt ot cs wp wu bj fj sw hd oh bu'.split())); code=lambda d: CODE[d.split('/')[0]]+d.split('/')[1]
HERO={'oversized-tee/06':'back','oversized-tee/12':'back'}      # older designs that do not say which side leads
HR=['06','12','18','00']; low=lambda c: c['lat'].lower()
def designs(only=()): return [f'{g[0]}/{h}' for g in G for h in HR if os.path.exists(f'{S}/designs/{g[0]}/{h}/art.py') and (not only or f'{g[0]}/{h}' in only or g[0] in only)]
def stale(out,*src): return not os.path.exists(out) or any(os.path.getmtime(s)>os.path.getmtime(out) for s in src if os.path.exists(s))
def srcs(d): return [p for p in glob.glob(f'{S}/designs/{d}/*.py')]
def webp(p,im,q): os.makedirs(os.path.dirname(p),exist_ok=True); a=(np.clip(im,0,1)*255+.5).astype(np.uint8); a=a[...,[2,1,0,3]] if a.shape[2]==4 else a[...,::-1]; cv2.imwrite(p,a,[cv2.IMWRITE_WEBP_QUALITY,q])
def frame(im,w=840,h=1050):
    """trim to the garment, then centre it on a 4:5 card with even air"""
    ys,xs=np.where(im[...,3]>.02); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1; c=im[y0:y1,x0:x1]; k=min(w*.90/c.shape[1],h*.88/c.shape[0]); p=np.dstack([c[...,:3]*c[...,3:],c[...,3:]]); p=cv2.resize(p,(int(round(c.shape[1]*k)),int(round(c.shape[0]*k))),interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC); p=np.clip(p,0,1); o=np.zeros((h,w,4),np.float32); y=(h-p.shape[0])//2; x=(w-p.shape[1])//2; o[y:y+p.shape[0],x:x+p.shape[1]]=p; a=o[...,3:]; o[...,:3]=np.where(a>1e-3,o[...,:3]/np.maximum(a,1e-3),0); return o
def photos(ds,force):
    for d in ds:
        m=None; gid=d.split('/')[0]; 
        for i in range(5):
            lat=['66n','23n','0','23s','66s'][i]; outs=[f'{D}/m/{d.replace("/","-")}-{lat}-{v}.webp' for v in 'fb']
            if not force and not any(stale(o,*srcs(d),*[f'{S}/garments/{gid}/{v}.npz' for v in ('front','back')]) for o in outs): continue
            t=time.time(); m=m or st.load_design(d); c=m.META['colors'][i]; A={p:st.render(m,p,c,20) for p in st.panels(gid)}
            for v,o in zip(('front','back'),outs): webp(o,frame(st.mockup(gid,v,A,c,full=True)),82)
            print(d,lat,round(time.time()-t,1),'s',flush=True)
def art(ds,force,px=2400):
    for d in ds:
        m=None; gid=d.split('/')[0]
        for i in range(5):
            lat=['66n','23n','0','23s','66s'][i]; mk=f'{D}/a/.{d.replace("/","-")}-{lat}.done'
            if not force and not stale(mk,*srcs(d)): continue
            m=m or st.load_design(d); c=m.META['colors'][i]; t=time.time()
            for p in st.panels(gid):
                pp=min(px/max(st.size(gid,p,1)),30); a=st.render(m,p,c,pp)
                if a is None or a[...,3].max()<.02: continue
                a=a.copy(); a[...,3]*=st.outline(gid,p,pp); ys,xs=np.where(a[...,3]>.01); a=a[max(0,ys.min()-4):ys.max()+5,max(0,xs.min()-4):xs.max()+5]; webp(f'{D}/a/{d.replace("/","-")}-{lat}-{p}.webp',a,88)
            open(mk,'w').write(''); print('art',d,lat,round(time.time()-t,1),'s',flush=True)
def both(d,force,px=2400):
    """photos and print art from one rendering per colour"""
    gid=d.split('/')[0]; k_=d.replace('/','-'); m=None; shots=[f'{S}/garments/{gid}/{v}.npz' for v in ('front','back')]
    for i in range(5):
        lat=['66n','23n','0','23s','66s'][i]; outs=[f'{D}/m/{k_}-{lat}-{v}.webp' for v in 'fb']; mk=f'{D}/a/.{k_}-{lat}.done'; np_=force or any(stale(o,*srcs(d),*shots) for o in outs); na=force or stale(mk,*srcs(d))
        if not (np_ or na): continue
        t=time.time(); m=m or st.load_design(d); c=m.META['colors'][i]; A={}; P=st.panels(gid); pp=min(px/max(max(st.size(gid,p,1)) for p in P),30)
        for p in P: a=st.render(m,p,c,pp); A[p]=None if a is None else np.array(a,np.float32)
        if np_:
            for v,o in zip(('front','back'),outs): webp(o,frame(st.mockup(gid,v,A,c,full=True)),82)
        if na:
            for f in glob.glob(f'{D}/a/{k_}-{lat}-*.webp'): os.remove(f)
            for p,a in A.items():
                if a is None or a[...,3].max()<.02: continue
                a[...,3]*=st.outline(gid,p,pp); ys,xs=np.where(a[...,3]>.01)
                if len(ys): webp(f'{D}/a/{k_}-{lat}-{p}.webp',a[max(0,ys.min()-4):ys.max()+5,max(0,xs.min()-4):xs.max()+5],88)
            os.makedirs(D+'/a',exist_ok=True); open(mk,'w').write('')
        print(d,lat,round(time.time()-t,1),'s',flush=True)
def lead(m): return int(m.META.get('lead',2))
def close(ds,force,w=16,h=20,pp=70):
    import atelier.ink; I=sys.modules['atelier.ink']
    for d in ds:
        o=f'{D}/z/{d.replace("/","-")}.webp'
        if not force and not stale(o,*srcs(d)): continue
        m=st.load_design(d); gid=d.split('/')[0]; c=m.META['colors'][lead(m)]; k=m.META.get('crop'); t=time.time()
        if not k:   # the busiest window of the busiest panel
            best=(-1,)
            for p in st.panels(gid):
                a=st.render(m,p,c,10)
                if a is None: continue
                g=cv2.cvtColor((a[...,:3]*a[...,3:]).astype(np.float32),cv2.COLOR_RGB2GRAY); e=np.hypot(cv2.Sobel(g,cv2.CV_32F,1,0),cv2.Sobel(g,cv2.CV_32F,0,1))*st.outline(gid,p,10); b=cv2.boxFilter(e,-1,(w*10,h*10),normalize=True,borderType=cv2.BORDER_CONSTANT); mm=cv2.boxFilter(st.outline(gid,p,10),-1,(w*10,h*10),normalize=True,borderType=cv2.BORDER_CONSTANT); b=np.where(mm>.985,b,0); y,x=np.unravel_index(b.argmax(),b.shape)
                if b.max()>best[0]: best=(b.max(),p,x/10-w/2,y/10-h/2)
            k=best[1:]
        p,x,y=k[0],float(k[1]),float(k[2]); im=st.flat(gid,p,st.render(m,p,c,pp),c,pp)[int(y*pp):int((y+h)*pp),int(x*pp):int((x+w)*pp),:3]; n=I.knit(w,h,pp); n=cv2.resize(n.astype(np.float32),(im.shape[1],im.shape[0])); im=np.clip(im*(1+.16*(n-n.mean()))[...,None],0,1); webp(o,cv2.resize(im,(1000,1250),interpolation=cv2.INTER_AREA),80); print('close',d,k,round(time.time()-t,1),'s',flush=True)
US={'louvre':'louver','louvres':'louvers','mum':'mom','lorry':'truck','colour':'color','centre':'center','centred':'centered','catalogue':'catalog','armour':'armor','panelled':'paneled','modelled':'modeled','modelling':'modeling','metre':'meter','metres':'meters','millimetre':'millimeter','millimetres':'millimeters','centimetre':'centimeter','grey':'gray','greys':'grays','coloured':'colored','colours':'colors','colourway':'colorway','colourways':'colorways','tyre':'tire','tyres':'tires','theatre':'theater','neighbour':'neighbor','neighbours':'neighbors','moulding':'molding','mouldings':'moldings','moulded':'molded','mould':'mold','jewelled':'jeweled','jewellery':'jewelry','enamelled':'enameled','aluminium':'aluminum','fibre':'fiber','fibres':'fibers','odour':'odor','favourite':'favorite','honour':'honor','labour':'labor','rumour':'rumor','flavour':'flavor','harbour':'harbor','licence':'license','programme':'program','storey':'story','plough':'plow','cosy':'cozy','travelled':'traveled','levelled':'leveled','quilted':'quilted','organised':'organized','recognise':'recognize','realise':'realize','apologise':'apologize','mitre':'miter','mitred':'mitered','sombre':'somber','lustre':'luster','spectre':'specter','sceptre':'scepter','ochre':'ocher','cheque':'check','pyjama':'pajama','pyjamas':'pajamas','draught':'draft','whilst':'while','bevelled':'beveled','channelled':'channeled','stencilled':'stenciled','swivelled':'swiveled','marvellous':'marvelous','ageing':'aging','artefact':'artifact','behaviour':'behavior','vapour':'vapor','parlour':'parlor','colourless':'colorless','multicoloured':'multicolored','greyed':'grayed','greyscale':'grayscale'}
US.update(dict(centimetres='centimeters',watercolour='watercolor',watercolours='watercolors',anticlockwise='counterclockwise',queue='line',biro='ballpoint',enamelled='enameled',jewelled='jeweled',modelled='modeled',labelled='labeled',travelling='traveling',tyre='tire',tyres='tires',kerb='curb',torch='flashlight'))
def inch(t):
    """centimeters to inches, for US print shops: halves above 10 in, tenths below"""
    q=lambda v: (lambda i: f'{round(i*2)/2:g}' if i>=10 else f'{round(i,1):g}')(float(v)/2.54); N=r'(\d+(?:\.\d+)?)'
    t=re.sub(r'\bat y (\d+)(?: cm)?',r'\1 cm down',t); t=re.sub(r'\bto y (\d+)(?: cm)?',r'to \1 cm down',t); t=re.sub(r'\b(66|23)([NS])\b',r'\1° \2',t); t=re.sub(r'; 0:','; 0°:',t)
    t=re.sub(N+r'(\s*(?:x|×|by|to|and|-|–)\s*)'+N+r'[\s-]?cm\b',lambda m: q(m[1])+(' × ' if m[2].strip() in 'x×by' else m[2])+q(m[3])+' in',t); return re.sub(N+r'[\s-]?cm\b',lambda m: q(m[1])+' in',t)
SAY=[('At two metres it is','From six feet away it is'),('At twenty centimetres the','Up close the'),('from two metres','from across the room'),('from twenty centimetres','up close'),('3 mm visible topstitch','1/8 in visible topstitch'),('from 2 mm below the collar rib','from just below the collar rib'),('to within 1 mm','to within 1/16 in'),
  ('Turn round','Turn around'),('wrapped round a body','wrapped around a body'),('links round you','links around you'),('really does go round','really does go around'),('glow round the','glow around the'),('bends round your','bends around your'),('come round the hip','come around the hip'),('goes round the hip','goes around the hip'),('horizon round the back','horizon around the back'),('ribs, all round','ribs, all the way around'),('run round the face','run around the face'),('right round the body','all the way around the body'),
  ('A till roll hangs','A register receipt hangs'),('like a till printer','like a register printer'),('Till Roll','Register Tape'),('Half time, and','Halftime, and'),('at half time','at halftime'),('The trouser disappears','The pants disappear'),('trolley jack','floor jack'),('An aran vest','An Aran vest'),('hole in a cathedral roof','hole in a basilica roof'),('In the 1880s the first motion photographs put','In the 1880s motion photographs put'),('race card','race program'),('Race card','Race program')]
def us(t):
    for a,b in SAY: t=t.replace(a,b).replace(a.replace('metres','meters'),b)
    return re.sub(r'[A-Za-z]+',lambda m: (lambda w,r: w if r is None else r.capitalize() if w[0].isupper() else r)(m[0],US.get(m[0].lower())),t).replace("'","’")
def metas(ds):
    """the facts of every design; one that is being edited right now and cannot be read is left out with a note"""
    o={}
    for d in ds:
        try: o[d]=st.load_design(d).META
        except Exception as e: print('skipped',d,type(e).__name__,str(e)[:90])
    return o
def data(ds):
    import pack as K_; marks=json.load(open(S+'/brand/logo/marks.json')); K={k:marks[n]['d'] for k,n in (('symbol','symbol'),('sealam','seal-am'),('sealpm','seal-pm'),('noon','wordmark-noon'))}; gs=[]; M_=metas(ds); ok,R=K_.pack([(d,int(M_[d].get('lead',2))) for d in M_]); K_.rest()
    for n,(gid,name,short,sub) in enumerate(G):
        L=[]
        for h in HR:
            d=f'{gid}/{h}'; k=f'{gid}-{h}'
            if d not in ok: continue
            M=M_[d]; L.append(dict(id=k,f=code(d),hour=h,name=us(M['name']),line=us(M['line']),story=us(inch(M['story'])),technique=us(inch(M['technique'])),print=us(inch(M['print'])),crop=os.path.exists(f'{D}/z/{k}.webp'),lead=int(M.get('lead',2)),back=(M.get('hero') or HERO.get(d))=='back',colors=[dict(lat=c['lat'],name=us(c['name']),garment=c['garment'],swatch=c['swatch'][:2],art=R[f'{code(d)}-{i}']) for i,c in enumerate(M['colors'])]))
        if L: gs.append(dict(id=gid,n=n,name=name,short=short,sub=sub,designs=L))
    X=json.load(open(H+'/content.json')); has=lambda p: os.path.exists(f'{D}/{p}'); X['gallery']=[g for g in X['gallery'] if has('img/'+g[0])]; X['logos']=[[t,f,open(f'{D}/logo/{f}').read()] for t,f in X['logos']]
    for q in X['seats']:
        if not has(q['img']): q.pop('img')
    s=open(H+'/index.html').read().replace('/*DATA*/','window.MERIDIAN='+json.dumps(dict(marks=K,garments=gs,**X),ensure_ascii=False,separators=(',',':')).replace('</','<\\/')); open(K_.P+'/index.html','w').write(s); print('data:',sum(len(g['designs']) for g in gs),'designs,',len(s)//1024,'KB')
def blanks():
    import mock
    for gid,*_ in G:
        if os.path.exists(f'{S}/garments/{gid}/front.npz') and stale(f'{D}/img/blank-{gid}.webp',f'{S}/garments/{gid}/front.npz'): webp(f'{D}/img/blank-{gid}.webp',frame(mock.Shot(gid,'front').compose({}, '#c3c6c4',sheen=.5),228,252),80)
if __name__=='__main__':
    f='--force' in sys.argv; a=[x for x in sys.argv[1:] if x!='--force']; ds=designs(a[1:]); c=a[0]
    def every():
        for d in ds: both(d,f); close([d],f)
    dict(all=every,photos=lambda:photos(ds,f),art=lambda:art(ds,f),close=lambda:close(ds,f),data=lambda:data(designs()),blanks=blanks)[c]()
