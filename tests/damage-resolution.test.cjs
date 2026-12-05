'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',mod={active:true,api:{}},ad={active:false},hooks=new Map(),settings=new Map([['genericEnabled',true]]);
const warnings=[],game={release:{generation:13},system:{id:'pf1',version:'11.11'},i18n:{lang:'fr'},
 modules:new Map([[ns,mod],['pf1-automate-damage',ad]]),
 settings:{register(_n,k,o){if(!settings.has(k))settings.set(k,o.default)},get(_n,k){return settings.get(k)},async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
// PF1 11.11 registry entry contract from module/registry/damage-types.mjs.
const nativeDamageTypes=new Map();
for(const [category,ids] of [['physical',['slashing','piercing','bludgeoning']],['energy',['acid','cold','electric','fire','sonic']],['misc',['untyped','force','positive','negative','precision','nonlethal','areaOfEffect']]]){
 for(const id of ids)nativeDamageTypes.set(id,{id,category,isModifier:['precision','nonlethal','areaOfEffect'].includes(id),resist:id!=='untyped'});
}
const ctx={game,pf1:{registry:{damageTypes:nativeDamageTypes}},console,setTimeout,ui:{notifications:{warn:m=>warnings.push(m)}},Hooks:{once:(n,fn)=>hooks.set(n,fn),on:(n,fn)=>hooks.set(n,fn)}};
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
// No native registry, compatibility setting or mixed-card hooks remain.
assert.equal(hooks.has('pf1RegisterDamageTypes'),false);
assert.equal(settings.has('experimentalAbilityDamageTypes'),false);
assert.equal(mod.api.damageTypes,undefined);
assert.equal(mod.api.mixedDamage,undefined);
assert.equal(typeof hooks.get('renderChatMessageHTML'),'function');
assert.equal(typeof hooks.get('renderChatMessage'),'function');
// Free text is a native HP damage label, not an ability damage operation.
assert.equal(preview([c(2,'Free label')]).total,2);
assert.equal(preview([c(2,'positive')]).reason,'positive-negative-damage-review');
{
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
    // Dots inside attribute selectors are literal values, not CSS classes.
    const outsideAttributes=s.replace(/\[[^\]]*\]/g,'');
    for(const m of outsideAttributes.matchAll(/\.([\w-]+)/g))if(!this.className.split(/\s+/).includes(m[1]))return false;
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
  // One independent checkbox below damage immunities, no native trait
  // edits, selector injection, duplicate label, or native form submission.
  criticalSelectorTest=async()=>{
   const beforeUser=game.user;
   const target={documentName:'Actor',uuid:'Actor.crit',type:'npc',
    system:{traits:{di:{standard:['precision'],total:['precision'],names:['Précision'],custom:[]}}},
    flags:{[ns]:{criticalDamageImmunity:true}},writes:0,
    getFlag(n,k){return this.flags[n]?.[k]},
    async setFlag(n,k,v){this.writes++;(this.flags[n]??={})[k]=v;}};
   const mark='[data-pf1ae-critical-immunity]',check='[data-pf1ae-critical-immunity-checkbox]';
   const render=hooks.get('renderActorSheet');
   const make=(layout='trait',actor=target)=>{
    const root=new El('form'),row=new El('div',layout==='trait'?'trait':''),
     head=new El('h4','',{'data-tooltip':'@traits.di.total'}),
     list=new El('ul','traits-list'),native=new El('li','tag'),edit=new El('a','trait-selector'),
     other=new El('div','',{'data-tooltip':'@traits.dv.total'});
    native.textContent='Précision';list.append(native);
    if(layout==='direct')row.setAttribute('data-tooltip','@traits.di.total');
    else row.append(head);
    row.append(edit,list);root.append(row,other);
    const app={actor,element:root,rendered:true};
    return {root,row,head,list,native,edit,other,app,
     panel:()=>root.querySelector(mark),checkbox:()=>root.querySelector(check)};
   };
   game.user={isGM:true};
   const f=make();target.apps={1:f.app};render(f.app,f.root);
   assert.equal(api.criticalImmunitySheetDiagnostic().status,'rendered');
   assert.equal(f.checkbox().checked,true);
   assert.equal(f.checkbox().disabled,false);
   assert.equal(f.checkbox().getAttribute('name'),null);
   assert.equal(f.row.nextElementSibling,f.panel());
   assert.equal(f.panel().nextElementSibling,f.other);
   assert.equal(f.row.querySelector(mark),null);
   assert.equal(f.list.children.length,1);
   assert.equal(f.list.children[0],f.native);
   assert.equal(f.row.children[1],f.edit);
   const originalPanel=f.panel();render(f.app,f.root);
   assert.equal(f.panel(),originalPanel,'idempotent render');
   assert.equal(f.root.querySelectorAll(mark).length,1);
   const before=JSON.stringify(target.system.traits.di);
   const event={stopPropagation(){this.stopped=true;}};
   f.checkbox().checked=false;await f.checkbox().events.change(event);
   assert.equal(event.stopped,true);
   assert.equal(api.criticalImmunity(target),false);
   assert.equal(f.checkbox().checked,false,'unchecked control stays visible');
   assert.equal(target.writes,1);
   assert.equal(JSON.stringify(target.system.traits.di),before);
   const reopened=make('sibling');target.apps={2:reopened.app};
   render(reopened.app,reopened.root);
   assert.equal(reopened.row.nextElementSibling,reopened.panel(),'sibling layout without known trait class');
   assert.equal(reopened.checkbox().checked,false);
   const siblingPanel=reopened.panel();render(reopened.app,reopened.root);
   assert.equal(reopened.panel(),siblingPanel,'sibling layout retains control on repeated renders');
   reopened.checkbox().checked=true;await reopened.checkbox().events.change(event);
   assert.equal(api.criticalImmunity(target),true);
   assert.equal(target.writes,2);
   target.flags[ns].criticalDamageImmunity=false;
   hooks.get('updateActor')(target,{flags:{[ns]:{criticalDamageImmunity:false}}});
   assert.equal(reopened.checkbox().checked,false);
   target.flags[ns].criticalDamageImmunity=true;
   hooks.get('updateActor')(target,{['flags.'+ns+'.criticalDamageImmunity']:true});
   assert.equal(reopened.checkbox().checked,true);
   const original=target.setFlag;
   target.setFlag=async()=>{throw Error('refused')};
   reopened.checkbox().checked=false;await reopened.checkbox().events.change(event);
   assert.equal(reopened.checkbox().checked,true,'failed save reverts to persisted flag');
   target.setFlag=original;
   const direct=make('direct');render(direct.app,direct.root);
   assert.equal(direct.row.nextElementSibling,direct.panel());
   // Real PF1 11.11 AltNPCSheetPF trait markup from user diagnostic.
   // No literal @traits.di.total attribute; hardness precedes vulnerability.
   const liveRoot=new El('form'),traits=new El('div','traits flexcol'),
    immunity=new El('div','form-group damage-immunity inactive',{'data-tooltip-extended':'damageImmunity'}),
    liveLabel=new El('label'),liveList=new El('ul','traits-list tag-list'),
    liveEdit=new El('a','trait-selector',{'data-for':'system.traits.di','data-options':'damageTypes','data-resist':'true'}),
    hardness=new El('div','form-group hardness inactive',{'data-tooltip-extended':'hardness'}),
    vulnerability=new El('div','form-group damage-vulnerability inactive',{'data-tooltip-extended':'damageVulnerability'}),
    vulnEdit=new El('a','trait-selector',{'data-for':'system.traits.dv','data-options':'damageTypes'}),
    condition=new El('div','form-group condition-immunity inactive',{'data-tooltip-extended':'conditionImmunity'});
   immunity.append(liveLabel,liveList,liveEdit);vulnerability.append(vulnEdit);
   traits.append(immunity,hardness,vulnerability,condition);liveRoot.append(traits);
   const liveApp={actor:target,element:liveRoot,rendered:true,constructor:{name:'AltNPCSheetPF'}};
   target.apps={3:liveApp};render(liveApp,liveRoot);
   const livePanel=liveRoot.querySelector(mark);
   assert.ok(livePanel,'real extended-tooltip layout');
   const liveControl=livePanel.querySelector(check),liveControlLabel=liveControl.parentElement;
   assert.equal(liveControlLabel.style.gridColumn,'1 / -1','span all Alt Sheet inner grid columns');
   assert.equal(liveControlLabel.style.whiteSpace,'nowrap');
   assert.equal(liveControlLabel.style.flexWrap,'nowrap');
   assert.equal(liveControlLabel.style.maxWidth,'none');
   assert.equal(liveControlLabel.children[0].textContent,'Immunité aux coups critiques');
   assert.equal(liveControlLabel.children[0].style.whiteSpace,'nowrap');
   assert.equal(liveControlLabel.children[1],liveControl,'checkbox follows the native-style label');
   assert.equal(liveControl.style.flex,'0 0 auto');
   assert.equal(immunity.nextElementSibling,livePanel);
   assert.equal(livePanel.nextElementSibling,hardness);
   assert.equal(liveRoot.querySelectorAll(mark).length,1,'row and edit link deduplicated');
   assert.equal(liveRoot.querySelector(check).checked,true);
   render(liveApp,liveRoot);
   assert.equal(liveRoot.querySelector(mark),livePanel);
   target.flags[ns].criticalDamageImmunity=false;
   hooks.get('updateActor')(target,{flags:{[ns]:{criticalDamageImmunity:false}}});
   assert.equal(liveRoot.querySelector(check).checked,false);
   target.flags[ns].criticalDamageImmunity=true;
   hooks.get('updateActor')(target,{flags:{[ns]:{criticalDamageImmunity:true}}});
   assert.equal(liveRoot.querySelector(check).checked,true);
   // Exact data-for anchor also works if a sheet omits extended tooltip.
   immunity.attrs['data-tooltip-extended']=undefined;
   render(liveApp,liveRoot);
   assert.equal(immunity.nextElementSibling,livePanel);
   assert.equal(liveRoot.querySelectorAll(mark).length,1);
   const wrong=new El('form');wrong.append(new El('div','',{'data-tooltip':'@traits.ci.total'}));
   render({actor:target,element:wrong},wrong);
   assert.equal(wrong.querySelector(mark),null);
   assert.equal(api.criticalImmunitySheetDiagnostic().status,'native-immunity-summary-not-found');
   const item=make('trait',{...target,documentName:'Item'});render(item.app,item.root);
   assert.equal(item.panel(),null);
   assert.equal(hooks.has('renderActorTraitSelector'),false);
   assert.equal(hooks.has('renderTraitSelector'),false);
   assert.equal(api.criticalImmunitySelectorDiagnostic,undefined);
   assert.equal(api.criticalImmunitySummaryDiagnostic,undefined);
   game.user={isGM:false};
   const view=make();render(view.app,view.root);
   assert.equal(view.checkbox().checked,true);
   assert.equal(view.checkbox().disabled,true);
   view.checkbox().checked=false;await view.checkbox().events.change(event);
   assert.equal(view.checkbox().checked,true);
   assert.equal(target.writes,2);
   game.user={isGM:true};
   const locked=make();locked.app.isEditable=false;render(locked.app,locked.root);
   assert.equal(locked.checkbox().disabled,true);
   game.user=beforeUser;
  };
  // Independently retained viewport scrolling; no native controls changed.
  const form=new El('form','damage-type-selector'),window=new El('section','window-content'),
    body=new El('section','form-body'),header=new El('header','window-header'),footer=new El('footer','form-footer');
  form.append(header,window);window.append(body,footer);
  const tile=new El('div','damage-type',{'data-action':'toggleDamageType','data-id':'slashing'});
  body.append(tile);
  const renderSelector=hooks.get('renderDamageTypeSelector');
  const app={constructor:{name:'DamageTypeSelector'},window:{content:window},element:form};
  renderSelector(app,window);
  assert.equal(form.style.maxHeight,'calc(100dvh - 8px)');
  assert.equal(body.style.overflowY,'auto');
  assert.equal(footer.style.flexShrink,'0');
  assert.equal(tile.hidden,false);
  assert.equal(body.children.length,1);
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
assert.equal(preview([c(3,'fire'),c(3,'cold')],{ratio:.5}).total,2,'each instance rounded independently');
assert.equal(preview([c(3,'fire'),c(3,'fire')],{ratio:.5}).total,2,'same type instances floor before grouping');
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
assert.equal(preview([c(7,'fire','nonlethal')]).asNonlethal,true);
assert.equal(preview([c(7,'fire','nonlethal')]).total,7);
assert.equal(preview([c(7,'fire','nonlethal')],{asNonlethal:true}).total,7);
t.di.standard.add('nonlethal');assert.equal(preview([c(7,'slashing')],{asNonlethal:true}).total,0);t.di.standard.clear();
// Mixed tracks use the same evaluated hit and never double-charge defenses.
{
 const mixed=(parts,extra={})=>api.previewMixed({actor,components:parts,sourceKind:'weapon',magic:false,...extra});
 const parts=[c(8,'piercing'),c(6,'fire','nonlethal')];
 let result=mixed(parts);
 assert.equal(result.lethal,8);assert.equal(result.nonlethal,6);assert.equal(result.total,14);
 t.dr.value=[{amount:3,types:[]}];t.eres.value=[{amount:2,types:['fire']}];
 result=mixed(parts);assert.equal(result.lethal,5);assert.equal(result.nonlethal,4);
 assert.equal(result.total,9);assert.equal(result.damageReduction,3);
 let shared=mixed([c(8,'piercing'),c(6,'piercing','nonlethal')]);
 assert.equal(shared.lethal,5);assert.equal(shared.nonlethal,6);assert.equal(shared.damageReduction,3);
 shared=mixed([c(8,'fire'),c(6,'fire','nonlethal')]);
 assert.equal(shared.lethal,6);assert.equal(shared.nonlethal,6);
 assert.equal(shared.channels.lethal.components[0].resistance,2);
 assert.equal(shared.channels.nonlethal.components[0].resistance,0);
 // Defense exhausts lethal damage first, then spills into nonlethal;
 // reverse input ordering must not change the health-track result.
 t.dr.value=[{amount:5,types:[]}];
 shared=mixed([c(6,'piercing','nonlethal'),c(10,'piercing')]);
 assert.equal(shared.lethal,5);assert.equal(shared.nonlethal,6);assert.equal(shared.total,11);
 shared=mixed([c(6,'piercing','nonlethal'),c(2,'piercing')]);
 assert.equal(shared.lethal,0);assert.equal(shared.nonlethal,3);assert.equal(shared.damageReduction,5);
 t.eres.value=[{amount:5,types:['fire']}];
 shared=mixed([c(6,'fire','nonlethal'),c(2,'fire')]);
 assert.equal(shared.lethal,0);assert.equal(shared.nonlethal,3);
 assert.equal(shared.channels.lethal.components[0].resistance,2);
 assert.equal(shared.channels.nonlethal.components[0].resistance,3);
 // Different physical bypass results remain genuinely ambiguous.
 t.dr.value=[{amount:5,types:['slashing']}];
 assert.equal(mixed([c(10,'slashing'),c(6,'piercing','nonlethal')]).reason,'mixed-physical-damage');
 t.dr.value=[];t.eres.value=[];
 assert.equal(mixed(parts,{ratio:.5}).total,7);
 let half=mixed([c(5,'piercing'),c(3,'fire','nonlethal')],{ratio:.5});
 assert.equal(half.lethal,2);assert.equal(half.nonlethal,1);assert.equal(half.total,3);
 half=mixed([c(3,'piercing','nonlethal'),c(5,'piercing')],{ratio:.5});
 assert.equal(half.lethal,2);assert.equal(half.nonlethal,1);assert.equal(half.total,3);
 half=mixed([c(1,'fire'),c(1,'cold'),c(1,'fire','nonlethal'),c(3,'cold','nonlethal')],{ratio:.5});
 assert.equal(half.lethal,0);assert.equal(half.nonlethal,1);assert.equal(half.total,1);
 t.dv.standard.add('fire');
 const vulnerable=mixed([c(1,'fire'),c(1,'fire','nonlethal')]);
 assert.equal(vulnerable.lethal,1);assert.equal(vulnerable.nonlethal,1);assert.equal(vulnerable.total,2);
 assert.equal(preview([c(1,'fire'),c(1,'fire')]).total,2,'vulnerability per instance');
 t.dv.standard.clear();
 t.di.standard.add('nonlethal');result=mixed(parts);
 assert.equal(result.lethal,8);assert.equal(result.nonlethal,0);assert.equal(result.nonlethalIgnoredRaw,6);
 t.di.standard.clear();
 t.di.standard.add('precision');result=mixed([c(8,'piercing'),c(6,'fire','nonlethal','precision')]);
 assert.equal(result.lethal,8);assert.equal(result.nonlethal,0);assert.equal(result.precisionIgnoredRaw,6);
 t.di.standard.clear();
 t.hardness=5;
 assert.equal(mixed(parts).reason,'unknown-hardness-bypass','unknown material still requires adjudication');
 const steel={normal:'steel',addons:[],enhancement:0};
 const hardened=mixed(parts,{material:steel});
 assert.equal(hardened.lethal,3);assert.equal(hardened.nonlethal,6);assert.equal(hardened.hardnessReduction,5);
 const overflow=mixed([c(6,'fire','nonlethal'),c(2,'piercing')],{material:steel});
 assert.equal(overflow.lethal,0);assert.equal(overflow.nonlethal,3);assert.equal(overflow.hardnessReduction,5);
 const adamantine={normal:'adamantine',addons:[],enhancement:0};
 const bypass=mixed(parts,{material:adamantine});
 assert.equal(bypass.supported,true);assert.equal(bypass.lethal,8);assert.equal(bypass.nonlethal,1);
 t.hardness=0;
 assert.equal(mixed(parts,{asNonlethal:true}).reason,'mixed-global-nonlethal-override');
}
// Registered types derive categories dynamically. No PF1AE registry,
// no localized-name inference, and no guessing free-text categories.
{
 const add=(id,category,isModifier=false)=>nativeDamageTypes.set(id,{id,category,isModifier,resist:true});
 add('test-energy','energy');add('test-physical','physical');add('test-misc','misc');add('test-modifier','misc',true);
 try{
  assert.equal(preview([c(10,'test-energy')]).total,10);
  t.eres.value=[{amount:3,types:['test-energy']}];
  assert.equal(preview([c(5,'test-energy'),c(5,'test-energy')]).total,7);
  assert.equal(preview([c(10,'test-energy')],{exceptions:{ignoreResistance:['test-energy']}}).total,10);
  assert.equal(preview([c(10,'Libre')]).reason,'uncategorized-custom-resistance');
  t.eres.value=[];
  t.dv.standard.add('test-energy');
  assert.equal(preview([c(5,'test-energy'),c(3,'test-energy')]).total,11);
  t.dv.standard.clear();
  t.dr.value=[{amount:5,types:[]}];
  assert.equal(preview([c(10,'test-physical')]).total,5);
  assert.equal(preview([c(10,'Libre')]).reason,'untyped-with-damage-reduction');
  t.dr.value=[{amount:5,types:['test-physical']}];
  assert.equal(preview([c(10,'test-physical','piercing')]).total,10);
  t.dr.value=[];
  t.di.standard.add('test-misc');
  assert.equal(preview([c(10,'test-misc')]).total,0);
  t.di.standard.clear();
  t.di.custom=new Set(['Libre']);
  assert.equal(preview([c(10,'Libre')]).total,0);
  assert.equal(preview([c(10,'Libre')],{exceptions:{ignoreImmunity:['Libre']}}).total,10);
  assert.equal(preview([c(10,'libre')]).reason,'custom-damage-trait');
  t.di.custom=[];
  t.dv.custom=new Set(['Libre']);
  assert.equal(preview([c(10,'Libre')]).reason,'non-energy-vulnerability');
  t.dv.custom=[];
  t.hardness=5;
  assert.equal(preview([c(10,'Libre')]).reason,'uncategorized-custom-hardness');
  assert.equal(preview([c(10,'Libre')],{exceptions:{ignoreHardness:['Libre']}}).total,10);
  t.hardness=0;
  assert.equal(preview([c(10,'test-energy','test-modifier')]).total,10);
  t.di.standard.add('test-modifier');
  assert.equal(preview([c(10,'test-energy','test-modifier')]).reason,'modifier-tag-defense');
  t.di.standard.clear();
  assert.equal(preview([c(10,'test-energy','fire')]).reason,'mixed-or-unsupported-damage-type');
  assert.equal(preview([c(3,'test-energy'),c(3,'test-energy')],{ratio:.5}).total,2);
  t.eres.value=[{amount:5,types:['test-energy']}];
  const mixed=api.previewMixed({actor,components:[c(6,'test-energy','nonlethal'),c(10,'test-energy')]});
  assert.equal(mixed.lethal,5);assert.equal(mixed.nonlethal,6);
  t.eres.value=[];
  // A free label with '+' must never collapse into a hybrid type group.
  t.di.standard.add('piercing');t.di.standard.add('slashing');
  assert.equal(preview([c(5,'piercing','slashing'),c(6,'piercing+slashing')]).total,6);
  t.di.standard.clear();
  const saved=ctx.pf1;delete ctx.pf1;
  assert.equal(preview([c(10,'fire')]).reason,'native-damage-registry-unavailable');
  ctx.pf1=saved;
 }finally{
  for(const id of ['test-energy','test-physical','test-misc','test-modifier'])nativeDamageTypes.delete(id);
  t.dr.value=[];t.eres.value=[];t.di.standard.clear();t.dv.standard.clear();t.di.custom=[];t.dv.custom=[];t.hardness=0;
 }
}
// Defense exceptions are explicit native IDs; never modify actor traits.
{
 const before=JSON.stringify(t);
 t.di.standard.add('fire');t.di.standard.add('precision');
 let q=preview([c(8,'fire'),c(6,'piercing','precision')],{exceptions:{ignoreImmunity:['fire']}});
 assert.equal(q.total,8);assert.equal(q.precisionIgnoredRaw,6);
 q=preview([c(8,'fire'),c(6,'piercing','precision')],{exceptions:{ignoreImmunity:['precision']}});
 assert.equal(q.total,6);assert.equal(t.di.standard.has('fire'),true);
 t.di.standard.clear();
 t.eres.value=[{amount:5,types:['fire']},{amount:3,types:['cold']}];
 q=preview([c(8,'fire'),c(8,'cold')],{exceptions:{ignoreResistance:['fire']}});
 assert.equal(q.total,13);
 assert.equal(preview([c(8,'fire')]).total,3);
 t.eres.value=[];t.dv.standard.add('fire');
 assert.equal(preview([c(8,'fire')],{exceptions:{ignoreVulnerability:['fire']}}).total,8);
 assert.equal(preview([c(8,'fire')]).total,12);t.dv.standard.clear();
 t.dr.value=[{amount:5,types:[]}];
 assert.equal(preview([c(8,'piercing')],{exceptions:{ignoreDamageReduction:true}}).total,8);
 assert.equal(preview([c(8,'piercing'),c(8,'slashing')],{exceptions:{ignoreDamageReduction:['piercing']}}).total,11);
 assert.equal(preview([c(8,'piercing','slashing')],{exceptions:{ignoreDamageReduction:['piercing']}}).total,8);
 t.dr.value=[];t.hardness=5;
 assert.equal(preview([c(8,'piercing')],{exceptions:{ignoreHardness:true}}).total,8);
 assert.equal(preview([c(8,'piercing'),c(6,'fire')],{exceptions:{ignoreHardness:['piercing']}}).total,9);
 t.hardness=0;
 assert.equal(preview([c(8,'fire')],{exceptions:{ignoreImmunity:['not-a-type']}}).reason,'invalid-defense-exceptions');
 assert.equal(preview([c(8,'fire')],{exceptions:{ignoreResistance:true}}).reason,'invalid-defense-exceptions');
 assert.equal(preview([c(8,'fire')],{exceptions:{typo:true}}).reason,'invalid-defense-exceptions');
 t.di.custom=['custom defense'];assert.equal(preview([c(8,'fire')],{exceptions:{ignoreImmunity:['fire']}}).reason,'custom-damage-trait');t.di.custom=[];
 assert.equal(JSON.stringify(t),before,'traits unchanged after restoring fixture');
}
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
const oddPrecision=preview([c(5,'piercing','precision'),c(3,'piercing')],{ratio:.5});
assert.equal(oddPrecision.total,1,'immune precision cannot lend fractional half damage');
assert.equal(oddPrecision.incoming,3);assert.equal(oddPrecision.precisionReduction,2);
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
// Explicitly reserved ability IDs never enter the ordinary HP engine.
assert.equal(preview([c(3,'pf1ae-ability-damage-str')]).reason,'ability-damage-separate-application');
assert.equal(preview([c(3,'pf1-automation-engine.pf1ae-ability-restore-damage-str')]).reason,'ability-damage-separate-application');
// Legacy operation names are ordinary free HP labels in native damage rolls.
for(const label of ['abilityDamage','abilityDrain','abilityPenalty']){
 const result=preview([c(3,label)]);
 assert.equal(result.supported,true);assert.equal(result.total,3);
}
t.hardness=5;assert.equal(preview([c(8,'fire')]).total,3);t.hardness=0;
t.eres.value=[{amount:5,types:['fire']}];
assert.equal(apply(opts([c(8,'fire')])).value,8,'disabled by default');
assert.equal(apply(opts([c(8,'fire'),c(3,'pf1ae-ability-damage-str')])).value,0,'ability guard independent of defenses setting');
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
assert.equal(preview([c(3,'fire'),c(3,'fire')],{sourceKind:'other'}).objectAdjusted,2,'object half per instance');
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
const adamantine={normal:'adamantine',addons:[],enhancement:0};
assert.equal(api.previewObject({...objectArgs,hardness:19,material:adamantine}).total,16);
assert.equal(api.previewObject({...objectArgs,hardness:20,material:adamantine}).total,0);
assert.equal(api.previewObject({...objectArgs,material:{...objectSteel,enhancement:4}}).total,11,'enhancement cannot bypass hardness');
assert.equal(api.previewObject({...objectArgs,hardness:7,maxHp:30,hp:30}).total,9,'prepared magic hardness used exactly once');
assert.equal(api.previewObject({...objectArgs,components:[c(10,'fire')]}).total,0);
assert.equal(api.previewObject({...objectArgs,components:[c(10,'fire')],objectMultipliers:[{types:['fire'],multiplier:1}]}).total,5);
assert.equal(api.previewObject({...objectArgs,components:[c(10,'fire')],objectMultipliers:[{types:['fire'],multiplier:2}]}).total,15);
assert.equal(api.previewObject({...objectArgs,objectMultipliers:[{types:['slashing'],multiplier:0}]}).total,0);
assert.equal(api.previewObject({...objectArgs,objectMultipliers:[{types:['fire'],multiplier:1}]}).reason,'invalid-object-multipliers');
assert.equal(api.previewObject({...objectArgs,objectMultipliers:[{types:['slashing'],multiplier:9}]}).reason,'invalid-object-multipliers');
assert.equal(api.previewObject({...objectArgs,hp:5,components:[c(15,'slashing')]}).objectHealth.excess,5);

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
 // Native mixed-card integration with exact saved rolls and actor.
 {
  const savedUser=game.user,savedMessages=game.messages;
  settings.set('automaticDamageDefenses',true);
  game.user={isGM:true};
  const calls=[];
  const target={documentName:'Actor',uuid:'Actor.mixed',type:'npc',system:{traits:{di:{standard:[],custom:[]},dv:{standard:[],custom:[]},dr:{value:[],custom:''},eres:{value:[],custom:''},hardness:0}},async applyDamage(value,options){calls.push([value,options.asNonlethal,options.interactive]);return this;}};
  const cardOptions=opts([c(8,'piercing'),c(6,'fire','nonlethal')],{action:melee()});
  const message=cardOptions.message;message.id='m';game.messages=new Map([['m',message]]);
  const args={actor:target,message,index:0};
  assert.equal(api.previewMixedCard(args).lethal,8);
  assert.equal(api.previewMixedCard(args).nonlethal,6);
  assert.equal((await api.applyMixedCard(args)).reason,'mixed-gm-confirmation-required');
  assert.equal(calls.length,0);
  const applied=await api.applyMixedCard({...args,adjudicated:true});
  assert.equal(applied.supported,true);assert.equal(calls.length,2);
  assert.deepEqual(calls,[[8,false,false],[6,true,false]]);
  assert.equal(api.previewMixedCard({...args,message:{...message}}).reason,'invalid-mixed-card');
  const savedCanvas=ctx.canvas,savedFoundry=ctx.foundry;
  ctx.canvas={tokens:{controlled:[{actor:target}]}};
  let confirmed=false,dialogs=0;
  ctx.foundry={applications:{api:{DialogV2:{confirm:async data=>{
   dialogs++;assert.match(data.content,/8 létaux \+ 6 non létaux/);return confirmed;
  }}}}};
  const listeners={};
  const button={dataset:{...cardOptions.element.dataset},closest:()=>({dataset:{index:'0'}}),
   disabled:false,addEventListener(name,fn,capture){assert.equal(capture,true);listeners[name]=fn;}};
  const root={querySelectorAll:()=>[button]};
  hooks.get('renderChatMessageHTML')(message,root);
  assert.equal(typeof listeners.click,'function');
  const firstListener=listeners.click;hooks.get('renderChatMessage')(message,root);
  assert.equal(listeners.click,firstListener,'no duplicate listener');
  const click={button:0,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
  await listeners.click(click);
  assert.equal(click.prevented,true);assert.equal(click.stopped,true);
  assert.equal(dialogs,1);assert.equal(calls.length,2,'cancel does not apply damage');
  confirmed=true;await listeners.click(click);
  assert.equal(calls.length,4);assert.deepEqual(calls.slice(2),[[8,false,false],[6,true,false]]);
  const shifted={shiftKey:true,preventDefault(){throw Error('manual dialog intercepted');}};
  await listeners.click(shifted);assert.equal(dialogs,2);
  ctx.canvas.tokens.controlled=[];await listeners.click(click);assert.equal(calls.length,4);
  ctx.canvas=savedCanvas;ctx.foundry=savedFoundry;
  // Exact card/target/attack binding, elected-GM writes, no player flags.
  const savedUsers=game.users,savedGM=game.user;
  game.user={isGM:true,id:'gm1',active:true};game.users=[game.user];
  target.system.traits.di.standard=['fire'];
  assert.equal(api.previewCard(args).nonlethal,0);
  const abilityOptions=opts([c(8,'piercing'),c(3,'pf1ae-ability-damage-str')],{action:melee()});
  const abilityMessage=abilityOptions.message;abilityMessage.id='ab-card';abilityMessage.uuid='ChatMessage.ab-card';game.messages.set('ab-card',abilityMessage);
  const abilityArgs={actor:target,message:abilityMessage,index:0};
  assert.equal(api.previewCard(abilityArgs).reason,'ability-damage-separate-application');
  const hpOnly=api.previewCard({...abilityArgs,abilityHpOnly:true});assert.equal(hpOnly.supported,true,hpOnly.reason);assert.equal(hpOnly.total,8);
  assert.equal(apply(abilityOptions).value,0,'combined native total is blocked');
  assert.equal((await api.applyMixedCard({...abilityArgs,abilityHpOnly:true,adjudicated:true})).supported,true);
  assert.deepEqual(calls.pop(),[8,false,false]); // isolate the new ability-only HP test from the legacy call counter
  const exception={ignoreImmunity:['fire']};
  const exResult=await api.setExceptions({...args,exceptions:exception});
  assert.equal(exResult.supported,true);
  assert.equal(api.previewCard(args).nonlethal,6);
  assert.equal(api.listExceptions().entries.length,1);
  assert.equal(api.previewCard({...args,actor:{...target,uuid:'Actor.other'}}).nonlethal,0);
  assert.deepEqual(target.system.traits.di.standard,['fire']);
  game.user={isGM:false,id:'player'};
  assert.equal((await api.setExceptions({...args,exceptions:{}})).reason,'defense-exception-gm-required');
  assert.equal(api.listExceptions().supported,false);
  assert.equal(api.previewCard(args).nonlethal,6,'approved exception readable by clients');
  game.user=savedGM;game.user={isGM:true,id:'gm1',active:true};game.users=[game.user];
  // Modifying evaluated rolls must not silently reuse the exception.
  message.systemRolls.attacks[0].damage[0].total=9;
  assert.equal(api.previewCard(args).reason,'stale-defense-exception-binding');
  message.systemRolls.attacks[0].damage[0].total=8;
  assert.equal((await api.clearExceptions({actorUuid:target.uuid,messageUuid:message.uuid,index:0})).removed,1);
  assert.equal(api.previewCard(args).nonlethal,0);
  target.system.traits.di.standard=[];
  // Critical exception uses the full evaluated native critical column.
  const crit=opts([c(8,'piercing')],{critical:[c(8,'piercing')],action:melee()}).message;
  crit.id='m';game.messages.set('m',crit);
  target.flags={[ns]:{criticalDamageImmunity:true}};
  const critArgs={...args,message:crit,critical:true};
  assert.equal(api.previewCard(critArgs).total,8);
  assert.equal((await api.setExceptions({...critArgs,exceptions:{ignoreCriticalImmunity:true}})).supported,true);
  assert.equal(api.previewCard(critArgs).total,16);
  // Actual native hook uses the same authorized exception; not just a
  // hypothetical preview. Other attack/target identities stay isolated.
  const actualCritical=opts([c(8,'piercing')],{critical:[c(8,'piercing')],action:melee()});
  actualCritical.message=crit;
  hooks.get('pf1ApplyDamage')(target,actualCritical);
  assert.equal(actualCritical.value,16);
  assert.equal(api.criticalImmunity(target),true);
  assert.equal((await api.clearExceptions({messageUuid:crit.uuid})).removed,1);
  delete target.flags;game.messages.set('m',message);
  // Free type exception is tied to an exact evaluated type on the card.
  const freeCard=opts([c(10,'Libre')],{action:melee()}).message;
  freeCard.id='m';game.messages.set('m',freeCard);
  target.system.traits.di.custom=['Libre'];
  const freeArgs={...args,message:freeCard};
  assert.equal(api.previewCard(freeArgs).total,0);
  assert.equal((await api.setExceptions({...freeArgs,exceptions:{ignoreImmunity:['Libre']}})).supported,true);
  assert.equal(api.previewCard(freeArgs).total,10);
  assert.equal((await api.setExceptions({...freeArgs,exceptions:{ignoreImmunity:['absent']}})).reason,'invalid-defense-exceptions');
  assert.equal((await api.clearExceptions({messageUuid:freeCard.uuid})).removed,1);
  target.system.traits.di.custom=[];game.messages.set('m',message);
  // Inventory object preview ignores the wearer's defenses and nonlethal.
  const objectArgs={message,index:0,hardness:5,hp:20,maxHp:20};
  let object=api.previewObjectCard(objectArgs);
  assert.equal(object.supported,true);assert.equal(object.total,3);assert.equal(object.objectHealth.remaining,17);
  assert.equal(object.objectIgnored,6);
  game.messages.set('m',crit);
  object=api.previewObjectCard({...objectArgs,message:crit,critical:true});
  assert.equal(object.total,3);assert.equal(object.objectIgnored,8);
  const objectCard=opts([c(10,'piercing'),c(10,'fire'),c(6,'precision','piercing')],{action:melee()}).message;
  objectCard.id='m';game.messages.set('m',objectCard);
  object=api.previewObjectCard({...objectArgs,message:objectCard});
  assert.equal(object.total,10);assert.equal(object.objectIgnored,6);
  assert.equal(api.previewObjectCard({...objectArgs,message:{...objectCard}}).reason,'invalid-object-card');
  // The same native chat listener gives a selected object priority over mixed
  // or regeneration handling, including modified clicks (no wearer fallback).
  let routed=0;
  mod.api.equippedObjects={hasTarget:()=>true,routeCard:async d=>{routed++;assert.equal(d.args.message,message);}};
  await listeners.click(click);assert.equal(routed,1);assert.equal(calls.length,4);
  delete mod.api.equippedObjects;
  game.messages.set('m',message);
  game.user=savedGM;game.users=savedUsers;
  const halfPlan=api.previewMixedCard({...args,ratio:.5});
  assert.equal(halfPlan.lethal,4);assert.equal(halfPlan.nonlethal,3);
  const odd=opts([c(5,'piercing'),c(3,'fire','nonlethal')],{action:melee()}).message;
  odd.id='m';game.messages.set('m',odd);
  const oddPlan=api.previewMixedCard({...args,message:odd,ratio:.5});
  assert.equal(oddPlan.lethal,2);assert.equal(oddPlan.nonlethal,1);assert.equal(oddPlan.total,3);
  const sharedCard=opts([c(6,'piercing','nonlethal'),c(10,'piercing')],{action:melee()}).message;
  sharedCard.id='m';game.messages.set('m',sharedCard);
  target.system.traits.dr.value=[{amount:5,types:[]}];
  const sharedPlan=api.previewMixedCard({...args,message:sharedCard});
  assert.equal(sharedPlan.lethal,5);assert.equal(sharedPlan.nonlethal,6);
  target.system.traits.dr.value=[];game.messages.set('m',message);
  const native=opts([c(8,'piercing'),c(6,'fire','nonlethal')],{action:melee()});
  hooks.get('pf1ApplyDamage')(target,native);assert.equal(native.value,0,'native combined call blocked');
  const pure=opts([c(6,'fire','nonlethal')],{action:melee()});
  hooks.get('pf1ApplyDamage')(target,pure);assert.equal(pure.value,6);assert.equal(pure.asNonlethal,true);
  target.system.traits.di.standard=['nonlethal'];
  const immune=opts([c(8,'piercing'),c(6,'fire','nonlethal')],{action:melee()});
  hooks.get('pf1ApplyDamage')(target,immune);assert.equal(immune.value,8);assert.equal(immune.asNonlethal,false);
  target.system.traits.di.standard=[];
  let attempts=0;target.applyDamage=async function(value,options){attempts++;if(options.asNonlethal)throw Error('uncertain');return this;};
  const partial=await api.applyMixedCard({...args,adjudicated:true});
  assert.equal(partial.reason,'mixed-native-application-unconfirmed');assert.equal(partial.applied.length,1);
  assert.equal(partial.uncertainChannel,'nonlethal');assert.equal(attempts,2);
  game.user={isGM:false};
  assert.equal((await api.applyMixedCard({...args,adjudicated:true})).reason,'mixed-gm-confirmation-required');
  game.user=savedUser;game.messages=savedMessages;
 }

 game.user={isGM:true};
 assert.equal(settings.has('experimentalAbilityDamageTypes'),false);
 assert.equal(ab.isAvailable(),true,'script ability engine needs no damage type registry');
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

 console.log('PASS ability damage, source penalties and critical thresholds: native fields, immunity, independent application, stacking, expiration and receipts');
})().catch(error=>{console.error(error);process.exitCode=1;});
console.log('PASS damage resolution: native traits, material DR, per-hit maximum RD/ER, immunity, vulnerability, ratio, conflict, manual fallback');
