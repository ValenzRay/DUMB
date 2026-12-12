// Read the exact three approved assets from the repository ZIP (stored, not compressed).
const DUMBMedia=(()=>{
 let loading=null;
 function load(){if(loading)return loading;loading=(async()=>{
 const res=await fetch('DUMB_Approved_Media.zip',{cache:'no-cache'});if(!res.ok)throw Error('Approved media package not found (HTTP '+res.status+')');
 const bytes=await res.arrayBuffer(),view=new DataView(bytes),files=new Map(),names=new Set(['opening.mp4','orientation.m4a','frank_mirror.m4a']);let pos=0;
 while(pos+30<=view.byteLength&&view.getUint32(pos,true)===0x04034b50){
 const flags=view.getUint16(pos+6,true),method=view.getUint16(pos+8,true),n=view.getUint32(pos+18,true),size=view.getUint32(pos+22,true),nl=view.getUint16(pos+26,true),xl=view.getUint16(pos+28,true);
 if(flags&9||method!==0||n!==size)throw Error('Unsupported media ZIP entry');
 const name=new TextDecoder().decode(new Uint8Array(bytes,pos+30,nl)),start=pos+30+nl+xl;
 if(start+n>view.byteLength)throw Error('Truncated media archive');
 if(names.has(name)){if(files.has(name))throw Error('Duplicate asset '+name);files.set(name,new Blob([bytes.slice(start,start+n)],{type:name.endsWith('.mp4')?'video/mp4':'audio/mp4'}));}
 pos=start+n;
 }
 if(files.size!==3)throw Error('Incomplete approved media package');
 return files;
 })().catch(e=>{loading=null;throw e});return loading}
 return {load};
})();