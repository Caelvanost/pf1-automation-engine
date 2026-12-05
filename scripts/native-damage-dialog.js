/**
 * Native ApplyDamage companion, PF1 11.11 / Foundry 13.
 * Read-only card preview; explicit separate commit after closing the
 * native dialog. Never modify PF1 form fields or its Actor accessor.
 */
const ND_NS="pf1-automation-engine",ND_SETTING="nativeDamagePreview",ND_LEDGER="nativeDamagePreviewReceipts";
const ndMod=()=>game.modules.get(ND_NS);
const ndApi=()=>ndMod()?.api;
const ndDamage=()=>ndApi()?.damageResolution;
const ndText=(fr,en)=>String(game.i18n?.lang??"").startsWith("fr")?fr:en;
const ndFail=reason=>({supported:false,reason});
const ndInt=Number.isSafeInteger;
const ndId=x=>typeof x==="string"&&x.length>0&&x.length<=400;
const ndArray=x=>Array.isArray(x)?x:typeof x?.values==="function"?[...x.values()]:null;
const ndSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ndAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 game.user?.isGM===true&&ndMod()?.active===true&&ndApi()?.generic?.isLeader?.()===true&&ndDamage()?.isAvailable?.()===true&&
 !game.modules.get("pf1-automate-damage")?.active&&!game.modules.get("pf1-improved-conditions")?.active;
