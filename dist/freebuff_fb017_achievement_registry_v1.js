/* FB-017 level-specific achievement registry v1 (D.U.M.B.).
 *
 * Central definitions for the FB-017 level achievements. Pure data + pure
 * unlock-condition functions: no tracking, no storage, no DOM. B3-B9 register
 * their own level blocks with FreebuffFB017Registry.registerLevel(def) and
 * need no change to the FB-017 tracker, page module, adapters or renderer.
 *
 * Level block:
 *   id            'B1' | 'B2' | ... (campaign sublevel id)
 *   title         display name used by the dossier ("RECEPTION / ADMINISTRATION")
 *   columns       two arrays of four achievement ids: [leftColumn, rightColumn]
 *                 (the dossier prints column 1 top-to-bottom, then column 2)
 *   inventory     the exact qualifying content of the level (terminals,
 *                 documents, rooms, hostile patients). Evaluation functions
 *                 read these lists, so one inventory drives every rule.
 *   achievements  definitions; every definition includes the approved
 *                 FreebuffAchievements fields (id, title, description,
 *                 condition, notify, sublevels, category) plus:
 *                   evaluation  'completion' -> evaluated when the level is
 *                               completed; 'immediate' -> also checked when
 *                               its gameplay trigger fires (and again, as a
 *                               safe net, at completion)
 *                   evaluate    function(run, ctx) for 'completion'
 *                   check       function(run, trigger, ctx, api) for 'immediate'
 *                 `condition` is always false: the FB-014 event engine never
 *                 unlocks an FB-017 achievement; the FB-017 tracker does, from
 *                 authoritative gameplay events and its own run state.
 *
 * Thresholds: SPEED below is the complete configuration. Change a threshold
 * with FreebuffFB017Registry.configure({B1:{thresholdMs:...}}) (or
 * {B1:{fastestVerifiedMs:...}}); the achievement framework is not touched.
 */
