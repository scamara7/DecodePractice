import sys,os; os.environ['OMP_NUM_THREADS']='1'; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import knit,time,cProfile,pstats
t=time.time(); knit.stitches('front'); print('st',time.time()-t); p=cProfile.Profile(); p.enable(); t=time.time(); knit.body('front',40,60,72); print(time.time()-t); p.disable(); pstats.Stats(p).sort_stats('tottime').print_stats(12)
