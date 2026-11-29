'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',mod={active:true,api:{}},rb={active:false},hooks=new Map(),settings=new Map([['genericEnabled',true]]);
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},i18n:{lang:'fr'},user:{isGM:true},modules:new Map([[ns,mod],['ckl-roll-bonuses',rb]]),settings:{register(_n,k,o){settings.set(k,o.default)},get(_n,k){return settings.get(k)}}};
const ctx={game,console,Hooks:{once:(n,fn)=>hooks.set(n,fn),on:(n,fn)=>hooks.set(n,fn)}};
const materials=new Map([
 ['steel',{basic:true,name:'Acier'}],['wood',{basic:true,name:'Bois'}],['bronze',{basic:true,name:'Bronze'}],
 ['cloth',{basic:true,name:'Tissu'}],['glass',{basic:true,name:'Verre'}],
 ['silver',{basic:false,name:'Argent'}],['alchemicalSilver',{basic:false,name:'Argent alchimique',addon:true}],['adamantine',{basic:false,name:'Adamantium'}],
 ['coldIron',{basic:false,name:'Fer froid'}],['mithral',{basic:false,name:'Mithral'}],
 ['fireForgedSteel',{basic:false,name:'Acier du Bûcher'}],
 ['darkwood',{basic:false,name:'Bois sombre'}],
 ['magic',{basic:false,intrinsic:true,name:'Magique'}],['epic',{basic:false,intrinsic:true,name:'Épique'}],
 ['armorOnly',{basic:false,name:'Armure seulement',allowed:{lightBlade:false,oneHandBlade:false,twoHandBlade:false,rangedWeapon:false}}]
]);
materials.getLabels=()=>Object.fromEntries([...materials].map(([id,e])=>[id,e.name]));
ctx.pf1={registry:{materials}};
ctx.globalThis=ctx;vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/ammunition-properties.js'),'utf8'),ctx);
hooks.get('init')();hooks.get('ready')();
const api=mod.api.ammunition,actor={uuid:'Actor.a'};
const ammo=(enh=0,mw=false)=>({id:'m',uuid:'Actor.a.Item.m',actor,type:'ammo',isOwner:true,system:{subType:'arrow',masterwork:mw,flags:{dictionary:{Enhancement:String(enh)},boolean:[]}},flags:{},getFlag(n,k){if(!game.modules.get(n)?.active)throw Error('Flag scope "'+n+'" is not valid or not currently active');return this.flags[n]?.[k]},async setFlag(n,k,v){(this.flags[n]??={})[k]=v},async update(data){for(const [k,v] of Object.entries(data)){if(k==='system.masterwork')this.system.masterwork=v;else if(k==='flags.'+ns+'.ammunitionProperties')(this.flags[ns]??={}).ammunitionProperties=v;else throw Error('unexpected update '+k);}return this;}});
const native={"attack.normal":["2[native]"],"damage.normal":[["1d6",["piercing"],false]]};
function use(launcher,projectile,masterwork=false){
 const entry={hasAmmo:true,ammo:{id:projectile.id,document:projectile}};
 const item={type:'weapon',actor,system:{enh:launcher,masterwork}};
 return {actor,item,action:{actionType:'rwak',enhancementBonus:launcher,ammo:{type:'arrow'},damage:{parts:[{types:new Set(['piercing'])}]}},shared:{attacks:[entry]},_getConditionalParts(){return native}};
}
const run=(launcher,projectile,masterwork=false)=>{
 const u=use(launcher,projectile,masterwork);hooks.get('pf1CreateActionUse')(u);
 return u._getConditionalParts(u.shared.attacks[0],{index:0});
};
assert.equal(api.previewBonus({launcherEnh:1,launcherMasterwork:true,ammoEnh:3,ammoMasterwork:true}).damage,2);
assert.equal(api.previewBonus({launcherEnh:0,launcherMasterwork:true,ammoEnh:3,ammoMasterwork:true}).attack,2);
assert.equal(api.previewBonus({launcherEnh:0,launcherMasterwork:false,ammoEnh:0,ammoMasterwork:true}).attack,1);
assert.equal(run(3,ammo(1)),native);
assert.equal(run(2,ammo(2)),native);
let result=run(1,ammo(3));
assert.equal(result['attack.normal'][1],'2[Munition]');
assert.equal(result['damage.normal'][1][0],'2[Munition]');
assert.equal(result['damage.normal'][1][1][0],'piercing');
assert.equal(native['damage.normal'].length,1);
assert.equal(run(0,ammo(3),true)['attack.normal'][1],'2[Munition]');
assert.equal(run(0,ammo(0,true))['attack.normal'][1],'1[Munition]');
assert.equal(run(0,ammo(0,true))['damage.normal'].length,1);
rb.active=true;assert.equal(run(0,ammo(3)),native);rb.active=false;
settings.set('ammunitionBonuses',false);assert.equal(run(0,ammo(3)),native);settings.set('ammunitionBonuses',true);
const legacy=ammo();delete legacy.system.flags.dictionary.Enhancement;
legacy.flags['ckl-roll-bonuses']={'ammo-enhancement':'3'};
assert.equal(rb.active,false);
assert.equal(api.inspect(legacy).profile.enhancement,3,'read persisted flags despite inactive scope');
game.modules.delete('ckl-roll-bonuses');
assert.equal(api.inspect(legacy).profile.enhancement,3,'read persisted flags after uninstall');
assert.equal(api.inspect(ammo()).supported,true,'new ammo after uninstall');
const sourceOnly=ammo();delete sourceOnly.system.flags.dictionary.Enhancement;
sourceOnly._source={flags:{'ckl-roll-bonuses':{'ammo-enhancement':'4'}}};
assert.equal(api.inspect(sourceOnly).profile.enhancement,4,'source-only legacy flags');
assert.equal(run(1,sourceOnly)['damage.normal'][1][0],'3[Munition]');
assert.equal(sourceOnly._source.flags['ckl-roll-bonuses']['ammo-enhancement'],'4','legacy source untouched');
game.modules.set('ckl-roll-bonuses',rb);
legacy.flags['ckl-roll-bonuses']['ammo-enhancement-stacks']='2';
assert.equal(api.inspect(legacy).supported,false);assert.equal(run(0,legacy),native);
delete legacy.flags['ckl-roll-bonuses']['ammo-enhancement-stacks'];
legacy.flags['ckl-roll-bonuses']['ammo-enhancement']='@cl';
assert.equal(api.inspect(legacy).supported,false);
const bad=ammo(3);bad.uuid='Actor.other.Item.m';assert.equal(run(0,bad),native);
const unknown=use(0,ammo(3));unknown.action.damage.parts=[];hooks.get('pf1CreateActionUse')(unknown);
assert.equal(unknown._getConditionalParts(unknown.shared.attacks[0],{index:0}),native);
// Regression: ApplicationV2 may expose document, window.content and a
// navigation element with the same data-tab as the real Details pane.
class SheetNode{
 constructor(tag='div',doc=null){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.listeners={};this.parent=null;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 prepend(node){node.parent=this;this.children.unshift(node);}
 addEventListener(name,fn){this.listeners[name]=fn;}
 matches(selector){
  if(selector==='a,button,[role="tab"]')return this.tagName==='a'||this.tagName==='button';
  if(selector==='nav')return this.tagName==='nav';
  if(selector==='[data-pf1ae-ammunition]')return !!this.dataset.pf1aeAmmunition;
  if(selector==='.tab.details[data-tab="details"]'||selector==='.tab[data-tab="details"]'||selector==='.tab.details')
   return this.className==='tab details';
  if(selector==='section[data-tab="details"]')return this.tagName==='section'&&this.dataset.tab==='details';
  if(selector.startsWith('div[data-tab="details"]'))return this.tagName==='div'&&this.dataset.tab==='details';
  return false;
 }
 querySelector(selector){
  for(const child of this.children){if(child.matches(selector))return child;const found=child.querySelector(selector);if(found)return found;}
  return null;
 }
 closest(selector){for(let node=this;node;node=node.parent)if(node.matches(selector))return node;return null;}
}
const document={createElement(tag){return new SheetNode(tag,this)}};
const root=document.createElement('form'),nav=document.createElement('nav'),tab=document.createElement('a'),details=document.createElement('section');
tab.dataset.tab='details';details.dataset.tab='details';details.className='tab details';nav.append(tab);root.append(nav,details);
const loot=ammo(0);loot.type='loot';loot.subType='ammo';loot.system.subType='arrow';
assert.equal(api.inspect(loot).supported,true,'native loot document subtype getter');
const sheet={document:loot,window:{content:root},isEditable:true};
hooks.get('renderApplicationV2')(sheet,nav);
let box=details.querySelector('[data-pf1ae-ammunition]');
assert.ok(box,'panel appears in Details even when hook provides navigation part');
assert.equal(nav.querySelector('[data-pf1ae-ammunition]'),null);
assert.equal(api.sheetDiagnostic().status,'rendered');
assert.equal(api.sheetDiagnostic().editable,true);
assert.deepEqual(box.children.filter(x=>x.tagName==='h3').map(x=>x.textContent),['Altération','Matériaux','Complément','Traits d’alignement']);
const fieldsOf=node=>node.children.flatMap(x=>[...(x.dataset.pf1aeAmmoField?[x]:[]),...fieldsOf(x)]);
const renderedFields=fieldsOf(box);
assert.equal(renderedFields.some(x=>x.dataset.pf1aeAmmoField==='masterwork'),false,'no duplicate masterwork checkbox');
assert.ok(renderedFields.some(x=>x.dataset.pf1aeAmmoField==='epic'));
assert.ok(renderedFields.some(x=>x.dataset.pf1aeAmmoField==='baseMaterial'));
assert.ok(renderedFields.some(x=>x.dataset.pf1aeAmmoField==='materialCustom'));
const optionsOf=key=>renderedFields.find(x=>x.dataset.pf1aeAmmoField===key).children.map(x=>x.value);
assert.deepEqual(optionsOf('baseMaterial'),['ordinaryAmmo','steel','wood','bronze','cloth','glass']);
assert.deepEqual(optionsOf('material'),['ordinaryAmmo','fireForgedSteel','adamantine','silver','alchemicalSilver','darkwood','coldIron','mithral']);
assert.equal(api.sheetDiagnostic().materialCatalogue,'native');
assert.equal(api.materialCatalogue().base.some(x=>x.id==='alchemicalSilver'),false);
assert.equal(api.materialCatalogue().special.some(x=>x.id==='steel'),false);
assert.equal(api.materialCatalogue().special.some(x=>x.id==='magic'),false);
assert.equal(api.materialCatalogue().special.some(x=>x.id==='armorOnly'),false);
delete ctx.pf1;assert.equal(api.materialCatalogue().native,false);
assert.equal(api.materialCatalogue().special.find(x=>x.id==='silver').label,'Argent');
assert.equal(api.materialCatalogue().special.find(x=>x.id==='alchemicalSilver').label,'Argent alchimique');
ctx.pf1={registry:{materials}};
assert.ok(renderedFields.every(x=>typeof x.listeners.change==='function'),'autosave fields');
const migratedLoot=ammo();migratedLoot.type='loot';migratedLoot.subType='ammo';
delete migratedLoot.system.flags.dictionary.Enhancement;
migratedLoot.flags['ckl-roll-bonuses']={'ammo-enhancement':'3'};
const migrationRoot=document.createElement('form'),migrationDetails=document.createElement('section');
migrationDetails.dataset.tab='details';migrationRoot.append(migrationDetails);
game.modules.delete('ckl-roll-bonuses');
hooks.get('renderItemSheet')({item:migratedLoot,element:migrationRoot,isEditable:true},migrationRoot);
const migratedBox=migrationDetails.querySelector('[data-pf1ae-ammunition]');
assert.ok(migratedBox,'legacy loot renders with Roll Bonuses uninstalled');
assert.equal(api.sheetDiagnostic().status,'rendered');
assert.equal(api.sheetDiagnostic().editable,true);
assert.equal(fieldsOf(migratedBox).find(x=>x.dataset.pf1aeAmmoField==='enhancement').value,'3');
game.modules.set('ckl-roll-bonuses',rb);
hooks.get('renderLootSheetPF')(sheet,root);
assert.equal(details.children.filter(x=>x.dataset.pf1aeAmmunition).length,1,'no duplicate panel');
assert.equal(api.sheetDiagnostic().status,'already-rendered');
const root2=document.createElement('form'),details2=document.createElement('section');
details2.dataset.tab='details';root2.append(details2);
rb.active=true;
hooks.get('renderApplicationV2')({item:loot,element:root2,isEditable:true},root2);
assert.equal(api.sheetDiagnostic().editable,false);
assert.ok(details2.querySelector('[data-pf1ae-ammunition]'),'visible while Roll Bonuses active');
rb.active=false;
const other=ammo();other.type='loot';other.system.subType='gear';
const root3=document.createElement('form'),details3=document.createElement('section');details3.dataset.tab='details';root3.append(details3);
hooks.get('renderApplicationV2')({item:other,element:root3,isEditable:true},root3);
assert.equal(details3.querySelector('[data-pf1ae-ammunition]'),null,'ordinary loot unchanged');
hooks.get('renderApplicationV2')({document:loot,element:document.createElement('form'),isEditable:true},null);
assert.equal(api.sheetDiagnostic().status,'details-not-found');
(async()=>{
 const p=ammo(0);
 await api.save(migratedLoot,api.inspect(migratedLoot).profile);
 assert.equal(api.inspect(migratedLoot).source,'pf1ae');
 assert.equal(api.inspect(migratedLoot).profile.enhancement,3);
 assert.equal(migratedLoot.flags['ckl-roll-bonuses']['ammo-enhancement'],'3','migration never deletes old flags');
 await api.save(p,{schema:1,enhancement:3,masterwork:false,magic:false,material:'alchemicalSilver',alignments:{good:true,evil:false,lawful:false,chaotic:false}});
 const profile=api.inspect(p).profile;assert.equal(profile.enhancement,3);assert.equal(profile.masterwork,true);assert.equal(profile.magic,true);
 assert.equal(p.system.masterwork,true,'positive enhancement sets native sidebar field');
 assert.equal(profile.material,'alchemicalSilver');assert.equal(profile.baseMaterial.value,'ordinaryAmmo');
 assert.equal(profile.materialOverride.value,'alchemicalSilver');assert.equal(run(1,p)['damage.normal'][1][0],'2[Munition]');
 const alignment={good:false,evil:false,lawful:false,chaotic:false};
 await api.save(p,{schema:1,enhancement:0,magic:false,epic:true,baseMaterial:{value:'steel',custom:false},materialOverride:{value:'adamantine',custom:false},alignments:alignment});
 assert.equal(api.inspect(p).profile.material,'adamantine');assert.equal(api.inspect(p).profile.epic,true);
 assert.equal(p.system.masterwork,true,'removing enhancement does not clear native masterwork');
 p.system.masterwork=false;assert.equal(api.inspect(p).profile.masterwork,false,'native unchecked overrides old stored masterwork');
 assert.equal(run(0,p),native);
 p.system.masterwork=true;assert.equal(run(0,p)['attack.normal'][1],'1[Munition]');
 await api.save(p,{schema:1,enhancement:0,magic:false,baseMaterial:{value:'steel',custom:false},materialOverride:{value:'Mythic metal',custom:true},alignments:alignment});
 assert.equal(api.inspect(p).profile.material,'customAmmoMaterial');assert.equal(api.inspect(p).profile.materialOverride.value,'Mythic metal');
 const field=renderedFields.find(x=>x.dataset.pf1aeAmmoField==='enhancement');
 field.value='2';await field.listeners.change({stopPropagation(){}});
 assert.equal(api.inspect(loot).profile.enhancement,2,'native-style autosave');
 assert.equal(loot.system.masterwork,true);
 // Exact reported UI regression: selecting Argent must not select
 // Argent alchimique after save, another edit or reopening the sheet.
 {
  const materialField=renderedFields.find(x=>x.dataset.pf1aeAmmoField==='material');
  for(const id of ['silver','alchemicalSilver','silver']){
   materialField.value=id;
   await materialField.listeners.change({stopPropagation(){}});
   assert.equal(materialField.value,id);
   assert.equal(api.inspect(loot).profile.materialOverride.value,id);
   assert.equal(api.inspect(loot).profile.material,id);
   assert.equal(loot.flags[ns].ammunitionProperties.materialOverride.value,id);
   const reopened=document.createElement('form'),pane=document.createElement('section');
   pane.dataset.tab='details';reopened.append(pane);
   hooks.get('renderApplicationV2')({document:loot,element:reopened,isEditable:true},reopened);
   assert.equal(fieldsOf(pane.querySelector('[data-pf1ae-ammunition]')).find(x=>x.dataset.pf1aeAmmoField==='material').value,id);
  }
  field.value='3';await field.listeners.change({stopPropagation(){}});
  assert.equal(api.inspect(loot).profile.material,'silver','unrelated edit preserves selected material');
  for(const id of ['silver','alchemicalSilver']){
   const legacySilver=ammo();legacySilver.system.flags.dictionary.Material=id;
   assert.equal(api.inspect(legacySilver).profile.materialOverride.value,id,'legacy dictionary exact ID');
   const nativeSilver=ammo();nativeSilver.system.material={base:{value:'steel',custom:false},normal:{value:id,custom:false}};
   nativeSilver.normalMaterial=id;
   assert.equal(api.inspect(nativeSilver).profile.material,id,'native material exact ID');
   const oldSilver=ammo();oldSilver.flags[ns]={ammunitionProperties:{schema:1,enhancement:0,magic:false,material:id,alignments:alignment}};
   assert.equal(api.inspect(oldSilver).profile.materialOverride.value,id,'old single material profile preserves ID');
   await api.save(oldSilver,api.inspect(oldSilver).profile);
   assert.equal(oldSilver.flags[ns].ammunitionProperties.material,id);
  }
  const alias=ammo();alias.system.flags.dictionary.Material='alchemicalSilver';
  alias.system.material={base:{value:'steel',custom:false},normal:{value:'silver',custom:false}};alias.normalMaterial='silver';
  assert.equal(api.inspect(alias).supported,true,'compatible legacy aliases');
  assert.equal(api.inspect(alias).profile.material,'silver','native ID retained despite alias');
  await api.save(p,{schema:1,enhancement:0,magic:false,baseMaterial:{value:'steel',custom:false},materialOverride:{value:'silver',custom:true},alignments:alignment});
  assert.equal(api.inspect(p).profile.materialOverride.value,'silver','custom text unchanged');
  assert.equal(api.inspect(p).profile.material,'customAmmoMaterial','custom text not interpreted as native ID');
 }
 const old=ammo();old.flags[ns]={ammunitionProperties:{schema:1,enhancement:0,masterwork:true,magic:false,material:'alchemicalSilver',alignments:alignment}};
 assert.equal(api.inspect(old).profile.material,'alchemicalSilver');
 assert.equal(api.inspect(old).profile.materialOverride.value,'alchemicalSilver');
 assert.equal(api.inspect(old).profile.baseMaterial.value,'ordinaryAmmo');
 await api.save(p,{schema:1,enhancement:0,magic:false,baseMaterial:{value:'bronze',custom:false},materialOverride:{value:'fireForgedSteel',custom:false},alignments:alignment});
 assert.equal(api.inspect(p).profile.material,'fireForgedSteel');
 assert.equal(api.inspect(p).profile.baseMaterial.value,'bronze');
 materials.delete('fireForgedSteel');
 assert.equal(api.inspect(p).profile.material,'fireForgedSteel','removed registry entry survives');
 materials.set('fireForgedSteel',{basic:false,name:'Acier du Bûcher'});
 assert.equal(api.inspect(old).profile.masterwork,false,'old duplicate field not authoritative');
 rb.active=true;await assert.rejects(api.save(p,profile));rb.active=false;
 game.user={isGM:false};p.isOwner=false;await assert.rejects(api.save(p,profile));
 console.log('PASS ammunition properties: legacy inspection, persistence, native conditional parts, enhancement nonstacking, masterwork and conflict');
})().catch(e=>{console.error(e);process.exitCode=1;});
