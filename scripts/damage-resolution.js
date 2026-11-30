/**
 * PF1AE damage resolution, material/alignment and combined DR — PF1 11.11 / Foundry 13.
 * Opt-in; native actor.applyDamage still commits HP, THP and nonlethal.
 * No global chat state, no canvas selection, no ability-specific code.
 */
const DR_NS="pf1-automation-engine",DR_SETTING="automaticDamageDefenses";
const DR_AD="pf1-automate-damage";
const DR_SOURCE_FLAG="damageSourceSnapshot",DR_SOURCE_SCHEMA=1;
const DR_PROJECTILES=new WeakMap(),DR_PROJECTILE_WRAPPED=new WeakSet();
const DR_ENERGY=new Set(["acid","cold","electric","fire","sonic"]);
const DR_PHYSICAL=new Set(["bludgeoning","piercing","slashing"]);
const DR_OTHER=new Set(["untyped","force"]);
// Native PF1 identifiers, not localized labels. Mithral counts as silver for DR.
const DR_MATERIALS=new Map([["silver",3],["coldIron",3],["adamantine",4]]);
const DR_SILVER=new Set(["silver","alchemicalSilver","mithral"]);
const DR_ALIGNMENTS=new Set(["lawful","chaotic","good","evil"]);
const DR_KNOWN_MATERIALS=new Set(["steel","iron","wood","stone","bone","bronze","leather","obsidian","gold","cloth","glass","silver","alchemicalSilver","mithral","coldIron","adamantine","natural","ordinaryAmmo"]);
const DR_TAGS=new Set(["precision","nonlethal","areaOfEffect"]);
const DR_SEEN=new WeakSet(),DR_LAST=new Map();
const drText=(fr,en)=>String(game.i18n?.lang??"").startsWith("fr")?fr:en;
const drAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 game.modules.get(DR_NS)?.active===true&&!game.modules.get(DR_AD)?.active&&
 game.settings.get(DR_NS,"genericEnabled")===true&&game.settings.get(DR_NS,DR_SETTING)===true;
