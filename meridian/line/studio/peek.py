import sys,cv2,numpy as np
"""peek.py out.jpg scale file cx0 cy0 cx1 cy1 …  card coordinates, local contrast, numbers every 10/50 units"""
out,sc=sys.argv[1],float(sys.argv[2]); A=sys.argv[3:]; I=[]
for i in range(0,len(A),5):
    a=cv2.imread(A[i],-1); x0,y0,x1,y1=map(float,A[i+1:i+5]); p=[x0/.452-44.96,y0/.452+28,x1/.452-44.96,y1/.452+28]; p=[max(int(v),0) for v in p]; g=a[p[1]:p[3],p[0]:p[2],:3].astype(np.float32).mean(2); al=a[p[1]:p[3],p[0]:p[2],3]>200
    lo=cv2.GaussianBlur(g,(0,0),30); q=np.clip((g/np.maximum(lo,2)-1)*150+128,0,255); q=np.where(al,q,60).astype(np.uint8); k=sc*.452**0; q=cv2.resize(q,None,fx=sc*1/1/ (1/.452)/.452,fy=sc,interpolation=cv2.INTER_CUBIC) if False else cv2.resize(q,None,fx=sc,fy=sc,interpolation=cv2.INTER_CUBIC); q=cv2.cvtColor(q,cv2.COLOR_GRAY2BGR); s=sc/.452
    for v in range(int(x0//10)*10,int(x1)+1,10):
        X=int((v-x0)*s); cv2.line(q,(X,0),(X,q.shape[0]),(60,150,255) if v%50==0 else (90,90,120),1); cv2.putText(q,str(v),(X+2,11),0,.38,(0,255,255),1)
    for v in range(int(y0//50)*50,int(y1)+1,50):
        Y=int((v-y0)*s); cv2.line(q,(0,Y),(q.shape[1],Y),(60,150,255),1); cv2.putText(q,str(v),(2,Y+12),0,.38,(0,255,255),1)
    I.append(q)
h=min(q.shape[0] for q in I); cv2.imwrite(out,np.hstack([q[:h] for q in I]))
