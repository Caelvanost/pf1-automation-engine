/**
 * PF1 11.11 periodic healing. Native HP writes only, via ActorPF.applyDamage.
 * GM-approved exact Actor/trait profile; no parsing monster text, no resurrection.
 * Regeneration suppression is explicit until verified typed damage is available.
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
function phProfileValid(p){
 return p&&phText(p.actorUuid)&&phModes.has(p.mode)&&phRate(p.rate)&&phPolicy.has(p.nonlethalPolicy)&&
 typeof p.traits?.regen==="string"&&typeof p.traits?.fastHealing==="string"&&
 typeof p.paused==="boolean"&&typeof p.suppressed==="boolean"&&
 (p.mode==="regeneration"||!p.suppressed)&&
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
  if(!phProfileValid(p))throw Error("periodic-healing-missing-native-trait");
  const next=rows.filter(x=>x.actorUuid!==a.uuid);next.push(p);await phSave(PH_PROFILES,next);return {supported:true,profile:p};
 });
}
function phState(d={},field){
 return phQueue(async()=>{
  if(d.adjudicated!==true||typeof d.value!=="boolean")throw Error("periodic-healing-invalid-state");
  const a=await phActor(d.actor),rows=phProfiles(),p=rows.find(x=>x.actorUuid===a.uuid);
  if(!p||field==="suppressed"&&p.mode!=="regeneration")throw Error("periodic-healing-no-profile");
  p[field]=d.value;await phSave(PH_PROFILES,rows);return {supported:true,profile:p};
 });
}
function phPlan(s,p){
 if(!p)return {supported:true,skip:"unconfigured"};
 if(JSON.stringify(s.traits)!==JSON.stringify(p.traits))return phFail("periodic-healing-traits-changed");
 if(p.paused||p.suppressed||s.dead)return {supported:true,skip:p.paused?"paused":p.suppressed?"suppressed":"dead"};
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
   if(!phEnabled()||!phCurrent(combat,t))throw Error("periodic-healing-turn-changed");
   const current=await phActor(t.actorUuid),before=phSnapshot(current);
   if(JSON.stringify(before)!==JSON.stringify(expected))throw Error("periodic-healing-state-changed");
   const result=await current.applyDamage(-amount,{asNonlethal,dualHeal:false,asWounds:false,ratio:1,reduction:0});
   if(result===false)throw Error("periodic-healing-native-cancelled");
   expected={...expected,hp:expected.hp+(asNonlethal?0:amount),nonlethal:expected.nonlethal-(asNonlethal?amount:0)};
   if(JSON.stringify(phSnapshot(await phActor(t.actorUuid)))!==JSON.stringify(expected))
    throw Error("periodic-healing-native-result-unverified");
  }
  await phReceipt(t,"applied",{before:s,after:expected,plan});
  return {supported:true,plan,after:expected};
 }catch(error){console.warn("[PF1AE][PeriodicHealing] Pending turn requires GM review",t,error);return phFail("periodic-healing-pending-review");}
}
function phReview(d={}){
 return phQueue(async()=>{
  if(d.adjudicated!==true||!phText(d.key))throw Error("periodic-healing-invalid-review");
  const actor=await phActor(d.actor),rows=phReceipts(),r=rows.find(x=>x.key===d.key&&x.actorUuid===actor.uuid);
  if(r?.state!=="pending")throw Error("periodic-healing-no-pending-review");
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
  name:"PF1AE.Settings.AutomaticPeriodicHealing.Name",hint:"PF1AE.Settings.AutomaticPeriodicHealing.Hint"});
 for(const k of [PH_PROFILES,PH_RECEIPTS])game.settings.register(PH_NS,k,{scope:"world",config:false,type:Array,default:[]});
});
Hooks.once("ready",()=>{
 const mod=phMod();if(!mod)return;mod.api??={};
 mod.api.periodicHealing=Object.freeze({isAvailable:phAvailable,isEnabled:phEnabled,configure:phConfigure,inspect:phInspect,
  pause:d=>phState(d,"paused"),suppress:d=>phState(d,"suppressed"),process:phRun,review:phReview,
  receipts:()=>phAvailable()?phReceipts():[]});
 Hooks.on("updateCombat",(c,ch)=>{if(Object.hasOwn(ch??{},"round")||Object.hasOwn(ch??{},"turn"))phSchedule(c);});
 Hooks.on("combatTurnChange",(c,prev,next)=>{if(prev?.round!==next?.round||prev?.combatantId!==next?.combatantId)phSchedule(c);});
});
