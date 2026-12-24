"""Neutral render passes in Blender.  python3 r3.py <scene file> <part> <mode> <W px> <samples>   mode: beauty | glow | id1 | id2 | id3   -> cache/<part>_<mode>_<W>.npy (linear, premultiplied)"""
import sys, os, subprocess, pickle, importlib.util
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())
def run(sc,part,mode,W,smp):
    sp=importlib.util.spec_from_file_location('sc',f'{HERE}/{sc}.py'); m=importlib.util.module_from_spec(sp); sp.loader.exec_module(m); F=m.FRAMES[part]; H=int(round(W*F['h']/F['w']))
    src=f"import sys,importlib.util as iu\nsp=iu.spec_from_file_location('sc',{HERE+'/'+sc+'.py'!r}); m=iu.module_from_spec(sp); sp.loader.exec_module(m); m.__dict__.update({{k:v for k,v in globals().items() if k[:2]!='__' and k not in ('m','sp','iu')}}); m.build({part!r},{mode!r})"
    idm=mode[:2]=='id'; L=m.LIGHTS(part,mode) if not idm else dict(preset='product',strength=0.0)
    job=dict(scene=src,args={},w=W,h=H,samples=smp,cam=dict(preset='front',lens=F.get('lens',240),**F.get('cam',{})),lights=L,transparent=True,floor=F.get('floor') if mode in F.get('floor_modes',()) else None,fit=1.0,clear_glass=False)
    jp=f'{HERE}/cache/{part}_{mode}.job'; out=f'{HERE}/cache/{part}_{mode}_{W}.npy'; pickle.dump(job,open(jp,'wb'))
    p=subprocess.run([sys.executable,'-W','ignore',ROOT+'/atelier/three.py',jp,out],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True); os.remove(jp); print(part,mode,p.stdout[-1500:] if p.returncode else p.stdout.strip().splitlines()[-1],flush=True)
if __name__=='__main__':
    a=sys.argv
    for md in a[3].split(','): run(a[1],a[2],md,int(a[4]),int(a[5]) if md[:2]!='id' else 10)
