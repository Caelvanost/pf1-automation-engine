'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',mod={active:true,api:{}},ad={active:false},hooks=new Map(),settings=new Map([['genericEnabled',true]]);
const warnings=[],game={release:{generation:13},system:{id:'pf1',version:'11.11'},i18n:{lang:'fr'},
 modules:new Map([[ns,mod],['pf1-automate-damage',ad]]),
 settings:{register(_n,k,o){if(!settings.has(k))settings.set(k,o.default)},get(_n,k){return settings.get(k)}}};
const ctx={game,console,setTimeout,ui:{notifications:{warn:m=>warnings.push(m)}},Hooks:{once:(n,fn)=>hooks.set(n,fn),on:(n,fn)=>hooks.set(n,fn)}};
ctx.globalThis=ctx;vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/damage-resolution.js'),'utf8'),ctx);
hooks.get('init')();hooks.get('ready')();
const api=mod.api.damageResolution,actor={uuid:'Scene.s.Token.t.Actor.a',type:'npc',system:{traits:{di:{standard:new Set(),custom:[]},dv:{standard:new Set(),custom:[]},eres:{value:[],custom:''},dr:{value:[],custom:''},hardness:0}}};
const t=actor.system.traits,c=(value,...types)=>({value,types:new Set(types)});
const preview=(components,extra={})=>api.preview({actor,components,sourceKind:'weapon',magic:false,...extra});
// Reproduce the actual PF1 11.11 clone: .value is not a schema field,
// so toObject() drops it. The serialized DamageRolls keep their totals.
class DamagePartModel{
 constructor(data){this.formula=data.formula??"";this.types=new Set(data.types)}
 toObject(){return {formula:this.formula,types:[...this.types]}}
}
const roll=r=>({total:r.value,damageType:new DamagePartModel({types:r.types})});
const opts=(parts,extra={})=>{
 const {critical=[],half=false,index=0,ammoEntries=null,chatAmmoIds=null,afterGenerate=null,...overrides}=extra;
 const all=[...parts,...critical],raw=all.reduce((a,r)=>a+r.value,0),value=Math.floor(raw*(half?.5:1));
 const instances=all.map(r=>{
  const native=new DamagePartModel({types:r.types});native.value=r.value;
  return new DamagePartModel(native.toObject());
 });
 const attacks=Array.from({length:index+1},()=>({damage:[roll(c(99,'cold'))],critDamage:[]}));
 attacks[index]={damage:parts.map(roll),critDamage:critical.map(roll)};
 const options={value,ratio:1,reduction:0,interactive:true,
  message:{uuid:'ChatMessage.m',systemRolls:{attacks}},reference:'ChatMessage.m',attackIndex:index,
  isCritical:critical.length>0,instances,
  element:{dataset:{action:'applyDamage',type:critical.length?'critical':'normal',ratio:half?'0.5':'1',value:String(value)},
   closest:()=>({dataset:{index:String(index)}})},
  action:{actionType:'mwak',enhancementBonus:0,item:{type:'weapon'}},...overrides};
 const action=options.action,item=action?.item;
 if(item&&action){
  item.id??='w';item.actor??=action.actor??{uuid:'Actor.source'};
  item.actor.uuid??='Actor.source';action.actor??=item.actor;
  action.id??='a';item.uuid??=item.actor.uuid+'.Item.'+item.id;
  // Actual native ItemAction damage model includes critParts, independent
  // of damage and critical rolls in the finalized card.
  action.damage??={critParts:[]};
  options.item??=item;
  options.message.system={actor:item.actor.uuid,item:{id:item.id},action:{id:action.id}};
  const data={flags:{pf1:{native:true},[ns]:{unrelated:'keep'}}};
  const use={action,item,shared:{chatData:data,chatAttacks:attacks,attacks:ammoEntries},generateChatAttacks(){return 'native-result'}};
  if(chatAmmoIds)attacks.forEach((a,i)=>a.ammo={id:chatAmmoIds[i]});
  hooks.get('pf1CreateActionUse')(use);
  assert.equal(use.generateChatAttacks(),'native-result');
  afterGenerate?.(use);
  hooks.get('pf1PreDisplayActionUse')(use);
  // Simulate persistence and subsequent reload, not shared object pointers.
  options.message.flags=JSON.parse(JSON.stringify(data.flags));
 }
 return options;
};
const apply=o=>{hooks.get('pf1ApplyDamage')(actor,o);return o};
let criticalSelectorTest;
assert.equal(settings.get('automaticDamageDefenses'),false);
 // Experimental native registry and fail-closed HP routing, independent
 // of the ordinary optional damage defense setting.
 {
  const types=mod.api.damageTypes,setting='experimentalAbilityDamageTypes';
  class NativeRegistry extends Map{
   constructor(qualified=false){super();this.qualified=qualified;}
   register(namespace,id,data){
    const key=this.qualified?namespace+':'+id:id;
    if(this.has(key))throw Error('collision');
    this.set(key,{_id:id,id:key,namespace,...data});return this;
   }
   unregister(namespace,id){const key=this.qualified?namespace+':'+id:id;this.delete(key);}
  }
  const register=hooks.get('pf1RegisterDamageTypes');
  const native=new NativeRegistry();
  native.register('pf1','fire',{category:'energy'});
  assert.equal(settings.get(setting),false);
  register(native);assert.equal(native.size,1);assert.equal(types.isAvailable(),false);
  assert.equal(types.list().length,24);
  settings.set(setting,true);
  register(native);assert.equal(types.isAvailable(),true);assert.equal(native.size,25);
  assert.equal(types.diagnostic().registered,24);
  for(const def of types.list()){
   const icon=def.img;
   assert.equal(native.get(def.nativeId).img,icon);
   const file=path.resolve(__dirname,'..',icon.replace('modules/'+ns+'/',''));
   assert.ok(fs.existsSync(file),'bundled SVG '+icon);
   assert.match(fs.readFileSync(file,'utf8'),/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  }
  assert.equal(new Set(types.list().map(d=>d.img)).size,24);
  // Scope strictly to the native selector; no effects on unrelated apps.
  const renderSelector=hooks.get('renderDamageTypeSelector');
  assert.equal(typeof renderSelector,'function');
  renderSelector({constructor:{name:'Unrelated'}},{});
  assert.equal(types.selectorDiagnostic(),null);
  renderSelector({constructor:{name:'DamageTypeSelector'}},{});
  assert.equal(types.selectorDiagnostic().status,'native-controls-not-found');
  // Native action sheet plus the reported selector form ID. The fake DOM
  // models actual node identity, not a synthetic generic damage registry.
  class El{
   constructor(tag,cls='',attrs={}){this.tagName=tag.toUpperCase();this.className=cls;this.attrs=attrs;this.children=[];this.parentElement=null;this.style={};this.textContent='';this.hidden=false;this.events={};this.disabled=false;this.ownerDocument=doc;this.id=attrs.id??'';}
   append(...els){for(const el of els){if(el.parentElement)el.remove();this.children.push(el);el.parentElement=this;}}
   remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);this.parentElement=null;}
   get nextElementSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]??null;}
   insertAdjacentElement(where,el){assert.equal(where,'afterend');const p=this.parentElement;p.children.splice(p.children.indexOf(this)+1,0,el);el.parentElement=p;}
   contains(el){return el===this||this.children.some(c=>c.contains(el));}
   getAttribute(k){return this.attrs[k]??null;}
   setAttribute(k,v){this.attrs[k]=v;}
   addEventListener(k,fn){this.events[k]=fn;}
   click(){return this.events.click?.({preventDefault(){},stopPropagation(){}});}
   matches(sel){return sel.split(',').some(s=>{
    s=s.trim();const tag=s.match(/^[a-z][a-z0-9-]*/i)?.[0];
    if(tag&&tag.toUpperCase()!==this.tagName)return false;
    for(const m of s.matchAll(/\.([\w-]+)/g))if(!this.className.split(/\s+/).includes(m[1]))return false;
    for(const m of s.matchAll(/\[([\w-]+)(?:(\*=|=)["']([^"']*)["'])?\]/g)){
     const v=this.getAttribute(m[1]);if(v==null||(m[2]==='='&&v!==m[3])||(m[2]==='*='&&!v.includes(m[3])))return false;
    }
    return true;
   });}
   querySelectorAll(s){return this.children.flatMap(el=>[...(el.matches(s)?[el]:[]),...el.querySelectorAll(s)]);}
   querySelector(s){return this.querySelectorAll(s)[0]??null;}
   closest(s){for(let el=this;el;el=el.parentElement)if(el.matches(s))return el;return null;}
  }
  const doc={createElement:tag=>new El(tag)};
  function selectorFixture(selected=[],formId='DamageTypeSelector-Actor-a-Item-i-Action-a-damage_parts_1_types'){
   const form=new El('form','application pf1-v2 damage-type-selector standard-form',{id:formId});
   const window=new El('section','window-content'),body=new El('section','form-body'),header=new El('header','window-header'),footer=new El('footer','form-footer');
   const container=new El('div','damage-type-container'),category=new El('div','damage-types'),list=new El('div','icon-row');
   form.append(header,window);window.append(body,footer);body.append(container);container.append(category);category.append(list);
   const makeTile=(id,imgPath)=>{
    const el=new El('div','damage-type',{'data-action':'toggleDamageType','data-id':id}),img=new El('img','icon',{src:imgPath}),label=new El('span','name'),box=new El('input','',{type:'checkbox'});
    box.checked=selected.includes(id);el.append(img,label,box);list.append(el);return el;
   };
   const other=makeTile('slashing','');
   const nativeTiles=[...types.list()].map(d=>makeTile(d.nativeId,d.img));
   const app={constructor:{name:'DamageTypeSelector'},window:{content:window},element:form};
   return {app,form,window,body,header,footer,list,nativeTiles,other};
  }
  // Native ActorTraitSelector UI: independent Actor flag checkbox, no
  // native trait mutation or action damage type registration.
  criticalSelectorTest=async()=>{
   const beforeUser=game.user;
   const target={documentName:'Actor',uuid:'Actor.crit',type:'npc',system:{traits:{di:{standard:['precision'],custom:[]}}},flags:{[ns]:{criticalDamageImmunity:true}},writes:0,
    getFlag(n,k){return this.flags[n]?.[k]},
    async setFlag(n,k,v){this.writes++;(this.flags[n]??={})[k]=v;}};
   const make=(attribute='system.traits.di',document=target,name='ActorTraitSelector')=>{
    const form=new El('form'),body=new El('section','form-body',{'data-application-part':'form'});
    const native=new El('input','',{'type':'checkbox','name':'precision'});native.checked=true;
    form.append(body);body.append(native);
    return {app:{constructor:{name},attribute,document,element:form},form,body,native,
      panel:()=>form.querySelector('[data-pf1ae-critical-immunity]'),
      checkbox:()=>form.querySelector('[data-pf1ae-critical-immunity-checkbox]')};
   };
   const render=hooks.get('renderActorTraitSelector');
   game.user={isGM:true};
   const f=make();render(f.app,f.form);
   assert.equal(api.criticalImmunitySelectorDiagnostic().status,'rendered');
   assert.equal(f.checkbox().checked,true,'existing script-set flag reflected');
   assert.equal(f.checkbox().disabled,false);
   assert.equal(f.checkbox().getAttribute('name'),null,'no native form field');
   render(f.app,f.form);
   assert.equal(f.form.querySelectorAll('[data-pf1ae-critical-immunity]').length,1);
   const other=make('system.traits.dv');render(other.app,other.form);assert.equal(other.panel(),null);
   const condition=make('system.traits.ci');render(condition.app,condition.form);assert.equal(condition.panel(),null);
   const item=make('system.traits.di',{...target,documentName:'Item'});render(item.app,item.form);assert.equal(item.panel(),null);
   const unrelated=make('system.traits.di',target,'DamageTypeSelector');render(unrelated.app,unrelated.form);assert.equal(unrelated.panel(),null);
   const event={stopPropagation(){}};f.checkbox().checked=false;await f.checkbox().events.change(event);
   assert.equal(api.criticalImmunity(target),false);
   assert.equal(target.writes,1);
   assert.equal(f.native.checked,true);
   assert.deepEqual(target.system.traits.di.standard,['precision']);
   const reopened=make('di');render(reopened.app,reopened.form);
   assert.equal(reopened.checkbox().checked,false);
   reopened.checkbox().checked=true;await reopened.checkbox().events.change(event);
   assert.equal(api.criticalImmunity(target),true);
   assert.equal(target.writes,2);
   const original=target.setFlag;
   target.setFlag=async()=>{throw Error('refused')};
   reopened.checkbox().checked=false;await reopened.checkbox().events.change(event);
   assert.equal(reopened.checkbox().checked,true,'failed save reverts to persisted flag');
   target.setFlag=original;
   game.user={isGM:false};
   const view=make();render(view.app,view.form);assert.equal(view.checkbox().disabled,true);
   view.checkbox().checked=false;await view.checkbox().events.change(event);
   assert.equal(target.writes,2);
   assert.equal(view.checkbox().checked,true);
   game.user=beforeUser;
  };
  const fixture=selectorFixture();
  renderSelector(fixture.app,fixture.window);
  assert.equal(types.selectorDiagnostic().status,'legacy-action-types-hidden');
  assert.equal(types.selectorDiagnostic().visible,0);
  assert.equal(fixture.nativeTiles.filter(x=>x.hidden).length,24);
  assert.equal(fixture.list.children.length,25);
  assert.equal(fixture.other.hidden,false);
  assert.equal(fixture.form.querySelectorAll('select').length,0);
  assert.equal(fixture.form.querySelectorAll('[data-pf1ae-selector-panel]').length,0);
  assert.equal(fixture.form.style.maxHeight,'calc(100dvh - 8px)');
  assert.equal(fixture.body.style.overflowY,'auto');assert.equal(fixture.footer.style.flexShrink,'0');
  renderSelector(fixture.app,fixture.window);
  assert.equal(fixture.list.children.length,25);
  const legacy=selectorFixture(['pf1ae-ability-damage-dex','slashing']);
  renderSelector(legacy.app,legacy.window);
  assert.equal(types.selectorDiagnostic().visible,1);
  const old=legacy.nativeTiles.find(x=>!x.hidden);
  assert.equal(old.getAttribute('data-id'),'pf1ae-ability-damage-dex');
  assert.equal(old.querySelector('input').checked,true);
  old.querySelector('input').checked=false;
  renderSelector(legacy.app,legacy.window);
  assert.equal(types.selectorDiagnostic().visible,0);
  assert.equal(old.hidden,true);
  const crit=selectorFixture(['pf1ae-ability-restore-drain-cha'],'DamageTypeSelector-Actor-a-Item-i-Action-a-damage_critParts_0_types');
  renderSelector(crit.app,crit.window);
  assert.equal(types.selectorDiagnostic().visible,1);
  const unknown=selectorFixture([], 'UnrelatedSelector');
  renderSelector(unknown.app,unknown.window);
  assert.equal(types.selectorDiagnostic().status,'native-non-action-selector');
  assert.equal(unknown.nativeTiles.filter(x=>x.hidden).length,0);
  assert.equal(unknown.body.style.overflowY,'auto');
  assert.equal(types.actionSheetDiagnostic().status,'script-only');
  assert.equal(hooks.has('renderItemActionSheet'),false);
  settings.set(setting,false);
  const fresh=selectorFixture();
  renderSelector(fresh.app,fresh.window);
  assert.equal(types.selectorDiagnostic().status,'script-only');
  assert.equal(fresh.nativeTiles.filter(x=>x.hidden).length,0,'no compatibility filtering when registry disabled');
  settings.set(setting,true);
  register(native);assert.equal(native.size,25,'idempotent native registration');
  const id='pf1ae-ability-damage-str',drain='pf1ae-ability-drain-wis';
  assert.equal(native.get(id).category,'misc');assert.equal(native.get(id).namespace,ns);
  assert.equal(types.resolve(id).label,'Affaiblissement de Force');
  assert.equal(types.resolve(drain).kind,'drain');
  const restoreId='pf1ae-ability-restore-damage-str';
  assert.equal(types.resolve(restoreId).operation,'restore');
  assert.equal(types.resolve(restoreId).label,'Soins des affaiblissements — Force');
  assert.equal(native.get(restoreId).flags.operation,'restore');
  assert.equal(types.partition([c(2,restoreId)]).abilityComponents[0].operation,'restore');
  assert.equal(types.resolve('fire'),null);
  const defs=types.list();defs[0].ability='bad';assert.equal(types.resolve(id).ability,'str');
  const part=types.partition([c(12,'piercing'),c(2,id),c(1,drain)]);
  assert.equal(part.supported,true);assert.equal(part.hitPointComponents.length,1);
  assert.equal(part.hitPointComponents[0].value,12);
  assert.equal(part.abilityComponents.length,2);
  assert.equal(part.abilityComponents[0].ability,'str');assert.equal(part.abilityComponents[1].kind,'drain');
  assert.equal(types.partition([c(3,id,'piercing')]).reason,'mixed-ability-damage-component');
  assert.equal(types.partition([c(-1,id)]).reason,'unverified-damage-component');
  assert.equal(types.partition([c(1,'unknown')]).supported,false);
  assert.equal(preview([c(2,id)]).reason,'ability-damage-requires-separate-application');
  const qualified=new NativeRegistry(true);register(qualified);
  assert.equal(types.resolve(ns+':'+id).nativeId,ns+':'+id);
  assert.equal(types.partition([c(2,ns+':'+id)]).abilityComponents[0].ability,'str');
  const collision=new NativeRegistry();collision.register('other',id,{category:'misc'});
  register(collision);assert.equal(collision.size,1);
  assert.equal(collision.get(id).namespace,'other');
  assert.equal(types.diagnostic().status,'registration-failed');
  const failed=new NativeRegistry(),registerOriginal=failed.register.bind(failed);
  failed.register=(namespace,key,data)=>{if(key===drain)throw Error('simulated failed register');return registerOriginal(namespace,key,data)};
  register(failed);assert.equal(failed.size,0,'rollback partial registrations');
  ad.active=true;const conflict=new NativeRegistry();register(conflict);
  assert.equal(conflict.size,0);assert.equal(types.diagnostic().status,'automate-damage-conflict');ad.active=false;
  register(native);
  // A native Apply Damage click cannot apply the combined PV + ability
  // total in this intermediate release, including a manual dialog
  // retaining card context, or a disabled defensive engine.
  for(const options of [
   opts([c(12,'piercing'),c(2,id)]),
   opts([c(2,id)],{half:true}),
   opts([c(12,'piercing')],{critical:[c(2,drain)]}),
   {value:2,ratio:1,reduction:0,instances:[{types:new Set([id])}]},
   {value:14,ratio:.5,reduction:2,dialog:true,message:opts([c(12,'piercing'),c(2,id)]).message,attackIndex:0}
  ]){
   assert.equal(hooks.get('pf1ApplyDamage')(actor,options),false);
   assert.equal(options.value,0);assert.equal(options.ratio,1);assert.equal(options.reduction,0);
   assert.equal(api.lastDiagnostic(actor).reason,'ability-damage-requires-separate-application');
  }
  const direct={value:7,ratio:1,reduction:0};apply(direct);assert.equal(direct.value,7);
  const button={disabled:false,setAttribute(){},addEventListener(){},closest:()=>({dataset:{index:'0'}})};
  const root={querySelectorAll:()=>[button]};
  hooks.get('renderChatMessageHTML')(opts([c(2,id)]).message,root);
  assert.equal(button.disabled,true);
  const ordinaryButton={disabled:false};
  hooks.get('renderChatMessageHTML')(opts([c(8,'fire')]).message,{querySelectorAll:()=>[ordinaryButton]});
  assert.equal(ordinaryButton.disabled,false);
  settings.set(setting,false);register(new NativeRegistry());
  assert.equal(types.isAvailable(),false);
  const historical=opts([c(2,ns+':'+id)]);apply(historical);
  assert.equal(historical.value,0,'saved card protected even if registry setting is now disabled');
  settings.set(setting,true);register(native);
  game.i18n.lang='en';assert.equal(types.resolve(id).label,'Strength damage');game.i18n.lang='fr';
  settings.set(setting,false);
  // Retain a successfully registered native registry for end-to-end
  // chat tests, but keep the world option off until those tests run.
 }

