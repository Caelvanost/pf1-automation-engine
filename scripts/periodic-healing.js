/**
 * PF1 11.11 periodic healing. Native HP writes only, via ActorPF.applyDamage.
 * GM-approved exact Actor/trait profile; no parsing monster text, no resurrection.
 * Optional typed suppression for verified GM damage-card applications.
 */
const PH_NS="pf1-automation-engine",PH_ENABLE="automaticPeriodicHealing",PH_PROFILES="periodicHealingProfiles",PH_RECEIPTS="periodicHealingReceipts";
const phMod=()=>game.modules.get(PH_NS);
const phLeader=()=>game.user?.isGM===true&&phMod()?.api?.generic?.isLeader?.()===true;
const phAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 phMod()?.active===true&&game.settings.get(PH_NS,"genericEnabled")===true&&
 !game.modules.get("pf1-automate-damage")?.active&&!game.modules.get("pf1-improved-conditions")?.active&&phLeader();
const phEnabled=()=>phAvailable()&&game.settings.get(PH_NS,PH_ENABLE)===true;
const phFail=reason=>({supported:false,reason});
const phText=x=>typeof x==="string"&&x.length>0&&x.length<=400;
const phInt=x=>Number.isSafeInteger(x);
const phRate=x=>phInt(x)&&x>0&&x<=1000;
const phClone=x=>JSON.parse(JSON.stringify(x));
const phPolicy=new Set(["review","nonlethal-first","lethal-first"]);
const phModes=new Set(["fastHealing","regeneration"]);
let phTail=Promise.resolve();
const PH_OWNED=new Map(),PH_UNCERTAIN=new Set(),PH_PRE_HP=new WeakMap();
function phQueue(fn){
 const run=phTail.then(async()=>{try{if(!phAvailable())throw Error("periodic-healing-unavailable");return await fn();}
 catch(e){return phFail(e.message??"periodic-healing-failed");}});
 phTail=run.catch(()=>{});return run;
}
function phTraits(actor){
 const t=actor?.system?.traits;
 if(typeof t?.regen!=="string"||typeof t?.fastHealing!=="string")throw Error("periodic-healing-unverified-traits");
 return {regen:t.regen,fastHealing:t.fastHealing};
}
function phSnapshot(actor){
 if(actor?.documentName!=="Actor"||!phText(actor.uuid)||!["character","npc"].includes(actor.type))
  throw Error("periodic-healing-invalid-actor");
 const rules=game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules;
 if(!rules||rules.useWoundsAndVigor!==false)throw Error("periodic-healing-variant-health");
 const h=actor.system?.attributes?.hp, t=actor.system?.traits, con=actor.system?.abilities?.con;
 if(![h?.value,h?.max,h?.nonlethal,h?.temp].every(phInt)||h.max<=0||h.value>h.max||h.nonlethal<0||h.temp<0)
  throw Error("periodic-healing-invalid-hp");
 const nonliving=t?.undead===true||t?.construct===true;
 if(!nonliving&&t?.living!==true)throw Error("periodic-healing-unknown-creature");
 if(!nonliving&&(!phInt(con?.total)||!phInt(con?.damage??0)))throw Error("periodic-healing-invalid-con");
 if(typeof actor.statuses?.has!=="function")throw Error("periodic-healing-unverified-status");
 return {actorUuid:actor.uuid,hp:h.value,max:h.max,nonlethal:h.nonlethal,temp:h.temp,con:nonliving?null:con.total,
  conDamage:nonliving?null:(con.damage??0),nonliving,dead:actor.statuses.has("dead")||actor.statuses.has("pf1_dead"),
  traits:phTraits(actor)};
}
const phTypeId=x=>typeof x==="string"&&x.length>0&&x.length<=100&&x===x.trim();
function phTypesValid(x){return Array.isArray(x)&&x.length<=32&&x.every(phTypeId)&&new Set(x).size===x.length;}
function phWindowValid(w){return w&&phText(w.combatId)&&phText(w.combatantId)&&phInt(w.round)&&w.round>=1&&Array.isArray(w.order)&&w.order.length<=500&&w.order.every(phText)&&new Set(w.order).size===w.order.length&&w.order.includes(w.combatantId);}
function phProfileValid(p){
 return p&&phText(p.actorUuid)&&phModes.has(p.mode)&&phRate(p.rate)&&phPolicy.has(p.nonlethalPolicy)&&
 typeof p.traits?.regen==="string"&&typeof p.traits?.fastHealing==="string"&&
 typeof p.paused==="boolean"&&typeof p.suppressed==="boolean"&&
 (p.mode==="regeneration"||!p.suppressed)&&
 (p.suppressTypes===undefined||p.mode==="regeneration"&&phTypesValid(p.suppressTypes))&&
 (p.integrateHealth===undefined||typeof p.integrateHealth==="boolean"&&(!p.integrateHealth||p.mode==="regeneration"&&Array.isArray(p.suppressTypes)))&&
 (p.window==null||p.mode==="regeneration"&&phWindowValid(p.window))&&
 (p.damageReview===undefined||typeof p.damageReview==="boolean")&&
 (p.bleedDoesNotSuppress===undefined||typeof p.bleedDoesNotSuppress==="boolean"&&p.mode==="regeneration"&&Array.isArray(p.suppressTypes))&&
 (p.mode==="regeneration"?p.traits.regen.trim():p.traits.fastHealing.trim());
}
function phProfiles(){
 const rows=game.settings.get(PH_NS,PH_PROFILES);
 if(!Array.isArray(rows)||rows.length>500||!rows.every(phProfileValid)||
 new Set(rows.map(p=>p.actorUuid)).size!==rows.length)throw Error("periodic-healing-invalid-profiles");
 return phClone(rows);
}
function phReceipts(){
 const rows=game.settings.get(PH_NS,PH_RECEIPTS);
 if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>!r||!phText(r.key)||!phText(r.actorUuid)||
 !["pending","applied","skipped","review"].includes(r.state))||new Set(rows.map(r=>r.key)).size!==rows.length)
  throw Error("periodic-healing-invalid-receipts");
 return phClone(rows);
}
async function phSave(setting,rows){
 if(!phAvailable())throw Error("periodic-healing-unavailable");
 await game.settings.set(PH_NS,setting,rows);
 const saved=setting===PH_PROFILES?phProfiles():phReceipts();
 if(JSON.stringify(saved)!==JSON.stringify(rows))throw Error("periodic-healing-write-unconfirmed");
}
async function phActor(value){
 const id=typeof value==="string"?value:value?.uuid;
 if(!phText(id))throw Error("periodic-healing-invalid-actor");
 const a=await fromUuid(id);
 if(a?.uuid!==id||a.documentName!=="Actor")throw Error("periodic-healing-actor-unavailable");
 return a;
}
function phConfigure(d={}){
 return phQueue(async()=>{
  if(d.adjudicated!==true||!phModes.has(d.mode)||!phRate(d.rate)||!phPolicy.has(d.nonlethalPolicy??"review"))
   throw Error("periodic-healing-invalid-profile");
  const a=await phActor(d.actor),s=phSnapshot(a),rows=phProfiles(),old=rows.find(p=>p.actorUuid===a.uuid);
  if(d.mode==="regeneration"&&(s.nonliving||s.con<=0))throw Error("periodic-healing-regeneration-no-con");
  if(d.mode==="fastHealing"&&s.traits.regen.trim())throw Error("periodic-healing-multiple-modes-review");
  const p={actorUuid:a.uuid,mode:d.mode,rate:d.rate,nonlethalPolicy:d.nonlethalPolicy??"review",
   traits:s.traits,paused:old?.paused??false,suppressed:d.mode==="regeneration"&&(old?.suppressed??false)};
  if(d.suppressTypes!==undefined||d.integrateHealth!==undefined){
   if(d.mode!=="regeneration"||!phTypesValid(d.suppressTypes??old?.suppressTypes??[])||
    d.integrateHealth!==undefined&&typeof d.integrateHealth!=="boolean")throw Error("periodic-healing-invalid-suppression-types");
   p.suppressTypes=[...(d.suppressTypes??old?.suppressTypes??[])];
   p.integrateHealth=d.integrateHealth??old?.integrateHealth??false;
  }else if(d.mode==="regeneration"&&old?.suppressTypes!==undefined){
   p.suppressTypes=[...old.suppressTypes];p.integrateHealth=old.integrateHealth??false;
  }
  if(d.bleedDoesNotSuppress!==undefined||d.mode==="regeneration"&&old?.bleedDoesNotSuppress!==undefined){
   if(d.mode!=="regeneration"||!Array.isArray(p.suppressTypes)||
    d.bleedDoesNotSuppress!==undefined&&typeof d.bleedDoesNotSuppress!=="boolean")throw Error("periodic-healing-invalid-bleed-policy");
   p.bleedDoesNotSuppress=d.bleedDoesNotSuppress??old.bleedDoesNotSuppress;
  }
  if(d.mode==="regeneration"&&old?.window)p.window=old.window;
  if(old?.damageReview||PH_UNCERTAIN.has(a.uuid))p.damageReview=true;
  if(!phProfileValid(p))throw Error("periodic-healing-missing-native-trait");
  const next=rows.filter(x=>x.actorUuid!==a.uuid);next.push(p);await phSave(PH_PROFILES,next);return {supported:true,profile:p};
 });
}
function phState(d={},field){
 return phQueue(async()=>{
  if(d.adjudicated!==true||typeof d.value!=="boolean")throw Error("periodic-healing-invalid-state");
  const a=await phActor(d.actor),rows=phProfiles(),p=rows.find(x=>x.actorUuid===a.uuid);
  if(!p||field==="suppressed"&&p.mode!=="regeneration")throw Error("periodic-healing-no-profile");
  p[field]=d.value;
  if(field==="suppressed"){delete p.window;delete p.damageReview;}
  await phSave(PH_PROFILES,rows);
  if(field==="suppressed"){PH_UNCERTAIN.delete(a.uuid);phHealthReconcile(a);}
  return {supported:true,profile:p};
 });
}
function phPendingBleed(id){
 try{return (phMod()?.api?.bleed?.receipts?.()??[]).some(r=>r.actorUuid===id&&r.status==="pending");}
 catch(_){return true;}
}
function phPlan(s,p){
 if(!p)return {supported:true,skip:"unconfigured"};
 if(JSON.stringify(s.traits)!==JSON.stringify(p.traits))return phFail("periodic-healing-traits-changed");
 if(p.damageReview||PH_UNCERTAIN.has(s.actorUuid)||Array.isArray(p.suppressTypes)&&phPendingBleed(s.actorUuid))return phFail("periodic-healing-damage-review");
 if(p.paused||p.suppressed||p.window||s.dead)return {supported:true,skip:p.paused?"paused":p.suppressed||p.window?"suppressed":"dead"};
 if(p.mode==="regeneration"&&(s.nonliving||s.con<=0||s.conDamage>=s.con))return phFail("periodic-healing-regeneration-no-con");
 if(p.mode==="fastHealing"&&((s.nonliving&&s.hp<=0)||(!s.nonliving&&(s.con<=0||s.conDamage>=s.con||s.hp<=-s.con))))
  return {supported:true,skip:"death-threshold"};
 const missing=s.max-s.hp,nl=s.nonlethal;
 if(nl>0&&p.nonlethalPolicy==="review")return phFail("periodic-healing-nonlethal-review");
 let lethal=0,nonlethal=0;
 if(p.nonlethalPolicy==="nonlethal-first"){nonlethal=Math.min(nl,p.rate);lethal=Math.min(missing,p.rate-nonlethal);}
 else{lethal=Math.min(missing,p.rate);nonlethal=Math.min(nl,p.rate-lethal);}
 return {supported:true,lethal,nonlethal,rate:p.rate};
}
function phRegenerationState(a){
 try{
  if(!phEnabled())return "review";
  const s=phSnapshot(a),p=phProfiles().find(x=>x.actorUuid===a.uuid);
  if(p?.mode!=="regeneration"||p.integrateHealth!==true||p.paused||p.damageReview||PH_UNCERTAIN.has(a.uuid)||
   JSON.stringify(s.traits)!==JSON.stringify(p.traits)||s.nonliving||s.con<=0||s.conDamage>=s.con||phPendingBleed(a.uuid))return "review";
  return p.suppressed||p.window?"suppressed":"active";
 }catch(_){return "review";}
}
function phHandlesDamage(a){
 try{return phEnabled()&&phProfiles().some(p=>p.actorUuid===a?.uuid&&p.mode==="regeneration"&&Array.isArray(p.suppressTypes));}
 catch(_){return false;}
}
const phActorsInCombat=(combat,id)=>(combat?.turns??[]).filter(c=>(c.token?.actor??c.actor)?.uuid===id);
function phNextWindow(combat,actor){
 if(!combat?.started||!phInt(combat.round)||combat.round<1||!phInt(combat.turn)||combat.turn<0||
  !Array.isArray(combat.turns)||!combat.turns[combat.turn]||!phText(combat.id))throw Error("periodic-healing-combat-review");
 const matches=phActorsInCombat(combat,actor.uuid);
 if(matches.length!==1||!phText(matches[0].id))throw Error("periodic-healing-combat-review");
 const index=combat.turns.indexOf(matches[0]);
 const order=combat.turns.map(c=>c.id);
 const w={combatId:combat.id,combatantId:matches[0].id,round:combat.round+(index>combat.turn?0:1),order};
 if(!phWindowValid(w))throw Error("periodic-healing-combat-review");
 return w;
}
function phWindowElapsed(combat,w){
 if(!combat?.started||combat.id!==w.combatId||!phInt(combat.round)||!phInt(combat.turn)||combat.turn<0||
 !Array.isArray(combat.turns)||!combat.turns[combat.turn])return false;
 const index=combat.turns.findIndex(c=>c.id===w.combatantId);
 return index>=0&&(combat.round>w.round||combat.round===w.round&&combat.turn>index);
}
async function phExpireWindows(combat){
 const rows=phProfiles();let changed=false;
 for(const p of rows)if(p.window&&!p.damageReview&&!PH_UNCERTAIN.has(p.actorUuid)&&p.window.combatId===combat?.id){
  if(!combat.started||!Array.isArray(combat.turns)||JSON.stringify(combat.turns.map(c=>c.id))!==JSON.stringify(p.window.order)){p.damageReview=true;changed=true;continue;}
  if(!phWindowElapsed(combat,p.window))continue;
  // Never silently restore the protection if the suppressed actor is
  // already at the normal death threshold but death was not adjudicated.
  try{const a=await phActor(p.actorUuid),s=phSnapshot(a);if(!s.dead&&s.hp<=-s.con)p.damageReview=true;}
  catch(_){p.damageReview=true;}
  if(!p.damageReview)delete p.window;
  changed=true;
 }
 if(changed){await phSave(PH_PROFILES,rows);for(const p of rows)if(p.mode==="regeneration")try{phHealthReconcile(await phActor(p.actorUuid));}catch(_){}}
}
function phHealthReconcile(actor){
 // Do not await from inside a turn queue: the health service may itself
 // be joining the periodic healing turn receipt.
 const api=phMod()?.api?.healthConditions;
 if(api?.isAvailable?.()&&typeof api.reconcile==="function")void Promise.resolve().then(()=>api.reconcile(actor)).catch(e=>console.warn("[PF1AE][PeriodicHealing] Health review",e));
}
function phResource(s){return [s.hp,s.nonlethal,s.temp,s.max];}
function phExpected(s,amount,asNonlethal){
 const nld=asNonlethal?Math.min(s.max-s.nonlethal,amount):0;
 if(nld<0)throw Error("periodic-healing-native-nonlethal-review");
 const remaining=amount-nld,absorbed=Math.min(s.temp,remaining);
 return {...s,hp:s.hp-(remaining-absorbed),nonlethal:s.nonlethal+nld,temp:s.temp-absorbed};
}
async function phNative(actor,s,expected,value,options){
 if(PH_OWNED.has(actor.uuid))throw Error("periodic-healing-native-busy");
 PH_OWNED.set(actor.uuid,phResource(expected));
 try{
  const result=await actor.applyDamage(value,options);
  if(!result||result.uuid!==actor.uuid)throw Error("periodic-healing-native-result-unverified");
  const actual=phSnapshot(await phActor(actor.uuid));
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error("periodic-healing-native-result-unverified");
  return actual;
 }finally{PH_OWNED.delete(actor.uuid);}
}
function phDamageCard(d={}){
 const run=phQueue(async()=>{
  if(!phEnabled()||d.adjudicated!==true)throw Error("periodic-healing-confirmation-required");
  const actor=await phActor(d.actor),s=phSnapshot(actor),rows=phProfiles(),p=rows.find(x=>x.actorUuid===actor.uuid);
  if(!phHandlesDamage(actor)||p.paused||p.damageReview||PH_UNCERTAIN.has(actor.uuid)||PH_OWNED.has(actor.uuid)||phPendingBleed(actor.uuid)||
   JSON.stringify(s.traits)!==JSON.stringify(p.traits))throw Error("periodic-healing-damage-review");
  if(s.dead)throw Error("periodic-healing-dead-review");
  const api=phMod()?.api?.damageResolution;
  const plan=api?.previewCard?.({actor,message:d.message,index:d.index,critical:d.critical??false,ratio:d.ratio??1});
  if(!plan?.supported||plan.targetKind!=="creature"||!Array.isArray(plan.components))throw Error(plan?.reason??"periodic-healing-damage-plan-unverified");
  const combat=d.combat??game.combat;
  // A positive neutralizing row is necessary, but allocation of temporary
  // HP, shared reductions or nonlethal overflow may remain ambiguous.
  const channels=plan.mixed?[{...plan.channels.lethal,asNonlethal:false},{...plan.channels.nonlethal,asNonlethal:true}]:[plan];
  if(!channels.every(ch=>phInt(ch.total)&&ch.total>=0&&Array.isArray(ch.components)&&
   ch.components.every(r=>phInt(r.final)&&r.final>=0&&Array.isArray(r.types)&&r.types.every(phTypeId))&&
   ch.components.reduce((n,r)=>n+r.final,0)===ch.total))throw Error("periodic-healing-damage-plan-unverified");
  const matches=r=>r.types.some(t=>p.suppressTypes.includes(t));
  let suppress=false,uncertain=false,expected=s;
  for(const ch of channels){
   if(!ch.total)continue;
   const next=phExpected(expected,ch.total,ch.asNonlethal===true);
   const shared=r=>(r.damageReduction??0)+(r.hardnessReduction??0);
   const possible=ch.components.filter(matches).reduce((n,r)=>n+r.final+shared(r),0);
   const bypass=Math.max(0,possible-ch.components.reduce((n,r)=>n+shared(r),0));
   if(possible>0){
    const realLoss=expected.hp-next.hp,absorbed=expected.temp-next.temp,nonlethal=next.nonlethal-expected.nonlethal;
    // A matched component is proven to reach real HP only when it exceeds
    // all absorption/nonlethal allocation, regardless of component order.
    if(realLoss>0&&bypass>absorbed+nonlethal)suppress=true;
    else if(realLoss>0||absorbed>0||nonlethal>0)uncertain=true;
   }
   expected=next;
  }
  let window=suppress?phNextWindow(combat,actor):null;
  if(window&&p.window){
   if(window.combatId!==p.window.combatId||window.combatantId!==p.window.combatantId||JSON.stringify(window.order)!==JSON.stringify(p.window.order))throw Error("periodic-healing-combat-review");
   if(p.window.round>window.round)window=p.window;
  }
  if(!channels.some(ch=>ch.total>0))return {supported:true,plan,suppressed:false,zero:true};
  // Durable review marker BEFORE the native update; health refuses to
  // classify the actor during this transaction. Never replay on failure.
  p.damageReview=true;await phSave(PH_PROFILES,rows);
  try{
   let current=s;
   for(const ch of channels){
    if(!ch.total)continue;
    if(!phEnabled()||PH_UNCERTAIN.has(actor.uuid)||
     JSON.stringify(phSnapshot(await phActor(actor.uuid)))!==JSON.stringify(current))throw Error("periodic-healing-damage-state-changed");
    const next=phExpected(current,ch.total,ch.asNonlethal===true);
    current=await phNative(actor,current,next,ch.total,{asNonlethal:ch.asNonlethal===true,interactive:false,ratio:1,reduction:0});
   }
   if(PH_UNCERTAIN.has(actor.uuid))throw Error("periodic-healing-damage-state-changed");
   if(window)p.window=window;
   // An additional ambiguous neutralizing part cannot invalidate a
   // positive proof from another part of the same application.
   if(!uncertain||suppress)delete p.damageReview;
   await phSave(PH_PROFILES,rows);
   phHealthReconcile(actor);
   return {supported:true,plan,before:s,after:current,suppressed:!!window,review:!!p.damageReview};
  }catch(e){console.warn("[PF1AE][PeriodicHealing] Damage needs GM review",e);return phFail("periodic-healing-damage-review");}
 });
 // Dispatch once after the healing queue releases; a follow-up action may
 // itself request another operation. Never roll back or replay damage if
 // a downstream subscriber fails.
 return run.then(async result=>{
  if(result.supported&&result.before&&result.after&&phLeader()){
   const report=phMod()?.api?.attackOutcomes?._reportControlledDamage;
   if(typeof report==="function"){
    try{result.attackOutcome=await report({message:d.message,index:d.index,actorUuid:result.after.actorUuid,before:result.before,after:result.after});}
    catch(e){result.attackOutcome={processed:false,reason:"controlled-damage-notification-failed"};console.warn("[PF1AE][PeriodicHealing] Attack outcome requires review",e);}
   }
  }
  return result;
 });
}
function phHPChanged(changes){
 return ["value","offset","nonlethal","temp","max"].some(k=>changes?.system?.attributes?.hp?.[k]!==undefined||changes?.["system.attributes.hp."+k]!==undefined);
}
function phPreHP(actor,changes,options,userId){
 if(!phHandlesDamage(actor)||!phHPChanged(changes)||userId!==game.user.id||!options||typeof options!=="object")return;
 try{
  let entries=PH_PRE_HP.get(options);if(!entries){entries=new Map();PH_PRE_HP.set(options,entries);}
  if(entries.has(actor.uuid)){entries.set(actor.uuid,null);return;}
  entries.set(actor.uuid,{snapshot:phSnapshot(actor),at:Date.now()});
 }catch(_){}
}
function phPureHealing(actor,options,userId){
 if(userId!==game.user.id||!options||typeof options!=="object"||PH_OWNED.has(actor.uuid))return false;
 const entries=PH_PRE_HP.get(options),entry=entries?.get(actor.uuid);
 entries?.delete(actor.uuid);
 if(!entry||Date.now()-entry.at>5000)return false;
 const before=entry.snapshot,after=phSnapshot(actor);
 return !before.dead&&!after.dead&&after.hp>=before.hp&&after.nonlethal<=before.nonlethal&&
  (after.hp>before.hp||after.nonlethal<before.nonlethal)&&
  JSON.stringify({...before,hp:after.hp,nonlethal:after.nonlethal})===JSON.stringify(after);
}
function phMarkReview(id){
 PH_UNCERTAIN.add(id);
 return phQueue(async()=>{
  const rows=phProfiles(),p=rows.find(x=>x.actorUuid===id);
  if(p){p.damageReview=true;await phSave(PH_PROFILES,rows);try{phHealthReconcile(await phActor(id));}catch(_){}}
  return {supported:true};
 }).then(r=>{if(!r.supported)console.warn("[PF1AE][PeriodicHealing] Damage review could not be persisted",r);return r;});
}
function phObserveHP(actor,changes,options,userId){
 if(!phHandlesDamage(actor))return;
 if(!phHPChanged(changes))return;
 const expected=PH_OWNED.get(actor.uuid);
 try{if(expected&&userId===game.user.id&&JSON.stringify(phResource(phSnapshot(actor)))===JSON.stringify(expected))return;}catch(_){}
 // No provenance is carried by PF1 11.11's final Actor.update. An
 // outside write is never silently interpreted as a typed hit.
 try{if(phPureHealing(actor,options,userId))return;}catch(_){}
 void phMarkReview(actor.uuid);
}
// The Bleed service already owns a durable pending turn receipt. Do not
// enqueue on phTail: the periodic-healing turn may be awaiting that service.
async function phApplyBleed({actor,amount,key}={}){
 if(!phHandlesDamage(actor))return {handled:false};
 const p=phProfiles().find(x=>x.actorUuid===actor.uuid);
 if(p?.bleedDoesNotSuppress!==true)return {handled:false};
 const receipt=phMod()?.api?.bleed?.receipts?.().find(r=>r.key===key&&r.actorUuid===actor.uuid&&r.status==="pending");
 if(!receipt||!phInt(amount)||amount<=0||PH_OWNED.has(actor.uuid))throw Error("periodic-healing-bleed-review");
 if(p.damageReview||PH_UNCERTAIN.has(actor.uuid))return {handled:false};
 const s=phSnapshot(actor);
 if(s.dead||JSON.stringify(s.traits)!==JSON.stringify(p.traits))return {handled:false};
 try{
  const expected=phExpected(s,amount,false);
  await phNative(actor,s,expected,amount,{interactive:false,ratio:1,reduction:0});
  if(PH_UNCERTAIN.has(actor.uuid))throw Error("periodic-healing-bleed-review");
  return {handled:true};
 }catch(e){void phMarkReview(actor.uuid);throw e;}
}
function phInterrupt(combat,force=false){
 if(!phEnabled())return;
 try{
  const ids=phProfiles().filter(p=>p.window?.combatId===combat?.id&&!p.damageReview&&
   (force||!combat.started||!Array.isArray(combat.turns)||JSON.stringify(combat.turns.map(c=>c.id))!==JSON.stringify(p.window.order))).map(p=>p.actorUuid);
  for(const id of ids)void phMarkReview(id);
 }catch(e){console.warn("[PF1AE][PeriodicHealing] Combat interruption review failed",e);}
}
function phAuthorityReview(){
 if(!phEnabled())return;
 try{for(const p of phProfiles())if(p.window&&!p.damageReview)void phMarkReview(p.actorUuid);}
 catch(e){console.warn("[PF1AE][PeriodicHealing] Authority review failed",e);}
}
function phInspect(a){
 try{if(!phAvailable())throw Error("periodic-healing-unavailable");
  const s=phSnapshot(a),p=phProfiles().find(x=>x.actorUuid===a.uuid);
  return {...phPlan(s,p),snapshot:s,profile:p??null};
 }catch(e){return phFail(e.message);}
}
function phTurn(combat){
 const c=combat?.combatant,a=c?.token?.actor??c?.actor;
 if(!combat?.started||!phText(combat.id)||!phText(c?.id)||!phText(a?.uuid)||!phInt(combat.round)||combat.round<1)
  return null;
 const key=JSON.stringify([combat.id,c.id,combat.round,a.uuid]);
 if(!phText(key))return null;
 return {key,combatId:combat.id,combatantId:c.id,round:combat.round,actorUuid:a.uuid};
}
const phCurrent=(combat,t)=>phTurn(combat)?.key===t.key;
async function phReceipt(t,state,extra={}){
 const rows=phReceipts(),old=rows.find(r=>r.key===t.key);
 if(!old&&rows.length>=5000)throw Error("periodic-healing-receipt-limit");
 const next=rows.filter(r=>r.key!==t.key);
 next.push({...t,state,...extra});await phSave(PH_RECEIPTS,next);
}
async function phProcess(combat,t){
 if(!phEnabled())return {supported:true,skip:"disabled"};
 if(!t||!phCurrent(combat,t))return {supported:true,skip:"stale-turn"};
 await phExpireWindows(combat);
 const p=phProfiles().find(x=>x.actorUuid===t.actorUuid);
 if(!p)return {supported:true,skip:"unconfigured"};
 const receipts=phReceipts();
 const existing=receipts.find(r=>r.key===t.key);
 if(existing)return existing.state==="applied"||existing.state==="skipped"?
  {supported:true,duplicate:true,receipt:existing}:phFail("periodic-healing-pending-review");
 if(receipts.some(r=>r.actorUuid===t.actorUuid&&r.state==="pending"))return phFail("periodic-healing-pending-review");
 if(receipts.some(r=>r.actorUuid===t.actorUuid&&r.combatId===t.combatId&&r.round===t.round&&(r.state==="applied"||r.reason==="gm-acknowledged-uncertain-write")))
  return {supported:true,skip:"actor-already-healed-this-round"};
 // Bleeding and healing both use native updates. Join the existing
 // persistent bleed receipt before healing; never race two HP writes.
 const a=await phActor(t.actorUuid),bleed=phMod()?.api?.bleed;
 if((bleed?.list?.(a)??[]).length){
  await bleed.process(combat);
  const receipt=bleed.receipts?.().find(r=>r.combatId===t.combatId&&r.combatantId===t.combatantId&&r.round===t.round&&r.actorUuid===t.actorUuid);
  if(receipt?.status!=="applied")return phFail("periodic-healing-bleed-unverified");
 }
 if(!phEnabled()||!phCurrent(combat,t))return {supported:true,skip:"stale-turn"};
 const actor=await phActor(t.actorUuid),s=phSnapshot(actor),plan=phPlan(s,p);
 if(!plan.supported){await phReceipt(t,"review",{reason:plan.reason});return plan;}
 if(plan.skip||!(plan.lethal||plan.nonlethal)){await phReceipt(t,"skipped",{reason:plan.skip??"full-health"});return {...plan,skip:plan.skip??"full-health"};}
 if(typeof actor.applyDamage!=="function")return phFail("periodic-healing-native-unavailable");
 await phReceipt(t,"pending",{before:s,plan});
 try{
  let expected={...s};
  // Separate native applications with dualHeal explicitly false:
  // one shared budget, never magical dual healing. No temporary HP writes.
  for(const [amount,asNonlethal] of [[plan.lethal,false],[plan.nonlethal,true]]){
   if(!amount)continue;
   if(!phEnabled()||!phCurrent(combat,t)||PH_UNCERTAIN.has(t.actorUuid))throw Error("periodic-healing-turn-changed");
   const current=await phActor(t.actorUuid),before=phSnapshot(current);
   if(JSON.stringify(before)!==JSON.stringify(expected))throw Error("periodic-healing-state-changed");
   expected={...expected,hp:expected.hp+(asNonlethal?0:amount),nonlethal:expected.nonlethal-(asNonlethal?amount:0)};
   await phNative(current,before,expected,-amount,{asNonlethal,dualHeal:false,asWounds:false,ratio:1,reduction:0});
  }
  if(PH_UNCERTAIN.has(t.actorUuid))throw Error("periodic-healing-damage-state-changed");
  await phReceipt(t,"applied",{before:s,after:expected,plan});
  return {supported:true,plan,after:expected};
 }catch(error){console.warn("[PF1AE][PeriodicHealing] Pending turn requires GM review",t,error);return phFail("periodic-healing-pending-review");}
}
function phReview(d={}){
 return phQueue(async()=>{
  if(d.adjudicated!==true||!phText(d.key))throw Error("periodic-healing-invalid-review");
  const actor=await phActor(d.actor),rows=phReceipts(),r=rows.find(x=>x.key===d.key&&x.actorUuid===actor.uuid);
  if(r?.state!=="pending")throw Error("periodic-healing-no-pending-review");
  if(d.expectedRecord!==undefined&&JSON.stringify(r)!==JSON.stringify(d.expectedRecord))throw Error("review-record-changed");
  // Acknowledge only; never retry the uncertain native call or repair HP.
  r.state="skipped";r.reason="gm-acknowledged-uncertain-write";r.reviewSnapshot=phSnapshot(actor);
  await phSave(PH_RECEIPTS,rows);return {supported:true,receipt:r};
 });
}
function phRun(combat){const t=phTurn(combat);return phQueue(()=>phProcess(combat,t));}
function phSchedule(combat){
 if(!phEnabled()||!phTurn(combat))return;
 void phRun(combat).then(r=>{if(!r.supported)console.warn("[PF1AE][PeriodicHealing] GM review",r);});
}
Hooks.once("init",()=>{
 game.settings.register(PH_NS,PH_ENABLE,{scope:"world",config:true,type:Boolean,default:false,
  name:"PF1AE.Settings.AutomaticPeriodicHealing.Name",hint:"PF1AE.Settings.AutomaticPeriodicHealing.Hint",onChange:value=>{if(value)phAuthorityReview();}});
 for(const k of [PH_PROFILES,PH_RECEIPTS])game.settings.register(PH_NS,k,{scope:"world",config:false,type:Array,default:[]});
});
Hooks.once("ready",()=>{
 const mod=phMod();if(!mod)return;mod.api??={};
 mod.api.periodicHealing=Object.freeze({isAvailable:phAvailable,isEnabled:phEnabled,configure:phConfigure,inspect:phInspect,
  pause:d=>phState(d,"paused"),suppress:d=>phState(d,"suppressed"),process:phRun,review:phReview,
  receipts:()=>phAvailable()?phReceipts():[],regenerationState:phRegenerationState,handlesDamage:phHandlesDamage,applyDamageCard:phDamageCard,
  _applyBleedDamage:phApplyBleed});
 Hooks.on("preUpdateActor",phPreHP);
 Hooks.on("updateActor",phObserveHP);
 Hooks.on("pf1aeBleedApplied",event=>{if(phEnabled()&&phText(event?.actorUuid))void phActor(event.actorUuid).then(phHealthReconcile).catch(()=>{});});
 Hooks.on("updateCombat",(c,ch)=>{phInterrupt(c);if(Object.hasOwn(ch??{},"round")||Object.hasOwn(ch??{},"turn"))phSchedule(c);});
 Hooks.on("combatTurnChange",(c,prev,next)=>{
  if(prev?.round>next?.round||prev?.round===next?.round&&Number.isInteger(prev?.turn)&&Number.isInteger(next?.turn)&&prev.turn>next.turn)phInterrupt(c,true);
  if(prev?.round!==next?.round||prev?.combatantId!==next?.combatantId)phSchedule(c);
 });
 Hooks.on("deleteCombat",c=>phInterrupt(c,true));
 for(const name of ["createCombatant","deleteCombatant","updateCombatant"])Hooks.on(name,c=>phInterrupt(c.parent));
 let wasEnabled=phEnabled();
 Hooks.on("updateUser",()=>{const enabled=phEnabled();if(enabled&&!wasEnabled)phAuthorityReview();wasEnabled=enabled;});
 phAuthorityReview();
});
