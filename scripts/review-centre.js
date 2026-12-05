/**
 * PF1AE GM review centre — non-destructive view over existing world ledgers.
 * No global receipt migration, no replay, no document mutation. Each
 * decision goes through the owning service's queue and exact-record guard.
 */
const RC_NS="pf1-automation-engine";
const rcMod=()=>game.modules.get(RC_NS),rcApi=()=>rcMod()?.api;
const rcGM=()=>game.user?.isGM===true&&rcMod()?.active===true;
const rcLeader=()=>rcGM()&&rcApi()?.generic?.isLeader?.()===true;
const rcCompatible=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11";
const rcText=(fr,en)=>String(game.i18n?.lang??"").toLowerCase().startsWith("fr")?fr:en;
const rcId=x=>typeof x==="string"&&x.length>0&&x.length<=1000;
const rcClone=x=>JSON.parse(JSON.stringify(x));
const rcSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rcFail=reason=>({supported:false,reason});
const rcDefs=[
 {id:"bleed",setting:"bleedTurnReceipts",limit:5000,key:"key",status:"status",states:["pending","applied","skipped"],pending:["pending"],method:"reviewPending",label:["Saignement","Bleed"]},
 {id:"periodicHealing",setting:"periodicHealingReceipts",limit:5000,key:"key",status:"state",states:["pending","applied","skipped","review"],pending:["pending","review"],method:"review",label:["Soins périodiques","Periodic healing"]},
 {id:"equippedObjects",setting:"equippedObjectDamageReceipts",limit:2000,key:"id",status:"state",states:["pending","applied","reviewed"],pending:["pending"],method:"reviewPending",label:["Dégâts aux objets","Object damage"]},
 {id:"massiveDamage",setting:"massiveDamageReceipts",limit:5000,key:"id",status:"state",states:["review","rolling","death-pending","saved","dead","protected","acknowledged"],pending:["review","rolling","death-pending"],method:"reviewPending",label:["Dégâts massifs","Massive damage"]},
 {id:"nativeDamageDialog",setting:"nativeDamagePreviewReceipts",limit:2000,key:"id",status:"state",states:["pending","applied","reviewed"],pending:["pending"],method:"reviewPending",label:["Dialogue de dégâts","Damage dialog"]},
 {id:"actionResults",setting:"actionResultReceipts",limit:5000,key:"id",status:"state",states:["pending","applied","reviewed"],pending:["pending"],method:"reviewPending",label:["Résultats d’action","Action results"]},
 {id:"negativeLevels",setting:"negativeLevelLedger",limit:500,key:"actorUuid",label:["Niveaux négatifs","Negative levels"]},
 {id:"regeneration",api:"periodicHealing",setting:"periodicHealingProfiles",limit:500,key:"actorUuid",label:["Régénération","Regeneration"]}
];
function rcRecords(def){
 const rows=game.settings.get(RC_NS,def.setting);
 if(!Array.isArray(rows)||rows.length>def.limit||rows.some(r=>!r||!rcId(r[def.key])||
  (def.states&&!def.states.includes(r[def.status])))||new Set(rows.map(r=>r[def.key])).size!==rows.length)
  throw Error("review-invalid-registry");
 return rcClone(rows);
}
function rcStatus(def,r){
 if(def.id==="negativeLevels")return r.pending?"pending":r.autoSave?"save-review":r.deathClaim?"death-check":null;
 if(def.id==="regeneration")return r.damageReview?"damage-review":r.window?"suppression-window":null;
 return def.pending.includes(r[def.status])?r[def.status]:null;
}
function rcAvailable(def){
 if(!rcLeader()||!rcCompatible())return false;
 const api=rcApi()?.[def.api??def.id];
 if(!api)return false;
 try{
  // A disabled service may still have a receipt; display it, do not enable
  // the automation on behalf of the GM or bypass its guard.
  if(def.id==="bleed")return game.settings.get(RC_NS,"genericEnabled")!==false;
  if(def.id==="massiveDamage"||def.id==="nativeDamageDialog")return api.isEnabled?.()===true;
  return api.isAvailable?.()===true;
 }catch(_){return false;}
}
function rcActions(def,r){
 if(def.id==="negativeLevels"&&r.pending)return ["commit","abort"];
 if(def.method&&(def.id!=="periodicHealing"||r.state==="pending"))return ["acknowledge"];
 return [];
}
function rcRow(def,r){
 const status=rcStatus(def,r);
 if(!status)return null;
 if(!rcId(r.actorUuid)||def.id==="equippedObjects"&&!rcId(r.itemUuid))throw Error("review-invalid-identity");
 return {service:def.id,recordId:r[def.key],actorUuid:r.actorUuid,itemUuid:r.itemUuid??null,
  state:status,reason:typeof r.reason==="string"?r.reason:null,label:rcText(...def.label),
  available:rcAvailable(def),actions:rcActions(def,r),record:r};
}
function rcSnapshot(){
 if(!rcGM())return rcFail("review-gm-required");
 const rows=[],services=[];
 for(const def of rcDefs){
  try{
   const records=rcRecords(def),issues=records.map(r=>rcRow(def,r)).filter(Boolean);
   rows.push(...issues);
   services.push({id:def.id,label:rcText(...def.label),setting:def.setting,total:records.length,limit:def.limit,
    issues:issues.length,available:rcAvailable(def),valid:true});
  }catch(e){services.push({id:def.id,label:rcText(...def.label),setting:def.setting,valid:false,available:false,reason:e.message});}
 }
 let migration;
 try{migration=rcApi()?.migration?.status?.()??null;}catch(e){migration={error:e.message};}
 return {supported:true,leader:rcLeader(),compatible:rcCompatible(),migration,services,rows};
}
function rcFind(service,recordId){
 const def=rcDefs.find(d=>d.id===service);
 if(!def||!rcId(recordId))throw Error("review-invalid-selection");
 const record=rcRecords(def).find(r=>r[def.key]===recordId);
 const row=record&&rcRow(def,record);
 if(!row)throw Error("review-record-no-longer-pending");
 return {def,row};
}
async function rcLive(row){
 const a=await fromUuid(row.actorUuid);
 if(a?.documentName!=="Actor"||a.uuid!==row.actorUuid)return {actorMissing:true};
 const h=a.system?.attributes?.hp,energyDrain=a.system?.attributes?.energyDrain;
 const result={actorName:a.name??row.actorUuid,hp:h?.value??null,maxHp:h?.max??null,temp:h?.temp??null,
  nonlethal:h?.nonlethal??null,energyDrain:energyDrain??null,dead:a.statuses?.has?.("dead")===true};
 if(row.itemUuid){
  const item=await fromUuid(row.itemUuid);
  if(item?.documentName!=="Item"||item.uuid!==row.itemUuid||(item.actor??item.parent)?.uuid!==a.uuid)
   result.itemMissing=true;
  else Object.assign(result,{itemName:item.name??item.uuid,itemHp:item.system?.hp?.value??null,
   itemMaxHp:item.system?.hp?.max??null,hardness:item.system?.hardness?.total??null,broken:item.isBroken===true});
 }
 return result;
}
async function rcInspect({service,recordId}={}){
 if(!rcGM())return rcFail("review-gm-required");
 try{
  const {row}=rcFind(service,recordId),live=await rcLive(row);
  return {supported:true,row,live};
 }catch(e){return rcFail(e.message);}
}
let RC_BUSY=false;
async function rcReview({service,recordId,decision,expectedRecord,expectedLive,adjudicated=false}={}){
 if(!rcLeader()||!rcCompatible()||adjudicated!==true||RC_BUSY||!expectedRecord||!expectedLive)
  return rcFail("review-confirmation-required");
 RC_BUSY=true;
 try{
  const {def,row}=rcFind(service,recordId);
  if(!row.available||!row.actions.includes(decision))return rcFail("review-service-unavailable");
  if(!rcSame(row.record,expectedRecord))return rcFail("review-record-changed");
  const live=await rcLive(row);
  if(live.actorMissing||live.itemMissing||!rcSame(live,expectedLive))return rcFail("review-native-state-changed");
  // Recheck authority and exact receipt after async UUID resolution.
  if(!rcAvailable(def)||!rcSame(rcFind(service,recordId).row.record,row.record))return rcFail("review-record-changed");
  const api=rcApi()[def.api??def.id],r=row.record;
  const base={adjudicated:true,expectedRecord:rcClone(r)};
  if(service==="negativeLevels")return await api.review({...base,actor:row.actorUuid,decision});
  if(service==="periodicHealing")return await api.review({...base,actor:row.actorUuid,key:r.key});
  if(service==="bleed")return await api.reviewPending({...base,actorUuid:row.actorUuid,key:r.key});
  if(service==="equippedObjects")return await api.reviewPending({...base,itemUuid:row.itemUuid,id:r.id});
  return await api.reviewPending({...base,actorUuid:row.actorUuid,id:r.id});
 }catch(e){return rcFail(e.message);}
 finally{RC_BUSY=false;}
}
// Catalogue is deliberately descriptive: hook-only events are not made
// executable by inventing a PF1AE: name. No new socket or script executor.
const RC_EVENTS=[
 {service:"attackEvents",type:"attack:resolved",subscription:"PF1AE:attack:resolved",scope:"attacker",hook:"pf1aeAttackResolution",hookPayload:"event"},
 ...["applied","critical","zeroHP"].map(s=>({service:"damageEvents",type:"damage:"+s,subscription:"PF1AE:damage:"+s,scope:"attacker",hook:"pf1aeVerifiedDamage",hookPayload:"internal-proof"})),
 ...["applied","broken","destroyed"].map(s=>({service:"equippedObjects",type:"objectDamage:"+s,subscription:"PF1AE:objectDamage:"+s,scope:"attacker",hook:"pf1aeObjectDamage",hookPayload:"event"})),
 {service:"bleed",type:"bleed:before",subscription:"PF1AE:bleed:before",scope:"affectedActor",mutable:true},
 {service:"bleed",type:"bleed:applied",subscription:"PF1AE:bleed:applied",scope:"affectedActor",hook:"pf1aeBleedApplied",hookPayload:"event"},
 {service:"healthConditions",type:"health:changed",subscription:"PF1AE:health:changed",scope:"affectedActor",hook:"pf1aeHealthChanged",hookPayload:"event"},
 {service:"restDaily",type:"rest:daily",subscription:"PF1AE:rest:daily",scope:"affectedActor"},
 {service:"defenseModifiers",type:"defense:expired",subscription:"PF1AE:defense:expired",scope:"sourceItem",hook:"pf1aeDefenseModifierExpired",hookPayload:"event"},
 {service:"proximityAuras",type:"aura:expired",subscription:"PF1AE:aura:expired",scope:"sourceItem",hook:"pf1aeProximityAuraExpired",hookPayload:"event"},
 {service:"conditionalSaveAuras",type:"aura:passive",subscription:"PF1AE:aura:passive",scope:"sourceItem",discovery:true},
 ...["required","saved","death","review"].map(s=>({service:"massiveDamage",type:"massiveDamage:"+s,subscription:["saved","death"].includes(s)?"PF1AE:massiveDamage:"+s:null,scope:["saved","death"].includes(s)?"affectedActor":"hookOnly",hook:"pf1aeMassiveDamage",hookPayload:"event"}))
];
function rcEvents(){return rcClone(RC_EVENTS);}
function rcEsc(v){return String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));}
function rcNotice(result){
 if(result?.supported===true)ui.notifications?.info?.(rcText("Arbitrage enregistré, aucun rejeu.","Review recorded, no replay."));
 else ui.notifications?.warn?.("PF1AE — "+(result?.reason??"review-failed"));
}
async function rcDialog(entry,refresh){
 const view=await rcInspect(entry);
 if(!view.supported)return rcNotice(view);
 const dialog=globalThis.foundry?.applications?.api?.DialogV2;
 if(typeof dialog?.wait!=="function")return rcNotice(rcFail("review-dialog-unavailable"));
 const {row,live}=view;
 const buttons=row.available&&!live.actorMissing&&!live.itemMissing?row.actions.map(action=>({
  action,label:action==="commit"?rcText("Confirmer l'écriture déjà faite","Confirm completed write"):
  action==="abort"?rcText("Confirmer l'absence d'écriture","Confirm no write"):rcText("Acquitter sans rejeu","Acknowledge without replay")})):[];
 buttons.push({action:"cancel",label:rcText("Fermer","Close"),default:true});
 const choice=await dialog.wait({window:{title:row.label+" — "+row.state},
  content:"<p>"+rcEsc(rcText("Inspecter les valeurs natives et le reçu. Aucun bouton ne relance un jet ni ne réapplique des dégâts. Une décision erronée peut laisser un effet non résolu.","Inspect native values and the receipt. No button rerolls or reapplies damage. A wrong decision may leave an effect unresolved."))+"</p>"+
   "<pre style='white-space:pre-wrap;max-height:150px;overflow:auto'>"+rcEsc(JSON.stringify(live,null,2))+"</pre>"+
   "<pre style='white-space:pre-wrap;max-height:250px;overflow:auto'>"+rcEsc(JSON.stringify(row.record,null,2))+"</pre>",
  buttons,rejectClose:false,modal:true});
 if(!row.actions.includes(choice))return;
 const confirm=await dialog.confirm({window:{title:rcText("Confirmer l'arbitrage","Confirm review")},
  content:"<p>"+rcEsc(rcText("J'ai contrôlé l'état réel et résolu manuellement ce qui devait l'être. Je confirme cette décision sans rejeu.","I checked the actual state and manually resolved anything necessary. Confirm this decision without replay."))+"</p>",rejectClose:false});
 if(confirm!==true)return;
 rcNotice(await rcReview({...entry,decision:choice,expectedRecord:row.record,expectedLive:live,adjudicated:true}));
 refresh?.();
}
function rcRegisterMenu(){
 if(typeof FormApplication!=="function"||typeof game.settings.registerMenu!=="function")return;
 class ReviewCentre extends FormApplication{
  static get defaultOptions(){return foundry.utils.mergeObject(super.defaultOptions,{id:"pf1ae-review-centre",
   template:"modules/pf1-automation-engine/templates/review-centre.hbs",width:850,height:650,resizable:true,
   closeOnSubmit:false,submitOnChange:false,submitOnClose:false});}
  get title(){return rcText("PF1AE — Centre d'arbitrage MJ","PF1AE — GM review centre");}
  async getData(){
   const data=rcSnapshot();
   this._entries=data.rows??[];
   return {allowed:data.supported===true,leader:data.leader===true,compatible:data.compatible===true,
    services:data.services??[],rows:this._entries.map(({record,...r},index)=>({...r,index})),
    migration:data.migration?JSON.stringify(data.migration):"—",
    help:rcText("Lecture des registres existants, même si le service est désactivé. Les décisions sont réservées au MJ élu. Les fenêtres de suppression et les reçus de sauvegarde sont consultables ; certains cas restent manuels.","Read existing ledgers even when a service is disabled. Decisions are reserved for the elected GM. Suppression windows and save claims are inspectable; some cases remain manual."),
    refresh:rcText("Actualiser","Refresh"),inspect:rcText("Inspecter","Inspect"),migrationLabel:rcText("Migration historique","Legacy migration"),
    empty:rcText("Aucun reçu en attente ni état à inspecter.","No pending receipts or states to inspect."),events:rcEvents(),
    serviceLabel:rcText("Service","Service"),countLabel:rcText("Reçus / limite","Records / limit"),issuesLabel:rcText("À inspecter","Inspect"),
    stateLabel:rcText("État","State"),targetLabel:rcText("Cible exacte","Exact target"),eventLabel:rcText("Catalogue des événements et abonnements","Event and subscription catalogue"),
    hookOnly:rcText("Hook uniquement","Hook only"),noAuthority:rcText("Lecture seule : autorité ou version non compatible.","Read-only: authority or version unavailable.")};
  }
  activateListeners(html){
   super.activateListeners(html);
   html.find("[data-rc-refresh]").on("click",ev=>{ev.preventDefault();this.render();});
   html.find("[data-rc-inspect]").on("click",async ev=>{
    ev.preventDefault();const button=ev.currentTarget,index=Number(button.dataset.rcInspect),entry=this._entries?.[index];
    if(!entry||button.disabled)return;
    button.disabled=true;
    try{await rcDialog({service:entry.service,recordId:entry.recordId},()=>this.render());}
    catch(e){rcNotice(rcFail(e.message));}finally{button.disabled=false;}
   });
  }
  async _updateObject(){}
 }
 game.settings.registerMenu(RC_NS,"reviewCentreMenu",{name:rcText("Centre d'arbitrage MJ","GM review centre"),
  label:rcText("Ouvrir le centre d'arbitrage","Open review centre"),
  hint:rcText("Inspecter les reçus incertains, l'état des services et les événements.","Inspect uncertain receipts, service status and events."),
  icon:"fas fa-clipboard-check",type:ReviewCentre,restricted:true});
}
Hooks.once("init",rcRegisterMenu);
Hooks.once("ready",()=>{
 const mod=rcMod();if(!mod)return;mod.api??={};
 mod.api.reviewCentre=Object.freeze({snapshot:rcSnapshot,inspect:rcInspect,review:rcReview,eventCatalog:rcEvents});
});
