import fs from 'node:fs'
import * as T from './dist/three.js'
import {GLTFLoader} from './dist/loader.js'
const dummy=new Proxy({},{get:()=>()=>dummy}),dom={}
function item(){return {setAttribute(){},style:{setProperty(){}},selectedIndex:0,classList:dummy,setPointerCapture(){},add(){},getContext(){return dummy},clientWidth:393,clientHeight:516,children:Array.from({length:3},()=>({setAttribute(){}})),querySelectorAll(){return this.children}}}
globalThis.document={querySelector:k=>dom[k]??=item(),createElement:item,addEventListener(){}}
globalThis.ResizeObserver=class{constructor(cb){globalThis.size=cb}observe(){}}
globalThis.Option=class{}
globalThis.devicePixelRatio=3
globalThis.requestAnimationFrame=fn=>globalThis.tick=fn
GLTFLoader.prototype.loadAsync=function(n){return this.parseAsync(new Uint8Array(fs.readFileSync('dist/'+n)).buffer,'')}
let test=false,low,off,edge,shaders=false
globalThis.Render=class{setSize(){}render(s,c){
 s.updateMatrixWorld();c.updateMatrixWorld()
 if(!Number.isFinite(c.position.x+c.position.y+c.position.z+c.top))throw Error('camera')
 const g=s.children[0]
 if(!shaders){
  const expand=shader=>shader.replace(/#include <(.*?)>/g,(m,k)=>T.ShaderChunk[k])
  let m=g.children[0].material
  fs.writeFileSync('/tmp/vshader',expand(m.vertexShader));fs.writeFileSync('/tmp/fshader',expand(m.fragmentShader))
  shaders=true
 }
 if(!test)return
 const p=new T.Vector3(),proj=new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
 let mn=10
 s.traverseVisible(o=>{if(!o.isMesh||(!o.isSkinnedMesh&&o.parent===s))return
 for(let k=0;k<o.geometry.attributes.position.count;k+=o.isSkinnedMesh?17:1){
 o.getVertexPosition(k,p).applyMatrix4(o.matrixWorld)
 if(!Number.isFinite(p.y))throw Error("invalid")
 mn=Math.min(mn,p.y) // raw positions before vertex shader floor constraint
 p.applyMatrix4(proj);off=Math.max(off,Math.abs(p.x))
 edge=Math.max(edge,Math.abs(p.y))
 }})
 low=Math.min(low,mn)
}}
fs.writeFileSync('dist/qa.mjs',fs.readFileSync('dist/viewer.js','utf8').replace('new T.WebGLRenderer','new Render').replace(/start\(\).catch.*/,'await start()'))
await import('./dist/qa.mjs');fs.unlinkSync('dist/qa.mjs')
for(const [w,h] of [[393,516],[520,330],[900,880]]){
 const $=document.querySelector; $('main').clientWidth=w;$('main').clientHeight=h;size()
 for(let i of [1,10]){
  $('#clip').value=i;$('#clip').onchange();tick(performance.now());$('#speed').onclick();$('#filter').onclick()
  low=off=edge=0;test=true
  for(let k=i===0?6:0;k<=100;k+=2){$('#time').value=k*10;$('#time').oninput()}
  test=false
  if(w===393||off>1||edge>1)console.log('viewport, clip, raw mesh minimum y, framing X/Y',w,i,[low,off,edge].map(x=>x.toFixed(2)).join(' '))
  for(let j=0;j<6;j++){$('#view').selectedIndex=j;$('#view').onchange()}
 }
}
