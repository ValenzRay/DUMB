import numpy as np,gzip,base64,json,struct
def load(i):
 b=gzip.decompress(base64.b64decode(json.load(open('gv/trio.json'))[i]));n,k=struct.unpack_from('<II',b)
 return np.frombuffer(b,'<i2',n*3,8).reshape(-1,3)/10000,np.frombuffer(b,'u1',n*3,8+n*6).reshape(-1,3).astype(float),np.frombuffer(b,'<u2',k,8+n*12).reshape(-1,3).astype(int)
if __name__=='__main__':
 for i in [0,3]:
  p,c,t=load(i)
  print(i,len(p),p.min(0),p.max(0))
  for a,b in [(0,1565),(1565,2658),(2658,3356),(5431,len(p))]:
   if a<len(p):print(a,p[a:b].min(0),p[a:b].max(0),c[a:b].mean(0).astype(int))
