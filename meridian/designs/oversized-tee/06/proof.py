"""python3 proof.py lat x0 y0 x1 y1 pp out.png : print-scale detail without rendering the whole panel"""
import sys,os; os.environ.setdefault('OMP_NUM_THREADS','1'); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from art import *
def proof(lat,x0,y0,x1,y1,pp,out,panel='back'):
    c=next(k for k in META['colors'] if k['lat']==lat); a=art(panel,c,pp,(y0,y1))[:,int(x0*pp):int(x1*pp)]; save(out,on(a.copy(),c['garment']))
if __name__=='__main__': a=sys.argv[1:]; proof(a[0],*map(float,a[1:5]),float(a[5]),a[6],*(a[7:]))
