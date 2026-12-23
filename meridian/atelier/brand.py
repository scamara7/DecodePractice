"""Meridian's own marks, ready to place. Every function returns a mask or image cropped to the mark.
  from atelier import brand
  img = brand.mark('symbol', h_px, '#e9e6dc')            # names: symbol, symbol-small, wordmark-noon|dawn|dusk|midnight, wordmark-small, seal-am, seal-pm, dial-am, dial-pm, lockup-horizontal, lockup-stacked
  m = brand.mask('symbol', h_px)                          # float mask;  brand.path('symbol') -> (svg_d, box, fill rule)
  img = brand.noonstitch(length_cm, ppcm, '#b08d3e')      # house signature: one vertical gold stitch (centre back neck, 12 o'clock)"""
import json, os, numpy as np
from .core import path_mask, ink, blank, over
_M = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'brand/logo/marks.json')))
def path(name): m = _M[name]; return m['d'], m['box'], m['rule']
def aspect(name): b = _M[name]['box']; return (b[2]-b[0])/(b[3]-b[1])
def mask(name, h=None, w=None):
    m = _M[name]; b = m['box']; a = aspect(name); h = int(round(h or w/a)); w = int(round(w or h*a)); return path_mask(m['d'], w, h, viewbox=(b[0], b[1], b[2]-b[0], b[3]-b[1]), rule=m['rule'])
def mark(name, h=None, color='#000000', w=None): return ink(mask(name, h, w), color)
def noonstitch(length_cm=1.6, ppcm=40, color='#b08d3e', w_cm=.16):
    from .core import hex2rgb
    H, W = int(length_cm*ppcm), int(w_cm*ppcm*2.2); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u = (xx-W/2+.5)/(w_cm*ppcm/2); v = np.abs(yy-H/2+.5)/(H/2); half = np.clip(1.15-(v**6)*.8, 0, 1); a = np.clip((half-np.abs(u))*w_cm*ppcm/2+.5, 0, 1); tw = .5+.5*np.sin((yy/ppcm/.075+u*.9)*2*np.pi); sh = np.clip(.50+.42*(1-u*u)+.16*(-u)+.16*(tw-.5), .2, 1.25); c = hex2rgb(color)[None, None]*sh[..., None]; return np.dstack([np.clip(c, 0, 1), a]).astype(np.float32)
