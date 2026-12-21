from baseboss import *
from math import *
from scipy.spatial.transform import Rotation
from vtkmodules.util.numpy_support import numpy_to_vtk,vtk_to_numpy
import vtk,ctypes as ct,sys
from PIL import Image
import os
os.environ['VTK_SMP_MAX_THREADS']='3'
lib=ct.CDLL('./field.so')
ptr=lambda a:a.ctypes.data_as(ct.c_void_p)
D=ct.c_double
V=lambda *a:np.array(a,float)
def norm(v):return v/(np.linalg.norm(v)+1e-12)
def axes(y,z):
 y=norm(y);x=norm(np.cross(y,z));return np.array([x,y,np.cross(x,y)])
X,Y,Z=np.eye(3)
def rot(ax,t):return Rotation.from_rotvec(ax*radians(t)).as_matrix()
def grid(lo,hi,h):
 global origin,shape,F,H
 H=h;origin=np.array(lo,float);shape=np.ceil((np.array(hi)-origin)/h).astype('i')
 F=np.full(tuple(shape[::-1]),.30,'f')
def egg(p,r,k=.036,M=np.eye(3),t=0,pow=2,cut=False):
 C=np.array(p,float);A=np.ascontiguousarray(M.T,float);R=np.array(r,float)
 lib.stamp(ptr(F),ptr(shape),D(H),ptr(origin),ptr(C),ptr(A),ptr(R),D(k),D(t),D(pow),D(cut))
def cord(a,b,w,d=None,k=.035,ref=Z,t=0,pad=0,pow=2):
 egg((a+b)*.5,[w,np.linalg.norm(b-a)*.5+pad,d or w],k,axes(b-a,ref).T,t,pow)
def add(name,p,t,c):
 if np.ndim(c)==1:c=np.tile(c,(len(p),1))
 objs.append((name,np.array(p),np.asarray(t,int),np.clip(c,0,255)))
def surface(name,c,N,level=0):
 im=vtk.vtkImageData();im.SetDimensions(*shape);im.SetOrigin(*origin);im.SetSpacing(H,H,H);im.GetPointData().SetScalars(numpy_to_vtk(F.ravel()))
 mc=vtk.vtkFlyingEdges3D();mc.SetInputData(im);mc.SetValue(0,level);mc.Update()
 quad=vtk.vtkQuadricDecimation();quad.SetInputData(mc.GetOutput());quad.SetTargetReduction(max(0,1-N/mc.GetOutput().GetNumberOfPolys()));quad.Update()
 r=quad.GetOutput();p=vtk_to_numpy(r.GetPoints().GetData()).copy().astype(float);t=vtk_to_numpy(r.GetPolys().GetData()).reshape(-1,4)[:,1:].copy()
 add(name,p,t,c)
 return p
def loopmesh(name,rows,c,wrap=True):
 t=[];n=len(rows[0])
 for j in range(len(rows)-1):
  for i in range(n if wrap else n-1):
   a=j*n+i;b=j*n+(i+1)%n;t.extend([[a,b,b+n],[a,b+n,a+n]])
 add(name,np.array(rows).reshape(-1,3),t,np.array(c).reshape(-1,3) if np.ndim(c)>1 else c)
def tube(name,points,rad,col,ref=Z,n=10):
 rows=[]
 for i,p in enumerate(points):
  x,_,z=axes(points[min(len(points)-1,i+1)]-points[max(i-1,0)],ref)
  rows.append([p+rad[i]*(x*cos(a)+z*sin(a)) for a in np.arange(n)*2*pi/n])
 loopmesh(name,rows,col)
def hinge(a,b,L,l,pole):
 v=b-a;d=np.linalg.norm(v);u=norm(v);s=(d*d+L*L-l*l)/(2*d)
 return a+u*s+norm(pole-u*(pole@u))*sqrt(max(0,L*L-s*s))