const ndEnabled=()=>ndAvailable()&&game.settings.get(ND_NS,ND_SETTING)===true;
function ndBridgeReady(){
 const cls=globalThis.pf1?.applications?.ApplyDamage;
 return cls?._onApply?.pf1aeAttackDialogWrapped===true||cls?.prototype?._onApply?.pf1aeAttackDialogWrapped===true;
}
const ND_BUSY=new WeakSet(),ND_CONSUMED=new WeakSet();
let ND_WRITE=false;
function ndWarn(reason){globalThis.ui?.notifications?.warn?.("PF1AE — "+reason);}
function ndNative(app){
 const cls=globalThis.pf1?.applications?.ApplyDamage;
 return typeof cls==="function"&&app instanceof cls;
}
function ndGuardNativeApply(app){
 // Object mode must never silently become creature damage, even if a
 // native dialog was opened before the HUD selection. Healing is native.
 if(!ndNative(app))return true;
 if(ND_BUSY.has(app)||ND_CONSUMED.has(app)){ndWarn("native-preview-application-in-progress");return false;}
 if(ndApi()?.equippedObjects?.hasTarget?.()!==true)return true;
 if(app.isHealing===true||typeof app.value==="number"&&app.value<0)return true;
 ndWarn(ndText("Un équipement est ciblé. Utilise le bouton PF1AE ou annule le ciblage.","An equipped item is targeted. Use the PF1AE button or clear the target."));
 return false;
}
function ndContext(app){
 if(!ndNative(app)||!ndEnabled())throw Error("native-preview-unavailable");
 if(app.isHealing===true||app.asWounds===true||!Number.isFinite(app.value)||app.value<=0)throw Error("native-preview-not-standard-damage");
 const extra=app.extraOptions;
 const rawMessage=extra?.message;
 const message=typeof rawMessage==="string"?game.messages?.get?.(rawMessage.replace(/^ChatMessage\./,"")):rawMessage;
 const rawIndex=extra?.attackIndex,index=typeof rawIndex==="string"&&/^\d+$/.test(rawIndex)?Number(rawIndex):rawIndex;
 const element=extra?.element;
 let args=ndDamage()?.cardButtonArgs?.(message,element);
 // A native dialog may discard the originating DOM element. Only accept
 // explicit structured card options in that case, never infer from the
 // displayed damage total, multiplier, selected token or last attack.
 if(!element&&message&&ndInt(index)&&index>=0&&typeof extra?.isCritical==="boolean"&&[1,0.5].includes(extra?.ratio))
  args={message,index,critical:extra.isCritical,ratio:extra.ratio};
 if(!args||args.message!==message||args.index!==index||
  game.messages?.get?.(message.id)!==message||message.isContentVisible===false||
  extra.reference!=null&&extra.reference!==message.uuid)
  throw Error("native-preview-card-context-unverified");
 const targets=ndArray(app.targets);
 if(!targets?.length||targets.length>50)throw Error("native-preview-targets-unverified");
 const actors=targets.map(t=>t?.actor);
 if(actors.some(a=>a?.documentName!=="Actor"||!ndId(a.uuid))||new Set(actors.map(a=>a.uuid)).size!==actors.length)
  throw Error("native-preview-targets-unverified");
 return {args,actors};
}
function ndSnapshot(actor){
 const h=actor.system?.attributes?.hp,traits=actor.system?.traits;
 const rules=game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules;
 if(!["character","npc"].includes(actor.type)||rules?.useWoundsAndVigor!==false||
  ![h?.value,h?.max,h?.temp,h?.nonlethal].every(ndInt)||h.max<=0||h.value>h.max||h.temp<0||h.nonlethal<0||
  typeof actor.statuses?.has!=="function"||actor.statuses.has("dead")||
  actor.getFlag?.(ND_NS,"healthConditionsManual")===true||!traits||
  ![traits.living,traits.undead,traits.construct].includes(true))
  throw Error("native-preview-health-review");
 return {actorUuid:actor.uuid,hp:h.value,max:h.max,temp:h.temp,nonlethal:h.nonlethal};
}
function ndExpected(s,value,asNonlethal){
 if(!ndInt(value)||value<0)throw Error("native-preview-invalid-total");
 const nl=asNonlethal?Math.min(s.max-s.nonlethal,value):0;
 if(nl<0)throw Error("native-preview-nonlethal-review");
 const left=value-nl,temp=Math.min(s.temp,left);
 return {...s,hp:s.hp-left+temp,temp:s.temp-temp,nonlethal:s.nonlethal+nl};
}
function ndResources(actor){
 const h=actor?.system?.attributes?.hp;
 if(actor?.documentName!=="Actor"||![h?.value,h?.max,h?.temp,h?.nonlethal].every(ndInt))
  throw Error("native-preview-native-result-unverified");
 return {actorUuid:actor.uuid,hp:h.value,max:h.max,temp:h.temp,nonlethal:h.nonlethal};
}
async function ndActor(id){
 const actor=await fromUuid(id);
 if(actor?.documentName!=="Actor"||actor.uuid!==id)throw Error("native-preview-actor-changed");
 return actor;
}
function ndRows(){
 const rows=game.settings.get(ND_NS,ND_LEDGER);
 if(!Array.isArray(rows)||rows.length>2000||rows.some(r=>!ndId(r?.id)||!ndId(r.actorUuid)||
 !["pending","applied","reviewed"].includes(r.state))||new Set(rows.map(r=>r.id)).size!==rows.length)
  throw Error("native-preview-invalid-ledger");
 return JSON.parse(JSON.stringify(rows));
}
async function ndSave(row){
 if(!ndEnabled())throw Error("native-preview-unavailable");
 const rows=ndRows().filter(r=>r.id!==row.id);
 while(rows.length>=2000){const i=rows.findIndex(r=>r.state!=="pending");if(i<0)throw Error("native-preview-ledger-full");rows.splice(i,1);}
 rows.push(row);await game.settings.set(ND_NS,ND_LEDGER,rows);
 if(!ndSame(ndRows(),rows))throw Error("native-preview-receipt-unconfirmed");
}
function ndPending(id){return ndRows().some(r=>r.actorUuid===id&&r.state==="pending");}
async function ndReview({id,actorUuid,adjudicated=false,expectedRecord}={}){
 if(!ndEnabled()||adjudicated!==true||ND_WRITE)return ndFail("native-preview-review-not-authorized");
 ND_WRITE=true;
 try{
  const row=ndRows().find(r=>r.id===id&&r.actorUuid===actorUuid&&r.state==="pending");
  if(!row)return ndFail("native-preview-no-pending");
  if(expectedRecord!==undefined&&!ndSame(row,expectedRecord))return ndFail("review-record-changed");
  await ndSave({...row,state:"reviewed"});return {supported:true,reviewed:true};
 }catch(e){return ndFail(e.message);}finally{ND_WRITE=false;}
}
function ndMode(actor){
 const healing=ndApi()?.periodicHealing;
 if(healing?.handlesDamage?.(actor)===true)return "regeneration";
 // Do not guess the state of unconfigured regeneration.
 if(String(actor.system?.traits?.regen??"").trim())return "manual";
 return "standard";
}
function ndChannels(plan){
 const rows=plan.mixed?[[false,plan.lethal],[true,plan.nonlethal]]:[[plan.asNonlethal===true,plan.total]];
 if(rows.some(([,n])=>!ndInt(n)||n<0)||rows.reduce((n,[,v])=>n+v,0)!==plan.total)
  throw Error("native-preview-invalid-total");
 return rows.filter(([,n])=>n>0);
}
function ndPlan(actor,args){
 const plan=ndDamage().previewCard({...args,actor});
 if(!plan?.supported)throw Error(plan?.reason??"native-preview-plan-unverified");
 if(plan.targetKind!=="creature")throw Error("native-preview-target-review");
 ndChannels(plan);
 return plan;
}
function ndToken(actor){
 const tokens=globalThis.canvas?.tokens?.controlled??[];
 return tokens.length===1&&tokens[0].actor?.uuid===actor.uuid&&tokens[0].document?.uuid?tokens[0]:null;
}
function ndSelectedObject(actor){
 const objects=ndApi()?.equippedObjects,target=objects?.target?.(),token=ndToken(actor);
 if(!token||!target||target.tokenUuid!==token.document.uuid||target.actorUuid!==actor.uuid||target.review)
  throw Error("native-preview-object-target-mismatch");
 const item=objects.list(actor).find(i=>i.itemUuid===target.itemUuid);
 if(!item)throw Error("native-preview-object-target-mismatch");
 return {token,target,item};
}
function ndPreview(app){
 try{
  const {args,actors}=ndContext(app);
  const objectMode=ndApi()?.equippedObjects?.hasTarget?.()===true;
  const rows=actors.map(actor=>{
   try{
    if(objectMode){
     if(actors.length!==1)throw Error("native-preview-object-target-mismatch");
     const {item}=ndSelectedObject(actor);
     const plan=ndDamage().previewObjectCard({...args,hardness:item.hardness,hp:item.hp,maxHp:item.maxHp});
     return {actorUuid:actor.uuid,name:actor.name,mode:"object",item,plan};
    }
    return {actorUuid:actor.uuid,name:actor.name,mode:ndMode(actor),plan:ndPlan(actor,args)};
   }catch(e){return {actorUuid:actor.uuid,name:actor.name,plan:ndFail(e.message)};}
  });
  return {supported:true,args,actors,rows};
 }catch(e){return ndFail(e.message);}
}
async function ndApplyStandard(actor,args,plan,before){
 if(ND_WRITE)return ndFail("native-preview-write-busy");
 ND_WRITE=true;
 try{
  if(ndPending(actor.uuid))throw Error("native-preview-pending-review");
  const channels=ndChannels(plan);
  if(!channels.length)return {supported:true,zero:true};
  const id=globalThis.foundry?.utils?.randomID?.();
  if(!ndId(id)||ndRows().some(r=>r.id===id))throw Error("native-preview-id-unavailable");
  let row={id,actorUuid:actor.uuid,sourceMessageId:args.message.id,index:args.index,critical:args.critical,ratio:args.ratio,before,state:"pending"};
  await ndSave(row);
  let live=await ndActor(actor.uuid),current=before;
  if(!ndEnabled()||ndMode(live)!=="standard"||ndApi()?.equippedObjects?.hasTarget?.()===true||
   !ndSame(ndSnapshot(live),before)||!ndSame(ndPlan(live,args),plan))throw Error("native-preview-plan-changed");
  for(const [asNonlethal,value] of channels){
   if(!ndEnabled()||!ndSame(ndResources(live),current))throw Error("native-preview-health-changed");
   const expected=ndExpected(current,value,asNonlethal);
   const updated=await live.applyDamage(value,{asNonlethal,interactive:false,ratio:1,reduction:0});
   if(!updated||updated.uuid!==actor.uuid)throw Error("native-preview-native-result-unverified");
   live=await ndActor(actor.uuid);
   current=ndResources(live);
   if(!ndSame(current,expected))throw Error("native-preview-native-result-unverified");
  }
  row={...row,state:"applied",after:current};await ndSave(row);
  // Release the writer before invoking an action that can open a dialog.
  return {supported:true,before,after:current,receipt:row};
 }catch(e){return ndFail(e.message);}
 finally{ND_WRITE=false;}
}
async function ndApply(app,{adjudicated=false}={}){
 if(adjudicated!==true||!ndEnabled()||!ndBridgeReady()||app?.rendered!==true||
  ndApi()?.attackOutcomes?._isNativeApplying?.(app)===true||ND_BUSY.has(app)||ND_CONSUMED.has(app))return ndFail("native-preview-confirmation-required");
 ND_BUSY.add(app);
 try{
  const preview=ndPreview(app);
  if(!preview.supported||preview.actors.length!==1)return ndFail(preview.reason??"native-preview-single-target-required");
  const {args,actors:[actor],rows:[row]}=preview,plan=row.plan;
  if(!plan?.supported||row.mode==="manual")return ndFail(plan?.reason??"native-preview-regeneration-manual");
  const objectMode=row.mode==="object";
  const objects=ndApi()?.equippedObjects;
  const selected=objectMode?ndSelectedObject(actor):null;
  const before=objectMode?null:ndSnapshot(actor);
  if(!objectMode&&ndPending(actor.uuid))return ndFail("native-preview-pending-review");
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof dialog?.confirm!=="function"||typeof app.close!=="function")return ndFail("native-preview-confirmation-unavailable");
  const ok=await dialog.confirm({window:{title:ndText("Appliquer avec PF1AE","Apply with PF1AE")},
   content:ndText("<p>Utiliser le calcul de la carte PF1AE, et non les réglages du formulaire natif. La fenêtre native sera fermée sans appliquer ses valeurs.</p>",
   "<p>Use the PF1AE card calculation, not the native form adjustments. The native dialog will close without applying its values.</p>")+"<p>"+plan.total+" "+ndText("dégâts avant absorption par PV temporaires.","damage before temporary HP absorption.")+"</p>",rejectClose:false});
  if(ok!==true)return {supported:true,cancelled:true};
  const fresh=ndPreview(app);
  if(app.rendered!==true||ndApi()?.attackOutcomes?._isNativeApplying?.(app)===true||!fresh.supported||fresh.actors.length!==1||fresh.actors[0].uuid!==actor.uuid||
   fresh.args.message!==args.message||fresh.args.index!==args.index||fresh.args.critical!==args.critical||fresh.args.ratio!==args.ratio||
   fresh.rows[0].mode!==row.mode||!ndSame(fresh.rows[0].plan,plan)||
   (objectMode?!ndSame(ndSelectedObject(actor).target,selected.target)||!ndSame(ndSelectedObject(actor).item,selected.item):!ndSame(ndSnapshot(actor),before)))
   return ndFail("native-preview-plan-changed");
  // One dialog may only hand off once. Closing first prevents normal
  // submit and leaves the native wait() cancellation path in control.
  ND_CONSUMED.add(app);
  await app.close();
  if(app.rendered!==false)return ndFail("native-preview-close-unconfirmed");
  if(!ndEnabled())return ndFail("native-preview-unavailable");
  const live=await ndActor(actor.uuid);
  if(objectMode){
   const next=ndSelectedObject(live);
   if(!ndSame(next.target,selected.target)||!ndSame(next.item,selected.item))return ndFail("native-preview-object-target-mismatch");
   return objects.routeCard({args});
  }
  if(ndApi()?.equippedObjects?.hasTarget?.()===true||!ndSame(ndSnapshot(live),before)||!ndSame(ndPlan(live,args),plan)||ndMode(live)!==row.mode)
   return ndFail("native-preview-plan-changed");
  if(row.mode==="regeneration")return ndApi().periodicHealing.applyDamageCard({...args,actor:live,adjudicated:true});
  const result=await ndApplyStandard(live,args,plan,before);
  if(result.supported&&result.before&&result.after){
   try{result.attackOutcome=await ndApi()?.attackOutcomes?._reportControlledDamage?.({message:args.message,index:args.index,actorUuid:live.uuid,before:result.before,after:result.after});}
   catch(e){result.attackOutcome={processed:false,reason:"native-preview-event-review"};}
  }
  return result;
 }catch(e){return ndFail(e.message);}
 finally{ND_BUSY.delete(app);}
}
function ndElement(tag,text){
 const e=document.createElement(tag);if(text!=null)e.textContent=String(text);return e;
}
function ndButton(label,fn){
 const b=ndElement("button",label);b.type="button";
 b.addEventListener("click",async ev=>{ev.preventDefault();ev.stopPropagation();if(b.disabled)return;b.disabled=true;
  try{const r=await fn();if(r?.supported===false)ndWarn(r.reason);}catch(e){ndWarn(e.message);}finally{b.disabled=false;}});
 return b;
}
function ndLine(root,label,value){
 const p=ndElement("p");p.append(ndElement("strong",label+" : "),ndElement("span",value));root.append(p);
}
function ndTable(root,plan){
 const table=ndElement("table"),head=ndElement("tr");
 for(const name of [ndText("Type","Type"),ndText("Brut","Raw"),ndText("Après ratio","After ratio"),ndText("Adaptation","Adjustment"),ndText("Immunité","Immunity"),ndText("Résistance","Resistance"),ndText("Vulnérabilité","Vulnerability"),"RD / DR",ndText("Solidité","Hardness"),ndText("Final","Final")])head.append(ndElement("th",name));
 const thead=ndElement("thead");thead.append(head);table.append(thead);
 const body=ndElement("tbody");
 for(const r of plan.components??[]){
  const tr=ndElement("tr");
  for(const v of [(r.types??[]).join(" + ")+(r.nonlethal?" (NL)":""),r.raw,r.incoming,r.objectAdjustment??0,r.immune?ndText("Oui","Yes"):"—",r.resistance??0,r.vulnerabilityBonus??0,r.damageReduction??0,r.hardnessReduction??0,r.final])tr.append(ndElement("td",v));
  body.append(tr);
 }
 table.append(body);root.append(table);
 ndLine(root,ndText("Total PF1AE (avant PV temporaires)","PF1AE total (before temporary HP)"),plan.total);
 if(plan.mixed)ndLine(root,ndText("Létal / non létal","Lethal / nonlethal"),plan.lethal+" / "+plan.nonlethal);
 if(plan.criticalIgnored||plan.objectIgnored)ndLine(root,ndText("Dégâts écartés","Ignored damage"),plan.objectIgnored??plan.criticalIgnored);
 if(plan.objectHealth)ndLine(root,ndText("PV de l’objet après dégâts","Object HP after damage"),plan.objectHealth.remaining+" / "+plan.objectHealth.max);
}
async function ndExceptions(app,actor){
 const {args}=ndContext(app);
 const dialog=globalThis.foundry?.applications?.api?.DialogV2;
 if(typeof dialog?.prompt!=="function")return ndFail("native-preview-confirmation-unavailable");
 const listed=ndDamage().listExceptions();
 if(!listed?.supported)return listed??ndFail("native-preview-exceptions-unavailable");
 const saved=listed.entries.find(x=>x.actorUuid===actor.uuid&&x.messageUuid===args.message.uuid&&x.index===args.index);
 const prior=saved?.exceptions??{};
 const names=["ignoreImmunity","ignoreVulnerability","ignoreResistance","ignoreDamageReduction","ignoreHardness","ignoreCriticalImmunity"];
 const attack=args.message.systemRolls.attacks[args.index];
 const ids=[...new Set([...attack.damage,...(attack.critDamage??[])].flatMap(r=>ndArray(r.damageType?.types)??[]))].filter(x=>typeof x==="string").sort();
 const esc=s=>String(s).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 const eligible=(id,i)=>{
  if(["positive","negative"].includes(id))return false;
  const entry=globalThis.pf1?.registry?.damageTypes?.get?.(id);
  if(i===2)return entry?.category==="energy"&&entry.isModifier===false;
  if(i===3||i===4)return entry?.isModifier!==true;
  return true;
 };
 const labels=[ndText("Ignorer immunités","Ignore immunities"),ndText("Ignorer vulnérabilités","Ignore vulnerabilities"),ndText("Ignorer résistances","Ignore resistances"),ndText("Ignorer RD","Ignore DR"),ndText("Ignorer solidité","Ignore hardness"),ndText("Ignorer immunité aux critiques","Ignore critical immunity")];
 const html=names.map((k,i)=>i===5?'<label><input type="checkbox" name="'+k+'" '+(prior[k]===true?"checked":"")+'> '+labels[i]+"</label>":
  '<label>'+labels[i]+'<select multiple name="'+k+'">'+(i===3||i===4?'<option value="__all__" '+(prior[k]===true?"selected":"")+'>'+ndText("Toutes","All")+'</option>':"")+
  ids.map((id,j)=>eligible(id,i)?'<option value="id-'+j+'" '+(Array.isArray(prior[k])&&prior[k].includes(id)?"selected":"")+'>'+esc(id)+'</option>':"").join("")+'</select></label>').join("<br>");
 const result=await dialog.prompt({window:{title:ndText("Exceptions de défense — carte et cible","Defense exceptions — card and target")},
  content:"<p>"+ndText("Exceptions persistantes pour cette carte, cet index et cette cible. Désélectionner toutes les options pour les supprimer. Les réglages natifs ne sont pas modifiés.","Persistent exceptions for this card, index and target. Deselect every option to remove them. Native settings are unchanged.")+"</p>"+html,
  ok:{label:ndText("Enregistrer","Save"),callback:(_ev,b)=>Object.fromEntries(names.map((k,i)=>{
   const el=b.form.elements.namedItem(k);if(i===5)return [k,el.checked===true];
   const vals=[...el.selectedOptions].map(o=>o.value);return [k,vals.includes("__all__")?true:vals.map(v=>ids[Number(v.slice(3))])];
  }))},rejectClose:false,modal:true});
 if(!result||typeof result!=="object")return {supported:true,cancelled:true};
 const fresh=ndContext(app);
 if(fresh.args.message!==args.message||fresh.args.index!==args.index||!fresh.actors.some(a=>a.uuid===actor.uuid))return ndFail("native-preview-plan-changed");
 const live=await ndActor(actor.uuid);
 const applied=await ndDamage().setExceptions({...args,actor:live,exceptions:result});
 if(applied.supported&&app.rendered)await app.render({force:true});
 return applied;
}
function ndRender(app,html){
 if(!ndNative(app)||!game.user?.isGM)return;
 const root=html?.querySelector?html:html?.[0]??app.element;
 if(!root?.querySelector||typeof document==="undefined")return;
 root.querySelector(".pf1ae-native-damage-preview")?.remove();
 if(!ndEnabled()&&ndApi()?.equippedObjects?.hasTarget?.()!==true)return;
 if(app.isHealing===true||app.value<0)return;
 const panel=ndElement("section");panel.className="pf1ae-native-damage-preview";
 panel.style.cssText="border:1px solid var(--color-border-light-2,#777);padding:8px;margin:6px 0;overflow:auto;max-height:360px";
 panel.append(ndElement("h3",ndText("PF1AE — aperçu de la carte","PF1AE — card preview")));
 panel.append(ndElement("p",ndText("Calcul indépendant du formulaire natif. Appliquer avec PF1AE ignore les ajustements saisis dans ce formulaire. Le bouton natif garde son fonctionnement manuel.","Independent of native form. Apply with PF1AE ignores edits in this form. Native Apply retains its manual behavior.")));
 const preview=ndPreview(app),objects=ndApi()?.equippedObjects;
 if(objects?.hasTarget?.()===true){
  panel.append(ndElement("p",ndText("Équipement ciblé : application native bloquée.","Equipment targeted: native apply blocked.")));
  panel.append(ndButton(ndText("Annuler le ciblage d'équipement","Clear equipment target"),async()=>{const r=objects.clear();if(r.supported&&app.rendered)await app.render({force:true});return r;}));
 }
 if(!preview.supported){panel.append(ndElement("p",preview.reason));}
 else{
  for(const [i,row] of preview.rows.entries()){
   const actor=preview.actors[i];panel.append(ndElement("h4",row.name??row.actorUuid));
   if(row.item)ndLine(panel,ndText("Objet","Item"),row.item.name);
   if(row.plan?.supported)ndTable(panel,row.plan);else panel.append(ndElement("p",row.plan?.reason??"unsupported"));
   if(row.mode!=="object")panel.append(ndButton(ndText("Exceptions de défense","Defense exceptions"),()=>ndExceptions(app,actor)));
  }
  if(preview.actors.length===1){
   const actor=preview.actors[0],row=preview.rows[0],token=ndToken(actor);
   if(token&&objects?.isAvailable?.()&&objects.hasTarget?.()!==true){
    const choices=objects.list(actor);
    if(choices.length){
     const select=ndElement("select"),empty=ndElement("option",ndText("Sélectionner un équipement","Select equipment"));empty.value="";select.append(empty);
     for(const item of choices){const option=ndElement("option",item.name+" — "+item.hp+"/"+item.maxHp);option.value=item.itemId;select.append(option);}
     panel.append(select,ndButton(ndText("Cibler cet objet","Target this item"),async()=>{
      if(!select.value)return ndFail("native-preview-object-not-selected");
      const fresh=ndContext(app);
      if(fresh.actors.length!==1||fresh.actors[0].uuid!==actor.uuid||ndToken(actor)?.document?.uuid!==token.document.uuid)return ndFail("native-preview-plan-changed");
      const r=objects.select({token,itemId:select.value,adjudicated:true});
      if(r.supported&&app.rendered)await app.render({force:true});return r;
     }));
    }
   }
   if(!ndBridgeReady())panel.append(ndElement("p",ndText("Pont natif non vérifié : aperçu seulement.","Native bridge unverified: preview only.")));
   if(row.plan?.supported&&row.mode!=="manual"&&ndBridgeReady())panel.append(ndButton(ndText("Appliquer avec PF1AE","Apply with PF1AE"),()=>ndApply(app,{adjudicated:true})));
  }else panel.append(ndElement("p",ndText("Application PF1AE : une seule cible à la fois.","PF1AE apply: one target at a time.")));
 }
 const form=root.matches?.("form")?root:root.querySelector("form")??root;
 const footer=form.querySelector?.("footer");if(footer)footer.before(panel);else form.append(panel);
}
Hooks.once("init",()=>{
 game.settings.register(ND_NS,ND_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:false,
  name:"PF1AE.Settings.NativeDamagePreview.Name",hint:"PF1AE.Settings.NativeDamagePreview.Hint"});
 game.settings.register(ND_NS,ND_LEDGER,{scope:"world",config:false,restricted:true,type:Array,default:[]});
});
Hooks.once("ready",()=>{
 const mod=ndMod();if(!mod)return;mod.api??={};
 mod.api.nativeDamageDialog=Object.freeze({isEnabled:ndEnabled,preview:ndPreview,apply:ndApply,
  guardNativeApply:ndGuardNativeApply,receipts:()=>ndAvailable()?ndRows():[],reviewPending:ndReview});
 Hooks.on("renderApplicationV2",ndRender);
 Hooks.on("renderApplyDamage",ndRender);
});
