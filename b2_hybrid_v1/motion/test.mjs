import * as T from './dist/three.js'
import fs from 'node:fs'
import {GLTFLoader} from './dist/loader.js'
import {controller} from './dist/locomotion.js'
const load=async n=>(await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync('dist/'+n+'.glb')).buffer,'')).scene
const g=await load('rig'),pose=controller(g),p=new T.Vector3()
for(let m of [0,1,2,4]){
 let low=1,high=-1,peak=0
 for(let j=0;j<32;j++){
 pose([4,1.69,1.04,4,7.6][m]*j/32,m)
 let o=g.children[0],a=o.geometry.attributes.position,min=99
 const dump=[1,8,16].includes(j)
 for(let k=0;k<a.count;k++)if(a.getY(k)<.33){o.getVertexPosition(k,p);min=Math.min(min,p.y)}
 low=Math.min(low,min);high=Math.max(high,min)
 if(dump){let r=[];g.children.filter(o=>o.isMesh).forEach(o=>{let pos=[];for(let k=0;k<o.geometry.attributes.position.count;k++)pos.push(o.getVertexPosition(k,p).toArray());r.push(pos)});fs.writeFileSync('/tmp/p'+m+'_'+j+'.json',JSON.stringify(r))}
 }
 console.log(m,low,high)
}
await load('frank')