const drArray=x=>Array.isArray(x)?x:x instanceof Set?[...x]:typeof x?.values==="function"?[...x.values()]:null;
const drCustom=x=>typeof x==="string"?x.trim().length>0:(drArray(x)?.length??0)>0;
function drFail(reason){return {supported:false,reason}}
function drIds(trait){
 if(trait==null)return [];
 if(drCustom(trait.custom))throw Error("custom-damage-trait");
 const ids=drArray(trait.standard??trait.value);
 if(!ids||ids.some(x=>typeof x!=="string"))throw Error("unverified-damage-trait");
 return ids;
}
function drEntries(trait){
 if(trait==null)return [];
 if(drCustom(trait.custom))throw Error("custom-resistance");
 const list=drArray(trait.value);
 if(!list)throw Error("unverified-resistance");
 return list.map(row=>{
  const types=drArray(row?.types);
  if(!types||types.some(t=>typeof t!=="string")||!Number.isSafeInteger(row.amount)||row.amount<0)
   throw Error("unverified-resistance-entry");
  return {amount:row.amount,types:types.filter(Boolean),operator:row.operator};
 });
}
const drFloor=n=>Math.floor(n+Number.EPSILON*Math.max(1,Math.abs(n))*4);

 // Ability damage/drain is a different destination, not HP damage.
 // Native IDs use a reserved module-specific raw key. Discover the
 // registry's actual key rather than assuming a namespace separator.
 const DR_TYPE_SETTING="experimentalAbilityDamageTypes";
 const DR_TYPE_DEFS=new Map();
 for(const [ability,fr,en] of [["str","Force","Strength"],["dex","Dextérité","Dexterity"],["con","Constitution","Constitution"],["int","Intelligence","Intelligence"],["wis","Sagesse","Wisdom"],["cha","Charisme","Charisma"]]){
  for(const kind of ["damage","drain"]){
   const id="pf1ae-ability-"+kind+"-"+ability;
   DR_TYPE_DEFS.set(id,Object.freeze({id,ability,kind,operation:"inflict",
    key:"PF1AE.AbilityDamageTypes."+kind+"."+ability,
    fr:(kind==="damage"?"Affaiblissement de ":"Diminution de ")+fr,
    en:en+(kind==="damage"?" damage":" drain")}));
   const restoreId="pf1ae-ability-restore-"+kind+"-"+ability;
   DR_TYPE_DEFS.set(restoreId,Object.freeze({id:restoreId,ability,kind,operation:"restore",
    key:"PF1AE.AbilityDamageTypes.restore."+kind+"."+ability,
    fr:(kind==="damage"?"Soins des affaiblissements — ":"Soins des diminutions — ")+fr,
    en:"Restore "+en+(kind==="damage"?" damage":" drain")}));
  }
 }
 const DR_TYPE_NATIVE_KEYS=new Map(),DR_TYPE_BUTTONS=new WeakSet();
 let DR_TYPE_SETTING_REGISTERED=false,DR_TYPE_STATUS={status:"waiting-for-registry",registered:0};
 function drRegisterTypeSetting(){
  if(DR_TYPE_SETTING_REGISTERED)return;
  game.settings.register(DR_NS,DR_TYPE_SETTING,{scope:"world",config:true,restricted:true,
   type:Boolean,default:false,requiresReload:true,
   name:"PF1AE.Settings.ExperimentalAbilityDamageTypes.Name",
   hint:"PF1AE.Settings.ExperimentalAbilityDamageTypes.Hint"});
  DR_TYPE_SETTING_REGISTERED=true;
 }
 function drTypeEnabled(){
  try{return game.settings.get(DR_NS,DR_TYPE_SETTING)===true;}catch(_){return false;}
 }
 function drNativeTypeEntry(reg,id){
  const matches=[...reg.entries()].filter(([key,entry])=>
   entry?.namespace===DR_NS&&(entry._id===id||entry.id===id||key===id));
  if(matches.length>1)throw Error("Duplicate native ability damage ID: "+id);
  return matches[0]??null;
 }
 function drRegisterAbilityTypes(reg){
  const added=[];
  try{
   drRegisterTypeSetting();
   if(game.release?.generation!==13||game.system?.id!=="pf1"||game.system?.version!=="11.11"||
      !game.modules.get(DR_NS)?.active){
    DR_TYPE_STATUS={status:"unsupported-system",registered:0};return;
   }
   if(!drTypeEnabled()){DR_TYPE_STATUS={status:"disabled",registered:0};return;}
   if(game.modules.get(DR_AD)?.active){
    DR_TYPE_STATUS={status:"automate-damage-conflict",registered:0};return;
   }
   if(typeof reg?.register!=="function"||typeof reg?.unregister!=="function"||
      typeof reg?.entries!=="function"||typeof reg?.get!=="function")
    throw Error("Native damage type registry contract unavailable");
   // Preflight collisions. Never overwrite another module or PF1 type.
   for(const id of DR_TYPE_DEFS.keys()){
    const current=reg.get(id);
    if(current&&current.namespace!==DR_NS)throw Error("Damage type ID already in use: "+id);
   }
   const resolved=new Map();
   for(const def of DR_TYPE_DEFS.values()){
    let found=drNativeTypeEntry(reg,def.id);
    if(!found){
     reg.register(DR_NS,def.id,{name:def.key,category:"misc",img:drAbilityIcon(def),
      color:def.operation==="restore"?"#43846a":def.kind==="damage"?"#a86b32":"#79558e",
      flags:{ability:def.ability,kind:def.kind,operation:def.operation,destination:"ability"}});
     added.push(def.id);
     found=drNativeTypeEntry(reg,def.id);
    }
    if(!found||typeof found[0]!=="string"||reg.get(found[0])!==found[1]||
       found[1].category!=="misc"||found[1].flags?.destination!=="ability"||
       found[1].flags?.ability!==def.ability||found[1].flags?.kind!==def.kind||
       (found[1].flags?.operation??"inflict")!==def.operation)
     throw Error("Native damage type registration not verified: "+def.id);
    resolved.set(found[0],def.id);
   }
   DR_TYPE_NATIVE_KEYS.clear();
   for(const [key,id] of resolved)DR_TYPE_NATIVE_KEYS.set(key,id);
   DR_TYPE_STATUS={status:"registered",registered:resolved.size};
  }catch(error){
   // Roll back only entries added by this attempt. Preserve all prior
   // native/third-party entries; don't try to repair or overwrite them.
   for(const id of added.reverse())try{reg.unregister(DR_NS,id);}catch(rollback){
    console.error("[PF1AE][Damage types] Rollback failed",id,rollback);
   }
   DR_TYPE_STATUS={status:"registration-failed",registered:0,reason:String(error?.message??error)};
   console.warn("[PF1AE][Damage types]",DR_TYPE_STATUS.reason);
  }
 }
 // Register at the same native lifecycle boundary as PF1 conditions.
 // No live registry mutation after the system's own preparation.
 Hooks.on("pf1RegisterDamageTypes",drRegisterAbilityTypes);
 function drAbilityDefinition(id){
  if(typeof id!=="string")return null;
  let raw=DR_TYPE_NATIVE_KEYS.get(id)??id;
  // Recognize our reserved raw IDs even if the experimental setting was
  // switched off after a card was saved. No label matching or inference.
  if(!DR_TYPE_DEFS.has(raw)){
   for(const separator of [".",":","/","#"]){
    const prefix=DR_NS+separator;
    if(id.startsWith(prefix)&&DR_TYPE_DEFS.has(id.slice(prefix.length))){
     raw=id.slice(prefix.length);break;
    }
   }
  }
  return DR_TYPE_DEFS.get(raw)??null;
 }

 // Keep native registry categories and controls intact. The selector only
 // supports physical/energy/misc, so regroup its DOM after native render.
 function drAbilityIcon(def){return "modules/"+DR_NS+"/icons/ability-types/"+def.id+".svg";}
 let DR_SELECTOR_LAST=null;
 function drSelectorType(node){
  if(!node)return null;
  for(const a of ["data-type","data-damage-type","data-id","data-value","value","name"]){
   const value=node.getAttribute?.(a);
   const def=drAbilityDefinition(value);
   if(def)return def;
  }
  // Native PF1 displays registered image paths in the tile. Match only
  // our exact bundled filenames, not labels or arbitrary damage types.
  const img=node.matches?.("img")?node:node.querySelector?.("img");
  const path=img?.getAttribute?.("src")??"";
  const prefix="modules/"+DR_NS+"/icons/ability-types/";
  if(path.startsWith(prefix)&&path.endsWith(".svg"))
   return DR_TYPE_DEFS.get(path.slice(prefix.length,-4))??null;
  return null;
 }
 // A generic choice is only a presentation of an existing native ID.
 // Never register placeholder IDs or store a guessed/custom schema field.
 const DR_ACTION_SHEETS=new Map(),DR_ACTION_EDITS=new WeakSet();
 let DR_ACTION_SELECTOR_LAST=null;
 const DR_ABILITIES=[["str","Force","Strength"],["dex","Dextérité","Dexterity"],["con","Constitution","Constitution"],["int","Intelligence","Intelligence"],["wis","Sagesse","Wisdom"],["cha","Charisme","Charisma"]];
 function drActionTypePath(name){
  const normalized=String(name??"").replace(/\[([a-zA-Z0-9]+)\]/g,".$1");
  const m=/^damage\.(parts|critParts)\.(0|[1-9]\d*)\.formula$/.exec(normalized);
  if(!m||!Number.isSafeInteger(Number(m[2])))return null;
  return {group:m[1],index:Number(m[2]),path:"damage."+m[1]+"."+m[2]+".types"};
 }
 function drActionPart(action,row){
  const parts=action?.damage?.[row.group];
  if(!Array.isArray(parts)||row.index>=parts.length)return null;
  const part=parts[row.index],types=drArray(part?.types);
  if(typeof part?.formula!=="string"||!types||types.some(t=>typeof t!=="string"))return null;
  return {parts,part,types};
 }
 function drSingleAbility(types){
  // Unsupported mixed/multiple types remain editable in the full native selector.
  return types.length===1?drAbilityDefinition(types[0]):null;
 }
 function drReplaceAbility(types,ability){
  const old=drSingleAbility(types);
  if(!old||!DR_ABILITIES.some(([id])=>id===ability))return null;
  const next=old.operation==="restore"?"pf1ae-ability-restore-"+old.kind+"-"+ability:"pf1ae-ability-"+old.kind+"-"+ability;
  const native=[...DR_TYPE_NATIVE_KEYS].find(([,id])=>id===next)?.[0];
  return native?[native]:null;
 }
 function drLiveAction(sheet){
  const action=sheet?.action,item=sheet?.item??action?.item;
  const id=action?.id??action?._id;
  if(!id||item?.documentName!=="Item"||!action?.uuid)return null;
  const live=item.actions?.get?.(id);
  if(!live||live.uuid!==action.uuid||typeof live.update!=="function")return null;
  return {action:live,item};
 }
 function drCanEditAction(sheet,item){
  return sheet.isEditable!==false&&(game.user?.isGM===true||item.isOwner===true||item.testUserPermission?.(game.user,"OWNER")===true);
 }
 function drSameTypes(a,b){return a.length===b.length&&a.every((t,i)=>t===b[i]);}
 async function drSaveAbility(sheet,row,expected,ability){
  const context=drLiveAction(sheet);
  if(!context||!drCanEditAction(sheet,context.item)||!drTypeEnabled()||DR_TYPE_STATUS.status!=="registered")
   throw Error("Native action update unavailable");
  const {action,item}=context;
  if(DR_ACTION_EDITS.has(item))throw Error("Another PF1AE action update is pending");
  const current=drActionPart(action,row);
  if(!current||current.part.formula!==expected.formula||current.parts.length!==expected.length||!drSameTypes(current.types,expected.types))
   throw Error("Damage instance changed; reopen the action");
  const bound=DR_ACTION_SHEETS.get(action.uuid);
  if(!bound||bound.sheet!==sheet||!bound.root.contains(row.input))
   throw Error("Damage instance UI changed; reopen the action");
  // A native sheet may contain unsubmitted formula edits or a new row.
  // Never overwrite them with a stale snapshot of the component array.
  for(const field of drActionRows(bound.root).rows.values()){
   const live=drActionPart(action,field);
   if(!live||typeof field.input.value==="string"&&field.input.value!==live.part.formula)
    throw Error("Save native damage formulas before changing the ability");
  }
  const desired=drReplaceAbility(current.types,ability);
  if(!desired)throw Error("Ambiguous ability damage instance");
  if(drSameTypes(current.types,desired))return true;
  // Update only the native damage-part array via its component API.
  // Serialize every part without dropping schema fields or critical parts.
  const next=current.parts.map(p=>typeof p?.toObject==="function"?p.toObject():null);
  if(next.some(p=>!p||!Array.isArray(p.types)||typeof p.formula!=="string"))throw Error("Native damage serialization unavailable");
  next[row.index]={...next[row.index],types:desired};
  DR_ACTION_EDITS.add(item);
  try{
   await action.update({["damage."+row.group]:next});
   const saved=drLiveAction(sheet),part=saved&&drActionPart(saved.action,row);
   if(!part||!drSameTypes(part.types,desired))throw Error("Native update not verified; reopen the action");
   return true;
  }finally{DR_ACTION_EDITS.delete(item);}
 }
 // Recognize a native formula field even when the new row has not yet
 // been persisted by PF1. Only a later document write needs a live model.
 function drActionRows(root){
  const rows=new Map(),duplicates=new Set(),inputs=[...root.querySelectorAll("input[name]")];
  for(const input of inputs){
   const row=drActionTypePath(input.getAttribute("name"));
   if(!row||typeof input.insertAdjacentElement!=="function")continue;
   if(rows.has(row.path)){duplicates.add(row.path);continue;}
   rows.set(row.path,{...row,input});
  }
  for(const path of duplicates)rows.delete(path);
  return {rows,inputs};
 }
 function drRenderActionAbility(sheet,html){
  if(!drTypeEnabled()||DR_TYPE_STATUS.status!=="registered")return;
  const cls=globalThis.pf1?.applications?.component?.ItemActionSheet;
  if(!(typeof cls==="function"&&sheet instanceof cls)&&sheet?.constructor?.name!=="ItemActionSheet")return;
  const context=drLiveAction(sheet);
  const candidate=html?.[0]??html??sheet.element?.[0]??sheet.element;
  const root=candidate?.querySelector?candidate:null;
  if(!root||!context){DR_ACTION_SELECTOR_LAST={status:"native-action-unavailable"};return;}
  const {action,item}=context;
  const uuid=action.uuid,{rows,inputs}=drActionRows(root);
  DR_ACTION_SHEETS.set(uuid,{sheet,root,rows,healing:action.actionType==="heal"||action.isHealing===true});
  // Bound cached UI references; closing a sheet also removes its entry.
  if(DR_ACTION_SHEETS.size>128)DR_ACTION_SHEETS.delete(DR_ACTION_SHEETS.keys().next().value);
  let count=0;
  const rowDiagnostics=[];
  for(const row of rows.values()){
   const model=drActionPart(action,row);
   const serializable=!!model&&model.parts.every(p=>typeof p?.toObject==="function");
   const def=model&&drSingleAbility(model.types);
   const selector=row.input.nextElementSibling;
   const existing=selector?.getAttribute?.("data-pf1ae-ability-select")===row.path?selector:null;
   rowDiagnostics.push({path:row.path,modelPresent:!!model,serializable,formulaMatches:!!model&&(typeof row.input.value!=="string"||row.input.value===model.part.formula),types:model?.types??null});
   if(!def||!serializable){existing?.remove();continue;}
   const {part,types,parts}=model;
   existing?.remove();
   const select=root.ownerDocument.createElement("select");
   select.setAttribute("data-pf1ae-ability-select",row.path);
   select.setAttribute("aria-label",drText("Caractéristique","Ability score"));
   select.title=drText("Caractéristique affectée","Affected ability score");
   select.style.cssText="flex:0 1 11rem;min-width:5rem;max-width:100%;margin-left:0.25rem;";
   for(const [id,fr,en] of DR_ABILITIES){
    const option=root.ownerDocument.createElement("option");option.value=id;option.textContent=drText(fr,en);select.append(option);
   }
   select.value=def.ability;
   select.disabled=!drCanEditAction(sheet,item);
   const expected={formula:part.formula,types:[...types],length:parts.length};
   for(const type of ["input","click","pointerdown","mousedown"])select.addEventListener(type,event=>event.stopPropagation());
   select.addEventListener("change",async event=>{
    event.stopPropagation();
    const desired=select.value;
    select.disabled=true;
    try{
     await drSaveAbility(sheet,row,expected,desired);
     DR_ACTION_SELECTOR_LAST={status:"saved",path:row.path,ability:desired};
     // The native document update may already have rerendered the sheet.
     // Refresh the native displayed type, not a local fake damage label.
     if(typeof sheet.render==="function"&&sheet.rendered!==false)sheet.render(false);
    }catch(error){
     select.value=def.ability;
     DR_ACTION_SELECTOR_LAST={status:"save-unverified",path:row.path,reason:String(error?.message??error)};
     globalThis.ui?.notifications?.warn?.(drText("PF1AE : modification non confirmée. Rouvre la fiche d'action.","PF1AE: change not confirmed. Reopen the action sheet."));
    }finally{select.disabled=!drCanEditAction(sheet,item);}
   });
   row.input.insertAdjacentElement("afterend",select);count++;
  }
  DR_ACTION_SELECTOR_LAST={status:rows.size?"rendered":"native-formula-fields-not-found",rows:rows.size,dropdowns:count,
   rowDetails:rowDiagnostics,fields:inputs.map(el=>el.getAttribute("name")).filter(n=>String(n).includes("damage")).slice(0,40)};
 }
 function drRenderActionAbilitySafe(sheet,html){
  try{drRenderActionAbility(sheet,html);}catch(error){
   DR_ACTION_SELECTOR_LAST={status:"render-error",reason:String(error?.message??error)};
   console.warn("[PF1AE][Ability action sheet]",error);
  }
 }
 // Only the native selector form scrolls: the header and submit footer
 // are separate siblings of .form-body in the reported PF1 11.11 markup.
 function drSelectorScroll(app,form){
  if(!form?.matches("form.damage-type-selector"))return false;
  const content=form.querySelector(".window-content"),
   body=content?.querySelector(".form-body"),
   footer=content?.querySelector(".form-footer"),
   header=form.querySelector(".window-header");
  if(!content||!body||!footer||body.parentElement!==content||footer.parentElement!==content)return false;
  Object.assign(form.style,{display:"flex",flexDirection:"column",minHeight:"0",maxHeight:"calc(100dvh - 8px)",overflow:"hidden"});
  Object.assign(content.style,{display:"flex",flexDirection:"column",flex:"1 1 auto",minHeight:"0",overflow:"hidden"});
  Object.assign(body.style,{flex:"1 1 auto",minHeight:"0",overflowY:"auto",overflowX:"hidden"});
  footer.style.flexShrink="0";
  if(header)header.style.flexShrink="0";
  // A window opened low in the viewport may still extend below it.
  // Use Foundry's positioning API, not direct changes to stored coordinates.
  const height=globalThis.innerHeight,rect=form.getBoundingClientRect?.();
  if(Number.isFinite(height)&&height>0&&rect&&rect.bottom>height&&rect.top>0&&typeof app.setPosition==="function"){
   const top=Math.max(0,Math.min(rect.top,height-rect.height-4));
   if(top<rect.top)app.setPosition({top});
  }
  return true;
 }
 function drGenericAbilityIcon(operation,kind){
  return "modules/"+DR_NS+"/icons/ability-types/generic-"+operation+"-"+kind+".svg";
 }
 function drSelectorLayout(app,html){
  if(!drTypeEnabled()||DR_TYPE_STATUS.status!=="registered")return;
  const cls=globalThis.pf1?.applications?.DamageTypeSelector;
  if(!(typeof cls==="function"&&app instanceof cls)&&app?.constructor?.name!=="DamageTypeSelector")return;
  const roots=[app.window?.content,html,app.element].map(x=>x?.querySelector?x:x?.[0]).filter(x=>x?.querySelector);
  const root=roots.find(x=>x.querySelector('[data-action="toggleDamageType"]'));
  if(!root){DR_SELECTOR_LAST={status:"native-controls-not-found"};return;}
  const form=root.matches?.("form")?root:root.closest?.("form");
  const scrollable=drSelectorScroll(app,form);
  if(root.querySelector("[data-pf1ae-generic-ability]"))return;
  const formId=form?.id??"";
  let binding=null;
  for(const [uuid,entry] of DR_ACTION_SHEETS){
   if(entry.sheet.rendered===false)continue;
   // Read the current HTML rather than the render-time model snapshot.
   // Native PF1 may append a new damage row before updating the action.
   for(const row of drActionRows(entry.root).rows.values()){
    const expected="DamageTypeSelector-"+uuid.replaceAll(".","-")+"-"+row.path.replaceAll(".","_");
    if(formId===expected&&entry.root.contains(row.input)){binding={...entry,row};break;}
   }
   if(binding)break;
  }
  // The actual reported PF1 selector has the action UUID and native
  // damage instance path in its ID. Never simplify other selector usages.
  if(!binding){DR_SELECTOR_LAST={status:"native-action-row-not-verified",formId,scrollable};return;}
  const live=drLiveAction(binding.sheet);
  if(!live||!drCanEditAction(binding.sheet,live.item)){
   DR_SELECTOR_LAST={status:"native-selector-state-not-verified"};return;
  }
  // Verified PF1 11.11 markup: each native tile has its data-id and
  // a checkbox. Read the live checked property (not the HTML attribute).
  // Do not assume the selector exposes a public app.types getter.
  const nativeControls=[...root.querySelectorAll('[data-action="toggleDamageType"]')];
  const checked=[];
  for(const control of nativeControls){
   const checkbox=control.querySelector('input[type="checkbox"]'),id=control.getAttribute("data-id");
   if(!id||typeof checkbox?.checked!=="boolean"){
    DR_SELECTOR_LAST={status:"native-selector-checkbox-not-verified",id};return;
   }
   if(checkbox.checked)checked.push(id);
  }
  const selected=checked;
  const abilitySelected=selected.filter(id=>drAbilityDefinition(id));
  const operation=binding.healing?"restore":"inflict";
  // Keep the full native options accessible for preexisting unusual/mixed
  // configurations, including restoration on non-healing actions.
  if(abilitySelected.length>1||abilitySelected.some(id=>drAbilityDefinition(id).operation!==operation)||
    (abilitySelected.length===1&&selected.length!==1)){
   DR_SELECTOR_LAST={status:"native-legacy-selection"};return;
  }
  const tiles=new Map();
  for(const control of root.querySelectorAll('[data-action="toggleDamageType"]')){
   const def=drSelectorType(control);if(!def)continue;
   if(tiles.has(def.id)){DR_SELECTOR_LAST={status:"ambiguous-native-tiles"};return;}
   tiles.set(def.id,control);
  }
  if(tiles.size!==DR_TYPE_DEFS.size){DR_SELECTOR_LAST={status:"incomplete-native-tiles",found:tiles.size};return;}
  const nodes=[...tiles.values()],list=nodes[0].parentElement;
  if(!list?.matches(".icon-row")||!nodes.every(node=>node.parentElement===list&&node.matches('.damage-type[data-action="toggleDamageType"]'))){
   DR_SELECTOR_LAST={status:"unverified-native-category"};return;
  }
  const display=new Map();
  for(const kind of ["damage","drain"]){
   const active=abilitySelected.map(drAbilityDefinition).find(def=>def.kind===kind);
   const id=active?.id??("pf1ae-ability-"+(operation==="restore"?"restore-":"")+kind+"-str");
   const tile=tiles.get(id),label=tile?.querySelector(".name"),img=tile?.querySelector("img");
   if(!tile||!label||!img){DR_SELECTOR_LAST={status:"native-tile-label-not-found"};return;}
   const name=operation==="restore"?(kind==="damage"?drText("Soins affaibl.","Heal damage"):drText("Soins dimin.","Heal drain")):
    kind==="damage"?drText("Affaiblissement","Ability damage"):drText("Diminution","Ability drain");
   display.set(id,{tile,label,img,name,kind});
  }
  // The visible tiles are the ORIGINAL native controls: their checkbox,
  // action and data-id remain intact. Hide other nodes without removing
  // them or registering non-resolvable generic damage types.
  for(const [id,tile] of tiles){
   const option=display.get(id);
   if(!option){tile.hidden=true;tile.style.display="none";continue;}
   option.label.textContent=option.name;
   option.img.src=drGenericAbilityIcon(operation,option.kind);
   tile.setAttribute("data-pf1ae-generic-ability","true");
   tile.title=drText("Force par défaut ; choisis la caractéristique sur la ligne de dégâts après validation.","Strength by default; choose the ability on the damage row after saving.");
  }
  DR_SELECTOR_LAST={status:"rendered",count:tiles.size,visible:2,operation,path:binding.row.path,defaultAbility:"str",
   modelPresent:!!drActionPart(live.action,binding.row),selected:[...selected],scrollable};
 }
 function drRenderSelector(app,html){
  try{drSelectorLayout(app,html);}catch(error){
   DR_SELECTOR_LAST={status:"render-error",reason:String(error?.message??error)};
   console.warn("[PF1AE][Damage selector]",error);
  }
 }

 function drTypeInfo(def){
  const nativeId=[...DR_TYPE_NATIVE_KEYS].find(([,id])=>id===def.id)?.[0]??null;
  const label=game.i18n?.localize?.(def.key);
  return {id:def.id,nativeId,ability:def.ability,kind:def.kind,operation:def.operation,
   label:typeof label==="string"&&label!==def.key?label:drText(def.fr,def.en),
   img:drAbilityIcon(def),
   registered:DR_TYPE_STATUS.status==="registered"&&nativeId!==null};
 }
 // Pure partition of evaluated components, without rolling, targeting,
 // save resolution, critical multiplication, or writing to documents.
 // Reject a single mixed ability/HP part or any ambiguous damage type.
 function drPartitionTypes(components){
  if(!Array.isArray(components)||!components.length||components.length>500)
   return drFail("missing-typed-damage");
  const hitPointComponents=[],abilityComponents=[];
  try{
   for(const component of components){
    const value=component?.value??component?.amount;
    const types=drArray(component?.types??component?.damageType?.types??component?.damageType);
    if(!Number.isSafeInteger(value)||value<0||!types?.length||types.some(id=>typeof id!=="string"))
     return drFail("unverified-damage-component");
    const unique=[...new Set(types)],ability=unique.filter(id=>drAbilityDefinition(id));
    if(ability.length){
     if(unique.length!==1)return drFail("mixed-ability-damage-component");
     const def=drAbilityDefinition(ability[0]);
     abilityComponents.push({value,typeId:ability[0],ability:def.ability,kind:def.kind,operation:def.operation});
    }else{
     drComponents([{value,types:unique}]);
     hitPointComponents.push({value,types:unique});
    }
   }
   return {supported:true,hitPointComponents,abilityComponents};
  }catch(error){return drFail(String(error?.message??error));}
 }
 const drHasAbilityPart=part=>(drArray(part?.types??part?.damageType?.types??part?.damageType)??[])
  .some(id=>drAbilityDefinition(id)!==null);
 function drHasAbilityCard(message,index){
  try{
   const attacks=drArray(message?.systemRolls?.attacks);
   if(!attacks)return false;
   // If the caller did not preserve the attack index, protect the whole
   // card. Include critical parts as well: v1.52.9 cannot split the attack.
   const rows=Number.isSafeInteger(index)&&index>=0&&index<attacks.length?[attacks[index]]:attacks;
   return rows.some(attack=>[...(drArray(attack?.damage)??[]),...(drArray(attack?.critDamage)??[])]
    .some(drHasAbilityPart));
  }catch(_){return false;}
 }
 function drGuardAbilityHP(actor,options){
  if(!options)return false;
  let message=options.message;
  if(!message&&typeof options.reference==="string"&&options.reference.startsWith("ChatMessage.")){
   const id=options.reference.slice("ChatMessage.".length);
   const candidate=game.messages?.get?.(id);
   if(candidate?.uuid===options.reference)message=candidate;
  }
  if(!(drArray(options.instances)??[]).some(drHasAbilityPart)&&!drHasAbilityPart(options)&&
     !drHasAbilityCard(message,options.attackIndex))return false;
  // Even the manual-dialog/disabled-automation paths must never convert
  // identified ability loss into a health delta. Separate chat controls
  // apply verified components without going through this combined total.
  options.value=0;options.ratio=1;options.reduction=0;
  drRemember(actor,drFail("ability-damage-requires-separate-application"));
  globalThis.ui?.notifications?.warn?.(drText(
   "Dégâts de caractéristiques : application séparée requise. N’applique pas le total aux PV.",
   "Ability damage: separate application required. Do not apply the total to HP."));
  return true;
 }
 function drRenderAbilityGuard(message,html){
  if(!drHasAbilityCard(message))return;
  const root=html?.[0]??html;
  if(!root?.querySelectorAll)return;
  const warning=drText("Utilise les commandes d’application séparées.","Use the separate application controls.");
  for(const button of root.querySelectorAll('[data-action="applyDamage"]')){
   const index=button.closest?.("[data-index]")?.dataset?.index;
   const numeric=typeof index==="string"&&/^\d+$/.test(index)?Number(index):undefined;
   if(!drHasAbilityCard(message,numeric))continue;
   if("disabled" in button)button.disabled=true;
   button.setAttribute?.("aria-disabled","true");
   button.title=warning;
   if(DR_TYPE_BUTTONS.has(button))continue;
   DR_TYPE_BUTTONS.add(button);
   const block=event=>{
    event.preventDefault?.();event.stopImmediatePropagation?.();
    globalThis.ui?.notifications?.warn?.(warning);
   };
   button.addEventListener?.("click",block,true);
   button.addEventListener?.("contextmenu",block,true);
  }
 }

