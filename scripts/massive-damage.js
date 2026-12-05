/**
 * Optional PF1 massive damage, elected GM only. Consume the existing
 * verified single-attack receipt, never aggregate unrelated HP updates.
 */
const MD_NS="pf1-automation-engine",MD_ENABLE="automaticMassiveDamage",MD_MIN="massiveDamageMinimum",MD_PERCENT="massiveDamagePercent",MD_DC="massiveDamageDC",MD_ROWS="massiveDamageReceipts",MD_EXEMPT="massiveDamageExemptions";
const mdMod=()=>game.modules.get(MD_NS);
const mdSetting=k=>game.settings.get(MD_NS,k);
const mdInt=Number.isSafeInteger;
const mdText=s=>typeof s==="string"&&s.length>0&&s.length<=400;
const mdClone=x=>JSON.parse(JSON.stringify(x));
const mdFail=reason=>({supported:false,reason});
const mdAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 game.user?.isGM===true&&mdMod()?.active===true&&mdMod()?.api?.generic?.isLeader?.()===true&&
 mdSetting("genericEnabled")===true&&mdSetting("automaticDamageDefenses")===true&&
 !game.modules.get("pf1-automate-damage")?.active&&!game.modules.get("pf1-improved-conditions")?.active;
const mdEnabled=()=>mdAvailable()&&mdSetting(MD_ENABLE)===true;
let mdTail=Promise.resolve();
function mdQueue(fn){
 const run=mdTail.then(async()=>{try{if(!mdAvailable())throw Error("massive-damage-unavailable");return await fn();}
 catch(e){return mdFail(e.message??"massive-damage-review");}});
 mdTail=run.catch(()=>{});return run;
}
function mdConfig(){
 const minimum=mdSetting(MD_MIN),percent=mdSetting(MD_PERCENT),dc=mdSetting(MD_DC);
 if(![minimum,percent,dc].every(mdInt)||minimum<1||minimum>100000||percent<1||percent>100||dc<1||dc>1000)
  throw Error("massive-damage-invalid-settings");
 return {minimum,percent,dc};
}
function mdThreshold(max,c=mdConfig()){
 if(!mdInt(max)||max<1)throw Error("massive-damage-invalid-max");
 return Math.max(c.minimum,Math.ceil(max*c.percent/100));
}
function mdRows(){
 const r=mdSetting(MD_ROWS);
 if(!Array.isArray(r)||r.length>5000||r.some(x=>!mdText(x?.id)||!mdText(x.actorUuid)||!mdText(x.key)||
 !["review","rolling","death-pending","saved","dead","protected","acknowledged"].includes(x.state))||
 new Set(r.map(x=>x.key)).size!==r.length||new Set(r.map(x=>x.id)).size!==r.length)throw Error("massive-damage-invalid-receipts");
 return mdClone(r);
}
async function mdWrite(row){
 if(!mdEnabled())throw Error("massive-damage-disabled");
 if(!mdText(row.id)||!mdText(row.key)||!mdText(row.actorUuid))throw Error("massive-damage-invalid-receipt");
 const rows=mdRows(),other=rows.find(x=>x.key===row.key&&x.id!==row.id||x.id===row.id&&x.key!==row.key);
 if(other)throw Error("massive-damage-receipt-conflict");
 const next=rows.filter(x=>x.id!==row.id);if(next.length>=5000)throw Error("massive-damage-receipt-limit");
 next.push(row);await game.settings.set(MD_NS,MD_ROWS,next);
 if(JSON.stringify(mdRows())!==JSON.stringify(next))throw Error("massive-damage-receipt-unconfirmed");
 return row;
}
function mdExemptions(){
 const rows=mdSetting(MD_EXEMPT);
 if(!Array.isArray(rows)||rows.length>1000||!rows.every(mdText)||new Set(rows).size!==rows.length)throw Error("massive-damage-invalid-exemptions");
 return [...rows];
}
async function mdActor(id){
 if(!mdText(id))throw Error("massive-damage-invalid-actor");
 const a=await fromUuid(id);
 if(a?.documentName!=="Actor"||a.uuid!==id||!["character","npc"].includes(a.type))throw Error("massive-damage-invalid-actor");
 return a;
}
function mdSnapshot(a){
 const h=a.system?.attributes?.hp,t=a.system?.traits,c=a.system?.abilities?.con;
 if(a.getFlag?.(MD_NS,"healthConditionsManual")===true||a.getFlag?.(MD_NS,"healthProbe")===true)
  throw Error("massive-damage-manual-actor");
 const rules=game.settings.get("pf1","healthConfig")?.getActorConfig?.(a)?.rules;
 if(!rules||rules.useWoundsAndVigor!==false)throw Error("massive-damage-variant-health-review");
 if(![h?.value,h?.max,h?.temp,h?.nonlethal].every(mdInt)||h.max<1||h.value>h.max||h.temp<0||h.nonlethal<0||
 typeof a.statuses?.has!=="function")throw Error("massive-damage-unverified-health");
 const immune=t?.undead===true||t?.construct===true||mdExemptions().includes(a.uuid);
 if(!immune&&(t?.living!==true||!mdInt(c?.total)||!mdInt(c?.damage??0)))throw Error("massive-damage-unknown-creature");
 const ci=t?.ci,custom=Array.isArray(ci?.custom)?ci.custom:typeof ci?.custom?.values==="function"?[...ci.custom.values()]:null;
 const standard=Array.isArray(ci?.standard)?ci.standard:typeof ci?.standard?.values==="function"?[...ci.standard.values()]:null;
 const regeneration=String(t?.regen??"").trim()?mdMod()?.api?.periodicHealing?.regenerationState?.(a)??"review":null;
 return {actorUuid:a.uuid,hp:h.value,max:h.max,temp:h.temp,nonlethal:h.nonlethal,con:immune?null:c.total,
 conDamage:immune?null:(c.damage??0),dead:a.statuses.has("dead"),immune:immune||standard?.includes("massiveDamage")===true,
 immunityReview:!standard||!custom||custom.length>0,regeneration};
}
function mdProtection(s){
 if(s.immune)return "immune";
 if(s.dead||s.con<=0||s.conDamage>=s.con)return "already-dead";
 if(s.regeneration==="active")return "regeneration-active";
 if(s.regeneration!==null&&s.regeneration!=="suppressed")return "regeneration-review";
 if(s.hp<=-s.con)return "already-dead";
 if(s.immunityReview)return "immunity-review";
 return null;
}
function mdSame(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function mdSource(data){
 const c=data?.context,e=c?.evidence,d=c?.delta;
 if(!mdText(data?.requestId)||!mdText(data?.targetUuid)||data.sourceUserId!==game.user.id||
  c?.targetUuid!==data.targetUuid||!d?.provenDamage||!e||!mdText(c.sourceMessageId)||
  !mdText(c.actorUuid)||!mdText(c.sourceItemUuid)||!mdText(c.sourceActionId)||!mdInt(c.attackIndex)||c.attackIndex<0)
  throw Error("massive-damage-unverified-source");
 const card=game.messages?.get?.(c.sourceMessageId),item=card?.itemSource,action=card?.actionSource;
 if(card?.documentName!=="ChatMessage"||card.isContentVisible===false||item?.uuid!==c.sourceItemUuid||
  item.actor?.uuid!==c.actorUuid||(action?.id??action?._id)!==c.sourceActionId||
  !card.systemRolls?.attacks?.[c.attackIndex])throw Error("massive-damage-unverified-card");
 if(![e.hpBefore,e.hpAfter,e.hpMaxBefore,e.hpMaxAfter,e.tempHpBefore,e.tempHpAfter,e.nonlethalBefore,e.nonlethalAfter].every(mdInt)||
  e.hpMaxBefore<1||e.hpMaxBefore!==e.hpMaxAfter||e.hpBefore>e.hpMaxBefore||e.hpAfter>e.hpBefore||
  e.tempHpBefore<e.tempHpAfter||e.tempHpAfter<0||e.nonlethalBefore<0||e.nonlethalAfter<e.nonlethalBefore||
  d.hitPointLoss!==e.hpBefore-e.hpAfter||d.tempHpLoss!==e.tempHpBefore-e.tempHpAfter||d.nonlethalDamage!==e.nonlethalAfter-e.nonlethalBefore)
  throw Error("massive-damage-unverified-resources");
 return {id:data.requestId,key:JSON.stringify([card.id,c.attackIndex,data.targetUuid]),actorUuid:data.targetUuid,
  sourceMessageId:card.id,attackIndex:c.attackIndex,sourceActorUuid:c.actorUuid,sourceItemUuid:c.sourceItemUuid,
  sourceActionId:c.sourceActionId,damage:d.hitPointLoss,tempLoss:d.tempHpLoss,nonlethalDamage:d.nonlethalDamage,
  hpAfter:e.hpAfter,max:e.hpMaxAfter,tempAfter:e.tempHpAfter,nonlethalAfter:e.nonlethalAfter};
}
const MD_SCRIPT_TYPES=Object.freeze({"massiveDamage:saved":"saved","massiveDamage:death":"dead"});
const mdArray=x=>Array.isArray(x)?x:x?.contents??(typeof x?.values==="function"?[...x.values()]:[]);
function mdSubscribers(actor,type){
 if(!Object.hasOwn(MD_SCRIPT_TYPES,type))return [];
 return mdArray(actor?.items).flatMap(item=>{
  if(item?.documentName!=="Item"||(item.actor??item.parent)?.uuid!==actor.uuid||!mdText(item.uuid))return [];
  const calls=mdArray(item.scriptCalls??item.system?.scriptCalls).filter(c=>c?.category==="postUse"&&c.name==="PF1AE:"+type);
  if(calls.length!==1||typeof calls[0].execute!=="function"||!mdText(calls[0].id??calls[0]._id))return [];
  return [{item,call:calls[0]}];
 });
}
function mdApproved(actor,item,call){
 // Match the explicit approval policy for object-damage notifications.
 // A player-owned source needs existing native content approval.
 try{
  if(!game.users)return false;
  const players=mdArray(game.users).filter(u=>!u.isGM);
  if(players.length&&(typeof actor.testUserPermission!=="function"||typeof item.testUserPermission!=="function"))return false;
  const owned=players.some(u=>actor.testUserPermission(u,"OWNER")===true||item.testUserPermission(u,"OWNER")===true);
  return !owned||mdMod()?.api?.scriptApprovals?.check?.(actor,item,call)?.approved===true;
 }catch(_){return false;}
}
function mdScheduleScripts(row,type){
 if(!Object.hasOwn(MD_SCRIPT_TYPES,type))return;
 // This is invoked inside mdQueue. Schedule a separate durable claim, then
 // execute outside that queue: a subscriber may itself request an API call.
 void mdQueue(async()=>{
  if(!mdEnabled())return mdFail("massive-damage-disabled");
  const current=mdRows().find(r=>r.id===row.id&&r.actorUuid===row.actorUuid);
  if(!current||current.state!==MD_SCRIPT_TYPES[type]||current.scriptDispatch||!mdSame(current,row))
   return mdFail("massive-damage-script-claim-unavailable");
  const actor=await mdActor(current.actorUuid);
  const candidates=mdSubscribers(actor,type).map(({item,call})=>({itemUuid:item.uuid,scriptId:call.id??call._id}));
  if(!candidates.length)return {supported:true,skip:true};
  const receipt=await mdWrite({...current,scriptDispatch:{type,state:"claimed"}});
  return {supported:true,receipt,candidates};
 }).then(async claim=>{
  if(!claim.supported||claim.skip)return;
  // The durable claim is never replayed, even if a script fails or Foundry
  // is reloaded. Do not execute saved code provided by a hook or socket.
  for(const candidate of claim.candidates){
   if(!mdEnabled())break;
   try{
    const actor=await mdActor(claim.receipt.actorUuid);
    const match=mdSubscribers(actor,type).find(({item,call})=>item.uuid===candidate.itemUuid&&(call.id??call._id)===candidate.scriptId);
    if(!match||!mdEnabled()||!mdApproved(actor,match.item,match.call))continue;
    const event=Object.freeze({...mdClone(claim.receipt),type,eventId:claim.receipt.id,targetActorUuid:actor.uuid});
    await match.call.execute({action:null},{event,api:mdMod()?.api?.massiveDamage});
   }catch(e){console.warn("[PF1AE][MassiveDamage] Script Call failed",e);}
  }
 }).catch(e=>console.warn("[PF1AE][MassiveDamage] Script notification review",e));
}
function mdNotify(row,type){
 const event=Object.freeze({...mdClone(row),type});
 try{Hooks.callAll?.("pf1aeMassiveDamage",event);}catch(e){console.warn("[PF1AE][MassiveDamage] Notification failed",e);}
 mdScheduleScripts(row,type);
 if(type==="massiveDamage:review")globalThis.ui?.notifications?.warn?.("PF1AE — "+(game.i18n?.lang==="fr"?"Dégâts massifs : arbitrage MJ requis.":"Massive damage: GM review required.")+" "+row.actorUuid);
}
async function mdReview(row,reason){
 await mdWrite({...row,state:"review",reason});mdNotify({...row,state:"review",reason},"massiveDamage:review");return {supported:false,review:true,reason,id:row.id};
}
async function mdRun(row){
 if(!mdEnabled())return mdFail("massive-damage-disabled");
 const existing=mdRows().find(x=>x.key===row.key||x.id===row.id);
 if(existing)return {supported:true,duplicate:true,receipt:existing};
 const c=mdConfig(),threshold=mdThreshold(row.max,c);
 if(row.damage+row.tempLoss+row.nonlethalDamage<threshold||row.damage===0&&row.tempLoss===0)return {supported:true,skip:"below-threshold"};
 row={...row,threshold,dc:c.dc};
 let a,s;
 try{a=await mdActor(row.actorUuid);s=mdSnapshot(a);}catch(e){return mdReview(row,e.message);}
 if(s.hp!==row.hpAfter||s.max!==row.max||s.temp!==row.tempAfter||s.nonlethal!==row.nonlethalAfter)return mdReview(row,"massive-damage-target-changed");
 const protection=mdProtection(s);
 if(protection?.endsWith("-review"))return mdReview(row,protection);
 if(protection){const receipt=await mdWrite({...row,state:"protected",reason:protection});return {supported:true,skip:protection,receipt};}
 if(row.tempLoss>0||row.nonlethalDamage>0)return mdReview(row,"massive-damage-mixed-resources-review");
 if(row.damage<threshold)return {supported:true,skip:"below-threshold"};
 if(typeof a.rollSavingThrow!=="function")return mdReview(row,"massive-damage-native-save-unavailable");
 row=await mdWrite({...row,state:"rolling",snapshot:s});
 mdNotify(row,"massiveDamage:required");
 try{
  a=await mdActor(row.actorUuid);
  if(!mdEnabled()||!mdSame(mdSnapshot(a),s)||!mdSame(mdConfig(),c))throw Error("massive-damage-state-changed");
  const m=await a.rollSavingThrow("fort",{skipDialog:true,dc:row.dc,rollMode:"gmroll"});
  const roll=m?.rolls?.[0],natural=roll?.natural,total=roll?.total;
  if(m?.documentName!=="ChatMessage"||!mdText(m.uuid)||m.system?.subject?.save!=="fort"||
   m.rolls.length!==1||roll.err||roll.warning||roll.isStatic===true||!mdInt(natural)||natural<1||natural>20||!Number.isFinite(total))
   throw Error("massive-damage-native-save-unverified");
  const success=natural===20||(natural!==1&&total>=row.dc);
  row={...row,roll:{messageUuid:m.uuid,natural,total,success}};
  // Persist the failed save BEFORE invoking native Mort. A crash or
  // downstream failure cannot cause a reroll or a second death mutation.
  row=await mdWrite({...row,state:success?"saved":"death-pending"});
  if(success){mdNotify(row,"massiveDamage:saved");return {supported:true,receipt:row};}
  a=await mdActor(row.actorUuid);
  if(!mdEnabled()||!mdSame(mdSnapshot(a),s)||!mdSame(mdConfig(),c)||
   typeof a.setCondition!=="function"||!globalThis.pf1?.registry?.conditions?.get?.("dead"))
   throw Error("massive-damage-death-review");
  await a.setCondition("dead",{overlay:true});
  if(!(await mdActor(row.actorUuid)).statuses.has("dead"))throw Error("massive-damage-native-death-unconfirmed");
  row=await mdWrite({...row,state:"dead"});
  mdNotify(row,"massiveDamage:death");
  try{await mdMod()?.api?.deathDefeated?.reconcileActor?.(a);}catch(e){console.warn("[PF1AE][MassiveDamage] Defeated sync review",e);}
  return {supported:true,receipt:row};
 }catch(e){
  // Keep the durable rolling/death-pending state even if the save or death
  // result was lost. Explicit acknowledgement only, never automatic retry.
  mdNotify({...row,reason:e.message},"massiveDamage:review");
  return {supported:false,review:true,reason:e.message,id:row.id};
 }
}
function mdProcess(data){return mdQueue(async()=>{if(!mdEnabled())return mdFail("massive-damage-disabled");return mdRun(mdSource(data));});}
function mdManual(d={}){
 return mdQueue(async()=>{
  if(!mdEnabled()||d.adjudicated!==true||!mdText(d.id)||d.id.length>100||!mdInt(d.damage)||d.damage<1)throw Error("massive-damage-manual-confirmation-required");
  const a=await mdActor(typeof d.actor==="string"?d.actor:d.actor?.uuid),s=mdSnapshot(a);
  // GM explicitly confirms a single resolved lethal hit and that the
  // supplied amount is the rule-relevant damage, not a series of attacks.
  return mdRun({id:"manual:"+d.id,key:JSON.stringify(["manual",d.id,a.uuid]),actorUuid:a.uuid,manual:true,
   damage:d.damage,tempLoss:0,nonlethalDamage:0,hpAfter:s.hp,max:s.max,tempAfter:s.temp,nonlethalAfter:s.nonlethal});
 });
}
function mdReviewPending(d={}){
 return mdQueue(async()=>{
  if(d.adjudicated!==true||!mdText(d.id)||!mdText(d.actorUuid))throw Error("massive-damage-review-confirmation-required");
  const r=mdRows().find(x=>x.id===d.id&&x.actorUuid===d.actorUuid);
  if(!r||!["review","rolling","death-pending"].includes(r.state))throw Error("massive-damage-no-pending-review");
  if(d.expectedRecord!==undefined&&!mdSame(r,d.expectedRecord))throw Error("review-record-changed");
  const receipt=await mdWrite({...r,state:"acknowledged",reason:"gm-acknowledged-no-replay"});
  return {supported:true,receipt};
 });
}
function mdExempt(d={}){
 return mdQueue(async()=>{
  if(d.adjudicated!==true||typeof d.value!=="boolean")throw Error("massive-damage-exemption-confirmation-required");
  const a=await mdActor(typeof d.actor==="string"?d.actor:d.actor?.uuid),rows=mdExemptions().filter(id=>id!==a.uuid);
  if(d.value)rows.push(a.uuid);if(rows.length>1000)throw Error("massive-damage-exemption-limit");
  await game.settings.set(MD_NS,MD_EXEMPT,rows);
  if(!mdSame(mdExemptions(),rows))throw Error("massive-damage-exemption-unconfirmed");
  return {supported:true,exempt:d.value};
 });
}
Hooks.once("init",()=>{
 game.settings.register(MD_NS,MD_ENABLE,{scope:"world",config:true,type:Boolean,default:false,
  name:"PF1AE.Settings.AutomaticMassiveDamage.Name",hint:"PF1AE.Settings.AutomaticMassiveDamage.Hint"});
 for(const [key,value,min,max,locale] of [[MD_MIN,50,1,100000,"MassiveDamageMinimum"],[MD_PERCENT,50,1,100,"MassiveDamagePercent"],[MD_DC,15,1,1000,"MassiveDamageDC"]])
  game.settings.register(MD_NS,key,{scope:"world",config:true,type:Number,default:value,range:{min,max,step:1},
   name:"PF1AE.Settings."+locale+".Name",hint:"PF1AE.Settings."+locale+".Hint"});
 for(const key of [MD_ROWS,MD_EXEMPT])game.settings.register(MD_NS,key,{scope:"world",config:false,restricted:true,type:Array,default:[]});
});
Hooks.once("ready",()=>{
 const mod=mdMod();if(!mod)return;mod.api??={};
 mod.api.massiveDamage=Object.freeze({isAvailable:mdAvailable,isEnabled:mdEnabled,
  threshold:max=>{try{return {supported:true,threshold:mdThreshold(max),...mdConfig()};}catch(e){return mdFail(e.message);}},
  receipts:()=>mdAvailable()?mdRows():[],exemptions:()=>mdAvailable()?mdExemptions():[],
  check:mdManual,reviewPending:mdReviewPending,setExempt:mdExempt,
  subscriptionNames:Object.keys(MD_SCRIPT_TYPES).map(t=>"PF1AE:"+t),
  listSubscriptions:actor=>Object.keys(MD_SCRIPT_TYPES).flatMap(type=>mdSubscribers(actor,type).map(({item,call})=>({type,itemUuid:item.uuid,scriptId:call.id??call._id})))});
 Hooks.on("pf1aeVerifiedDamage",data=>{if(mdEnabled())void mdProcess(data).then(r=>{if(!r.supported&&!r.review)console.warn("[PF1AE][MassiveDamage]",r);});});
});
