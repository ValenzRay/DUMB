import * as T from './dist/three.js'
import fs from 'node:fs'
import {GLTFLoader} from './dist/loader.js'
import {anim,clips} from './dist/acting.js'
const g=(await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync('dist/rig.glb')).buffer,'')).scene,pose=anim(g)
const p=new T.Vector3(),m=g.children.filter(o=>o.isMesh),b=m[0].skeleton.bones
const seq=process.argv.slice(2)
const list=seq.length?seq:['0:.6,2.6,3.9,4.34,5.9,6.6','1:.97,1.22,1.57','3:1.6,2.3','4:1.92,3.5,4.35','10:2,4.8']
let count=0
for(const row of list){
 const [id,times]=row.split(':')
 for(const t of times.split(',')){
 pose(+id,+t,id==10?1:0)
 let low=9,out=[],j=0,claw=9
 for(let o of m){
 let pos=[]
 for(let k=0;k<o.geometry.attributes.position.count;k++){o.localToWorld(o.getVertexPosition(k,p));pos.push(p.toArray());low=Math.min(low,p.y);if(j===1)claw=Math.min(claw,p.y)}
 out.push(pos);j++
 }
 console.log(count,id,t,low.toFixed(2),claw.toFixed(2),b[12].getWorldPosition(p).toArray().map(x=>x.toFixed(2)).join())
 fs.writeFileSync('/tmp/x'+(count++)+'.json',JSON.stringify(out))
 }}
