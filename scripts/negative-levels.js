/**
 * PF1 11.11 negative levels: explicit GM-adjudicated source ledger.
 * Native energyDrain owns all numeric penalties and HP changes.
 * Opt-in native recovery and death synchronization; no HP writes or resurrection.
 */
const NL_NS="pf1-automation-engine",NL_KEY="negativeLevelLedger";
const NL_NATIVE="system.attributes.energyDrain",NL_DAY=86400;
const NL_AUTO="automaticNegativeLevels",NL_MAX_AUTO_SAVES=20;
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
 new Set(r.receipts.map(e=>e.id)).size===r.receipts.length&&NL_INT(nlTotal(r))&&
 (r.autoSave==null||nlSaveClaimValid(r.autoSave,r))&&
 (r.deathClaim==null||(NL_INT(r.deathClaim.total)&&NL_POS(r.deathClaim.hd)&&r.deathClaim.total>=r.deathClaim.hd));
}
function nlSaveClaimValid(q,r){
 const e=r.entries.find(e=>e.id===q?.id);
 return !!e&&e.mode.startsWith("save-")&&NL_TIME(q.dueAt)&&q.dueAt===e.dueAt&&q.count===e.temporary&&
 NL_POS(q.count)&&q.count<=NL_MAX_AUTO_SAVES&&q.dc===e.dc&&NL_INT(q.total)&&q.total===nlTotal(r)&&
 NL_ID(q.operationId)&&q.operationId.startsWith("auto:")&&Array.isArray(q.rolls)&&q.rolls.length<=q.count&&
 q.rolls.every(x=>NL_TEXT(x.messageUuid)&&Number.isInteger(x.natural)&&x.natural>=1&&x.natural<=20&&
 Number.isFinite(x.total)&&x.success===(x.natural===20||(x.natural!==1&&x.total>=q.dc)))&&new Set(q.rolls.map(x=>x.messageUuid)).size===q.rolls.length;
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
  deathReview:s.lethal&&!s.dead,entries:nlClone(r.entries),pending:r.pending?nlClone(r.pending):null,
  autoSave:r.autoSave?nlClone(r.autoSave):null,deathClaim:r.deathClaim?nlClone(r.deathClaim):null,...extra};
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
  if(r.autoSave)throw Error("negative-levels-save-review");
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
  const result=await nlCommit(rows,r,next,s);nlSchedule();return result;
 });
}
function nlChange(op,d={}){
 return nlQueue(()=>{
  if(typeof d.operationId==="string"&&d.operationId.startsWith("auto:"))throw Error("negative-levels-reserved-operation-id");
  return nlChangeInternal(op,d);
 });
}
async function nlChangeInternal(op,d={}){
  if(d.adjudicated!==true||!NL_ID(d.id)||!NL_ID(d.operationId)||d.operationId.startsWith("grant:"))
   throw Error("negative-levels-invalid-operation");
  const a=await nlActor(d.actor),s=nlSnapshot(a),rows=nlRegistry(),r=nlState(rows,s);
  nlChecked(r,s);
  const fingerprint=JSON.stringify([op,d.id,d.temporary??null,d.permanent??null,d.dueAt??null,d.results??null]);
  if(nlReceipt(r,d.operationId,fingerprint))return nlResult(s,r,{duplicate:true});
  if(r.autoSave&&(op!=="save"||r.autoSave.id!==d.id||r.autoSave.dueAt!==d.dueAt))
   throw Error("negative-levels-save-review");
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
  if(op==="save")delete next.autoSave;
  next.receipts.push({id:d.operationId,fingerprint});
  return nlCommit(rows,r,next,s);
}
function nlReview(d={}){
 return nlQueue(async()=>{
  if(d.adjudicated!==true||!["commit","abort","rebase"].includes(d.decision))
   throw Error("negative-levels-invalid-review");
  const a=await nlActor(d.actor),s=nlSnapshot(a),rows=nlRegistry(),r=nlState(rows,s);
  if(d.expectedRecord!==undefined&&JSON.stringify(r)!==JSON.stringify(d.expectedRecord))throw Error("review-record-changed");
  let next;
  if(d.decision==="rebase"){
   if(r.pending)throw Error("negative-levels-pending-review");
   if(r.autoSave)throw Error("negative-levels-save-review");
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
// Automatic recovery is explicitly opt-in. All mutations share nlTail.
const nlAutoEnabled=()=>nlAvailable()&&game.settings.get(NL_NS,NL_AUTO)===true;
function nlAutoRequire(){nlRequire();if(!nlAutoEnabled())throw Error("negative-levels-automation-disabled");}
const nlAutoNotice=(a,e)=>{console.warn("[PF1AE][NegativeLevels] Automation requires GM review",a,e);
 ui.notifications?.warn?.("PF1AE: negative levels — GM review required ("+a+").");};
function nlAutoId(r){
 // Receipts persist, including failed saves and conversion with no HP change.
 // No dependency on wall time or random ID collisions.
 return "auto:"+r.receipts.length;
}
async function nlAutoDeath(actor,s,rows,r){
 if(!s.lethal){
  if(r.deathClaim){const next={...r};delete next.deathClaim;await nlWrite(rows,next);}
  return;
 }
 if(s.dead)return;
 if(r.deathClaim?.total===s.total&&r.deathClaim?.hd===s.hd)return;
 if(typeof actor.setCondition!=="function"||!globalThis.pf1?.registry?.conditions?.get?.("dead"))
  throw Error("negative-levels-native-death-unavailable");
 const next={...r,deathClaim:{total:s.total,hd:s.hd}};
 await nlWrite(rows,next);
 nlAutoRequire();
 const current=await nlActor(s.actorUuid),snap=nlSnapshot(current);
 if(snap.total!==s.total||snap.hd!==s.hd)throw Error("negative-levels-death-state-changed");
 if(!snap.dead)await current.setCondition("dead",{overlay:true});
 if(!nlSnapshot(await nlActor(s.actorUuid)).dead)throw Error("negative-levels-native-death-unconfirmed");
 await nlModule()?.api?.deathDefeated?.reconcileActor?.(current);
}
async function nlAutoSave(actor,s,rows,r,e){
 if(s.dead||s.lethal||e.temporary>NL_MAX_AUTO_SAVES||typeof actor.rollSavingThrow!=="function")
  throw Error("negative-levels-native-save-review");
 const q={id:e.id,dueAt:e.dueAt,count:e.temporary,dc:e.dc,total:s.total,operationId:nlAutoId(r),rolls:[]};
 if(nlReceipt(r,q.operationId,JSON.stringify(["auto-claim",e.id,e.dueAt])))throw Error("negative-levels-auto-receipt-conflict");
 let record={...r,autoSave:q};
 let saved=await nlWrite(rows,record);
 // A crash after any native roll (including before its result is persisted)
 // leaves the claim in place. Never silently reroll a claimed batch.
 for(let i=0;i<q.count;i++){
  nlAutoRequire();
  const current=await nlActor(s.actorUuid),snap=nlSnapshot(current);
  if(snap.total!==s.total||snap.hd!==s.hd||snap.dead||snap.lethal||nlNow()<q.dueAt)
   throw Error("negative-levels-save-state-changed");
  const message=await current.rollSavingThrow("fort",{skipDialog:true,dc:q.dc,rollMode:"gmroll"});
  const roll=message?.rolls?.[0],natural=roll?.natural,total=roll?.total;
  if(message?.documentName!=="ChatMessage"||!NL_TEXT(message.uuid)||message.system?.subject?.save!=="fort"||
   message.rolls.length!==1||roll.err||roll.warning||!Number.isInteger(natural)||natural<1||natural>20||!Number.isFinite(total)||roll.isStatic===true||
   q.rolls.some(x=>x.messageUuid===message.uuid))
   throw Error("negative-levels-native-save-unverified");
  q.rolls.push({messageUuid:message.uuid,natural,total,success:natural===20||(natural!==1&&total>=q.dc)});
  record={...r,autoSave:nlClone(q)};
  saved=await nlWrite(saved,record);
 }
 nlAutoRequire();
 const final=nlSnapshot(await nlActor(s.actorUuid));
 if(final.total!==s.total||final.hd!==s.hd||final.dead||final.lethal)throw Error("negative-levels-save-state-changed");
 return nlChangeInternal("save",{actor:s.actorUuid,id:e.id,operationId:q.operationId,dueAt:q.dueAt,
  results:q.rolls.map(x=>x.success),adjudicated:true});
}
async function nlAutoReconcile(){
 nlAutoRequire();
 const report=[];
 // Process only ledger actors, including exact synthetic Actor UUIDs.
 // No scan or mutation of unrelated Actors. Death before recovery.
 for(const id of nlRegistry().map(r=>r.actorUuid)){
  try{
   nlAutoRequire();
   let rows=nlRegistry(),r=rows.find(x=>x.actorUuid===id);
   if(r.pending||r.autoSave){report.push({actorUuid:id,review:true,reason:r.pending?"pending-write":"claimed-save"});continue;}
   const actor=await nlActor(id),s=nlSnapshot(actor);
   nlChecked(r,s);
   await nlAutoDeath(actor,s,rows,r);
   // One source at a time; reread the authoritative state before each.
   // Fixed expirations are processed before saving throws due at the same time.
   rows=nlRegistry();r=rows.find(x=>x.actorUuid===id);
   const due=r.entries.filter(e=>e.temporary>0&&e.dueAt<=nlNow())
    .sort((a,b)=>(a.mode==="expire"?0:1)-(b.mode==="expire"?0:1)||a.dueAt-b.dueAt||a.id.localeCompare(b.id));
   for(const planned of due){
    nlAutoRequire();rows=nlRegistry();r=rows.find(x=>x.actorUuid===id);
    const current=await nlActor(id),snap=nlSnapshot(current);
    nlChecked(r,snap);
    if(r.autoSave)break;
    const e=r.entries.find(x=>x.id===planned.id);
    if(!e?.temporary||e.dueAt!==planned.dueAt||e.dueAt>nlNow())continue;
    let result;
    if(e.mode==="expire"){
     result=await nlChangeInternal("expire",{actor:id,id:e.id,operationId:nlAutoId(r),dueAt:e.dueAt,adjudicated:true});
    }else{
     if(snap.dead||snap.lethal)continue;
     result=await nlAutoSave(current,snap,rows,r,e);
    }
    if(!result?.supported)throw Error(result?.reason??"negative-levels-recovery-unconfirmed");
    report.push({actorUuid:id,id:e.id,total:result.total});
   }
  }catch(error){report.push({actorUuid:id,review:true,reason:error.message});nlAutoNotice(id,error);}
 }
 return {supported:true,report};
}
let nlScheduled=false,nlDirty=false;
function nlSchedule(){
 if(!nlAutoEnabled())return;
 if(nlScheduled){nlDirty=true;return;}
 nlScheduled=true;
 void nlQueue(async()=>{
  do{nlDirty=false;if(!nlAutoEnabled())break;await nlAutoReconcile();}while(nlDirty&&nlAutoEnabled());
 }).finally(()=>{nlScheduled=false;if(nlDirty){nlDirty=false;nlSchedule();}});
}
Hooks.once("init",()=>{
 game.settings.register(NL_NS,NL_KEY,{scope:"world",config:false,type:Array,default:[]});
 game.settings.register(NL_NS,NL_AUTO,{scope:"world",config:true,type:Boolean,default:false,
  name:"PF1AE.Settings.AutomaticNegativeLevels.Name",hint:"PF1AE.Settings.AutomaticNegativeLevels.Hint",onChange:nlSchedule});
});
Hooks.once("ready",()=>{
 const mod=nlModule();if(!mod)return;mod.api??={};
 mod.api.negativeLevels=Object.freeze({
  isAvailable:nlAvailable,inspect:nlInspect,apply:nlApply,
  restore:d=>nlChange("restore",d),expire:d=>nlChange("expire",d),resolveSave:d=>nlChange("save",d),review:nlReview,
  reconcile:()=>nlQueue(nlAutoReconcile),automationEnabled:nlAutoEnabled
 });
 Hooks.on?.("updateWorldTime",nlSchedule);
 Hooks.on?.("canvasReady",nlSchedule);
 Hooks.on?.("updateUser",(_u,c)=>{if(Object.hasOwn(c??{},"active"))nlSchedule();});
 Hooks.on?.("updateActor",(_a,c)=>{if(c?.system?.attributes?.energyDrain!==undefined||c?.[NL_NATIVE]!==undefined||c?.system?.attributes?.hd!==undefined)nlSchedule();});
 for(const event of ["createItem","updateItem","deleteItem"])Hooks.on?.(event,item=>{if(item?.type==="class"&&item.actor)nlSchedule();});
 nlSchedule();
});
