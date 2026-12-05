'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',settings=new Map([['genericEnabled',true],['actionResultsEnabled',true]]),docs=new Map(),hooks=new Map();
let leader=true,seq=0,abilityWrites=0,hpWrites=0,conditionWrites=0,effectWrites=0,approved=false,failEffect=false;
const registry=new Map();
registry.register=(namespace,raw,data)=>{const id=namespace+'.'+raw;registry.set(id,{...data,id,_id:raw,namespace,isModifier:false});};
registry.unregister=(namespace,raw)=>registry.delete(namespace+'.'+raw);
const conditions=new Map([['stunned',{id:'stunned',name:'Étourdi',track:null}],['shaken',{id:'shaken',name:'Secoué',track:'fear'}]]);
const source={documentName:'Actor',uuid:'Actor.source',name:'Source',items:[],effects:[]};
const item={documentName:'Item',uuid:'Actor.source.Item.weapon',actor:source,flags:{},actions:[],
 async update(fields){this.flags[ns]??={};this.flags[ns].actionResults=JSON.parse(JSON.stringify(fields['flags.'+ns+'.actionResults']));return this;}};
const action={id:'strike',item,hasAttack:true,hasDamage:true};item.actions=[action];source.items=[item];
const template={documentName:'Item',uuid:'Actor.source.Item.buff',type:'buff',name:'Faiblesse',actor:source};source.items.push(template);
const target={documentName:'Actor',uuid:'Scene.s.Token.t.Actor',type:'npc',name:'Cible',statuses:new Set(),
 system:{traits:{regen:''},attributes:{hp:{value:40,max:40,temp:3,nonlethal:0}}}};
const token={documentName:'Token',uuid:'Scene.s.Token.t',actor:target};
for(const x of [source,item,template,target,token])docs.set(x.uuid,x);
const canvas={tokens:{controlled:[{document:token,actor:target}]}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},i18n:{lang:'fr',localize:x=>x},messages:new Map(),
 modules:{get:id=>id===ns?mod:null},settings:{get:(n,k)=>n==='pf1'?{getActorConfig:()=>({rules:{useWoundsAndVigor:false}})}:settings.get(k),
 register:(_n,k,d)=>{if(!settings.has(k))settings.set(k,d.default);},async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
const raw='pf1ae-ability-damage-str',type=ns+'.'+raw;
const mockDamage={isAvailable:()=>true,abilityType:id=>id.includes('pf1ae-ability-')?{ability:'str',kind:'damage',operation:'inflict'}:null,
 hasAbilityCard:(m,i)=>m.systemRolls?.attacks?.[i??0]?.damage?.some(r=>r.damageType.types.includes(type))===true,
 cardButtonArgs:(m,b)=>({message:m,index:0,critical:false,ratio:1}),
 previewCard:d=>{assert.equal(d.abilityHpOnly,true);return {supported:true,targetKind:'creature',total:8,mixed:false,asNonlethal:false};},
 applyMixedCard:async d=>{assert.equal(d.abilityHpOnly,true);hpWrites++;const h=d.actor.system.attributes.hp;h.value-=8-h.temp;h.temp=0;return {supported:true};}};
const mod={active:true,api:{generic:{isLeader:()=>leader},damageResolution:mockDamage,
 abilityDamage:{preview:({operations})=>({supported:true,rows:operations.map(o=>({...o,before:0,after:o.amount}))}),apply:async d=>{abilityWrites++;assert.equal(d.operations[0].amount,3);return {supported:true,applied:true};}},
 conditions:{list:()=>[...conditions.values()],isAvailable:()=>true,apply:async d=>{conditionWrites++;assert.equal(d.targets[0],target.uuid);assert.equal(d.conditionId,'stunned');return {applied:true,results:[{targetUuid:target.uuid}]};}},
 effectGroups:{_validateTemplateOutcome:async()=>{approved=true;},listApprovedTemplates:()=>approved?[template.uuid]:[],_createTemplateOutcome:async d=>{effectWrites++;if(failEffect)throw Error('interrupted');assert.equal(d.targetUuid,target.uuid);assert.equal(d.duration.seconds,60);return {applied:true,effectUuid:'Effect.x'};}},
 equippedObjects:{hasTarget:()=>false}}};
class Node{
 constructor(tag,text=''){this.tagName=tag;this.textContent=text;this.children=[];this.dataset={};this.className='';this.listeners={};this.disabled=false;this.hidden=false;}
 append(...nodes){for(const n of nodes){n.parentElement=this;this.children.push(n);}}
 after(n){if(this.parentElement){n.parentElement=this.parentElement;this.parentElement.children.splice(this.parentElement.children.indexOf(this)+1,0,n);}else this.afterNode=n;}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);}
 addEventListener(name,fn){this.listeners[name]=fn;}
 closest(){return null;}
 querySelectorAll(selector){const flat=this.children.flatMap(n=>[n,...n.querySelectorAll('*')]);if(selector==='*')return flat;
  if(selector==='.tab[data-tab]')return flat.filter(n=>n.className==='tab'&&n.dataset.tab);
  if(selector==='[data-tab]')return flat.filter(n=>n.dataset.tab);
  if(selector==='input[name]')return flat.filter(n=>n.tagName==='input'&&n.name);
  if(selector==='[data-action="applyDamage"]')return flat.filter(n=>n.dataset.action==='applyDamage');
  if(selector.startsWith('.'))return flat.filter(n=>n.className===selector.slice(1));return [];}
 querySelector(s){return this.querySelectorAll(s)[0]??null;}
}
class ItemActionSheet{constructor(){this.item=item;this.action=action;this.isEditable=true;}}
const ctx={game,canvas,pf1:{registry:{conditions,damageTypes:registry},applications:{component:{ItemActionSheet}}},
 document:{createElement:t=>new Node(t)},foundry:{utils:{randomID:()=>String(++seq)}},fromUuid:async id=>docs.get(id),console:{warn(){},debug(){}},
 Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v)}};
