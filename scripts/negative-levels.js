/**
 * PF1 11.11 negative levels: explicit GM-adjudicated source ledger.
 * Native energyDrain owns all numeric penalties and HP changes.
 * No damage roll, custom damage type, automatic save, or resurrection.
 */
const NL_NS="pf1-automation-engine",NL_KEY="negativeLevelLedger";
const NL_NATIVE="system.attributes.energyDrain",NL_DAY=86400;
const NL_MODES=new Set(["permanent","expire","save-permanent","save-repeat"]);
const NL_ID=s=>typeof s==="string"&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(s);
const NL_TEXT=s=>typeof s==="string"&&s.trim().length>0&&s.length<=400;
const NL_INT=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000;
const NL_POS=n=>NL_INT(n)&&n>0;
const NL_DURATION=n=>Number.isSafeInteger(n)&&n>0&&n<=31536000;
const NL_TIME=n=>Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER;
const NL_DC=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000;
const nlArray=v=>Array.isArray(v)?v:typeof v?.values==="function"?[...v.values()]:null;
const nlClone=v=>JSON.parse(JSON.stringify(v));
const nlFail=reason=>({supported:false,reason});
const nlModule=()=>game.modules.get(NL_NS);
const nlLeader=()=>game.user?.isGM===true&&nlModule()?.api?.generic?.isLeader?.()===true;
const nlAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 nlModule()?.active===true&&!game.modules.get("pf1-automate-damage")?.active&&
 game.settings.get(NL_NS,"genericEnabled")===true&&game.settings.get(NL_NS,"automaticDamageDefenses")===true&&nlLeader();
