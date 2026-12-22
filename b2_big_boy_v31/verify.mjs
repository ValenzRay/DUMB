import * as T from './dist/three.js'
import fs from 'node:fs'
import {GLTFLoader} from './dist/loader.js'
import {anim,clips} from './dist/acting.js'
const g=(await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync('dist/rig.glb')).buffer,'')).scene,pose=anim(g)
const p=new T.Vector3(),m=g.children.filter(o=>o.isMesh),b=m[0].skeleton.bones
for(let id of [1,2,5,6,7,10]){
 let min=9,jump=0,rise=0,last=null,leg=0
 for(let f=0;f<=Math.ceil(clips[id][1]*60);f++){
  let t=f/60;pose(id,t,1)
  const pt=i=>b[i].getWorldPosition(new T.Vector3())
  const frame=[3,10,11,12,6,9,0].map(pt)
  if(last){
   jump=Math.max(jump,...frame.map((q,j)=>q.distanceTo(last[j])))
   if(t>3.41&&id===10)rise=Math.max(rise,frame[0].y-last[0].y,frame[6].y-last[6].y)
  }
  last=frame
  if(id!==10){
   for(let j=0;j<=10;j++){
    const q=b[1].worldToLocal(pt(11).lerp(pt(12),j/10))
    const dist=Math.hypot(q.x/.66,(q.y-.47)/.74,(q.z-.04)/.51)
    min=Math.min(min,dist)
   }
  }
 }
 console.log(id,'forearm scaled clearance',min.toFixed(2),'max step',jump.toFixed(3),'rise',rise.toFixed(4))
}