function drComponents(input){
 if(!Array.isArray(input)||!input.length||input.length>500)throw Error("missing-typed-damage");
 return input.map(x=>{
  const amount=x?.value??x?.amount,types=drArray(x?.types??x?.damageType);
  if(!Number.isSafeInteger(amount)||amount<0||!types)throw Error("unverified-damage-component");
  if(types.some(id=>drAbilityDefinition(id)))throw Error("ability-damage-requires-separate-application");
  const tags=[...new Set(types.filter(t=>DR_TAGS.has(t)))];
  const ids=[...new Set(types.filter(t=>!DR_TAGS.has(t)))];
  if(ids.length!==1||!DR_ENERGY.has(ids[0])&&!DR_PHYSICAL.has(ids[0])&&!DR_OTHER.has(ids[0]))
   throw Error("mixed-or-unsupported-damage-type");
  return {type:ids[0],amount,tags};
 });
}
// A false answer is allowed only with a complete recognized material profile.
// Enhancement substitutes for material DR only, never for object hardness.
function drMaterialBypass(bypass,material){
 if(!material||!DR_MATERIALS.has(bypass))return null;
 const {normal,addons,enhancement}=material;
 if(Number.isSafeInteger(enhancement)&&enhancement>=DR_MATERIALS.get(bypass))return true;
 const extra=drArray(addons);
 if(typeof normal!=="string"||!extra||extra.some(x=>typeof x!=="string"))return null;
 const ids=[normal,...extra];
 if(ids.some(id=>bypass==="silver"?DR_SILVER.has(id):id===bypass))return true;
 if(!Number.isSafeInteger(enhancement)||enhancement<0||ids.some(id=>!DR_KNOWN_MATERIALS.has(id)))return null;
 return false;
}
// Three-valued predicate: true = bypass, false = reduction applies,
 // null = provenance unavailable. A verified decisive AND/OR branch suffices.
