/**
 * PF1AE equipped object targeting — Foundry 13 / PF1 11.11.
 * Explicit GM-local selection, native Item durability only.
 * Never redirect to the wearer on a stale/invalid target or failed write.
 */
const EO_NS="pf1-automation-engine";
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
function eoSnapshot(item,actor){
 if(item?.documentName!=="Item"||!eoId(item.uuid)||!eoId(actor?.uuid)||
  (item.actor??item.parent)?.uuid!==actor.uuid||actor.items?.get?.(item.id)!==item||
  item.isPhysical!==true||item.system?.equipped!==true||item.inContainer===true||item.system.quantity!==1)
  throw Error("object-not-single-equipped-item");
 if(item.system.artifact===true)throw Error("object-artifact-review");
 const h=item.system.hp,hardness=item.system.hardness?.total;
 const raw=item.toObject?.()?.system?.hp;
 // PF1 prepares current/max HP and effective hardness. Only the persisted
 // native offset is written, after verifying the live schema relation.
 if(![h?.value,h?.max,h?.offset,raw?.offset,hardness].every(eoInt)||h.max<=0||h.value<0||
  h.value>h.max||hardness<0||raw.offset!==h.offset||h.value!==h.max+h.offset)
  throw Error("object-native-durability-unverified");
 if(typeof item.isBroken!=="boolean")throw Error("object-native-broken-unverified");
 return {itemUuid:item.uuid,actorUuid:actor.uuid,itemId:item.id,hp:h.value,maxHp:h.max,offset:h.offset,hardness,
  broken:item.isBroken,name:item.name};
}
function eoList(actor){
 return eoArray(actor?.items).flatMap(item=>{
  try{const s=eoSnapshot(item,actor);return s.hp>0?[s]:[];}catch(_){return [];}
 });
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
 return {item,actor:doc.actor,snapshot};
}
function eoPreview(snapshot,args){
 return eoDamage().previewObjectCard({...args,hardness:snapshot.hardness,hp:snapshot.hp,maxHp:snapshot.maxHp});
}
const eoSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function eoRouteCard({args,button,event}={}){
 if(!EO_TARGET)return eoFail("object-no-target");
 if(EO_BUSY||button?.disabled){eoWarn("object-application-busy");return eoFail("object-application-busy");}
 if(!args||event?.shiftKey||event?.ctrlKey||event?.altKey||event?.metaKey){
  eoWarn(eoText("Carte ou clic non pris en charge. Annulez le ciblage pour utiliser le dialogue natif.","Unsupported card or modified click. Clear object targeting to use the native dialog."));
  return eoFail("object-card-review");
 }
 const target=EO_TARGET;
 EO_BUSY=true;if(button)button.disabled=true;
 try{
  const {snapshot}=await eoResolve(target);
  const plan=eoPreview(snapshot,args);
  if(!plan?.supported)throw Error(plan?.reason??"object-plan-unverified");
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof dialog?.wait!=="function")throw Error("object-dialog-unavailable");
  const health=plan.objectHealth;
  const buttons=health.destroyed?[
   {action:"spare",label:eoText("Laisser à 1 PV","Leave at 1 HP"),default:true},
   {action:"destroy",label:eoText("Détruire (0 PV)","Destroy (0 HP)")}
  ]:[{action:"apply",label:eoText("Appliquer à l'objet","Apply to object"),default:true}];
  buttons.push({action:"cancel",label:eoText("Annuler","Cancel")});
  const summary=eoEscape(snapshot.name)+" — "+snapshot.hp+"/"+snapshot.maxHp+" PV; "+
   eoText("Solidité","Hardness")+" "+snapshot.hardness;
  const choice=await dialog.wait({window:{title:eoText("Dégâts à l'objet équipé","Damage equipped object")},
   content:"<p><strong>"+summary+"</strong></p><p>"+eoText("Dégâts après défenses : ","Damage after defenses: ")+plan.total+
    " → "+health.remaining+"/"+snapshot.maxHp+" PV.</p><p>"+eoText("Les PV de la créature ne seront pas modifiés.","The creature's HP will not be changed.")+"</p>",
   buttons,rejectClose:false,modal:true});
  if(!buttons.some(b=>b.action===choice)||choice==="cancel")return {supported:true,cancelled:true};
  const live=await eoResolve(target),fresh=eoPreview(live.snapshot,args);
  if(!fresh?.supported||!eoSame(live.snapshot,snapshot)||!eoSame(fresh,plan))throw Error("object-plan-changed");
  const remaining=choice==="spare"?1:health.remaining;
  if(remaining>snapshot.hp||remaining<0)throw Error("object-plan-unverified");
  if(remaining===snapshot.hp){eoNotify(eoText("Aucun dégât à l'objet.","No damage to object."));return {supported:true,plan,remaining};}
  // Mark the local route uncertain before committing, so retries cannot
  // silently repeat an update whose result was not received.
  target.review=true;
  const offset=snapshot.offset-(snapshot.hp-remaining);
  const result=await live.item.update({"system.hp.offset":offset});
  if(!result||result.uuid!==snapshot.itemUuid)throw Error("object-native-write-unconfirmed");
  const doc=await fromUuid(target.tokenUuid),item=doc?.actor?.items?.get?.(target.itemId);
  if(doc?.actor?.uuid!==target.actorUuid||item?.uuid!==target.itemUuid)throw Error("object-native-write-unconfirmed");
  // A destroyed item can be automatically unequipped by PF1. Verify native
  // durability directly here, not the pre-application equipped predicate.
  const h=item.system?.hp;
  if(h?.value!==remaining||h.max!==snapshot.maxHp||h.offset!==offset||
   item.toObject?.()?.system?.hp?.offset!==offset||item.system?.hardness?.total!==snapshot.hardness)
   throw Error("object-native-write-unconfirmed");
  target.review=false;
  eoNotify(snapshot.name+" : "+snapshot.hp+" → "+remaining+" / "+snapshot.maxHp+" PV"+
   (remaining===0?eoText(" — détruit"," — destroyed"):item.isBroken===true?eoText(" — brisé"," — broken"):""));
  return {supported:true,plan,remaining,broken:item.isBroken===true,destroyed:remaining===0};
 }catch(e){eoWarn(e.message);return eoFail(e.message);}
 finally{EO_BUSY=false;if(button)button.disabled=false;}
}
async function eoChoose(hud,token){
 if(!eoAvailable()||EO_BUSY)return;
 try{
  const doc=eoToken(token),items=eoList(doc.actor);
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof dialog?.prompt!=="function")throw Error("object-dialog-unavailable");
  const active=EO_TARGET?.tokenUuid===doc.uuid;
  const label=eoText("Cibler un objet équipé","Target equipped item");
  const options=items.map(s=>'<option value="'+eoEscape(s.itemId)+'"'+(active&&EO_TARGET.itemId===s.itemId?' selected':'')+'>'+
   eoEscape(s.name)+' — '+s.hp+'/'+s.maxHp+' PV — '+eoText("solidité","hardness")+' '+s.hardness+'</option>').join("");
  const pick=await dialog.prompt({window:{title:label},content:'<p>'+eoEscape(doc.name??doc.actor.name)+'</p><select name="item">'+
   '<option value="">'+eoText("Annuler le ciblage d'équipement","Clear equipped item targeting")+'</option>'+options+'</select><p>'+
   eoText("Le ciblage reste actif pour ce token jusqu’à annulation. Une confirmation est demandée pour chaque application.",
   "Targeting remains active for this token until cleared. Each application is confirmed.")+'</p>',
   ok:{label:eoText("Valider","Confirm"),callback:(_event,button)=>button.form.elements.item.value},rejectClose:false,modal:true});
  if(pick===null||pick===undefined)return;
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
Hooks.once("ready",()=>{
 const mod=eoMod();if(!mod)return;mod.api??={};
 mod.api.equippedObjects=Object.freeze({isAvailable:eoAvailable,hasTarget:()=>EO_TARGET!==null,
  target:()=>EO_TARGET?{...EO_TARGET}:null,list:actor=>eoAvailable()?eoList(actor):[],
  select:eoSelect,clear:eoClear,routeCard:eoRouteCard});
 Hooks.on("renderTokenHUD",eoRenderHUD);
 Hooks.on("canvasTearDown",()=>{if(!EO_BUSY)eoClear();});
});