t.eres.value=[{amount:5,types:['fire']},{amount:3,types:['fire']}];
assert.equal(preview([c(4,'fire'),c(4,'fire')]).total,3,'highest resistance once per attack and type');
assert.equal(preview([c(4,'fire'),c(4,'cold')]).total,4);
t.dr.value=[{amount:5,types:[]},{amount:3,types:[]}];
assert.equal(preview([c(14,'slashing'),c(8,'fire')]).total,12,'highest DR once and energy separate');
assert.equal(preview([c(14,'slashing')],{sourceKind:'other'}).total,14,'spell damage ignores DR');
t.dr.value=[{amount:5,types:['magic']},{amount:2,types:[]}];
assert.equal(preview([c(14,'slashing')],{magic:true}).total,12);
assert.equal(preview([c(14,'slashing')],{magic:false}).total,9);
assert.equal(preview([c(14,'slashing')],{magic:null}).supported,false);
t.dr.value=[{amount:5,types:['slashing']}];
assert.equal(preview([c(14,'slashing')]).total,14);
assert.equal(preview([c(14,'piercing')]).total,9);
t.di.standard.add('fire');assert.equal(preview([c(8,'fire'),c(3,'cold')]).total,3);t.di.standard.clear();
t.dv.standard.add('cold');assert.equal(preview([c(3,'cold')]).total,4);
t.dv.standard.add('fire');assert.equal(preview([c(8,'fire')]).supported,false,'ambiguous ordering deferred');
t.dv.standard.clear();t.dr.value=[];t.eres.value=[];
assert.equal(preview([c(3,'fire'),c(3,'cold')],{ratio:.5}).total,3,'whole attack rounded once');
// PF1 simultaneous physical types: a single evaluated amount, not a split.
let hybrid=preview([c(7,'slashing','piercing')]);
assert.equal(hybrid.total,7);
assert.equal(hybrid.components.length,1);
assert.deepEqual([...hybrid.components[0].types],['piercing','slashing']);
assert.equal(preview([c(7,'fire','cold')]).reason,'mixed-or-unsupported-damage-type');
assert.equal(preview([c(7,'slashing','fire')]).reason,'mixed-or-unsupported-damage-type');
assert.equal(preview([c(3,'slashing','piercing'),c(4,'piercing','slashing')],{ratio:.5}).total,3);
t.di.standard.add('slashing');
assert.equal(preview([c(7,'slashing','piercing')]).total,7,'one immunity cannot negate simultaneous types');
t.di.standard.add('piercing');
assert.equal(preview([c(7,'slashing','piercing')]).total,0);
t.di.standard.clear();
t.dv.standard.add('slashing');
assert.equal(preview([c(7,'slashing','piercing')]).reason,'non-energy-vulnerability');
t.dv.standard.clear();
t.dr.value=[{amount:5,types:['slashing','piercing'],operator:false}];
assert.equal(preview([c(14,'slashing','piercing')]).total,14,'AND bypass on the same hybrid part');
assert.equal(preview([c(14,'slashing')]).total,9);
assert.equal(preview([c(8,'slashing'),c(6,'piercing')]).total,9,'separate parts do not combine to bypass AND');
t.dr.value=[{amount:5,types:['slashing','bludgeoning'],operator:true}];
assert.equal(preview([c(14,'slashing','piercing')]).total,14);
t.dr.value=[{amount:5,types:[]}];
assert.equal(preview([c(3,'slashing'),c(11,'piercing')]).total,9,'same DR deducted once over distinct parts');
t.dr.value=[{amount:5,types:['slashing']}];
assert.equal(preview([c(8,'slashing'),c(6,'piercing')]).reason,'mixed-physical-damage');
t.dr.value=[];
t.hardness=5;
assert.equal(preview([c(14,'slashing','piercing')],{targetKind:'object',delivery:'ranged',material:{normal:'steel',addons:[],enhancement:0}}).total,2);
assert.equal(preview([c(14,'slashing','piercing')],{targetKind:'object',delivery:'ranged',material:{normal:'adamantine',addons:[],enhancement:0}}).total,7);
t.hardness=0;
assert.equal(preview([c(7,'fire','nonlethal')]).supported,false);
assert.equal(preview([c(7,'fire','nonlethal')],{asNonlethal:true}).total,7);
t.di.standard.add('nonlethal');assert.equal(preview([c(7,'slashing')],{asNonlethal:true}).total,0);t.di.standard.clear();
// Native precision modifier: exclude only independently tagged rolls,
// before half rounding, grouping, DR, energy resistance or hardness.
assert.equal(preview([c(8,'piercing'),c(12,'piercing','precision')]).total,20);
t.di.standard.add('precision');
let precision=preview([c(8,'piercing'),c(12,'piercing','precision')]);
assert.equal(precision.total,8);
assert.equal(precision.raw,20);assert.equal(precision.incoming,20);
assert.equal(precision.precisionIgnoredRaw,12);assert.equal(precision.precisionReduction,12);
assert.equal(precision.eligibleIncoming,8);
assert.equal(preview([c(7,'slashing','precision')]).total,0);
assert.equal(preview([c(5,'piercing','precision'),c(3,'piercing')],{ratio:.5}).total,1,'immune precision cannot lend fractional half damage');
assert.equal(preview([c(3,'piercing'),c(5,'piercing','precision')],{ratio:.5}).total,1);
assert.equal(preview([c(8,'piercing'),c(12,'slashing','piercing','precision')]).total,8);
t.dr.value=[{amount:5,types:[]}];
assert.equal(preview([c(8,'piercing'),c(12,'piercing','precision')]).total,3);
assert.equal(preview([c(3,'piercing'),c(12,'piercing','precision')]).total,0);
t.dr.value=[];
t.eres.value=[{amount:5,types:['fire']}];
assert.equal(preview([c(4,'fire'),c(12,'fire','precision'),c(3,'piercing')]).total,3);
t.eres.value=[];
t.hardness=5;
assert.equal(preview([c(8,'piercing'),c(12,'piercing','precision')],{material:{normal:'steel',addons:[],enhancement:0}}).total,3);
t.hardness=0;
t.di.standard.add('piercing');
assert.equal(preview([c(8,'piercing'),c(12,'piercing','precision')]).total,0);
t.di.standard.clear();
t.dv.standard.add('precision');
assert.equal(preview([c(7,'slashing','precision')]).reason,'modifier-tag-defense');
t.dv.standard.clear();
t.di.standard.add('areaOfEffect');
assert.equal(preview([c(7,'fire','areaOfEffect')]).reason,'modifier-tag-defense');
t.di.standard.clear();
t.dr.value=[{amount:5,types:[]}];assert.equal(preview([c(7,'untyped')]).reason,'untyped-with-damage-reduction');t.dr.value=[];
assert.equal(preview([c(3,'abilityDamage')]).supported,false);
t.hardness=5;assert.equal(preview([c(8,'fire')]).total,3);t.hardness=0;
t.eres.value=[{amount:5,types:['fire']}];
assert.equal(apply(opts([c(8,'fire')])).value,8,'disabled by default');
settings.set('automaticDamageDefenses',true);
ad.active=true;assert.equal(api.isAvailable(),false);assert.equal(apply(opts([c(8,'fire')])).value,8);ad.active=false;
assert.equal(api.isAvailable(),true);
// Native cards retain their original rolls; only the final application
// amount is changed. Critical additions are native evaluated rolls.
t.di.standard.add('precision');
let precisionCard=opts([c(8,'piercing'),c(12,'piercing','precision')]);
assert.equal(apply(precisionCard).value,8);
assert.equal(precisionCard.message.systemRolls.attacks[0].damage[1].total,12);
assert.equal(api.lastDiagnostic(actor).precisionReduction,12);
assert.equal(apply(opts([c(8,'piercing'),c(12,'piercing','precision')],{half:true})).value,4);
assert.equal(apply(opts([c(8,'piercing'),c(12,'piercing','precision')],{critical:[c(8,'piercing')]})).value,16);
assert.equal(apply(opts([c(12,'piercing','precision')])).value,0);
assert.equal(apply(opts([c(8,'piercing'),c(12,'piercing','precision')],{dialog:true})).value,20,'native manual dialog remains untouched');
t.di.standard.clear();
let o=apply(opts([c(8,'fire')]));assert.equal(o.value,3);assert.equal(o.reduction,0);assert.equal(o.ratio,1);
assert.equal(apply(o).value,3,'same native context never double processed');
o=apply(opts([c(8,'fire')],{half:true}));assert.equal(o.value,0,'half damage before resistance');
t.eres.value=[];t.dr.value=[];
o=opts([c(16,'slashing')]);assert.equal(o.instances[0].value,undefined);
assert.equal(apply(o).value,16,'actual native schema clone does not block unmitigated damage');
t.dr.value=[{amount:5,types:[]}];t.eres.value=[{amount:5,types:['fire']}];
assert.equal(apply(opts([c(14,'slashing'),c(8,'fire')],{index:2})).value,12,'exact nonfirst attack and separate defenses');
assert.equal(apply(opts([c(14,'slashing','piercing'),c(8,'fire')],{index:2})).value,12,'native hybrid and energy without double counting');
assert.equal(apply(opts([c(14,'slashing','piercing')],{critical:[c(11,'piercing','slashing')]})).value,20,'native critical hybrid, one DR');
assert.equal(apply(opts([c(14,'slashing','piercing')],{half:true})).value,2,'native hybrid half before DR');
assert.equal(apply(opts([c(14,'slashing')],{half:true})).value,2);
assert.equal(apply(opts([c(14,'slashing')],{critical:[c(11,'slashing'),c(8,'fire')]})).value,23,'normal and critical rolls combined, DR once');
o=opts([c(16,'slashing')]);o.instances[0].value=16;
assert.equal(apply(o).value,11,'preserved runtime value verified');
o=opts([c(16,'slashing')]);o.instances[0].value=12;
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'native-card-instance-mismatch');
o=opts([c(16,'slashing')]);o.instances[0].types=new Set(['fire']);
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'native-card-instance-mismatch');
o=opts([c(16,'slashing')]);o.attackIndex=1;
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'native-card-attack-mismatch');
o=opts([c(16,'slashing')]);delete o.message.systemRolls;
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'missing-native-card-rolls');
o=opts([c(16,'slashing')]);o.value=15;
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'native-card-total-mismatch');
o=opts([c(16,'slashing')]);o.element.dataset.type='critical';
assert.equal(apply(o).value,0);assert.equal(api.lastDiagnostic(actor).reason,'native-card-attack-mismatch');
t.dr.value=[];t.eres.value=[{amount:5,types:['fire']}];

