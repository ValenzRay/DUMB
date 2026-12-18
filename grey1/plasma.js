// Shared Classic 64 plasma texture. Instability ranges from 0 (Grey) to 1 (B1).
function psychicMass(t,instability=1){
 const n=48,rgba=new Uint8ClampedArray(n*n*4),{sin,cos,exp,sqrt}=Math
 const wobble=.12+.88*instability,k=t*(3+5*instability)
 const pulse=1+wobble*(.098*sin(k)+.041*sin(2.37*k))
 for(let j=0,h=0;j<n;j++)for(let i=0;i<n;i++,h+=4){
  let x=(i-23.5)/23.5,y=(j-23.5)/23.5
  const a=x+.075*wobble*sin(6*y+k*.91),b=y+.076*wobble*cos(5*x-k)
  const r=sqrt(a*a+b*b)/pulse
  const flow=sin(a*11+b*6+k)+cos(b*13-k*.79+a*4)
  const core=1/(1+exp((r-.335-.034*flow*wobble)*21))
  const veil=exp(-4.3*r*r)
  rgba[h]=114+85*veil+67*core
  rgba[h+1]=24+41*veil+179*core
  rgba[h+2]=251+4*core
  rgba[h+3]=255*Math.min(1,(1.74+.12*flow)*veil)*Math.max(0,Math.min(1,(1-x*x-y*y)*3))
 }
 return rgba
}
export {psychicMass}
