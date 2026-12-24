"""light only: the same sheet photographed in Blender on a neutral wall. usage shoot.py ppcm samples"""
import sys,os; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H); import geo, numpy as np, bpy, math
pp,sm=float(sys.argv[1]),int(sys.argv[2]); B=geo.BOX; P,u,v=geo.mesh(); print('z',P[...,2].min(),P[...,2].max(),'end',P[-1].mean(0)); nv,nu=u.shape
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
q=P.reshape(-1,3).copy(); q[:,1]*=-1; j,i=np.mgrid[0:nv-1,0:nu-1]; a=(j*nu+i).ravel(); F=np.stack([a,a+nu,a+nu+1,a+1],1)
me=bpy.data.meshes.new('r'); me.from_pydata(q.tolist(),[],F.tolist()); me.polygons.foreach_set('use_smooth',[True]*len(F)); ob=bpy.data.objects.new('r',me); S.collection.objects.link(ob)
m=bpy.data.materials.new('p'); m.use_nodes=True; n=m.node_tree; n.nodes.clear(); o=n.nodes.new('ShaderNodeOutputMaterial'); d=n.nodes.new('ShaderNodeBsdfDiffuse'); t=n.nodes.new('ShaderNodeBsdfTranslucent'); mx=n.nodes.new('ShaderNodeMixShader'); d.inputs[0].default_value=t.inputs[0].default_value=(.82,.82,.82,1); mx.inputs[0].default_value=.30
g=n.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=.42; m2=n.nodes.new('ShaderNodeMixShader'); m2.inputs[0].default_value=.035
n.links.new(d.outputs[0],mx.inputs[1]); n.links.new(t.outputs[0],mx.inputs[2]); n.links.new(mx.outputs[0],m2.inputs[1]); n.links.new(g.outputs[0],m2.inputs[2]); n.links.new(m2.outputs[0],o.inputs[0]); me.materials.append(m)
bpy.ops.mesh.primitive_plane_add(size=400,location=(46,-50,-.12)); w=bpy.data.materials.new('w'); w.use_nodes=True; w.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.35,.35,.35,1); w.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=1; bpy.context.object.data.materials.append(w)
L=bpy.data.lights.new('k','SUN'); L.energy=3.4; L.angle=math.radians(9); lo=bpy.data.objects.new('k',L); S.collection.objects.link(lo); from mathutils import Vector
lo.rotation_euler=Vector((.72,-.62,-.66)).to_track_quat('-Z','Y').to_euler()
wd=bpy.data.worlds.new('w'); S.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.30
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=max(B[2]-B[0],B[3]-B[1]); co=bpy.data.objects.new('c',c); co.location=((B[0]+B[2])/2,-(B[1]+B[3])/2,60); S.collection.objects.link(co); S.camera=co; c.clip_end=200
S.render.engine='CYCLES'; S.cycles.samples=sm; S.cycles.use_denoising=True; S.cycles.max_bounces=6; S.cycles.device='CPU'; S.render.threads_mode='FIXED'; S.render.threads=2
S.render.resolution_x=int(round((B[2]-B[0])*pp)); S.render.resolution_y=int(round((B[3]-B[1])*pp)); S.render.image_settings.file_format='OPEN_EXR'; S.view_settings.view_transform='Raw'; S.render.filepath=H+'/cache/light.exr'; bpy.ops.render.render(write_still=True)
im=bpy.data.images.load(H+'/cache/light.exr'); A=np.empty(len(im.pixels),np.float32); im.pixels.foreach_get(A); A=A.reshape(im.size[1],im.size[0],4)[::-1,:,1]; np.save(H+'/cache/light.npy',A); os.remove(H+'/cache/light.exr'); print(A.shape,A.min(),A.max(),np.median(A[:,:20]))
import cv2; cv2.imwrite(H+'/cache/light.png',np.clip((A/1.1)**(1/2.2)*255,0,255))
