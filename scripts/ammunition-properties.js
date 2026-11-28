/**
 * PF1AE — ammunition properties, PF1 11.11 / Foundry 13.
 * The native Item document remains authoritative for quantity and consumption.
 * No global prototype patch, re-roll, or permanent alteration of the launcher.
 */
const AP_NS="pf1-automation-engine",AP_RB="ckl-roll-bonuses",AP_FLAG="ammunitionProperties";
const AP_SETTING="ammunitionBonuses";
const AP_MATERIALS=["ordinaryAmmo","steel","iron","wood","stone","bone","alchemicalSilver","silver","mithral","coldIron","adamantine"];
const AP_ALIGN=["good","evil","lawful","chaotic"];
const AP_PHYSICAL=["slashing","piercing","bludgeoning"];
const AP_WRAPPED=new WeakSet(),AP_OUTPUTS=new WeakMap();
let AP_LAST=null,AP_SHEET_LAST=null;
const apText=(fr,en)=>String(game.i18n?.lang??"").startsWith("fr")?fr:en;
const apArray=x=>Array.isArray(x)?x:typeof x?.values==="function"?[...x.values()]:null;
const apEligible=item=>item?.type==="ammo"||item?.type==="loot"&&
 (item.subType==="ammo"||item.system?.subType==="ammo");
const apSupported=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&game.modules.get(AP_NS)?.active===true;
const apEnabled=()=>apSupported()&&game.settings.get(AP_NS,"genericEnabled")===true&&game.settings.get(AP_NS,AP_SETTING)===true&&!game.modules.get(AP_RB)?.active;
function apReadFlag(item,ns,key){
 // Foundry v13 validates the scope in getFlag(), including on reads.
 // Legacy flags survive module deactivation/uninstallation: inspect the
 // stored document data without invoking getFlag on an inactive scope.
 const prepared=item?.flags?.[ns],source=item?._source?.flags?.[ns];
 if(prepared&&Object.hasOwn(prepared,key))return prepared[key];
 if(source&&Object.hasOwn(source,key))return source[key];
 if(game.modules.get(ns)?.active===true)return item?.getFlag?.(ns,key);
 return undefined;
}
const apNumber=x=>Number.isSafeInteger(x)&&x>=0&&x<=100?x:
 typeof x==="string"&&/^\s*\+?\d+\s*$/.test(x)&&Number(x)<=100?Number(x):null;
