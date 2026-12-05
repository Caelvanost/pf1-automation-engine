/**
 * Native action results companion — PF1 11.11 / Foundry 13.
 * Manual, elected-GM application, one exact selected token. Never infer
 * hit/save success from the existence of a chat card.
 */
const AR_NS="pf1-automation-engine",AR_ENABLED="actionResultsEnabled",AR_CONFIG="actionResults",AR_CARD="actionResultsSnapshot",AR_LEDGER="actionResultReceipts";
const arMod=()=>game.modules.get(AR_NS),arApi=()=>arMod()?.api;
const arCompatible=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&arMod()?.active===true;
const arEnabled=()=>arCompatible()&&game.settings.get(AR_NS,AR_ENABLED)===true&&game.settings.get(AR_NS,"genericEnabled")===true;
const arLeader=()=>arEnabled()&&game.user?.isGM===true&&arApi()?.generic?.isLeader?.()===true;
const arDamage=()=>arApi()?.damageResolution;
const arText=(fr,en)=>String(game.i18n?.lang??"").toLowerCase().startsWith("fr")?fr:en;
const arList=x=>Array.isArray(x)?x:x?.contents??(typeof x?.values==="function"?[...x.values()]:null);
const arClone=x=>JSON.parse(JSON.stringify(x)),arSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const arId=x=>typeof x==="string"&&x.length>0&&x.length<=400;
const arKey=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const arInt=Number.isSafeInteger,arFail=reason=>({supported:false,reason});
const arNames={str:["Force","Strength"],dex:["Dextérité","Dexterity"],con:["Constitution","Constitution"],int:["Intelligence","Intelligence"],wis:["Sagesse","Wisdom"],cha:["Charisme","Charisma"]};
const AR_REGISTERED=new Map();
let AR_REG_STATUS="waiting",AR_SETTINGS=false,AR_BUSY=false,AR_UI_STATUS=null;
function arSettings(){
 if(AR_SETTINGS)return;AR_SETTINGS=true;
 game.settings.register(AR_NS,AR_ENABLED,{scope:"world",config:true,restricted:true,type:Boolean,default:false,requiresReload:true,
  name:"PF1AE.Settings.ActionResults.Name",hint:"PF1AE.Settings.ActionResults.Hint"});
 game.settings.register(AR_NS,AR_LEDGER,{scope:"world",config:false,restricted:true,type:Array,default:[]});
}
function arRegister(reg){
 const added=[];
 try{
  arSettings();
  if(!arEnabled()){AR_REG_STATUS="disabled";return;}
  if(game.modules.get("pf1-automate-damage")?.active){AR_REG_STATUS="conflict";return;}
  if(!["register","unregister","entries","get"].every(k=>typeof reg?.[k]==="function"))throw Error("action-results-registry-unavailable");
  const next=new Map();
  for(const [ability,names] of Object.entries(arNames)){
   const raw="pf1ae-ability-damage-"+ability;
   const existing=reg.get(raw);
   if(existing&&existing.namespace!==AR_NS)throw Error("action-results-registry-collision");
   let entries=[...reg.entries()].filter(([id,e])=>e?.namespace===AR_NS&&(id===raw||e.id===raw||e._id===raw));
   if(!entries.length){
    reg.register(AR_NS,raw,{name:"PF1AE.AbilityResultTypes."+ability,category:"misc",img:"icons/svg/downgrade.svg",color:"#a86b32",
     flags:{destination:"ability",ability,kind:"damage",operation:"inflict"}});
    added.push(raw);
    entries=[...reg.entries()].filter(([id,e])=>e?.namespace===AR_NS&&(id===raw||e.id===raw||e._id===raw));
   }
   if(entries.length!==1)throw Error("action-results-registry-identity");
   const [id,e]=entries[0];
   if(reg.get(id)!==e||e.category!=="misc"||e.flags?.destination!=="ability"||e.flags?.ability!==ability||
    e.flags?.kind!=="damage"||e.flags?.operation!=="inflict"||
    ![raw,...[".",":","/","#"].map(s=>AR_NS+s+raw)].includes(id))
    throw Error("action-results-registry-identity");
   next.set(id,ability);
  }
  AR_REGISTERED.clear();for(const [id,a] of next)AR_REGISTERED.set(id,a);
  AR_REG_STATUS="registered";
 }catch(e){
  for(const raw of added.reverse())try{reg.unregister(AR_NS,raw);}catch(_){}
  AR_REGISTERED.clear();AR_REG_STATUS=String(e.message);console.warn("[PF1AE][ActionResults]",e);
 }
}
Hooks.on("pf1RegisterDamageTypes",arRegister);
function arIdentity(item,action){
 const actor=item?.actor??item?.parent,id=action?.id??action?._id;
 if(item?.documentName!=="Item"||actor?.documentName!=="Actor"||!arId(actor.uuid)||!arId(item.uuid)||!arKey(id)||
  (action.item??action.parent)?.uuid!==item.uuid||
  !arList(item.actions??item.system?.actions)?.some(a=>(a.id??a._id)===id))throw Error("action-results-source-unverified");
 return {actorUuid:actor.uuid,itemUuid:item.uuid,actionId:id};
}
function arDuration(d){
 const scale={rounds:6,seconds:1,minutes:60,hours:3600,days:86400};
 if(!Object.hasOwn(scale,d?.unit??"")||!arInt(d.value)||d.value<1||d.value*scale[d.unit]>31536000)
  throw Error("action-results-invalid-duration");
 return {value:d.value,unit:d.unit};
}
function arRows(rows){
 if(!Array.isArray(rows)||rows.length>30)throw Error("action-results-invalid-config");
 const result=rows.map(r=>{
  if(!arKey(r?.id)||!["effect","condition"].includes(r.kind)||!["hit","failedSave","manual"].includes(r.when)||
   typeof r.name!=="string"||!r.name.trim()||r.name.length>150)throw Error("action-results-invalid-row");
  const base={id:r.id,kind:r.kind,when:r.when,name:r.name.trim(),duration:arDuration(r.duration)};
  if(r.kind==="effect"){if(!arId(r.templateUuid))throw Error("action-results-invalid-template");return {...base,templateUuid:r.templateUuid};}
  if(!arKey(r.conditionId))throw Error("action-results-invalid-condition");
  return {...base,conditionId:r.conditionId};
 });
 if(new Set(result.map(r=>r.id)).size!==result.length)throw Error("action-results-duplicate-id");
 return result;
}
function arConfigs(item){
 const raw=item?.flags?.[AR_NS]?.[AR_CONFIG]??[];
 if(!Array.isArray(raw)||raw.length>100||raw.some(r=>!arKey(r?.actionId))||
  new Set(raw.map(r=>r.actionId)).size!==raw.length)throw Error("action-results-invalid-config");
 return raw.map(r=>({actionId:r.actionId,rows:arRows(r.rows)}));
}
function arGet(item,action){const id=arIdentity(item,action);return arConfigs(item).find(x=>x.actionId===id.actionId)?.rows??[];}
function arConditions(){
 const registry=globalThis.pf1?.registry?.conditions;
 return (arApi()?.conditions?.list?.()??[]).filter(c=>arKey(c.id)&&c.id!=="dead"&&!c.track&&
  !(arList(registry?.get?.(c.id)?.statuses)??[]).some(s=>s==="dead"||registry?.get?.(s)?.track));
}
function arCondition(id){
 const c=arConditions().find(c=>c.id===id);
 if(!c)throw Error("action-results-condition-requires-native-review");
 return c;
}
async function arSave({item,action,rows,expectedRows,adjudicated=false}={}){
 if(!arLeader()||adjudicated!==true||AR_BUSY)return arFail("action-results-gm-required");
 AR_BUSY=true;
 try{
  const source=arIdentity(item,action),actor=item.actor??item.parent,normalized=arRows(rows);
  if(!arSame(arGet(item,action),arRows(expectedRows)))throw Error("action-results-config-changed");
  for(const row of normalized){
   if(row.kind==="condition"){arCondition(row.conditionId);continue;}
   const template=await fromUuid(row.templateUuid);
   if(template?.uuid!==row.templateUuid)throw Error("action-results-template-unavailable");
   // Existing effect service owns template eligibility and exact approval.
   await arApi().effectGroups._validateTemplateOutcome({sourceUuid:actor.uuid,templateUuid:template.uuid});
  }
  if(!arLeader()||!arSame(arIdentity(item,action),source)||!arSame(arGet(item,action),arRows(expectedRows)))throw Error("action-results-config-changed");
  const configs=arConfigs(item).filter(c=>c.actionId!==source.actionId);
  if(normalized.length)configs.push({actionId:source.actionId,rows:normalized});
  await item.update({["flags."+AR_NS+"."+AR_CONFIG]:configs});
  if(!arSame(arGet(item,action),normalized))throw Error("action-results-config-write-unconfirmed");
  return {supported:true,rows:normalized};
 }catch(e){return arFail(e.message);}
 finally{AR_BUSY=false;}
}
function arCapture(use){
 if(!arEnabled())return;
 try{
  const action=use?.action??use?.shared?.action,item=action?.item??use?.item,source=arIdentity(item,action);
  const chat=use?.shared?.chatData,attacks=use?.shared?.chatAttacks??(!action.hasAttack&&!action.hasDamage?[]:null);
  if(!chat||typeof chat!=="object"||!Array.isArray(attacks)||attacks.length>500||
   use.item?.uuid&&use.item.uuid!==source.itemUuid||use.actor?.uuid&&use.actor.uuid!==source.actorUuid)return;
  const rows=arGet(item,action);
  chat.flags??={};chat.flags[AR_NS]??={};
  if(!Object.hasOwn(chat.flags[AR_NS],AR_CARD))chat.flags[AR_NS][AR_CARD]={schema:1,source,attackCount:attacks.length,rows};
 }catch(e){console.warn("[PF1AE][ActionResults] Card capture skipped",e);}
}
function arCard(message,index){
 if(message?.documentName!=="ChatMessage"||message.uuid!=="ChatMessage."+message.id||
  game.messages?.get?.(message.id)!==message||message.isContentVisible===false)throw Error("action-results-card-unverified");
 const item=message.itemSource,action=message.actionSource,source=arIdentity(item,action);
 const snapshot=message.flags?.[AR_NS]?.[AR_CARD],attacks=arList(message.systemRolls?.attacks)??[];
 if(!snapshot||snapshot.schema!==1||!arSame(snapshot.source,source)||snapshot.attackCount!==attacks.length||
  (attacks.length?(!arInt(index)||index<0||index>=attacks.length):index!==null))throw Error("action-results-card-context-unverified");
 return {item,action,source,rows:arRows(snapshot.rows),attacks};
}
function arParts(attack,critical,ratio){
 if(![1,0.5].includes(ratio)||typeof critical!=="boolean"||!Array.isArray(attack?.damage)||!attack.damage.length||
  critical&&(!Array.isArray(attack.critDamage)||!attack.critDamage.length))throw Error("action-results-roll-unverified");
 const rolls=[...attack.damage,...(critical?attack.critDamage:[])],hp=[],group=new Map();
 if(rolls.length>500)throw Error("action-results-roll-unverified");
 for(const roll of rolls){
  const types=arList(roll?.damageType?.types),amount=roll?.total;
  if(!arInt(amount)||amount<0||!types?.length||types.some(t=>typeof t!=="string"))throw Error("action-results-roll-unverified");
  const ids=[...new Set(types)],reserved=ids.filter(id=>arDamage()?.abilityType?.(id));
  if(!reserved.length){hp.push({value:amount,types:ids});continue;}
  if(ids.length!==1||!AR_REGISTERED.has(ids[0]))throw Error("action-results-ability-type-unverified");
  const ability=AR_REGISTERED.get(ids[0]),sum=(group.get(ability)??0)+Math.floor(amount*ratio);
  if(!arInt(sum))throw Error("action-results-roll-unverified");group.set(ability,sum);
 }
 return {hp,operations:[...group].map(([ability,amount])=>({ability,kind:"damage",operation:"inflict",amount})),
  hpRaw:hp.reduce((n,r)=>n+Math.floor(r.value*ratio),0)};
}
function arSelected(){
 const tokens=globalThis.canvas?.tokens?.controlled??[],t=tokens[0],actor=t?.actor;
 if(tokens.length!==1||actor?.documentName!=="Actor"||!arId(actor.uuid)||!arId(t?.document?.uuid))
  throw Error("action-results-select-one-token");
 if(arApi()?.equippedObjects?.hasTarget?.()===true)throw Error("action-results-clear-equipment-target");
 return {actor,tokenUuid:t.document.uuid};
}
async function arResolveTarget(target){
 const token=await fromUuid(target.tokenUuid),actor=token?.actor;
 if(token?.documentName!=="Token"||token.uuid!==target.tokenUuid||actor?.uuid!==target.actor.uuid||
  actor.documentName!=="Actor")throw Error("action-results-target-changed");
 const current=arSelected();
 if(current.tokenUuid!==token.uuid||current.actor.uuid!==actor.uuid)throw Error("action-results-target-changed");
 return actor;
}
function arHealth(actor){
 const h=actor?.system?.attributes?.hp,traits=actor?.system?.traits;
 if(game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules?.useWoundsAndVigor!==false||
  !["character","npc"].includes(actor?.type)||![h?.value,h?.max,h?.temp,h?.nonlethal].every(arInt)||
  h.max<1||h.value>h.max||h.temp<0||h.nonlethal<0||actor.statuses?.has?.("dead")||
  String(traits?.regen??"").trim())throw Error("action-results-hp-review");
 return {actorUuid:actor.uuid,hp:h.value,max:h.max,temp:h.temp,nonlethal:h.nonlethal};
}
function arExpected(s,plan){
 const channels=plan.mixed?[[false,plan.lethal],[true,plan.nonlethal]]:[[plan.asNonlethal===true,plan.total]];
 let next={...s};
 for(const [nl,v] of channels){
  if(!arInt(v)||v<0)throw Error("action-results-invalid-hp");
  const nonlethal=nl?Math.min(next.max-next.nonlethal,v):0;
  if(nonlethal<0)throw Error("action-results-nonlethal-review");
  const left=v-nonlethal,temp=Math.min(next.temp,left);
  next={...next,hp:next.hp-left+temp,temp:next.temp-temp,nonlethal:next.nonlethal+nonlethal};
 }
 return next;
}
function arPlan(d,actor){
 const card=arCard(d.message,d.index);
 if(d.channel==="hp"||d.channel==="ability"){
  if(AR_REG_STATUS!=="registered"||arDamage()?.isAvailable?.()!==true)throw Error("action-results-damage-unavailable");
  const parts=arParts(card.attacks[d.index],d.critical,d.ratio);
  if(!arDamage().hasAbilityCard(d.message,d.index))throw Error("action-results-no-ability-card");
  if(d.channel==="ability"){
   if(!parts.operations.length)throw Error("action-results-no-ability");
   if(d.critical&&arDamage().criticalImmunity?.(actor)===true)throw Error("action-results-critical-immunity-review");
   const preview=arApi().abilityDamage.preview({actor,operations:parts.operations});
   if(!preview.supported)throw Error(preview.reason);
   return {channel:"ability",operations:parts.operations,preview};
  }
  if(!parts.hp.length)throw Error("action-results-no-hp");
  const before=arHealth(actor),plan=arDamage().previewCard({actor,message:d.message,index:d.index,critical:d.critical,ratio:d.ratio,abilityHpOnly:true});
  if(!plan.supported||plan.targetKind!=="creature")throw Error(plan.reason??"action-results-hp-review");
  return {channel:"hp",before,plan,expected:arExpected(before,plan)};
 }
 const row=card.rows.find(r=>r.id===d.resultId&&r.kind===d.channel);
 const current=arGet(card.item,card.action).find(r=>r.id===d.resultId);
 if(!row||!arSame(row,current))throw Error("action-results-config-changed");
 if(row.kind==="condition"){
  arCondition(row.conditionId);
  if(arApi()?.conditions?.isAvailable?.()!==true)throw Error("action-results-condition-unavailable");
 }else if(!arApi()?.effectGroups?.listApprovedTemplates?.().includes(row.templateUuid))
  throw Error("action-results-template-approval-required");
 return {channel:row.kind,row,source:card.source};
}
function arLedger(){
 const r=game.settings.get(AR_NS,AR_LEDGER);
 if(!Array.isArray(r)||r.length>5000||r.some(x=>!arKey(x?.id)||!arId(x.actorUuid)||typeof x.key!=="string"||
  !["pending","applied","reviewed"].includes(x.state))||new Set(r.map(x=>x.id)).size!==r.length||
  new Set(r.map(x=>x.key)).size!==r.length)throw Error("action-results-invalid-ledger");
 return arClone(r);
}
async function arWrite(row){
 if(!arLeader())throw Error("action-results-gm-required");
 const next=arLedger().filter(r=>r.id!==row.id);
 if(next.length>=5000)throw Error("action-results-receipt-limit");
 next.push(row);await game.settings.set(AR_NS,AR_LEDGER,next);
 if(!arSame(arLedger(),next))throw Error("action-results-receipt-unconfirmed");
}
function arReceiptKey(d,actor){return JSON.stringify([d.message.id,d.index,actor.uuid,d.channel,d.resultId??null]);}
function arDurationSeconds(d){return d.value*{rounds:6,seconds:1,minutes:60,hours:3600,days:86400}[d.unit];}
async function arExecute(d,actor,p,id){
 if(p.channel==="ability"){
  const r=await arApi().abilityDamage.apply({actor,operations:p.operations,requestId:id});
  if(!r.supported)throw Error(r.reason);return r;
 }
 if(p.channel==="hp"){
  const r=await arDamage().applyMixedCard({actor,message:d.message,index:d.index,critical:d.critical,ratio:d.ratio,abilityHpOnly:true,adjudicated:true});
  if(!r.supported)throw Error(r.reason);
  const live=await fromUuid(actor.uuid),h=live?.system?.attributes?.hp;
  const actual={actorUuid:live?.uuid,hp:h?.value,max:h?.max,temp:h?.temp,nonlethal:h?.nonlethal};
  if(!arSame(actual,p.expected))throw Error("action-results-hp-unconfirmed");
  return {supported:true,before:p.before,after:actual};
 }
 if(p.channel==="condition"){
  const duration=p.row.duration.unit==="days"?{unit:"seconds",value:arDurationSeconds(p.row.duration)}:p.row.duration;
  const r=await arApi().conditions.apply({sourceUuid:p.source.itemUuid,key:"ar_"+id,conditionId:p.row.conditionId,targets:[actor.uuid],duration});
  if(r?.applied!==true||!r.results?.some(x=>x.targetUuid===actor.uuid))throw Error("action-results-condition-unconfirmed");
  return r;
 }
 const r=await arApi().effectGroups._createTemplateOutcome({sourceUuid:p.source.actorUuid,targetUuid:actor.uuid,
  templateUuid:p.row.templateUuid,key:"ar_"+id,outcomeId:"ar:"+id,duration:{seconds:arDurationSeconds(p.row.duration),expire:"elapsed"},stacking:{mode:"stack"}});
 if(r?.applied!==true)throw Error("action-results-effect-unconfirmed");
 return r;
}
async function arApply(d={}){
 if(!arLeader()||d.adjudicated!==true||AR_BUSY)return arFail("action-results-gm-required");
 AR_BUSY=true;let result,actor;
 try{
  const selected=arSelected();
  if(d.tokenUuid!==selected.tokenUuid||d.actorUuid!==selected.actor.uuid)throw Error("action-results-target-changed");
  actor=await arResolveTarget(selected);
  const key=arReceiptKey(d,actor),existing=arLedger().find(r=>r.key===key);
  if(existing)return existing.state==="applied"?{supported:true,duplicate:true}:arFail("action-results-pending-review");
  if(arLedger().some(r=>r.actorUuid===actor.uuid&&r.state==="pending"))throw Error("action-results-pending-review");
  const plan=arPlan(d,actor);
  if(!arSame(plan,d.expectedPlan))throw Error("action-results-plan-changed");
  const id=foundry.utils.randomID();
  if(!arKey(id)||arLedger().some(r=>r.id===id))throw Error("action-results-id-unavailable");
  const row={id,key,state:"pending",actorUuid:actor.uuid,tokenUuid:selected.tokenUuid,
   messageId:d.message.id,index:d.index,channel:d.channel,resultId:d.resultId??null,plan};
  await arWrite(row);
  actor=await arResolveTarget(selected);
  if(!arLeader()||!arSame(arPlan(d,actor),plan))throw Error("action-results-plan-changed");
  result=await arExecute(d,actor,plan,id);
  await arWrite({...row,state:"applied",result});
 }catch(e){return arFail(e.message);}
 finally{AR_BUSY=false;}
 if(d.channel==="hp"&&result?.before&&result?.after){
  try{await arApi()?.attackOutcomes?._reportControlledDamage?.({message:d.message,index:d.index,actorUuid:actor.uuid,before:result.before,after:result.after});}
  catch(e){console.warn("[PF1AE][ActionResults] Attack event requires review",e);}
 }
 return {supported:true,result};
}
async function arReview({id,actorUuid,expectedRecord,adjudicated=false}={}){
 if(!arLeader()||adjudicated!==true||AR_BUSY)return arFail("action-results-gm-required");
 AR_BUSY=true;
 try{
  const row=arLedger().find(r=>r.id===id&&r.actorUuid===actorUuid&&r.state==="pending");
  if(!row||expectedRecord!==undefined&&!arSame(row,expectedRecord))throw Error("review-record-changed");
  await arWrite({...row,state:"reviewed"});return {supported:true,reviewed:true};
 }catch(e){return arFail(e.message);}
 finally{AR_BUSY=false;}
}
const arEscape=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
function arNode(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);return n;}
function arWarn(r){if(r?.supported===false)globalThis.ui?.notifications?.warn?.("PF1AE — "+r.reason);}
function arButton(label,fn,css=""){
 const b=arNode("button",label);b.type="button";b.className=css;
 b.addEventListener("click",async e=>{e.preventDefault();e.stopImmediatePropagation();if(b.disabled)return;b.disabled=true;
  try{arWarn(await fn());}catch(err){arWarn(arFail(err.message));}finally{b.disabled=false;}},true);
 return b;
}
const arWhen=w=>w==="hit"?arText("Si l’attaque touche","On hit"):w==="failedSave"?arText("Si le JdS est raté","On failed save"):arText("Application manuelle","Manual application");
const arUnits={rounds:["round(s)","round(s)"],seconds:["seconde(s)","second(s)"],minutes:["minute(s)","minute(s)"],hours:["heure(s)","hour(s)"],days:["jour(s)","day(s)"]};
async function arClick(d){
 if(!arLeader())return arFail("action-results-gm-required");
 const target=arSelected(),actor=target.actor,plan=arPlan(d,actor);
 let detail;
 if(plan.channel==="ability")detail=plan.preview.rows.map(r=>arText(...arNames[r.ability])+": "+r.amount+(r.immune?arText(" (immunité)"," (immune)"):"")).join(", ");
 else if(plan.channel==="hp")detail=plan.plan.total+" "+arText("dégâts aux PV","HP damage");
 else detail=plan.row.name+" — "+plan.row.duration.value+" "+arText(...arUnits[plan.row.duration.unit])+" — "+arWhen(plan.row.when);
 const dialog=globalThis.foundry?.applications?.api?.DialogV2;
 if(typeof dialog?.confirm!=="function")return arFail("action-results-confirmation-unavailable");
 const ok=await dialog.confirm({window:{title:arText("Appliquer le résultat","Apply action result")},
  content:"<p>"+arEscape(actor.name??actor.uuid)+" — "+arEscape(detail)+"</p><p>"+arEscape(arText("Confirme la touche, le résultat de sauvegarde et l’éligibilité de cette cible. Aucun nouveau jet.","Confirm the hit, save result and eligibility of this target. No new roll."))+"</p>",rejectClose:false});
 if(ok!==true)return {supported:true,cancelled:true};
 const r=await arApply({...d,actorUuid:actor.uuid,tokenUuid:target.tokenUuid,expectedPlan:plan,adjudicated:true});
 if(r.supported)globalThis.ui?.notifications?.info?.(r.duplicate?arText("Déjà appliqué à cette cible.","Already applied to this target."):arText("Résultat traité.","Result resolved."));
 return r;
}
function arRenderChat(message,html){
 const root=html?.querySelector?html:html?.[0];if(!root?.querySelectorAll||typeof document==="undefined")return;
 // Guard existing combined native buttons even when the optional service
 // is disabled or historical IDs cannot be registered.
 for(const b of root.querySelectorAll('[data-action="applyDamage"]')){
  const raw=b.closest?.("[data-index]")?.dataset?.index,index=raw==null&&message.systemRolls?.attacks?.length===1?0:
   /^\d+$/.test(raw??"")?Number(raw):undefined;
  if(!arDamage()?.hasAbilityCard?.(message,index))continue;
  b.disabled=true;b.title=arText("Total combiné : utiliser les boutons séparés.","Combined total: use separate buttons.");
  if(b.dataset.pf1aeResultSplit==="true")continue;b.dataset.pf1aeResultSplit="true";
  if(!arLeader()||AR_REG_STATUS!=="registered")continue;
  try{
   const args=arDamage().cardButtonArgs(message,b);
   if(!args||args.index!==index)continue;
   arCard(message,index);
   const parts=arParts(message.systemRolls.attacks[index],args.critical,args.ratio),wrap=arNode("div");
   wrap.className="pf1ae-result-split";
   const variant=(args.critical?arText(" critique"," critical"):"")+(args.ratio===0.5?" ½":"");
   if(parts.hp.length)wrap.append(arButton(arText("Appliquer PV","Apply HP")+variant+" ("+parts.hpRaw+")",()=>arClick({...args,channel:"hp"}),b.className));
   if(parts.operations.length)wrap.append(arButton(arText("Appliquer affaiblissement","Apply ability damage")+variant+" ("+parts.operations.map(o=>o.amount+" "+arText(...arNames[o.ability])).join(", ")+")",()=>arClick({...args,channel:"ability"}),b.className));
   b.after(wrap);b.hidden=true;
  }catch(e){console.warn("[PF1AE][ActionResults] Mixed card review",e);}
 }
 if(!arEnabled()||message.isContentVisible===false||root.querySelector(".pf1ae-action-results-card"))return;
 try{
  const attacks=arList(message.systemRolls?.attacks)??[],first=arCard(message,attacks.length?0:null);
  if(!first.rows.length)return;
  const section=arNode("section");section.className="pf1ae-action-results-card";
  section.append(arNode("h4",arText("Résultats de l’action","Action results")));
  for(const index of attacks.length?attacks.map((_,i)=>i):[null]){
   if(attacks.length>1)section.append(arNode("strong",arText("Attaque ","Attack ")+(index+1)));
   for(const kind of ["effect","condition"]){
    for(const row of first.rows.filter(r=>r.kind===kind)){
     const b=arButton(arText("Appliquer ","Apply ")+row.name,()=>arClick({message,index,channel:kind,resultId:row.id}));
     b.title=arWhen(row.when)+" — "+row.duration.value+" "+arText(...arUnits[row.duration.unit]);b.disabled=!arLeader();
     section.append(b);
    }
   }
  }
  (root.querySelector(".message-content")??root).append(section);
 }catch(e){console.debug("[PF1AE][ActionResults] Card not eligible",e.message);}
}
function arActionSheet(sheet){
 const c=globalThis.pf1?.applications?.component;
 return [c?.ItemActionSheet,c?.ActionSheet].some(cls=>typeof cls==="function"&&sheet instanceof cls)||
  ["ItemActionSheet","ActionSheet"].includes(sheet?.constructor?.name);
}
function arResultTab(root){
 const tabs=[...root.querySelectorAll(".tab[data-tab]")].filter(t=>!t.closest("nav, .tabs, .sheet-navigation"));
 const exact=tabs.filter(t=>["results","result","damage"].includes(t.dataset.tab));
 if(exact.length===1)return exact[0];
 const nav=[...root.querySelectorAll("[data-tab]")].filter(n=>n.closest("nav, .tabs, .sheet-navigation")&&/^(results?|résultats?)$/i.test(n.textContent.trim()));
 const key=nav.length===1?nav[0].dataset.tab:null;
 return key?tabs.find(t=>t.dataset.tab===key)??null:null;
}
function arAnchor(tab){
 // Only insert after the last native damage instance in the Results tab.
 // If no instances exist, append to that exact tab. No guessed other tab.
 const inputs=[...tab.querySelectorAll("input[name]")].filter(n=>/^damage\.(parts|critParts)\.\d+\.formula$/.test(n.name.replace(/\[([a-zA-Z0-9]+)\]/g,".$1")));
 const last=inputs.at(-1);
 if(!last)return null;
 let child=last;while(child.parentElement&&child.parentElement!==tab)child=child.parentElement;
 return child.parentElement===tab?child:null;
}
async function arEdit(sheet,item,action,kind,old,rows){
 const dialog=globalThis.foundry?.applications?.api?.DialogV2;
 if(typeof dialog?.prompt!=="function")return arFail("action-results-dialog-unavailable");
 const field=(name,label,content)=>'<label>'+arEscape(label)+' '+content+'</label><br>';
 const opts=(values,selected)=>values.map(([id,label])=>'<option value="'+arEscape(id)+'" '+(id===selected?"selected":"")+'>'+arEscape(label)+'</option>').join("");
 const conditions=arConditions(),defaults=action.hasAttack?"hit":action.hasSave?"failedSave":"manual";
 let content=field("when",arText("Déclencheur","Trigger"),'<select name="when">'+opts(["hit","failedSave","manual"].map(w=>[w,arWhen(w)]),old?.when??defaults)+'</select>');
 if(kind==="condition"){
  content+=field("conditionId",arText("État préjudiciable","Condition"),'<select name="conditionId">'+opts(conditions.map(c=>[c.id,game.i18n.localize?.(c.name)??c.name]),old?.conditionId)+'</select>');
 }else{
  const actor=item.actor??item.parent;
  const models=[...(arList(actor.items)??[]).filter(i=>i.type==="buff"),...(arList(actor.effects)??[])].filter(i=>arId(i.uuid));
  const owned=models.some(i=>i.uuid===old?.templateUuid);
  content+=field("templateChoice",arText("Modèle de la source","Source template"),'<select name="templateChoice">'+
   opts([["",arText("Autre modèle (UUID ci-dessous)","Other template (UUID below)")],...models.map(i=>[i.uuid,i.name])],owned?old.templateUuid:"")+'</select>');
  content+=field("templateUuid",arText("UUID du Buff de compendium","Compendium Buff UUID"),
   '<input name="templateUuid" value="'+arEscape(owned?"":old?.templateUuid??"")+'">');
 }
 content+=field("value",arText("Durée","Duration"),'<input name="value" type="number" min="1" value="'+(old?.duration.value??1)+'">');
 content+=field("unit",arText("Unité","Unit"),'<select name="unit">'+opts(Object.entries(arUnits).map(([id,label])=>[id,arText(...label)]),old?.duration.unit??"rounds")+'</select>');
 const data=await dialog.prompt({window:{title:kind==="effect"?arText("Effet","Effect"):arText("État préjudiciable","Condition")},content,
  ok:{label:arText("Enregistrer","Save"),callback:(_e,b)=>{const f=b.form.elements;
   return {when:f.namedItem("when").value,conditionId:f.namedItem("conditionId")?.value,templateUuid:f.namedItem("templateChoice")?.value||f.namedItem("templateUuid")?.value,
    duration:{value:Number(f.namedItem("value").value),unit:f.namedItem("unit").value}};}},rejectClose:false,modal:true});
 if(!data)return {supported:true,cancelled:true};
 let row={id:old?.id??foundry.utils.randomID(),kind,when:data.when,duration:data.duration};
 if(kind==="condition"){const c=arCondition(data.conditionId);row={...row,conditionId:c.id,name:game.i18n.localize?.(c.name)??c.name};}
 else{const template=await fromUuid(data.templateUuid?.trim());if(!template)throw Error("action-results-template-unavailable");row={...row,templateUuid:template.uuid,name:template.name};}
 const next=rows.filter(r=>r.id!==row.id);next.push(row);
 const result=await arSave({item,action,rows:next,expectedRows:rows,adjudicated:true});if(result.supported)sheet.render?.(false);
 return result;
}
function arRenderSheet(sheet,html){
 if(!arEnabled()||!arActionSheet(sheet)||typeof document==="undefined")return;
 const root=html?.querySelector?html:html?.[0],action=sheet.action,item=sheet.item??action?.item;
 if(!root?.querySelector)return;
 try{
  const rows=arGet(item,action),tab=arResultTab(root);
  if(!tab){AR_UI_STATUS="results-tab-unverified";return;}
  root.querySelector(".pf1ae-action-results-editor")?.remove();
  const panel=arNode("div");panel.className="pf1ae-action-results-editor";
  const editable=arLeader()&&sheet.isEditable!==false;
  for(const kind of ["effect","condition"]){
   const box=arNode("fieldset"),legend=arNode("legend",kind==="effect"?arText("Effet","Effect"):arText("État préjudiciable","Condition"));
   box.append(legend);
   for(const row of rows.filter(r=>r.kind===kind)){
    const line=arNode("div");line.className="flexrow";
    line.append(arNode("span",row.name+" — "+row.duration.value+" "+arText(...arUnits[row.duration.unit])));
    if(editable)line.append(arButton(arText("Modifier","Edit"),()=>arEdit(sheet,item,action,kind,row,rows)),
     arButton(arText("Supprimer","Remove"),async()=>{const r=await arSave({item,action,rows:rows.filter(x=>x.id!==row.id),expectedRows:rows,adjudicated:true});if(r.supported)sheet.render?.(false);return r;}));
    box.append(line);
   }
   if(editable)box.append(arButton(arText("Ajouter","Add"),()=>arEdit(sheet,item,action,kind,null,rows)));
   panel.append(box);
  }
  const anchor=arAnchor(tab);if(anchor)anchor.after(panel);else tab.append(panel);
  AR_UI_STATUS=anchor?"after-native-damage":"results-tab-end";
 }catch(e){AR_UI_STATUS=e.message;console.warn("[PF1AE][ActionResults] Sheet render",e);}
}
Hooks.once("init",()=>{
 arSettings();Hooks.on("pf1PreDisplayActionUse",arCapture);
 Hooks.on("renderItemActionSheet",arRenderSheet);
 Hooks.on("renderApplication",arRenderSheet);Hooks.on("renderApplicationV2",arRenderSheet);
 Hooks.on("renderChatMessageHTML",arRenderChat);Hooks.on("renderChatMessage",arRenderChat);
});
Hooks.once("ready",()=>{
 const mod=arMod();if(!mod)return;mod.api??={};
 mod.api.actionResults=Object.freeze({isAvailable:arLeader,inspect:arGet,configure:arSave,
  plan:(d,actor)=>{try{return {supported:true,plan:arPlan(d,actor)}}catch(e){return arFail(e.message)}},
  apply:arApply,receipts:()=>game.user?.isGM?arLedger():[],reviewPending:arReview,
  diagnostic:()=>({registry:AR_REG_STATUS,registered:[...AR_REGISTERED.entries()],sheet:AR_UI_STATUS})});
});