function load(){vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/action-results.js'),'utf8'),{...ctx});
 hooks.get('init')();hooks.get('pf1RegisterDamageTypes')(registry);hooks.get('ready')();return mod.api.actionResults;}
let api=load();
const rows=[{id:'condition',kind:'condition',when:'hit',name:'Étourdi',conditionId:'stunned',duration:{value:1,unit:'rounds'}},
 {id:'effect',kind:'effect',when:'failedSave',name:'Faiblesse',templateUuid:template.uuid,duration:{value:1,unit:'minutes'}}];
function card(id,attacks=[{damage:[{total:8,damageType:{types:['slashing']}},{total:3,damageType:{types:[type]}}],critDamage:[]}]){
 const chatData={};hooks.get('pf1PreDisplayActionUse')({action,item,actor:source,shared:{chatData,chatAttacks:attacks}});
 const m={id,uuid:'ChatMessage.'+id,documentName:'ChatMessage',itemSource:item,actionSource:action,flags:chatData.flags,systemRolls:{attacks}};
 game.messages.set(id,m);return m;
}
async function apply(m,channel,resultId,index=0,extra={}){
 const d={message:m,index,channel,resultId,critical:false,ratio:1},p=api.plan(d,target);
 assert.equal(p.supported,true,p.reason);
 return api.apply({...d,actorUuid:target.uuid,tokenUuid:token.uuid,expectedPlan:p.plan,adjudicated:true,...extra});
}
(async()=>{
 assert.equal(api.diagnostic().registry,'registered');assert.equal(registry.size,6);
 assert.equal((await api.configure({item,action,rows,expectedRows:[],adjudicated:true})).supported,true);
 assert.equal(approved,true);assert.equal(api.inspect(item,action).length,2);
 const invalid=[{...rows[0],conditionId:'shaken'}];
 assert.equal((await api.configure({item,action,rows:invalid,expectedRows:rows,adjudicated:true})).supported,false);
 const root=new Node('form'),tab=new Node('div'),damage=new Node('fieldset'),input=new Node('input');
 tab.className='tab';tab.dataset.tab='results';input.name='damage.parts.0.formula';damage.append(input);tab.append(damage);root.append(tab);
 const sheet=new ItemActionSheet();hooks.get('renderItemActionSheet')(sheet,root);
 assert.equal(api.diagnostic().sheet,'after-native-damage');assert.equal(tab.children.length,2);
 const panel=tab.children[1];assert.equal(panel.children[0].children[0].textContent,'Effet');assert.equal(panel.children[1].children[0].textContent,'État préjudiciable');
 hooks.get('renderApplication')(sheet,root);assert.equal(tab.children.length,2,'no duplicate editor');
 const m=card('m1'),chat=new Node('div'),native=new Node('button');native.dataset={action:'applyDamage',type:'normal',value:'11',ratio:'1'};chat.append(native);
 hooks.get('renderChatMessageHTML')(m,chat);assert.equal(native.disabled,true);assert.equal(native.hidden,true);
 assert.equal(chat.children[1].children.length,2);assert.match(chat.children[1].children[1].textContent,/affaiblissement/);
 assert.equal((await apply(m,'ability')).supported,true);assert.equal(abilityWrites,1);assert.equal(target.system.attributes.hp.value,40);
 assert.equal((await apply(m,'ability')).duplicate,true);assert.equal(abilityWrites,1);
 assert.equal((await apply(m,'hp')).supported,true);assert.equal(hpWrites,1);assert.equal(target.system.attributes.hp.value,35);
 assert.equal((await apply(m,'condition','condition')).supported,true);assert.equal(conditionWrites,1);
 assert.equal((await apply(m,'effect','effect')).supported,true);assert.equal(effectWrites,1);
 assert.equal((await apply(m,'effect','effect')).duplicate,true);
 const next=card('m2');assert.equal((await apply(next,'effect','effect',0,{tokenUuid:'Scene.s.Token.other'})).supported,false);
 failEffect=true;assert.equal((await apply(next,'effect','effect')).reason,'interrupted');const pending=api.receipts().find(r=>r.state==='pending');
 failEffect=false;api=load();assert.equal((await apply(next,'effect','effect')).supported,false);assert.equal(effectWrites,2);
 assert.equal((await api.reviewPending({id:pending.id,actorUuid:pending.actorUuid,adjudicated:true,expectedRecord:pending})).supported,true);
 assert.equal((await apply(next,'effect','effect')).supported,false,'reviewed key is not replayed');
 const saveCard=card('save',[]);assert.equal((await apply(saveCard,'condition','condition',null)).supported,true);
 const stale=card('stale');assert.equal((await api.configure({item,action,rows:[rows[0]],expectedRows:rows,adjudicated:true})).supported,true);
 assert.equal(api.plan({message:stale,index:0,channel:'effect',resultId:'effect'},target).supported,false);
 leader=false;assert.equal(api.isAvailable(),false);assert.equal((await api.configure({item,action,rows:[],expectedRows:[rows[0]],adjudicated:true})).supported,false);
 console.log('PASS action results: six registry types, exact action editor and chat split, independent applications, effects/conditions, persistent dedup and review');
})().catch(e=>{console.error(e);process.exitCode=1;});