function drCriterion(id,{type,magic,material,alignment,epic}){
 const bypass=id==="alchemicalSilver"?"silver":id;
 if(DR_PHYSICAL.has(bypass))return {value:bypass===type};
 if(bypass==="magic")return {value:typeof magic==="boolean"?magic:null,reason:"unknown-magic-bypass"};
 if(bypass==="epic")return {value:typeof epic==="boolean"?epic:null,reason:"unknown-epic-bypass"};
 if(DR_MATERIALS.has(bypass))return {value:drMaterialBypass(bypass,material),reason:"unknown-material-bypass"};
 if(DR_ALIGNMENTS.has(bypass)){
  if(Number.isSafeInteger(alignment?.enhancement)&&alignment.enhancement>=5)return {value:true};
  const value=alignment?.values?.[bypass];
  return {value:typeof value==="boolean"?value:null,reason:"unknown-alignment-bypass"};
 }
 return {value:null,reason:"material-alignment-damage-reduction"};
}
function drEvaluateReduction(entry,context){
 if(!entry.types.length)return {value:false};
 if(entry.types.length>1&&typeof entry.operator!=="boolean")return {value:null,reason:"complex-damage-reduction"};
 const checks=entry.types.map(id=>drCriterion(id,context));
 // PF1-style boolean convention (also used by Automate Damage):
 // true = OR (any), false = AND (all). Single criterion ignores operator.
 if(entry.types.length===1)return checks[0];
 const any=entry.operator===true;
 if(checks.some(check=>check.value===any))return {value:any};
 const uncertain=checks.find(check=>check.value===null);
 if(uncertain)return uncertain;
 return {value:!any};
}
// Object rules must be explicitly opted into for an actor proxy. A
// construct, animated object or other NPC with hardness remains a creature.
// Vehicles have their own siege rules and are not assumed ordinary objects.
function drTargetKind(actor){
 const mode=actor?.getFlag?.(DR_NS,"objectDamageMode")??actor?.flags?.[DR_NS]?.objectDamageMode;
 if(mode==="standard")return "object";
 if(mode!=null)return null;
 return ["character","npc"].includes(actor?.type)?"creature":null;
}
function drActualAdamantine(material){
 if(!material)return null;
 const ids=[material.normal,...(drArray(material.addons)??[])];
 if(ids.includes("adamantine"))return true;
 if(!drArray(material.addons)||ids.some(id=>!DR_KNOWN_MATERIALS.has(id)))return null;
 return false;
}
function drPreview({actor,components,ratio=1,sourceKind=null,magic=null,material=null,alignment=null,epic=null,
 delivery=null,targetKind=drTargetKind(actor),asNonlethal=false}={}){
 try{
  if(!actor?.system?.traits)return drFail("missing-native-traits");
  if(ratio!==1&&ratio!==0.5)return drFail("unsupported-ratio");
  const rows=drComponents(components),traits=actor.system.traits;
  if(!asNonlethal&&rows.some(r=>r.tags.includes("nonlethal")))return drFail("mixed-or-unverified-nonlethal");
  // PF1 cannot separate lethal and nonlethal components in one HP call.
  if(asNonlethal&&rows.some(r=>r.tags.includes("nonlethal"))&&rows.some(r=>!r.tags.includes("nonlethal")))
   return drFail("mixed-nonlethal");
  const hardness=Number(traits.hardness??0),object=targetKind==="object";
  if(!Number.isSafeInteger(hardness)||hardness<0)return drFail("invalid-hardness");
  if(hardness>0&&!["creature","object"].includes(targetKind))return drFail("unknown-hardness-target");
  if(object&&rows.some(r=>r.tags.includes("precision")&&r.amount>0))return drFail("object-precision-damage");
  if(object&&sourceKind==="weapon"&&!["melee","ranged"].includes(delivery)&&
     rows.some(r=>DR_PHYSICAL.has(r.type)&&r.amount>0))return drFail("unknown-object-delivery");
  const immunity=new Set(drIds(traits.di)),vulnerability=new Set(drIds(traits.dv));
  const immuneNonlethal=asNonlethal&&(object||immunity.has("nonlethal"));
  // Modifier-tag defenses may involve only a fraction of a mixed roll.
  // Until exact provenance is available, require manual review rather
  // than guessing how much of a physical roll was precision damage.
  if(!immuneNonlethal&&rows.some(r=>r.amount>0&&r.tags.some(t=>t!=="nonlethal"&&(immunity.has(t)||vulnerability.has(t)))))
   return drFail("modifier-tag-defense");
  if(!immuneNonlethal&&asNonlethal&&vulnerability.has("nonlethal"))return drFail("non-energy-vulnerability");
  if(!immuneNonlethal&&sourceKind!=="other"&&rows.some(r=>r.type==="untyped"&&r.amount>0)&&
   drEntries(traits.dr).some(r=>r.amount>0))return drFail("untyped-with-damage-reduction");
  const hasEnergy=rows.some(r=>DR_ENERGY.has(r.type));
  const energy=hasEnergy&&!immuneNonlethal?drEntries(traits.eres):[];
  if(energy.some(r=>r.types.length!==1||!DR_ENERGY.has(r.types[0])))return drFail("complex-energy-resistance");
  // Group same energy type before applying the highest resistance ONCE.
  const groups=new Map();
  for(const r of rows)groups.set(r.type,(groups.get(r.type)??0)+r.amount);
  const result=[];
  let exact=0,rounded=0,objectExact=0,objectRounded=0;
  for(const [type,raw] of groups){
   exact+=raw*ratio;
   const next=drFloor(exact),incoming=next-rounded;rounded=next;
   // Standard object rules: halve energy or physical ranged weapon damage
   // before hardness. Apply the object adjustment only once per component.
   const halve=object&&(DR_ENERGY.has(type)||sourceKind==="weapon"&&delivery==="ranged"&&DR_PHYSICAL.has(type));
   objectExact+=raw*ratio*(halve?0.5:1);
   const objectNext=drFloor(objectExact),adjusted=objectNext-objectRounded;objectRounded=objectNext;
   const immune=immuneNonlethal||immunity.has(type);
   let amount=immune?0:adjusted,resistance=0,extra=0;
   if(!immune&&DR_ENERGY.has(type)){
    resistance=Math.min(amount,Math.max(0,...energy.filter(r=>r.types[0]===type).map(r=>r.amount)));
    // No blanket ordering invented for combined vulnerability + resistance:
    // different PF1 effects explicitly define different orders.
    if(vulnerability.has(type)&&resistance>0&&amount>0)return drFail("combined-vulnerability-resistance");
    amount-=resistance;
    if(vulnerability.has(type)){extra=drFloor(amount*1.5)-amount;amount+=extra}
   }else if(!immune&&vulnerability.has(type)&&incoming>0)return drFail("non-energy-vulnerability");
   result.push({type,raw,incoming,objectAdjustment:incoming-adjusted,immune,resistance,vulnerabilityBonus:extra,damageReduction:0,hardnessReduction:0,final:amount});
  }
  // Highest applicable weapon DR, once per hit. No DR on spell damage.
  let dr=0;
  const physical=result.filter(r=>DR_PHYSICAL.has(r.type)&&r.final>0);
  if(physical.length&&sourceKind!=="other"){
   const reductions=drEntries(traits.dr).filter(r=>r.amount>0);
   if(reductions.length&&sourceKind!=="weapon")return drFail("unknown-physical-source");
   if(reductions.length){
    if(physical.length!==1)return drFail("mixed-physical-damage");
    const type=physical[0].type;
    // Only the strongest non-bypassed reduction applies. An unknown
    // criterion cannot change the result if its amount is already covered.
    const uncertain=[];
    for(const entry of reductions){
     const result=drEvaluateReduction(entry,{type,magic,material,alignment,epic});
     if(result.value===false)dr=Math.max(dr,entry.amount);
     else if(result.value===null)uncertain.push({amount:entry.amount,reason:result.reason});
    }
    const blocking=uncertain.find(entry=>Math.min(physical[0].final,entry.amount)>Math.min(physical[0].final,dr));
    if(blocking)return drFail(blocking.reason);
    const row=physical[0],applied=Math.min(row.final,dr);
    row.damageReduction=applied;row.final-=applied;dr=applied;
   }
  }
  // Hardness is a flat reduction per damage event, not per typed part.
  // Adamantine is a material property, never an enhancement substitute.
  // Only physical weapon damage can establish this bypass; energy riders
  // still face hardness. Ambiguous source is blocked only if consequential.
  let hardnessReduction=0;
  if(hardness>0){
   const physicalLeft=result.filter(r=>DR_PHYSICAL.has(r.type)&&r.final>0);
   const otherLeft=result.filter(r=>!DR_PHYSICAL.has(r.type)&&r.final>0);
   const physicalTotal=physicalLeft.reduce((n,r)=>n+r.final,0);
   const otherTotal=otherLeft.reduce((n,r)=>n+r.final,0);
   const adamantine=hardness<20&&sourceKind==="weapon"?drActualAdamantine(material):
     hardness<20&&sourceKind===null?null:false;
   if(adamantine===null&&physicalTotal&&Math.min(hardness,physicalTotal+otherTotal)>Math.min(hardness,otherTotal))
    return drFail("unknown-hardness-bypass");
   // DR and energy resistance have already been applied. Do not guess
   // a special ordering if vulnerability and hardness coexist.
   if(result.some(r=>r.vulnerabilityBonus>0)&&physicalTotal+otherTotal>0&&
      (adamantine!==true||otherTotal>0))return drFail("combined-vulnerability-hardness");
   let remaining=hardness;
   for(const row of result){
    if(adamantine===true&&DR_PHYSICAL.has(row.type))continue;
    const applied=Math.min(row.final,remaining);
    row.final-=applied;row.hardnessReduction=applied;remaining-=applied;hardnessReduction+=applied;
   }
  }
  return {supported:true,raw:rows.reduce((a,r)=>a+r.amount,0),ratio,incoming:rounded,
   total:result.reduce((a,r)=>a+r.final,0),damageReduction:dr,hardness,hardnessReduction,
   targetKind,objectAdjusted:objectRounded,components:result};
 }catch(e){return drFail(String(e?.message??e))}
}
// Initial material adapter: manufactured melee weapons with no ammunition.
// PF1 11.11 exposes effective normalMaterial/addonMaterial on ItemAction.
// Do not use the launcher's material, localized labels or base material alone.
function drManufacturedMelee(action,item){
 return (action?.actionType==="mwak"&&action.isRanged!==true||action?.actionType==="twak")&&item?.type==="weapon"&&
    item.subType!=="natural"&&item.system?.subType!=="natural"&&action.ammo?.type===null;
}
function drMeleeEnhancement(action,item){
 const bonus=action.enhancementBonus;
 return Number.isSafeInteger(bonus)&&bonus>=0?bonus:
    bonus===null&&item.system?.enh===null?0:null;
}
function drMeleeMaterial(action,item){
 if(!drManufacturedMelee(action,item))return null;
 if(action.material?.normal?.custom!==false||
    item.system?.material?.base?.custom!==false||item.system?.material?.normal?.custom!==false)return null;
 const normal=action.normalMaterial,addons=drArray(action.addonMaterial);
 if(typeof normal!=="string"||!addons||addons.some(x=>typeof x!=="string"))return null;
 return {normal,addons:[...addons],enhancement:drMeleeEnhancement(action,item)};
}
// Explicit action overrides take precedence over item alignment flags.
// A creature's personal alignment is NOT the alignment subtype. Until the
// native prepared subtype contract is verified, accept a complete explicit
// prepared collection only; do not infer absence from a missing field.
function drAlignmentSubtypes(actor){
 const trait=actor?.system?.traits?.creatureSubtypes;
 const total=drArray(trait?.total);
 if(!total||total.some(id=>typeof id!=="string")||drCustom(trait?.custom))return null;
 return total;
}
function drMeleeAlignment(action,item,natural=false){
 if(!natural&&!drManufacturedMelee(action,item))return null;
 const enhancement=natural?drNaturalEnhancement(action):drMeleeEnhancement(action,item);
 const subtypes=drAlignmentSubtypes(action.actor??item.actor);
 const values={};
 for(const id of DR_ALIGNMENTS){
  const override=action.alignments?.[id],base=item.system?.alignments?.[id];
  const flag=typeof override==="boolean"?override:override===null&&typeof base==="boolean"?base:null;
  // A positive alignment on the weapon or a verified matching subtype is sufficient.
  // A negative weapon flag alone does not exclude a creature-subtype bypass.
  values[id]=flag===true||subtypes?.includes(id)?true:
   flag===false&&subtypes!==null&&enhancement!==null?false:null;
 }
 return {values,enhancement};
}
function drSourceKind(options){
 const action=options.action,item=action?.item??options.item,type=action?.actionType;
 if(["mwak","rwak","twak"].includes(type)&&item?.type!=="spell")return "weapon";
 if(item?.type==="spell"&&!["mwak","rwak","twak"].includes(type)||["msak","rsak"].includes(type))return "other";
 return null;
}
// PF1 identifies a natural attack by its native attack item subtype,
// not its name, damage dice, actor race or attack animation.
function drNatural(action,item){
 return action?.actionType==="mwak"&&action.isRanged!==true&&item?.type==="attack"&&
  (item.subType==="natural"||item.system?.subType==="natural")&&
  ![item.subType,item.system?.subType].some(x=>x!=null&&x!=="natural")&&
  (action.ammo?.type===null||action.ammo?.type===undefined&&!item.system?.ammo);
}
function drNaturalEnhancement(action){
 // Native ItemAction getter: null means no configured enhancement.
 // Do not infer the enhancement of an external buff from its name or total damage.
 const bonus=action.enhancementBonus;
 return Number.isSafeInteger(bonus)&&bonus>=0?bonus:bonus===null?0:null;
}
function drNaturalMaterial(action,item){
 // No fabricated material on an unconfigured natural attack. Require
 // effective native getters and reject custom material definitions.
 if(!item.system||action.material?.normal?.custom===true||
    item.system.material?.base?.custom===true||item.system.material?.normal?.custom===true)return null;
 const normal=action.normalMaterial,addons=drArray(action.addonMaterial);
 if(!(normal===null||typeof normal==="string"&&normal.length>0)||
    !addons||addons.some(x=>typeof x!=="string"))return null;
 return {normal:normal??"natural",addons:[...addons],enhancement:drNaturalEnhancement(action)};
}
function drInnateBypasses(actor){
 // Bestiary: the creature's own DR/magic or DR/epic gives its natural
 // weapons the corresponding quality, not an actual enhancement bonus.
 // No inheritance of material DR or alignment DR; subtype is separate.
 const trait=actor?.system?.traits?.dr;
 if(!trait)return {magic:null,epic:null};
 try{
  const rows=drEntries(trait).filter(row=>row.amount>0);
  const has=id=>rows.some(row=>row.types.includes(id));
  return {magic:has("magic")||has("epic"),epic:has("epic")};
 }catch(_){return {magic:null,epic:null};}
}
const drOr=(...values)=>values.includes(true)?true:values.every(x=>x===false)?false:null;
function drProjectile(action,item){
 return action?.actionType==="rwak"&&item?.type==="weapon"&&
  typeof action.ammo?.type==="string"&&action.ammo.type.length>0;
}
function drProjectileUnknown(){return {sourceKind:"weapon",magic:null,epic:null,material:null,alignment:null}}
function drAmmoProfile(action,item,entry){
 const selection=entry?.ammo,id=selection?.id;
 if(entry?.hasAmmo!==true||!drShortId(id))return {ammoId:null,...drProjectileUnknown()};
 const actor=action.actor??item.actor;
 // PF1FR's native getAmmo adapter supplies {id, document, data}.
 // Prefer the exact selected owned document; never use current default,
 // inventory search by name, or a later ammunition stack.
 const ammo=selection.document??actor?.items?.get?.(id);
 if(!ammo||ammo.id!==id||ammo.actor?.uuid!==actor?.uuid||
    ammo.uuid!==actor?.uuid+".Item."+id||
    !(ammo.type==="ammo"&&(!ammo.system?.subType||ammo.system.subType===action.ammo.type)||
      ammo.type==="loot"&&(ammo.subType==="ammo"||ammo.system?.subType==="ammo")&&item.system?.ammo?.default===id))
  return {ammoId:id,...drProjectileUnknown()};
 // PF1AE ammunition property service, if present, is authoritative for
 // configured or safely migrated profiles. Keep legacy adapter for old
 // worlds/tests without this service. Roll Bonuses active: do not infer
 // PF1AE-configured enhancement as a roll bonus.
 const properties=game.modules.get(DR_NS)?.api?.ammunition?.inspect?.(ammo);
 if(properties){
  if(!properties.supported)return {ammoId:id,...drProjectileUnknown()};
  const p=properties.profile;
  if(p){
   const launcher=drMeleeEnhancement(action,item);
   const subtypes=drAlignmentSubtypes(actor),values={};
   for(const align of DR_ALIGNMENTS){
    const override=action.alignments?.[align],base=item.system?.alignments?.[align];
    const launch=typeof override==="boolean"?override:override===null&&typeof base==="boolean"?base:null;
    values[align]=drOr(launch,p.alignments[align],subtypes===null?null:subtypes.includes(align));
   }
   const ownEnh=game.modules.get("ckl-roll-bonuses")?.active&&properties.source==="pf1ae"?null:p.enhancement;
   return {ammoId:id,sourceKind:"weapon",magic:drOr(launcher===null?null:launcher>0,ownEnh===null?null:ownEnh>0,p.magic&&p.enhancement===0),
    epic:p.epic===true||ownEnh!==null&&ownEnh>=6?true:null,material:{normal:p.material,addons:[],enhancement:ownEnh},
    alignment:{values,enhancement:ownEnh}};
  }
 }
 const sys=ammo.system,dict=sys?.flags?.dictionary,booleans=drArray(sys?.flags?.boolean);
 const flags=dict&&typeof dict==="object"&&!Array.isArray(dict)?dict:null;
 // Explicit PF1 item dictionary flags supported for legacy ammunition:
 // Material, Alignment, Enhancement (real numeric bonus, not total price),
 // plus Magic boolean. Do not treat arbitrary attack/damage bonuses as enhancement.
 const lookup=key=>{
  const matches=Object.entries(flags??{}).filter(([k])=>k.toLowerCase()===key.toLowerCase());
  return matches.length===1?matches[0][1]:matches.length===0?undefined:null;
 };
 const flagMagic=booleans?booleans.some(x=>typeof x==="string"&&x.toLowerCase()==="magic"):null;
 const rawEnh=lookup("Enhancement"),nativeEnh=sys?.enh;
 const declared=typeof rawEnh==="string"&&/^\d+$/.test(rawEnh.trim())?Number(rawEnh):rawEnh;
 const ownEnh=Number.isSafeInteger(nativeEnh)&&nativeEnh>=0?
  (rawEnh===undefined||declared===nativeEnh?nativeEnh:null):
  nativeEnh!=null?null:Number.isSafeInteger(declared)&&declared>=0?declared:
  rawEnh===undefined&&flags&&booleans&&!game.modules.get("ckl-roll-bonuses")?.active?0:null;
 const launcher=drMeleeEnhancement(action,item);
 const magic=drOr(launcher===null?null:launcher>0,ownEnh===null?null:ownEnh>0,flagMagic);
 const rawMat=lookup("Material"),normal=ammo.normalMaterial,addons=drArray(ammo.addonMaterial);
 let material=null;
 // Legacy dictionary flag and native getters are separate representations;
 // explicit conflicts are not silently reconciled.
 const validMat=typeof rawMat==="string"&&DR_KNOWN_MATERIALS.has(rawMat);
 if(sys?.material?.normal?.custom!==true&&sys?.material?.base?.custom!==true){
  if(typeof normal==="string"&&normal&&addons&&addons.every(x=>typeof x==="string")&&
     (rawMat===undefined||validMat&&(rawMat===normal||addons.includes(rawMat))))
   material={normal,addons:[...addons],enhancement:ownEnh};
  else if((normal==null||normal==="")&&(!addons||addons.length===0)&&flags&&
          (rawMat===undefined||validMat))
   material={normal:validMat?rawMat:"ordinaryAmmo",addons:[],enhancement:ownEnh};
 }
 const subtypes=drAlignmentSubtypes(actor),rawAlign=lookup("Alignment"),values={};
 for(const align of DR_ALIGNMENTS){
  const override=action.alignments?.[align],base=item.system?.alignments?.[align];
  const launch=typeof override==="boolean"?override:override===null&&typeof base==="boolean"?base:null;
  const ammoFlag=sys?.alignments?.[align];
  const explicit=DR_ALIGNMENTS.has(rawAlign)?rawAlign===align:rawAlign===undefined&&flags?false:null;
  const projectile=typeof ammoFlag==="boolean"?drOr(ammoFlag,explicit):explicit;
  values[align]=drOr(launch,projectile,subtypes===null?null:subtypes.includes(align));
 }
 // Only the projectile's own actual enhancement supplies the +3/+4/+5
 // thresholds. A launcher's +1 or explicit alignment is transmitted.
 return {ammoId:id,sourceKind:"weapon",magic,
  epic:ownEnh!==null&&ownEnh>=6?true:null,material,alignment:{values,enhancement:ownEnh}};
}
function drWrapProjectile(use){
 const action=use?.action??use?.shared?.action,item=action?.item??use?.item;
 if(!drProjectile(action,item)||DR_PROJECTILE_WRAPPED.has(use)||typeof use.generateChatAttacks!=="function")return;
 const native=use.generateChatAttacks;
 const wrapped=function(...args){
  // Selection is finalized at this native boundary (also used by PF1FR).
  // Capture before generation/consumption; leave native call/result intact.
  try{
   const attacks=this.shared?.attacks;
   DR_PROJECTILES.set(this,Array.isArray(attacks)&&attacks.length>0&&attacks.length<=500?
    attacks.map(entry=>drAmmoProfile(action,item,entry)):null);
  }catch(error){DR_PROJECTILES.set(this,null);console.warn("[PF1AE][Damage] Ammo snapshot unavailable",error);}
  return native.apply(this,args);
 };
 try{use.generateChatAttacks=wrapped;DR_PROJECTILE_WRAPPED.add(use);}
 catch(error){console.warn("[PF1AE][Damage] Ammo capture hook unavailable",error);}
}
function drProjectileProfiles(use,chatAttacks){
 const captured=DR_PROJECTILES.get(use),unknown={ammoId:null,...drProjectileUnknown()};
 if(!Array.isArray(captured)||captured.length!==chatAttacks.length)return chatAttacks.map(()=>unknown);
 // Uniform ammo/profile is independent of ordering. Mixed ammunition requires
 // explicit matching IDs on the final chat entries, never assumed index order.
 const first=JSON.stringify(captured[0]);
 if(captured.every(x=>JSON.stringify(x)===first))return captured;
 const byId=new Map();
 for(const profile of captured){
  if(!profile.ammoId)continue;
  const previous=byId.get(profile.ammoId);
  if(previous&&JSON.stringify(previous.profile)!==JSON.stringify(profile))previous.conflict=true;
  else if(!previous)byId.set(profile.ammoId,{profile,count:0,conflict:false});
  byId.get(profile.ammoId).count++;
 }
 const matched=chatAttacks.map(entry=>entry?.ammo?.id);
 if(matched.some(id=>!id||!byId.has(id)))return chatAttacks.map(()=>unknown);
 for(const [id,p] of byId)if(p.conflict||matched.filter(x=>x===id).length!==p.count)
  return chatAttacks.map(()=>unknown);
 return matched.map(id=>byId.get(id).profile);
}
function drSource(options){
 const action=options.action,item=action?.item??options.item;
 const sourceKind=drSourceKind(options);
 if(sourceKind==="weapon"){
  if(drProjectile(action,item))return drProjectileUnknown();
  if(drNatural(action,item)){
   const enhancement=drNaturalEnhancement(action);
   const innate=drInnateBypasses(action.actor??item.actor);
   // Epic is positive if proven, but an absent innate epic trait alone
   // cannot exclude all special-ability bonus equivalents.
   const epic=innate.epic===true||enhancement>=6?true:
    innate.epic===false&&enhancement===0?false:null;
   const magic=enhancement>0||innate.magic===true?true:
    enhancement===0&&innate.magic===false?false:null;
   return {sourceKind,magic,epic,material:drNaturalMaterial(action,item),
    alignment:drMeleeAlignment(action,item,true)};
  }
  let magic=null;
  if(Number.isFinite(action.enhancementBonus)){
   magic=action.enhancementBonus>0;
   // Ammo properties are not yet captured per attack.
   if(!magic&&action.ammo?.type)magic=null;
  }
  const material=drMeleeMaterial(action,item);
  if(magic===null&&material?.enhancement===0)magic=false;
  // Actual +6 proves epic for a manufactured melee weapon; equivalent
  // special ability bonus is not yet resolved, so otherwise unknown.
  const epic=drManufacturedMelee(action,item)&&drMeleeEnhancement(action,item)>=6?true:null;
  return {sourceKind:"weapon",magic,epic,material,alignment:drMeleeAlignment(action,item)};
 }
 return {sourceKind,magic:null,epic:null,material:null,alignment:null};
}
// Versioned data-only card snapshot. Capture at the native pre-display
// hook, after rolls are finalized and before the ChatMessage is created.
// Never reconstruct historical properties from a later item document.
const drShortId=x=>typeof x==="string"&&x.length>0&&x.length<=500;
const drBonus=x=>x===null||Number.isSafeInteger(x)&&x>=0;
const drTri=x=>x===null||typeof x==="boolean";
function drSourceIdentity(action,item){
 const actor=action?.actor??item?.actor;
 const actionId=action?.id??action?._id;
 if(!drShortId(actor?.uuid)||!drShortId(item?.uuid)||!drShortId(actionId)||
    !drShortId(item?.id)||item.uuid!==actor.uuid+".Item."+item.id||
    (item.actor?.uuid&&item.actor.uuid!==actor.uuid))return null;
 return {actorUuid:actor.uuid,itemUuid:item.uuid,itemId:item.id,actionId};
}
function drNormalizeSnapshot(data,allowPerAttack=true){
 if(!data||data.schema!==DR_SOURCE_SCHEMA||!data.source||
    !Number.isSafeInteger(data.attackCount)||data.attackCount<1||data.attackCount>500)return null;
 const {actorUuid,itemUuid,itemId,actionId}=data.source;
 if(![actorUuid,itemUuid,itemId,actionId].every(drShortId)||
    itemUuid!==actorUuid+".Item."+itemId)return null;
 const {sourceKind,magic,material,alignment}=data;
 // Additive optional field: schema-1 cards from 1.51.3 remain readable.
 const epic=Object.hasOwn(data,"epic")?data.epic:null;
 const delivery=Object.hasOwn(data,"delivery")?data.delivery:null;
 if(![null,"melee","ranged","other"].includes(delivery))return null;
 if(![null,"weapon","other"].includes(sourceKind)||!drTri(magic)||!drTri(epic))return null;
 if(sourceKind!=="weapon"&&(magic!==null||epic!==null||material!==null||alignment!==null))return null;
 let mat=null,align=null;
 if(material!==null){
  if(!material||!drShortId(material.normal)||!Array.isArray(material.addons)||
     material.addons.length>100||!material.addons.every(drShortId)||!drBonus(material.enhancement))return null;
  mat={normal:material.normal,addons:[...material.addons],enhancement:material.enhancement};
 }
 if(alignment!==null){
  if(!alignment||!drBonus(alignment.enhancement)||!alignment.values||
     ![...DR_ALIGNMENTS].every(id=>drTri(alignment.values[id])))return null;
  align={enhancement:alignment.enhancement,values:Object.fromEntries([...DR_ALIGNMENTS].map(id=>[id,alignment.values[id]]))};
 }
 if(mat&&align&&mat.enhancement!==align.enhancement)return null;
 const result={schema:DR_SOURCE_SCHEMA,source:{actorUuid,itemUuid,itemId,actionId},attackCount:data.attackCount,
  sourceKind,magic,epic,delivery,material:mat,alignment:align};
 if(Object.hasOwn(data,"perAttack")){
  if(!allowPerAttack||sourceKind!=="weapon"||!Array.isArray(data.perAttack)||data.perAttack.length!==data.attackCount)return null;
  result.perAttack=[];
  for(const entry of data.perAttack){
   if(!entry||entry.sourceKind!=="weapon"||!(entry.ammoId===null||drShortId(entry.ammoId)))return null;
   const profile=drNormalizeSnapshot({schema:DR_SOURCE_SCHEMA,source:data.source,attackCount:1,
    sourceKind:entry.sourceKind,magic:entry.magic,epic:entry.epic,delivery:"ranged",material:entry.material,alignment:entry.alignment},false);
   if(!profile)return null;
   result.perAttack.push({ammoId:entry.ammoId,sourceKind:profile.sourceKind,magic:profile.magic,epic:profile.epic,delivery:profile.delivery,
    material:profile.material,alignment:profile.alignment});
  }
 }
 return result;
}
function drDelivery(action,sourceKind){
 if(sourceKind==="other")return "other";
 if(sourceKind!=="weapon")return null;
 if(["rwak","twak"].includes(action?.actionType))return "ranged";
 if(action?.actionType==="mwak"&&action.isRanged!==true)return "melee";
 return null;
}
function drCapture(use){
 if(game.release?.generation!==13||game.system?.id!=="pf1"||game.system?.version!=="11.11"||
    !game.modules.get(DR_NS)?.active||game.settings.get(DR_NS,"genericEnabled")!==true)return;
 const action=use?.action??use?.shared?.action,item=action?.item??use?.item;
 const chatData=use?.shared?.chatData,attacks=use?.shared?.chatAttacks;
 if(!chatData||typeof chatData!=="object"||!Array.isArray(attacks)||!attacks.length)return;
 const source=drSourceIdentity(action,item);
 if(!source)return;
 // If the action and use expose conflicting item/actor identities, do not
 // bind a snapshot to this card. No global last attack or pending queue.
 if(use.item?.uuid&&use.item.uuid!==source.itemUuid)return;
 if(use.actor?.uuid&&use.actor.uuid!==source.actorUuid)return;
 const profile=drSource({action,item});
 const snapshot=drNormalizeSnapshot({schema:DR_SOURCE_SCHEMA,source,attackCount:attacks.length,
  sourceKind:profile.sourceKind,magic:profile.magic,epic:profile.epic??null,delivery:drDelivery(action,profile.sourceKind),material:profile.material??null,alignment:profile.alignment??null,
  ...(drProjectile(action,item)?{perAttack:drProjectileProfiles(use,attacks)}:{})});
 if(!snapshot)return;
 chatData.flags??={};chatData.flags[DR_NS]??={};
 // The native action can render repeatedly. Never overwrite the first
 // snapshot on the same chat data object with newer mutable properties.
 if(!Object.hasOwn(chatData.flags[DR_NS],DR_SOURCE_FLAG))
  chatData.flags[DR_NS][DR_SOURCE_FLAG]=snapshot;
}
function drSnapshotForCard(options){
 const message=options.message;
 const raw=message?.getFlag?.(DR_NS,DR_SOURCE_FLAG)??message?.flags?.[DR_NS]?.[DR_SOURCE_FLAG];
 if(raw==null)return {state:"missing",profile:null};
 const snapshot=drNormalizeSnapshot(raw);
 if(!snapshot)return {state:"invalid",profile:null};
 const source=snapshot.source,action=options.action,item=action?.item??options.item;
 const native=message.system??{};
 const ids=[
  [native.item?.id,source.itemId],[native.action?.id,source.actionId],
  [message.itemSource?.uuid,source.itemUuid],[message.actionSource?.id,source.actionId],
  [item?.uuid,source.itemUuid],[options.item?.uuid,source.itemUuid],
  [action?.id??action?._id,source.actionId],[action?.actor?.uuid,source.actorUuid],
  [item?.actor?.uuid,source.actorUuid]
 ];
 // Native actor may be a short ID rather than UUID. Only compare the
 // UUID-shaped form; short ID cannot certify synthetic actor identity.
 const nativeActor=typeof native.actor==="string"&&
  (native.actor.startsWith("Actor.")||native.actor.includes(".Actor."))?native.actor:null;
 if(nativeActor)ids.push([nativeActor,source.actorUuid]);
 if(ids.some(([actual,expected])=>actual!=null&&actual!==expected)||
    snapshot.attackCount!==message.systemRolls?.attacks?.length||
    !Number.isSafeInteger(options.attackIndex)||options.attackIndex<0||options.attackIndex>=snapshot.attackCount)
  return {state:"mismatch",profile:null};
 const liveIdentity=item?.uuid===source.itemUuid&&(action?.id??action?._id)===source.actionId;
 const cardIdentity=(message.itemSource?.uuid===source.itemUuid&&message.actionSource?.id===source.actionId)||
  (nativeActor===source.actorUuid&&native.item?.id===source.itemId&&native.action?.id===source.actionId);
 if(!liveIdentity&&!cardIdentity)return {state:"mismatch",profile:null};
 const p=snapshot.perAttack?.[options.attackIndex]??snapshot;
 return {state:"captured",profile:{sourceKind:p.sourceKind,magic:p.magic,epic:p.epic,delivery:p.delivery,
  material:p.material,alignment:p.alignment}};
}
function drRemember(actor,result){
 if(!actor?.uuid)return;
 DR_LAST.set(actor.uuid,result);if(DR_LAST.size>200)DR_LAST.delete(DR_LAST.keys().next().value);
}
const DR_REASONS={
 "invalid-hardness":["solidité invalide","invalid hardness"],
 "unknown-hardness-target":["type de cible avec solidité non vérifié","unverified hardness target type"],
 "unknown-hardness-bypass":["matériau réel de l’arme non vérifié pour la solidité","unverified actual weapon material for hardness"],
 "combined-vulnerability-hardness":["vulnérabilité et solidité simultanées","combined vulnerability and hardness"],
 "unknown-object-delivery":["mode d’attaque contre un objet non vérifié","unverified attack delivery against object"],
 "object-precision-damage":["dégâts de précision contre un objet à arbitrer","precision damage against object requires adjudication"],
 "damage-source-snapshot-missing":["ancienne carte sans propriétés d’attaque enregistrées","old card without recorded attack properties"],
 "damage-source-snapshot-invalid":["propriétés d’attaque enregistrées invalides","invalid recorded attack properties"],
 "damage-source-snapshot-mismatch":["provenance de la carte d’attaque incohérente","inconsistent attack card provenance"],
 "material-alignment-damage-reduction":["RD de matériau ou d’alignement non prise en charge","unsupported material/alignment DR"],
 "unknown-material-bypass":["matériau ou altération de l’arme non vérifié","unverified weapon material or enhancement"],
 "unknown-alignment-bypass":["alignement de l’arme ou sous-type du porteur non vérifié","unverified weapon alignment or wielder subtype"],
 "complex-damage-reduction":["RD complexe","complex DR"],
 "unknown-magic-bypass":["contournement magique non vérifié","unverified magic bypass"],
 "unknown-epic-bypass":["contournement épique non vérifié","unverified epic bypass"],
 "custom-resistance":["résistance personnalisée","custom resistance"],
 "custom-damage-trait":["défense personnalisée","custom defense"],
 "combined-vulnerability-resistance":["résistance et vulnérabilité simultanées","combined resistance and vulnerability"],
 "mixed-or-unsupported-damage-type":["type de dégâts mixte ou non pris en charge","mixed or unsupported damage type"],
 "native-card-total-mismatch":["total de carte incohérent","inconsistent card total"],
 "invalid-native-total":["montant de dégâts invalide","invalid damage amount"],
 "missing-native-card-context":["contexte de carte absent","missing card context"],
 "missing-native-card-rolls":["jets de la carte introuvables","missing card rolls"],
 "native-card-attack-mismatch":["attaque de la carte incohérente","inconsistent attack index"],
 "native-card-instance-mismatch":["composantes de dégâts incohérentes","inconsistent damage components"],
 "modifier-tag-defense":["immunité ou vulnérabilité à un modificateur de dégâts","damage modifier immunity or vulnerability"],
 "untyped-with-damage-reduction":["dégâts non typés avec RD","untyped damage with DR"]
};
function drBlock(actor,options,result){
 drRemember(actor,result);
 // Do not silently apply full damage when a defense is unsupported.
 options.value=0;
 const [fr,en]=DR_REASONS[result.reason]??["cas non pris en charge","unsupported case"];
 console.warn("[PF1AE][Damage] Manual adjudication required",actor.uuid,result.reason);
 globalThis.ui?.notifications?.warn?.(drText(
  "PF1AE : dégâts non appliqués automatiquement ("+fr+"). Utilise la fenêtre native d’application des dégâts.",
  "PF1AE: automatic damage not applied ("+en+"). Use the native Apply Damage dialog."));
}
// PF1 11.11 utils/chat.mjs builds DamagePartModel instances with .value
// assigned at runtime. ActorPF.static applyDamage then reconstructs each
// instance from i.toObject() per target. The schema contains only formula
// and types, so the evaluated .value is discarded by this native clone.
// Recover from the exact serialized attack's already evaluated DamageRolls,
// never from a formula, canvas selection, the last attack or a new dice roll.
function drCardComponents(options){
 const message=options.message,index=options.attackIndex;
 if(!Number.isSafeInteger(index)||index<0||!message?.uuid||
    (options.reference!=null&&options.reference!==message.uuid))
  throw Error("missing-native-card-context");
 const button=options.element,dataset=button?.dataset;
 if(dataset?.action!=="applyDamage")throw Error("missing-native-card-context");
 const buttonIndex=button.closest?.("[data-index]")?.dataset?.index;
 if(buttonIndex!=null&&String(index)!==String(buttonIndex))throw Error("native-card-attack-mismatch");
 if(![undefined,"","normal","critical"].includes(dataset.type))throw Error("native-card-attack-mismatch");
 if((dataset.type==="critical")!==(options.isCritical===true))throw Error("native-card-attack-mismatch");
 const attack=message.systemRolls?.attacks?.[index];
 if(!attack||!Array.isArray(attack.damage)||!attack.damage.length||
    (options.isCritical===true&&(!Array.isArray(attack.critDamage)||!attack.critDamage.length)))
  throw Error("missing-native-card-rolls");
 const rolls=[...attack.damage,...(options.isCritical===true?attack.critDamage:[])];
 if(rolls.length!==options.instances.length||rolls.length>500)throw Error("native-card-instance-mismatch");
 return rolls.map((roll,i)=>{
  const instance=options.instances[i],value=roll?.total;
  const types=drArray(roll?.damageType?.types),actual=drArray(instance?.types);
  if(!Number.isSafeInteger(value)||value<0||!types||!actual||
     types.some(x=>typeof x!=="string")||actual.some(x=>typeof x!=="string")||
     JSON.stringify([...new Set(types)].sort())!==JSON.stringify([...new Set(actual)].sort()))
   throw Error("native-card-instance-mismatch");
  // If a third-party module preserved .value, verify it rather than
  // silently overriding a conflicting evaluated amount.
  if(instance.value!=null&&instance.value!==value)throw Error("native-card-instance-mismatch");
  return {value,types};
 });
}
function drOnApply(actor,options){
 // Independent of the optional HP-defense setting and its dialog bypass.
 // Recognizable ability components must not be handled by native HP logic.
 if(drGuardAbilityHP(actor,options))return false;
 if(!drAvailable()||!options||DR_SEEN.has(options))return;
 // Native dialog already computes its own adjustments. Healing, direct
 // HP changes, bleed/agonies and explicit manual reductions stay native.
 if(options.dialog===true||options._pf1AutomateDamageDialog||options.value<=0||
    options.asWounds===true||options.reduction!==0||options.ratio!==1||
    options.interactive!==true||!options.message||!Array.isArray(options.instances)||!options.instances.length)return;
 if(game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules?.useWoundsAndVigor)return;
 DR_SEEN.add(options);
 let components;
 try{components=drCardComponents(options)}
 catch(error){return drBlock(actor,options,drFail(String(error?.message??error)))}
 const raw=components.reduce((a,r)=>a+r.value,0);
 if(!Number.isSafeInteger(raw)||raw<0)return drBlock(actor,options,drFail("invalid-native-total"));
 const ratio=Number(options.element.dataset.ratio);
 const buttonValue=Number(options.element.dataset.value);
 if((ratio!==0.5&&ratio!==1)||!Number.isSafeInteger(buttonValue)||
    buttonValue!==options.value||Math.floor(raw*ratio)!==options.value)
  return drBlock(actor,options,drFail("native-card-total-mismatch"));
 const saved=drSnapshotForCard(options);
 // Older cards can still use ordinary physical DR and energy defenses.
 // Never infer historical weapon magic/material/alignment from today's item.
 // A malformed or mismatched snapshot also cannot certify source kind.
 const profile=saved.profile??{sourceKind:saved.state==="missing"?drSourceKind(options):null,
  magic:null,material:null,alignment:null};
 const targetKind=drTargetKind(actor);
 // Native critical button validation above includes all evaluated rolls.
 // Objects ignore the additional critical rolls; normal rolls are intact.
 let criticalIgnored=0;
 if(targetKind==="object"&&options.isCritical===true){
  const count=options.message.systemRolls.attacks[options.attackIndex].damage.length;
  criticalIgnored=components.slice(count).reduce((n,r)=>n+r.value,0);
  components=components.slice(0,count);
 }
 const result=drPreview({actor,components,ratio,...profile,targetKind,asNonlethal:options.asNonlethal===true});
 result.sourceSnapshot=saved.state;
 result.criticalIgnored=criticalIgnored;
 if(!result.supported){
  if(saved.state!=="captured"&&["unknown-magic-bypass","unknown-material-bypass","unknown-alignment-bypass","unknown-epic-bypass","unknown-physical-source","unknown-hardness-bypass","unknown-object-delivery"].includes(result.reason))
   result.reason="damage-source-snapshot-"+saved.state;
  return drBlock(actor,options,result);
 }
 drRemember(actor,result);
 // Native method applies ratio then reduction. Only pass the final value.
 options.value=result.total;options.ratio=1;options.reduction=0;
 options.pf1aeDamageResolution=result;
}
// Read-only item/object/sunder calculation. Caller supplies confirmed
// hardness and current/max HP; no Item update or combat maneuver is rolled.
function drPreviewObject({hardness,hp,maxHp,components,ratio=1,sourceKind=null,delivery=null,material=null,
 asNonlethal=false}={}){
 if(!Number.isSafeInteger(hardness)||hardness<0||!Number.isSafeInteger(hp)||hp<0||
    !Number.isSafeInteger(maxHp)||maxHp<=0||hp>maxHp)return drFail("invalid-object-health");
 const actor={system:{traits:{hardness}}};
 const result=drPreview({actor,components,ratio,sourceKind,delivery,material,asNonlethal,targetKind:"object"});
 if(!result.supported)return result;
 const remaining=Math.max(0,hp-result.total);
 return {...result,objectHealth:{before:hp,max:maxHp,remaining,
  destroyed:remaining===0,broken:remaining>0&&remaining*2<=maxHp}};
}
// Ability score operations use only PF1's stored fields. They never enter
// HP application, damage reduction, energy resistance or hardness.
// Source-specific saves, poison, conditions, duration and stacking remain
// with the caller; penalty is a resolved absolute manual total, not a delta.
const AB_KEYS=new Set(["str","dex","con","int","wis","cha"]);
const AB_FIELDS=Object.freeze({damage:"damage",drain:"drain",penalty:"userPenalty"});
const AB_TYPES=new Set(["aberration","animal","construct","dragon","fey","humanoid","magicalBeast",
 "monstrousHumanoid","ooze","outsider","plant","undead","vermin"]);
