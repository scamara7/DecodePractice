import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *
import studio as st, numpy as np
import sk_silk as SK, sk_stable as SB, sk_dress as DR
G='football-jersey'; HEM=74.6
W_=('#8f9399','#dfe1e0','#ffffff'); GOLD=('#6b4310','#d9a441','#fff3c4'); STEEL=('#4a5058','#b4bbc3','#ffffff')
META=dict(id='football-jersey-18', garment=G, hour='18', name='Silks',
  line='A football jersey cut from jockey silks. Number 12, and the race card is not flattering.',
  story='Every racing stable owns a pattern, and it wins or loses in it for a hundred years. These are five stables that do not exist, cut and sewn the way real silks are, with a tied stock at the neck and the number on a saddle-cloth. Read the form along the back hem: late, late, first.',
  technique='Cut and sewn heavyweight satin, felled seams with visible needle lines; saddle-cloth in padded cotton drill with bound edge; tackle-twill number; race card in fine satin stitch on ribbon. Also prints as an all-over sublimated satin with every seam and shadow drawn.',
  print='All over, front, back and sleeves, matched at the side seams. Saddle-cloth 37 x 44 cm from the back yoke seam; number 29 cm wide. Stock from the collar to 42 cm. Race card 39 cm wide, 4 cm above the back hem.',
  hero='back', lead=2, crop=('back',50,56),
  colors=[
    dict(lat='66N',name='Cold Blood',garment='#dfe9ee',swatch=['#dfe9ee','#14264d','#dfe63a'],sheen=1.35,trim='#dfe63a',cols=dict(a='#dfe9ee',b='#14264d',r='#14264d'),stock=('#7f8a10','#dfe63a','#fbffc0'),spot='#14264d',pin=STEEL,cloth=('#a7b2ba','#f2f6f7','#ffffff'),bind=('#7f8a10','#dfe63a','#fbffc0'),needle='#14264d',num='#14264d',edge='#0b1732',num2='#dfe63a',edge2='#b7c018',ribbon='r',card='#eaf0a0',shade='#0a1226'),
    dict(lat='23N',name='Dry Paddock',garment='#dfc08a',swatch=['#dfc08a','#4a2618','#f7ecd2'],sheen=1.3,trim='#bb452a',cols=dict(a='#dfc08a',b='#4a2618',c='#f7ecd2',r='#4a2618'),stock=('#5e1a10','#bb452a','#f2a488'),spot='#f7ecd2',pin=GOLD,cloth=('#a3926c','#f5ead0','#ffffff'),bind=('#5e1a10','#b5432a','#ec9a7c'),needle='#f7d9c4',num='#4a2618',edge='#2e150c',num2='#dfa04a',edge2='#c0812f',ribbon='r',card='#f7ecd2',shade='#1f0d06'),
    dict(lat='0',name='Photo Finish',garment='#ffb31a',swatch=['#ec1e6a','#ffb31a','#1c2fae'],sheen=1.4,trim='#ffffff',cols=dict(a='#ec1e6a',b='#ffb31a',c='#1c2fae',r='#1c2fae'),stock=W_,spot='#ec1e6a',pin=GOLD,cloth=('#9da2b4','#fbf7f0','#ffffff'),bind=('#0d1660','#1c2fae','#8093ff'),needle='#c9d2ff',num='#1c2fae',edge='#111d78',num2='#ffb31a',edge2='#e38f00',ribbon='r',card='#ffffff',shade='#1a0626'),
    dict(lat='23S',name='Evening Stakes',garment='#3f1a30',swatch=['#3f1a30','#b9481d','#dfa03c'],sheen=1.35,trim='#8fa58a',cols=dict(a='#3f1a30',b='#b9481d',c='#dfa03c',r='#3f1a30'),stock=('#46584a','#9db397','#e9f3e2'),spot='#3f1a30',pin=GOLD,cloth=('#a08a62','#efe0bd','#fffaf0'),bind=('#46584a','#8fa58a','#e0eed9'),needle='#eef5e8',num='#3f1a30',edge='#260d1c',num2='#b9481d',edge2='#96360f',ribbon='r',card='#efe0bd',shade='#14060e'),
    dict(lat='66S',name='Dark Horse',garment='#131318',swatch=['#131318','#d8a33c','#34353f'],sheen=1.25,trim='#f1ebdd',cols=dict(a='#121217',b='#2b2c35',c='#d8a33c',r='#d8a33c'),stock=('#8a8478','#f1ebdd','#ffffff'),spot='#131318',pin=GOLD,cloth=('#08080b','#1b1c22','#8a8c9c'),bind=('#7a4c0c','#d8a33c','#fff0b8'),needle='#fff0c4',num='#e0ac46',edge='#f0c56a',num2='#0d0d11',edge2='#8a6220',ribbon='r',card='#131318',shade='#000000')])
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; P=SB.pieces(c['lat'],panel); P.append((SB.BODY.intersection(SB.hem(HEM)),c['ribbon'],0,None)); h=int(14*pp); pad=int(1.8*pp)
    for y in range(0,H,h):                                          # sewn in strips so the print file fits in memory
        a,b=max(0,y-pad),min(H,y+h+pad); im=SK.sew(W,b-a,pp,P,c['cols'],0,a/pp); e=min(H,y+h); cv[y:e,:,:3]=im[y-a:e-a]
    cv[...,3]=1.
    vis=[]; from shapely.ops import unary_union; top=None
    for g,*_ in P[::-1]: q=g if top is None else g.difference(top); vis.append(q); top=g if top is None else top.union(g)
    vis=[q for q in vis if q.area>2]
    for y in range(0,H,h):                                          # needle lines, same strips
        v=cv[y:y+h,:,:3]; k=.42*SK.stitches(W,v.shape[0],pp,vis,.30,0,y/pp,L=.30,gap=.12,w=.05)[...,None]; lum=v.mean(-1,keepdims=True); v[:]=v*(1-k)+k*np.where(lum>.32,v*.45,v*.5+.42)
    if panel=='back': cv=DR.saddlecloth(cv,c,pp); cv=DR.racecard(cv,c,pp,39.,HEM+3.0,(CX_-27,HEM,CX_+27,HEM+6))
    cv=DR.stock(cv,c,pp,panel=='back'); return np.clip(cv,0,1,out=cv)
CX_=SB.CX
