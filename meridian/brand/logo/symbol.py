"""TWELVE: the Meridian symbol. A blackletter m whose middle stem is a watch hand on its pivot, pointing at 12.
Exact geometry, y down, x=0 is the noon line, body of the m = 500 units (-250..250)."""
import os, sys, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import final as F
from kit import P, U, path
def twelve(s=112, sp=191, a=48, T=-250, B=250, k=.67, hol=5., kw=69, tip=-606, bt=1.2, r=34.5, hair=46, lift=8., js=1.25, w=0.):
    h = s/2; rem = (s+a)*(1-k); ky = T+(sp+h-rem)-kw-lift
    g = [F.minim(-sp, h, a, T, B, k, hol, w), F.minim(sp, h, a, T, B, k, hol, w, join=((kw, ky, 20), hair), js=js)]
    nk, lc, ap, sh = F.heads(0, h, a, T, k); n2, l2, a2, s2 = [(-p[0], T+B-p[1]) for p in (nk, lc, ap, sh)]
    g.append(path(F.bow((-kw, ky), (0, tip), bt), F.bow((0, tip), (kw, ky), bt), (h, ky+kw-h), (h, ky+kw-h+1), n2, l2, F.bow(l2, a2, -hol), a2, s2, (-h, ky+kw-h)))
    xs = -sp+h-5; g.append(P((xs, ky+(-kw-xs)), (-kw, ky), (-30, ky), (-30, ky+hair-(kw-30)), (xs, ky+hair+(-kw-xs)))); return U(*g), [(0, ky, r)], ky
MASTER = dict()
SMALL = dict(s=118, sp=214, a=42, k=.72, hol=3., kw=80, tip=-530, r=43, hair=58, lift=12., bt=2.)
def d(cut='master', dy=0.):
    """returns svg path (evenodd), pivot y, bounds"""
    F.CUR.clear(); g, hs, ky = twelve(**(SMALL if cut == 'small' else MASTER)); return F.emit(g, hs), ky, g.bounds, g, hs