const AB_RECEIPTS="abilityDamageReceipts",AB_BUSY=new Set();
const abInt=n=>Number.isSafeInteger(n)&&n>=0;
function abOperations(operations){
 if(!Array.isArray(operations)||!operations.length||operations.length>18)return null;
 const seen=new Set(),out=[];
 for(const op of operations){
  if(!op||!AB_KEYS.has(op.ability)||!Object.hasOwn(AB_FIELDS,op.kind)||!abInt(op.amount)||
     !["inflict","restore","set"].includes(op.operation)||
     (op.kind==="penalty")!==(op.operation==="set"))return null;
  const key=op.ability+"."+op.kind;
  if(seen.has(key))return null; // no implicit ordering or stacking
  seen.add(key);out.push({ability:op.ability,kind:op.kind,operation:op.operation,amount:op.amount});
 }
 return out.sort((a,b)=>(a.ability+"."+a.kind).localeCompare(b.ability+"."+b.kind));
}
function abSource(actor){
 try{return actor.toObject?.()??null;}catch(_){return null;}
}
// PF1 11.11 live actors expose creatureTypes as a prepared registry
// (base/custom/standard/total/names), populated by native sources such
// as race items. Use effective IDs, not the race label or statblock text.
// Do not fall back to obsolete data if the native registry is present
// but incomplete. A single legacy ID is accepted only when absent.
function abCreatureTypes(traits){
 const native=traits?.creatureTypes;
 if(native!=null){
  const total=drArray(native.total);
  const standard=drArray(native.standard);
  const valid=!!total?.length&&total.every(id=>typeof id==="string"&&id.length>0);
  // Only standard, effective native IDs can establish a type immunity.
  // Custom strings must not accidentally masquerade as standard types.
  const effective=valid&&standard?total.filter(id=>standard.includes(id)&&AB_TYPES.has(id)):[];
  const known=valid&&!!standard&&standard.every(id=>typeof id==="string")&&
   total.every(id=>AB_TYPES.has(id)&&standard.includes(id))&&!drCustom(native.custom);
  return {effective,known};
 }
 const type=traits?.type;
 return {effective:AB_TYPES.has(type)?[type]:[],known:AB_TYPES.has(type)};
}
function abImmunity(actor,op){
 const traits=actor.system?.traits,types=abCreatureTypes(traits);
 const standard=drArray(traits?.di?.standard??traits?.di?.value);
 const total=traits?.di?.total==null?standard:drArray(traits.di.total);
 // Native ability-wide standard IDs, if present; never match translations.
 const immuneId={damage:"abilityDamage",drain:"abilityDrain",penalty:"abilityPenalty"}[op.kind];
 if(standard?.includes(immuneId)&&total?.includes(immuneId))return {immune:true,reason:"native-ability-immunity"};
 if(types.effective.includes("construct")&&(op.kind==="damage"||op.kind==="drain"))
  return {immune:true,reason:"construct-traits"};
 if(types.effective.includes("undead")&&(op.kind==="drain"||["str","dex","con"].includes(op.ability)))
  return {immune:true,reason:"undead-traits"};
 if(!types.known||!standard||!total||standard.some(x=>typeof x!=="string")||
    total.some(x=>typeof x!=="string"||!standard.includes(x))||
    standard.some(x=>!total.includes(x))||
    drCustom(traits?.di?.custom)||drCustom(traits?.ci?.custom))
  return {immune:null,reason:"unverified-ability-immunity"};
 return {immune:false};
}

 // Temporary ability penalties: one native manual total per ability, with
 // explicit nonstacking groups and independent, persistent elapsed timers.
 // A caller chooses the rules identity; no spell/feat-name heuristics.
 const APN_FLAG="abilityPenaltySources";
 const APN_UNITS={seconds:1,rounds:6,minutes:60,hours:3600};
 const apnId=x=>typeof x==="string"&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(x);
 const apnDuration=d=>d&&Object.hasOwn(APN_UNITS,d.unit)&&Number.isSafeInteger(d.value)&&
  d.value>0&&d.value*APN_UNITS[d.unit]<=31536000;
 const apnSeconds=d=>d.value*APN_UNITS[d.unit];
 const apnTimer=id=>typeof id==="string"&&/^ability-penalty:[a-zA-Z0-9_-]{1,80}$/.test(id);
 const apnAvailable=()=>drAvailable()&&drChatLeader()&&
  game.modules.get(DR_NS)?.api?.duration?.isAvailable?.()===true;
 function apnState(actor){
  const value=actor.getFlag?.(DR_NS,APN_FLAG)??actor.flags?.[DR_NS]?.[APN_FLAG];
  if(value==null)return {schema:1,baseline:{},entries:[],completed:[]};
  if(value.schema!==1||!value.baseline||Array.isArray(value.baseline)||
     !Array.isArray(value.entries)||value.entries.length>64||
     !Array.isArray(value.completed)||value.completed.length>64||
     Object.entries(value.baseline).some(([k,v])=>!AB_KEYS.has(k)||!abInt(v))||
     value.entries.some(e=>!e||!apnId(e.id)||!apnId(e.sourceKey)||!apnId(e.stackKey)||
      !AB_KEYS.has(e.ability)||!Number.isSafeInteger(e.amount)||e.amount<1||e.amount>1000||
      !apnDuration(e.duration)||!apnTimer(e.timerId)||!Object.hasOwn(value.baseline,e.ability))||
     value.completed.some(e=>!e||!apnId(e.id)||typeof e.fingerprint!=="string"||e.fingerprint.length>1000)||
     new Set([...value.entries,...value.completed].map(e=>e.id)).size!==value.entries.length+value.completed.length||
     new Set(value.entries.map(e=>e.timerId)).size!==value.entries.length||
     Object.keys(value.baseline).some(k=>!value.entries.some(e=>e.ability===k)))return null;
  return {schema:1,baseline:{...value.baseline},entries:value.entries.map(e=>({...e,duration:{...e.duration}})),
   completed:value.completed.map(e=>({...e}))};
 }
 function apnManaged(entries,ability){
  const groups=new Map();
  for(const entry of entries.filter(e=>e.ability===ability))
   groups.set(entry.stackKey,Math.max(groups.get(entry.stackKey)??0,entry.amount));
  return [...groups.values()].reduce((sum,n)=>sum+n,0);
 }
 function apnFingerprint(e){
  return JSON.stringify([e.ability,e.amount,e.sourceKey,e.stackKey,apnSeconds(e.duration)]);
 }
 function apnRaw(actor,ability){
  return abSource(actor)?.system?.abilities?.[ability];
 }
 function apnMatches(actor,state,ability){
  const value=apnRaw(actor,ability)?.userPenalty;
  return abInt(value)&&(!Object.hasOwn(state.baseline,ability)||
   value===state.baseline[ability]+apnManaged(state.entries,ability));
 }
 function apnTarget(actor){
  return actor?.documentName==="Actor"&&["character","npc"].includes(actor.type)&&
   drTargetKind(actor)==="creature"&&drShortId(actor.uuid);
 }
 function apnInput(data){
  if(!apnId(data?.id)||!apnId(data.sourceKey)||!AB_KEYS.has(data.ability)||
     !Number.isSafeInteger(data.amount)||data.amount<1||data.amount>1000||
     !apnDuration(data.duration)||data.stackKey!=null&&!apnId(data.stackKey))return null;
  return {id:data.id,sourceKey:data.sourceKey,stackKey:data.stackKey??data.sourceKey,
   ability:data.ability,amount:data.amount,duration:{value:data.duration.value,unit:data.duration.unit}};
 }
 function apnPlan({actor,...data}={}){
  if(!apnTarget(actor))return drFail("unsupported-ability-target");
  const e=apnInput(data),state=apnState(actor);
  if(!e)return drFail("invalid-penalty-source");
  if(!state)return drFail("invalid-penalty-ledger");
  const prior=state.entries.find(x=>x.id===e.id),completed=state.completed.find(x=>x.id===e.id);
  if(prior||completed){
   const fingerprint=prior?apnFingerprint(prior):completed.fingerprint;
   return fingerprint===apnFingerprint(e)?{supported:true,duplicate:true,id:e.id}:drFail("penalty-source-conflict");
  }
  if(state.entries.length>=64)return drFail("penalty-ledger-full");
  if(!apnMatches(actor,state,e.ability))return drFail("manual-penalty-conflict");
  const raw=apnRaw(actor,e.ability),before=raw.userPenalty;
  const immunity=abImmunity(actor,{ability:e.ability,kind:"penalty"});
  if(immunity.immune===null)return drFail(immunity.reason);
  if(immunity.immune===true)return {supported:true,immune:true,entry:e,before,after:before};
  if(!Number.isSafeInteger(raw.value)||raw.value<=0)return drFail("unverified-or-absent-ability");
  const baseline=state.baseline[e.ability]??before;
  const managed=apnManaged([...state.entries,e],e.ability),after=baseline+managed;
  // Conservative admission check, not a replacement for PF1 derived
  // statistics. The exact combined loss/penalty floor is the next milestone.
  // Never admit a newly increased total that could exhaust a known score.
  const prepared=actor.system?.abilities?.[e.ability];
  if(!abInt(raw.drain)||!abInt(raw.damage)||!Number.isSafeInteger(prepared?.total)||
     after>before&&after>=Math.min(raw.value-raw.drain,prepared.total)-raw.damage)
   return drFail("penalty-floor-requires-review");
  return {supported:true,entry:e,before,after,baseline,managed};
 }
 async function apnCommit(actor,state,ability,value){
  const path="flags."+DR_NS+"."+APN_FLAG;
  const field="system.abilities."+ability+".userPenalty";
  await actor.update({[path]:state,[field]:value});
  const stored=apnState(actor);
  if(!stored||JSON.stringify(stored)!==JSON.stringify(state)||apnRaw(actor,ability)?.userPenalty!==value)
   return drFail("penalty-update-unconfirmed");
  return {supported:true};
 }
 function apnComplete(state,e){
  state.completed=[...state.completed,{id:e.id,fingerprint:apnFingerprint(e)}].slice(-64);
 }
 async function apnApply(args={}){
  if(!apnAvailable())return drFail("penalty-engine-disabled");
  const actor=args.actor;
  if(!apnTarget(actor)||typeof actor.update!=="function")return drFail("unsupported-ability-target");
  if(AB_BUSY.has(actor.uuid))return drFail("ability-update-busy");
  AB_BUSY.add(actor.uuid);
  try{
   const plan=apnPlan(args);
   if(!plan.supported||plan.duplicate)return plan;
   const state=apnState(actor),e=plan.entry;
   if(plan.immune){
    apnComplete(state,e);
    const saved=await apnCommit(actor,state,e.ability,plan.before);
    return saved.supported?{...plan,applied:false}:saved;
   }
   const random=globalThis.foundry?.utils?.randomID?.();
   const timerId="ability-penalty:"+random;
   if(typeof random!=="string"||!apnTimer(timerId))return drFail("penalty-timer-unavailable");
   const duration=game.modules.get(DR_NS).api.duration;
   if(duration.listTimers().some(t=>t.id===timerId))return drFail("penalty-timer-conflict");
   // Schedule first: an uncertain actor write still has an expiry record.
   // The expiry callback never waits on the actor lock, avoiding a queue
   // cycle; missing entries on expiry are harmless orphaned timers.
   await duration.schedule({id:timerId,penaltyActorUuid:actor.uuid,penaltyId:e.id,duration:e.duration});
   if(!apnAvailable()||!apnMatches(actor,state,e.ability))return drFail("penalty-update-unconfirmed");
   state.baseline[e.ability]=plan.baseline;
   state.entries.push({...e,timerId});
   const saved=await apnCommit(actor,state,e.ability,plan.after);
   return saved.supported?{...plan,applied:true,timerId}:saved;
  }catch(error){console.warn("[PF1AE][Ability penalties] Apply unconfirmed",error);return drFail("penalty-update-unconfirmed");}
  finally{AB_BUSY.delete(actor.uuid);}
 }
 async function apnRemove({actor,id,timerId=null,fromTimer=false}={}){
  // Existing effects must be able to expire when the optional HP-defense
  // switch is disabled. The duration manager still enforces elected GM.
  if(!drChatLeader()||!apnTarget(actor)||typeof actor.update!=="function"||!apnId(id))
   return drFail("penalty-gm-required");
  if(AB_BUSY.has(actor.uuid))return drFail("ability-update-busy");
  AB_BUSY.add(actor.uuid);
  let cancel=null;
  try{
   const state=apnState(actor);
   if(!state)return drFail("invalid-penalty-ledger");
   const e=state.entries.find(x=>x.id===id);
   if(!e)return {supported:true,removed:false};
   if(fromTimer&&e.timerId!==timerId)return {supported:true,removed:false};
   if(!apnMatches(actor,state,e.ability))return drFail("manual-penalty-conflict");
   state.entries=state.entries.filter(x=>x.id!==id);
   const after=state.baseline[e.ability]+apnManaged(state.entries,e.ability);
   if(!state.entries.some(x=>x.ability===e.ability))delete state.baseline[e.ability];
   apnComplete(state,e);
   const saved=await apnCommit(actor,state,e.ability,after);
   if(!saved.supported)return saved;
   cancel=fromTimer?null:e.timerId;
   return {supported:true,removed:true,id,after};
  }catch(error){console.warn("[PF1AE][Ability penalties] Removal unconfirmed",error);return drFail("penalty-update-unconfirmed");}
  finally{
   AB_BUSY.delete(actor.uuid);
   if(cancel)try{await game.modules.get(DR_NS).api.duration.cancelTimer(cancel);}catch(error){
    // Orphan timer will later observe the removed entry and do nothing.
    console.warn("[PF1AE][Ability penalties] Timer cancellation unconfirmed",error);
   }
  }
 }
 function apnList(actor){
  if(!apnTarget(actor))return drFail("unsupported-ability-target");
  const state=apnState(actor);
  if(!state)return drFail("invalid-penalty-ledger");
  let timers=[];
  try{timers=game.modules.get(DR_NS)?.api?.duration?.listTimers?.()??[];}catch(_){}
  return {supported:true,baseline:state.baseline,entries:state.entries.map(e=>{
   const timer=timers.find(t=>t.id===e.timerId&&t.penaltyActorUuid===actor.uuid&&t.penaltyId===e.id);
   return {...e,remainingSeconds:timer?.remainingSeconds??null,due:timer?.due??null,
    timerMissing:!timer,manualConflict:!apnMatches(actor,state,e.ability)};
  })};
 }
 // Explicit GM recovery after a sheet edit. No guessing whether the edit
 // was a new baseline or an intended replacement of the combined total.
 async function apnRebase({actor,ability,baseline,confirmed=false}={}){
  if(!drChatLeader()||!apnTarget(actor)||!AB_KEYS.has(ability)||!abInt(baseline)||confirmed!==true)
   return drFail("invalid-penalty-rebase");
  if(AB_BUSY.has(actor.uuid))return drFail("ability-update-busy");
  AB_BUSY.add(actor.uuid);
  try{
   const state=apnState(actor),raw=apnRaw(actor,ability);
   if(!state||!Object.hasOwn(state.baseline,ability)||!abInt(raw?.userPenalty))return drFail("invalid-penalty-ledger");
   const after=baseline+apnManaged(state.entries,ability);
   if(!Number.isSafeInteger(after)||after>raw.userPenalty&&
      after>=Math.min(raw.value-raw.drain,actor.system?.abilities?.[ability]?.total??0)-raw.damage)
    return drFail("penalty-floor-requires-review");
   state.baseline[ability]=baseline;
   const saved=await apnCommit(actor,state,ability,after);
   return saved.supported?{...saved,after}:saved;
  }catch(error){return drFail("penalty-update-unconfirmed");}
  finally{AB_BUSY.delete(actor.uuid);}
 }

