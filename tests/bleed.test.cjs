'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const code=fs.readFileSync(path.resolve(__dirname,'../scripts/bleed.js'),'utf8');
const NS='pf1-automation-engine';
const users=[{id:'gm-a',isGM:true,active:true},{id:'gm-b',isGM:true,active:true},{id:'player',isGM:false,active:true}];
users.get=id=>users.find(u=>u.id===id);
const rows=new Map([['genericEnabled',true],['genericDebug',false],['bleedTurnReceipts',[]]]);
const actors=[],combatants=[],emitted=[],chatMessages=[];
let rollEvaluations=0;
let sequence=0;
function createActor(name,{playerOwned=false,synth=false}={}){
 const actor={uuid:(synth?'Scene.scene.Token.t.Actor.':'Actor.')+name,documentName:'Actor',
  name,system:{attributes:{hp:{value:30,max:30,temp:0}}},items:{contents:[]},effects:{contents:[]},
  applied:[],
  testUserPermission(user,perm){return perm==='OWNER'&&playerOwned&&user.id==='player'},
  async applyDamage(value){
   this.applied.push(value);
   const hp=this.system.attributes.hp;
   const fromTemp=Math.min(hp.temp,value);hp.temp-=fromTemp;
   hp.value-=value-fromTemp;
   return this;
  }};
 actors.push(actor);return actor;
}
function buff(actor,name,formula,active=true){
 const item={uuid:actor.uuid+'.Item.'+name,documentName:'Item',type:'buff',
  actor,system:{active},activeState:active,flags:{},
  getFlag(ns,key){return this.flags[ns]?.[key]},
  async setFlag(ns,key,value){this.flags[ns]??={};this.flags[ns][key]=structuredClone(value);return this;},
  testUserPermission(user,perm){return perm==='OWNER'&&actor.testUserPermission(user,perm)},
  scriptCalls:{contents:[]}};
 actor.items.contents.push(item);
 return item;
}
function nativeBleed(actor,formula){
 const effect={uuid:actor.uuid+'.ActiveEffect.bleed',documentName:'ActiveEffect',
  parent:actor,statuses:new Set(['bleed']),disabled:false,flags:{},name:'Bleed',
  async update(change){if('name' in change)this.name=change.name;return this;},
  getFlag(ns,key){return this.flags[ns]?.[key]},
  async setFlag(ns,key,value){this.flags[ns]??={};
   this.flags[ns][key]=structuredClone(value);return this;}
 };
 actor.effects.contents.push(effect);
 return effect;
}
function script(actor,id,name,fn){
 const item=buff(actor,'ability-'+id,'0');
 item.system.active=false;
 item.flags={};
 const call={id,category:'postUse',name,execute:fn,
  _source:{script:'// '+id}};
 item.scriptCalls.contents=[call];
 return {item,call};
}
const dice={};
const mockRoll=class Roll {
 constructor(formula){
  if(typeof formula!=='string'||!/^\d+(?:d\d+)?$/.test(formula))
   throw Error('Unsupported test formula');
  this.formula=formula;
  this.dice=formula.includes('d')?[{}]:[];
 }
 async toMessage(data){chatMessages.push({kind:'dice',formula:this.formula,
  total:this.total,data,wasEvaluated:true});return {}}
 async evaluate(){
  rollEvaluations++;
  this.total=this.formula.includes('d')?
   (dice[this.formula]?.shift()??1):Number(this.formula);
  return this;
 }
};
function makeClient(user){
 const once=new Map(),hooks=new Map(),mod={active:true,api:{}};
 const ctx={};
 const on=(kind,name,fn)=>{(kind.get(name)??kind.set(name,[]).get(name)).push(fn)};
 const game={user,users,i18n:{lang:'en'},modules:new Map([[NS,mod]]),
  settings:{get(_ns,k){return structuredClone(rows.get(k))},
   register(_ns,k,{default:value}){if(!rows.has(k))rows.set(k,structuredClone(value))},
   async set(_ns,k,value){rows.set(k,structuredClone(value));return value}}};
 mod.api.scriptApprovals={check(actor,item,call){
  return {approved:!!call._approved,reason:'Unapproved'};
 }};
 const hooksApi={once(name,fn){on(once,name,fn)},on(name,fn){on(hooks,name,fn)},
  callAll(name,ev){emitted.push({name,ev})}};
 Object.assign(ctx,{game,Hooks:hooksApi,console,
  ChatMessage:{getSpeaker:({actor})=>({actor:actor.uuid}),
   async create(data){chatMessages.push({kind:'fixed',data});return {};}},
  foundry:{utils:{deepClone:structuredClone}},Roll:mockRoll,Promise,Date,
  Object,Map,Set});
 ctx.globalThis=ctx;
 vm.createContext(ctx);
 vm.runInContext(code,ctx,{filename:'bleed.js'});
 for(const fn of once.get('init')??[])fn();
 for(const fn of once.get('ready')??[])fn();
 const instance={game,ctx,mod,hooks,fire:(combat,change)=>Promise.all((hooks.get('updateCombat')??[]).map(fn=>fn(combat,change)))};
 return instance;
}
const gm=makeClient(users[0]),gm2=makeClient(users[1]);
const api=gm.mod.api.bleed,second=gm2.mod.api.bleed;
let num=0;
function combat(actor,{round=1,id='combat',started=true}={}){
 const combatant={id:'combatant-'+(++num),actor};
 const c={id,round,turn:0,started,combatant};
 return c;
}
const cfg=async (effect,formula,stacking='highest')=>api.configure({effect,formula,stacking});
async function hit(c){return api.process(c)}
(async()=>{
 const a=createActor('a'),b=createActor('b',{playerOwned:true}),c=createActor('c',{synth:true});
 const first=buff(a,'fixed','3');
 await cfg(first,'3');
 assert.equal(api.isBleed(first),true);
 assert.equal(api.list(a).length,1);
 assert.equal((await hit(combat(a))).amount,3);
 assert.equal(a.applied.at(-1),3);
 assert.equal(a.system.attributes.hp.value,27);
 const aCombat=combat(a,{round:2});
 const variable=buff(a,'variable','1d4');
 await cfg(variable,'1d4');
 dice['1d4']=[4,1];
 const r=await hit(aCombat);
 assert.equal(r.amount,4,'highest rolled bleed wins this turn');
 assert.equal(r.effectUuid,variable.uuid);
 assert.equal(a.applied.length,2,'only one HP damage application per turn');
 aCombat.round=3;
 const next=await hit(aCombat);
 assert.equal(next.amount,3,'fixed 3 beats later random 1');
 const reducer=script(a,'reducer','PF1AE:bleed:before',async (_shared,{event})=>{
  assert.equal(event.type,'bleed:before');
  event.reduce(2);
 });
 reducer.call._approved=true;
 const a4=combat(a,{round:4});
 assert.equal((await hit(a4)).amount,1,'partial reduction');
 const negator=script(a,'negator','PF1AE:bleed:before',async (_shared,{event})=>event.negate());
 negator.call._approved=true;
 assert.equal((await hit(combat(a,{round:5}))).amount,0,'full negation');
 assert.equal(a.applied.length,4,'zero should not mutate HP');
 a.items.contents=a.items.contents.filter(x=>x!==negator.item);
 const excessive=script(a,'excess','PF1AE:bleed:before',async (_shared,{event})=>event.reduce(999));
 excessive.call._approved=true;
 assert.equal((await hit(combat(a,{round:6}))).amount,0,'reductions clamp at zero');
 assert.equal(a.applied.length,4);
 a.items.contents=a.items.contents.filter(x=>x!==reducer.item&&x!==excessive.item);
 const bBleed=buff(b,'b-bleed','2');
 await cfg(bBleed,'2');
 // A player's unapproved Script Call is ignored rather than run as GM.
 let unapprovedCalls=0;
 const unapproved=script(b,'unapproved','PF1AE:bleed:before',async()=>{unapprovedCalls++});
 const bc=combat(b,{round:1,id:'combat-b'});
 assert.equal((await hit(bc)).amount,2);
 assert.equal(unapprovedCalls,0,'player-owned Script Call without approval never runs');
 unapproved.call._approved=true;
 unapproved.call.execute=async (_s,{event})=>event.reduce(1);
 bc.round=2;
 assert.equal((await hit(bc)).amount,1,'approved player Item Script Call runs on GM');
 const firstEvent=emitted.filter(x=>x.name==='pf1aeBleedApplied').at(-1).ev;
 assert.equal(firstEvent.originalAmount,2);
 assert.equal(firstEvent.preventedAmount,1);
 assert.equal(firstEvent.appliedAmount,1);
 assert.equal(firstEvent.hpBefore,28);
 assert.equal(firstEvent.hpAfter,27);
 assert.equal(Object.isFrozen(firstEvent),true);
 const attached=script(b,'second','PF1AE:bleed:before',async (_s,{event})=>event.reduce(1));
 attached.call._approved=true;
 bc.round=3;
 assert.equal((await hit(bc)).amount,0,'multiple different reducers combine');
 const duplicate=script(b,'dup','PF1AE:bleed:before',async (_s,{event})=>{
  event.reduce(1);event.reduce(1);
 });
 duplicate.call._approved=true;
 bc.round=4;
 const failure=await hit(bc);
 assert.equal(failure.pending,true,'same Script Call cannot double reduce');
 assert.equal(rows.get('bleedTurnReceipts').at(-1).status,'pending');
 const pending=rows.get('bleedTurnReceipts').at(-1);
 assert.equal((await api.reviewPending({key:pending.key,actorUuid:pending.actorUuid,adjudicated:true,expectedRecord:{...pending,status:'applied'}})).reason,'review-record-changed');
 bc.round=5;assert.equal((await hit(bc)).skipped,'pending review');bc.round=4;
 assert.equal((await second.reviewPending({key:pending.key,actorUuid:pending.actorUuid,adjudicated:true})).supported,false);
 assert.equal((await api.reviewPending({key:pending.key,actorUuid:'Actor.other',adjudicated:true})).supported,false);
 assert.equal((await api.reviewPending({key:pending.key,actorUuid:pending.actorUuid,adjudicated:true})).reviewed,true);
 assert.equal(rows.get('bleedTurnReceipts').at(-1).status,'skipped');
 assert.equal((await api.reviewPending({key:pending.key,actorUuid:pending.actorUuid,adjudicated:true})).supported,false);
 assert.equal((await hit(bc)).skipped,'already claimed','fails closed on retry');
 b.items.contents=b.items.contents.filter(x=>x!==attached.item&&x!==duplicate.item);
 const bcNew=combat(b,{round:5,id:'combat-b'});
 await hit(bcNew);const count=b.applied.length;
 await hit(bcNew);await second.process(bcNew);
 assert.equal(b.applied.length,count,'GM2 and repeated turn never reapply');
 bcNew.round=6;await hit(bcNew);
 bcNew.round=5;await hit(bcNew);
 assert.equal(b.applied.length,count+1,'Combat Tracker rollback does not double damage');
 const cc=combat(c,{round:1,id:'combat-c'});
 const cBuff=buff(c,'c-bleed','2');await cfg(cBuff,'2');
 const cResult=await hit(cc);
 assert.equal(cResult.applied,true,'synthetic token actor supported');
 cBuff.activeState=false;cc.round=2;
 assert.equal((await hit(cc)).skipped,'no configured HP Bleed buffs');
 cBuff.activeState=true;
 cBuff.system.active=false;cc.round=3;
 assert.equal((await hit(cc)).amount,2,
  'native activeState is authoritative despite stale system.active');
 cBuff.system.active=true;
 cc.round=4;assert.equal((await hit(cc)).amount,2,'reactivation on new round');
 // Existing Native duration service controls activeState; disabled on expiry.
 cBuff.activeState=false;cc.round=5;assert.equal((await hit(cc)).skipped,'no configured HP Bleed buffs');
 await assert.rejects(cfg(cBuff,'1d4','sum'),/highest/i);
 await assert.rejects(api.configure({effect:cBuff,type:'str',formula:'2'}),/Only HP/i);
 await assert.rejects(cfg(cBuff,'2+??'),/Invalid bleed formula/i);
 // HP temporary pool and native Actor.applyDamage are preserved.
 cBuff.activeState=true;c.system.attributes.hp.temp=5;
 cc.round=6;await hit(cc);
 assert.equal(c.system.attributes.hp.temp,3);
 // Simulated reconnect: data in world settings, second client still elected
 // GM only if first disconnects; no replay even after its own F5.
 users[0].active=false;const gmReloaded=makeClient(users[1]);
 cc.round=6;const replay=await gmReloaded.mod.api.bleed.process(cc);
 assert.equal(replay.skipped,'already claimed');
 cc.round=7;
 assert.equal((await gmReloaded.mod.api.bleed.process(cc)).amount,2);
 const last=emitted.filter(x=>x.name==='pf1aeBleedApplied').at(-1).ev;
 assert.equal(last.actorUuid,c.uuid);
 assert.equal(last.combatantId,cc.combatant.id);
 // Foundry 13 reliably notifies turn changes after Combat document
 // updates using combatTurnChange (all clients). The elected GM processes
 // the newly active combatant once, even when updateCombat also fires.
 const turnActor=createActor('turn-event');
 const turnBuff=buff(turnActor,'turn-bleed','2');
 await cfg(turnBuff,'2');
 const turnCombat=combat(turnActor,{round:1,id:'combat-turn-event'});
 users[0].active=true;users[1].active=true;
 const g1=makeClient(users[0]),g2=makeClient(users[1]);
 const trigger=async(client,event,...args)=>{
  for(const fn of client.hooks.get(event)??[])fn(...args);
 };
 const settle=async()=>new Promise(resolve=>setTimeout(resolve,30));
 await trigger(g2,'combatTurnChange',turnCombat,
  {round:0,combatantId:null},
  {round:1,combatantId:turnCombat.combatant.id});
 await settle();
 assert.equal(turnActor.applied.length,0,'unelected GM ignores turn event');
 await trigger(g1,'combatTurnChange',turnCombat,
  {round:0,combatantId:null},
  {round:1,combatantId:turnCombat.combatant.id});
 await trigger(g1,'updateCombat',turnCombat,{round:1,turn:0});
 await settle();
 assert.equal(turnActor.applied.length,1,'turn hook applies damage exactly once');
 assert.equal(turnActor.applied[0],2);
 const diag=g1.mod.api.bleed.diagnostic(turnCombat);
 assert.equal(diag.status,'turn receipt already exists');
 assert.equal(diag.buffs.length,1);
 assert.equal(diag.receipt.status,'applied');
 turnCombat.round=2;
 await trigger(g1,'combatTurnChange',turnCombat,
  {round:1,combatantId:turnCombat.combatant.id},
  {round:2,combatantId:turnCombat.combatant.id});
 await settle();
 assert.equal(turnActor.applied.length,2,
  'another round triggers another native HP damage application');
 await trigger(g1,'combatTurnChange',turnCombat,
  {round:2,combatantId:turnCombat.combatant.id},
  {round:2,combatantId:turnCombat.combatant.id});
 await settle();
 assert.equal(turnActor.applied.length,2,'unchanged turn is ignored');
 turnBuff.activeState=false;
 const inactiveDiag=g1.mod.api.bleed.diagnostic(turnCombat);
 assert.equal(inactiveDiag.status,'no active configured HP Bleed Buff');
 // Regression against PF1 Automate Damage 2.1b's published libWrapper:
 // it reads config._pf1AutomateDamageDialog without optional chaining.
 // Our Bleed call must never invoke the wrapper with undefined config,
 // and must bypass selected-token/card targeting for periodic damage.
 const integration=createActor('automate-damage-compat');
 const integrationBuff=buff(integration,'bleed-periodic','2');
 await cfg(integrationBuff,'2');
 const nativeApply=integration.applyDamage.bind(integration);
 const observed=[];
 integration.applyDamage=async function(value,config){
  observed.push({value,config});
  // Same property access as PF1 Automate Damage scripts/main.js:36.
  if(config._pf1AutomateDamageDialog)return nativeApply(value);
  throw Error('Selected-token/card damage interception must not run');
 };
 const compatCombat=combat(integration,{id:'automate-damage-case'});
 const activeGM=makeClient(users[0]);
 activeGM.game.modules.set('pf1-automate-damage',{active:true});
 const nativeResult=await activeGM.mod.api.bleed.process(compatCombat);
 assert.equal(nativeResult.applied,true,'wrapped PF1 Actor applies damage');
 assert.equal(integration.applied.length,1);
 assert.equal(observed[0].value,2);
 assert.equal(observed[0].config._pf1AutomateDamageDialog,true,
  'PF1 Automate Damage wrapper is bypassed safely for direct Bleed');
 assert.equal(integration.system.attributes.hp.value,28);
 const noAddon=createActor('vanilla-native-damage');
 const noAddonBuff=buff(noAddon,'bleed-no-addon','1');
 await cfg(noAddonBuff,'1');
 let suppliedOptions=null;
 const noAddonNative=noAddon.applyDamage.bind(noAddon);
 noAddon.applyDamage=async(value,config)=>{
  suppliedOptions=config;
  return noAddonNative(value);
 };
 const noAddonCombat=combat(noAddon,{id:'no-addon-case'});
 const noAddonResult=await activeGM.mod.api.bleed.process(noAddonCombat);
 assert.equal(noAddonResult.applied,true);
 assert.equal(typeof suppliedOptions,'object');
 assert.equal(suppliedOptions._pf1AutomateDamageDialog,true,
  'only enabled integration uses the wrapper bypass marker');
 activeGM.game.modules.get('pf1-automate-damage').active=false;
 noAddonCombat.round=2;
 const unaffected=await activeGM.mod.api.bleed.process(noAddonCombat);
 assert.equal(unaffected.applied,true);
 assert.equal(suppliedOptions._pf1AutomateDamageDialog,undefined,
  'native PF1 path receives plain options when integration disabled');
 // Manual Bleed stored directly on the native ActiveEffect:
 // the formula is rolled once and announced through the SAME Roll object
 // (Dice So Nice consumes the toMessage event without a second evaluation).
 const nativeActor=createActor('native-bleed');
 const status=nativeBleed(nativeActor,'1d4');
 await api.configure({effect:status,formula:'1d4'});
 assert.equal(status.name,'Bleed - 1d4','native ActiveEffect name includes formula');
 status.flags[NS].manualBleed={generated:true};
 const nativeCombat=combat(nativeActor,{id:'native-bleed-case'});
 const rollsBefore=rollEvaluations;
 const n=await hit(nativeCombat);
 assert.equal(n.amount,1,'native Bleed status applies HP damage');
 assert.equal(rollEvaluations,rollsBefore+1,'native status evaluated exactly once');
 const card=chatMessages.at(-1);
 assert.equal(card.kind,'dice','formula with dice posts a real roll message');
 assert.equal(card.formula,'1d4');
 assert.equal(card.wasEvaluated,true);
 assert.match(card.data.flavor,/native-bleed.*takes.*1.*points of bleed damage!/);
 assert.doesNotMatch(card.data.flavor,/Rolled:|Prevented:|HP damage:/);
 assert.equal(nativeActor.applied.length,1);
 // Fixed amounts post a chat result without Dice So Nice animation.
 const fixedActor=createActor('native-fixed');
 const fixedStatus=nativeBleed(fixedActor,'3');
 await api.configure({effect:fixedStatus,formula:'3'});
 await hit(combat(fixedActor,{id:'native-fixed-case'}));
 assert.equal(chatMessages.at(-1).kind,'fixed');
 assert.match(chatMessages.at(-1).data.content,/native-fixed.*takes.*3.*points of bleed damage!/);
 assert.doesNotMatch(chatMessages.at(-1).data.content,/Rolled:|Prevented:|HP damage:/);
 // Announce using the actual elected GM's language; other locales use English.
 gm.game.i18n.lang='fr';
 const frenchActor=createActor('Croûte');
 const frenchStatus=nativeBleed(frenchActor,'2');
 await api.configure({effect:frenchStatus,formula:'2'});
 await hit(combat(frenchActor,{id:'bleed-french'}));
 assert.match(chatMessages.at(-1).data.content,/Croûte.*subit.*2.*points de saignement !/);
 assert.equal(frenchStatus.name,'Saignement - 2','French native effect name');
 gm.game.i18n.lang='de';
 const germanActor=createActor('Sailor');
 const germanStatus=nativeBleed(germanActor,'2');
 await api.configure({effect:germanStatus,formula:'2'});
 await hit(combat(germanActor,{id:'bleed-english-fallback'}));
 assert.match(chatMessages.at(-1).data.content,/Sailor.*takes.*2.*points of bleed damage!/);
 gm.game.i18n.lang='en';
 // Run the ACTUAL documented Scarification Script Call in a sandbox for
 // each PF1 barbarian milestone, not a separately reimplemented formula.
 const docs=fs.readFileSync(path.resolve(__dirname,'../docs/BLEED.md'),'utf8');
 const scarCode=docs.match(/## Exemple complet[\s\S]*?```js\s*([\s\S]*?)```/)?.[1];
 assert.ok(scarCode,'documented Scarification Script Call must exist');
 for(const [level,expected] of [[3,1],[6,2],[9,3],[12,4],[15,6]]){
  let saved=6;
  const self={uuid:'Actor.croute',items:[{type:'class',name:'Barbare',
   system:{levels:level}}]};
  const ev={type:'bleed:before',bleedType:'hp',actorUuid:self.uuid,
   reduce(value){saved=Math.max(0,saved-value)},
   negate(){saved=0}};
  vm.runInNewContext(scarCode,{actor:self,event:ev,console},
   {filename:'scarification-example.js'});
  assert.equal(6-saved,expected,'Scarification level '+level);
 }
 // A class with an unrelated localized name is not silently treated
 // as barbarian; absence of a uniquely identified class fails safely.
 let badReduction=0;
 vm.runInNewContext(scarCode,{actor:{uuid:'Actor.croute',
  items:[{type:'class',name:'Mystery Class',system:{levels:15}}]},
  event:{type:'bleed:before',bleedType:'hp',actorUuid:'Actor.croute',
   reduce(){badReduction++},negate(){badReduction++}},console},
  {filename:'scarification-unidentified-class.js'});
 assert.equal(badReduction,0);
 // Retention must preserve uncertain entries, even if they are oldest.
 const saved=structuredClone(rows.get('bleedTurnReceipts'));
 const oldest={key:'uncertain-old',status:'pending',actorUuid:'Actor.other'};
 rows.set('bleedTurnReceipts',[oldest,...Array.from({length:4999},(_,i)=>({key:'complete-'+i,status:'applied'}))]);
 const capActor=createActor('capacity');
 await cfg(buff(capActor,'bleed','1'),'1');
 assert.equal((await hit(combat(capActor,{id:'capacity'}))).applied,true);
 assert.equal(rows.get('bleedTurnReceipts').length,5000);
 assert.ok(rows.get('bleedTurnReceipts').some(r=>r.key===oldest.key&&r.status==='pending'));
 rows.set('bleedTurnReceipts',Array.from({length:5000},(_,i)=>({key:'pending-'+i,status:'pending',actorUuid:'Actor.other'})));
 const priorWrites=capActor.applied.length;
 await assert.rejects(hit(combat(capActor,{id:'capacity-full'})),/bleed-pending-receipt-limit/);
 assert.equal(capActor.applied.length,priorWrites);
 rows.set('bleedTurnReceipts',saved);
 console.log('PASS Bleed: fixed/ranged rolls, highest, partial/full/double reductions,');
 console.log(' GM approvals, multi-actor and synthetic actors, manual turn/rewind/F5,');
 console.log(' disabled/expired buff, temp HP, 2 GMs, dedup receipts, applied event.');
})().catch(err=>{console.error(err);process.exitCode=1});