def make(i,fast=False):
 global objs
 objs=[]
 hip=V(0,[.76,1.13,1.48][i],[-.20,-.13,0][i])
 yaw=[56,52,0][i];bend=[47,32,6][i]
 M=rot(Y,yaw)@rot(X,bend)
 # lean into the planted hand with a slight counter-rotation of the rib cage
 def T(x,y,z):return hip+M@V(x,y,z)
 def E(x,y,z,w,h,d,k=.04,roll=0,t=0,pow=2):egg(T(x,y,z),[w,h,d],k,M@rot(Z,roll),t,pow)
 def B(a,b,w,d,k=.04,t=0):cord(T(*a),T(*b),w,d,k,M@Z,t)
 grid([-1.65,-.12,-1.75],[1.35,3.37,2.15],.016 if fast else .011)
 skin=V(148,143,155)
 egg(hip,[.405,.32,.33],.09)
 E(0,.4,-.015,.422,.615,.328,.135,0,.10)
 E(-.06,.794,-.015,.64,.474,.409,.10,0,.20,2.25)
 # obliques, scapulae and lats
 for s in [-1,1]:
  E(s*.33,.35,.054,.104,.30,.201,.051,-s*9)
  B((s*.215,.21,-.205),(s*.553,1.09,-.21),.179,.178,.068,.23)
  E(s*.29,.918,-.306,.28,.236,.142,.048,-s*23)
  B((s*.062,.13,-.276),(s*.126,1.1,-.36),.068,.068,.042,.18)
  B((s*.035,1.37,-.065),(s*(.55 if s<0 else .44),1.02,-.165),.155,.218,.083,.07)
  B((s*.057,1.12,-.289),(s*.38,.99,-.34),.151,.07,.05)
  # pectoral fan to axillary fold
  sc=1 if s<0 else .86
  E(s*.288*sc,.851,.31,.294*sc,.214,.174*sc,.04,s*6,.05,2.55)
  B((s*.085,.94,.366),(s*.615*sc,1.074,.153),.104,.133,.04,-.2)
  B((s*.04,1.081,.27),(s*.514*sc,1.143,.119),.049,.073,.033)
  for j in range(3):
   B((s*(.306-j*.012),.415+j*.075,.21+j*.043),(s*(.472+j*.036),.55+j*.063,.144+j*.028),.054,.059,.022)
  for j,(y,w,h,d) in enumerate([(.17,.106,.17,.31),(.372,.128,.11,.35),(.55,.14,.107,.371)]):
   E(s*(w+.009),y+.009*s,d,w,h,.064,.032,s*(j-1)*5,0,2.45)
  B((s*.36,.31,.149),(s*.11,-.045,.325),.054,.065,.033)
  B((s*.18,1.38,.171),(s*.057,1.073,.308),.045,.066,.035)
 E(0,1.22,.035,.217,.26,.224,.075)
 # oversized arm, asymmetric collar
 shoulder=T(-.655,1.046,-.018)
 wrist=[V(-.55,.32,1.18),V(-.97,.72,1.02),V(-1.015,.94,.308)][i]
 elbow=hinge(shoulder,wrist,.794,.851,V(-.71,.18,-.96))
 arm=norm(elbow-shoulder);fore=norm(wrist-elbow)
 def L(a,b,ref):
  x,y,z=axes(b-a,ref);return lambda u,v,w:a+u*x+v*(b-a)+w*z
 A=L(shoulder,elbow,Z);G=L(elbow,wrist,Z)
 cord(shoulder,elbow,.188,.193,.09,Z,-.17,.14)
 cord(T(-.445,1.167,.002),A(0,.39,0),.295,.309,.068,Z,-.05,.085)
 cord(T(-.46,1.109,.16),A(.021,.313,.135),.171,.146,.043)
 cord(A(.035,.115,-.15),A(.02,.89,-.081),.213,.166,.045,Z,-.18)
 cord(A(-.025,.21,.124),A(-.001,.92,.109),.16,.144,.035,Z,.10)
 cord(A(.15,.26,.006),A(.126,.92,.041),.097,.11,.031)
 egg(elbow,[.172,.17,.169],.052)
 cord(elbow,wrist,.188,.173,.059,Z,-.31,.14)
 cord(G(.13,-.14,.046),G(.114,.88,.075),.113,.12,.035,Z,-.45)
 cord(G(-.075,.035,.10),G(-.026,.955,.078),.138,.124,.028,Z,-.42)
 cord(G(.025,.0,-.109),G(.046,.97,-.093),.119,.094,.036,Z,-.39)
 egg(wrist,[.143,.13,.135],.04)
 # palm and three long digits
 hand=axes(V(-.08,-.63,.77) if i==0 else V(.11,-1,.18),Z)
 def P(x,y,z):return wrist+V(x,y,z)@hand
 cord(P(0,-.065,0),P(0,.358,.006),.178,.12,.038,Z,.18)
 tips=[]
 for j in [-1,1,0]:
  if j:
   pts=[P(j*.081,.20,0),P(j*.117,.36,.012),P(j*.145,.53,.081),P(j*.115,.628,.17)]
   if i==0:
    pts[1][1]=.127;pts[2][1]=.078;pts[3][1]=.05
  else:pts=[P(-.083,.055,.027),P(-.183,.171,.026),P(-.245,.272,.096),P(-.211,.354,.172)]
  for a,b,w in zip(pts,pts[1:],[.081,.069,.053]):cord(a,b,w,w*.89,.019,X,-.15,.044)
  v=norm(pts[-1]-pts[-2]);tip=pts[-1]+v*.115+V(.026*j,-.002,.013)
  tip[1]=max(.002,tip[1]);tips.append([pts[-1]-v*.029,pts[-1]+v*.042,tip])
 # legs flexed through hip, knee and ankle
 for s in [-1,1]:
  start=hip+V(s*.235,0,0)
  ankle=V(s*(.598 if i<2 else .45),.181,(-.97 if s<0 else .57) if i==0 else (-.5 if s<0 else .39) if i==1 else (-.12 if s<0 else .092))
  knee=hinge(start,ankle,.716,.713,V(s*.79,-.24,1))
  if i==0 and s==-1:knee=V(-.53,.222,.14);ankle=V(-.54,.18,-.57)
  U=L(start,knee,Z);J=L(knee,ankle,Z)
  egg(start+V(0,0,-.14),[.227,.253,.254],.074)
  cord(start,knee,.23,.239,.08,Z,-.24,.146)
  cord(U(-s*.128,-.01,.041),U(-s*.129,.85,.049),.148,.208,.05,Z,-.17,.032)
  cord(U(.0,.015,.146),U(0,.862,.136),.133,.139,.035,Z,-.14)
  cord(U(s*.129,.18,.101),U(s*.114,.964,.107),.093,.116,.04,Z,.18)
  cord(U(.01,.0,-.151),U(.012,.895,-.078),.18,.138,.053,Z,-.21)
  egg(knee,[.157,.179,.164],.055)
  egg(knee+V(0,.007,.119),[.102,.132,.08],.03)
  cord(knee,ankle,.143,.152,.047,Z,-.24,.107)
  cord(J(-s*.06,.023,-.088),J(-s*.043,.827,-.067),.13,.143,.044,Z,-.38)
  cord(J(s*.066,.077,-.11),J(s*.023,.91,-.08),.114,.13,.034,Z,-.43)
  cord(J(.026,.073,.123),J(.02,1,.084),.067,.072,.032,Z,-.37)
  egg(ankle,[.117,.143,.127],.033)
  foot=rot(Y,s*15)
  def ft(x,y,z):return ankle+foot@V(x,y-.181,z)
  egg(ft(0,.106,.059),[.145,.119,.228],.035,foot)
  egg(ft(0,.078,.216),[.172,.086,.174],.03,foot,0,2.35)
  for j in [-1,0,1]:
   egg(ft(s*j*.112,.06,.346-.028*j),[.059-.008*j,.063,.116-.012*j],.013,foot)
 # human arm attachment
 B((.307,1.049,0),(.557,1.016,-.029),.129,.17,.052,-.29)
 pp=surface('Dermis',skin,12000 if fast else 19500);pp[:,1]=np.maximum(pp[:,1],0);objs[-1][1][:,1]=pp[:,1]
 for q in tips:tube('Horn',q,[.05,.044,.003],[58,50,66],X)
 # Hale head anchored on cervical spine
 p,c,t=load(3);idx=np.r_[0:1565,5431:5878,7327:7774]
 a=np.full(len(p),-1);a[idx]=np.arange(len(idx));tri=a[t];tri=tri[tri.min(1)>=0]
 h=(p[idx]-[0,1.606,.068])*[1.815,1.52,1.72]
 h[:,2]-=np.maximum(h[:,1]-.264,0)*.28
 h[:,0]*=1+.19*np.clip((h[:,1]-.26)/.18,0,1)
 pivot=T(0,1.245,.11);R=rot(Y,yaw*.28)@rot(X,[30,17,0][i])
 h=h@R.T+pivot
 color=c[idx]*1.1;eyes=(np.arange(len(idx))>=1565)&(color[:,0]<60);color[eyes]=[13,10,21]
 add('Hale',h,tri,color)
 # original size arm
 S=T(.529,1.018,-.035)
 E1=S+[V(.026,.058,-.314),V(.049,-.211,-.245),V(.078,-.302,-.057)][i]
 W=E1+[V(-.084,-.174,-.199),V(-.111,-.25,-.084),V(.031,-.264,.039)][i]
 Q=norm(W-E1);R=axes(Q,Z)
 def handp(x,y,z):return W+V(x,y,z)@R
 grid(np.minimum.reduce([S,E1,W,W+.255*Q])-.174,np.maximum.reduce([S,E1,W,W+.255*Q])+.17,.006)
 egg(S,[.119,.115,.132],.03);cord(S,E1,.071,.076,.021,Z,-.12,.058);egg(E1,[.047,.054,.056],.02)
 cord(E1,W,.051,.057,.014,Z,-.34,.049)
 cord(handp(0,-.03,0),handp(0,.124,0),.032,.054,.011,X,.04)
 for j in range(4):
  l=[.19,.207,.213,.204][j];z=(j-1.5)*.022
  cord(handp(0,.084,z),handp(.012,l-.03,z*1.23),.0115,.012,.003,X,0,.009)
  cord(handp(.011,l-.032,z*1.23),handp(.032,l,z*1.2),.01,.01,.004,X,0,.008)
 cord(handp(0,.025,.029),handp(.012,.103,.076),.018,.019,.008,X,.0,.008)
 armP=surface('Human arm',[184,148,132],3000)
 tube('ID band',[handp(0,y,0) for y in [-.059,-.056,-.009,-.006]],[.046,.052,.052,.046],[236,229,198],Z,20)
 for j in range(12):
  a=j*.123+2.37
  u=handp(.0525*cos(a),0,.0525*sin(a))
  cord2=[u-Q*.046,u-Q*.019]
  tube('Barcode',cord2,[.0015+.0007*(j%3)]*2,[36,43,39],Z,5)
 cloth(i,hip,pp)
 return objs
