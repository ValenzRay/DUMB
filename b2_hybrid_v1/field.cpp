#include <cmath>
#include <algorithm>
using namespace std;
// grid stored z,y,x
extern "C" void stamp(float *f,int *n,double h,double*o,double*center,double *axes,double *r,double blend,double taper,double power,double cut){
 int mi[3],ma[3]; double mn=min(r[0],min(r[1],r[2]));
 for(int k=0;k<3;k++){
 double ext=blend+.025;for(int j=0;j<3;j++)ext+=abs(axes[j*3+k])*r[j]*(j!=1?1+abs(taper):1);
 mi[k]=max(0,int((center[k]-o[k]-ext)/h));ma[k]=min(n[k],int((center[k]-o[k]+ext)/h)+2);}
 for(int z=mi[2];z<ma[2];z++)for(int y=mi[1];y<ma[1];y++){
 double dy=y*h+o[1]-center[1],dz=z*h+o[2]-center[2],qw[3];
 for(int i=0;i<3;i++)qw[i]=dy*axes[i*3+1]+dz*axes[i*3+2];
 for(int x=mi[0];x<ma[0];x++){
 double dx=x*h+o[0]-center[0],u=(dx*axes[3]+qw[1])/r[1];if(abs(u)>1.45)continue;
 double w=1/max(.2,1+u*taper),a=(dx*axes[0]+qw[0])*w/r[0],b=(dx*axes[6]+qw[2])*w/r[2];
 double s=power==2?sqrt(a*a+b*b+u*u):pow(pow(abs(a),power)+pow(abs(b),power)+pow(abs(u),power),1/power);
 double d=(s-1)*mn;
 float &old=f[(z*n[1]+y)*n[0]+x];
 if(cut)d=-d;
 double l=max(0.,blend-abs(old-d));
 old=(cut?max(double(old),d):min(double(old),d))+(cut?1:-1)*l*l/(4*blend);
 }}}
extern "C" void render(int w,int h,float* pos,int* tri,float* rgb,int nf,unsigned char* im,float* depth,int* ids,int id){
for(int i=0;i<nf;i++,tri+=3){
 float *a=pos+3*tri[0],*b=pos+3*tri[1],*c=pos+3*tri[2];
 float det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(abs(det)<.0001)continue;
 for(int y=max(0,int(min({a[1],b[1],c[1]})));y<=min(h-1,int(max({a[1],b[1],c[1]})));y++)
 for(int x=max(0,int(min({a[0],b[0],c[0]})));x<=min(w-1,int(max({a[0],b[0],c[0]})));x++){
 float u=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/det,v=((y-a[1])*(b[0]-a[0])-(x-a[0])*(b[1]-a[1]))/det,t=1-u-v;
 if(min({u,v,t})<-.0001)continue;
 int p=y*w+x;float d=t*a[2]+u*b[2]+v*c[2];if(d<depth[p])continue;
 depth[p]=d;ids[p]=id;
 for(int k=0;k<3;k++)im[3*p+k]=min(255.f,max(0.f,t*rgb[3*tri[0]+k]+u*rgb[3*tri[1]+k]+v*rgb[3*tri[2]+k]));
 }}}
