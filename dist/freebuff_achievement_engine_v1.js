/* FB-014 achievement engine v1 (D.U.M.B. achievements).
 *
 * Event-driven achievement registry. Definitions come from a registry file
 * (freebuff_achievement_registry_v1.js) or from register(def):
 *   id            stable unique id (lowercase, digits, hyphen)
 *   title         display title
 *   description   display description
 *   condition     function(event, ctx) -> true when the authoritative event
 *                 satisfies the unlock condition
 *   hidden        optional; locked hidden records never reveal title,
 *                 description or condition
 *   sublevels     optional [..] sublevel restriction
 *   difficulties  optional ['rookie'|'veteran'] restriction
 *   notify        notification eligibility (default true; false = report-only)
 *   progress      optional function(ctx) -> {current,target}
 *   category      optional grouping label
 *
 * Unlocked state and the pending notification queue live in the FB-014
 * progress store (separate from the checkpoint-scoped run statistics and from
 * the approved campaign save). Unlocks are idempotent and timestamped.
 */
(function(){
'use strict';
if(window.FreebuffAchievements&&window.FreebuffAchievements.version>=1)return;
var VERSION=1;
var ID_RE=/^[a-z0-9][a-z0-9-]{1,47}$/;
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function stampText(ms){
  try{return new Date(ms).toISOString().slice(0,16).replace('T',' ')+'Z';}catch(e){return '';}
}
function validateDef(def){
  if(!isObj(def))throw Error('achievement definition must be an object');
  if(typeof def.id!=='string'||!ID_RE.test(def.id))throw Error('achievement id is invalid: '+String(def.id));
  if(typeof def.title!=='string'||!def.title.trim())throw Error('achievement '+def.id+' needs a title');
  if(typeof def.description!=='string'||!def.description.trim())throw Error('achievement '+def.id+' needs a description');
  if(typeof def.condition!=='function')throw Error('achievement '+def.id+' needs an event condition');
  var sublevels=null,difficulties=null;
  if(def.sublevels!==undefined&&def.sublevels!==null){
    if(!Array.isArray(def.sublevels))throw Error('achievement '+def.id+' sublevels must be an array');
    sublevels=def.sublevels.filter(function(s){return typeof s==='string'&&s;});
  }
  if(def.difficulties!==undefined&&def.difficulties!==null){
    if(!Array.isArray(def.difficulties))throw Error('achievement '+def.id+' difficulties must be an array');
    difficulties=def.difficulties.filter(function(s){return s==='rookie'||s==='veteran';});
  }
  return {id:def.id,title:def.title.trim(),description:def.description.trim(),condition:def.condition,
    hidden:def.hidden===true,notify:def.notify!==false,sublevels:sublevels,difficulties:difficulties,
    progress:typeof def.progress==='function'?def.progress:null,
    category:typeof def.category==='string'?def.category:null,provisional:def.provisional===true};
}

function create(opts){
  opts=opts||{};
  var store=opts.store;
  if(!store)throw Error('FreebuffAchievements.create needs a stats store');
  var now=typeof opts.now==='function'?opts.now:function(){return Date.now();};
  var defs=[],byId={};

  function register(def){
    var d=validateDef(def);
    if(byId[d.id])throw Error('duplicate achievement id: '+d.id);
    defs.push(d);byId[d.id]=d;
    return d;
  }
  function registerMany(arr){
    var out=[];
    (Array.isArray(arr)?arr:[]).forEach(function(def){out.push(register(def));});
    return out;
  }
  function getDef(id){return byId[id]||null;}
  function list(){return defs.slice();}

  function unlockedMap(){
    var doc=store.get();
    return doc&&doc.achievements&&isObj(doc.achievements.unlocked)?doc.achievements.unlocked:{};
  }
  function isUnlocked(id){return !!unlockedMap()[id];}
  function unlockedCount(){return defs.filter(function(d){return isUnlocked(d.id);}).length;}

  function unlock(id,context){
    var def=byId[id];
    if(!def)return {ok:false,reason:'unknown-achievement'};
    context=isObj(context)?context:{};
    var rec=null,newly=false;
    store.update(function(doc){
      if(!isObj(doc.achievements)||!isObj(doc.achievements.unlocked))doc.achievements={unlocked:{}};
      var existing=doc.achievements.unlocked[id];
      if(existing){rec=existing;return;}
      rec={id:id,unlockedAt:now(),
        sublevel:typeof context.sublevel==='string'?context.sublevel:null,
        runId:typeof context.runId==='string'?context.runId:null,
        event:typeof context.event==='string'?context.event:null,
        difficulty:context.difficulty==='rookie'||context.difficulty==='veteran'?context.difficulty:null};
      doc.achievements.unlocked[id]=rec;
      newly=true;
      if(def.notify){
        if(!isObj(doc.notifications)||!Array.isArray(doc.notifications.pending))doc.notifications={pending:[]};
        doc.notifications.pending.push({id:'ntf-'+id+'-'+rec.unlockedAt,achievementId:id,title:def.title,at:rec.unlockedAt});
      }
    });
    return {ok:true,newly:newly,def:def,record:rec,queued:newly&&def.notify,notify:def.notify};
  }

  function eligible(def,event,ctx){
    var sub=event.sublevel||(ctx&&ctx.sublevel)||null;
    if(def.sublevels&&def.sublevels.length&&def.sublevels.indexOf(sub)<0)return false;
    var diff=event.difficulty||(ctx&&ctx.difficulty)||null;
    if(def.difficulties&&def.difficulties.length&&def.difficulties.indexOf(diff)<0)return false;
    try{return def.condition(event,ctx||{})===true;}catch(e){return false;}
  }
  function processEvent(event,ctx){
    var unlocked=[];
    if(!isObj(event)||typeof event.type!=='string')return unlocked;
    ctx=isObj(ctx)?ctx:{};
    defs.forEach(function(def){
      if(isUnlocked(def.id))return;
      if(!eligible(def,event,ctx))return;
      var r=unlock(def.id,{sublevel:event.sublevel||ctx.sublevel,runId:ctx.runId,event:event.type,difficulty:event.difficulty||ctx.difficulty});
      if(r.ok&&r.newly)unlocked.push({id:def.id,title:def.title,description:def.description,notify:def.notify,record:r.record});
    });
    return unlocked;
  }

  // Serializable view model for the Agent Interface ACHIEVEMENTS tab. Hidden
  // locked definitions are masked here so no caller can leak their details.
  function view(ctx){
    ctx=isObj(ctx)?ctx:{};
    var unlocked=unlockedMap();
    var itemsU=[],itemsL=[],unlockedCountN=0;
    defs.forEach(function(def,idx){
      var rec=unlocked[def.id];
      if(rec){
        unlockedCountN++;
        itemsU.push({id:def.id,title:def.title,description:def.description,state:'unlocked',
          unlockedAt:rec.unlockedAt,unlockedAtText:stampText(rec.unlockedAt),category:def.category,progress:null});
        return;
      }
      if(def.hidden){
        itemsL.push({id:'classified-'+(idx+1),title:'CLASSIFIED',description:'Record sealed pending discovery.',state:'classified',hidden:true,progress:null});
        return;
      }
      var prog=null;
      if(def.progress){
        try{
          var p=def.progress(ctx);
          if(p&&isFinite(Number(p.current))&&isFinite(Number(p.target))&&Number(p.target)>0){
            var cur=Math.max(0,Math.min(Number(p.target),Math.floor(Number(p.current))));
            var target=Math.floor(Number(p.target));
            prog={current:cur,target:target,text:cur+' / '+target};
          }
        }catch(e){prog=null;}
      }
      itemsL.push({id:def.id,title:def.title,description:def.description,state:'locked',category:def.category,progress:prog});
    });
    itemsU.sort(function(a,b){return (a.unlockedAt||0)-(b.unlockedAt||0);});
    var sections=[];
    if(itemsU.length)sections.push({key:'unlocked',title:'COMMENDATIONS RECORDED',items:itemsU});
    if(itemsL.length)sections.push({key:'pending',title:'RECORDS PENDING',items:itemsL});
    if(!sections.length)sections.push({key:'empty',title:'COMMENDATIONS',items:[]});
    return {total:defs.length,unlocked:unlockedCountN,sections:sections,
      registry:defs.map(function(d){return {id:d.id,hidden:d.hidden,notify:d.notify};})};
  }
  function status(){
    var unlocked=unlockedMap();
    return {version:VERSION,registrySize:defs.length,unlockedCount:unlockedCount(),
      unlockedIds:Object.keys(unlocked).sort(),ids:defs.map(function(d){return d.id;}),
      hiddenLocked:defs.filter(function(d){return d.hidden&&!unlocked[d.id];}).length};
  }

  return {version:VERSION,register:register,registerMany:registerMany,getDefinition:getDef,list:list,
    isUnlocked:isUnlocked,unlockedCount:unlockedCount,unlockedMap:unlockedMap,unlock:unlock,processEvent:processEvent,
    view:view,status:status};
}

window.FreebuffAchievements={version:VERSION,ID_RE:ID_RE,validateDef:validateDef,create:create,stampText:stampText};
})();
