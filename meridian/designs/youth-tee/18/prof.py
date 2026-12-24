import sys,time,cProfile,pstats; sys.path.insert(0,'.'); import art; from kit import *
import studio as st
lat=sys.argv[1]; pp=float(sys.argv[2]); c=next(c for c in art.META['colors'] if c['lat']==lat); p=cProfile.Profile(); t=time.process_time()
for pn in sys.argv[3].split(','):
    p.enable(); a=art.art(pn,c,pp); p.disable(); save(f'cache/{pn}.png',st.flat('youth-tee',pn,a,c,pp)); print(pn,time.process_time()-t)
if len(sys.argv)>4: pstats.Stats(p).sort_stats('cumtime').print_stats(22)
