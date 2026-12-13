/* D06.2E.1A — B2 reusable Classic 64 material and architectural module kit.
   Dimensions in meters. Deterministic RGBA textures, no network dependencies.
   Geometry descriptors are local-space axis-aligned boxes, not yet game-engine assets. */
const B2Kit=(()=>{
const clamp=(v,a=0,b=255)=>Math.max(a,Math.min(b,v));
const mod=(v,n)=>((v%n)+n)%n;
function hash(x,y,s){let a=Math.imul(x+173,374761393)^Math.imul(y+277,668265263)^Math.imul(s+33,1274126177);a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/4294967295}
function noise(x,y,n,seed,step){let k=n/step,X=x/step,Y=y/step,i=Math.floor(X),j=Math.floor(Y),u=X-i,v=Y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let h=(a,b)=>hash(mod(a,k),mod(b,k),seed);return (h(i,j)*(1-u)+h(i+1,j)*u)*(1-v)+(h(i,j+1)*(1-u)+h(i+1,j+1)*u)*v-.5}
const defs=[
['paint_ivory','Off-white painted concrete',[174,181,168],64,'paint'],
['paint_sage','Sage lower wall',[111,145,129],64,'paint'],
['paint_scuffed','Scuffed sage paint',[111,145,129],64,'scuff'],
['concrete','Raw structural concrete',[124,133,124],64,'concrete'],
['tile','Institutional floor tile',[132,145,135],128,'tile'],
['tile_worn','Worn floor tile',[124,137,128],128,'tilewear'],
['sealed_floor','Sealed utility concrete',[105,115,107],64,'concrete'],
['ceiling','Painted ceiling concrete',[137,148,139],64,'paint'],
['steel','Dark coated steel',[65,79,71],64,'steel'],
['steel_brushed','Brushed steel',[149,160,153],64,'brushed'],
['diamond','Industrial diamond plate',[91,104,96],64,'diamond'],
['kick','Dark kick trim',[53,67,59],64,'kick'],
['hazard','Muted hazard striping',[177,153,77],64,'hazard'],
['glass','Reinforced glass tint',[110,143,138],64,'glass'],
['vent','Vent grille',[83,98,89],64,'vent'],
['fluorescent','Fluorescent diffuser',[213,224,199],64,'light'],
['pipe','Utility pipe enamel',[101,119,111],64,'steel'],
['redpipe','Emergency service pipe',[133,72,62],64,'steel'],
['indicator_red','Lock indicator red',[184,57,48],32,'light'],
['indicator_green','Lock indicator green',[70,160,94],32,'light']
];
function makeTexture(d){const [id,label,base,n,kind]=d,rgba=new Uint8ClampedArray(n*n*4),seed=defs.indexOf(d)+11;
for(let y=0;y<n;y++)for(let x=0;x<n;x++){let fine=(hash(x,y,seed)-.5),large=noise(x,y,n,seed,16),mid=noise(x,y,n,seed+13,8),v=large*12+mid*7+fine*5,c=base.slice();
if(kind==='concrete')v=large*22+mid*12+fine*10;
if(kind==='scuff'){let scratch=noise(x,y,n,seed+5,8)+noise(x,y,n,seed+6,16);if(scratch>.42)v-=22; if(hash(Math.floor(x/8),y,seed+7)>.975)v-=14;}
if(kind==='tile'||kind==='tilewear'){let tx=x%32,ty=y%32;v=large*10+mid*5+fine*4+(hash(Math.floor(x/32),Math.floor(y/32),seed)-.5)*10;if(tx===0||ty===0)v-=37;else if(tx===1||ty===1)v+=9;else if(tx===31||ty===31)v-=9;if(kind==='tilewear'){v+=noise(x,y,n,seed+55,32)*19;if(large+mid>.48)v-=12;}}
if(kind==='steel')v=large*8+fine*5+(y%16===0?-3:0);
if(kind==='brushed')v=large*8+(hash(0,y,seed)-.5)*13+fine*5;
if(kind==='diamond'){let u=mod(x+y,16),w=mod(x-y,16);v=large*7+fine*5;if((u===2||u===3)&&w>3&&w<11)v+=24;if((u===4||u===5)&&w>3&&w<11)v-=19;}
if(kind==='kick')v=large*5+fine*5+(y%16===0?5:0);
if(kind==='hazard'){if(mod(x+y,32)<16)c=[48,54,48];v=large*10+fine*6;}
if(kind==='glass'){v=large*8+fine*3;let a=mod(x+y,32),b=mod(x-y,32);if(a===0||b===0)v-=17;}
if(kind==='vent'){v=(y%8<3?-42:y%8===3?18:0)+fine*5;if(x%32===0)v+=10;}
if(kind==='light')v=large*4+fine*3+(x%8===0?-11:0);
let p=(y*n+x)*4;for(let k=0;k<3;k++)rgba[p+k]=clamp(c[k]+v);rgba[p+3]=255;}
return {id,label,width:n,height:n,rgba,base,kind};}
const textures=Object.fromEntries(defs.map(d=>[d[0],makeTexture(d)]));
const box=(x,y,z,w,h,d,mat)=>({x,y,z,w,h,d,mat});
const modules=[];
function add(id,label,dim,parts,note){modules.push({id,label,dim,parts,note})}
const wall=(w=2.8,h=4.1)=>[box(0,.065,0,w,.13,.18,'kick'),box(0,.69,0,w,1.12,.18,'paint_sage'),box(0,(h+1.25)/2,0,w,h-1.25,.18,'paint_ivory')];
const floor=(w=2.8,d=2.8,mat='tile')=>box(0,-.07,0,w,.14,d,mat);
const frame=(w,h,d=.24)=>[box(-w/2-.07,h/2,0,.14,h,d,'steel'),box(w/2+.07,h/2,0,.14,h,d,'steel'),box(0,h+.07,0,w+.28,.14,d,'steel')];
function door(w,h,kind){let p=[...frame(w,h)];if(kind==='double'||kind==='cargo'){for(let s of [-1,1])p.push(box(s*w/4,h/2,0,w/2-.025,h-.03,.16,'steel'),box(s*.12,h*.48,.11,.065,.23,.07,'steel_brushed'));}else{p.push(box(0,h/2,0,w-.04,h-.03,.11,kind==='security'?'steel':'paint_sage'),box(w*.34,h*.46,.085,.12,.28,.05,'steel_brushed'));if(kind==='medical')p.push(box(0,h*.72,.065,.42,.58,.035,'glass'));}if(kind==='security'||kind==='cargo'){p.push(box(w/2+.30,1.45,.15,.17,.32,.10,'steel'),box(w/2+.30,1.52,.21,.07,.07,.025,'indicator_red'));}return p}
add('wall','Standard corridor wall',[2.8,4.1,.18],wall(),'Separate paint bands and kick trim; compatible with 4.1 m corridor height.');
add('wall_worn','Scuffed wall variant',[2.8,4.1,.18],wall().map(p=>p.mat==='paint_sage'?{...p,mat:'paint_scuffed'}:p),'Localized scuff variation, not blanket decay.');
add('window','Observation wall',[2.8,4.1,.24],[box(0,.065,0,2.8,.13,.18,'kick'),box(0,.69,0,2.8,1.12,.18,'paint_sage'),box(0,3.18,0,2.8,1.84,.18,'paint_ivory'),box(-1.15,1.755,0,.5,1.01,.18,'paint_ivory'),box(1.15,1.755,0,.5,1.01,.18,'paint_ivory'),box(0,1.75,0,1.8,1.0,.09,'glass'),box(0,1.24,0,1.9,.10,.25,'steel'),box(0,2.26,0,1.9,.10,.25,'steel'),box(-.95,1.75,0,.10,1.12,.25,'steel'),box(.95,1.75,0,.10,1.12,.25,'steel')],'Steel-framed observation glazing; glass is an opaque preview tint.');
add('door_standard','Standard institutional door',[1.28,2.55,.24],door(1,2.48,'standard'),'Single painted door and hardware.');
add('door_medical','Windowed medical door',[1.48,2.55,.24],door(1.2,2.48,'medical'),'Glazed observation insert and steel frame.');
add('door_security','Reinforced security door',[1.68,2.85,.24],door(1.4,2.78,'security'),'Heavy steel and access indicator.');
add('door_double','Double patient-transfer door',[2.48,2.85,.24],door(2.2,2.78,'double'),'Wide opening for beds and gurneys.');
add('door_cargo','Industrial cargo door',[4.48,4.5,.35],[...door(4.2,4.43,'cargo'),box(0,.20,.11,4.15,.28,.04,'hazard')],'Oversized loading access; final platform door dimensions remain provisional.');
add('floor','Institutional floor module',[2.8,.14,2.8],[floor()],'Four-by-four tile texture, modular repeat.');
add('floor_utility','Utility floor module',[2.8,.14,2.8],[floor(2.8,2.8,'sealed_floor'),box(0,.01,1.1,2.8,.025,.28,'hazard')],'Sealed concrete with optional threshold marking.');
add('ceiling','Exposed ceiling assembly',[2.8,.85,2.8],[box(0,.78,0,2.8,.16,2.8,'ceiling'),box(0,.57,0,2.8,.24,.22,'steel'),box(-.65,.40,0,.52,.30,2.8,'steel_brushed'),box(.59,.36,0,.13,.13,2.8,'redpipe'),box(.88,.36,0,.11,.11,2.8,'pipe'),box(0,.06,0,.22,.12,1.35,'fluorescent'),box(0,.18,0,.12,.14,.12,'steel')],'Beam, rectangular duct, service lines and suspended fluorescent.');
add('vent','Wall vent and utility panel',[1.2,1.15,.22],[box(0,.575,0,1.2,1.15,.15,'steel'),box(0,.73,.09,.97,.61,.035,'vent'),box(0,.19,.10,.94,.20,.04,'steel_brushed')],'Service ventilation and access panel.');
add('corner','Corridor corner',[2.8,4.1,2.8],[...wall().map(p=>({...p,z:-1.31})),...wall().map(p=>({...p,x:-1.31,z:0,w:.18,d:2.8})),floor()],'Two perpendicular wall modules and floor.');
add('corridor','Main corridor sample',[2.8,4.1,5.6],[floor(2.8,5.6),...wall(5.6).flatMap(p=>[-1.49,1.49].map(x=>({...p,x,z:0,w:.18,d:5.6}))),box(0,4.15,0,2.8,.10,5.6,'ceiling'),...[-1.4,1.4].flatMap(z=>[box(0,3.91,z,2.8,.25,.20,'steel'),box(-.70,3.65,z,.45,.28,2.8,'steel_brushed'),box(.76,3.60,z,.13,.13,2.8,'redpipe'),box(0,3.52,z,.22,.10,1.30,'fluorescent')])],'Assembled geometry sample; roof and front wall hidden in cutaway viewer.');
return {textures,modules};
})();