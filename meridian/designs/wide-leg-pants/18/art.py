import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from atelier import *
import studio as st, knit
G='wide-leg-pants'
META=dict(id='wide-leg-pants-18', garment=G, hour='18', name='Argyle, Melting',
  line='A country-club sock pattern that is perfect at the waist and has completely lost it by the shin.',
  story='The top is a correct argyle: ruled lozenges, true overplaid, a ribbed cuff for a waistband. Somewhere around the thigh the afternoon gets to it. Each leg melts its own way, and up close you can see it is the knitting itself that gives: the stitches in every drip are pulled long.',
  technique='4-yarn intarsia jacquard in combed cotton-wool, 8-gauge look, melt programmed stitch by stitch; ribbed waistband with two knitted club stripes. Alternative: all-over sublimation or DTG of the stitch artwork on brushed jersey.',
  print='All over, waist to hem, front and back, 75 x 109 cm per panel with 1 cm bleed. Lozenges 11.3 x 16 cm; pattern meets at the side seams.',
  colors=[  # yarns: garment = ground, A = inner and outer columns, B = centre column of each leg, C = overplaid
   dict(lat='66N', name='Cold Cream', garment='#e6e4dc', A='#9db8cf', B='#26314f', C='#e2613a', swatch=['#9db8cf','#26314f','#e2613a']),
   dict(lat='23N', name='Dry Sherry', garment='#c98f3c', A='#f3e6c8', B='#6b1c2c', C='#119a9c', swatch=['#f3e6c8','#6b1c2c','#119a9c']),
   dict(lat='0', name='Pink Gin', garment='#ef8fae', A='#0f5a3f', B='#f6ecd4', C='#e02a14', swatch=['#0f5a3f','#f6ecd4','#e02a14']),
   dict(lat='23S', name='Last Green', garment='#1f3d30', A='#e6b0bb', B='#e6d9b8', C='#d2452b', swatch=['#e6b0bb','#e6d9b8','#d2452b']),
   dict(lat='66S', name='Night Rough', garment='#1b1b1f', A='#6a6c76', B='#ece6d8', C='#c6f022', swatch=['#ece6d8','#6a6c76','#c6f022'])])
def dye(L,W,c):
    C=np.stack([hex2rgb(c[k])**2.2 for k in ('garment','A','B','C')]).astype(np.float32); g=np.clip(1-W.sum(-1),0,1)
    col=g[...,None]*C[0]+W@C[1:]; e=(1-.42*col)/(1-.42*.35); l=np.log(np.maximum(L,2e-3))[...,None]
    o=col*np.exp(l*e)+.010*L[...,None]*(1-col); o=np.where(o>.75,.75+.25*(1-np.exp(-(o-.75)/.25)),o); return np.clip(o,0,1)**(1/2.2)
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    L,W=knit.passes(panel,pp); out=np.empty(L.shape+(4,),np.float32); n=1500
    for y in range(0,len(L),n): out[y:y+n,:,:3]=dye(L[y:y+n],W[y:y+n],c)
    out[...,3]=1; return out
