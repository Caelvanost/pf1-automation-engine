/**
 * PF1AE equipped object targeting — Foundry 13 / PF1 11.11.
 * Explicit GM-local selection, native Item durability only.
 * Never redirect to the wearer on a stale/invalid target or failed write.
 */
const EO_NS="pf1-automation-engine",EO_RECEIPTS="equippedObjectDamageReceipts";
const EO_EVENTS=["objectDamage:applied","objectDamage:broken","objectDamage:destroyed"];
const eoMod=()=>game.modules.get(EO_NS);
const eoDamage=()=>eoMod()?.api?.damageResolution;
const eoAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 game.user?.isGM===true&&eoMod()?.api?.generic?.isLeader?.()===true&&eoDamage()?.isAvailable?.()===true;
const eoText=(fr,en)=>String(game.i18n?.lang??"en").toLowerCase().startsWith("fr")?fr:en;
const eoEscape=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const eoFail=reason=>({supported:false,reason});
const eoInt=Number.isSafeInteger;
const eoId=x=>typeof x==="string"&&x.length>0&&x.length<=400;
const eoArray=x=>Array.isArray(x)?x:x?.contents??(typeof x?.values==="function"?[...x.values()]:[]);
let EO_TARGET=null,EO_BUSY=false;
function eoWarn(reason){globalThis.ui?.notifications?.warn?.("PF1AE — "+eoText("Objet : ","Object: ")+reason);}
function eoNotify(message){globalThis.ui?.notifications?.info?.(message);}
function eoReceipts(){
 const rows=game.settings.get(EO_NS,EO_RECEIPTS);
 if(!Array.isArray(rows)||rows.length>2000||rows.some(r=>!eoId(r?.id)||!eoId(r.itemUuid)||
  !["pending","applied","reviewed"].includes(r.state))||new Set(rows.map(r=>r.id)).size!==rows.length)
  throw Error("object-invalid-receipts");
 return JSON.parse(JSON.stringify(rows));
}
async function eoSaveReceipt(row){
 if(!eoAvailable())throw Error("object-gm-required");
 const rows=eoReceipts().filter(r=>r.id!==row.id);
 // Never discard uncertain writes to make room.
 while(rows.length>=2000){const index=rows.findIndex(r=>r.state!=="pending");if(index<0)throw Error("object-receipt-limit");rows.splice(index,1);}
 rows.push(row);
 await game.settings.set(EO_NS,EO_RECEIPTS,rows);
 if(!eoSame(eoReceipts(),rows))throw Error("object-receipt-write-unconfirmed");
}
function eoPending(itemUuid){return eoReceipts().some(r=>r.itemUuid===itemUuid&&r.state==="pending");}
async function eoReviewPending({id,itemUuid,adjudicated=false,expectedRecord}={}){
 if(!eoAvailable()||adjudicated!==true||EO_BUSY)return eoFail("object-gm-required");
 EO_BUSY=true;
 try{
  const row=eoReceipts().find(r=>r.id===id&&r.itemUuid===itemUuid&&r.state==="pending");
  if(!row)return eoFail("object-no-pending-receipt");
  if(expectedRecord!==undefined&&JSON.stringify(row)!==JSON.stringify(expectedRecord))return eoFail("review-record-changed");
  await eoSaveReceipt({...row,state:"reviewed",reason:"gm-acknowledged-uncertain-write"});
  return {supported:true,reviewed:true};
 }catch(e){return eoFail(e.message);}finally{EO_BUSY=false;}
}
function eoSubscriptions(actor,type){
 if(!EO_EVENTS.includes(type))return [];
 return eoArray(actor?.items).flatMap(item=>{
  const calls=eoArray(item.scriptCalls??item.system?.scriptCalls).filter(c=>c?.category==="postUse"&&c.name==="PF1AE:"+type);
  return calls.length===1&&typeof calls[0].execute==="function"?[{item,call:calls[0]}]:[];
 });
}
function eoApproved(actor,item,call){
 // Execute on elected GM only, with the existing exact-content approval
 // for any player-owned source. Never execute arbitrary remote code.
 try{
  const users=eoArray(game.users);
  if(!game.users||users.some(u=>!u.isGM)&&(typeof actor.testUserPermission!=="function"||typeof item.testUserPermission!=="function"))return false;
  const owned=users.some(u=>!u.isGM&&(actor.testUserPermission?.(u,"OWNER")===true||item.testUserPermission?.(u,"OWNER")===true));
  return !owned||eoMod()?.api?.scriptApprovals?.check?.(actor,item,call)?.approved===true;
 }catch(_){return false;}
}
async function eoEmit(event,source,message){
 const result={delivered:0,refused:0,failed:0};
 if(!eoAvailable())return {...result,reason:"object-gm-required"};
 const actor=await fromUuid(source.actorUuid),attack=await fromUuid(source.itemUuid);
 if(actor?.documentName!=="Actor"||actor.uuid!==source.actorUuid||attack?.documentName!=="Item"||
  (attack.actor??attack.parent)?.uuid!==actor.uuid||
  !eoArray(attack.actions??attack.system?.actions).some(a=>(a.id??a._id)===source.actionId)||
  game.messages?.get?.(message.id)!==message)
  return {...result,reason:"object-event-source-unverified"};
 const kinds=["objectDamage:applied"];
 if(event.newlyBroken)kinds.push("objectDamage:broken");
 if(event.destroyed)kinds.push("objectDamage:destroyed");
 for(const type of kinds){
  const payload=Object.freeze({...event,type});
  try{Hooks.callAll?.("pf1aeObjectDamage",payload);}catch(e){result.failed++;}
  for(const {item,call} of eoSubscriptions(actor,type)){
   if(!eoAvailable()||!eoApproved(actor,item,call)){result.refused++;continue;}
   try{await call.execute({action:null},{event:payload,api:eoMod()?.api?.equippedObjects});result.delivered++;}
   catch(e){result.failed++;console.error("[PF1AE][EquippedObjects] Script Call failed",item.uuid,e);}
  }
 }
 return result;
}
function eoSnapshot(item,actor){
 if(item?.documentName!=="Item"||!eoId(item.uuid)||!eoId(actor?.uuid)||
  (item.actor??item.parent)?.uuid!==actor.uuid||actor.items?.get?.(item.id)!==item||
  item.isPhysical!==true||item.system?.equipped!==true||item.inContainer===true||item.system.quantity!==1)
  throw Error("object-not-single-equipped-item");
 if(item.system.artifact===true)throw Error("object-artifact-review");
 const h=item.system.hp,hardness=item.system.hardness?.total;
 const raw=item.toObject?.()?.system?.hp;
 // PF1 11.11 may omit default-valued fields from the serialized source.
 // Verified in-game: hp source {base:35}, prepared {base:35,offset:0,max:35,value:35}.
 // Only treat an absent offset as zero when the prepared object is intact.
 const sourceOffset=raw?.offset;
 const defaultOffset=raw&&typeof raw==="object"&&!Array.isArray(raw)&&
  !Object.hasOwn(raw,"offset")&&eoInt(raw.base)&&raw.base>=0&&raw.base===h?.base&&
  h?.offset===0&&h.value===h.max;
 if(![h?.value,h?.max,h?.offset,hardness].every(eoInt)||h.max<=0||h.value<0||
  h.value>h.max||hardness<0||(!defaultOffset&&(!eoInt(sourceOffset)||sourceOffset!==h.offset))||h.value!==h.max+h.offset)
  throw Error("object-native-durability-unverified");
 if(typeof item.isBroken!=="boolean")throw Error("object-native-broken-unverified");
 return {itemUuid:item.uuid,actorUuid:actor.uuid,itemId:item.id,hp:h.value,maxHp:h.max,offset:h.offset,hardness,
  broken:item.isBroken,name:item.name};
}
function eoInspect(actor){
 const entries=[];
 for(const item of eoArray(actor?.items)){
  try{
   const snapshot=eoSnapshot(item,actor);
   const reason=snapshot.hp===0?"object-destroyed":eoPending(snapshot.itemUuid)?"object-pending-review":null;
   entries.push({itemId:item.id,name:item.name,eligible:!reason,reason,snapshot});
  }catch(e){entries.push({itemId:item?.id,name:item?.name,eligible:false,reason:e.message});}
 }
 return entries;
}
function eoList(actor){
 return eoInspect(actor).filter(e=>e.eligible).map(e=>e.snapshot);
}
function eoReason(reason){
 switch(reason){
  case "object-not-single-equipped-item":return eoText("Objet non physique, non équipé, en pile ou identité non vérifiée","Not physical, equipped as a single item, or verified identity");
  case "object-artifact-review":return eoText("Artefact : arbitrage MJ requis","Artifact: GM review required");
  case "object-native-durability-unverified":return eoText("PV ou solidité natifs non vérifiés","Native HP or hardness not verified");
  case "object-native-broken-unverified":return eoText("État Brisé natif non vérifié","Native Broken status not verified");
  case "object-destroyed":return eoText("Objet détruit","Destroyed item");
  case "object-pending-review":return eoText("Application antérieure à vérifier dans le centre MJ","Previous application requires GM review");
  default:return reason;
 }
}
function eoToken(token){
 const doc=token?.document??token;
 if(doc?.documentName!=="Token"||!eoId(doc.uuid)||!eoId(doc.actor?.uuid))
  throw Error("object-invalid-token");
 return doc;
}
function eoSelect({token,itemId,adjudicated=false}={}){
 try{
  if(!eoAvailable()||!adjudicated||EO_BUSY)throw Error("object-gm-required");
  const doc=eoToken(token),actor=doc.actor,item=actor.items?.get?.(itemId),s=eoSnapshot(item,actor);
  if(s.hp===0)throw Error("object-destroyed");
  if(eoPending(s.itemUuid))throw Error("object-pending-review");
  EO_TARGET={tokenUuid:doc.uuid,actorUuid:actor.uuid,itemUuid:item.uuid,itemId:item.id,review:false};
  eoNotify(eoText("Cible d'équipement : ","Equipped target: ")+s.name);
  return {supported:true,target:{...EO_TARGET},item:s};
 }catch(e){return eoFail(e.message);}
}
function eoClear(){
 if(EO_BUSY)return eoFail("object-application-busy");
 EO_TARGET=null;
 return {supported:true};
}
async function eoResolve(expected=EO_TARGET){
 if(!eoAvailable()||!expected||EO_TARGET!==expected)throw Error("object-target-unavailable");
 if(expected.review)throw Error("object-pending-review-clear-target");
 const tokens=globalThis.canvas?.tokens?.controlled??[];
 if(tokens.length!==1||eoToken(tokens[0]).uuid!==expected.tokenUuid)
  throw Error("object-select-original-token-or-clear-target");
 const doc=await fromUuid(expected.tokenUuid);
 if(EO_TARGET!==expected||doc?.uuid!==expected.tokenUuid||doc.documentName!=="Token"||
  doc.actor?.uuid!==expected.actorUuid)throw Error("object-target-changed");
 const item=doc.actor.items?.get?.(expected.itemId);
 if(item?.uuid!==expected.itemUuid)throw Error("object-target-changed");
 const snapshot=eoSnapshot(item,doc.actor);
 if(snapshot.hp===0)throw Error("object-destroyed-clear-target");
 if(eoPending(snapshot.itemUuid))throw Error("object-pending-review");
 return {item,actor:doc.actor,snapshot};
}
function eoPreview(snapshot,args){
 return eoDamage().previewObjectCard({...args,hardness:snapshot.hardness,hp:snapshot.hp,maxHp:snapshot.maxHp});
}
const eoSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function eoChooseMultipliers(dialog,plan){
 if(typeof dialog?.prompt!=="function")throw Error("object-dialog-unavailable");
 const groups=plan.components?.filter(r=>r.raw>0&&Array.isArray(r.types))??[];
 if(!groups.length||groups.length>32)throw Error("object-material-groups-unavailable");
 const rows=groups.map((r,i)=>"<label>"+eoEscape(r.types.join(" + "))+" — "+r.raw+
  ' <select name="eo-scale-'+i+'"><option value="">'+eoText("Standard","Standard")+
  '</option><option value="0">0 ×</option><option value="0.5">0,5 ×</option><option value="1">1 ×</option><option value="2">2 ×</option></select></label>').join("<br>");
 return dialog.prompt({window:{title:eoText("Adapter les dégâts au matériau","Adjust damage for material")},
  content:"<p>"+eoText("Remplacer la réduction standard uniquement pour les groupes choisis, avant solidité. Ne pas doubler une réduction déjà intégrée au jet.","Override standard scaling only for selected groups, before hardness. Do not duplicate adjustments already included in the roll.")+"</p>"+rows,
  ok:{label:eoText("Recalculer","Recalculate"),callback:(_event,button)=>groups.flatMap((r,i)=>{
   const v=button.form.elements.namedItem("eo-scale-"+i)?.value;
   return v===""?[]:[{types:[...r.types],multiplier:Number(v)}];
  })},rejectClose:false,modal:true});
}
async function eoRouteCard({args,button,event,objectMultipliers=null,adjudicated=false}={}){
 if(!EO_TARGET)return eoFail("object-no-target");
 if(objectMultipliers!==null&&adjudicated!==true)return eoFail("object-material-adjudication-required");
 args=args?{...args,objectMultipliers:objectMultipliers===null?null:JSON.parse(JSON.stringify(objectMultipliers))}:args;
 if(EO_BUSY||button?.disabled){eoWarn("object-application-busy");return eoFail("object-application-busy");}
 if(!args||event?.shiftKey||event?.ctrlKey||event?.altKey||event?.metaKey){
  eoWarn(eoText("Carte ou clic non pris en charge. Annulez le ciblage pour utiliser le dialogue natif.","Unsupported card or modified click. Clear object targeting to use the native dialog."));
  return eoFail("object-card-review");
 }
 const target=EO_TARGET;
 EO_BUSY=true;if(button)button.disabled=true;
 try{
  const {snapshot}=await eoResolve(target);
  let plan=eoPreview(snapshot,args);
  if(!plan?.supported)throw Error(plan?.reason??"object-plan-unverified");
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof dialog?.wait!=="function")throw Error("object-dialog-unavailable");
  let choice,health;
  const summary=eoEscape(snapshot.name)+" — "+snapshot.hp+"/"+snapshot.maxHp+" PV; "+
   eoText("Solidité","Hardness")+" "+snapshot.hardness;
  // Optional per-hit material adjudication, followed by a second full
  // confirmation. It is never silently retained for the next attack.
  for(let stage=0;stage<2;stage++){
   health=plan.objectHealth;
   // Sunder permits sparing only if damage would take HP below zero.
   const buttons=health.destroyed&&plan.total>snapshot.hp?[
   {action:"spare",label:eoText("Laisser à 1 PV","Leave at 1 HP"),default:true},
   {action:"destroy",label:eoText("Détruire (0 PV)","Destroy (0 HP)")}
  ]:health.destroyed?[{action:"destroy",label:eoText("Détruire (0 PV)","Destroy (0 HP)"),default:true}]:[{action:"apply",label:eoText("Appliquer à l'objet","Apply to object"),default:true}];
   if(stage===0&&objectMultipliers===null&&plan.components?.some(r=>r.raw>0))
    buttons.push({action:"material",label:eoText("Adapter au matériau","Adjust for material")});
   buttons.push({action:"cancel",label:eoText("Annuler","Cancel")});
   choice=await dialog.wait({window:{title:eoText("Dégâts à l'objet équipé","Damage equipped object")},
   content:"<p><strong>"+summary+"</strong></p><p>"+eoText("Dégâts après défenses : ","Damage after defenses: ")+plan.total+
    " → "+health.remaining+"/"+snapshot.maxHp+" PV.</p>"+(objectMultipliers!==null?"<p>"+eoText("Exception de matériau arbitrée par le MJ.","GM-adjudicated material exception.")+"</p>":"")+"<p>"+eoText("Les PV de la créature ne seront pas modifiés.","The creature's HP will not be changed.")+"</p>",
   buttons,rejectClose:false,modal:true});
   if(!buttons.some(b=>b.action===choice)||choice==="cancel")return {supported:true,cancelled:true};
   if(choice!=="material")break;
   const rules=await eoChooseMultipliers(dialog,plan);
   if(!Array.isArray(rules))return {supported:true,cancelled:true};
   const refreshed=await eoResolve(target);
   if(!eoSame(refreshed.snapshot,snapshot)||!eoSame(eoPreview(snapshot,args),plan))throw Error("object-plan-changed");
   objectMultipliers=rules;args={...args,objectMultipliers:rules};
   plan=eoPreview(snapshot,args);
   if(!plan?.supported)throw Error(plan?.reason??"object-plan-unverified");
  }
  if(choice==="material")return eoFail("object-card-review");
  const live=await eoResolve(target),fresh=eoPreview(live.snapshot,args);
  if(!fresh?.supported||!eoSame(live.snapshot,snapshot)||!eoSame(fresh,plan))throw Error("object-plan-changed");
  const remaining=choice==="spare"?1:health.remaining;
  if(remaining>snapshot.hp||remaining<0)throw Error("object-plan-unverified");
  if(remaining===snapshot.hp){eoNotify(eoText("Aucun dégât à l'objet.","No damage to object."));return {supported:true,plan,remaining};}
  // Mark the local route uncertain before committing, so retries cannot
  // silently repeat an update whose result was not received.
  target.review=true;
  const offset=snapshot.offset-(snapshot.hp-remaining);
  const id=globalThis.foundry?.utils?.randomID?.();
  if(!eoId(id)||eoReceipts().some(r=>r.id===id))throw Error("object-event-id-unavailable");
  const source=plan.source,card=plan.card;
  if(!eoId(source?.actorUuid)||!eoId(source?.itemUuid)||!eoId(source?.actionId)||
   card?.messageId!==args.message.id||card.index!==args.index)throw Error("object-event-source-unverified");
  const row={id,state:"pending",itemUuid:snapshot.itemUuid,actorUuid:snapshot.actorUuid,tokenUuid:target.tokenUuid,
   source,card,objectMultipliers,before:snapshot.hp,after:remaining,hardness:snapshot.hardness,maxHp:snapshot.maxHp};
  await eoSaveReceipt(row);
  // Recheck identity and durability after the durable claim; the pending
  // receipt is ours, so do not call the general resolver which blocks it.
  const checkDoc=await fromUuid(target.tokenUuid),checkItem=checkDoc?.actor?.items?.get?.(target.itemId);
  const controlled=globalThis.canvas?.tokens?.controlled??[];
  if(!eoAvailable()||EO_TARGET!==target||controlled.length!==1||eoToken(controlled[0]).uuid!==target.tokenUuid||checkDoc?.actor?.uuid!==target.actorUuid||
   !eoSame(eoSnapshot(checkItem,checkDoc.actor),snapshot)||
   !eoSame(eoPreview(snapshot,args),plan))throw Error("object-plan-changed");
  const result=await checkItem.update({"system.hp.offset":offset});
  if(!result||result.uuid!==snapshot.itemUuid)throw Error("object-native-write-unconfirmed");
  const doc=await fromUuid(target.tokenUuid),item=doc?.actor?.items?.get?.(target.itemId);
  if(doc?.actor?.uuid!==target.actorUuid||item?.uuid!==target.itemUuid)throw Error("object-native-write-unconfirmed");
  // A destroyed item can be automatically unequipped by PF1. Verify native
  // durability directly here, not the pre-application equipped predicate.
  const h=item.system?.hp;
  if(h?.value!==remaining||h.max!==snapshot.maxHp||h.offset!==offset||
   item.toObject?.()?.system?.hp?.offset!==offset||item.system?.hardness?.total!==snapshot.hardness)
   throw Error("object-native-write-unconfirmed");
  if(typeof item.isBroken!=="boolean")throw Error("object-native-broken-unverified");
  const destroyed=remaining===0,broken=item.isBroken===true;
  // Native isBroken is authoritative for mechanical state; separately
  // report the rules threshold and do not duplicate native penalties.
  const thresholdBroken=remaining>0&&remaining*2<=snapshot.maxHp;
  const brokenMismatch=!destroyed&&thresholdBroken&&!broken;
  const eventData={eventId:id,actorUuid:source.actorUuid,itemUuid:source.itemUuid,actionId:source.actionId,
   sourceMessageId:card.messageId,attackIndex:card.index,targetActorUuid:snapshot.actorUuid,
   targetItemUuid:snapshot.itemUuid,targetTokenUuid:target.tokenUuid,hpBefore:snapshot.hp,hpAfter:remaining,
   maxHp:snapshot.maxHp,hardness:snapshot.hardness,hardnessReduction:plan.hardnessReduction??null,
   damageApplied:snapshot.hp-remaining,resolvedDamage:plan.total,excessDamage:destroyed?Math.max(0,plan.total-snapshot.hp):0,
   spared:choice==="spare",brokenBefore:snapshot.broken,brokenAfter:broken,thresholdBroken,
   newlyBroken:!snapshot.broken&&broken&&!destroyed,destroyed,brokenMismatch};
  // Claim the notification before execution: interrupted delivery is never
  // replayed, and there is no second durability write after a script error.
  await eoSaveReceipt({...row,state:"applied",event:eventData});
  target.review=false;
  if(brokenMismatch)eoWarn(eoText("Seuil Brisé atteint mais état natif non confirmé ; vérifier la fiche.","Broken threshold reached but native state not confirmed; inspect sheet."));
  let notifications;
  try{notifications=await eoEmit(eventData,source,args.message);}catch(e){notifications={failed:1,reason:"object-event-dispatch-failed"};console.error(e);}
  eoNotify(snapshot.name+" : "+snapshot.hp+" → "+remaining+" / "+snapshot.maxHp+" PV"+
   (remaining===0?eoText(" — détruit"," — destroyed"):item.isBroken===true?eoText(" — brisé"," — broken"):""));
  return {supported:true,plan,remaining,broken,destroyed,event:eventData,notifications};
 }catch(e){eoWarn(e.message);return eoFail(e.message);}
 finally{EO_BUSY=false;if(button)button.disabled=false;}
}
async function eoChoose(hud,token){
 if(!eoAvailable()||EO_BUSY)return;
 try{
  const doc=eoToken(token),entries=eoInspect(doc.actor),items=entries.filter(e=>e.eligible).map(e=>e.snapshot);
  const excluded=entries.filter(e=>!e.eligible&&doc.actor.items?.get?.(e.itemId)?.system?.equipped===true);
  const diagnostics=(!items.length?"<p><strong>"+eoText("Aucun équipement éligible.","No eligible equipped item.")+"</strong></p>":"")+
   (excluded.length?"<details"+(!items.length?" open":"")+"><summary>"+eoText("Équipements exclus","Excluded equipment")+"</summary><ul>"+
    excluded.map(e=>"<li>"+eoEscape(e.name)+" — "+eoEscape(eoReason(e.reason))+"</li>").join("")+"</ul></details>":"");
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof dialog?.prompt!=="function")throw Error("object-dialog-unavailable");
  const active=EO_TARGET?.tokenUuid===doc.uuid;
  const label=eoText("Cibler un objet équipé","Target equipped item");
  const options=items.map(s=>'<option value="'+eoEscape(s.itemId)+'"'+(active&&EO_TARGET.itemId===s.itemId?' selected':'')+'>'+
   eoEscape(s.name)+' — '+s.hp+'/'+s.maxHp+' PV — '+eoText("solidité","hardness")+' '+s.hardness+'</option>').join("");
  const pick=await dialog.prompt({window:{title:label},content:'<p>'+eoEscape(doc.name??doc.actor.name)+'</p><select name="item">'+
   '<option value="">'+eoText("Annuler le ciblage d'équipement","Clear equipped item targeting")+'</option>'+options+'</select><p>'+
   eoText("Le ciblage reste actif pour ce token jusqu’à annulation. Une confirmation est demandée pour chaque application.",
   "Targeting remains active for this token until cleared. Each application is confirmed.")+'</p>'+diagnostics,
   ok:{label:eoText("Valider","Confirm"),callback:(_event,button)=>{
    // HTMLFormControlsCollection.item is a method, not the named field.
    const value=button?.form?.elements?.namedItem?.("item")?.value;
    if(typeof value!=="string")throw Error("object-invalid-selection");
    return value;
   }},rejectClose:false,modal:true});
  if(pick===null||pick===undefined)return;
   if(typeof pick!=="string")throw Error("object-invalid-selection");
  const r=pick===""?eoClear():eoSelect({token:doc,itemId:pick,adjudicated:true});
  if(!r.supported)eoWarn(r.reason);
  if(hud?.rendered)await hud.render({force:true});
 }catch(e){eoWarn(e.message);}
}
function eoRenderHUD(hud,html){
 if(!eoAvailable())return;
 const root=html?.querySelector?html:html?.[0]??hud.element;
 const col=root?.querySelector?.(".col.right")??root?.querySelector?.(".col.left");
 if(!col||col.querySelector(".pf1ae-equipped-object-target"))return;
 const token=hud.object;
 let doc;
 try{doc=eoToken(token);}catch(_){return;}
 const active=EO_TARGET?.tokenUuid===doc.uuid;
 const button=document.createElement("button");
 button.type="button";button.className="control-icon pf1ae-equipped-object-target"+(active?" active":"");
 const label=eoText("Cibler un objet équipé","Target equipped item");
 button.title=active?label+" — "+eoText("actif","active"):label;
 button.setAttribute("aria-label",button.title);
 button.setAttribute("aria-pressed",String(active));
 const icon=document.createElement("i");icon.className="fas fa-shield-alt";button.appendChild(icon);
 button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();void eoChoose(hud,token);});
 col.appendChild(button);
}
Hooks.once("init",()=>game.settings.register(EO_NS,EO_RECEIPTS,{scope:"world",config:false,restricted:true,type:Array,default:[]}));
Hooks.once("ready",()=>{
 const mod=eoMod();if(!mod)return;mod.api??={};
 mod.api.equippedObjects=Object.freeze({isAvailable:eoAvailable,hasTarget:()=>EO_TARGET!==null,
  target:()=>EO_TARGET?{...EO_TARGET}:null,list:actor=>eoAvailable()?eoList(actor):[],
  inspect:actor=>eoAvailable()?eoInspect(actor):[],
  select:eoSelect,clear:eoClear,routeCard:eoRouteCard,receipts:()=>eoAvailable()?eoReceipts():[],reviewPending:eoReviewPending,
  subscriptionNames:EO_EVENTS.map(t=>"PF1AE:"+t),listSubscriptions:actor=>EO_EVENTS.flatMap(type=>eoSubscriptions(actor,type).map(({item,call})=>({type,itemUuid:item.uuid,scriptId:call.id??call._id??null})))});
 Hooks.on("renderTokenHUD",eoRenderHUD);
 Hooks.on("canvasTearDown",()=>{if(!EO_BUSY)eoClear();});
});
