import * as T from './dist/three.js'
import fs from 'node:fs'
import {GLTFLoader} from './dist/loader.js'
import {anim,clips} from './dist/acting.js'
const g=(await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync('dist/rig.glb')).buffer,'')).scene,pose=anim(g)
const p=new T.Vector3(),m=g.children.filter(o=>o.isMesh),b=m[0].skeleton.bones
let floor=[]
for(let i=0;i<=259;i++){
 pose(10,i*.02,1)
 let low=99
 for(let o of m)for(let k=0;k<o.geometry.attributes.position.count;k++){o.localToWorld(o.getVertexPosition(k,p));low=Math.min(low,p.y)}
 floor.push(+low.toFixed(4))
}
let f='dist/acting.js';fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/const floor=\[.*\]/,'const floor='+JSON.stringify(floor)))
