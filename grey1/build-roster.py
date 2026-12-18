"""Run with Python, NumPy and SciPy inside grey1. Uses approved static packs and original anatomical arm indices."""
import numpy as np,json,base64,gzip,struct
def load(path,index):
 b=gzip.decompress(base64.b64decode(json.load(open(path))[index]));n,k=struct.unpack_from('<II',b)
 return np.frombuffer(b,'<i2',n*3,8).reshape(-1,3)/10000,np.frombuffer(b,'u1',n*3,8+n*6).reshape(-1,3).astype(float),np.frombuffer(b,'<u2',k,8+n*12).reshape(-1,3).astype(int)
def border(t):
 e=np.vstack([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]);u,c=np.unique(np.sort(e,axis=1),axis=0,return_counts=True);return u[c==1]

from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def comps(e,n):
 return connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)),directed=False)[1]

def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
# hip, knee, neck, collar, shoulder, upper arm offset, elbow height, wrist height, elbow X, wrist X, knee X, ankle X
spec={
 2:[.802,.44,1.368,1.242,1.233,.156,1.01,.92,.199,.222,.144,.122],
 3:[.937,.51,1.606,1.455,1.414,.287,1.11,.755,.352,.365,.215,.177],
 4:[.896,.497,1.528,1.398,1.369,.19,1.12,1.007,.222,.24,.168,.145],
 5:[.801,.496,1.305,1.119,1.111,.149,.913,.803,.198,.215,.125,.116],
 6:[1.136,.701,1.757,1.638,1.611,.17,1.269,.832,.235,.319,.156,.135],
 8:[.655,.37,1.122,.986,.994,.136,.813,.65,.184,.25,.123,.107]}