(function(){
'use strict';
if(window.FreebuffFB017Registry&&window.FreebuffFB017Registry.version>=1)return;
var VERSION=1;

function noEvent(){return false;}
function hasAll(list,needed){
  if(!Array.isArray(list)||!Array.isArray(needed))return false;
  for(var i=0;i<needed.length;i++){if(list.indexOf(needed[i])<0)return false;}
  return true;
}
function ids(list){return (list||[]).map(function(x){return x.id;});}

// ---- speedrun thresholds (configurable; see header) -----------------------
// B1 margin 30 s (owner-approved rule), B2 margin 60 s (rule provisional
// pending owner approval). A fastestVerifiedMs set by the benchmark record
// produces ceil((fastest + margin) / 1000) * 1000 ms.
// B1 benchmark record (FB-017 section 5, real gameplay runs, see
// FB-017_LEVEL_ACHIEVEMENTS.md): 76362 ms, 76102 ms, 75792 ms.
// Fastest verified legitimate completion = 75792 ms (75.792 s).
// Threshold = ceil((75792 + 30000) / 1000) * 1000 = 106000 ms (106 s).
// The 150 s provisional value is kept only as a fallback if the measured
// value is cleared; the computed threshold above is the active rule.
var SPEED={
  B1:{marginMs:30000,fastestVerifiedMs:75792,thresholdMs:null,provisionalMs:150000,provisionalLabel:'provisional 150 s',
      rule:'fastest verified legitimate completion + 30 s, rounded up to the next whole second'},
  B2:{marginMs:60000,fastestVerifiedMs:null,thresholdMs:null,provisionalMs:null,provisionalLabel:'pending benchmark',
      rule:'fastest verified legitimate completion + 60 s, rounded up to the next whole second (margin provisional pending owner approval)'}
};
function thresholdInfo(level){
  var c=SPEED[level];if(!c)return {thresholdMs:null,source:'no-level-config',fastestVerifiedMs:null,marginMs:null,rule:''};
  if(typeof c.thresholdMs==='number'&&isFinite(c.thresholdMs)&&c.thresholdMs>0)return {thresholdMs:c.thresholdMs,source:'configured',fastestVerifiedMs:c.fastestVerifiedMs,marginMs:c.marginMs,rule:c.rule};
  if(typeof c.fastestVerifiedMs==='number'&&isFinite(c.fastestVerifiedMs)&&c.fastestVerifiedMs>0)return {thresholdMs:Math.ceil((c.fastestVerifiedMs+c.marginMs)/1000)*1000,source:'measured',fastestVerifiedMs:c.fastestVerifiedMs,marginMs:c.marginMs,rule:c.rule};
  if(typeof c.provisionalMs==='number'&&isFinite(c.provisionalMs)&&c.provisionalMs>0)return {thresholdMs:c.provisionalMs,source:'provisional',fastestVerifiedMs:null,marginMs:c.marginMs,rule:c.rule};
  return {thresholdMs:null,source:'unavailable',fastestVerifiedMs:null,marginMs:c.marginMs,rule:c.rule};
}

// ---- orientation video (B1-06) ---------------------------------------------
// The approved tape buffer is 95.04 s and loops. Its unique timeline is split
// into 381 slices of 250 ms; 95% of 381 = 362 slices (94.75 s of unique
// playback). Slices are stored as a 48-byte hex bitmap in the run state.
var TV={durationMs:95040,slices:381,sliceMs:250,requiredFraction:0.95,requiredSlices:Math.ceil(381*0.95),bytes:48};

// ---- exact content inventories --------------------------------------------
var B1_TERMINALS=[
  {id:'b1.terminal.admin',title:'ADMINISTRATIVE OFFICES',room:'B1-110'},
  {id:'b1.terminal.research',title:'RESEARCH ADMINISTRATION',room:'B1-120'},
  {id:'b1.terminal.security',title:'SECURITY OFFICE',room:'B1-200'}
];
var B1_DOCUMENTS=[
  {id:'b1.doc.arrival',key:'doc_arrival',title:'ARRIVAL NOTICE',room:'B1-101'},
  {id:'b1.doc.visitors',key:'doc_visitors',title:'VISITOR RECORD',room:'B1-120'},
  {id:'b1.doc.subject',key:'doc_subject',title:'SUBJECT FILE',room:'B1-120'},
  {id:'b1.doc.security',key:'doc_security',title:'SECURITY ORDER',room:'B1-200'},
  {id:'b1.doc.maintenance',key:'doc_maintenance',title:'MAINTENANCE LOG',room:'B1-170'},
  {id:'b1.doc.archive',key:'doc_archive',title:'ARCHIVE INDEX',room:'B1-150'},
  {id:'b1.doc.conference',key:'doc_conference',title:'CONFERENCE NOTES',room:'B1-130'}
];
var B1_ROOMS=[
  {id:'B1-100',title:'Arrival Lobby'},
  {id:'B1-101',title:'Reception'},
  {id:'B1-102',title:'Waiting Area'},
  {id:'B1-110',title:'Administrative Offices'},
  {id:'B1-120',title:'Research Administration'},
  {id:'B1-130',title:'Conference Room A'},
  {id:'B1-140',title:'Break Room'},
  {id:'B1-150',title:'Records / Archives'},
  {id:'B1-160',title:'Supply / Storage'},
  {id:'B1-170',title:'Maintenance'},
  {id:'B1-180',title:'Facilities / Operations'},
  {id:'B1-190',title:'Restrooms'},
  {id:'B1-200',title:'Security Office'},
  {id:'B1-210',title:'B2 Access'}
];
var B1_NPCS=[
  {id:'maintenance',title:'File Clerk',room:'B1-170'},
  {id:'research',title:'Research Assistant',room:'B1-130'},
  {id:'security',title:'Injured Security Officer',room:'B1-200'}
];
var B2_TERMINALS=[
  {id:'b2.terminal.security-operations',index:0,title:'SECURITY OPERATIONS',room:'Checkpoint'},
  {id:'b2.terminal.medical-intake',index:1,title:'MEDICAL INTAKE',room:'Medical Intake'},
  {id:'b2.terminal.departmental-correspondence',index:2,title:'DEPARTMENTAL CORRESPONDENCE',room:'Triage'},
  {id:'b2.terminal.subject-records',index:3,title:'SUBJECT RECORDS',room:'Triage'},
  {id:'b2.terminal.clinical-review',index:4,title:'CLINICAL REVIEW',room:'Triage'},
  {id:'b2.terminal.restricted-research',index:5,title:'RESTRICTED RESEARCH',room:'Research chamber'}
];
var B2_DOCUMENTS=[
  {id:'b2.doc.C01'},{id:'b2.doc.C02'},{id:'b2.doc.C03'},{id:'b2.doc.C04'},{id:'b2.doc.C05'},
  {id:'b2.doc.C06'},{id:'b2.doc.C07'},{id:'b2.doc.C08'},
  {id:'b2.doc.M01'},{id:'b2.doc.M02'},{id:'b2.doc.M03'},{id:'b2.doc.M04'},{id:'b2.doc.M05'},
  {id:'b2.doc.R01'},{id:'b2.doc.R02'},{id:'b2.doc.R03'},{id:'b2.doc.R04'},
  {id:'b2.doc.N01'},{id:'b2.doc.N02'},{id:'b2.doc.N03'}
];
// The chamber opens after both interlocks. IDs correspond to fixed spawn slots.
var B2_HOSTILES=Array.from({length:9},function(_,i){
  return {id:'b2-patient-0'+(i+1),label:'PATIENT '+(i+1),type:'hostile-patient'};
}).concat([{id:'b2-hybrid',label:'MUSCULAR HYBRID',type:'boss'}]);


// ---- B1 definitions --------------------------------------------------------
var B1_DEFS=[
  {id:'fb017-b1-anti-social',title:'ANTI-SOCIAL',level:'B1',code:'B1-01',evaluation:'completion',
    description:'Complete B1 without speaking to any of the three friendly NPCs.',
    evaluate:function(run){return run.npcs.length===0;}},
  {id:'fb017-b1-people-person',title:'PEOPLE PERSON',level:'B1',code:'B1-02',evaluation:'completion',
    description:'Speak to the File Clerk, the Research Assistant and the Injured Security Officer in one B1 playthrough.',
    evaluate:function(run){return hasAll(run.npcs,ids(B1_NPCS));}},
  {id:'fb017-b1-paper-trail',title:'PAPER TRAIL',level:'B1',code:'B1-03',evaluation:'completion',
    description:'Read every accessible terminal in B1.',
    evaluate:function(run){return hasAll(run.terminals,ids(B1_TERMINALS));}},
  {id:'fb017-b1-speed-runner',title:'SPEED RUNNER',level:'B1',code:'B1-04',evaluation:'completion',
    description:'Complete B1 within the measured speedrunning threshold.',
    evaluate:function(run,ctx){return !!(run.timerStarted&&run.timerStopped&&ctx&&ctx.thresholdMs>0&&run.elapsedMs>0&&run.elapsedMs<=ctx.thresholdMs);}},
  {id:'fb017-b1-not-a-scratch',title:'NOT A SCRATCH',level:'B1',code:'B1-05',evaluation:'completion',
    description:'Complete B1 without sustaining any actual damage.',
    evaluate:function(run){return run.damaged!==true;}},
  {id:'fb017-b1-employee-orientation',title:'EMPLOYEE ORIENTATION',level:'B1',code:'B1-06',evaluation:'immediate',
    description:'Watch at least 95% of the unique timeline of the orientation video under qualifying viewing conditions.',
    check:function(run,trigger,ctx,api){var c=api.tvCoverage(run);return c.covered>=c.required;}},
  {id:'fb017-b1-youre-so-vain',title:'YOU\u2019RE SO VAIN',level:'B1',code:'B1-07',evaluation:'immediate',
    description:'Interact with the restroom mirror and trigger Frank\u2019s mirror voice line.',
    check:function(run){return run.mirror===true;}},
  {id:'fb017-b1-leave-no-stone-unturned',title:'LEAVE NO STONE UNTURNED',level:'B1',code:'B1-08',evaluation:'completion',
    description:'Read every terminal, discover every document and enter every accessible room in one B1 playthrough.',
    evaluate:function(run){return hasAll(run.terminals,ids(B1_TERMINALS))&&hasAll(run.documents,ids(B1_DOCUMENTS))&&hasAll(run.rooms,ids(B1_ROOMS));}}
];

// ---- B2 definitions --------------------------------------------------------
var B2_DEFS=[
  {id:'fb017-b2-my-hero',title:'MY HERO!',level:'B2',code:'B2-01',evaluation:'completion',
    description:'Free the restrained female patient and complete her rescue sequence.',
    evaluate:function(run){return run.rescue.freed===true&&run.rescue.completed===true;}},
  {id:'fb017-b2-suspicious',title:'SUSPICIOUS',level:'B2',code:'B2-02',evaluation:'completion',
    description:'Complete B2 without freeing the restrained female patient.',
    evaluate:function(run){return run.rescue.freed!==true;}},
  {id:'fb017-b2-against-all-odds',title:'AGAINST ALL ODDS',level:'B2',code:'B2-03',evaluation:'immediate',
    description:'Defeat the B2 cargo elevator boss without sustaining damage during the encounter.',
    check:function(run,trigger){return run.boss.started===true&&run.boss.defeated===true&&run.boss.damaged!==true;}},
  {id:'fb017-b2-housekeeping',title:'HOUSEKEEPING',level:'B2',code:'B2-04',evaluation:'completion',
    description:'Eliminate every hostile patient in B2, including the boss.',
    evaluate:function(run){return hasAll(run.hostileDefeated,ids(B2_HOSTILES));}},
  {id:'fb017-b2-old-school',title:'OLD SCHOOL',level:'B2',code:'B2-05',evaluation:'immediate',
    description:'Defeat a hostile patient using only Frank\u2019s unarmed attacks.',
    check:function(run,trigger){
      if(trigger&&trigger.kind==='defeat'){var e=run.enemies[trigger.enemyId];return !!(e&&e.unarmed===true&&e.other!==true);}
      for(var id in run.enemies){if(!Object.prototype.hasOwnProperty.call(run.enemies,id))continue;var r=run.enemies[id];if(r&&r.defeated===true&&r.unarmed===true&&r.other!==true)return true;}
      return false;}},
  {id:'fb017-b2-medical-records',title:'MEDICAL RECORDS',level:'B2',code:'B2-06',evaluation:'completion',
    description:'Read every accessible terminal and discover every accessible document in B2.',
    evaluate:function(run){return hasAll(run.terminals,ids(B2_TERMINALS))&&hasAll(run.documents,ids(B2_DOCUMENTS));}},
  {id:'fb017-b2-code-blue',title:'CODE BLUE',level:'B2',code:'B2-07',evaluation:'completion',
    description:'Complete B2 without using a health kit.',
    evaluate:function(run){return run.kitUsed!==true;}},
  {id:'fb017-b2-discharged',title:'DISCHARGED',level:'B2',code:'B2-08',evaluation:'completion',
    description:'Complete B2 within the measured speedrunning threshold.',
    evaluate:function(run,ctx){return !!(run.timerStarted&&run.timerStopped&&ctx&&ctx.thresholdMs>0&&run.elapsedMs>0&&run.elapsedMs<=ctx.thresholdMs);}}
];

// ---- registry --------------------------------------------------------------
var levels={},byId={},order=[];

function registerLevel(def){
  if(!def||typeof def!=='object')throw Error('FB-017: level definition must be an object');
  if(typeof def.id!=='string'||!/^[A-Z][A-Z0-9]{1,4}$/.test(def.id))throw Error('FB-017: invalid level id '+String(def.id));
  if(levels[def.id])throw Error('FB-017: duplicate level '+def.id);
  var cols=Array.isArray(def.columns)&&def.columns.length===2&&Array.isArray(def.columns[0])&&Array.isArray(def.columns[1])?def.columns:null;
  if(!cols||cols[0].length!==4||cols[1].length!==4)throw Error('FB-017: level '+def.id+' needs two columns of four achievement ids');
  var list=[],seen={};
  (def.achievements||[]).forEach(function(a){
    if(!a||typeof a.id!=='string'||seen[a.id]||byId[a.id])throw Error('FB-017: duplicate or missing achievement id '+String(a&&a.id));
    if(typeof a.title!=='string'||!a.title)throw Error('FB-017: achievement '+a.id+' needs a title');
    if(typeof a.description!=='string'||!a.description)throw Error('FB-017: achievement '+a.id+' needs a description');
    if(a.evaluation!=='completion'&&a.evaluation!=='immediate')throw Error('FB-017: achievement '+a.id+' needs an evaluation mode');
    if(a.evaluation==='completion'&&typeof a.evaluate!=='function')throw Error('FB-017: achievement '+a.id+' needs an evaluate function');
    if(a.evaluation==='immediate'&&typeof a.check!=='function')throw Error('FB-017: achievement '+a.id+' needs a check function');
    seen[a.id]=true;
    var ext=Object.assign({},a,{level:def.id,notify:false,hidden:false,condition:noEvent,sublevels:[def.id],category:def.id,provisional:a.provisional===true});
    list.push(ext);
  });
  cols[0].concat(cols[1]).forEach(function(id){
    if(!seen[id])throw Error('FB-017: column entry '+id+' is not an achievement of level '+def.id);
  });
  // Validation is complete: commit the level only now, so a rejected block
  // never leaves partial achievement ids or level state behind.
  list.forEach(function(ext){byId[ext.id]=ext;});
  var slot={};cols[0].forEach(function(id,i){slot[id]={column:0,row:i};});cols[1].forEach(function(id,i){slot[id]={column:1,row:i};});
  var inv=def.inventory||{};
  levels[def.id]={id:def.id,title:String(def.title||def.id).toUpperCase(),columns:[cols[0].slice(),cols[1].slice()],
    achievements:list,slot:slot,inventory:inv,hostiles:Array.isArray(inv.hostiles)?inv.hostiles.map(function(h){return h.id;}):[]};
  order.push(def.id);
  return levels[def.id];
}
function level(id){return levels[id]||null;}
function definition(id){return byId[id]||null;}
function levelsList(){return order.map(function(id){return levels[id];});}
function layout(id){
  var L=levels[id];if(!L)return [];
  var out=[];
  for(var c=0;c<2;c++)for(var r=0;r<4;r++){
    var a=byId[L.columns[c][r]];
    out.push({id:a.id,code:a.code,title:a.title,column:c,row:r});
  }
  return out;
}
function configure(patch){
  if(!patch||typeof patch!=='object')return false;
  Object.keys(patch).forEach(function(lv){
    if(!SPEED[lv]||!patch[lv]||typeof patch[lv]!=='object')return;
    ['thresholdMs','fastestVerifiedMs','marginMs','provisionalMs'].forEach(function(k){
      if(Object.prototype.hasOwnProperty.call(patch[lv],k)){
        var v=patch[lv][k];
        if(v===null||(typeof v==='number'&&isFinite(v)&&v>0))SPEED[lv][k]=v;
      }
    });
  });
  return true;
}

registerLevel({id:'B1',title:'Reception / Administration',columns:[
    ['fb017-b1-anti-social','fb017-b1-people-person','fb017-b1-paper-trail','fb017-b1-speed-runner'],
    ['fb017-b1-not-a-scratch','fb017-b1-employee-orientation','fb017-b1-youre-so-vain','fb017-b1-leave-no-stone-unturned']
  ],
  inventory:{terminals:B1_TERMINALS,documents:B1_DOCUMENTS,rooms:B1_ROOMS,npcs:B1_NPCS,hostiles:[]},
  achievements:B1_DEFS});
registerLevel({id:'B2',title:'Medical Intake / Triage',columns:[
    ['fb017-b2-my-hero','fb017-b2-suspicious','fb017-b2-against-all-odds','fb017-b2-housekeeping'],
    ['fb017-b2-old-school','fb017-b2-medical-records','fb017-b2-code-blue','fb017-b2-discharged']
  ],
  inventory:{terminals:B2_TERMINALS,documents:B2_DOCUMENTS,rooms:[],npcs:[],hostiles:B2_HOSTILES},
  achievements:B2_DEFS});

window.FreebuffFB017Registry={
  version:VERSION,fb:'FB-017',ID_PREFIX:'fb017-',
  TV:TV,SPEED:SPEED,
  registerLevel:registerLevel,level:level,levels:levelsList,definition:definition,layout:layout,
  thresholdInfo:thresholdInfo,configure:configure,
  hasLevel:function(id){return !!levels[id];}
};
})();
