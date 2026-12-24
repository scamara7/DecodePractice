import sys,os; os.environ['OMP_NUM_THREADS']='1'; os.environ['NUMBA_NUM_THREADS']='1'; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import knit,time
for p in sys.argv[1:] or ('front','back'): t=time.time(); knit.passes(p,knit.BASE); knit.passes(p,14); print(p,time.time()-t,flush=True)