function nlRequire(){
 if(!nlAvailable())throw Error("negative-levels-gm-or-engine-unavailable");
}
function nlNow(){
 const now=game.time?.worldTime;
 if(!NL_TIME(now))throw Error("negative-levels-clock-unavailable");
 return now;
}
function nlSnapshot(actor){
 if(actor?.documentName!=="Actor"||!NL_TEXT(actor.uuid)||!["character","npc"].includes(actor.type))
  throw Error("negative-levels-invalid-actor");
 const prepared=actor.system?.attributes;
 const native=actor.toObject?.()?.system?.attributes?.energyDrain;
 const hd=prepared?.hd?.total;
 if(!NL_INT(native)||prepared?.energyDrain!==native||!NL_POS(hd))
  throw Error("negative-levels-unverified-native-state");
 return {actorUuid:actor.uuid,total:native,hd,lethal:native>=hd,dead:actor.statuses?.has?.("dead")===true};
}
function nlTrait(trait){
 const standard=nlArray(trait?.standard),custom=nlArray(trait?.custom),total=nlArray(trait?.total);
 if(!standard||!custom||!total||[...standard,...custom,...total].some(v=>typeof v!=="string"))
  return null;
 const expected=new Set([...standard,...custom]);
 if(expected.size!==total.length||total.some(v=>!expected.has(v)))return null;
 return {standard,custom};
}
function nlImmunity(actor){
 const ci=nlTrait(actor.system?.traits?.ci),types=nlTrait(actor.system?.traits?.creatureTypes);
 if(ci?.standard.includes("energyDrain")||types?.standard.some(t=>t==="undead"||t==="construct"))
  return "immune";
 if(!ci||!types||!types.standard.length||ci.custom.length||types.custom.length)
  return "review";
 // Standard IDs originate in the prepared PF1 11.11 registries.
 return "not-explicitly-immune";
}
function nlEntryValid(e){
 return e&&NL_ID(e.id)&&NL_TEXT(e.source)&&NL_POS(e.initial)&&NL_INT(e.temporary)&&NL_INT(e.permanent)&&
 e.temporary+e.permanent<=e.initial&&NL_MODES.has(e.mode)&&
 (e.mode==="permanent"?e.temporary===0&&e.durationSeconds===null&&e.dc===null:
  NL_DURATION(e.durationSeconds)&&(e.mode==="expire"?e.dc===null:NL_DC(e.dc)))&&
 (e.temporary>0?NL_TIME(e.dueAt):e.dueAt===null);
}
function nlRecordValid(r){
 return r&&NL_TEXT(r.actorUuid)&&NL_INT(r.baseline)&&Array.isArray(r.entries)&&r.entries.length<=128&&
 r.entries.every(nlEntryValid)&&new Set(r.entries.map(e=>e.id)).size===r.entries.length&&
 Array.isArray(r.receipts)&&r.receipts.length<=512&&r.receipts.every(e=>e&&NL_ID(e.id)&&
 typeof e.fingerprint==="string"&&e.fingerprint.length<=20000)&&
 new Set(r.receipts.map(e=>e.id)).size===r.receipts.length&&NL_INT(nlTotal(r));
}
const nlTotal=r=>r.baseline+r.entries.reduce((n,e)=>n+e.temporary+e.permanent,0);
function nlRegistry(){
 const rows=game.settings.get(NL_NS,NL_KEY);
 if(!Array.isArray(rows)||rows.length>500||!rows.every(r=>nlRecordValid(r)&&
  (r.pending===null||(r.pending&&NL_INT(r.pending.before)&&NL_INT(r.pending.after)&&
   r.pending.before===nlTotal(r)&&nlRecordValid(r.pending.next)&&r.pending.next.pending===null&&
   r.pending.next.actorUuid===r.actorUuid&&r.pending.after===nlTotal(r.pending.next))))||
  new Set(rows.map(r=>r.actorUuid)).size!==rows.length)
  throw Error("negative-levels-invalid-ledger");
 return nlClone(rows);
}
const nlNew=s=>({actorUuid:s.actorUuid,baseline:s.total,entries:[],receipts:[],pending:null});
function nlState(rows,s){
 return rows.find(r=>r.actorUuid===s.actorUuid)??nlNew(s);
}
async function nlWrite(rows,record){
 nlRequire();
 const current=rows.findIndex(r=>r.actorUuid===record.actorUuid);
 if(current<0&&rows.length>=500)throw Error("negative-levels-ledger-limit");
 const next=rows.map(r=>r.actorUuid===record.actorUuid?record:r);
 if(current<0)next.push(record);
 await game.settings.set(NL_NS,NL_KEY,next);
 // Verify persisted receipt before allowing any Actor mutation.
 const saved=nlRegistry().find(r=>r.actorUuid===record.actorUuid);
 if(JSON.stringify(saved)!==JSON.stringify(record))throw Error("negative-levels-ledger-write-unconfirmed");
 return next;
}
async function nlActor(actor){
 const id=typeof actor==="string"?actor:actor?.uuid;
 if(!NL_TEXT(id))throw Error("negative-levels-invalid-actor");
 const resolved=await fromUuid(id);
 if(resolved?.uuid!==id)throw Error("negative-levels-actor-unavailable");
 nlSnapshot(resolved);
 return resolved;
}
function nlResult(s,r,extra={}){
 return {supported:true,...s,baseline:r.baseline,tracked:nlTotal(r)-r.baseline,
  synchronized:s.total===nlTotal(r)&&!r.pending,
  deathReview:s.lethal&&!s.dead,entries:nlClone(r.entries),pending:r.pending?nlClone(r.pending):null,...extra};
}
function nlInspect(actor){
 try{
  nlRequire();const s=nlSnapshot(actor),r=nlState(nlRegistry(),s),now=nlNow();
  return nlResult(s,r,{immunity:nlImmunity(actor),due:!r.pending&&s.total===nlTotal(r)?
   r.entries.filter(e=>e.temporary>0&&e.dueAt<=now).map(e=>({...e})):[]});
 }catch(e){return nlFail(e.message);}
}
let nlTail=Promise.resolve();
function nlQueue(fn){
 const run=nlTail.then(async()=>{try{nlRequire();return await fn();}catch(e){return nlFail(e.message??"negative-levels-failed");}});
 nlTail=run.catch(()=>{});return run;
}
function nlChecked(r,s){
 if(r.pending)throw Error("negative-levels-pending-review");
 if(nlTotal(r)!==s.total)throw Error("negative-levels-native-mismatch");
}
function nlReceipt(r,id,fingerprint){
 if(!NL_ID(id))throw Error("negative-levels-invalid-operation-id");
 const old=r.receipts.find(e=>e.id===id);
 if(old){if(old.fingerprint!==fingerprint)throw Error("negative-levels-operation-id-conflict");return true;}
 if(r.receipts.length>=512)throw Error("negative-levels-receipt-limit");
 return false;
}
async function nlCommit(rows,r,next,s){
 if(!nlRecordValid(next))throw Error("negative-levels-invalid-plan");
 const before=s.total,after=nlTotal(next);
 if(before===after){
  await nlWrite(rows,next);
  return nlResult(s,next);
 }
 // Write-ahead in a GM-writable world setting. Never retry an uncertain
 // Actor mutation. The exact Actor (including synthetic token Actor) is
 // resolved again after the receipt and after the native update.
 const pending={...r,pending:{before,after,next}};
 const savedRows=await nlWrite(rows,pending);
 try{
  nlRequire();
  const actor=await nlActor(s.actorUuid);
  if(nlSnapshot(actor).total!==before)throw Error("negative-levels-native-changed");
  await actor.update({[NL_NATIVE]:after});
  const actual=nlSnapshot(await nlActor(s.actorUuid));
  if(actual.total!==after)throw Error("negative-levels-native-write-unconfirmed");
  await nlWrite(savedRows,next);
  if(actual.lethal&&!actual.dead)ui.notifications?.warn?.("PF1AE: negative levels >= HD — GM death review required.");
  return nlResult(actual,next);
 }catch(e){
  console.warn("[PF1AE][NegativeLevels] Pending transaction requires GM review",s.actorUuid,e);
  return nlFail("negative-levels-pending-review");
 }
}
function nlApply(d={}){
 return nlQueue(async()=>{
  if(d.adjudicated!==true||!NL_ID(d.id)||d.id.length>94||!NL_TEXT(d.source)||!NL_POS(d.amount)||!NL_MODES.has(d.mode))
   throw Error("negative-levels-invalid-application");
  const mode=d.mode;
  const duration=mode==="permanent"?null:d.durationSeconds??(mode==="expire"?null:NL_DAY);
  const dc=mode.startsWith("save-")?d.dc:null;
  if((mode==="permanent"&&d.durationSeconds!=null)||(mode!=="permanent"&&!NL_DURATION(duration))||
   (mode.startsWith("save-")?!NL_DC(dc):d.dc!=null)||
   (d.ignoreImmunity!=null&&typeof d.ignoreImmunity!=="boolean"))
   throw Error("negative-levels-invalid-recovery");
  const a=await nlActor(d.actor),s=nlSnapshot(a),rows=nlRegistry(),r=nlState(rows,s);
  nlChecked(r,s);
  const fingerprint=JSON.stringify(["apply",d.id,d.source,d.amount,mode,duration,dc,d.ignoreImmunity===true]);
  const receipt="grant:"+d.id;
  if(nlReceipt(r,receipt,fingerprint))return nlResult(s,r,{duplicate:true});
  if(r.entries.some(e=>e.id===d.id)||r.entries.length>=128)throw Error("negative-levels-source-limit-or-conflict");
  const immunity=nlImmunity(a);
  if(immunity!=="not-explicitly-immune"&&d.ignoreImmunity!==true)
   return nlFail(immunity==="immune"?"negative-levels-immune":"negative-levels-immunity-review");
  const entry={id:d.id,source:d.source,initial:d.amount,temporary:mode==="permanent"?0:d.amount,
   permanent:mode==="permanent"?d.amount:0,mode,durationSeconds:duration,dc,
   dueAt:mode==="permanent"?null:nlNow()+duration};
  const next=nlClone(r);next.entries.push(entry);next.receipts.push({id:receipt,fingerprint});
  return nlCommit(rows,r,next,s);
 });
}
function nlChange(op,d={}){
 return nlQueue(async()=>{
  if(d.adjudicated!==true||!NL_ID(d.id)||!NL_ID(d.operationId)||d.operationId.startsWith("grant:"))
   throw Error("negative-levels-invalid-operation");
  const a=await nlActor(d.actor),s=nlSnapshot(a),rows=nlRegistry(),r=nlState(rows,s);
  nlChecked(r,s);
  const fingerprint=JSON.stringify([op,d.id,d.temporary??null,d.permanent??null,d.dueAt??null,d.results??null]);
  if(nlReceipt(r,d.operationId,fingerprint))return nlResult(s,r,{duplicate:true});
  const next=nlClone(r),entry=next.entries.find(e=>e.id===d.id);
  if(!entry)throw Error("negative-levels-unknown-source");
  if(op==="restore"){
   const t=d.temporary??0,p=d.permanent??0;
   if(!NL_INT(t)||!NL_INT(p)||t+p===0||t>entry.temporary||p>entry.permanent)
    throw Error("negative-levels-invalid-restoration");
   entry.temporary-=t;entry.permanent-=p;
  }else{
   const now=nlNow();
   if(entry.temporary===0||entry.dueAt!==d.dueAt||entry.dueAt>now)
    throw Error("negative-levels-not-due-or-stale");
   if(op==="expire"){
    if(entry.mode!=="expire")throw Error("negative-levels-invalid-recovery");
    entry.temporary=0;
   }else{
    if(!entry.mode.startsWith("save-")||!Array.isArray(d.results)||d.results.length!==entry.temporary||
      d.results.some(v=>typeof v!=="boolean"))throw Error("negative-levels-one-save-per-level-required");
    const failures=d.results.filter(v=>!v).length;
    if(entry.mode==="save-permanent"){entry.temporary=0;entry.permanent+=failures;}
    else{entry.temporary=failures;entry.dueAt=now+NL_DAY;}
   }
  }
  if(!entry.temporary)entry.dueAt=null;
  next.receipts.push({id:d.operationId,fingerprint});
  return nlCommit(rows,r,next,s);
 });
}
function nlReview(d={}){
 return nlQueue(async()=>{
  if(d.adjudicated!==true||!["commit","abort","rebase"].includes(d.decision))
   throw Error("negative-levels-invalid-review");
  const a=await nlActor(d.actor),s=nlSnapshot(a),rows=nlRegistry(),r=nlState(rows,s);
  let next;
  if(d.decision==="rebase"){
   if(r.pending)throw Error("negative-levels-pending-review");
   const tracked=nlTotal(r)-r.baseline;
   if(s.total<tracked)throw Error("negative-levels-native-below-tracked");
   next={...r,baseline:s.total-tracked};
  }else{
   if(!r.pending)throw Error("negative-levels-no-pending-review");
   if(d.decision==="commit"){
    if(s.total!==r.pending.after)throw Error("negative-levels-native-mismatch");
    next=r.pending.next;
   }else{
    if(s.total!==r.pending.before)throw Error("negative-levels-native-mismatch");
    next={...r,pending:null};
   }
  }
  await nlWrite(rows,next);
  return nlResult(s,next);
 });
}
Hooks.once("init",()=>{
 game.settings.register(NL_NS,NL_KEY,{scope:"world",config:false,type:Array,default:[]});
});
Hooks.once("ready",()=>{
 const mod=nlModule();if(!mod)return;mod.api??={};
 mod.api.negativeLevels=Object.freeze({
  isAvailable:nlAvailable,inspect:nlInspect,apply:nlApply,
  restore:d=>nlChange("restore",d),expire:d=>nlChange("expire",d),resolveSave:d=>nlChange("save",d),review:nlReview
 });
});
