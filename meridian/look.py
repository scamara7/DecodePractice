"""python3 look.py in.png out.png [width]  shrink a picture before opening it"""
import sys, cv2; im=cv2.imread(sys.argv[1],-1); w=int(sys.argv[3]) if len(sys.argv)>3 else 1100; h=int(im.shape[0]*w/im.shape[1]); cv2.imwrite(sys.argv[2],cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA) if w<im.shape[1] else im); print(sys.argv[2],w,h)