def bake(N):
 S=False
 f,j={2:('trio',2),3:('trio',3),4:('pair',1),5:('p35',2),6:('new67',1),8:('pair',2)}[N]
 p,c,t=load(f+'.json',j)
 hip,knee,base,collar,sh,sx,el,wr,ex,wx,kx,ax=spec[N]
 body=1565 if N in [2,3,5] else 1651
 feet=body+1093*(1 if N==3 else 2)
 hem=feet+698;ties=hem+300;sleeve=ties+24;claw=sleeve+144
 yoke=claw+(104 if N in [2,4,5] else 672 if N in [6,8] else 0)
 end=yoke+1465;eyes={2:6595,3:5431,4:7005,5:6721,6:7144,8:7144}[N]
 assert abs(p[:,1].max()-{2:1.6256,3:1.9304,4:1.905,5:1.5494,6:2.1336,8:1.4986}[N])<.001
 # Keep original face, including the 16-vertex lower boundary
 H=p[:1565];V,inv=np.unique(H,axis=0,return_inverse=True)
 edge=border(inv[t[t.max(1)<1565]]);lab=comps(edge,len(V))
 loop=np.where(lab==lab[V[:,1].argmin()])[0];assert len(loop)==16
 cx,_,cz=V[loop].mean(0)
 angles=np.arctan2(V[loop,2]-cz,V[loop,0]-cx)
 order=angles.argsort();loop=loop[order];angles=angles[order]
 if N==5:
  seq=[loop[0]]
  while len(seq)<16:
   seq.append(next(k for k in edge[(edge==seq[-1]).any(1)].flatten() if k not in seq))
  loop=np.array(seq);angles=np.unwrap(np.arctan2(V[loop,2]-cz,V[loop,0]-cx))
  if angles[-1]<angles[0]:loop=loop[::-1];angles=angles[::-1]
  angles=np.linspace(angles[0],angles[0]+2*np.pi,16,endpoint=False)
 ix=np.array([np.where(inv==i)[0][0] for i in loop])
 assert all(sorted([i,j]) in edge.tolist() for i,j in zip(loop,np.roll(loop,-1)))
 # contour follows underside of jaw; pull back the protruding rear point
 skin=c[ix].mean(0)
 for j,k in enumerate(loop):
  ids=np.where(inv==k)[0];p[ids,1]=base+.48*(p[ids,1]-base)
  p[ids,0]=cx+(p[ids,0]-cx)*.91;p[ids,2]=cz+(p[ids,2]-cz)*.91;c[ids]=skin
 seam=len(p);prev=ix
 t=t[~(((t.min(1)>=1565)&(t.min(1)<body))|((t.min(1)>=end)&(t.min(1)<eyes)&(N in [2,3,5])))]
 for u,r in [(.18,.054),(.39,.051),(.63,.062),(.82,.084),(1,.112)]:
  y=base-(base-collar)*u
  z=cz-(.042 if S else .019)*u
  B=np.stack([cx*(1-u)+(-.066 if N==4 else 0)*u+r*np.cos(angles)*{3:1.17,5:.82,8:.86}.get(N,1),y+.008*np.sin(angles)*u,z+r*np.sin(angles)],1)
  B+=np.array([0,1,0])*(p[ix,1]-base)[:,None]*(1-u)**3
  curr=np.arange(len(p),len(p)+16);p=np.vstack([p,B]);c=np.vstack([c,np.tile(skin,(16,1))])
  for i in range(16):
   j=(i+1)%16;t=np.vstack([t,[prev[i],prev[j],curr[i]],[curr[i],prev[j],curr[j]]])
  prev=curr
 # Indices 0..4 pelvis spine chest neck skull, 5..10 shoulders through hands, 11..16 legs, 17..18 cloth
 w=np.zeros((len(p),19));x,y,z=p.T;a=abs(x);I=np.arange(len(x))
 def setW(m,j,k,v):
  w[m]=0;w[m,j]=1-v[m];w[m,k]=v[m]
 def single(m,j):w[m]=0;w[m,j]=1

 torso=smooth(hip-.04,hip+.245,y)
 setW(I>=0,0,1,torso);setW(y>hip+.245,1,2,smooth(hip+.245,base-.105,y))
 # continuous neck weights across all duplicates of the border
 neck=(I>=seam)|(I<1565)
 setW(neck,2,3,smooth(collar,base-.045,y))
 setW(neck&(y>=base-.045),3,4,smooth(base-.045,base+.058,y))
 face=(I>=eyes)&(I<seam)&(y>base)
 if N==3:face=((I>=5431)&(I<5878))|((I>=7327)&(I<7774))
 single(face,4)
 # classify limbs by pre-distortion anatomical regions
 arm=np.zeros(len(p),bool)
 for lo,hi in [[22, 33], [34, 38], [39, 90], [112, 115], [158, 166], [185, 263], [264, 272], [273, 287], [288, 289], [290, 433], [446, 448], [500, 505], [506, 511], [513, 525], [533, 539], [542, 612], [621, 624], [628, 652], [656, 658], [671, 673], [681, 682], [690, 693], [843, 844], [848, 851], [855, 856], [857, 859]]:arm[body+lo:body+hi]=True
 if N!=3:arm[body+1093:feet]=arm[body:body+1093]
 else:arm[:]=False
 leg=((I>=body)&(I<feet)&~arm&(y<hip+.01))
 # discard hidden torso geometry under clothes and tiny shoulder remnants
 torsoTri=(t.min(1)>=body)&(t.max(1)<feet)
 t=t[~(torsoTri & ((~arm[t]).all(1)&(y[t].min(1)>hip-.035)))]
 if N==3:t=t[~((t.min(1)>=body)&(t.max(1)<feet)&(y[t].min(1)>.776))]
 skirt=(I>=hem)&(I<ties)
 flare=smooth(hip+.075,hip-.195,y)
 p[skirt,0]*=1+{3:.035,4:.025,5:.08}.get(N,.145)*flare[skirt]
 p[skirt,2]*=1+.125*flare[skirt]
 # Anchor the ties just behind the back panel.
 back=p[t[(t.min(1)>=hem)&(t.max(1)<ties)]]
 for n in range(ties,sleeve):
  hits=[]
  for tri in back:
   A=np.vstack([tri[:,:2].T,np.ones(3)])
   if abs(np.linalg.det(A))<1e-9: continue
   bary=np.linalg.solve(A,[x[n],y[n],1])
   if bary.min()>=-1e-5:hits.append(bary@tri[:,2])
  if hits:p[n,2]=min(hits)-.006-.11*abs(x[n])
 for side in [0,1]:
  pos=x>0 if side else x<=0
  root=5+3*side;fem=11+3*side
  m=leg&pos
  setW(m,0,fem,smooth(hip+.014,hip-.114,y))
  setW(m&(y<hip-.114),fem,fem+1,smooth(knee+.085,knee-.085,y))
  setW(m&(y<.184),fem+1,fem+2,smooth(.184,.105,y))
  # Blend the upper thigh into the inner drape near the hip.
  upper=smooth(knee+.028,knee+.201,y)
  p[m,0]+=upper[m]*((1 if side else -1)*ax-x[m])*(.12 if N in [3,6] else .34)
  p[m,2]+=upper[m]*((.14 if N==4 and side else .023)-z[m])*.55
  setW(m&(y>knee+.081),fem,17+side,smooth(knee+.081,knee+.176,y))
  if N in [4,5]:single((I>=end)&(I<seam)&(y<.09)&pos,fem+2)
  single((I>=feet)&(I<hem)&pos,fem+2)
  m=(I>=hem)&(I<ties)&pos&(y<hip+.02)
  setW(m,0,17+side,smooth(hip+.055,hip-.135,y)*(.64+.36*smooth(.0,.10,a)))
  # sleeve caps move with upper arm but keep collar pinned to rib cage
  m=(((I>=sleeve)&(I<claw))|((I>=yoke)&(I<end)))&pos
  lateral=abs(x+(.066 if N==4 else 0))
  setW(m,2,root,smooth(sx*.53,sx*1.24,lateral)*smooth(sh+.09,sh-.05,y)*.87)
  m=pos&(arm|((I>=claw)&(I<yoke)))
  if N==3:m|=pos&(((I>=5878)&(I<7327))|((I>=7774)&(I<seam)))
  setW(m,root,root+1,smooth(el+.083,el-.068,y))
  setW(m&(y<wr+.056),root+1,root+2,smooth(wr+.056,wr-.047,y))
  # Smooth the transition into the narrow shoulder.
  shoulder=m&arm&(y>el+.10)
  setW(shoulder,2,root,smooth(base-.025,base-.18,y)*.66+.34*smooth(.165,.265,a))
  if N in [2,4,5]:single(m&(I>=claw)&(I<yoke),root+2)
 # weld duplicate vertices and recompute normals, including the new bridge
 use,idx=np.unique(t,return_inverse=True);t=idx.reshape(-1,3);p,c,w=p[use],c[use],w[use]
 _,v,ix=np.unique(np.round(np.c_[p,w],5),axis=0,return_index=True,return_inverse=True);p,c,w,t=p[v],c[v],w[v],ix[t]
 i,j,k=p[t].transpose(1,0,2);n=np.cross(j-i,k-i);N=np.zeros_like(p)
 for l in t.T:np.add.at(N,l,n)
 N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
 ids=np.argsort(-w,axis=1)[:,:2];weights=np.take_along_axis(w,ids,1)
 assert np.allclose(weights.sum(1),1)
 print(len(p),len(t),'height',p[:,1].max(),np.bincount(ids[:,0]))
 b=struct.pack('<II',len(p),t.size)+np.round(p*10000).astype('<i2').tobytes()+c.clip(0,255).astype('u1').tobytes()+np.round(N*126).astype('i1').tobytes()+t.astype('<u2').tobytes()+ids.astype('u1').tobytes()+np.round(255*weights[:,1]).astype('u1').tobytes()
 return base64.b64encode(gzip.compress(b,7,mtime=0)).decode()
for n in spec:
 json.dump([spec[n],bake(n)],open('motion%d.json'%n,'w'))