function abPreview({actor,operations,confirmUnknownImmunity=false}={}){
 const ops=abOperations(operations),raw=abSource(actor);
 if(!ops)return drFail("invalid-ability-operations");
 if(!["character","npc"].includes(actor?.type)||!raw?.system?.abilities||
    drTargetKind(actor)!=="creature")return drFail("unsupported-ability-target");
 const rows=[],updates={};
 for(const op of ops){
  if(op.kind==="penalty"){
   const ledger=apnState(actor);
   if(!ledger)return drFail("invalid-penalty-ledger");
   if(Object.hasOwn(ledger.baseline,op.ability))return drFail("managed-ability-penalty");
  }
  const field=AB_FIELDS[op.kind],ability=raw.system.abilities[op.ability];
  const before=ability?.[field];
  if(!abInt(before))return drFail("unverified-native-ability-field");
  const increasing=op.operation==="inflict"&&op.amount>0||op.operation==="set"&&op.amount>before;
  const defense=increasing?abImmunity(actor,op):{immune:false};
  if(defense.immune===null&&confirmUnknownImmunity!==true)return drFail(defense.reason);
  // A nonability cannot receive a newly inflicted loss. Do not equate
  // a derived total of zero from an existing drain with a missing base score.
  if(increasing&&defense.immune!==true&&(!Number.isSafeInteger(ability.value)||ability.value<=0))
   return drFail("unverified-or-absent-ability");
  let after=before;
  if(defense.immune!==true){
   after=op.operation==="inflict"?before+op.amount:op.operation==="restore"?Math.max(0,before-op.amount):op.amount;
   if(!abInt(after))return drFail("invalid-ability-result");
  }
  const path="system.abilities."+op.ability+"."+field;
  if(after!==before)updates[path]=after;
  rows.push({...op,field,before,after,delta:after-before,immune:defense.immune===true,
   immunityReason:defense.reason??null,immunityManuallyConfirmed:defense.immune===null});
 }
 return {supported:true,rows,updates};
}
function abFingerprint(ops,confirm){return JSON.stringify({operations:ops,confirmUnknownImmunity:confirm===true});}
function abReceipts(actor){
 const value=actor.getFlag?.(DR_NS,AB_RECEIPTS)??actor.flags?.[DR_NS]?.[AB_RECEIPTS];
 return value==null?[]:Array.isArray(value)&&value.length<=32&&value.every(x=>x&&drShortId(x.id)&&typeof x.fingerprint==="string")?value:null;
}
async function abApply({actor,operations,requestId,confirmUnknownImmunity=false}={}){
 if(!drAvailable())return drFail("ability-engine-disabled");
 if(!actor?.uuid||typeof actor.update!=="function"||
    !(game.user?.isGM||actor.testUserPermission?.(game.user,"OWNER")===true))
  return drFail("ability-owner-required");
 if(confirmUnknownImmunity===true&&!game.user?.isGM)return drFail("ability-gm-confirmation-required");
 const ops=abOperations(operations);
 if(!ops||!drShortId(requestId)||requestId.length>128)return drFail("invalid-ability-request");
 if(AB_BUSY.has(actor.uuid))return drFail("ability-update-busy");
 AB_BUSY.add(actor.uuid);
 try{
  const fingerprint=abFingerprint(ops,confirmUnknownImmunity),receipts=abReceipts(actor);
  if(!receipts)return drFail("invalid-ability-receipts");
  const prior=receipts.find(x=>x.id===requestId);
  if(prior)return prior.fingerprint===fingerprint?
   {supported:true,applied:false,duplicate:true,requestId}:drFail("ability-request-conflict");
  const result=abPreview({actor,operations:ops,confirmUnknownImmunity});
  if(!result.supported)return result;
  // Same Actor document update for fields and receipt. No second update
  // of HP, conditions, base ability, or rest. One local writer at a time.
  const path="flags."+DR_NS+"."+AB_RECEIPTS;
  const next=[...receipts,{id:requestId,fingerprint}].slice(-32);
  try{await actor.update({...result.updates,[path]:next});}
  catch(error){return {...drFail("ability-update-unconfirmed"),requestId,detail:String(error?.message??error)};}
  const stored=abReceipts(actor),raw=abSource(actor);
  if(!stored?.some(x=>x.id===requestId&&x.fingerprint===fingerprint)||
     result.rows.some(row=>raw?.system?.abilities?.[row.ability]?.[row.field]!==row.after))
   return {...drFail("ability-update-unconfirmed"),requestId};
  return {...result,applied:Object.keys(result.updates).length>0,duplicate:false,requestId};
 }finally{AB_BUSY.delete(actor.uuid);}
}

 // Explicit mixed-card resolution. Never infer a successful attack or
 // saving throw from the presence of a damage roll. A GM adjudicates each
 // channel separately and the native Actor method commits HP only.
 const DR_CHAT_HP="abilityChatHpReceipts",DR_CHAT_BUSY=new Set();
 const drChatAvailable=()=>drAvailable()&&drTypeEnabled()&&DR_TYPE_STATUS.status==="registered";
 function drChatLeader(){
  if(game.user?.isGM!==true)return false;
  const users=drArray(game.users);
  if(!users)return false;
  return users.filter(u=>u?.isGM&&u.active&&typeof u.id==="string")
   .sort((a,b)=>a.id.localeCompare(b.id))[0]?.id===game.user.id;
 }
 function drChatMessage(message){
  return typeof message?.id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(message.id)&&
   message.uuid==="ChatMessage."+message.id&&message.isContentVisible!==false&&
   game.messages?.get?.(message.id)===message;
 }
 function drChatParts(message,index,critical=false){
  const attacks=drArray(message?.systemRolls?.attacks);
  if(!Number.isSafeInteger(index)||index<0||!attacks||index>=attacks.length||
     !drHasAbilityCard(message,index))return drFail("invalid-mixed-attack");
  const attack=attacks[index],normal=drArray(attack?.damage),extra=drArray(attack?.critDamage);
  if(!normal||normal.length===0||critical&&(!extra||extra.length===0))
   return drFail("missing-native-card-rolls");
  const rows=[...normal,...(critical?extra:[])];
  if(rows.length>500)return drFail("unverified-damage-component");
  return drPartitionTypes(rows.map(roll=>({value:roll?.total,types:roll?.damageType?.types})));
 }
 function drChatPlan({actor,message,index,channel,critical=false,ratio=1,restoreAll=false}={}){
  if(!actor?.uuid||typeof critical!=="boolean"||typeof restoreAll!=="boolean"||
     !["hp","ability","restore"].includes(channel)||![0,0.5,1].includes(ratio)||
     channel==="hp"&&ratio===0||channel!=="restore"&&restoreAll||
     channel==="restore"&&(critical||ratio!==1))return drFail("invalid-mixed-damage-request");
  if(channel==="restore"&&actor.statuses?.has?.("dead"))
   return drFail("restoration-dead-target");
  // Objects ignore additional critical HP rolls. Ability immunity and
  // target validation are still delegated to the ability engine.
  const effectiveCritical=channel==="hp"&&drTargetKind(actor)==="object"?false:critical;
  const parts=drChatParts(message,index,effectiveCritical);
  if(!parts.supported)return parts;
  if(channel!=="hp"){
   const operation=channel==="restore"?"restore":"inflict";
   const components=parts.abilityComponents.filter(p=>p.operation===operation);
   if(!components.length)return drFail("missing-ability-components");
   const grouped=new Map();
   for(const p of components){
    const key=p.ability+"."+p.kind,prior=grouped.get(key);
    const amount=(prior?.amount??0)+p.value;
    if(!Number.isSafeInteger(amount))return drFail("invalid-ability-result");
    grouped.set(key,{ability:p.ability,kind:p.kind,operation,amount});
   }
   // Explicit "restore all" is limited to the types present in the
   // evaluated normal card. A stable saturating amount makes the
   // receipt independent of current loss, including retries after F5.
   const operations=[...grouped.values()].map(op=>({...op,
    amount:restoreAll?Number.MAX_SAFE_INTEGER:Math.floor(op.amount*ratio)}));
   return {supported:true,channel,index,critical:effectiveCritical,ratio,restoreAll,operations,
    raw:components.reduce((sum,p)=>sum+p.value,0)};
  }
  if(!parts.hitPointComponents.length)return drFail("missing-hp-components");
  // The card's combined total is not an HP total. Reuse the saved
  // attack provenance and existing defenses engine only on HP parts.
  const saved=drSnapshotForCard({message,attackIndex:index});
  if(saved.state!=="captured")return drFail("damage-source-snapshot-"+saved.state);
  if(game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules?.useWoundsAndVigor)
   return drFail("unsupported-mixed-health-rules");
  const result=drPreview({actor,components:parts.hitPointComponents,ratio,...saved.profile,
   targetKind:drTargetKind(actor),asNonlethal:false});
  return result.supported?{...result,channel,index,critical:effectiveCritical,ratio}:result;
 }
 function drChatPreview(args={}){
  const result=drChatPlan(args);
  if(!result.supported||result.channel==="hp")return result;
  const preview=abPreview({actor:args.actor,operations:result.operations});
  return preview.supported?{...result,rows:preview.rows,updates:preview.updates}:preview;
 }
 function drChatHpReceipts(actor){
  const rows=actor.getFlag?.(DR_NS,DR_CHAT_HP)??actor.flags?.[DR_NS]?.[DR_CHAT_HP];
  if(rows==null)return [];
  if(!Array.isArray(rows)||rows.length>64||new Set(rows.map(r=>r?.id)).size!==rows.length||
     rows.some(r=>!r||!drShortId(r.id)||!["pending","applied"].includes(r.state)||
      !Number.isSafeInteger(r.amount)||r.amount<0))return null;
  return rows;
 }
 async function drChatApply({actor,message,index,channel,critical=false,ratio=1,restoreAll=false,adjudicated=false}={}){
  if(!drChatAvailable())return drFail("mixed-damage-engine-disabled");
  if(!drChatLeader()||!actor?.uuid||typeof actor.update!=="function")
   return drFail("mixed-damage-gm-required");
  if(adjudicated!==true)return drFail("mixed-damage-adjudication-required");
  if(!drChatMessage(message))return drFail("invalid-mixed-card");
  const plan=drChatPlan({actor,message,index,channel,critical,ratio,restoreAll});
  if(!plan.supported)return plan;
  const id="chat:"+message.id+":"+index;
  if(channel!=="hp"){
   // Preserve the existing loss-channel IDs and keep restoration
   // independent. The receipt and native fields share one Actor update.
   return abApply({actor,operations:plan.operations,requestId:channel==="restore"?id+":restore":id});
  }
  if(typeof actor.applyDamage!=="function")return drFail("native-hp-application-unavailable");
  if(DR_CHAT_BUSY.has(actor.uuid))return drFail("mixed-hp-update-busy");
  DR_CHAT_BUSY.add(actor.uuid);
  try{
   const receipts=drChatHpReceipts(actor);
   if(!receipts)return drFail("invalid-mixed-hp-receipts");
   const existing=receipts.find(r=>r.id===id);
   if(existing)return existing.state==="applied"?
    {supported:true,applied:false,duplicate:true,total:existing.amount}:
    drFail("mixed-hp-application-unconfirmed");
   // Preserve unresolved claims. Evict old completed entries only.
   const next=[...receipts];
   if(next.length===64){
    const completed=next.findIndex(r=>r.state==="applied");
    if(completed<0)return drFail("mixed-hp-receipts-full");
    next.splice(completed,1);
   }
   next.push({id,state:"pending",amount:plan.total});
   const path="flags."+DR_NS+"."+DR_CHAT_HP;
   // Do not retry an uncertain native HP write. Claim first; native HP
   // and the claim are deliberately NOT described as atomic.
   await actor.update({[path]:next});
   if(!drChatHpReceipts(actor)?.some(r=>r.id===id&&r.state==="pending"&&r.amount===plan.total))
    return drFail("mixed-hp-application-unconfirmed");
   if(!drChatLeader()||!drChatAvailable()||!drChatMessage(message))
    return drFail("mixed-hp-application-unconfirmed");
   // ActorPF#applyDamage(value) is the native HP/THP operation, not
   // the static chat dialog. Do NOT pass combined instances or card
   // reference (which the guard correctly refuses). Native verified
   // card damage events are not synthesized for this isolated call.
   if(plan.total>0){
    const updated=await actor.applyDamage(plan.total);
    if(!updated)return drFail("mixed-hp-application-unconfirmed");
   }
   const current=drChatHpReceipts(actor);
   if(!current?.some(r=>r.id===id&&r.state==="pending"))
    return drFail("mixed-hp-application-unconfirmed");
   await actor.update({[path]:current.map(r=>r.id===id?{...r,state:"applied"}:r)});
   if(!drChatHpReceipts(actor)?.some(r=>r.id===id&&r.state==="applied"))
    return drFail("mixed-hp-application-unconfirmed");
   return {...plan,applied:plan.total>0,duplicate:false};
  }catch(error){
   console.warn("[PF1AE][Mixed damage] HP application unconfirmed",error);
   return drFail("mixed-hp-application-unconfirmed");
  }finally{DR_CHAT_BUSY.delete(actor.uuid);}
 }
 const drChatEscape=value=>String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 async function drChatConfirm(title,lines){
  const Dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof Dialog?.confirm==="function")return await Dialog.confirm({window:{title},
   content:lines.map(line=>"<p>"+drChatEscape(line)+"</p>").join(""),rejectClose:false})===true;
  return globalThis.confirm?.(title+"\n\n"+lines.join("\n"))===true;
 }
 function drChatReason(reason){
  const names={
   "mixed-damage-engine-disabled":["Moteur de dégâts indisponible.","Damage engine unavailable."],
   "mixed-damage-gm-required":["Seul le MJ actif désigné peut appliquer ces dégâts.","Only the elected active GM may apply this damage."],
   "mixed-hp-application-unconfirmed":["Application PV non confirmée. Vérifie la cible avant toute intervention manuelle ; ne répète pas l’application.","HP application unconfirmed. Check the target before manual intervention; do not retry."],
   "unverified-ability-immunity":["Immunité aux affaiblissements non vérifiée.","Ability damage immunity unverified."],
   "ability-request-conflict":["Cette composante a déjà été résolue avec un autre montant.","This component was already resolved with a different amount."],
   "unsupported-ability-target":["Cible incompatible avec les affaiblissements.","Target does not support ability damage."],
   "restoration-dead-target":["Une restauration de caractéristique ne ressuscite pas une créature morte.","Ability restoration does not resurrect a dead creature."]
  };
  return names[reason]?drText(...names[reason]):DR_REASONS[reason]?drText(...DR_REASONS[reason]):String(reason??"unknown");
 }
 function drRenderMixedChat(message,html){
  if(!drChatAvailable()||!drChatLeader()||!drHasAbilityCard(message)||!drChatMessage(message))return;
  const root=html?.[0]??html,parent=root?.querySelector?.(".message-content")??root;
  const doc=parent?.ownerDocument;
  if(!doc?.createElement||!parent?.append||parent.querySelector?.("[data-pf1ae-mixed-damage]"))return;
  const attacks=drArray(message.systemRolls?.attacks);
  if(!attacks||attacks.length>500)return;
  const panel=doc.createElement("section");panel.dataset.pf1aeMixedDamage="true";
  panel.className="card-buttons";
  const title=doc.createElement("strong");title.textContent=drText("Application des dégâts","Damage application");panel.append(title);
  const hint=doc.createElement("p");hint.textContent=drText(
   "Sélectionne un token. Choisis l’issue du jet et de la sauvegarde pour chaque composante. Le poison et les effets à sauvegarde restent arbitrés par le MJ.",
   "Select one token. Choose the attack and save outcome for each component. The GM adjudicates poison and effects with saving throws.");
  panel.append(hint);
  for(let index=0;index<attacks.length;index++){
   if(!drHasAbilityCard(message,index))continue;
   const normal=drChatParts(message,index),critical=drChatParts(message,index,true);
   const block=doc.createElement("div");block.className="form-group";
   const heading=doc.createElement("strong");heading.textContent=drText("Attaque ","Attack ")+(index+1);block.append(heading);
   if(!normal.supported){
    const error=doc.createElement("p");error.textContent=drChatReason(normal.reason);block.append(error);panel.append(block);continue;
   }
   for(const channel of ["hp","ability","restore"]){
    const list=parts=>channel==="hp"?parts.hitPointComponents:
     parts.abilityComponents.filter(p=>p.operation===(channel==="restore"?"restore":"inflict"));
    if(!list(normal).length&&!(channel!=="restore"&&critical.supported&&list(critical).length))continue;
    const label=doc.createElement("div");
    label.textContent=channel==="hp"?drText("Points de vie","Hit points"):
     channel==="restore"?drText("Restauration de caractéristiques","Ability restoration"):drText("Caractéristiques","Ability scores");
    block.append(label);
    const select=doc.createElement("select");
    const add=(mode,ratio,text)=>{
     const parts=mode==="critical"?critical:normal;
     if(!parts.supported||!list(parts).length)return;
     const option=doc.createElement("option");option.value=mode+":"+ratio;
     option.textContent=text;select.append(option);
    };
    if(channel==="restore"){
     add("normal",1,drText("Montant du jet","Rolled amount"));
     add("all",1,drText("Tous les points des types indiqués","All points of listed types"));
    }else{
     add("normal",1,drText("Normal — entier","Normal — full"));
     add("normal",0.5,drText("Normal — moitié","Normal — half"));
     add("critical",1,drText("Jets avec critique — entier","Rolls with critical — full"));
     add("critical",0.5,drText("Jets avec critique — moitié","Rolls with critical — half"));
     if(channel==="ability")add("normal",0,drText("Aucun effet (sauvegarde)","No effect (save)"));
    }
    const button=doc.createElement("button");button.type="button";
    button.textContent=channel==="hp"?drText("Appliquer les dégâts (PV)","Apply damage (HP)"):
     channel==="restore"?drText("Restaurer les caractéristiques","Restore ability scores"):drText("Appliquer les pertes de caractéristiques","Apply ability losses");
    button.addEventListener("click",async event=>{
     event.preventDefault?.();event.stopPropagation?.();
     if(button.disabled)return;
     const selected=globalThis.canvas?.tokens?.controlled??[];
     if(selected.length!==1||!selected[0]?.actor){
      globalThis.ui?.notifications?.warn?.(drText("Sélectionne exactement un token.","Select exactly one token."));return;
     }
     const actor=selected[0].actor,[mode,amount]=select.value.split(":");
     const args={actor,message,index,channel,critical:mode==="critical",ratio:Number(amount),restoreAll:mode==="all"};
     button.disabled=true;
     try{
      const p=drChatPreview(args);
      if(!p.supported){globalThis.ui?.notifications?.warn?.(drChatReason(p.reason));return;}
      const lines=[drText("Cible : ","Target: ")+actor.name,
       channel==="restore"?drText("Confirme que la cible et les types de pertes sont éligibles à ce soin.","Confirm that the target and listed loss types are eligible for this restoration."):
       drText("Confirme que l’attaque touche et que l’issue de la sauvegarde choisie est correcte.","Confirm that the attack hits and the chosen save outcome is correct.")];
      if(args.restoreAll)lines.push(drText("Tous les points des types indiqués seront restaurés, indépendamment du jet.","All points of the listed types will be restored regardless of the roll."));
      if(channel==="hp")lines.push(drText("PV à retirer : ","HP damage: ")+p.total);
      else for(const row of p.rows){
       const def=DR_TYPE_DEFS.get("pf1ae-ability-"+(row.operation==="restore"?"restore-":"")+row.kind+"-"+row.ability);
       lines.push(drTypeInfo(def).label+" : "+(row.operation==="restore"?row.before-row.after:row.amount)+(row.immune?drText(" (immunisé)"," (immune)"):""));
      }
      if(args.critical)lines.push(drText("Vérifie que les jets critiques de cette composante s’appliquent réellement ; un poison distinct n’est pas multiplié par le critique de l’arme.","Verify that critical rolls actually apply to this component; a separate poison is not multiplied by the weapon critical."));
      if(!await drChatConfirm(button.textContent,lines))return;
      const result=await drChatApply({...args,adjudicated:true});
      if(!result.supported){globalThis.ui?.notifications?.warn?.(drChatReason(result.reason));return;}
      globalThis.ui?.notifications?.info?.(result.duplicate?drText("Déjà résolu pour cette cible.","Already resolved for this target."):drText("Application traitée pour ","Application resolved for ")+actor.name);
     }catch(error){console.warn("[PF1AE][Mixed damage]",error);globalThis.ui?.notifications?.warn?.(String(error?.message??error));}
     finally{button.disabled=false;}
    });
    block.append(select,button);
   }
   panel.append(block);
  }
  parent.append(panel);
 }


 // Critical ability thresholds, based on native prepared undrained score
 // and persisted loss fields. Ability damage is NOT a reduced base score.
 // Penalties alone never establish an unconscious/dead threshold.
 const ABT_SETTING="automaticAbilityThresholds",ABT_FLAG="abilityThresholdSource";
 const ABT_BUSY=new Set(),ABT_DIRTY=new Set(),ABT_LAST=new Map();
 function abtPreview(actor){
  if(!actor||!["character","npc"].includes(actor.type)||drTargetKind(actor)!=="creature")
   return drFail("unsupported-ability-target");
  const raw=abSource(actor)?.system?.abilities,prepared=actor.system?.abilities;
  if(!raw||!prepared)return drFail("unverified-native-ability-field");
  const rows=[],issues=[],wanted=new Set();let death=false;
  for(const ability of AB_KEYS){
   const a=raw[ability],p=prepared[ability];
   if(!a||!abInt(a.damage)||!abInt(a.drain)||!abInt(a.userPenalty)){
    issues.push({ability,reason:"unverified-native-ability-field"});continue;
   }
   // A missing score is not a zeroed score. No positive loss -> no
   // threshold to establish, even for an absent nonability.
   if(a.damage===0&&a.drain===0&&a.userPenalty===0)continue;
   if(!Number.isSafeInteger(a.value)||a.value<=0||!Number.isSafeInteger(p?.undrained)||
      p.undrained<=0||p.damage!==a.damage||p.drain!==a.drain||
      !Number.isSafeInteger(p.total)){
    issues.push({ability,reason:"unverified-threshold-score"});continue;
   }
   const score=Math.max(0,p.undrained-a.drain);
   // PF1 prepared total must agree with the undrained/actual loss
   // relation; tolerate a zero-score floor of one only at drain zeroing.
   if(p.total!==score&&!(score===0&&p.total===1)){
    issues.push({ability,reason:"inconsistent-native-threshold-score"});continue;
   }
   const exhaustedByDamage=a.damage>0&&a.damage>=score;
   const exhaustedByDrain=a.drain>0&&score===0;
   let consequence=null;
   if(exhaustedByDamage||exhaustedByDrain){
    if(ability==="con"){consequence="dead";death=true;}
    else if(ability==="dex"&&exhaustedByDrain&&!exhaustedByDamage)consequence="immobilized";
    else consequence="unconscious";
    if(consequence!=="dead")wanted.add(consequence);
   }
   // Maximum additional *ability penalty points*, not a write to
   // userPenalty or a recalculation of native modifiers or HP.
   const penaltyLimit=Math.max(0,score-a.damage-1);
   rows.push({ability,undrained:p.undrained,score,damage:a.damage,drain:a.drain,
    userPenalty:a.userPenalty,penaltyLimit,penaltyExceedsLimit:a.userPenalty>penaltyLimit,
    exhaustedByDamage,exhaustedByDrain,consequence});
  }
  return {supported:issues.length===0,reason:issues.length?"unverified-ability-threshold":null,
   rows,issues,dead:death,wanted:death?[]:[...wanted]};
 }
 function abtEnabled(){
  try{return game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
   game.modules.get(DR_NS)?.active===true&&!game.modules.get("pf1-improved-conditions")?.active&&
   game.settings.get(DR_NS,"genericEnabled")===true&&game.settings.get(DR_NS,ABT_SETTING)===true&&
   game.modules.get(DR_NS)?.api?.healthConditions?.nativeRouterAvailable?.()===true;
  }catch(_){return false;}
 }
 const abtRegistry=()=>globalThis.pf1?.registry?.conditions;
 const abtStatuses=id=>{const c=abtRegistry()?.get?.(id);return c?[...new Set([id,...(c.statuses??[])])]:null;};
 const abtFlag=e=>e?.getFlag?.(DR_NS,ABT_FLAG)??e?.flags?.[DR_NS]?.[ABT_FLAG];
 function abtProtected(effect,actor){
  const f=abtFlag(effect),expected=abtStatuses(f?.status),actual=drArray(effect?.statuses);
  if(!f||f.schema!==1||f.actorUuid!==actor?.uuid||effect.parent?.uuid!==actor?.uuid||
     !["unconscious","immobilized"].includes(f.status)||!expected||!actual||
     effect.transfer===true||effect.origin||effect.changes?.length||
     actual.length!==expected.length||expected.some(id=>!actual.includes(id))||
     effect.getFlag?.("pf1","autoDelete")!==true||effect.getFlag?.("core","overlay"))return null;
  return f.status;
 }
 const abtEffects=actor=>(drArray(actor?.effects)??[]).filter(e=>abtFlag(e)!=null);
 function abtActor(actor){
  return actor?.documentName==="Actor"&&typeof actor.uuid==="string"&&
   ["character","npc"].includes(actor.type)&&drTargetKind(actor)==="creature";
 }
 function abtRecord(actor,result){
  ABT_LAST.set(actor.uuid,result);
  if(ABT_LAST.size>500)ABT_LAST.delete(ABT_LAST.keys().next().value);
  return result;
 }
 async function abtReconcileOnce(actor){
  if(!abtEnabled()||!drChatLeader()||!abtActor(actor))return drFail("ability-thresholds-unavailable");
  const plan=abtPreview(actor);
  if(!plan.supported)return abtRecord(actor,plan);
  const old=abtEffects(actor);
  // Never delete an altered or unowned status source.
  if(old.some(e=>!abtProtected(e,actor)))return abtRecord(actor,drFail("modified-ability-threshold-effect"));
  if(!actor.statuses?.has||typeof actor.createEmbeddedDocuments!=="function"||
     typeof actor.deleteEmbeddedDocuments!=="function"||typeof actor.setCondition!=="function")
   return abtRecord(actor,drFail("native-condition-api-unavailable"));
  const nativeDead=actor.statuses.has("dead");
  const wanted=new Set(nativeDead||plan.dead?[]:plan.wanted);
  const kept=new Set(),remove=[];
  for(const e of old){
   const id=abtProtected(e,actor);
   if(wanted.has(id)&&!kept.has(id)&&e.disabled!==true&&e.isSuppressed!==true&&
      abtStatuses(id).every(s=>actor.statuses.has(s)))kept.add(id);
   else remove.push(e.id);
  }
  // Validate all wanted statuses before mutating; do not substitute
  // paralyzed for Dex drain (that would also impose Str 0).
  for(const id of wanted){
   const native=abtRegistry()?.get?.(id);
   if(!native||typeof native.name!=="string"||!native.texture||
      typeof actor.getConditionImmunities!=="function"||
      !actor.getConditionImmunities()?.has||
      abtStatuses(id).some(status=>actor.getConditionImmunities().has(status)))
    return abtRecord(actor,{...drFail("ability-threshold-condition-review"),status:id,plan});
  }
  if(plan.dead&&!nativeDead){
   // Death is persistent and never auto-cleared after restoring a score.
   // Native dead condition also feeds existing defeated synchronization.
   await actor.setCondition("dead",{overlay:true});
   if(!actor.statuses.has("dead"))return abtRecord(actor,drFail("ability-threshold-death-unconfirmed"));
   await game.modules.get(DR_NS)?.api?.deathDefeated?.reconcileActor?.(actor);
  }
  const options={pf1:{updateConditionTracks:false}};
  const created=[];
  for(const id of wanted)if(!kept.has(id)){
   const native=abtRegistry().get(id);
   const [effect]=await actor.createEmbeddedDocuments("ActiveEffect",[{name:native.name,img:native.texture,
    statuses:abtStatuses(id),transfer:false,flags:{pf1:{autoDelete:true},
     [DR_NS]:{[ABT_FLAG]:{schema:1,actorUuid:actor.uuid,status:id}}}}],options);
   if(!effect||!abtProtected(effect,actor)||effect.disabled===true||effect.isSuppressed===true||
      !abtStatuses(id).every(status=>actor.statuses.has(status)))
    return abtRecord(actor,drFail("ability-threshold-condition-unconfirmed"));
   created.push(id);
  }
  if(remove.length)await actor.deleteEmbeddedDocuments("ActiveEffect",remove,options);
  if(abtEffects(actor).some(e=>remove.includes(e.id)))
   return abtRecord(actor,drFail("ability-threshold-removal-unconfirmed"));
  return abtRecord(actor,{...plan,created,removed:remove.length,
   deathApplied:plan.dead&&!nativeDead,nativeDead:actor.statuses.has("dead")});
 }
 async function abtReconcile(actor){
  if(!abtEnabled()||!drChatLeader()||!abtActor(actor))return drFail("ability-thresholds-unavailable");
  const key=actor.uuid;
  if(ABT_BUSY.has(key)){ABT_DIRTY.add(key);return drFail("ability-threshold-update-busy");}
  ABT_BUSY.add(key);
  try{
   let result;
   // Coalesce updates while awaiting document writes; no unbounded
   // recursion if another module modifies the actor during preparation.
   for(let i=0;i<4;i++){
    ABT_DIRTY.delete(key);result=await abtReconcileOnce(actor);
    if(!ABT_DIRTY.has(key))return result;
   }
   return abtRecord(actor,drFail("ability-threshold-update-busy"));
  }catch(error){
   console.warn("[PF1AE][Ability thresholds] Reconciliation unconfirmed",error);
   return abtRecord(actor,drFail("ability-threshold-update-unconfirmed"));
  }finally{ABT_BUSY.delete(key);ABT_DIRTY.delete(key);}
 }
 function abtSchedule(actor){
  if(abtEnabled()&&drChatLeader()&&abtActor(actor))void abtReconcile(actor).then(result=>{
   if(result.supported===false&&result.reason!=="ability-threshold-update-busy")
    console.warn("[PF1AE][Ability thresholds]",actor.uuid,result);
  });
 }
 function abtScan(){
  if(!abtEnabled()||!drChatLeader())return;
  const actors=new Map();
  for(const actor of drArray(game.actors)??[])if(abtActor(actor))actors.set(actor.uuid,actor);
  for(const scene of drArray(game.scenes)??[])for(const token of drArray(scene.tokens)??[])
   if(abtActor(token.actor))actors.set(token.actor.uuid,token.actor);
  for(const actor of actors.values()){
   if(abtEffects(actor).length||Object.values(actor.system?.abilities??{}).some(a=>a?.damage>0||a?.drain>0))
    abtSchedule(actor);
  }
 }