assert.equal(apply(opts([c(8,'fire')],{dialog:true,reduction:5})).value,8,'native dialog untouched');
assert.equal(apply(opts([c(8,'fire')],{reduction:2})).value,8,'manual reduction untouched');
assert.equal(apply(opts([c(8,'fire')],{value:-8})).value,-8,'healing untouched');
assert.equal(apply({value:8,ratio:1,reduction:0}).value,8,'raw damage untouched');
// Native live diagnostic, Foundry 13.351 / PF1 11.11, Water Naga.
// The action's enhancement is null for this mundane steel weapon.
const melee=(normal='steel',addons=[],enh=null,extra={})=>({
 actionType:'mwak',normalMaterial:normal,addonMaterial:addons,
 actor:{system:{traits:{creatureSubtypes:{total:new Set(),custom:[]}}}},
 material:{normal:{custom:false},addon:[]},enhancementBonus:enh,
 alignments:{lawful:null,chaotic:null,good:null,evil:null},
 ammo:{type:null,cost:0,misfire:null},
 item:{type:'weapon',system:{enh,material:{base:{value:'steel',custom:false},
   normal:{value:'',custom:false},addon:[]},alignments:{lawful:false,chaotic:false,good:false,evil:false}}},
 ...extra
});
const hit=(action=melee(),extra={})=>apply(opts([c(12,'slashing')],{action,...extra})).value;
t.eres.value=[];
t.dr.value=[{amount:5,types:['silver'],operator:true}];
assert.equal(hit(),7,'live regression: steel vs Water Naga RD 5/silver, null enhancement');
assert.equal(hit(melee('silver')),12);
assert.equal(hit(melee('mithral')),12);
assert.equal(hit(melee('steel',['alchemicalSilver'])),12,'effective addon bypass');
assert.equal(hit(melee('steel',[],2)),7);
assert.equal(hit(melee('steel',[],3)),12);
assert.equal(hit(melee('steel',[],null),{half:true}),1,'half before RD');
assert.equal(hit(melee(),{critical:[c(12,'slashing')]}),19,'DR once on critical');
assert.equal(hit(melee(),{index:2}),7);
t.dr.value.push({amount:3,types:[]});
assert.equal(hit(melee('silver')),9,'highest remaining RD after bypass');
assert.equal(hit(),7,'DR never stacks');
t.dr.value=[{amount:5,types:['coldIron'],operator:true}];
assert.equal(hit(),7);assert.equal(hit(melee('coldIron')),12);
assert.equal(hit(melee('steel',[],3)),12);
t.dr.value=[{amount:5,types:['adamantine'],operator:true}];
assert.equal(hit(melee('adamantine')),12);assert.equal(hit(melee('steel',[],3)),7);
assert.equal(hit(melee('steel',[],4)),12);
t.hardness=5;assert.equal(hit(melee('steel',[],4)),7,'+4 substitutes for RD, not hardness');
assert.equal(api.lastDiagnostic(actor).hardnessReduction,5);t.hardness=0;
t.dr.value=[{amount:5,types:['magic']}];
assert.equal(hit(),7,'native null enhancement is mundane for verified melee');
assert.equal(hit(melee('steel',[],1)),12);
t.dr.value=[{amount:5,types:['silver']}];
assert.equal(hit(melee('unknownCustom')),0);
assert.equal(api.lastDiagnostic(actor).reason,'unknown-material-bypass');
assert.equal(hit(melee('steel',['unknownAddon'])),0);
assert.equal(hit(melee('steel',[],null,{material:{normal:{custom:true}}})),0);
assert.equal(hit(melee('silver',[],null,{actionType:'rwak'})),0,'do not use launcher material');
assert.equal(hit(melee('steel',[],5,{actionType:'rwak'})),0,'launcher enhancement does not bypass material DR');
assert.equal(hit(melee('silver',[],null,{ammo:{type:'arrow'}})),0);
assert.equal(hit(melee('silver',[],null,{item:{type:'attack',subType:'natural'}})),0);
o=apply(opts([c(9,'slashing')]));assert.equal(o.value,0);assert.ok(warnings.length);assert.equal(api.lastDiagnostic(actor).reason,'unknown-material-bypass');
t.dr.value=[{amount:5,types:['silver','magic'],operator:true}];
assert.equal(hit(),7);assert.equal(hit(melee('silver')),12);assert.equal(hit(melee('steel',[],1)),12);
t.dr.value=[{amount:5,types:['good']}];
assert.equal(hit(),7);
// Exact second live report: native RD criterion alchemicalSilver, 19 slashing,
// steel, null enhancement. Both preview and native application must agree.
t.dr.value=[{amount:5,types:['alchemicalSilver'],operator:true}];
const before=JSON.stringify(t.dr);
const silverPreview=preview([c(19,'slashing')],{material:{normal:'steel',addons:[],enhancement:0}});
assert.equal(silverPreview.supported,true);
assert.equal(silverPreview.total,14);
assert.equal(silverPreview.damageReduction,5);
const steelHit=apply(opts([c(19,'slashing')],{action:melee()}));
assert.equal(steelHit.value,14);
assert.equal(api.lastDiagnostic(actor).damageReduction,5);
for(const material of ['alchemicalSilver','silver','mithral'])assert.equal(hit(melee(material)),12);
assert.equal(hit(melee('steel',['alchemicalSilver'])),12);
assert.equal(hit(melee('steel',[],2)),7);
assert.equal(hit(melee('steel',[],3)),12);
assert.equal(hit(melee(),{half:true}),1);
assert.equal(hit(melee(),{critical:[c(12,'slashing')]}),19);
assert.equal(hit(melee('unknownCustom')),0);
assert.equal(api.lastDiagnostic(actor).reason,'unknown-material-bypass');
assert.equal(JSON.stringify(t.dr),before,'native traits are unchanged');
t.dr.value.push({amount:3,types:[]});
assert.equal(hit(melee('alchemicalSilver')),9);
assert.equal(hit(),7);
t.dr.value=[{amount:5,types:['alchemicalSilver','magic'],operator:true}];
assert.equal(hit(),7);
assert.equal(hit(melee('alchemicalSilver')),12);
assert.equal(hit(melee('steel',[],1)),12);
t.dr.value=[{amount:5,types:['alchemicalSilver','magic'],operator:false}];
assert.equal(hit(),7);
assert.equal(hit(melee('alchemicalSilver')),7);
assert.equal(hit(melee('steel',[],1)),7);
assert.equal(hit(melee('alchemicalSilver',[],1)),12);
assert.equal(hit(melee('steel',[],3)),12);
assert.equal(hit(melee('steel',[],3),{critical:[c(12,'slashing')]}),24);
assert.equal(hit(melee(),{half:true}),1);
const aligned=(id,base=false,override=null,enh=null,subtypes=[])=>{
 const action=melee('steel',[],enh);
 action.item.system.alignments[id]=base;
 action.alignments[id]=override;
 action.actor.system.traits.creatureSubtypes.total=new Set(subtypes);
 return action;
};
for(const id of ['good','evil','lawful','chaotic']){
 t.dr.value=[{amount:5,types:[id],operator:true}];
 assert.equal(hit(aligned(id)),7);
 assert.equal(hit(aligned(id,true)),12,'inherit item alignment');
 assert.equal(hit(aligned(id,false,true)),12,'positive action override');
 assert.equal(hit(aligned(id,true,false)),7,'negative action override');
 assert.equal(hit(aligned(id,false,null,4)),7);
 assert.equal(hit(aligned(id,false,null,5)),12,'+5 actual enhancement');
 assert.equal(hit(aligned(id,false,null,null,[id])),12,'matching prepared subtype');
 const unknown=aligned(id);delete unknown.actor.system.traits.creatureSubtypes;
 assert.equal(hit(unknown),0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-alignment-bypass');
 unknown.actor.system.details={alignment:id};
 assert.equal(hit(unknown),0,'personal alignment not subtype');
 unknown.alignments[id]=true;assert.equal(hit(unknown),12,'explicit positive bypass works without subtype data');
 assert.equal(hit(melee('steel',[],5,{actionType:'rwak'})),0,'ranged provenance deferred');
}
t.dr.value=[{amount:5,types:['good','alchemicalSilver'],operator:false}];
assert.equal(hit(aligned('good',true)),7);
assert.equal(hit(melee('alchemicalSilver')),7);
const both=aligned('good',true);both.normalMaterial='alchemicalSilver';
assert.equal(hit(both),12);
assert.equal(hit(melee('steel',[],5)),12);
t.dr.value[0].operator=true;
assert.equal(hit(aligned('good',true)),12);
assert.equal(hit(melee('alchemicalSilver')),12);
assert.equal(hit(),7);
t.dr.value=[{amount:5,types:['slashing','magic'],operator:true}];
assert.equal(hit(),12);
t.dr.value[0].operator=false;assert.equal(hit(),7);assert.equal(hit(melee('steel',[],1)),12);
t.dr.value=[{amount:5,types:['slashing','unrecognized'],operator:true}];
assert.equal(hit(),12,'known true OR unknown is true');
t.dr.value[0].operator=false;
assert.equal(hit(),0);assert.equal(api.lastDiagnostic(actor).reason,'material-alignment-damage-reduction');
t.dr.value=[{amount:5,types:['piercing','unrecognized'],operator:false}];
assert.equal(hit(),7,'known false AND unknown is false');
t.dr.value=[{amount:5,types:['piercing','unrecognized'],operator:true}];
assert.equal(hit(),0);assert.equal(api.lastDiagnostic(actor).reason,'material-alignment-damage-reduction');
t.dr.value.push({amount:6,types:[]});
assert.equal(hit(),6,'unknown weaker DR cannot affect highest known RD');
t.dr.value=[{amount:5,types:['silver','magic']}];
assert.equal(hit(),0);assert.equal(api.lastDiagnostic(actor).reason,'complex-damage-reduction');
t.dr.value=[{amount:5,types:['good']}];
assert.equal(preview([c(12,'slashing')],{alignment:{values:{good:true},enhancement:0}}).total,12);
assert.equal(preview([c(12,'slashing')],{alignment:{values:{good:false},enhancement:0}}).total,7);
// Native chat source snapshot regression: live source mutation, persistence,
 // distinct cards and attacks, old cards, unknown values and mismatches.
const flag='damageSourceSnapshot';
t.dr.value=[{amount:5,types:['alchemicalSilver']}];
const original=melee('alchemicalSilver');
const cardA=opts([c(19,'slashing')],{action:original});
assert.equal(cardA.message.flags[ns].unrelated,'keep');
assert.equal(cardA.message.flags.pf1.native,true);
assert.equal(api.sourceSnapshot(cardA.message).material.normal,'alchemicalSilver');
original.normalMaterial='steel';original.enhancementBonus=0;
assert.equal(apply(cardA).value,19,'captured silver survives live mutation');
assert.equal(api.lastDiagnostic(actor).sourceSnapshot,'captured');
const cardB=opts([c(19,'slashing')],{action:original});
assert.equal(apply(cardB).value,14,'subsequent steel card independent');
const copy=api.sourceSnapshot(cardB.message);copy.material.normal='silver';
assert.equal(api.sourceSnapshot(cardB.message).material.normal,'steel','read API returns detached data');
const cardC=opts([c(12,'slashing')],{action:melee('steel',[],3),index:2});
cardC.action.enhancementBonus=0;
assert.equal(apply(cardC).value,12,'nonfirst attack preserves enhancement');
const repeat=opts([c(12,'slashing')],{action:melee('silver')});
const repeatData={flags:repeat.message.flags};
repeat.action.normalMaterial='steel';
hooks.get('pf1PreDisplayActionUse')({action:repeat.action,item:repeat.item,shared:{chatData:repeatData,chatAttacks:[{}]}});
assert.equal(apply(repeat).value,12,'repeat display does not overwrite');
const old=opts([c(12,'slashing')],{action:melee('silver')});
delete old.message.flags[ns][flag];
assert.equal(apply(old).value,0);assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-missing');
t.dr.value=[{amount:5,types:['slashing']}];
const oldBasic=opts([c(12,'slashing')],{action:melee()});
delete oldBasic.message.flags[ns][flag];
assert.equal(apply(oldBasic).value,12,'old card simple physical DR still works');
t.dr.value=[{amount:5,types:['magic']}];
const mag=opts([c(12,'slashing')],{action:melee('steel',[],1)});
mag.action.enhancementBonus=0;
assert.equal(apply(mag).value,12);
const oldMag=opts([c(12,'slashing')],{action:melee('steel',[],1)});
delete oldMag.message.flags[ns][flag];
assert.equal(apply(oldMag).value,0);assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-missing');
t.dr.value=[{amount:5,types:['good']}];
const holy=opts([c(12,'slashing')],{action:aligned('good',true)});
holy.action.item.system.alignments.good=false;
assert.equal(apply(holy).value,12);
t.dr.value=[{amount:5,types:['silver']}];
for(const change of [
 o=>o.message.flags[ns][flag].schema=99,
 o=>o.message.flags[ns][flag].material.addons={},
 o=>o.message.flags[ns][flag].magic="true"
]){
 const o=opts([c(12,'slashing')],{action:melee('silver')});
 change(o);assert.equal(apply(o).value,0);
 assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-invalid');
}
for(const change of [
 o=>o.message.system.action.id='different',
 o=>o.message.system.actor='Actor.different',
 o=>o.action.item.uuid='Actor.other.Item.w',
 o=>o.message.flags[ns][flag].attackCount=2
]){
 const o=opts([c(12,'slashing')],{action:melee('silver')});
 change(o);assert.equal(apply(o).value,0);
 assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-mismatch');
}
const noLive=opts([c(12,'slashing')],{action:melee('silver')});
delete noLive.action;delete noLive.item;
assert.equal(apply(noLive).value,12,'exact native card IDs suffice after deletion');
const noIdentity=opts([c(12,'slashing')],{action:melee('silver')});
delete noIdentity.action;delete noIdentity.item;delete noIdentity.message.system;
assert.equal(apply(noIdentity).value,0);assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-mismatch');
settings.set('automaticDamageDefenses',false);
const whileOff=opts([c(12,'slashing')],{action:melee('silver')});
assert.ok(api.sourceSnapshot(whileOff.message),'capture independent of opt-in');
settings.set('automaticDamageDefenses',true);
whileOff.action.normalMaterial='steel';
assert.equal(apply(whileOff).value,12);
t.dr.value=[];t.eres.value=[{amount:5,types:['fire']}];
const oldEnergy=opts([c(12,'fire')]);delete oldEnergy.message.flags[ns][flag];
assert.equal(apply(oldEnergy).value,7);
// Natural weapons: native attack item, no name-based logic.
const natural=(enh=null,ownDR=[],subtypes=[])=>{
 const action=melee('steel',[],enh);
 action.item.type='attack';action.item.subType='natural';
 action.item.system.subType='natural';
 delete action.item.system.material;
 action.normalMaterial=null;action.addonMaterial=[];
 action.actor.system.traits.dr={value:ownDR,custom:''};
 action.actor.system.traits.creatureSubtypes.total=new Set(subtypes);
 return action;
};
const own=(...types)=>({amount:5,types,operator:true});
t.eres.value=[];
t.dr.value=[{amount:5,types:['magic']}];
assert.equal(hit(natural()),7,'mundane natural attack');
assert.equal(hit(natural(null,[own('magic')])),12,'own DR/magic qualifies natural weapon');
assert.equal(hit(natural(null,[own('epic')])),12,'own DR/epic counts as magical');
assert.equal(hit(natural(null,[own('silver')])),7,'material DR not inherited as magic');
assert.equal(hit(natural(null,[own('good')])),7,'alignment DR not inherited as magic');
assert.equal(hit(natural(1)),12,'configured enhancement +1');
const manufactured=melee();manufactured.actor.system.traits.dr={value:[own('magic')],custom:''};
assert.equal(hit(manufactured),7,'own magic DR does not enhance manufactured weapon');
const unspecified=natural();delete unspecified.actor.system.traits.dr;
assert.equal(hit(unspecified),0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-magic-bypass');
const custom=natural();custom.actor.system.traits.dr.custom='special';
assert.equal(hit(custom),0);assert.equal(hit(natural(1,[own('magic')])),12);
t.dr.value=[{amount:5,types:['alchemicalSilver']}];
assert.equal(hit(natural(null,[own('alchemicalSilver')])),7,'own DR/silver does not make claws silver');
assert.equal(hit(natural(null,[own('magic')])),7,'innate magic not a numeric enhancement');
assert.equal(hit(natural(2)),7);assert.equal(hit(natural(3)),12);
const silverClaws=natural();silverClaws.addonMaterial=['alchemicalSilver'];
assert.equal(hit(silverClaws),12,'explicit native material property');
t.dr.value=[{amount:5,types:['coldIron']}];
assert.equal(hit(natural(3)),12);
t.dr.value=[{amount:5,types:['adamantine']}];
assert.equal(hit(natural(3)),7);assert.equal(hit(natural(4)),12);
t.dr.value=[{amount:5,types:['good']}];
assert.equal(hit(natural(null,[own('good')])),7,'own DR/good is not subtype good');
assert.equal(hit(natural(null,[],['good'])),12);
assert.equal(hit(natural(4)),7);assert.equal(hit(natural(5)),12);
const naturalHoly=natural();naturalHoly.alignments.good=true;
assert.equal(hit(naturalHoly),12);
t.dr.value=[{amount:5,types:['epic']}];
assert.equal(hit(natural()),7);assert.equal(hit(natural(null,[own('epic')])),12);
assert.equal(hit(natural(null,[own('magic')])),7);
assert.equal(hit(natural(5)),0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-epic-bypass');
assert.equal(hit(natural(6)),12);
const epicNatural=natural(null,[own('epic')]);
const epicCard=opts([c(12,'slashing')],{action:epicNatural});
assert.equal(api.sourceSnapshot(epicCard.message).epic,true);
epicNatural.actor.system.traits.dr.value=[];
assert.equal(apply(epicCard).value,12,'persist innate epic from original attack');
const older=opts([c(12,'slashing')],{action:natural(null,[own('epic')])});
delete older.message.flags[ns][flag].epic;
assert.equal(api.sourceSnapshot(older.message).epic,null,'old snapshot stays valid');
assert.equal(apply(older).value,0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-epic-bypass');
const malformedEpic=opts([c(12,'slashing')],{action:natural(null,[own('epic')])});
malformedEpic.message.flags[ns][flag].epic='true';
assert.equal(apply(malformedEpic).value,0);assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-invalid');
t.dr.value=[{amount:5,types:['magic','good'],operator:false}];
assert.equal(hit(natural(null,[own('magic')],['good'])),12);
assert.equal(hit(natural(null,[own('magic')],[])),7);
t.dr.value[0].operator=true;
assert.equal(hit(natural(null,[],['good'])),12);
const magicCard=opts([c(12,'slashing')],{action:natural(null,[own('magic')])});
magicCard.action.actor.system.traits.dr.value=[];
t.dr.value=[{amount:5,types:['magic']}];
assert.equal(apply(magicCard).value,12);
assert.equal(hit(natural(null,[own('magic')]),{critical:[c(12,'slashing')]}),24);
assert.equal(hit(natural(),{half:true}),1);
// Projectiles: source selection on shared.attacks, native document identity,
 // own enhancement versus launcher, persistence and heterogeneous pairing.
const ranged=(enh=null,normal='steel')=>melee(normal,[],enh,{actionType:'rwak',isRanged:true,ammo:{type:'arrow',cost:1}});
const ammo=(action,id,dict={},bool=[],extra={})=>{
 const actor=action.actor;actor.uuid??='Actor.source';
 const doc={id,uuid:actor.uuid+'.Item.'+id,actor,type:'ammo',
  system:{subType:action.ammo.type,flags:{dictionary:dict,boolean:new Set(bool)},...extra}};
 return {hasAmmo:true,ammo:{id,document:doc}};
};
const shoot=(action,entry,extra={})=>apply(opts([c(12,'piercing')],{action,ammoEntries:[entry],...extra})).value;
t.dr.value=[{amount:5,types:['silver']}];
let bow=ranged(5,'silver'),arrow=ammo(bow,'a');
assert.equal(shoot(bow,arrow),7,'launcher silver and +5 do not transfer material bypass');
assert.equal(shoot(bow,ammo(bow,'a',{Material:'alchemicalSilver'})),12);
 // Explicit ammo service profile retains the exact stored ID in the
 // immutable card while both aliases still bypass both silver DR IDs.
 {
  const alignments={good:false,evil:false,lawful:false,chaotic:false};
  for(const criterion of ['silver','alchemicalSilver']){
   t.dr.value=[{amount:5,types:[criterion]}];
   for(const material of ['silver','alchemicalSilver','mithral','steel']){
    mod.api.ammunition={inspect:()=>({supported:true,source:'pf1ae',profile:{material,enhancement:0,magic:false,epic:false,alignments}})};
    const action=ranged(),entry=ammo(action,'silverTest');
    const card=opts([c(12,'piercing')],{action,ammoEntries:[entry]});
    assert.equal(api.sourceSnapshot(card.message).perAttack[0].material.normal,material);
    assert.equal(apply(card).value,material==='steel'?7:12);
   }
  }
  delete mod.api.ammunition;
  t.dr.value=[{amount:5,types:['silver']}];
 }
assert.equal(shoot(bow,ammo(bow,'a',{Enhancement:3})),12);
assert.equal(shoot(bow,ammo(bow,'a',{Enhancement:2})),7);
t.dr.value=[{amount:5,types:['magic']}];
assert.equal(shoot(bow,arrow),12,'magic launcher transfers magic');
bow=ranged();assert.equal(shoot(bow,ammo(bow,'a')),7);
assert.equal(shoot(bow,ammo(bow,'a',{},['Magic'])),12);
assert.equal(shoot(bow,ammo(bow,'a',{Enhancement:1})),12);
t.dr.value=[{amount:5,types:['good']}];
bow=ranged(5);assert.equal(shoot(bow,ammo(bow,'a')),7,'launcher +5 is not alignment');
bow.alignments.good=true;assert.equal(shoot(bow,ammo(bow,'a')),12);
bow.alignments.good=null;assert.equal(shoot(bow,ammo(bow,'a',{Alignment:'good'})),12);
assert.equal(shoot(bow,ammo(bow,'a',{Enhancement:5})),12);
t.dr.value=[{amount:5,types:['silver']}];
bow=ranged();arrow=ammo(bow,'a',{Material:'alchemicalSilver'});
const ordinary=ammo(bow,'b');
const mixed=opts([c(12,'piercing')],{action:bow,index:1,ammoEntries:[arrow,ordinary],chatAmmoIds:['b','a']});
assert.equal(api.sourceSnapshot(mixed.message).perAttack[1].ammoId,'a');
assert.equal(apply(mixed).value,12,'explicit chat ammo identity, not assumed ordering');
const ambiguous=opts([c(12,'piercing')],{action:bow,index:1,ammoEntries:[arrow,ordinary]});
assert.equal(apply(ambiguous).value,0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-material-bypass');
const uniform=opts([c(12,'piercing')],{action:bow,index:1,ammoEntries:[arrow,arrow],
 afterGenerate(){arrow.ammo.document.system.flags.dictionary.Material='steel';}});
assert.equal(apply(uniform).value,12,'capture before generation/consumption');
assert.equal(api.sourceSnapshot(uniform.message).perAttack[0].material.normal,'alchemicalSilver');
const badAmmo=ammo(bow,'a',{Material:'alchemicalSilver'});badAmmo.ammo.document.uuid='Actor.other.Item.a';
assert.equal(shoot(bow,badAmmo),0);
const missing=opts([c(12,'piercing')],{action:bow});
assert.equal(apply(missing).value,0);
const invalid=opts([c(12,'piercing')],{action:bow,ammoEntries:[ordinary]});
invalid.message.flags[ns][flag].perAttack=[];
assert.equal(apply(invalid).value,0);assert.equal(api.lastDiagnostic(actor).reason,'damage-source-snapshot-invalid');
const gun=ranged();gun.ammo.type='gunBullet';gun.item.system.ammo={default:'bullet'};
const bullet=ammo(gun,'bullet',{Material:'alchemicalSilver'},[],{subType:'ammo'});
bullet.ammo.document.type='loot';
assert.equal(shoot(gun,bullet),12,'PF1FR explicitly linked legacy ammo');
gun.item.system.ammo.default='other';assert.equal(shoot(gun,bullet),0);
const thrown=melee('steel',[],3,{actionType:'twak',isRanged:true});
assert.equal(hit(thrown),12,'actual thrown weapon enhancement');
assert.equal(hit(melee('alchemicalSilver',[],null,{actionType:'twak',isRanged:true})),12);
// Creature hardness versus standard object damage rules.
t.dr.value=[];t.eres.value=[];t.hardness=5;
assert.equal(hit(),7);
assert.equal(hit(melee('adamantine')),12);
assert.equal(hit(melee('steel',[],4)),7);
assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).total,15,'creature energy not halved');
assert.equal(preview([c(20,'piercing')],{material:{normal:'steel',addons:[],enhancement:0},delivery:'ranged'}).total,15);
t.hardness=20;assert.equal(hit(melee('adamantine')),0,'threshold strictly below 20');
t.hardness=5;
assert.equal(apply(opts([c(12,'slashing'),c(8,'fire')],{action:melee()})).value,15,'hardness once per event');
assert.equal(apply(opts([c(12,'slashing'),c(8,'fire')],{action:melee('adamantine')})).value,15,'energy rider still subject to hardness');
assert.equal(hit(melee(),{half:true}),1);
assert.equal(hit(melee(),{critical:[c(12,'slashing')]}),19);
t.eres.value=[{amount:3,types:['fire']}];
assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).total,12);
t.di.standard.add('fire');assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).total,0);t.di.standard.clear();
t.eres.value=[];t.dv.standard.add('fire');
assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).reason,'combined-vulnerability-hardness');t.dv.standard.clear();
actor.type='vehicle';assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).reason,'unknown-hardness-target');
actor.type='npc';
actor.flags={[ns]:{objectDamageMode:'standard'}};
assert.equal(preview([c(20,'fire')],{sourceKind:'other'}).total,5,'standard object energy half before hardness');
assert.equal(hit(),7,'standard object melee');
assert.equal(hit(melee('adamantine')),12);
assert.equal(hit(melee('steel',[],4)),7);
assert.equal(hit(melee('steel',[],null,{actionType:'twak',isRanged:true})),1,'thrown physical half');
assert.equal(hit(melee('adamantine',[],null,{actionType:'twak',isRanged:true})),6,'adamantine does not remove ranged half');
const hardBow=ranged();const hardArrow=ammo(hardBow,'a',{Material:'adamantine'});
assert.equal(shoot(hardBow,hardArrow),6);
assert.equal(shoot(hardBow,ammo(hardBow,'a')),1);
assert.equal(preview([c(20,'fire')],{sourceKind:'other',ratio:.5}).total,0,'save and object half before hardness');
assert.equal(hit(melee(),{critical:[c(12,'slashing')]}),7,'object ignores extra critical roll');
assert.equal(api.lastDiagnostic(actor).criticalIgnored,12);
assert.equal(hit(melee(),{asNonlethal:true}),0,'object nonlethal immunity');
assert.equal(preview([c(12,'slashing','precision')]).reason,'object-precision-damage');
const oldObject=opts([c(12,'slashing')],{action:melee()});delete oldObject.message.flags[ns][flag].delivery;
assert.equal(apply(oldObject).value,0);assert.equal(api.lastDiagnostic(actor).reason,'unknown-object-delivery');
delete actor.flags;
t.hardness=0;
// Explicit critical immunity is independent of native precision immunity.
// Ordinary normal and nonmultiplied damage stays; only extra column
// damage is excluded, then the remaining damage sees all other defenses.
const critOpts=()=>opts([c(8,'piercing'),c(3,'fire'),c(5,'piercing','precision')],{action:melee(),critical:[c(8,'piercing'),c(8,'piercing')]});
assert.equal(apply(critOpts()).value,32,'critical x3, without defenses');
actor.flags={[ns]:{criticalDamageImmunity:true}};
assert.equal(api.criticalImmunity(actor),true);
assert.equal(apply(critOpts()).value,16);
assert.equal(api.lastDiagnostic(actor).criticalIgnored,16);
assert.equal(api.lastDiagnostic(actor).criticalImmune,true);
assert.equal(apply(opts([c(8,'piercing')],{action:melee()})).value,8);
t.di.standard.add('precision');
assert.equal(apply(critOpts()).value,11,'both immunities remain separate');
t.dr.value=[{amount:5,types:[]}];t.eres.value=[{amount:2,types:['fire']}];
assert.equal(apply(critOpts()).value,4,'DR and ER after critical and precision exclusion');
assert.equal(apply(opts([c(8,'piercing')],{action:melee(),critical:[c(8,'piercing')],half:true})).value,0,'half normal damage before DR');
t.di.standard.clear();t.dr.value=[];t.eres.value=[];
const special=opts([c(8,'piercing')],{action:melee('steel',[],0,{damage:{critParts:[{formula:'1d10'}]}}),critical:[c(8,'piercing'),c(6,'fire')]});
assert.equal(apply(special).value,0,'critical-only effects require manual review, not silent removal');
assert.equal(api.lastDiagnostic(actor).reason,'critical-extras-require-review');
const conditional=opts([c(8,'piercing')],{action:melee('steel',[],0,{conditionals:[{id:'condition'}]}),critical:[c(8,'piercing')]});
assert.equal(apply(conditional).value,0);
assert.equal(api.lastDiagnostic(actor).reason,'critical-extras-require-review');
const oldCrit=critOpts();delete oldCrit.message.flags[ns][flag].criticalExtrasReview;
assert.equal(apply(oldCrit).value,0,'older card lacks immutable critical provenance');
assert.equal(api.lastDiagnostic(actor).reason,'critical-extras-require-review');
const nativeManual=critOpts();nativeManual.dialog=true;
assert.equal(apply(nativeManual).value,32,'native manual adjustment remains available');
delete actor.flags;
t.di.standard.add('precision');
assert.equal(apply(critOpts()).value,27,'precision immunity alone does not negate crit damage');
t.di.standard.clear();
const objectSteel={normal:'steel',addons:[],enhancement:0};
const objectArgs={hardness:5,hp:20,maxHp:20,components:[c(16,'slashing')],sourceKind:'weapon',delivery:'melee',material:objectSteel};
let projected=api.previewObject(objectArgs);
assert.equal(projected.total,11);assert.equal(projected.objectHealth.remaining,9);
assert.equal(projected.objectHealth.broken,true);assert.equal(projected.objectHealth.destroyed,false);
projected=api.previewObject({...objectArgs,components:[c(30,'slashing')]});
assert.equal(projected.objectHealth.remaining,0);assert.equal(projected.objectHealth.destroyed,true);
assert.equal(api.previewObject({...objectArgs,hp:21}).reason,'invalid-object-health');
assert.equal(api.previewObject({...objectArgs,components:[c(15,'slashing')]}).objectHealth.broken,true,'half HP threshold');
// Ability operations: native field updates, not HP or derived statistics.
const ab=mod.api.abilityDamage;
const mkAbility=(type='humanoid')=>{
 const clone=x=>JSON.parse(JSON.stringify(x));
 const a={uuid:'Actor.ability',type:'npc',system:{traits:{type,di:{standard:[],custom:[]},ci:{custom:[]}},
  abilities:Object.fromEntries(['str','dex','con','int','wis','cha'].map(k=>[k,{value:12,damage:0,drain:0,userPenalty:0,total:12}])),
  attributes:{hp:{value:40,max:40}}},flags:{},writes:0,
  toObject(){return clone({system:this.system,flags:this.flags})},
  getFlag(ns,key){return this.flags[ns]?.[key]},
  testUserPermission(){return true},
  async update(fields){this.writes++;for(const [path,value] of Object.entries(fields)){
   const keys=path.split('.');let o=this;
   for(const k of keys.slice(0,-1))o=o[k]??={};
   o[keys.at(-1)]=clone(value);
  }return this;}
 };
 return a;
};
const op=(ability,kind,amount,operation='inflict')=>({ability,kind,amount,operation});
const abp=(a,operations,extra={})=>ab.preview({actor:a,operations,...extra});
(async()=>{
 await criticalSelectorTest();
 game.user={isGM:true};
 assert.equal(settings.get('experimentalAbilityDamageTypes'),false);
 assert.equal(mod.api.damageTypes.isAvailable(),false);
 assert.equal(ab.isAvailable(),true,'script ability engine independent of legacy registry');
 const a=mkAbility();
 // Persist only explicit Boolean Actor flag, with GM permission.
 const critTarget=mkAbility();critTarget.documentName='Actor';
 critTarget.setFlag=async(n,k,v)=>{(critTarget.flags[n]??={})[k]=v;};
 assert.equal(api.criticalImmunity(critTarget),false);
 assert.equal((await api.setCriticalImmunity({actor:critTarget,enabled:true})).supported,true);
 assert.equal(api.criticalImmunity(critTarget),true);
 assert.equal((await api.setCriticalImmunity({actor:critTarget,enabled:false})).enabled,false);
 assert.equal(api.criticalImmunity(critTarget),false);
 assert.equal((await api.setCriticalImmunity({actor:critTarget,enabled:'true'})).reason,'invalid-critical-immunity-target');
 game.user={isGM:false};
 assert.equal((await api.setCriticalImmunity({actor:critTarget,enabled:true})).reason,'critical-immunity-gm-required');
 game.user={isGM:true};
 let p=abp(a,[op('str','damage',3),op('con','drain',2),op('wis','penalty',4,'set')]);
 assert.equal(p.supported,true);assert.equal(p.updates['system.abilities.str.damage'],3);
 assert.equal(p.updates['system.abilities.con.drain'],2);
 assert.equal(p.updates['system.abilities.wis.userPenalty'],4);assert.equal(a.writes,0);
 const loss=[op('str','damage',3),op('con','drain',2),op('wis','penalty',4,'set')];
 const applyAbility=(actor,operations,requestId,extra={})=>ab.apply({actor,operations,requestId,...extra});
 let q=await applyAbility(a,loss,'one');assert.equal(q.applied,true);assert.equal(a.writes,1);
 assert.equal(a.system.abilities.str.damage,3);assert.equal(a.system.abilities.con.drain,2);
 assert.equal(a.system.abilities.wis.userPenalty,4);assert.equal(a.system.attributes.hp.value,40);
 assert.equal(a.system.abilities.con.value,12);assert.equal(a.system.abilities.con.total,12);
 assert.equal((await applyAbility(a,loss.slice().reverse(),'one')).duplicate,true);assert.equal(a.writes,1);
 assert.equal((await applyAbility(a,[op('str','damage',2)],'one')).reason,'ability-request-conflict');
 q=await applyAbility(a,[op('str','damage',9,'restore'),op('con','drain',1,'restore'),op('wis','penalty',0,'set')],'two');
 assert.equal(q.applied,true);assert.equal(a.system.abilities.str.damage,0);
 assert.equal(a.system.abilities.con.drain,1);assert.equal(a.system.abilities.wis.userPenalty,0);
 assert.equal(abp(a,[op('str','penalty',2)]).reason,'invalid-ability-operations');
 assert.equal(abp(a,[op('str','damage',2),op('str','damage',1)]).reason,'invalid-ability-operations');
 assert.equal(abp(a,[op('str','damage',-1)]).reason,'invalid-ability-operations');
 assert.equal(abp(a,[op('constructor','damage',2)]).reason,'invalid-ability-operations');
 const dead=mkAbility('undead');
 p=abp(dead,[op('str','damage',3),op('wis','damage',3),op('cha','drain',2),op('dex','penalty',2,'set')]);
 assert.equal(p.rows.find(x=>x.ability==='str').immune,true);
 assert.equal(p.rows.find(x=>x.ability==='cha').immune,true);
 assert.equal(p.rows.find(x=>x.ability==='dex').immune,true);
 assert.equal(p.updates['system.abilities.wis.damage'],3,'undead mental ability damage is possible');
 const construct=mkAbility('construct');
 p=abp(construct,[op('str','damage',2),op('wis','drain',2)]);
 assert.equal(p.rows.every(x=>x.immune),true);assert.equal(Object.keys(p.updates).length,0);
 const immune=mkAbility();immune.system.traits.di.standard=['abilityDamage'];
 assert.equal(abp(immune,[op('str','damage',2)]).rows[0].immune,true);
 assert.equal(abp(immune,[op('str','drain',2)]).updates['system.abilities.str.drain'],2);
 const custom=mkAbility();custom.system.traits.di.custom=['special'];
 assert.equal(abp(custom,[op('str','damage',2)]).reason,'unverified-ability-immunity');
 assert.equal(abp(custom,[op('str','damage',2)],{confirmUnknownImmunity:true}).supported,true);
 game.user={isGM:false};
 assert.equal((await applyAbility(custom,[op('str','damage',2)],'confirm',{confirmUnknownImmunity:true})).reason,'ability-gm-confirmation-required');
 custom.testUserPermission=()=>false;
 assert.equal((await applyAbility(custom,[op('str','damage',2)],'no-owner')).reason,'ability-owner-required');
 game.user={isGM:true};
 const absent=mkAbility();absent.system.abilities.con.value=0;
 assert.equal(abp(absent,[op('con','damage',2)]).reason,'unverified-or-absent-ability');
 const unknown=mkAbility();delete unknown.system.traits.type;
 assert.equal(abp(unknown,[op('str','damage',2)]).reason,'unverified-ability-immunity');
 // Live PF1 11.11 diagnostic: race-derived prepared creature types and
 // damage/condition traits; serialized actor traits have no type field.
 {
  const prepared=(standard=[],custom=[])=>({base:[],custom,standard,total:[...standard,...custom],names:[]});
  const native=(ids,custom=[])=>{
   const target=mkAbility();delete target.system.traits.type;
   target.system.traits.creatureTypes=prepared(ids,custom);
   target.system.traits.creatureSubtypes=prepared(['aquatic']);
   target.system.traits.di=prepared();target.system.traits.ci=prepared();
   // Only the native serialized ability fields are required for writes.
   const toObject=target.toObject.bind(target);
   target.toObject=()=>{const raw=toObject();delete raw.system.traits.creatureTypes;delete raw.system.traits.creatureSubtypes;raw.system.traits.di=[];raw.system.traits.ci=[];return raw;};
   return target;
  };
  const naga=native(['aberration']);
  naga.system.abilities.str.value=20;
  const first=await applyAbility(naga,[op('str','damage',1)],'i02-first');
  assert.equal(first.applied,true);assert.equal(naga.system.abilities.str.damage,1);
  const second=await applyAbility(naga,[op('str','damage',1)],'i02-second');
  assert.equal(second.applied,true);assert.equal(naga.system.abilities.str.damage,2);
  assert.equal(naga.system.abilities.str.value,20,'native base score remains unchanged');
  assert.equal(abp(native(['humanoid']),[op('str','damage',1)]).supported,true);
  const undead=native(['undead']);
  assert.equal(abp(undead,[op('str','damage',1)]).rows[0].immune,true);
  assert.equal(abp(undead,[op('wis','damage',1)]).updates['system.abilities.wis.damage'],1);
  assert.equal(abp(undead,[op('cha','drain',1)]).rows[0].immune,true);
  const artificial=native(['construct']);
  assert.equal(abp(artificial,[op('str','damage',1),op('wis','drain',1)]).rows.every(x=>x.immune),true);
  const nativeImmune=native(['humanoid']);nativeImmune.system.traits.di=prepared(['abilityDamage']);
  assert.equal(abp(nativeImmune,[op('str','damage',1)]).rows[0].immune,true);
  const incompleteTypes=native([]);incompleteTypes.system.traits.type='humanoid';
  assert.equal(abp(incompleteTypes,[op('str','damage',1)]).reason,'unverified-ability-immunity','native empty registry is not overridden by legacy data');
  const malformed=native(['humanoid']);delete malformed.system.traits.creatureTypes.total;
  assert.equal(abp(malformed,[op('str','damage',1)]).reason,'unverified-ability-immunity');
  assert.equal(abp(native(['unknownType']),[op('str','damage',1)]).reason,'unverified-ability-immunity');
  assert.equal(abp(native(['humanoid'],['special']),[op('str','damage',1)]).reason,'unverified-ability-immunity');
  assert.equal(abp(native([],['undead']),[op('str','damage',1)]).reason,'unverified-ability-immunity','custom text cannot prove a native immunity');
  const nativeCustom=native(['humanoid']);nativeCustom.system.traits.di=prepared([],['special']);
  assert.equal(abp(nativeCustom,[op('str','damage',1)]).reason,'unverified-ability-immunity');
  nativeCustom.system.traits.di=prepared();nativeCustom.system.traits.ci=prepared([],['special']);
  assert.equal(abp(nativeCustom,[op('str','damage',1)]).reason,'unverified-ability-immunity');
  const invalidTotal=native(['humanoid']);invalidTotal.system.traits.di.total=['unknown'];
  assert.equal(abp(invalidTotal,[op('str','damage',1)]).reason,'unverified-ability-immunity');
  const nativeSets=native(['aberration']);nativeSets.system.traits.creatureTypes=prepared(new Set(['aberration']));
  nativeSets.system.traits.creatureTypes.total=new Set(['aberration']);
  assert.equal(abp(nativeSets,[op('str','damage',1)]).supported,true);
 }
 const incomplete=mkAbility();delete incomplete.system.abilities.str.damage;
 assert.equal(abp(incomplete,[op('str','damage',2)]).reason,'unverified-native-ability-field');
 settings.set('automaticDamageDefenses',false);
 assert.equal((await applyAbility(a,[op('str','damage',1)],'disabled')).reason,'ability-engine-disabled');
 settings.set('automaticDamageDefenses',true);
 ad.active=true;
 assert.equal((await applyAbility(a,[op('str','damage',1)],'conflict')).reason,'ability-engine-disabled');ad.active=false;
 const failing=mkAbility();failing.update=async()=>{throw Error('network')};
 assert.equal((await applyAbility(failing,[op('str','damage',1)],'failed')).reason,'ability-update-unconfirmed');
 const lock=mkAbility();let resolve;const normal=lock.update.bind(lock);
 lock.update=fields=>new Promise(r=>{resolve=async()=>r(await normal(fields));});
 const pending=applyAbility(lock,[op('str','damage',1)],'pending');
 assert.equal((await applyAbility(lock,[op('str','damage',1)],'busy')).reason,'ability-update-busy');
 await resolve();assert.equal((await pending).applied,true);

 // End-to-end mixed chat application: persisted exact rolls, explicit
 // adjudication, GM election, independent HP and ability receipts.
 {
  const mixed=mod.api.mixedDamage,setting='experimentalAbilityDamageTypes';
  settings.set(setting,true);
  game.user={isGM:true,id:'gm1',active:true};game.users=[game.user];
  const target=mkAbility('humanoid');
  target.system.traits.dv={standard:[],custom:[]};
  target.system.traits.eres={value:[],custom:''};
  target.system.traits.dr={value:[{amount:5,types:[]}],custom:''};
  target.hpCalls=0;
  target.applyDamage=async function(value){
   assert.equal(Number.isSafeInteger(value),true);
   this.hpCalls++;this.system.attributes.hp.value-=value;return this;
  };
  const id='pf1ae-ability-damage-str',drain='pf1ae-ability-drain-wis';
  const card=(idValue,parts,extra={})=>{
   const message=opts(parts,extra).message;
   message.id=idValue;message.uuid='ChatMessage.'+idValue;message.isContentVisible=true;
   game.messages.set(idValue,message);return message;
  };
  game.messages=new Map();
  const message=card('mixed1',[c(12,'piercing'),c(2,id),c(1,drain)],{action:melee()});
  const args={actor:target,message,index:0,critical:false,ratio:1};
  assert.equal(mixed.isAvailable(),true);
  assert.equal(mixed.preview({...args,channel:'hp'}).total,7);
  const previewAbility=mixed.preview({...args,channel:'ability'});
  assert.equal(previewAbility.supported,true);
  assert.equal(previewAbility.updates['system.abilities.str.damage'],2);
  assert.equal(previewAbility.updates['system.abilities.wis.drain'],1);
  assert.equal(target.writes,0,'preview is read-only');
  assert.equal((await mixed.apply({...args,channel:'ability'})).reason,'mixed-damage-adjudication-required');
  assert.equal((await mixed.apply({...args,channel:'ability',adjudicated:true})).applied,true);
  assert.equal(target.system.abilities.str.damage,2);
  assert.equal(target.system.abilities.wis.drain,1);
  assert.equal(target.system.attributes.hp.value,40,'ability updates do not deduct HP directly');
  assert.equal((await mixed.apply({...args,channel:'ability',adjudicated:true})).duplicate,true);
  assert.equal((await mixed.apply({...args,channel:'ability',ratio:.5,adjudicated:true})).reason,'ability-request-conflict');
  assert.equal((await mixed.apply({...args,channel:'hp',adjudicated:true})).applied,true);
  assert.equal(target.system.attributes.hp.value,33);assert.equal(target.hpCalls,1);
  assert.equal((await mixed.apply({...args,channel:'hp',ratio:.5,adjudicated:true})).duplicate,true);
  assert.equal(target.hpCalls,1);
  assert.equal(target.system.abilities.str.damage,2,'HP path cannot apply ability loss');
  // Native UI routes the same stored components, not the combined total.
  // Simulate exact PF1 data attributes and delegated click interception.
  const nativeTarget=mkAbility('humanoid');
  nativeTarget.system.traits.dv={standard:[],custom:[]};
  nativeTarget.system.traits.eres={value:[],custom:''};
  nativeTarget.system.traits.dr={value:[{amount:5,types:[]}],custom:''};
  nativeTarget.hpCalls=0;
  nativeTarget.applyDamage=target.applyDamage;
  ctx.canvas={tokens:{controlled:[{actor:nativeTarget}]}};
  const nativeCard=card('nativeMixed',[c(12,'piercing'),c(2,id)],{action:melee()});
  const nativeButton=(value,ratio='1',type='normal',index='0')=>({
   disabled:false,dataset:{action:'applyDamage',type,ratio,value:String(value)},
   closest:()=>({dataset:{index}}),events:{},
   setAttribute(){},addEventListener(name,fn,capture){assert.equal(capture,true);this.events[name]=fn;}
  });
  const click={preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
  const button=nativeButton(14);
  const root={querySelectorAll:()=>[button],append(){throw Error('obsolete panel appended');}};
  hooks.get('renderChatMessageHTML')(nativeCard,root);
  assert.equal(button.disabled,false);
  await button.events.click(click);
  assert.equal(click.prevented,true);assert.equal(click.stopped,true);
  assert.equal(nativeTarget.system.attributes.hp.value,33);
  assert.equal(nativeTarget.system.abilities.str.damage,2);
  assert.equal(nativeTarget.hpCalls,1);
  await button.events.click(click);
  assert.equal(nativeTarget.hpCalls,1);assert.equal(nativeTarget.system.abilities.str.damage,2);
  const onlyAbility=card('nativeAbility',[c(4,id)]);
  const halfButton=nativeButton(2,'0.5');
  hooks.get('renderChatMessageHTML')(onlyAbility,{querySelectorAll:()=>[halfButton]});
  await halfButton.events.click(click);
  assert.equal(nativeTarget.system.abilities.str.damage,4);
  assert.equal(nativeTarget.hpCalls,1);
  const badButton=nativeButton(99);
  hooks.get('renderChatMessageHTML')(onlyAbility,{querySelectorAll:()=>[badButton]});
  assert.equal(badButton.disabled,true);
  const nonGM=nativeButton(4);
  game.user={isGM:false,id:'player'};
  hooks.get('renderChatMessageHTML')(onlyAbility,{querySelectorAll:()=>[nonGM]});
  assert.equal(nonGM.disabled,true);game.user=game.users[0];
  const saved=card('save1',[c(3,id),c(2,id)]);
  const half={actor:target,message:saved,index:0,channel:'ability',ratio:.5,adjudicated:true};
  assert.equal(mixed.preview(half).operations[0].amount,2,'half after grouping same ability');
  assert.equal((await mixed.apply(half)).applied,true);
  assert.equal(target.system.abilities.str.damage,4);
  const negated=card('negated',[c(3,id)]);
  const none={actor:target,message:negated,index:0,channel:'ability',ratio:0,adjudicated:true};
  assert.equal((await mixed.apply(none)).applied,false);
  assert.equal((await mixed.apply({...none,ratio:1})).reason,'ability-request-conflict');
  const crit=card('crit',[c(10,'piercing'),c(2,id)],{critical:[c(10,'piercing'),c(1,id)],action:melee()});
  assert.equal(mixed.preview({actor:target,message:crit,index:0,channel:'ability'}).operations[0].amount,2);
  assert.equal(mixed.preview({actor:target,message:crit,index:0,channel:'ability',critical:true}).operations[0].amount,3,'uses evaluated extra rolls, no invented multiplier');
  assert.equal(mixed.preview({actor:target,message:crit,index:0,channel:'hp',critical:true}).total,15);
  (target.flags[ns]??={}).criticalDamageImmunity=true;
  const critImmunePlan=mixed.preview({actor:target,message:crit,index:0,channel:'hp',critical:true});
  assert.equal(critImmunePlan.total,5);
  assert.equal(critImmunePlan.criticalIgnored,10);
  assert.equal(mixed.preview({actor:target,message:crit,index:0,channel:'ability',critical:true}).operations[0].amount,3,'legacy ability adjudication unchanged');
  delete target.flags[ns].criticalDamageImmunity;
  // Restoration is independent of both damage channels and cannot
  // multiply critical rolls or heal unlisted drain/other scores.
  const restoreStr='pf1ae-ability-restore-damage-str',restoreWis='pf1ae-ability-restore-drain-wis';
  target.system.abilities.str.damage=4;target.system.abilities.wis.drain=3;
  target.system.abilities.con.damage=5;target.system.abilities.str.drain=2;
  const restoreCard=card('restore1',[c(2,restoreStr)]);
  const restoreArgs={actor:target,message:restoreCard,index:0,channel:'restore',adjudicated:true};
  assert.equal(mixed.preview(restoreArgs).updates['system.abilities.str.damage'],2);
  assert.equal(mixed.preview({...restoreArgs,critical:true}).reason,'invalid-mixed-damage-request');
  assert.equal(mixed.preview({...restoreArgs,ratio:.5}).reason,'invalid-mixed-damage-request');
  assert.equal(mixed.preview({...restoreArgs,channel:'ability'}).reason,'missing-ability-components');
  const restored=await mixed.apply(restoreArgs);
  assert.equal(restored.applied,true);assert.equal(target.system.abilities.str.damage,2);
  assert.equal(target.system.abilities.str.drain,2);assert.equal(target.system.abilities.con.damage,5);
  assert.equal((await mixed.apply(restoreArgs)).duplicate,true);
  assert.equal((await mixed.apply({...restoreArgs,restoreAll:true})).reason,'ability-request-conflict');
  const allCard=card('restoreAll',[c(1,restoreStr),c(1,restoreWis)]);
  const allArgs={...restoreArgs,message:allCard,restoreAll:true};
  assert.equal((await mixed.apply(allArgs)).applied,true);
  assert.equal(target.system.abilities.str.damage,0);assert.equal(target.system.abilities.wis.drain,0);
  assert.equal(target.system.abilities.str.drain,2);assert.equal(target.system.abilities.con.damage,5);
  assert.equal((await mixed.apply(allArgs)).duplicate,true,'saturating full restoration receipt survives changed native loss');
  const bothCard=card('bothLossRestore',[c(2,id),c(1,restoreStr)]);
  assert.equal((await mixed.apply({...restoreArgs,message:bothCard,channel:'ability'})).applied,true);
  assert.equal((await mixed.apply({...restoreArgs,message:bothCard})).applied,true);
  assert.equal(target.system.abilities.str.damage,1);
  target.statuses=new Set(['dead']);
  assert.equal((await mixed.apply({...restoreArgs,message:card('deadRestore',[c(2,restoreStr)])})).reason,'restoration-dead-target');
  target.statuses=new Set();
  const nativeGuard=opts([c(1,restoreStr)]);apply(nativeGuard);
  assert.equal(nativeGuard.value,0,'restoration roll is not HP damage');
  const dead=mkAbility('undead');
  const deadResult=await mixed.apply({actor:dead,message:saved,index:0,channel:'ability',adjudicated:true});
  assert.equal(deadResult.supported,true);assert.equal(deadResult.rows[0].immune,true);
  assert.equal(dead.system.abilities.str.damage,0);
  const unknown=mkAbility();delete unknown.system.traits.type;
  assert.equal((await mixed.apply({actor:unknown,message:saved,index:0,channel:'ability',adjudicated:true})).reason,'unverified-ability-immunity');
  const mixedPart=card('bad',[c(3,id,'piercing')]);
  assert.equal(mixed.preview({actor:target,message:mixedPart,index:0,channel:'ability'}).reason,'mixed-ability-damage-component');
  const forged={...message};
  assert.equal((await mixed.apply({...args,message:forged,channel:'ability',adjudicated:true})).reason,'invalid-mixed-card');
  game.user={isGM:true,id:'gm2',active:true};game.users.push(game.user);
  assert.equal((await mixed.apply({...args,channel:'ability',adjudicated:true})).reason,'mixed-damage-gm-required');
  game.user=game.users[0];
  const failed=card('failedHp',[c(12,'piercing'),c(2,id)],{action:melee()});
  target.applyDamage=async()=>{target.hpCalls++;throw Error('uncertain native write');};
  const hpArgs={actor:target,message:failed,index:0,channel:'hp',adjudicated:true};
  assert.equal((await mixed.apply(hpArgs)).reason,'mixed-hp-application-unconfirmed');
  const before=target.hpCalls;
  assert.equal((await mixed.apply(hpArgs)).reason,'mixed-hp-application-unconfirmed');
  assert.equal(target.hpCalls,before,'pending native HP write never retried');
  settings.set(setting,false);
  assert.equal((await mixed.apply({...args,channel:'ability',adjudicated:true})).reason,'mixed-damage-engine-disabled');
  delete game.messages;delete game.users;
  game.user={isGM:true};
 }


 // Per-source penalty ledger, with exact native manual field and existing
 // duration service. Each occurrence keeps its own deadline.
 {
  const service=mod.api.abilityPenalties;
  game.user={isGM:true,id:'gm1',active:true};game.users=[game.user];
  const target=mkAbility('humanoid');target.documentName='Actor';
  target.system.abilities.str.userPenalty=1;
  const timers=new Map();let sequence=0;
  ctx.foundry={utils:{randomID:()=>'t'+(++sequence)}};
  ctx.fromUuid=async uuid=>uuid===target.uuid?target:null;
  mod.api.duration={
   isAvailable:()=>true,listTimers:()=>[...timers.values()],
   async schedule(data){timers.set(data.id,{...data,remainingSeconds:6*data.duration.value,due:false});return data.id;},
   async cancelTimer(id){timers.delete(id);}
  };
  const make=(id,amount,sourceKey='ray',value=2,extra={})=>({actor:target,id,sourceKey,ability:'str',amount,duration:{value,unit:'rounds'},...extra});
  assert.equal(service.isAvailable(),true);
  assert.equal(service.preview(make('weak',2)).after,3);
  assert.equal(target.writes,0);
  const weak=await service.apply(make('weak',2));assert.equal(weak.applied,true);
  const strong=await service.apply(make('strong',4,'ray',1));assert.equal(strong.applied,true);
  assert.equal(target.system.abilities.str.userPenalty,5,'same group keeps maximum');
  const other=await service.apply(make('other',2,'curse'));assert.equal(other.applied,true);
  assert.equal(target.system.abilities.str.userPenalty,7,'different groups add');
  assert.equal((await service.apply(make('other',2,'curse'))).duplicate,true);
  assert.equal((await service.apply(make('other',3,'curse'))).reason,'penalty-source-conflict');
  assert.equal(abp(target,[op('str','penalty',0,'set')]).reason,'managed-ability-penalty');
  assert.equal(target.system.abilities.str.damage,0);assert.equal(target.system.abilities.str.drain,0);
  assert.equal(target.system.abilities.str.value,12);
  assert.equal(service.list(target).entries.length,3);
  const expiry=timers.get(strong.timerId);
  await service._expireTimer({...expiry,id:'ability-penalty:wrong'});
  assert.equal(target.system.abilities.str.userPenalty,7,'wrong timer cannot expire a source');
  await service._expireTimer(expiry);timers.delete(strong.timerId);
  assert.equal(target.system.abilities.str.userPenalty,5,'weaker source resumes');
  assert.equal((await service.apply(make('strong',4,'ray',1))).duplicate,true,'expired request not reapplied');
  target.system.abilities.str.userPenalty=6;
  assert.equal(service.list(target).entries.every(e=>e.manualConflict),true);
  assert.equal((await service.remove({actor:target,id:'other'})).reason,'manual-penalty-conflict');
  await assert.rejects(service._expireTimer(timers.get(weak.timerId)),/manual-penalty-conflict/);
  assert.equal((await service.rebase({actor:target,ability:'str',baseline:2,confirmed:true})).after,6);
  assert.equal((await service.remove({actor:target,id:'other'})).after,4);
  assert.equal(timers.has(other.timerId),false);
  settings.set('automaticDamageDefenses',false);
  await service._expireTimer(timers.get(weak.timerId));timers.delete(weak.timerId);
  assert.equal(target.system.abilities.str.userPenalty,2,'manual baseline preserved even with damage engine disabled');
  settings.set('automaticDamageDefenses',true);
  assert.equal(service.list(target).entries.length,0);
  assert.equal(service.preview(make('floor',20)).reason,'penalty-floor-requires-review');
  assert.equal(service.preview(make('bad',1,'x',0)).reason,'invalid-penalty-source');
  target.system.traits.di.standard=['abilityPenalty'];
  assert.equal((await service.apply(make('immune',2))).immune,true);assert.equal(timers.size,0);
  target.system.traits.di.standard=[];
  const uncertain=target.update.bind(target);
  target.update=async()=>{throw Error('uncertain');};
  assert.equal((await service.apply(make('uncertain',1))).reason,'penalty-update-unconfirmed');
  assert.equal(timers.size,1,'orphan timer preserved after uncertain write');
  target.update=uncertain;
  await service._expireTimer([...timers.values()][0]);timers.clear();
  assert.equal(target.system.abilities.str.userPenalty,2);
  game.user={isGM:false,id:'player'};
  assert.equal((await service.apply(make('denied',1))).reason,'penalty-engine-disabled');
  delete mod.api.duration;delete game.users;delete ctx.fromUuid;delete ctx.foundry;
  game.user={isGM:true};
 }


 // Ability damage threshold != ability drain zero, and penalties do not
 // make a creature unconscious or dead. Use the observed prepared
 // undrained native score rather than a guessed derived modifier.
 {
  const service=mod.api.abilityThresholds,setting='automaticAbilityThresholds';
  const native=(id,statuses=[])=>({id,name:id,texture:'icons/svg/aura.svg',statuses});
  const registry=new Map([['unconscious',native('unconscious',['helpless'])],
   ['immobilized',native('immobilized')],['dead',native('dead')]]);
  ctx.pf1={registry:{conditions:registry}};
  mod.api.healthConditions={nativeRouterAvailable:()=>true};
  game.user={isGM:true,id:'gm1',active:true};game.users=[game.user];
  const target=mkAbility('humanoid');target.documentName='Actor';target.name='Threshold';
  for(const a of Object.values(target.system.abilities))a.undrained=12;
  const base=target.system.abilities;
  target.effects=[];target.statuses=new Set();let nextEffect=0;
  let deathCalls=0;
  const refresh=()=>{
   target.statuses=new Set([...target.effects].filter(e=>!e.disabled).flatMap(e=>[...e.statuses]));
  };
  const makeEffect=data=>{
   const e={...data,id:'e'+(++nextEffect),parent:target,statuses:new Set(data.statuses),
    getFlag(scope,key){return this.flags?.[scope]?.[key];}};
   target.effects.push(e);refresh();return e;
  };
  target.getConditionImmunities=()=>new Set();
  target.createEmbeddedDocuments=async(kind,rows)=>{assert.equal(kind,'ActiveEffect');return rows.map(makeEffect);};
  target.deleteEmbeddedDocuments=async(kind,ids)=>{assert.equal(kind,'ActiveEffect');target.effects=target.effects.filter(e=>!ids.includes(e.id));refresh();};
  target.setCondition=async(id,options)=>{assert.equal(id,'dead');assert.equal(options.overlay,true);
   deathCalls++;makeEffect({statuses:['dead'],flags:{}});};
  assert.equal(settings.get(setting),false);
  base.str.damage=12;
  assert.equal(service.preview(target).wanted[0],'unconscious');
  assert.equal((await service.reconcile(target)).reason,'ability-thresholds-unavailable');
  settings.set(setting,true);
  assert.equal(service.isAvailable(),true);
  const external=makeEffect({statuses:['unconscious','helpless'],flags:{},origin:'Actor.other.Item.sleep'});
  let result=await service.reconcile(target);
  assert.equal(result.supported,true);assert.equal(result.created[0],'unconscious');
  assert.equal(target.effects.length,2);
  const owned=target.effects.find(e=>e!==external);
  assert.equal(service._protectedStatus(owned,target),'unconscious');
  assert.equal(service._protectedStatus(external,target),null);
  assert.equal((await service.reconcile(target)).created.length,0);
  base.wis.damage=12;base.str.damage=11;
  assert.equal((await service.reconcile(target)).removed,0,'another threshold preserves unconsciousness');
  base.wis.damage=0;
  assert.equal((await service.reconcile(target)).removed,1);
  assert.equal(target.effects.length,1);assert.equal(target.effects[0],external);
  assert.equal(target.statuses.has('unconscious'),true,'external source preserved');
  base.str.damage=0;
  base.dex.drain=12;base.dex.total=0;
  assert.deepEqual([...service.preview(target).wanted],['immobilized']);
  result=await service.reconcile(target);
  assert.equal(result.created[0],'immobilized');
  assert.equal(target.statuses.has('paralyzed'),false);
  base.dex.drain=0;base.dex.total=12;base.dex.damage=12;
  result=await service.reconcile(target);
  assert.equal(result.created[0],'unconscious','Dex damage uses unconscious threshold');
  assert.equal(target.statuses.has('immobilized'),false);
  base.dex.damage=0;base.dex.userPenalty=25;
  result=await service.reconcile(target);
  assert.equal(result.rows.find(row=>row.ability==='dex').penaltyExceedsLimit,true);
  assert.equal(result.rows.find(row=>row.ability==='dex').penaltyLimit,11);
  assert.equal(result.wanted.length,0);assert.equal(deathCalls,0);
  assert.equal(base.dex.userPenalty,25,'diagnostic does not rewrite manual penalties');
  base.dex.userPenalty=0;
  base.con.value=0;base.con.undrained=0;base.con.total=0;
  assert.equal(service.preview(target).dead,false,'nonability is not death');
  base.con.value=12;base.con.undrained=12;base.con.total=8;base.con.drain=4;base.con.damage=8;
  result=await service.reconcile(target);
  assert.equal(result.dead,true);assert.equal(deathCalls,1);assert.equal(target.statuses.has('dead'),true);
  assert.equal(target.system.attributes.hp.value,40,'death does not invent an HP delta');
  base.con.drain=0;base.con.damage=0;base.con.total=12;
  result=await service.reconcile(target);assert.equal(result.dead,false);
  assert.equal(deathCalls,1);assert.equal(target.statuses.has('dead'),true,'restoring score is not resurrection');
  base.str.damage=12;delete base.str.undrained;
  assert.equal(service.preview(target).reason,'unverified-ability-threshold');
  assert.equal((await service.reconcile(target)).supported,false);
  assert.equal(target.effects.includes(external),true);
  settings.set(setting,false);
  delete mod.api.healthConditions;delete ctx.pf1;delete game.users;
  game.user={isGM:true};
 }

 console.log('PASS ability damage, mixed chat, source penalties and critical thresholds: native fields, immunity, independent application, stacking, expiration and receipts');
})().catch(error=>{console.error(error);process.exitCode=1;});
console.log('PASS damage resolution: native traits, material DR, per-hit maximum RD/ER, immunity, vulnerability, ratio, conflict, manual fallback');