def cloth(i,hip,p):
 # cut short on the hips, tails over groin and sacrum
 from scipy.spatial import cKDTree
 rng=np.random.default_rng(238)
 rings=[];colors=[];N=72
 a=np.arange(N)*2*pi/N
 hem=-.208-.374*np.abs(np.cos(a))**3+.066*np.sin(a*9)+rng.uniform(-.056,.056,N)
 hem[3::9]-=.098
 ytop=.187+.036*np.sin(2*a+.48)+.028*np.sin(5*a)
 off=[.045,.045,.018][i]
 q=p-hip;q=q[(abs(q[:,0])<.682)&(q[:,1]<.32)&(q[:,1]>-.82)&(q[:,2]<.87)]
 for j,v in enumerate([0,.042,.109,.136,.22,.36,.55,.73,.9,1]):
  y=ytop*(1-v)+hem*v;u=a+.09*v*np.cos(a*3)
  x=(.464+v*.153)*np.sin(u);z=off*(1-v)+(.378+v*.077)*np.cos(u)
  if i<2:z+=np.maximum(0,np.cos(u))*v*[.46,.24,0][i]
  row=np.stack([x,y,z],1)
  rings.append(row)
 from scipy.ndimage import gaussian_filter
 rings=np.array(rings)
 ratio=np.ones(rings.shape[:2])
 for j,row in enumerate(rings):
  for k,(x,y,z) in enumerate(row):
   D=V(x,z-off*(1-j/9));L=norm(D)
   pts=q[abs(q[:,1]-y)<.064][:,[0,2]];pts[:,1]-=off*(1-j/9)
   vals=pts[(abs(pts[:,0]*L[1]-pts[:,1]*L[0])<.06)]@L
   if vals.size:ratio[j,k]=max(1,min(1.62,(vals.max()+.049)/np.linalg.norm(D)))
 ratio=gaussian_filter(ratio,(.68,1.12),mode=['nearest','wrap'])
 for j,row in enumerate(rings):
  r=ratio[j]+(.016+j*.005)*np.sin(a*10+.3*j)+.028*np.sin(17*a+.07*j)+(.035 if j in (1,2) else 0)
  row[:,0]*=r;row[:,2]*=r
  if i<2:
   back=np.maximum(0,-np.cos(a))
   row[:,2]-=back*(.085 if i==0 else .038)*(1-j/12)
  colors.append(V(94,118,107)[None,:]*((.88 if j in [0,2,9] else 1)*(.98+.07*np.cos(a*10+.3*j)))[:,None])
 loopmesh('Ward gown',rings+hip,colors)
 for k in [5,17,27,40,54,61]:
  base=rings[2,k]+hip;row=[]
  for j in [2,4,6,8,9]:
   end=rings[j,k]+hip+V((j-2)*.005*sin(a[k]),-.003*(j-2)**2,(j-2)*.005*cos(a[k]))
   row.append([end+V(cos(a[k]),0,-sin(a[k]))*u*.03*(1 if j<9 else .22) for u in (-1,1)])
  loopmesh('Torn seam',row,[116,133,119],False)