Hooks.once("init",()=>{
 drRegisterTypeSetting();
 game.settings.register(DR_NS,ABT_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:false,requiresReload:true,
  name:"PF1AE.Settings.AutomaticAbilityThresholds.Name",hint:"PF1AE.Settings.AutomaticAbilityThresholds.Hint"});
 Hooks.on("renderApplicationV2",drRenderSelector);
 Hooks.on("renderDamageTypeSelector",drRenderSelector);
 Hooks.on("renderItemActionSheet",drRenderActionAbilitySafe);
 Hooks.on("renderApplication",drRenderActionAbilitySafe);
 Hooks.on("renderApplicationV2",drRenderActionAbilitySafe);
 Hooks.on("closeItemActionSheet",sheet=>{
  for(const [uuid,entry] of DR_ACTION_SHEETS)if(entry.sheet===sheet)DR_ACTION_SHEETS.delete(uuid);
 });
 Hooks.on("renderChatMessageHTML",(message,html)=>{drRenderAbilityGuard(message,html);drRenderMixedChat(message,html);});
 Hooks.on("renderChatMessage",(message,html)=>{drRenderAbilityGuard(message,html);drRenderMixedChat(message,html);});
 game.settings.register(DR_NS,DR_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:false,
  name:"PF1AE.Settings.AutomaticDamageDefenses.Name",hint:"PF1AE.Settings.AutomaticDamageDefenses.Hint"});
 Hooks.on("pf1CreateActionUse",use=>{
  if(game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
     game.modules.get(DR_NS)?.active&&game.settings.get(DR_NS,"genericEnabled")===true)drWrapProjectile(use);
 });
 Hooks.on("pf1PreDisplayActionUse",drCapture);
 Hooks.on("pf1ApplyDamage",drOnApply);
});
Hooks.once("ready",()=>{
 const mod=game.modules.get(DR_NS);if(!mod)return;mod.api??={};
 mod.api.abilityDamage=Object.freeze({isAvailable:drAvailable,preview:abPreview,apply:abApply});
 mod.api.abilityThresholds=Object.freeze({isAvailable:()=>abtEnabled()&&drChatLeader(),
  preview:abtPreview,reconcile:abtReconcile,_protectedStatus:abtProtected,
  lastDiagnostic:actor=>ABT_LAST.get(typeof actor==="string"?actor:actor?.uuid)??null});
 Hooks.on("updateActor",(actor,change)=>{
  if(change?.system?.abilities||Object.keys(change??{}).some(k=>k.startsWith("system.abilities.")))abtSchedule(actor);
 });
 for(const event of ["createItem","updateItem","deleteItem"])Hooks.on(event,(item,change)=>{
  abtSchedule(item?.actor??item?.parent);
  if(event!=="updateItem"||!change)return;
  if(!Object.hasOwn(change.system??{},"actions")&&!Object.keys(change).some(k=>k==="system.actions"||k.startsWith("system.actions.")))return;
  for(const entry of DR_ACTION_SHEETS.values()){
   if((entry.sheet.item??entry.sheet.action?.item)!==item||entry.sheet.rendered===false||entry.root.isConnected===false)continue;
   drRenderActionAbilitySafe(entry.sheet,entry.root);
  }
 });
 Hooks.on("canvasReady",abtScan);
 Hooks.on("updateUser",(_user,changes)=>{if(Object.hasOwn(changes??{},"active"))abtScan();});
 abtScan();
 mod.api.abilityPenalties=Object.freeze({
  isAvailable:apnAvailable,preview:apnPlan,apply:apnApply,list:apnList,
  remove:args=>apnRemove({...args,fromTimer:false}),
  rebase:apnRebase,
  _expireTimer:async timer=>{
   if(!apnTimer(timer?.id)||!apnId(timer.penaltyId)||!drShortId(timer.penaltyActorUuid))
    throw Error("Invalid ability penalty timer");
   const actor=await fromUuid(timer.penaltyActorUuid);
   if(!actor||actor.uuid!==timer.penaltyActorUuid)throw Error("Penalty Actor unavailable");
   const result=await apnRemove({actor,id:timer.penaltyId,timerId:timer.id,fromTimer:true});
   if(!result.supported)throw Error(result.reason);
   return result;
  }
 });
 mod.api.mixedDamage=Object.freeze({isAvailable:drChatAvailable,preview:drChatPreview,apply:drChatApply});
 mod.api.damageTypes=Object.freeze({
  isAvailable:()=>drTypeEnabled()&&DR_TYPE_STATUS.status==="registered",
  diagnostic:()=>({...DR_TYPE_STATUS,enabled:drTypeEnabled()}),
  selectorDiagnostic:()=>DR_SELECTOR_LAST?{...DR_SELECTOR_LAST}:null,
  actionSheetDiagnostic:()=>DR_ACTION_SELECTOR_LAST?{...DR_ACTION_SELECTOR_LAST}:null,
  list:()=>[...DR_TYPE_DEFS.values()].map(drTypeInfo),
  resolve:id=>{const def=drAbilityDefinition(id);return def?drTypeInfo(def):null;},
  partition:drPartitionTypes
 });
 if(drTypeEnabled()&&DR_TYPE_STATUS.status!=="registered")
  globalThis.ui?.notifications?.warn?.(drText(
   "PF1AE : registre expérimental des dégâts de caractéristiques indisponible. Consulte le diagnostic.",
   "PF1AE: experimental ability damage registry unavailable. Check the diagnostic."));
 mod.api.damageResolution=Object.freeze({
  isAvailable:drAvailable,preview:drPreview,previewObject:drPreviewObject,
  sourceSnapshot:message=>drNormalizeSnapshot(message?.getFlag?.(DR_NS,DR_SOURCE_FLAG)??message?.flags?.[DR_NS]?.[DR_SOURCE_FLAG]),
  lastDiagnostic:actor=>DR_LAST.get(typeof actor==="string"?actor:actor?.uuid)??null
 });
 if(game.settings.get(DR_NS,DR_SETTING)&&game.modules.get(DR_AD)?.active)
  globalThis.ui?.notifications?.warn?.(drText("PF1AE : moteur de dégâts suspendu car Automate Damage est actif.","PF1AE: damage engine suspended because Automate Damage is active."));
});