// Additive schema-1 fields: base material, override and explicit epic.
// Old profiles stored only the effective material; preserve it as base.
// Custom text is kept verbatim for display, never interpreted as an ID.
function apMaterialField(value){
 if(!value||typeof value.custom!=="boolean"||typeof value.value!=="string"||value.value.length>200)return null;
 const id=value.value==="silver"?"alchemicalSilver":value.value;
 if(!value.custom&&!AP_MATERIALS.includes(id))return null;
 return {value:value.custom?value.value:id,custom:value.custom};
}
function apNormalize(raw){
 if(!raw||raw.schema!==1||apNumber(raw.enhancement)===null||typeof raw.magic!=="boolean"||
    !raw.alignments||!AP_ALIGN.every(k=>typeof raw.alignments[k]==="boolean")||
    Object.hasOwn(raw,"epic")&&typeof raw.epic!=="boolean")return null;
 const base=apMaterialField(raw.baseMaterial??{value:raw.material,custom:false});
 const override=apMaterialField(raw.materialOverride??{value:"ordinaryAmmo",custom:false});
 if(!base||!override)return null;
 const effective=override.custom||override.value!=="ordinaryAmmo"?override:base;
 const enhancement=apNumber(raw.enhancement);
 return {schema:1,enhancement,masterwork:raw.masterwork===true||enhancement>0,
  magic:raw.magic||enhancement>0,epic:raw.epic===true,
  baseMaterial:base,materialOverride:override,
  material:effective.custom?"customAmmoMaterial":effective.value,
  alignments:Object.fromEntries(AP_ALIGN.map(k=>[k,raw.alignments[k]]))};
}
function apLegacy(item){
 if(!apEligible(item))return {supported:false,reason:"not-ammo"};
 const sys=item.system??{},dict=sys.flags?.dictionary??{},bool=apArray(sys.flags?.boolean)??[];
 const lookup=k=>{
  const matches=Object.entries(dict).filter(([key])=>key.toLowerCase()===k.toLowerCase());
  return matches.length===1?matches[0][1]:matches.length===0?undefined:null;
 };
 const rb=key=>apReadFlag(item,AP_RB,key);
 const present=x=>x!==undefined&&x!==null&&x!==""&&x!==false&&!(Array.isArray(x)&&x.length===0);
 const rbEnh=rb("ammo-enhancement"),stack=rb("ammo-enhancement-stacks"),native=sys.enh,old=lookup("Enhancement");
 const declared=[native,old,rbEnh].filter(present).map(apNumber);
 const issues=[];
 if(declared.some(x=>x===null)||new Set(declared).size>1)issues.push("enhancement-conflict-or-formula");
 if(present(stack)&&apNumber(stack)!==0)issues.push("stacking-enhancement");
 for(const key of ["ammo-attack","ammo-damage","ammo-bane-creature-type","ammo-bane-creature-subtype","ammo-effect"])
  if(present(rb(key)))issues.push(key);
 const rawMat=lookup("Material"),normal=item.normalMaterial,addons=apArray(item.addonMaterial)??[];
 const nativeMaterial=sys.material;
 const nativeBase=nativeMaterial?.base,nativeOverride=nativeMaterial?.normal;
 const canon=value=>value==="silver"?"alchemicalSilver":value;
 const baseMaterial=apMaterialField({value:nativeBase?.custom===true?String(nativeBase.value??""):canon(nativeBase?.value||rawMat||normal||"ordinaryAmmo"),custom:nativeBase?.custom===true});
 const materialOverride=apMaterialField({value:nativeOverride?.custom===true?String(nativeOverride.value??""):canon(nativeOverride?.value||"ordinaryAmmo"),custom:nativeOverride?.custom===true});
 if(!baseMaterial||!materialOverride||addons.length||
    rawMat!==undefined&&!AP_MATERIALS.includes(rawMat)||normal!=null&&normal!==""&&!AP_MATERIALS.includes(normal)&&!nativeBase?.custom&&!nativeOverride?.custom||
    rawMat!==undefined&&normal&&canon(rawMat)!==canon(normal))issues.push("material-conflict-or-custom");
 const rawAlign=lookup("Alignment");
 if(rawAlign!==undefined&&!AP_ALIGN.includes(rawAlign))issues.push("custom-alignment");
 const profile=apNormalize({schema:1,enhancement:declared[0]??0,masterwork:sys.masterwork===true,
  magic:bool.some(v=>typeof v==="string"&&v.toLowerCase()==="magic"),
  material:AP_MATERIALS.includes(rawMat)?rawMat:AP_MATERIALS.includes(normal)?normal:"ordinaryAmmo",
  baseMaterial:baseMaterial??{value:"ordinaryAmmo",custom:false},
  materialOverride:materialOverride??{value:"ordinaryAmmo",custom:false},
  epic:bool.some(v=>typeof v==="string"&&v.toLowerCase()==="epic"),
  alignments:Object.fromEntries(AP_ALIGN.map(k=>[k,sys.alignments?.[k]===true||rawAlign===k]))});
 return {supported:!!profile&&!issues.length,profile,issues,source:"legacy"};
}
function apInspect(item){
 if(!apEligible(item))return {supported:false,reason:"not-ammo"};
 const raw=apReadFlag(item,AP_NS,AP_FLAG);
 if(raw==null)return apLegacy(item);
 const profile=apNormalize(raw);
 if(profile)profile.masterwork=item.system?.masterwork===true||profile.enhancement>0;
 return profile?{supported:true,profile,source:"pf1ae",issues:[]}:{supported:false,reason:"invalid-ammo-profile"};
}
async function apSave(item,raw){
 if(!apSupported()||!apEligible(item)||typeof item.setFlag!=="function"||
    !(game.user?.isGM||item.isOwner===true))throw Error("PF1AE: ammo owner required");
 const profile=apNormalize(raw);
 if(!profile)throw Error("PF1AE: invalid ammunition properties");
 if(game.modules.get(AP_RB)?.active)throw Error("PF1AE: disable Roll Bonuses before configuring replacement ammo bonuses");
 // The native sidebar checkbox is the only persistent masterwork input.
 // A magical enhancement implies masterwork: set the native field when
 // needed, atomically with the module properties. Never clear it on +0.
 profile.masterwork=item.system?.masterwork===true||profile.enhancement>0;
 if(profile.enhancement>0&&item.system?.masterwork!==true){
  if(typeof item.update!=="function")throw Error("PF1AE: native masterwork update unavailable");
  await item.update({["flags."+AP_NS+"."+AP_FLAG]:profile,"system.masterwork":true});
 }else await item.setFlag(AP_NS,AP_FLAG,profile);
 return apInspect(item);
}
function apDelta({launcherEnh,launcherMasterwork,ammoEnh,ammoMasterwork}={}){
 if(![launcherEnh,ammoEnh].every(x=>Number.isSafeInteger(x)&&x>=0)||
    ![launcherMasterwork,ammoMasterwork].every(x=>typeof x==="boolean"))return null;
 const attack=Math.max(launcherEnh,ammoEnh,launcherMasterwork?1:0,ammoMasterwork?1:0)-
  Math.max(launcherEnh,launcherMasterwork?1:0);
 return {attack,damage:Math.max(launcherEnh,ammoEnh)-launcherEnh};
}
function apExactAmmo(use,atk,index){
 const entry=use.shared?.attacks?.[index];
 if(!entry||entry!==atk&&atk?.ammo?.id!==entry.ammo?.id||entry.hasAmmo!==true)return null;
 const selection=entry.ammo,actor=use.actor??use.action?.actor??use.item?.actor;
 const id=selection?.id,doc=selection?.document??actor?.items?.get?.(id);
 if(typeof id!=="string"||!apEligible(doc)||doc.id!==id||!actor?.uuid||doc.actor?.uuid!==actor.uuid||
    doc.uuid!==actor.uuid+".Item."+id)return null;
 if(doc.type==="loot"&&use.item?.system?.ammo?.default!==id)return null;
 if(doc.type==="ammo"&&doc.system?.subType&&doc.system.subType!==use.action?.ammo?.type)return null;
 return doc;
}
function apAdjust(use,original,atk,index){
 if(!apEnabled()||!original||typeof original!=="object"||!Number.isSafeInteger(index)||index<0)return original;
 const action=use.action,item=use.item??action?.item;
 if(action?.actionType!=="rwak"||item?.type!=="weapon"||!action.ammo?.type)return original;
 const ammo=apExactAmmo(use,atk,index);
 if(!ammo)return original;
 const data=apInspect(ammo),profile=data.profile;
 if(!data.supported||!profile){
  AP_LAST={status:"manual-ammo-properties",ammoId:ammo.id,issues:data.issues??[data.reason]};
  console.warn("[PF1AE][Ammo] Unsupported ammunition properties",AP_LAST);
  return original;
 }
 const base=action.enhancementBonus,launcherEnh=Number.isSafeInteger(base)&&base>=0?base:base===null&&item.system?.enh===null?0:null;
 const launcherMasterwork=item.system?.masterwork;
 const delta=apDelta({launcherEnh,launcherMasterwork,ammoEnh:profile.enhancement,ammoMasterwork:profile.masterwork||ammo.system?.masterwork===true});
 if(!delta){AP_LAST={status:"unknown-launcher",ammoId:ammo.id};return original;}
 if(!delta.attack&&!delta.damage){AP_LAST={status:"neutral",ammoId:ammo.id,index,...delta};return original;}
 const primary=apArray(action.damage?.parts?.[0]?.types);
 if(!Array.isArray(original["attack.normal"])||!Array.isArray(original["damage.normal"])||
    delta.damage>0&&(!primary||primary.length!==1||!AP_PHYSICAL.includes(primary[0]))){
  AP_LAST={status:"unverified-native-conditional-parts",ammoId:ammo.id,index,...delta};
  console.warn("[PF1AE][Ammo] Native conditional parts unavailable",AP_LAST);
  globalThis.ui?.notifications?.warn?.(apText("PF1AE : bonus de munition non appliqué, structure native à vérifier.","PF1AE: ammunition bonus not applied; native structure needs verification."));
  return original;
 }
 // Copy only the affected arrays; the native result may be reused across
 // attacks. No mutation of shared arrays, no duplicate bonus on repeated calls.
 if(AP_OUTPUTS.has(original))return original;
 const result={...original,"attack.normal":[...original["attack.normal"]],"damage.normal":[...original["damage.normal"]]};
 const label=apText("Munition PF1AE","PF1AE ammunition");
 if(delta.attack)result["attack.normal"].push(delta.attack+"["+label+"]");
 if(delta.damage)result["damage.normal"].push([delta.damage+"["+label+"]",[...primary],false]);
 AP_OUTPUTS.set(result,true);
 AP_LAST={status:"applied",ammoId:ammo.id,index,...delta};
 return result;
}
function apWrap(use){
 if(!apEnabled()||!use||AP_WRAPPED.has(use)||typeof use._getConditionalParts!=="function")return;
 const native=use._getConditionalParts;
 try{
  Object.defineProperty(use,"_getConditionalParts",{configurable:true,writable:true,value:function(atk,options,...rest){
   const result=native.call(this,atk,options,...rest);
   // PF1's synchronous conditional-parts contract; do not invent async results.
   if(result?.then)return result;
   return apAdjust(this,result,atk,options?.index??0);
  }});
  AP_WRAPPED.add(use);
 }catch(error){console.warn("[PF1AE][Ammo] Conditional wrapper unavailable",error);}
}
function apSheetSection(app,rendered){
 // ApplicationV2's window.content is the full sheet, whereas the render
 // argument can be an individual part, and navigation also uses data-tab.
 const roots=[app?.window?.content,rendered,app?.element,app?.form]
  .map(root=>root?.querySelector?root:root?.[0]?.querySelector?root[0]:null)
  .filter(Boolean);
 const selectors=['.tab.details[data-tab="details"]','.tab[data-tab="details"]','.tab.details',
  'section[data-tab="details"]','div[data-tab="details"]:not(.item):not([role="tab"])'];
 for(const root of roots){
  for(const selector of selectors){
   const section=root.matches?.(selector)?root:root.querySelector(selector);
   if(section&&!section.closest?.("nav")&&!section.matches?.('a,button,[role="tab"]'))return section;
  }
  // Native subtype control anchors the Details content even when the
  // particular PF1 sheet variant uses different tab classes.
  const subtype=root.querySelector('select[name="system.subType"]');
  const section=subtype?.closest?.(".tab,section[data-tab],div[data-tab]");
  if(section&&!section.closest?.("nav")&&section.dataset?.tab==="details")return section;
 }
 return null;
}
function apRender(app,rendered,hook="unknown"){
 if(!apSupported())return;
 const item=app?.item??app?.document??app?.object;
 if(!apEligible(item))return;
 const section=apSheetSection(app,rendered);
 AP_SHEET_LAST={hook,itemId:item.id??null,itemType:item.type,subType:item.subType??item.system?.subType??null,
  sheetClass:app?.constructor?.name??null,status:section?"details-found":"details-not-found"};
 if(!section)return;
 if(section.querySelector("[data-pf1ae-ammunition]")){
  AP_SHEET_LAST.status="already-rendered";return;
 }
 const doc=section.ownerDocument,data=apInspect(item),profile=data.profile;
 // Render sections like PF1's weapon Details tab, not a boxed form.
 const box=doc.createElement("div");box.dataset.pf1aeAmmunition="true";
 box.className="pf1ae-ammunition-sections";
 const conflict=game.modules.get(AP_RB)?.active===true;
 const enabled=(app.isEditable===true||app.isEditable===undefined&&app.options?.editable===true)&&
  (item.isOwner===true||game.user?.isGM===true)&&!conflict;
 const controls={},headers=[];
 const header=(fr,en)=>{
  const h=doc.createElement("h3");h.className="form-header";h.textContent=apText(fr,en);box.append(h);headers.push(h);
 };
 const info=doc.createElement("p");info.className="hint";
 if(conflict||data.issues?.length||!profile){
  info.textContent=conflict?apText("Roll Bonuses actif : propriétés PF1AE en lecture seule.","Roll Bonuses active: PF1AE properties are read-only."):
   data.issues?.length?apText("Migration incomplète : "+data.issues.join(", ")+". Vérifier avant modification.","Incomplete migration: "+data.issues.join(", ")+". Review before editing."):
   apText("Profil de munition invalide.","Invalid ammunition profile.");
  box.append(info);
 }
 if(!profile){section.append(box);AP_SHEET_LAST.status="invalid-profile";return;}
 const track=(key,input)=>{
  input.disabled=!enabled;input.dataset.pf1aeAmmoField=key;controls[key]=input;
  return input;
 };
 const field=(label,...inputs)=>{
  const row=doc.createElement("div");row.className="form-group";
  const l=doc.createElement("label");l.textContent=label;
  const fields=doc.createElement("div");fields.className="form-fields";fields.append(...inputs);
  row.append(l,fields);box.append(row);return row;
 };
 const checkbox=(key,label,value)=>{
  const wrapper=doc.createElement("label");wrapper.className="checkbox";
  const x=doc.createElement("input");x.type="checkbox";x.checked=value;track(key,x);
  const title=doc.createElement("span");title.textContent=label;wrapper.append(x,title);return wrapper;
 };
 const group=(...checks)=>{
  const row=doc.createElement("div");row.className="form-group";
  const fields=doc.createElement("div");fields.className="form-fields";fields.append(...checks);
  row.append(fields);box.append(row);
 };
 header("Altération","Enhancement");
 const n=doc.createElement("input");n.type="number";n.min="0";n.max="100";n.step="1";n.value=String(profile.enhancement);
 field(apText("Bonus d’altération","Enhancement bonus"),track("enhancement",n));
 header("Matériaux","Materials");
 const fr={ordinaryAmmo:"Aucune",steel:"Acier",iron:"Fer",wood:"Bois",stone:"Pierre",bone:"Os",alchemicalSilver:"Argent alchimique",mithral:"Mithral",coldIron:"Fer froid",adamantine:"Adamantium"};
 const en={ordinaryAmmo:"None",steel:"Steel",iron:"Iron",wood:"Wood",stone:"Stone",bone:"Bone",alchemicalSilver:"Alchemical silver",mithral:"Mithral",coldIron:"Cold iron",adamantine:"Adamantine"};
 function materialRow(key,label,value){
  const select=track(key,doc.createElement("select"));
  for(const id of AP_MATERIALS.filter(x=>x!=="silver")){
   const option=doc.createElement("option");option.value=id;option.textContent=apText(fr[id],en[id]);select.append(option);
  }
  select.value=value.custom?"ordinaryAmmo":value.value;
  const custom=checkbox(key+"Custom",apText("Personnalisé","Custom"),value.custom);
  const input=track(key+"Text",doc.createElement("input"));input.type="text";input.maxLength=200;input.value=value.custom?value.value:"";
  field(label,select,input,custom);
  return {select,input,custom:controls[key+"Custom"]};
 }
 const base=materialRow("baseMaterial",apText("Matériau de base","Base material"),profile.baseMaterial);
 const override=materialRow("material",apText("Matériau","Material"),profile.materialOverride);
 header("Complément","Additional");
 group(checkbox("epic",apText("Épique","Epic"),profile.epic),checkbox("magic",apText("Magique","Magic"),profile.magic));
 header("Traits d’alignement","Alignment traits");
 const frAlign={good:"Bien",evil:"Mal",lawful:"Loi",chaotic:"Chaos"};
 const enAlign={good:"Good",evil:"Evil",lawful:"Lawful",chaotic:"Chaotic"};
 group(...["lawful","chaotic","good","evil"].map(id=>checkbox(id,apText(frAlign[id],enAlign[id]),profile.alignments[id])));
 let saving=false;
 const sync=()=>{
  for(const input of Object.values(controls))input.disabled=!enabled||saving;
  for(const row of [base,override]){
   row.select.hidden=row.custom.checked;row.input.hidden=!row.custom.checked;
   row.select.disabled||=row.custom.checked;row.input.disabled||=!row.custom.checked;
  }
  if((apNumber(n.value)??0)>0){controls.magic.checked=true;controls.magic.disabled=true;}
 };
 sync();
 const read=row=>({value:row.custom.checked?row.input.value:row.select.value,custom:row.custom.checked});
 const restore=p=>{
  n.value=String(p.enhancement);controls.magic.checked=p.magic;controls.epic.checked=p.epic;
  for(const [row,value] of [[base,p.baseMaterial],[override,p.materialOverride]]){
   row.custom.checked=value.custom;row.select.value=value.custom?"ordinaryAmmo":value.value;row.input.value=value.custom?value.value:"";
  }
  for(const id of AP_ALIGN)controls[id].checked=p.alignments[id];
 };
 // No names on virtual controls: native submitOnChange must not write
 // unsupported schema fields. Stop their change before native form handler.
 // Save immediately like the weapon sheet; native masterwork stays native.
 for(const control of Object.values(controls))control.addEventListener("change",async ev=>{
  ev.stopPropagation?.();
  if(!enabled||saving)return;
  sync();
  if(data.issues?.length&&!globalThis.confirm?.(apText("Les anciens bonus non pris en charge restent enregistrés mais ne seront pas appliqués. Continuer ?","Unsupported legacy bonuses remain stored but will not apply. Continue?"))){
   restore(apInspect(item).profile??profile);sync();return;
  }
  saving=true;sync();
  try{
   const saved=await apSave(item,{schema:1,enhancement:n.value,magic:controls.magic.checked,epic:controls.epic.checked,
    baseMaterial:read(base),materialOverride:read(override),alignments:Object.fromEntries(AP_ALIGN.map(id=>[id,controls[id].checked]))});
   if(saved?.profile)restore(saved.profile);
  }catch(error){
   restore(apInspect(item).profile??profile);
   globalThis.ui?.notifications?.warn?.(String(error.message??error));
  }finally{saving=false;sync();}
 });
 // Match the screenshot: place the new sections before native Advanced.
 // Match the actual heading text (FR/EN), never a tab navigation label.
 const advanced=[...(section.querySelectorAll?.("h2,h3,h4,.form-header")??[])].find(el=>
  ["avancé","avance","advanced"].includes(String(el.textContent??"").trim().toLowerCase()));
 if(advanced?.parentElement&&typeof advanced.before==="function")advanced.before(box);
 else section.append(box);
 AP_SHEET_LAST.status="rendered";AP_SHEET_LAST.editable=enabled;
}
function apOnRender(hook,app,rendered){
 try{apRender(app,rendered,hook);}
 catch(error){
  AP_SHEET_LAST={...(AP_SHEET_LAST??{}),hook,status:"render-error",error:String(error?.message??error)};
  console.warn("[PF1AE][Ammo] Sheet rendering failed",error);
 }
}
Hooks.once("init",()=>{
 game.settings.register(AP_NS,AP_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:true,
  name:"PF1AE.Settings.AmmunitionBonuses.Name",hint:"PF1AE.Settings.AmmunitionBonuses.Hint"});
 Hooks.on("pf1CreateActionUse",apWrap);
});
for(const hook of ["renderApplicationV2","renderApplication","renderItemSheetPF","renderLootSheetPF","renderItemSheet"])
 Hooks.on(hook,(app,rendered)=>apOnRender(hook,app,rendered));
Hooks.once("ready",()=>{
 const mod=game.modules.get(AP_NS);if(!mod)return;mod.api??={};
 mod.api.ammunition=Object.freeze({isAvailable:apEnabled,inspect:apInspect,save:apSave,previewBonus:apDelta,lastDiagnostic:()=>AP_LAST,sheetDiagnostic:()=>AP_SHEET_LAST?{...AP_SHEET_LAST}:null});
});