def normals(p,t):
 a,b,c=p[t].transpose(1,0,2);x=np.cross(b-a,c-a)
 out=np.zeros_like(p)
 for j in range(3):np.add.at(out,t[:,j],x)
 return out/np.maximum(1e-10,np.linalg.norm(out,axis=1,keepdims=True))
def preview(objs,index,yaw=0,view=0):
 w,h=480,580
 im=np.full((h,w,3),[25,36,36],'u1');depth=np.full((h,w),-100,'f');ids=np.full((h,w),-1,'i')
 R=rot(X,view)@rot(Y,yaw)
 for j,(name,p,t,c) in enumerate(objs):
  pp=(p-[0,1.615,0])@R.T
  n=normals(p,t)@R.T
  n*=np.where(n[:,2:]<0,-1,1)
  rgb=np.ascontiguousarray(c*(.5+.64*np.maximum(n@norm(V(-.5,.95,.72)),0)+.20*np.maximum(n@norm(V(1,.3,-.1)),0))[:,None],'f')
  P=np.ascontiguousarray(pp*[161,-161,1]+[257,293,0],'f');T=np.ascontiguousarray(t,'i')
  lib.render(w,h,ptr(P),ptr(T),ptr(rgb),len(t),ptr(im),ptr(depth),ptr(ids),j)
 print(index,[(o[0],int((ids==j).sum())) for j,o in enumerate(objs) if o[0] in ['Human arm','ID band']],flush=True)
 Image.fromarray(im).save('/tmp/b'+str(index)+'.png')
if __name__=='__main__':
 import pickle
 for i in map(int,sys.argv[1:]):
  o=make(i,True);pickle.dump(o,open(f'm{i}','wb'))
  p=np.vstack([x[1] for x in o]);print(i,p.min(0),p.max(0))
  preview(o,i)
