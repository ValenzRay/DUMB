import numpy as np,struct,json
f='motion/dist/'
b=open('boss/dist/hybrid.glb','rb').read();l=struct.unpack_from('<I',b,12)[0];d=json.loads(b[20:20+l]);buf=bytearray(b[28+l:])
bones=[('Pelvis',-1,0,1.48,0),('Spine',0,0,1.7,0),('Neck',1,0,2.59,.13),('Skull',2,0,2.74,.22)]
for s in [-1,1]:
 j=len(bones);r=s>0
 bones.extend([('Thigh',0,s*.235,1.48,0),('Shin',j,s*.504,.873 if r else .837,.264 if r else .16),('Foot',j+1,s*.45,.181,.092 if r else -.12)])
bones.extend([('Power',1,-.655,2.522,.092),('Elbow',10,-.88,1.762,.132),('Claw',11,-1.015,.94,.308),('Human',1,.529,2.496,.072),('Elbow',13,.607,2.194,.015),('Wrist',14,.638,1.93,.054)])
for k in range(4):bones.append(('Hem',0,0,1.57,0))
def acc(a,t,c):
 j=len(d['bufferViews']);d['bufferViews'].append(dict(buffer=0,byteOffset=len(buf),byteLength=a.nbytes));buf.extend(a.tobytes());buf.extend(bytes(-len(buf)%4))
 d['accessors'].append(dict(bufferView=j,componentType=c,count=len(a),type=t));return len(d['accessors'])-1
def smooth(x,a,b):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
base=len(d['nodes']);P=np.array([a[2:] for a in bones]);inv=np.tile(np.eye(4),(len(P),1,1));inv[:,3,:3]=-P
for j,(n,k,*_) in enumerate(bones):
 d['nodes'].append(dict(name=n+str(j),translation=(P[j]-(P[k] if k>=0 else 0)).tolist(),**({'children':[base+i for i,v in enumerate(bones) if v[1]==j]} if any(v[1]==j for v in bones) else {})))
d['scenes'][0]['nodes'].append(base)
d['skins']=[dict(joints=list(range(base,base+len(P))),skeleton=base,inverseBindMatrices=acc(inv.astype('<f4'),'MAT4',5126))]
for i,m in enumerate(d['meshes']):
 n=m['name'];a=m['primitives'][0]['attributes'];r=d['accessors'][a['POSITION']];p=np.frombuffer(b,dtype='<f4',count=r['count']*3,offset=l+28+d['bufferViews'][r['bufferView']]['byteOffset']).reshape(-1,3);x,y,z=p.T;w=np.zeros((len(p),len(P)))
 def limb(k,a,b,q=1):
  w[:,k]=q*(1-a);w[:,k+1]=q*a*(1-b);w[:,k+2]=q*a*b
 if n=='Dermis':
  power=smooth(-x,.52+.18*(y-2.12),.76+.18*(y-2.12))*smooth(y,.94,1.52)+smooth(-x,.63,.78)*(1-smooth(y,.94,1.52))
  from scipy.sparse import coo_matrix
  from scipy.sparse.csgraph import connected_components
  rr=d['accessors'][m['primitives'][0]['indices']];t=np.frombuffer(b,dtype='<u2',count=rr['count'],offset=l+28+d['bufferViews'][rr['bufferView']]['byteOffset']).reshape(-1,3);t=t[y[t].max(1)<1.87];u=t.ravel();v=np.roll(t,1,1).ravel()
  _,lab=connected_components(coo_matrix((np.ones(len(u)),(u,v)),shape=(len(p),len(p))),directed=False)
  arm=lab==lab[x.argmin()];print(arm.sum(),y[arm].min(),y[arm].max())
  power[y<1.79]=arm[y<1.79]
  limb(10,smooth(y,1.99,1.54),smooth(y,1.06,.84),power)
  leg=smooth(y,1.63,1.19)*(1-power)
  for side,k,h in [(x<0,4,.837),(x>=0,7,.873)]:limb(k,smooth(y,h+.17,h-.17),smooth(y,.32,.135),side*leg)
  torso=(1-power-leg);w[:,0]=torso*(1-smooth(y,1.52,2.1));w[:,2]=torso*smooth(y,2.54,2.81)*smooth(abs(x),.39,.13);w[:,1]=torso-w[:,0]-w[:,2]
 elif n=='Hale':w[:,3]=smooth(y,2.63,2.79);w[:,2]=1-w[:,3]
 elif n=='Horn':w[:,12]=1
 elif n in ['Ward gown','Torn seam']:
  h=smooth(y,1.63,1.08);q=np.stack([z,-z,x,-x],1).clip(0)**2;w[:,16:]=h[:,None]*q/q.sum(1)[:,None];w[:,0]=1-h
  p=p.copy();p[:,0]*=1+.115*h;p[:,2]+=h*(.056+.045*(z>0))*np.tanh(8*z);off=d['bufferViews'][r['bufferView']]['byteOffset'];buf[off:off+p.nbytes]=p.tobytes();r.update(min=p.min(0).tolist(),max=p.max(0).tolist())
  follow=.79*smooth(abs(x),.13,.49)*smooth(y,1.63,1.19);w*=1-follow[:,None];w[:,4]=follow*(x<0);w[:,7]=follow*(x>=0)
 elif n=='Human arm':
  q=smooth(y,2.62,2.4);w[:,1]=1-q;limb(13,smooth(y,2.27,2.12),smooth(y,1.97,1.89),q)
 else:w[:,14]=1
 idx=np.argsort(-w,axis=1)[:,:4];v=np.take_along_axis(w,idx,1).clip(0);v/=v.sum(1)[:,None];assert np.isfinite(v).all()
 a['JOINTS_0']=acc(idx.astype('u1'),'VEC4',5121);a['WEIGHTS_0']=acc(v.astype('<f4'),'VEC4',5126);d['nodes'][i]['skin']=0
d['buffers'][0]['byteLength']=len(buf);j=json.dumps(d).encode();j+=b' '*(-len(j)%4)
open(f+'rig.glb','wb').write(struct.pack('<4sIIII',b'glTF',2,len(j)+len(buf)+28,len(j),0x4e4f534a)+j+struct.pack('<II',len(buf),0x004e4942)+buf)
