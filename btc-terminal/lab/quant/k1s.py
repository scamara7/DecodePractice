# Binance 1-second klines -> one float32 array per coin and day: [close, high, low, quote volume, taker-buy quote volume], 86400 rows
#   python3 k1s.py BTC,ETH,SOL,XRP,DOGE,BNB,HYPE,ZEC,NEAR 2025-12-10 2026-11-01
import sys,io,os,zipfile,urllib.request,urllib.error,datetime as D,time
import numpy as np
from concurrent.futures import ThreadPoolExecutor
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../data/s1/');os.makedirs(OUT,exist_ok=True)
coins=sys.argv[1].split(',');a=D.date.fromisoformat(sys.argv[2]);b=D.date.fromisoformat(sys.argv[3])
def one(j):
    c,d=j;f=f'{OUT}{c}-{d}.npy'
    if os.path.exists(f): return 0
    u=f'https://data.binance.vision/data/spot/daily/klines/{c}USDT/1s/{c}USDT-1s-{d}.zip'
    for k in range(6):
        try: z=urllib.request.urlopen(u,timeout=60).read();break
        except urllib.error.HTTPError as e:
            if e.code==404: return -1
            time.sleep(1+k)
        except Exception: time.sleep(1+k)
    else: return -2
    raw=zipfile.ZipFile(io.BytesIO(z));x=np.loadtxt(io.StringIO(raw.read(raw.namelist()[0]).decode()),delimiter=',',usecols=(0,4,2,3,7,10),ndmin=2) if False else None
    import pandas as pd
    p=pd.read_csv(io.BytesIO(raw.read(raw.namelist()[0])),header=None,usecols=[0,2,3,4,7,10])
    if isinstance(p.iloc[0,0],str): p=p.iloc[1:].astype(float)
    t=p[0].to_numpy(dtype=np.int64);t=t//1000000 if t[0]>1e14 else t//1000
    s0=int(D.datetime(d.year,d.month,d.day,tzinfo=D.timezone.utc).timestamp());i=t-s0;o=np.full((86400,5),np.nan,np.float32);ok=(i>=0)&(i<86400)
    o[i[ok]]=p[[4,2,3,7,10]].to_numpy(np.float32)[ok];np.save(f+'.tmp.npy',o);os.replace(f+'.tmp.npy',f);return 1
jobs=[(c,a+D.timedelta(k)) for k in range((b-a).days+1) for c in coins]
t=time.time()
with ThreadPoolExecutor(6) as ex: r=list(ex.map(one,jobs))
print('klines',len(jobs),'new',r.count(1),'missing',[f'{c}-{d}' for (c,d),x in zip(jobs,r) if x<0][:20],round(time.time()-t),'s')
