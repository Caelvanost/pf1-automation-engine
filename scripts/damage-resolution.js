/**
 * PF1AE damage resolution, material/alignment and combined DR — PF1 11.11 / Foundry 13.
 * Opt-in; native actor.applyDamage still commits HP, THP and nonlethal.
 * No global chat state, no canvas selection, no ability-specific code.
 */
const DR_NS="pf1-automation-engine",DR_SETTING="automaticDamageDefenses";
const DR_AD="pf1-automate-damage";
const DR_SOURCE_FLAG="damageSourceSnapshot",DR_SOURCE_SCHEMA=1;
const DR_PROJECTILES=new WeakMap(),DR_PROJECTILE_WRAPPED=new WeakSet();
// PF1 11.11 DamageTypes is the sole category registry. Its entries
// expose category (physical/energy/misc) and isModifier. A free string
// from DamagePartModel.types is not a registered type or a new registry entry.
const DR_POLARITY=new Set(["positive","negative"]);
const drTypeId=id=>typeof id==="string"&&id.length>0&&id.length<=500&&id===id.trim();
function drType(id){
 const registry=globalThis.pf1?.registry?.damageTypes;
 if(typeof registry?.get!=="function")throw Error("native-damage-registry-unavailable");
 const entry=registry.get(id);
 if(!entry)return null;
 if(entry.id!==id||!["physical","energy","misc"].includes(entry.category)||typeof entry.isModifier!=="boolean")
  throw Error("invalid-native-damage-type");
 return entry;
}
const drPhysical=id=>{const entry=drType(id);return entry?.category==="physical"&&!entry.isModifier;};
const drEnergy=id=>{const entry=drType(id);return entry?.category==="energy"&&!entry.isModifier;};
const drModifier=id=>drType(id)?.isModifier===true;
// Reserved destination IDs, including retired drain/restoration cards.
// Free labels such as "abilityDamage" are NOT interpreted as operations.
function drAbilityType(id){
 if(typeof id!=="string")return null;
 const raw=id.replace(/^pf1-automation-engine[.:/#]/,"");
 const m=/^pf1ae-ability-(restore-)?(damage|drain)-(str|dex|con|int|wis|cha)$/.exec(raw);
 return m?{ability:m[3],kind:m[2],operation:m[1]?"restore":"inflict"}:null;
}
function drAbilityPart(row){
 return (drArray(row?.types??row?.damageType?.types??row?.damageType)??[]).some(id=>!!drAbilityType(id));
}
function drAbilityCard(message,index){
 const attacks=drArray(message?.systemRolls?.attacks);
 if(!attacks)return false;
 const selected=Number.isSafeInteger(index)&&index>=0&&index<attacks.length?[attacks[index]]:attacks;
 return selected.some(a=>[...(drArray(a?.damage)??[]),...(drArray(a?.critDamage)??[])].some(drAbilityPart));
}
function drGuardAbility(actor,options){
 if(!options)return false;
 const ref=options.reference;
 let message=options.message;
 if(typeof message==="string")message=game.messages?.get?.(message.replace(/^ChatMessage\./,""));
 if(!message&&typeof ref==="string"&&ref.startsWith("ChatMessage."))message=game.messages?.get?.(ref.slice(12));
 if(!(drArray(options.instances)??[]).some(drAbilityPart)&&!drAbilityPart(options)&&!drAbilityCard(message,options.attackIndex))return false;
 options.value=0;options.ratio=1;options.reduction=0;
 globalThis.ui?.notifications?.warn?.(drText("PF1AE : utilise les boutons séparés PV / Affaiblissement. Aucun total combiné ne doit être appliqué aux PV.","PF1AE: use separate HP / Ability damage buttons. Never apply the combined total to HP."));
 return true;
}
// Native PF1 identifiers, not localized labels. Mithral counts as silver for DR.
const DR_MATERIALS=new Map([["silver",3],["coldIron",3],["adamantine",4]]);
const DR_SILVER=new Set(["silver","alchemicalSilver","mithral"]);
const DR_ALIGNMENTS=new Set(["lawful","chaotic","good","evil"]);
const DR_KNOWN_MATERIALS=new Set(["steel","iron","wood","stone","bone","bronze","leather","obsidian","gold","cloth","glass","silver","alchemicalSilver","mithral","coldIron","adamantine","natural","ordinaryAmmo"]);
const DR_SEEN=new WeakSet(),DR_LAST=new Map();
const DR_EXCEPTION_SETTING="damageDefenseExceptions",DR_EXCEPTION_LIMIT=200;
let DR_EXCEPTION_WRITING=false;
function drNormalizeExceptions(input={},damageIds=[]){
 const observed=new Set(damageIds);
 const known=id=>drTypeId(id)&&!DR_POLARITY.has(id)&&(!!drType(id)||observed.has(id));
 const base=id=>known(id)&&!drModifier(id);
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("invalid-defense-exceptions");
 const allowed=["ignoreImmunity","ignoreVulnerability","ignoreResistance","ignoreDamageReduction","ignoreHardness","ignoreCriticalImmunity"];
 if(Object.keys(input).some(k=>!allowed.includes(k)))throw Error("invalid-defense-exceptions");
 const list=(key,accept)=>{
  if(!Object.hasOwn(input,key))return [];
  const value=input[key];
  if(!Array.isArray(value)||value.length>500||value.some(id=>!accept(id)))throw Error("invalid-defense-exceptions");
  return [...new Set(value)].sort();
 };
 const bypass=(key,ids)=>{
  if(!Object.hasOwn(input,key)||input[key]===false)return [];
  if(input[key]===true)return true;
  return list(key,ids);
 };
 if(Object.hasOwn(input,"ignoreCriticalImmunity")&&typeof input.ignoreCriticalImmunity!=="boolean")
  throw Error("invalid-defense-exceptions");
 return {ignoreImmunity:list("ignoreImmunity",known),
  ignoreVulnerability:list("ignoreVulnerability",known),
  ignoreResistance:list("ignoreResistance",id=>known(id)&&drEnergy(id)),
  ignoreDamageReduction:bypass("ignoreDamageReduction",base),
  ignoreHardness:bypass("ignoreHardness",base),
  ignoreCriticalImmunity:input.ignoreCriticalImmunity===true};
}
const drExMatches=(rule,row)=>rule===true||row.types.some(id=>rule.includes(id));
const drExEmpty=ex=>!Object.values(ex).some(value=>value===true||Array.isArray(value)&&value.length);
const drText=(fr,en)=>String(game.i18n?.lang??"").startsWith("fr")?fr:en;
// PF1's documented native damage/condition immunity catalog has no
// critical-hit immunity ID. Keep the explicit defense separate from
// precision and from the native damage type registry.
const DR_CRIT_IMMUNITY="criticalDamageImmunity";
function drCriticalImmune(actor){
 return (actor?.getFlag?.(DR_NS,DR_CRIT_IMMUNITY)??actor?.flags?.[DR_NS]?.[DR_CRIT_IMMUNITY])===true;
}
async function drSetCriticalImmunity({actor,enabled}={}){
 if(game.user?.isGM!==true)return drFail("critical-immunity-gm-required");
 if(actor?.documentName!=="Actor"||drTargetKind(actor)!=="creature"||
    typeof enabled!=="boolean"||typeof actor.setFlag!=="function")return drFail("invalid-critical-immunity-target");
 try{
  await actor.setFlag(DR_NS,DR_CRIT_IMMUNITY,enabled);
  if(drCriticalImmune(actor)!==enabled)return drFail("critical-immunity-write-unconfirmed");
  return {supported:true,enabled};
 }catch(error){return drFail("critical-immunity-write-unconfirmed");}
}
// Critical immunity is an independent, unnamed checkbox on the Actor
// sheet, not a native damage type or a field of the native trait selector.
const DR_CRIT_PENDING=new Set(),DR_CRIT_SHEETS=new WeakMap();
const DR_CRIT_MARK='[data-pf1ae-critical-immunity]';
// PF1 11.11 live AltNPCSheetPF markup: the tooltip text is generated
// from data-tooltip-extended, not stored as @traits.di.total in the DOM.
// The actual trait selector is an exact system path, independent of locale.
const drTraitAnchor=key=>[
 'a.trait-selector[data-for="system.traits.'+key+'"][data-options="damageTypes"]',
 '.form-group.'+(key==="di"?"damage-immunity":"damage-vulnerability")+'[data-tooltip-extended="'+(key==="di"?"damageImmunity":"damageVulnerability")+'"]',
 ...['data-tooltip','title','data-tooltip-content'].map(attr=>'['+attr+'="@traits.'+key+'.total"]')
].join(',');
const DR_CRIT_ANCHOR=drTraitAnchor("di"),DR_VULN_ANCHOR=drTraitAnchor("dv");
let DR_CRIT_SHEET_LAST=null;
function drCriticalSheetRow(anchor,root){
 // Prefer a distinct native trait container. When the tooltip lives on
 // a header without a recognized class, locate the branch immediately
 // before the vulnerability section (the sibling visible on PF1 sheets).
 // A native edit link lives inside the exact immunity form-group.
 // Solidité may intervene before vulnerabilities; adjacency is not required.
 const exact=anchor.closest?.('.form-group.damage-immunity');
 if(exact&&exact!==root&&root.contains(exact)&&
    (exact.matches(DR_CRIT_ANCHOR)||exact.querySelector(DR_CRIT_ANCHOR))&&
    !exact.querySelector(DR_VULN_ANCHOR))return exact;
 const explicit=anchor.closest?.('[data-trait="di"],.trait,.trait-row');
 if(explicit&&explicit!==root&&root.contains(explicit)&&
    !explicit.querySelector(DR_VULN_ANCHOR)&&!explicit.matches(DR_VULN_ANCHOR)&&
    !["BUTTON","A","INPUT","LABEL","H4","H3","SPAN"].includes(explicit.tagName))return explicit;
 for(let row=anchor;row&&row!==root;row=row.parentElement){
  let next=row.nextElementSibling;
  // Our own existing control must not interrupt native sibling detection.
  while(next?.matches?.(DR_CRIT_MARK))next=next.nextElementSibling;
  if(next&&(next.matches?.(DR_VULN_ANCHOR)||next.querySelector?.(DR_VULN_ANCHOR))&&
     !row.querySelector?.(DR_VULN_ANCHOR)&&!["BUTTON","A","INPUT","LABEL","H4","H3","SPAN"].includes(row.tagName))return row;
 }
 if(["DIV","SECTION","LI","DD"].includes(anchor.tagName)&&anchor!==root&&
    !anchor.querySelector(DR_VULN_ANCHOR))return anchor;
 return null;
}
function drCriticalSheetEditable(app,actor){
 return game.user?.isGM===true&&typeof actor?.setFlag==="function"&&
  app.isEditable!==false&&app.options?.editable!==false;
}
function drSyncCriticalSheet(state){
 const {app,actor,input,label}=state;
 input.checked=drCriticalImmune(actor);
 input.disabled=!drCriticalSheetEditable(app,actor)||DR_CRIT_PENDING.has(actor.uuid);
 label.title=DR_CRIT_PENDING.has(actor.uuid)?drText("Enregistrement…","Saving…"):
  !drCriticalSheetEditable(app,actor)?drText("Configuration réservée au MJ.","GM configuration only."):
  !drAvailable()?drText("Défenses automatiques inactives : cette immunité ne sera pas appliquée.","Automatic defenses are disabled: this immunity will not apply."):"";
}
function drRenderCriticalSheet(app,html){
 try{
  if(game.release?.generation!==13||game.system?.id!=="pf1"||game.system?.version!=="11.11"||
     !game.modules.get(DR_NS)?.active)return;
  const actor=app?.actor??app?.document;
  if(actor?.documentName!=="Actor"||drTargetKind(actor)!=="creature"||
     !actor.system?.traits?.di||!actor.uuid)return;
  const root=[html,app.element].map(x=>x?.querySelectorAll?x:x?.[0]).find(x=>x?.querySelectorAll);
  if(!root)return;
  const anchors=[...root.querySelectorAll(DR_CRIT_ANCHOR)];
  const rows=[...new Set(anchors.map(a=>drCriticalSheetRow(a,root)).filter(Boolean))];
  const old=DR_CRIT_SHEETS.get(app)??[];
  const states=[];
  for(const row of rows){
   if(!row.ownerDocument?.createElement||!root.contains(row)||!row.parentElement)continue;
   let state=old.find(s=>s.actor===actor&&s.row===row&&root.contains(s.panel)&&row.nextElementSibling===s.panel);
   if(!state){
    const doc=row.ownerDocument,panel=doc.createElement(row.tagName==="LI"?"li":"div");
    panel.setAttribute("data-pf1ae-critical-immunity","true");
    panel.className="form-group critical-immunity";
    panel.style.marginBlock="0.2rem";
    const label=doc.createElement("label"),input=doc.createElement("input"),title=doc.createElement("span");
    input.type="checkbox";
    input.setAttribute("data-pf1ae-critical-immunity-checkbox","true");
    title.textContent=drText("Immunité aux coups critiques","Immunity to critical hits");
    // Alt Character Sheet renders each trait as a three-column grid.
    // Span all inner columns, not just its narrow first label column.
    // Keep the native outer trait card and its two-column placement.
    Object.assign(label.style,{display:"flex",alignItems:"center",justifyContent:"space-between",
     gap:"0.5rem",gridColumn:"1 / -1",width:"100%",maxWidth:"none",minWidth:"0",
     flex:"1 1 100%",flexWrap:"nowrap",whiteSpace:"nowrap",cursor:"inherit"});
    Object.assign(title.style,{whiteSpace:"nowrap",flex:"1 1 auto"});
    Object.assign(input.style,{flex:"0 0 auto",margin:"0"});
    label.append(title,input);panel.append(label);
    state={app,actor,row,panel,input,label};
    const current=state;
    input.addEventListener("input",event=>event.stopPropagation());
    input.addEventListener("change",async event=>{
     event.stopPropagation();
     if(!(DR_CRIT_SHEETS.get(app)??[]).includes(current)||
        (app.actor??app.document)!==actor||!drCriticalSheetEditable(app,actor)||
        DR_CRIT_PENDING.has(actor.uuid)){drSyncCriticalSheet(current);return;}
     const enabled=input.checked;
     DR_CRIT_PENDING.add(actor.uuid);
     drSyncCriticalSheet(current);
     try{
      const result=await drSetCriticalImmunity({actor,enabled});
      if(!result.supported)globalThis.ui?.notifications?.warn?.(drText(
       "PF1AE : immunité aux critiques non enregistrée ("+result.reason+").",
       "PF1AE: critical immunity not saved ("+result.reason+")."));
     }finally{
      DR_CRIT_PENDING.delete(actor.uuid);
      for(const s of DR_CRIT_SHEETS.get(app)??[])if(s.actor===actor)drSyncCriticalSheet(s);
      drRefreshCriticalSheet(actor);
     }
    });
    row.insertAdjacentElement("afterend",panel);
   }
   states.push(state);drSyncCriticalSheet(state);
  }
  for(const panel of root.querySelectorAll(DR_CRIT_MARK))if(!states.some(s=>s.panel===panel))panel.remove();
  DR_CRIT_SHEETS.set(app,states);
  DR_CRIT_SHEET_LAST={status:states.length?"rendered":anchors.length?"native-immunity-row-unverified":"native-immunity-summary-not-found",
   actorUuid:actor.uuid,enabled:drCriticalImmune(actor),editable:drCriticalSheetEditable(app,actor),count:states.length};
 }catch(error){
  DR_CRIT_SHEET_LAST={status:"render-error",reason:String(error?.message??error)};
  console.warn("[PF1AE][Critical immunity] Actor sheet checkbox",error);
 }
}
function drRefreshCriticalSheet(actor){
 for(const app of Object.values(actor?.apps??{})){
  if(app?.rendered!==true||(app.actor??app.document)!==actor)continue;
  const root=app.element?.querySelector?app.element:app.element?.[0];
  if(root?.querySelector?.(DR_CRIT_ANCHOR))drRenderCriticalSheet(app,root);
 }
}
// Native critDamage includes extra rolls on the critical column, which
// can contain both multiplication and independent critical-only effects.
// At card creation record whether the native configured critical-only
// parts or conditional modifiers need adjudication. Never guess later
// from changed Item data. Unknown schema is not proof of absence.
function drCriticalExtrasReview(action){
 const parts=drArray(action?.damage?.critParts);
 if(!parts)return null;
 if(parts.length)return true;
 const conditionals=action?.conditionals;
 if(conditionals!=null){
  const list=drArray(conditionals);
  if(!list)return null;
  if(list.length)return true;
 }
 return false;
}
const drAvailable=()=>game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
 game.modules.get(DR_NS)?.active===true&&!game.modules.get(DR_AD)?.active&&
 game.settings.get(DR_NS,"genericEnabled")===true&&game.settings.get(DR_NS,DR_SETTING)===true;
const drArray=x=>Array.isArray(x)?x:x instanceof Set?[...x]:typeof x?.values==="function"?[...x.values()]:null;
const drCustom=x=>typeof x==="string"?x.trim().length>0:(drArray(x)?.length??0)>0;
function drFail(reason){return {supported:false,reason}}
function drIds(trait,damageIds){
 if(trait==null)return [];
 const ids=drArray(trait.standard??trait.value);
 if(!ids||ids.some(x=>!drTypeId(x)))throw Error("unverified-damage-trait");
 // BaseCharacterPF._prepareTraits exposes separate standard/custom Sets.
 // Only exact custom strings present on the evaluated attack establish a
 // type match. Never parse prose, infer synonyms or translate labels.
 if(!drCustom(trait.custom))return ids;
 const custom=drArray(trait.custom);
 if(!custom||custom.some(id=>!drTypeId(id)||!damageIds.includes(id)))throw Error("custom-damage-trait");
 return [...new Set([...ids,...custom])];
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
// Keep only the independently requested native viewport scrolling.
function drRenderSelector(app,html){
 try{
  if(game.release?.generation!==13||game.system?.id!=="pf1"||game.system?.version!=="11.11"||
     !game.modules.get(DR_NS)?.active||game.settings.get(DR_NS,"genericEnabled")!==true)return;
  const cls=globalThis.pf1?.applications?.DamageTypeSelector;
  if(!(typeof cls==="function"&&app instanceof cls)&&app?.constructor?.name!=="DamageTypeSelector")return;
  const roots=[app.window?.content,html,app.element].map(x=>x?.querySelector?x:x?.[0]).filter(x=>x?.querySelector);
  const form=roots.map(r=>r.matches?.("form.damage-type-selector")?r:r.closest?.("form.damage-type-selector")??r.querySelector("form.damage-type-selector")).find(Boolean);
  if(form)drSelectorScroll(app,form);
 }catch(error){console.warn("[PF1AE][Damage selector]",error);}
}

function drComponents(input){
 if(!Array.isArray(input)||!input.length||input.length>500)throw Error("missing-typed-damage");
 return input.map(x=>{
  const amount=x?.value??x?.amount,types=drArray(x?.types??x?.damageType);
  if(!Number.isSafeInteger(amount)||amount<0||!types||types.some(t=>!drTypeId(t)))throw Error("unverified-damage-component");
  if(types.some(t=>drAbilityType(t)))throw Error("ability-damage-separate-application");
  if(types.some(t=>DR_POLARITY.has(t)))throw Error("positive-negative-damage-review");
  const tags=[...new Set(types.filter(drModifier))];
  const ids=[...new Set(types.filter(t=>!drModifier(t)))].sort();
  // PF1 weapons can deal several physical types simultaneously.
  // The entire evaluated amount is of ALL selected physical types,
  // never split equally or counted once per type. Alternative types
  // must be chosen by the user before rolling.
  const physical=ids.length>0&&ids.every(drPhysical);
  if(!physical&&ids.length!==1)throw Error("mixed-or-unsupported-damage-type");
  const energy=ids.length===1&&drEnergy(ids[0]);
  const free=ids.some(id=>!drType(id));
  return {type:ids.join("+"),types:ids,physical,energy,free,amount,tags};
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
function drCriterion(id,{type,types,magic,material,alignment,epic}){
 const bypass=id==="alchemicalSilver"?"silver":id;
 // An ID colliding with an existing material/alignment/magic bypass
 // cannot certify which meaning the structured DR entry intended.
 if(drPhysical(bypass)){
  if(bypass==="magic"||bypass==="epic"||DR_MATERIALS.has(bypass)||DR_ALIGNMENTS.has(bypass))
   return {value:null,reason:"ambiguous-damage-type-bypass"};
  return {value:(types??[type]).includes(bypass)};
 }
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
function drPreview(args){return drResolvePreview(args,false);}
function drMixedPreview(args){return drResolvePreview(args,true);}
// One calculation per hit, with independent health tracks only for
// mixed damage. Shared defenses always protect lethal HP first.
function drResolvePreview({actor,components,ratio=1,sourceKind=null,magic=null,material=null,alignment=null,epic=null,
 delivery=null,targetKind=drTargetKind(actor),asNonlethal=false,exceptions={},objectMultipliers=null}={},mixed=false){
 try{
  if(!actor?.system?.traits)return drFail("missing-native-traits");
  if(ratio!==1&&ratio!==0.5)return drFail("unsupported-ratio");
  const rolled=drComponents(components),traits=actor.system.traits;
  const rawTotal=rolled.reduce((sum,row)=>sum+row.amount,0);
  if(!Number.isSafeInteger(rawTotal))return drFail("invalid-native-total");
  // PF1 already labels a complete evaluated damage part with its native
  // precision modifier. Only an explicit standard immunity establishes
  // this defense; never infer it from creature names, critical immunity,
  // or localized/custom text. Exclude before grouping and rounding so a
  // discarded odd precision roll cannot contribute a surviving half point.
  const damageIds=[...new Set(rolled.flatMap(row=>[...row.types,...row.tags]))];
  const ex=drNormalizeExceptions(exceptions,damageIds);
  const immunity=new Set(drIds(traits.di,damageIds).filter(id=>!ex.ignoreImmunity.includes(id))),
   vulnerability=new Set(drIds(traits.dv,damageIds).filter(id=>!ex.ignoreVulnerability.includes(id)));
  let rows=immunity.has("precision")?rolled.filter(r=>!r.tags.includes("precision")):rolled;
  const precisionIgnoredRaw=rawTotal-rows.reduce((sum,row)=>sum+row.amount,0);
  // Floor every evaluated native instance independently, before
  // grouping by type or health track. Never transfer fractional carry.
  const scaledTotal=parts=>parts.reduce((sum,row)=>sum+drFloor(row.amount*ratio),0);
  const incomingTotal=scaledTotal(rolled);
  const precisionReduction=incomingTotal-scaledTotal(rows);
  let nonlethalIgnoredRaw=0;
  if(mixed){
   targetKind=drTargetKind(actor);
   if(!["creature","object"].includes(targetKind))return drFail("unknown-mixed-target");
   if(asNonlethal)return drFail("mixed-global-nonlethal-override");
   if(targetKind==="object"||immunity.has("nonlethal")){
    nonlethalIgnoredRaw=rows.filter(r=>r.tags.includes("nonlethal")).reduce((n,r)=>n+r.amount,0);
    rows=rows.filter(r=>!r.tags.includes("nonlethal"));
   }
   rows=rows.filter(r=>r.amount>0);
   if(vulnerability.has("nonlethal")&&rows.some(r=>r.tags.includes("nonlethal")))return drFail("non-energy-vulnerability");
  }else{
   const positive=rows.filter(r=>r.amount>0);
   const tagged=positive.some(r=>r.tags.includes("nonlethal"));
   if(tagged&&positive.some(r=>!r.tags.includes("nonlethal")))return drFail("mixed-nonlethal");
   asNonlethal=asNonlethal||tagged;
  }
  const hardness=Number(traits.hardness??0),object=targetKind==="object";
  if(!Number.isSafeInteger(hardness)||hardness<0)return drFail("invalid-hardness");
  if(hardness>0&&!["creature","object"].includes(targetKind))return drFail("unknown-hardness-target");
  if(object&&rows.some(r=>r.tags.includes("precision")&&r.amount>0))return drFail("object-precision-damage");
  if(object&&sourceKind==="weapon"&&!["melee","ranged"].includes(delivery)&&
     rows.some(r=>r.physical&&r.amount>0))return drFail("unknown-object-delivery");
  const immuneNonlethal=asNonlethal&&(object||immunity.has("nonlethal"));
  // Precision-immune rows have already been excluded. Other modifier
  // defenses and precision vulnerability still require adjudication.
  if(!immuneNonlethal&&rows.some(r=>r.amount>0&&r.tags.some(t=>t!=="nonlethal"&&(immunity.has(t)||vulnerability.has(t)))))
   return drFail("modifier-tag-defense");
  if(!immuneNonlethal&&asNonlethal&&vulnerability.has("nonlethal"))return drFail("non-energy-vulnerability");
  // Free types have no physical/energy category. Do not silently use
  // their unknown category to bypass a potentially applicable defense.
  const unclassified=rows.filter(r=>r.amount>0&&(r.free||r.type==="untyped")&&!r.types.every(t=>immunity.has(t)));
  if(!immuneNonlethal&&sourceKind!=="other"&&unclassified.some(r=>!drExMatches(ex.ignoreDamageReduction,r))&&
   drEntries(traits.dr).some(r=>r.amount>0))return drFail("untyped-with-damage-reduction");
  if(!immuneNonlethal&&unclassified.some(r=>r.free)){
   if(unclassified.some(r=>r.free&&!ex.ignoreResistance.includes(r.type))&&drEntries(traits.eres).some(r=>r.amount>0))
    return drFail("uncategorized-custom-resistance");
   if(hardness>0&&unclassified.some(r=>r.free&&!drExMatches(ex.ignoreHardness,r)))
    return drFail("uncategorized-custom-hardness");
  }
  const hasEnergy=rows.some(r=>r.energy);
  const energy=hasEnergy&&!immuneNonlethal?drEntries(traits.eres):[];
  if(energy.some(r=>r.types.length!==1||!drEnergy(r.types[0])))return drFail("complex-energy-resistance");
  // Preserve type groups per track, but share the resistance budget
  // for each energy type. Process every lethal group before nonlethal,
  // so a shared reduction cannot be spent on nonlethal first.
  const groups=new Map();
  const scales=new Map();
  if(objectMultipliers!==null){
   if(!object||!Array.isArray(objectMultipliers)||objectMultipliers.length>32)return drFail("invalid-object-multipliers");
   for(const entry of objectMultipliers){
    if(!Array.isArray(entry?.types)||!entry.types.length||entry.types.some(t=>!drTypeId(t))||
     new Set(entry.types).size!==entry.types.length||![0,0.5,1,2].includes(entry.multiplier))return drFail("invalid-object-multipliers");
    const key=JSON.stringify([...entry.types].sort());
    if(scales.has(key)||!rows.some(r=>JSON.stringify(r.types)===key&&r.amount>0))return drFail("invalid-object-multipliers");
    scales.set(key,entry.multiplier);
   }
  }
  for(const r of rows){
   const nonlethal=mixed&&r.tags.includes("nonlethal"),key=JSON.stringify([nonlethal,r.types]);
   // Object scaling and vulnerability rounding also stay on the
   // individual evaluated instance. Defense budgets remain shared.
   const incoming=drFloor(r.amount*ratio);
   const halve=object&&(r.energy||sourceKind==="weapon"&&delivery==="ranged"&&r.physical);
   const adjusted=drFloor(incoming*(scales.get(JSON.stringify(r.types))??(halve?0.5:1)));
   const vulnerableExtra=drFloor(adjusted*1.5)-adjusted;
   const group=groups.get(key);
   if(group){group.raw+=r.amount;group.incoming+=incoming;group.adjusted+=adjusted;group.vulnerableExtra+=vulnerableExtra;}
   else groups.set(key,{type:r.type,types:r.types,physical:r.physical,energy:r.energy,raw:r.amount,nonlethal,incoming,adjusted,vulnerableExtra});
  }
  const ordered=[...groups.values()].sort((a,b)=>Number(a.nonlethal)-Number(b.nonlethal));
  const result=[],energySpent=new Map();
  let rounded=0,objectRounded=0;
  for(const {type,types,physical,energy:isEnergy,raw,nonlethal,incoming,adjusted,vulnerableExtra} of ordered){
   rounded+=incoming;objectRounded+=adjusted;
   // An immunity to only one type of simultaneous physical damage
   // cannot negate the indivisible damage; every type must be immune.
   const immune=immuneNonlethal||types.every(t=>immunity.has(t));
   let amount=immune?0:adjusted,resistance=0,extra=0;
   if(!immune&&isEnergy){
    const spent=energySpent.get(type)??0;
    const budget=ex.ignoreResistance.includes(type)?0:Math.max(0,...energy.filter(r=>r.types[0]===type).map(r=>r.amount));
    resistance=Math.min(amount,Math.max(0,budget-spent));
    // No blanket ordering invented for combined vulnerability + resistance:
    // different PF1 effects explicitly define different orders.
    if(vulnerability.has(type)&&resistance>0&&amount>0)return drFail("combined-vulnerability-resistance");
    energySpent.set(type,spent+resistance);
    amount-=resistance;
    if(vulnerability.has(type)){extra=vulnerableExtra;amount+=extra;}
   }else if(!immune&&types.some(t=>vulnerability.has(t))&&incoming>0)return drFail("non-energy-vulnerability");
   result.push({type,types:[...types],physical,raw,incoming,objectAdjustment:incoming-adjusted,immune,resistance,vulnerabilityBonus:extra,damageReduction:0,hardnessReduction:0,final:amount,...(mixed?{nonlethal}: {})});
  }
  // Highest applicable weapon DR, once per hit. No DR on spell damage.
  let dr=0;
  const physical=result.filter(r=>r.physical&&r.final>0&&!drExMatches(ex.ignoreDamageReduction,r));
  if(physical.length&&sourceKind!=="other"){
   const reductions=drEntries(traits.dr).filter(r=>r.amount>0);
   if(reductions.length&&sourceKind!=="weapon")return drFail("unknown-physical-source");
   if(reductions.length){
    const physicalTotal=physical.reduce((sum,row)=>sum+row.final,0);
    const strengths=[];
    for(const row of physical){
     let strongest=0;
     const uncertain=[];
     for(const entry of reductions){
      const check=drEvaluateReduction(entry,{type:row.type,types:row.types,magic,material,alignment,epic});
      if(check.value===false)strongest=Math.max(strongest,entry.amount);
      else if(check.value===null)uncertain.push({amount:entry.amount,reason:check.reason});
     }
     // Bound against the whole physical hit: an unknown reduction could
     // otherwise change a shared one-per-hit allocation.
     const blocking=uncertain.find(entry=>Math.min(physicalTotal,entry.amount)>Math.min(physicalTotal,strongest));
     if(blocking)return drFail(blocking.reason);
     strengths.push(Math.min(physicalTotal,strongest));
    }
    // Distinct independently typed parts are supported when their
    // strongest effective DR is identical. A hybrid part always uses
    // its complete type set. Do not invent allocation across parts
    // with different bypass results.
    if(strengths.some(n=>n!==strengths[0]))return drFail("mixed-physical-damage");
    let remaining=strengths[0];
    for(const row of physical){
     const applied=Math.min(row.final,remaining);
     row.damageReduction=applied;row.final-=applied;remaining-=applied;dr+=applied;
    }
   }
  }
  // Hardness is a flat reduction per damage event, not per typed part.
  // Adamantine is a material property, never an enhancement substitute.
  // Only physical weapon damage can establish this bypass; energy riders
  // still face hardness. Ambiguous source is blocked only if consequential.
  let hardnessReduction=0;
  if(hardness>0){
   const eligible=result.filter(r=>r.final>0&&!drExMatches(ex.ignoreHardness,r));
   const physicalLeft=eligible.filter(r=>r.physical);
   const otherLeft=eligible.filter(r=>!r.physical);
   const physicalTotal=physicalLeft.reduce((n,r)=>n+r.final,0);
   const otherTotal=otherLeft.reduce((n,r)=>n+r.final,0);
   const adamantine=hardness<20&&sourceKind==="weapon"?drActualAdamantine(material):
     hardness<20&&sourceKind===null?null:false;
   if(adamantine===null&&physicalTotal){
    const changesTotal=Math.min(hardness,physicalTotal+otherTotal)>Math.min(hardness,otherTotal);
    // In a mixed hit an unknown bypass can also change the health-track
    // allocation even if the aggregate reduction is identical.
    const lethalPhysical=physicalLeft.filter(r=>!r.nonlethal).reduce((n,r)=>n+r.final,0);
    const lethalOther=otherLeft.filter(r=>!r.nonlethal).reduce((n,r)=>n+r.final,0);
    const changesTrack=mixed&&Math.min(hardness,lethalPhysical+lethalOther)>Math.min(hardness,lethalOther);
    if(changesTotal||changesTrack)return drFail("unknown-hardness-bypass");
   }
   // DR and energy resistance have already been applied. Do not guess
   // a special ordering if vulnerability and hardness coexist.
   if(eligible.some(r=>r.vulnerabilityBonus>0)&&physicalTotal+otherTotal>0&&
      (adamantine!==true||otherTotal>0))return drFail("combined-vulnerability-hardness");
   let remaining=hardness;
   for(const row of eligible){
    if(adamantine===true&&row.physical)continue;
    const applied=Math.min(row.final,remaining);
    row.final-=applied;row.hardnessReduction=applied;remaining-=applied;hardnessReduction+=applied;
   }
  }
  const resolved={supported:true,raw:rawTotal,ratio,incoming:incomingTotal,eligibleIncoming:rounded,
   precisionIgnoredRaw,precisionReduction,
   total:result.reduce((a,r)=>a+r.final,0),damageReduction:dr,hardness,hardnessReduction,
   targetKind,asNonlethal,rounding:"per-instance-floor",objectAdjusted:objectRounded,components:result,
   ...(!drExEmpty(ex)?{exceptions:ex}:{})};
  if(!mixed)return resolved;
  const channel=nonlethal=>{
   const components=result.filter(row=>row.nonlethal===nonlethal);
   const sum=field=>components.reduce((n,row)=>n+row[field],0);
   return {supported:true,asNonlethal:nonlethal,ratio,targetKind,raw:sum("raw"),incoming:sum("incoming"),
    total:sum("final"),damageReduction:sum("damageReduction"),hardnessReduction:sum("hardnessReduction"),components};
  };
  const lethal=channel(false),nonlethal=channel(true);
  return {...resolved,mixed:true,nonlethalIgnoredRaw,lethal:lethal.total,nonlethal:nonlethal.total,
   allocation:"lethal-first",channels:{lethal,nonlethal}};
 }catch(e){return drFail(String(e?.message??e))}
}
function drIsMixed(components){
 const rows=components.filter(r=>r.value>0);
 return rows.some(r=>drArray(r.types)?.includes("nonlethal"))&&
  rows.some(r=>!drArray(r.types)?.includes("nonlethal"));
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
 const criticalExtrasReview=Object.hasOwn(data,"criticalExtrasReview")?data.criticalExtrasReview:null;
 if(!drTri(criticalExtrasReview)||![null,"melee","ranged","other"].includes(delivery))return null;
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
  sourceKind,magic,epic,delivery,material:mat,alignment:align,criticalExtrasReview};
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
  criticalExtrasReview:drCriticalExtrasReview(action),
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
  material:p.material,alignment:p.alignment,criticalExtrasReview:snapshot.criticalExtrasReview}};
}
// Authoritative exceptions are stored in a GM-writable world setting,
// never in player-owned ChatMessage flags. The binding includes exact
// native evaluated rolls and normalized source snapshot, not mutable
// Item data, a name, or the user's last attack.
function drExceptionBinding({actor,message,index}={}){
 if(actor?.documentName!=="Actor"||!drShortId(actor.uuid)||!drShortId(message?.id)||
    message.uuid!=="ChatMessage."+message.id||game.messages?.get?.(message.id)!==message||
    message.isContentVisible===false||!Number.isSafeInteger(index)||index<0)
  throw Error("invalid-defense-exception-binding");
 const verified=drSnapshotForCard({message,attackIndex:index});
 if(verified.state!=="captured")throw Error("damage-source-snapshot-"+verified.state);
 const snapshot=drNormalizeSnapshot(message.getFlag?.(DR_NS,DR_SOURCE_FLAG)??message.flags?.[DR_NS]?.[DR_SOURCE_FLAG]);
 const attack=message.systemRolls?.attacks?.[index];
 if(!Array.isArray(attack?.damage)||!attack.damage.length||!Array.isArray(attack.critDamage)||
    attack.damage.length+attack.critDamage.length>500)throw Error("missing-native-card-rolls");
 const rolls=parts=>parts.map(roll=>{
  const types=drArray(roll?.damageType?.types),value=roll?.total;
  if(!Number.isSafeInteger(value)||value<0||!types||!types.every(t=>typeof t==="string"))
   throw Error("native-card-instance-mismatch");
  return {value,types:[...new Set(types)].sort()};
 });
 const normal=rolls(attack.damage),critical=rolls(attack.critDamage);
 return {messageUuid:message.uuid,index,actorUuid:actor.uuid,source:snapshot.source,
  damageIds:[...new Set([...normal,...critical].flatMap(row=>row.types))].sort(),
  fingerprint:JSON.stringify({snapshot,normal,critical})};
}
function drExceptionEntries(){
 const data=game.settings.get(DR_NS,DR_EXCEPTION_SETTING);
 if(!data||data.schema!==1||!Array.isArray(data.entries)||data.entries.length>DR_EXCEPTION_LIMIT)
  throw Error("invalid-defense-exception-registry");
 return data.entries;
}
function drExceptionKey(entry,actor,message,index){
 return entry?.actorUuid===actor?.uuid&&entry?.messageUuid===message?.uuid&&entry?.index===index;
}
function drCardExceptions(actor,options){
 const entries=drExceptionEntries().filter(entry=>drExceptionKey(entry,actor,options.message,options.attackIndex));
 if(!entries.length)return drNormalizeExceptions();
 if(entries.length!==1)throw Error("invalid-defense-exception-registry");
 const bound=drExceptionBinding({actor,message:options.message,index:options.attackIndex});
 const entry=entries[0];
 if(entry.fingerprint!==bound.fingerprint||JSON.stringify(entry.source)!==JSON.stringify(bound.source))
  throw Error("stale-defense-exception-binding");
 return drNormalizeExceptions(entry.exceptions,bound.damageIds);
}
async function drSetExceptions({actor,message,index,exceptions}={}){
 if(!drAvailable())return drFail("defense-exception-engine-disabled");
 if(!drLeader())return drFail("defense-exception-gm-required");
 if(DR_EXCEPTION_WRITING)return drFail("defense-exception-write-busy");
 DR_EXCEPTION_WRITING=true;
 try{
  const bound=drExceptionBinding({actor,message,index});
  const normalized=drNormalizeExceptions(exceptions,bound.damageIds);
  const entries=drExceptionEntries().filter(entry=>!drExceptionKey(entry,actor,message,index));
  if(!drExEmpty(normalized)){
   if(entries.length>=DR_EXCEPTION_LIMIT)return drFail("defense-exception-registry-full");
   entries.push({...bound,exceptions:normalized});
  }
  await game.settings.set(DR_NS,DR_EXCEPTION_SETTING,{schema:1,entries});
  const stored=drExceptionEntries().filter(entry=>drExceptionKey(entry,actor,message,index));
  if(drExEmpty(normalized)?stored.length!==0:
     stored.length!==1||stored[0].fingerprint!==bound.fingerprint||
     JSON.stringify(drNormalizeExceptions(stored[0].exceptions,bound.damageIds))!==JSON.stringify(normalized))
   return drFail("defense-exception-write-unconfirmed");
  return {supported:true,actorUuid:actor.uuid,messageUuid:message.uuid,index,exceptions:normalized};
 }catch(error){return drFail(String(error?.message??error));}
 finally{DR_EXCEPTION_WRITING=false;}
}
async function drClearExceptions({actorUuid,messageUuid,index}={}){
 // Can clear stale/deleted card bindings without reconstructing the
 // card. At least one exact scope is mandatory; no wildcard clear.
 if(!drLeader())return drFail("defense-exception-gm-required");
 if(DR_EXCEPTION_WRITING)return drFail("defense-exception-write-busy");
 if((actorUuid!=null&&!drShortId(actorUuid))||(messageUuid!=null&&(!drShortId(messageUuid)||!messageUuid.startsWith("ChatMessage.")))||
    (index!=null&&(!Number.isSafeInteger(index)||index<0))||(!actorUuid&&!messageUuid))
  return drFail("invalid-defense-exception-binding");
 DR_EXCEPTION_WRITING=true;
 try{
  const previous=drExceptionEntries();
  const matches=e=>(actorUuid==null||e.actorUuid===actorUuid)&&(messageUuid==null||e.messageUuid===messageUuid)&&(index==null||e.index===index);
  const entries=previous.filter(e=>!matches(e));
  if(entries.length!==previous.length)await game.settings.set(DR_NS,DR_EXCEPTION_SETTING,{schema:1,entries});
  if(drExceptionEntries().some(matches))return drFail("defense-exception-write-unconfirmed");
  return {supported:true,removed:previous.length-entries.length};
 }catch(error){return drFail(String(error?.message??error));}
 finally{DR_EXCEPTION_WRITING=false;}
}
function drListExceptions(){
 if(!game.user?.isGM)return drFail("defense-exception-gm-required");
 try{return {supported:true,entries:drExceptionEntries().map(({fingerprint,...entry})=>JSON.parse(JSON.stringify(entry)))};}
 catch(error){return drFail(String(error?.message??error));}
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
 "mixed-physical-damage":["composantes physiques distinctes avec RD différentes","distinct physical components with different effective DR"],
 "native-card-total-mismatch":["total de carte incohérent","inconsistent card total"],
 "invalid-native-total":["montant de dégâts invalide","invalid damage amount"],
 "missing-native-card-context":["contexte de carte absent","missing card context"],
 "missing-native-card-rolls":["jets de la carte introuvables","missing card rolls"],
 "native-card-attack-mismatch":["attaque de la carte incohérente","inconsistent attack index"],
 "native-card-instance-mismatch":["composantes de dégâts incohérentes","inconsistent damage components"],
 "modifier-tag-defense":["immunité ou vulnérabilité à un modificateur de dégâts","damage modifier immunity or vulnerability"],
 "native-damage-registry-unavailable":["registre natif des dégâts indisponible","native damage registry unavailable"],
 "invalid-native-damage-type":["type natif invalide","invalid native damage type"],
 "positive-negative-damage-review":["polarité positive/négative à arbitrer","positive/negative energy requires review"],
 "uncategorized-custom-resistance":["type libre sans catégorie face à une résistance","uncategorized free type with resistance"],
 "uncategorized-custom-hardness":["type libre sans catégorie face à la solidité","uncategorized free type with hardness"],
 "ambiguous-damage-type-bypass":["identifiant de type ambigu avec un contournement de RD","damage type ID collides with a DR bypass"],
 "invalid-defense-exceptions":["exception de défense invalide","invalid defense exception"],
 "invalid-defense-exception-binding":["liaison carte/cible invalide","invalid card/target binding"],
 "stale-defense-exception-binding":["carte modifiée depuis la définition de l'exception","card changed after the exception was defined"],
 "invalid-defense-exception-registry":["registre des exceptions invalide","invalid defense exception registry"],
 "mixed-nonlethal":["dégâts létaux et non létaux : application séparée requise","mixed lethal and nonlethal damage requires separate application"],
 "mixed-global-nonlethal-override":["conversion globale non létale à arbitrer","global nonlethal override requires adjudication"],
 "mixed-gm-confirmation-required":["confirmation du MJ nécessaire","GM confirmation required"],
 "mixed-select-one-target":["sélectionne un seul token cible","select exactly one target token"],
 "mixed-confirmation-unavailable":["dialogue de confirmation indisponible","confirmation dialog unavailable"],
 "mixed-plan-changed":["les défenses ou les dégâts ont changé","defenses or damage have changed"],
 "mixed-application-busy":["application déjà en cours pour cette cible","application already in progress for this target"],
 "mixed-native-application-unconfirmed":["application native non confirmée ; une partie des dégâts peut déjà être appliquée","native application unconfirmed; some damage may already have been applied"],
 "critical-extras-require-review":["dégâts exclusivement critiques ou provenance du supplément critique à arbitrer","critical-only damage or unverified critical extras require adjudication"],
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
function drCardPlan(actor,options,{abilityHpOnly=false}={}){
 let components;
 try{components=drCardComponents(options)}
 catch(error){return drFail(String(error?.message??error))}
 const raw=components.reduce((a,r)=>a+r.value,0);
 if(!Number.isSafeInteger(raw)||raw<0)return drFail("invalid-native-total");
 const ratio=Number(options.element.dataset.ratio);
 const buttonValue=Number(options.element.dataset.value);
 if((ratio!==0.5&&ratio!==1)||!Number.isSafeInteger(buttonValue)||
    buttonValue!==options.value||Math.floor(raw*ratio)!==options.value)
  return drFail("native-card-total-mismatch");
 let originalMixed=drIsMixed(components);
 const saved=drSnapshotForCard(options);
 // Older cards can still use ordinary physical DR and energy defenses.
 // Never infer historical weapon magic/material/alignment from today's item.
 // A malformed or mismatched snapshot also cannot certify source kind.
 const profile=saved.profile??{sourceKind:saved.state==="missing"?drSourceKind(options):null,
  magic:null,material:null,alignment:null};
 const targetKind=drTargetKind(actor);
 let exceptions;
 try{exceptions=drCardExceptions(actor,options);}
 catch(error){return drFail(String(error?.message??error));}
 // Validate the full native critical button and its rolls first.
 // Objects retain their existing policy. Explicit creature immunity
 // removes only the critical column's extra damage, without modifying
 // the roll, critical confirmation, or native critical multiplier.
 const criticalImmune=targetKind==="object"||drCriticalImmune(actor)&&!exceptions.ignoreCriticalImmunity;
 let criticalIgnored=0;
 if(criticalImmune&&options.isCritical===true){
  if(targetKind!=="object"&&(saved.state!=="captured"||profile.criticalExtrasReview!==false))
   return drFail("critical-extras-require-review");
  const count=options.message.systemRolls.attacks[options.attackIndex].damage.length;
  criticalIgnored=components.slice(count).reduce((n,r)=>n+r.value,0);
  components=components.slice(0,count);
 }
 if(abilityHpOnly){
  if(!drAbilityCard(options.message,options.attackIndex))return drFail("missing-ability-components");
  for(const row of components.filter(drAbilityPart)){
   const types=[...new Set(row.types)],def=drAbilityType(types[0]);
   if(types.length!==1||def?.kind!=="damage"||def.operation!=="inflict")return drFail("mixed-ability-damage-component");
  }
  components=components.filter(r=>!drAbilityPart(r));
  if(!components.length)return drFail("missing-hp-components");
  originalMixed=drIsMixed(components);
 }
 // A verified exception can mention a free type present only in the
 // critical column. Its absence on the chosen button is not an error.
 // Scope is already authenticated against the complete attack.
 try{
  const chosen=new Set(components.flatMap(row=>drArray(row.types)??[]));
  for(const key of ["ignoreImmunity","ignoreVulnerability","ignoreDamageReduction","ignoreHardness"])
   if(Array.isArray(exceptions[key]))exceptions[key]=exceptions[key].filter(id=>chosen.has(id)||!!drType(id));
 }catch(error){return drFail(String(error?.message??error));}
 const result=originalMixed?drMixedPreview({actor,components,ratio,...profile,exceptions,asNonlethal:options.asNonlethal===true}):
  drPreview({actor,components,ratio,...profile,targetKind,exceptions,asNonlethal:options.asNonlethal===true});
 result.sourceSnapshot=saved.state;
 result.criticalIgnored=criticalIgnored;
 result.criticalImmune=criticalImmune;
 if(!result.supported){
  if(saved.state!=="captured"&&["unknown-magic-bypass","unknown-material-bypass","unknown-alignment-bypass","unknown-epic-bypass","unknown-physical-source","unknown-hardness-bypass","unknown-object-delivery"].includes(result.reason))
   result.reason="damage-source-snapshot-"+saved.state;
  return result;
 }
 return result;
}
function drOnApply(actor,options){
 if(drGuardAbility(actor,options))return false;
 if(!drAvailable()||!options||DR_SEEN.has(options))return;
 // Native dialog, explicit reductions, healing and direct health changes
 // stay native. The mixed card path below uses direct native child calls.
 if(options.dialog===true||options._pf1AutomateDamageDialog||options.value<=0||
    options.asWounds===true||options.reduction!==0||options.ratio!==1||
    options.interactive!==true||!options.message||!Array.isArray(options.instances)||!options.instances.length)return;
 if(game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules?.useWoundsAndVigor)return;
 DR_SEEN.add(options);
 const result=drCardPlan(actor,options);
 if(!result.supported)return drBlock(actor,options,result);
 if(result.mixed&&result.lethal>0&&result.nonlethal>0)
  return drBlock(actor,options,drFail("mixed-nonlethal"));
 drRemember(actor,result);
 options.value=result.total;options.ratio=1;options.reduction=0;
 if(result.mixed)options.asNonlethal=result.nonlethal>0;
 else if(result.asNonlethal)options.asNonlethal=true;
 options.pf1aeDamageResolution=result;
}
// A mixed hit cannot be committed atomically via PF1's single-track
// native applyDamage method. A verified card and explicit GM choice
// authorize two sequential native calls, never direct HP field writes.
const DR_MIXED_BUSY=new Set(),DR_MIXED_BUTTONS=new WeakSet();
function drMixedCardPlan(args){return drPreviewCard(args,true);}
function drPreviewCard({actor,message,index,critical=false,ratio=1,abilityHpOnly=false}={},requireMixed=false){
 if(!drAvailable())return drFail("mixed-engine-disabled");
 if(actor?.documentName!=="Actor"||!actor.uuid||(requireMixed&&typeof actor.applyDamage!=="function")||
    !Number.isSafeInteger(index)||index<0||typeof critical!=="boolean"||
    ![1,0.5].includes(ratio)||typeof message?.id!=="string"||
    message.uuid!=="ChatMessage."+message.id||message.isContentVisible===false||
    game.messages?.get?.(message.id)!==message)return drFail("invalid-mixed-card");
 if(game.settings.get("pf1","healthConfig")?.getActorConfig?.(actor)?.rules?.useWoundsAndVigor)
  return drFail("unsupported-mixed-health-rules");
 const attack=message.systemRolls?.attacks?.[index];
 if(!Array.isArray(attack?.damage)||!attack.damage.length||
    critical&&(!Array.isArray(attack.critDamage)||!attack.critDamage.length))return drFail("missing-native-card-rolls");
 const rolls=[...attack.damage,...(critical?attack.critDamage:[])];
 const rows=rolls.map(x=>({value:x?.total,types:drArray(x?.damageType?.types)}));
 if(requireMixed&&!drIsMixed(rows))return drFail("not-mixed-card");
 const raw=rows.reduce((n,x)=>n+x.value,0);
 if(!Number.isSafeInteger(raw)||raw<0)return drFail("invalid-native-total");
 const value=drFloor(raw*ratio);
 const options={message,attackIndex:index,reference:message.uuid,isCritical:critical,
  instances:rolls.map(x=>x.damageType),value,
  element:{dataset:{action:"applyDamage",type:critical?"critical":"normal",ratio:String(ratio),value:String(value)}}};
 const result=drCardPlan(actor,options,{abilityHpOnly:abilityHpOnly===true});
 if(result.supported&&result.sourceSnapshot!=="captured")return drFail("damage-source-snapshot-"+result.sourceSnapshot);
 return result;
}
async function drApplyMixedCard(args={}){
 const {actor,adjudicated}=args;
 if(game.user?.isGM!==true||adjudicated!==true)return drFail("mixed-gm-confirmation-required");
 if(args.abilityHpOnly===true&&(!drLeader()||game.modules.get(DR_NS)?.api?.equippedObjects?.hasTarget?.()===true||String(actor?.system?.traits?.regen??"").trim()))return drFail("ability-hp-requires-review");
 if(!actor?.uuid||DR_MIXED_BUSY.has(actor.uuid))return drFail("mixed-application-busy");
 const plan=args.abilityHpOnly===true?drPreviewCard(args):drMixedCardPlan(args);
 if(!plan.supported)return plan;
 DR_MIXED_BUSY.add(actor.uuid);
 const applied=[];
 try{
  // Lethal first is an explicit application policy, not a claim that
  // PF1 defines a mandatory allocation order for mixed hits.
  const channels=plan.mixed?[[false,plan.lethal],[true,plan.nonlethal]]:[[plan.asNonlethal===true,plan.total]];
  for(const [asNonlethal,value] of channels){
   if(!value)continue;
   const channel=asNonlethal?"nonlethal":"lethal";
   // No card provenance is attached to either child: do not advertise
   // two verified hits to the native attack outcome bridge.
   try{
    const updated=await actor.applyDamage(value,{asNonlethal,interactive:false,ratio:1,reduction:0});
    if(!updated||updated.uuid!==actor.uuid)throw Error("native application unconfirmed");
    applied.push({channel,value});
   }catch(error){
    const failure={...drFail("mixed-native-application-unconfirmed"),applied,uncertainChannel:channel};
    drRemember(actor,failure);return failure;
   }
  }
  const result={...plan,applied,applicationOrder:"lethal-first"};
  drRemember(actor,result);return result;
 }finally{DR_MIXED_BUSY.delete(actor.uuid);}
}
function drMixedButtonArgs(message,button,requireMixed=true){
 const data=button?.dataset;
 if(data?.action!=="applyDamage"||!["normal","critical","",undefined].includes(data.type))return null;
 const attacks=message?.systemRolls?.attacks;
 const rawIndex=button.closest?.("[data-index]")?.dataset?.index;
 const index=rawIndex==null&&attacks?.length===1?0:
  typeof rawIndex==="string"&&/^\d+$/.test(rawIndex)?Number(rawIndex):-1;
 const critical=data.type==="critical",ratio=Number(data.ratio),attack=attacks?.[index];
 if(![0.5,1].includes(ratio)||!Number.isSafeInteger(index)||index<0||
    !Array.isArray(attack?.damage)||!attack.damage.length||
    critical&&(!Array.isArray(attack.critDamage)||!attack.critDamage.length))return null;
 const rows=[...attack.damage,...(critical?attack.critDamage:[])].map(x=>({value:x?.total,types:drArray(x?.damageType?.types)}));
 if(requireMixed&&!drIsMixed(rows))return null;
 const raw=rows.reduce((n,x)=>n+x.value,0);
 if(!Number.isSafeInteger(raw)||raw<0||Number(data.value)!==drFloor(raw*ratio))return null;
 return {message,index,critical,ratio};
}
function drMixedWarn(reason){
 const [fr,en]=DR_REASONS[reason]??[reason,reason];
 globalThis.ui?.notifications?.warn?.(drText("PF1AE : "+fr+". Vérifie les dégâts avant toute nouvelle application.",
  "PF1AE: "+en+". Check damage before applying again."));
}
function drRenderMixedCard(message,html){
 const root=html?.querySelectorAll?html:html?.[0];
 if(!root?.querySelectorAll)return;
 for(const button of root.querySelectorAll('[data-action="applyDamage"]')){
  if(DR_MIXED_BUTTONS.has(button))continue;
  DR_MIXED_BUTTONS.add(button);
  button.addEventListener("click",async event=>{
   const i=button.closest?.("[data-index]")?.dataset?.index;
   if(drAbilityCard(message,i!=null&&/^\d+$/.test(i)?Number(i):undefined)){
    event.preventDefault();event.stopImmediatePropagation();
    return drMixedWarn("ability-damage-separate-application");
   }
   // Object targeting owns the card click before creature/mixed/regeneration routing.
   const objects=game.modules.get(DR_NS)?.api?.equippedObjects;
   if(objects?.hasTarget?.()===true){
    if(event.button!=null&&event.button!==0)return;
    event.preventDefault();event.stopImmediatePropagation();
    try{await objects.routeCard({message,args:drMixedButtonArgs(message,button,false),button,event});}
    catch(error){drMixedWarn(error?.message??"object-application-unconfirmed");}
    return;
   }
   if(!drAvailable()||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||
      (event.button!=null&&event.button!==0))return;
   const args=drMixedButtonArgs(message,button,false);if(!args)return;
   const mixed=!!drMixedButtonArgs(message,button);
   const tokens=globalThis.canvas?.tokens?.controlled??[];
   const healing=game.modules.get(DR_NS)?.api?.periodicHealing;
   const actor=tokens.length===1?tokens[0].actor:null;
   const regeneration=game.user?.isGM===true&&actor&&healing?.handlesDamage?.(actor)===true;
   if(!mixed&&!regeneration)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(game.user?.isGM!==true)return drMixedWarn("mixed-gm-confirmation-required");
   if(!actor)return drMixedWarn("mixed-select-one-target");
   const plan=regeneration?drPreviewCard({...args,actor}):drMixedCardPlan({...args,actor});
   if(!plan.supported)return drMixedWarn(plan.reason);
   const dialog=globalThis.foundry?.applications?.api?.DialogV2;
   if(typeof dialog?.confirm!=="function")return drMixedWarn("mixed-confirmation-unavailable");
   const escape=x=>String(x).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
   if(button.disabled)return;
   button.disabled=true;
   try{
    const lethal=plan.mixed?plan.lethal:plan.asNonlethal?0:plan.total;
    const nonlethal=plan.mixed?plan.nonlethal:plan.asNonlethal?plan.total:0;
    const ok=await dialog.confirm({window:{title:regeneration?drText("Dégâts et régénération","Damage and regeneration"):drText("Dégâts mixtes","Mixed damage")},
     content:"<p>"+escape(actor.name??actor.uuid)+" — "+lethal+" "+drText("létaux","lethal")+" + "+nonlethal+" "+drText("non létaux","nonlethal")+".</p><p>"+(regeneration?drText("Vérification des dégâts réellement subis et de la neutralisation.","Verify actual damage and regeneration suppression."):drText("Deux applications natives successives, létaux en premier.","Two sequential native applications, lethal first."))+"</p>",rejectClose:false});
    if(ok!==true)return;
    const refreshed=regeneration?drPreviewCard({...args,actor}):drMixedCardPlan({...args,actor});
    if(!refreshed.supported||JSON.stringify(refreshed)!==JSON.stringify(plan))
     return drMixedWarn("mixed-plan-changed");
    const result=regeneration?await healing.applyDamageCard({...args,actor,adjudicated:true}):await drApplyMixedCard({...args,actor,adjudicated:true});
    if(!result.supported)drMixedWarn(result.reason);
   }catch(error){drMixedWarn("mixed-native-application-unconfirmed");}
   finally{button.disabled=false;}
  },true);
 }
}
// Read-only item/object/sunder calculation. Caller supplies confirmed
// hardness and current/max HP; no Item update or combat maneuver is rolled.
function drPreviewObject({hardness,hp,maxHp,components,ratio=1,sourceKind=null,delivery=null,material=null,
 asNonlethal=false,objectMultipliers=null}={}){
 if(!Number.isSafeInteger(hardness)||hardness<0||!Number.isSafeInteger(hp)||hp<0||
    !Number.isSafeInteger(maxHp)||maxHp<=0||hp>maxHp)return drFail("invalid-object-health");
 const actor={system:{traits:{hardness}}};
 const result=drPreview({actor,components,ratio,sourceKind,delivery,material,asNonlethal,targetKind:"object",objectMultipliers});
 if(!result.supported)return result;
 const remaining=Math.max(0,hp-result.total);
 return {...result,objectHealth:{before:hp,max:maxHp,remaining,
  destroyed:remaining===0,broken:remaining>0&&remaining*2<=maxHp,excess:Math.max(0,result.total-hp)}};
}
// Inventory object card preview is intentionally independent of wearer
// traits, critical immunity flags, and creature-scoped exceptions.
function drPreviewObjectCard({message,index,critical=false,ratio=1,hardness,hp,maxHp,objectMultipliers=null}={}){
 if(!drAvailable()||!drLeader())return drFail("object-gm-required");
 if(typeof message?.id!=="string"||message.uuid!=="ChatMessage."+message.id||
  game.messages?.get?.(message.id)!==message||message.isContentVisible===false||
  !Number.isSafeInteger(index)||index<0||typeof critical!=="boolean"||![1,0.5].includes(ratio))
  return drFail("invalid-object-card");
 const saved=drSnapshotForCard({message,attackIndex:index});
 if(saved.state!=="captured")return drFail("damage-source-snapshot-"+saved.state);
 const a=message.systemRolls?.attacks?.[index];
 if(!Array.isArray(a?.damage)||!a.damage.length||!Array.isArray(a.critDamage)||
   a.damage.length+a.critDamage.length>500||critical&&!a.critDamage.length)
  return drFail("missing-native-card-rolls");
 const read=rolls=>rolls.map(x=>({value:x?.total,types:drArray(x?.damageType?.types)}));
 let rolled,normal;
 try{normal=drComponents(read(a.damage));rolled=drComponents(read([...a.damage,...(critical?a.critDamage:[])]));}
 catch(e){return drFail(e.message);}
 if(critical&&saved.profile.criticalExtrasReview!==false)return drFail("critical-extras-require-review");
 const eligible=normal.filter(r=>!r.tags.includes("precision")&&!r.tags.includes("nonlethal"));
 const ignored=rolled.reduce((n,r)=>n+drFloor(r.amount*ratio),0)-eligible.reduce((n,r)=>n+drFloor(r.amount*ratio),0);
 // A zero-only component preserves the standard object preview even when
 // all precision/nonlethal rows were discarded. No extra damage invented.
 const components=eligible.length?eligible.map(r=>({value:r.amount,types:[...r.types,...r.tags]})):[{value:0,types:["bludgeoning"]}];
 const result=drPreviewObject({hardness,hp,maxHp,components,ratio,...saved.profile,objectMultipliers});
 return result.supported?{...result,objectIgnored:ignored,criticalIgnored:critical,sourceSnapshot:saved.state,
  source:drNormalizeSnapshot(message.getFlag?.(DR_NS,DR_SOURCE_FLAG)??message.flags?.[DR_NS]?.[DR_SOURCE_FLAG]).source,
  card:{messageId:message.id,index,critical,ratio}}:result;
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
 const apnAvailable=()=>drAvailable()&&drLeader()&&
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
  if(!drLeader()||!apnTarget(actor)||typeof actor.update!=="function"||!apnId(id))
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
  if(!drLeader()||!apnTarget(actor)||!AB_KEYS.has(ability)||!abInt(baseline)||confirmed!==true)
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

 // Elect one active GM for the duration/threshold services.
 function drLeader(){
  if(game.user?.isGM!==true)return false;
  const users=drArray(game.users);
  if(!users)return false;
  return users.filter(u=>u?.isGM&&u.active&&typeof u.id==="string")
   .sort((a,b)=>a.id.localeCompare(b.id))[0]?.id===game.user.id;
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
  if(!abtEnabled()||!drLeader()||!abtActor(actor))return drFail("ability-thresholds-unavailable");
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
  if(!abtEnabled()||!drLeader()||!abtActor(actor))return drFail("ability-thresholds-unavailable");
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
  if(abtEnabled()&&drLeader()&&abtActor(actor))void abtReconcile(actor).then(result=>{
   if(result.supported===false&&result.reason!=="ability-threshold-update-busy")
    console.warn("[PF1AE][Ability thresholds]",actor.uuid,result);
  });
 }
 function abtScan(){
  if(!abtEnabled()||!drLeader())return;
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
 game.settings.register(DR_NS,ABT_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:false,requiresReload:true,
  name:"PF1AE.Settings.AutomaticAbilityThresholds.Name",hint:"PF1AE.Settings.AutomaticAbilityThresholds.Hint"});
 Hooks.on("renderApplicationV2",(app,html)=>{
  drRenderSelector(app,html);
  const cls=globalThis.foundry?.applications?.sheets?.ActorSheetV2;
  if(typeof cls==="function"&&app instanceof cls)drRenderCriticalSheet(app,html);
 });
 Hooks.on("renderActorSheet",drRenderCriticalSheet);
 Hooks.on("renderDamageTypeSelector",drRenderSelector);
 game.settings.register(DR_NS,DR_SETTING,{scope:"world",config:true,restricted:true,type:Boolean,default:false,
  name:"PF1AE.Settings.AutomaticDamageDefenses.Name",hint:"PF1AE.Settings.AutomaticDamageDefenses.Hint"});
 Hooks.on("pf1CreateActionUse",use=>{
  if(game.release?.generation===13&&game.system?.id==="pf1"&&game.system?.version==="11.11"&&
     game.modules.get(DR_NS)?.active&&game.settings.get(DR_NS,"genericEnabled")===true)drWrapProjectile(use);
 });
 Hooks.on("pf1PreDisplayActionUse",drCapture);
 game.settings.register(DR_NS,DR_EXCEPTION_SETTING,{scope:"world",config:false,restricted:true,type:Object,default:{schema:1,entries:[]}});
 Hooks.on("pf1ApplyDamage",drOnApply);
 Hooks.on("renderChatMessageHTML",drRenderMixedCard);
 Hooks.on("renderChatMessage",drRenderMixedCard);
});
Hooks.once("ready",()=>{
 const mod=game.modules.get(DR_NS);if(!mod)return;mod.api??={};
 mod.api.abilityDamage=Object.freeze({isAvailable:drAvailable,preview:abPreview,apply:abApply});
 mod.api.abilityThresholds=Object.freeze({isAvailable:()=>abtEnabled()&&drLeader(),
  preview:abtPreview,reconcile:abtReconcile,_protectedStatus:abtProtected,
  lastDiagnostic:actor=>ABT_LAST.get(typeof actor==="string"?actor:actor?.uuid)??null});
 Hooks.on("updateActor",(actor,change)=>{
  if(change?.system?.abilities||Object.keys(change??{}).some(k=>k.startsWith("system.abilities.")))abtSchedule(actor);
  if(change?.flags?.[DR_NS]&&Object.hasOwn(change.flags[DR_NS],DR_CRIT_IMMUNITY)||
     Object.hasOwn(change??{},"flags."+DR_NS+"."+DR_CRIT_IMMUNITY))
   drRefreshCriticalSheet(actor);
 });
 for(const event of ["createItem","updateItem","deleteItem"])Hooks.on(event,item=>abtSchedule(item?.actor??item?.parent));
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
 mod.api.damageResolution=Object.freeze({
  isAvailable:drAvailable,preview:drPreview,previewObject:drPreviewObject,previewObjectCard:drPreviewObjectCard,
  previewMixed:drMixedPreview,previewCard:args=>drPreviewCard(args),previewMixedCard:drMixedCardPlan,applyMixedCard:drApplyMixedCard,
  cardButtonArgs:(message,element)=>drMixedButtonArgs(message,element,false),
  hasAbilityCard:drAbilityCard,abilityType:drAbilityType,
  setExceptions:drSetExceptions,clearExceptions:drClearExceptions,listExceptions:drListExceptions,
  criticalImmunity:drCriticalImmune,setCriticalImmunity:drSetCriticalImmunity,
  criticalImmunitySheetDiagnostic:()=>DR_CRIT_SHEET_LAST?{...DR_CRIT_SHEET_LAST}:null,
  sourceSnapshot:message=>drNormalizeSnapshot(message?.getFlag?.(DR_NS,DR_SOURCE_FLAG)??message?.flags?.[DR_NS]?.[DR_SOURCE_FLAG]),
  lastDiagnostic:actor=>DR_LAST.get(typeof actor==="string"?actor:actor?.uuid)??null
 });
 if(game.settings.get(DR_NS,DR_SETTING)&&game.modules.get(DR_AD)?.active)
  globalThis.ui?.notifications?.warn?.(drText("PF1AE : moteur de dégâts suspendu car Automate Damage est actif.","PF1AE: damage engine suspended because Automate Damage is active."));
});
