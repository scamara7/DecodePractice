"""a plain pullover hoodie out of Exit 12: the neck comes from its clean half, the zip below it is healed"""
import sys
from sleeves import *
from blank2 import graft
from heal import heal
def plain():
    a=load('ph/seq-8.1.png'); f=hflip(a)
    # where the middle of the hood is: compare both outlines
    al=a[...,3]>128; r=al[int(Y(120))]; x=np.where(r)[0]; cx=(x[0]+x[-1])/2; f=shift(f,int(round(2*cx-(W-1))),0)
    m=poly([(432,20),(432,150),(434,215),(440,258),(466,286),(530,288),(600,250),(600,20)],6); g=graft(a,f,m,s=50,ring=(.05,.95),cap=20)
    Z=[(476,262),(455,274),(430,286),(410,304),(397,322),(390,345),(387,380),(386,450),(386,600),(386,800),(386,905),(386,930)]
    c=curve(Z,s=0); off,al2=band(c,72); m=np.clip((52-np.abs(off))/20,0,1); g=heal(g,m,-112,8,32)
    return mix(g,shift(f,0,0),poly([(366,900),(406,900),(406,945),(366,945)],3))                                   # the foot of the zip at the hem
def halflit(var='a'):
    a=rd('blank/hf.png'); yy,xx=np.mgrid[0:H,0:W].astype(np.float32); cx=(xx+44.96)*.452; cy=(yy-28)*.452; sl=math.tan(math.radians(23.4)); d=(400-(cy-521)*sl-cx)*math.cos(math.radians(23.4))/.452        # photo pixels to the left of the cut
    arm=np.interp(cy,[236,262,300,335,370,420,470,496],[640,634,626,617,608,594,588,587]); right=(cx>arm)|((cx>560)&(cy>496)&(cx>np.interp(cy,[496,600,700,900],[588,600,604,604]))); left=(cx<800-arm)|((cx<240)&(cy>496)&(cx<800-np.interp(cy,[496,600,700,900],[588,600,604,604])))
    # the hood and the high neck are satin too: everything above the seam where they are sewn on
    up=poly([(272,184),(284,206),(300,216),(345,232),(400,238),(455,232),(500,216),(516,206),(528,184),(560,190),(580,0),(220,0),(240,190)],1.2)
    s=np.clip(d/1.6+.5,0,1); s=np.where(right,0,np.where(left,1,s)); s=np.maximum(s,up); s=cv2.GaussianBlur(s.astype(np.float32),(0,0),.8)
    f=lin(a[...,:3]/255.); b=base_of(a.astype(np.uint8)); L=light(a,9); wide_=light(a,34); far=light(a,90); U=np.clip(L/np.maximum(wide_,.15)-1,-1,1.6); V=np.clip(wide_/np.maximum(far,.15)-1,-1,1.5)
    # satin throws the light back in one direction: a bright band on the flank of each fold that faces the lamp, a weaker one from the floor, dark in between
    A,wd,B,C,E_=dict(a=(3.4,.20,.9,1.5,1.4),b=(5.2,.17,1.2,2.2,2.2),c=(4.6,.25,.3,3.0,2.0))[var]
    S_=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1)); lobe=A*1.5*S_((U+.05)/1.2)**1.3+B*np.exp(-((U+.42)/.13)**2)*.6+C*np.exp(-((V-.30)/.24)**2)
    lamp=np.exp(-((cy-(322+((cx-330)/150)**2*18))/40)**2)*np.exp(-((cx-322)/112)**2)*1.25+np.exp(-((cx-(120-.13*(cy-330)))/13)**2)*np.exp(-((cy-440)/210)**2)*1.35+np.exp(-((cy-168)/26)**2)*np.exp(-((cx-352)/40)**2)*1.1
    sat=np.clip(wide_,.12,3)**.7*(.26+lobe*.42+lamp*E_*(1+.9*np.clip(U,-.6,1))); fine=np.random.default_rng(2).normal(0,1,(H,W)).astype(np.float32); fine=cv2.GaussianBlur(fine,(0,0),sigmaX=5,sigmaY=.8); fine/=fine.std(); sat=sat*(1+.03*fine)*b*1.35
    seams=np.clip(light(a,1.6)/np.maximum(L,.05),.25,1.25); sat=sat*seams**1.6; mat=(f*LW).sum(-1)*.8; Y0=mat*(1-s)+sat*s; o=a.copy(); o[...,:3]=enc(np.clip(Y0[...,None]*(1+np.float32([.035,0,-.02])*s[...,None]),0,1))*255
    # the lapped seam
    body=(1-up)*(~right)*(~left); e=np.clip(1-np.abs(d-1.6)/1.5,0,1)*body; sh=np.clip(1-np.abs(d+3.4)/4.2,0,1)*body*(cy>200); o=shade(o,sh*.72*(d<0)); lift=(b*2.6*np.clip(L,.4,2.2)); o=put(o,np.repeat(lift[...,None],3,2),e*.85); return o
if __name__=='__main__':
    if 'plain' in sys.argv: cv2.imwrite(D+'blank/hf.png',np.clip(plain(),0,255).astype(np.uint8))
    for v in 'abc':
        if v in sys.argv: cv2.imwrite(D+f'done/ho06-{v}.png',np.clip(halflit(v)+.5,0,255).astype(np.uint8))
