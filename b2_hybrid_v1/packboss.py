from bossgen import *
import pickle
def save(name,objs):
 b=bytearray()
 d={'asset':{'version':'2.0','generator':'Bean Boy Studios | B2 Hybrid','copyright':'Adapted from Slender by Mesh-Base (CC BY 4.0) https://sketchfab.com/3d-models/low-poly-male-base-slender-9a6fd72aa31540f2a6a8e8d236778a2f'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'bufferViews':[],'accessors':[],'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.86}}]}
 def acc(a,typ,comp=5126):
  j=len(d['accessors']);d['bufferViews'].append({'buffer':0,'byteOffset':len(b),'byteLength':a.nbytes})
  b.extend(a.tobytes());b.extend(bytes(-len(b)%4));z={'bufferView':j,'componentType':comp,'count':len(a),'type':typ}
  if typ=='VEC3':z.update(min=a.min(0).tolist(),max=a.max(0).tolist())
  if typ=='VEC4':z['normalized']=True
  d['accessors'].append(z);return j
 for n in dict.fromkeys(o[0] for o in objs):
  v=[];f=[];colors=[];m=0
  for k,p,t,c in objs:
   if k!=n:continue
   v.append(p);f.append(t+m);colors.append(c);m+=len(p)
  p=np.vstack(v);t=np.vstack(f);c=np.vstack(colors)/255
  if n not in ('Hale','03 Hale'):t=t[:,::-1]
  N=normals(p,t);N[np.linalg.norm(N,axis=1)<.5]=Y
  c=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
  C=np.c_[np.rint(c*255),np.full(len(c),255)].astype('u1')
  j=len(d['nodes']);d['scenes'][0]['nodes'].append(j);d['nodes'].append({'mesh':j,'name':n})
  d['meshes'].append({'name':n,'primitives':[{'attributes':{'POSITION':acc(p.astype('<f4'),'VEC3'),'NORMAL':acc(N.astype('<f4'),'VEC3'),'COLOR_0':acc(C,'VEC4',5121)},'indices':acc(t.ravel().astype('<u2'),'SCALAR',5123),'material':0}]})
 d['buffers']=[{'byteLength':len(b)}]
 a=json.dumps(d).encode();a+=b' '*(-len(a)%4)
 open('boss/dist/'+name+'.glb','wb').write(struct.pack('<4sIIII',b'glTF',2,len(a)+len(b)+28,len(a),0x4e4f534a)+a+struct.pack('<II',len(b),0x004e4942)+b)
p,c,t=load(3);save('hale',[('03 Hale',p,t,c)])
for i in [2,1,0]:
 o=make(i);pickle.dump(o,open('m'+str(i),'wb'));preview(o,i);preview(o,i+7,180)
 save(['landing','rise','hybrid'][i],o)
