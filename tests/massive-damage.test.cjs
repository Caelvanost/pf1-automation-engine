'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',hooks=new Map(),settings=new Map([['genericEnabled',true],['automaticDamageDefenses',true]]),docs=new Map(),events=[];
let leader=true,variant=false,other=false,seq=0,approved=false;
const scriptEvents=[];
const mod={active:true,api:{generic:{isLeader:()=>leader},periodicHealing:{regenerationState:a=>a.regeneration??'review'},deathDefeated:{reconcileActor:async a=>{a.synced=true;}}}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true,id:'gm'},users:[{isGM:true},{isGM:false}],messages:new Map(),modules:{get:id=>id===ns?mod:{active:other}},
 settings:{register:(_n,k,d)=>{if(!settings.has(k))settings.set(k,d.default);},get:(n,k)=>n==='pf1'?{getActorConfig:()=>({rules:{useWoundsAndVigor:variant}})}:settings.get(k),
 async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
mod.api.scriptApprovals={check:()=>({approved})};
const ctx={game,pf1:{registry:{conditions:new Map([['dead',{}]])}},fromUuid:async id=>docs.get(id),console:{warn(){}},
 Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v),callAll:(k,e)=>events.push({k,e})}};
function load(){
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/massive-damage.js'),'utf8'),{...ctx});
 hooks.get('init')();hooks.get('ready')();return mod.api.massiveDamage;
}
let api=load();
function actor(uuid,max=100,hp=50){
 const a={uuid,documentName:'Actor',type:'npc',system:{attributes:{hp:{max,value:hp,temp:0,nonlethal:0}},
 traits:{living:true,ci:{standard:new Set(),custom:[]},regen:''},abilities:{con:{total:14,damage:0}}},
 statuses:new Set(),rolls:0,deaths:0,natural:10,total:15,
 async rollSavingThrow(type,options){assert.equal(type,'fort');assert.equal(options.skipDialog,true);assert.equal(options.rollMode,'gmroll');this.lastDC=options.dc;this.rolls++;
  if(this.interrupted)throw Error('interrupted save');
  if(this.changed)this.system.attributes.hp.value++;
  return {documentName:'ChatMessage',uuid:'ChatMessage.roll'+(++seq),system:{subject:{save:'fort'}},rolls:[{natural:this.natural,total:this.total}]};},
 async setCondition(id,options){assert.equal(id,'dead');assert.equal(options.overlay,true);this.deaths++;
  this.statuses.add(id);if(this.deathInterrupted)throw Error('uncertain death');return this;}
 };
 docs.set(uuid,a);return a;
}
const sourceActor=actor('Actor.source'),item={uuid:'Actor.source.Item.weapon',actor:sourceActor},action={id:'strike'};
function payload(a,{loss=50,temp=0,nl=0,id='card'+(++seq),requestId='req'+(++seq),index=0}={}){
 let card=game.messages.get(id);
 if(!card){card={id,documentName:'ChatMessage',itemSource:item,actionSource:action,systemRolls:{attacks:[{},{}]}};game.messages.set(id,card);}
 const h=a.system.attributes.hp;
 return {requestId,sourceUserId:'gm',targetUuid:a.uuid,context:{actorUuid:sourceActor.uuid,sourceItemUuid:item.uuid,sourceActionId:action.id,
 sourceMessageId:id,attackIndex:index,targetUuid:a.uuid,delta:{provenDamage:loss>0||nl>0,hitPointLoss:loss,tempHpLoss:temp,nonlethalDamage:nl},
 evidence:{hpBefore:h.value+loss,hpAfter:h.value,hpMaxBefore:h.max,hpMaxAfter:h.max,tempHpBefore:h.temp+temp,tempHpAfter:h.temp,nonlethalBefore:h.nonlethal-nl,nonlethalAfter:h.nonlethal}}};
}
// Hook is intentionally fire-and-forget; enqueue a harmless barrier on the
// same elected GM queue to await completion without inventing timing.
async function hit(p){hooks.get('pf1aeVerifiedDamage')(p);await api.setExempt({actor:sourceActor,value:false,adjudicated:true});}
const row=a=>api.receipts().filter(x=>x.actorUuid===a.uuid).at(-1);
(async()=>{
 assert.equal(api.isEnabled(),false);assert.equal(api.threshold(101).threshold,51);assert.equal(api.threshold(80).threshold,50);
 const a=actor('Actor.a');await hit(payload(a));assert.equal(a.rolls,0);assert.equal(api.receipts().length,0);
 settings.set('automaticMassiveDamage',true);
 await hit(payload(a,{loss:49}));await hit(payload(a,{loss:49}));assert.equal(a.rolls,0,'never aggregate separate attacks');
 const p=payload(a);await hit(p);assert.equal(a.rolls,1);assert.equal(a.lastDC,15);assert.equal(row(a).state,'saved');
 await hit(p);await hit({...p,requestId:'another-request'});assert.equal(a.rolls,1,'same attack/target cannot reroll');
 await hit(payload(a,{id:p.context.sourceMessageId,index:1}));assert.equal(a.rolls,2,'distinct attack index');
 const b=actor('Scene.s.Token.t.Actor.b');b.natural=1;b.total=40;await hit(payload(b));
 assert.equal(row(b).state,'dead');assert.equal(b.deaths,1);assert.equal(b.synced,true);assert.equal(b.system.attributes.hp.value,50);
 const c=actor('Actor.c');c.natural=20;c.total=1;await hit(payload(c));assert.equal(row(c).state,'saved');
 const d=actor('Actor.d',100,-14);await hit(payload(d));assert.equal(row(d).reason,'already-dead');assert.equal(d.rolls,0);
 const undead=actor('Actor.undead');undead.system.traits.undead=true;await hit(payload(undead));assert.equal(row(undead).reason,'immune');
 const construct=actor('Actor.construct');construct.system.traits.construct=true;await hit(payload(construct));assert.equal(row(construct).reason,'immune');
 const immune=actor('Actor.immune');await api.setExempt({actor:immune,value:true,adjudicated:true});await hit(payload(immune));assert.equal(row(immune).reason,'immune');
 const custom=actor('Actor.custom');custom.system.traits.ci.custom=['custom immunity'];await hit(payload(custom));assert.equal(row(custom).state,'review');
 const regen=actor('Actor.regen');regen.system.traits.regen='5 (fire)';regen.regeneration='active';await hit(payload(regen));assert.equal(row(regen).reason,'regeneration-active');
 regen.regeneration='review';await hit(payload(regen));assert.equal(row(regen).state,'review');
 regen.regeneration='suppressed';regen.total=5;await hit(payload(regen));assert.equal(row(regen).state,'dead');
 const temp=actor('Actor.temp',100,70);await hit(payload(temp,{loss:30,temp:20}));assert.equal(row(temp).reason,'massive-damage-mixed-resources-review');assert.equal(temp.rolls,0);
 const nl=actor('Actor.nl');nl.system.attributes.hp.nonlethal=10;await hit(payload(nl,{loss:40,nl:10}));assert.equal(row(nl).state,'review');
 const stale=actor('Actor.stale');const st=payload(stale);stale.system.attributes.hp.value=51;await hit(st);assert.equal(row(stale).reason,'massive-damage-target-changed');
 const remote=actor('Actor.remote');await hit({...payload(remote),sourceUserId:'player'});assert.equal(remote.rolls,0);assert.equal(row(remote),undefined);
 variant=true;const alt=actor('Actor.alt');await hit(payload(alt));assert.equal(row(alt).reason,'massive-damage-variant-health-review');variant=false;
 const crash=actor('Actor.crash');crash.interrupted=true;const cp=payload(crash);await hit(cp);assert.equal(row(crash).state,'rolling');
 crash.interrupted=false;api=load();await hit(cp);assert.equal(crash.rolls,1);
 assert.equal((await api.reviewPending({id:row(crash).id,actorUuid:crash.uuid,adjudicated:true})).receipt.state,'acknowledged');
 await hit(cp);assert.equal(crash.rolls,1);
 const death=actor('Actor.death');death.total=1;death.deathInterrupted=true;const dp=payload(death);await hit(dp);assert.equal(row(death).state,'death-pending');
 await hit(dp);assert.equal(death.deaths,1);assert.equal(death.rolls,1);
 const changed=actor('Actor.changed');changed.total=1;changed.changed=true;await hit(payload(changed));assert.equal(row(changed).state,'death-pending');assert.equal(changed.deaths,0);
 const scriptActor=actor('Actor.script');scriptActor.testUserPermission=()=>true;
 const scriptItem={uuid:scriptActor.uuid+'.Item.notify',documentName:'Item',actor:scriptActor,testUserPermission:()=>true,scriptCalls:[]};
 scriptActor.items=[scriptItem];
 for(const suffix of ['saved','death','required'])scriptItem.scriptCalls.push({id:suffix,category:'postUse',name:'PF1AE:massiveDamage:'+suffix,execute:async(_s,{event})=>scriptEvents.push(event)});
 await hit(payload(scriptActor));await new Promise(setImmediate);assert.equal(scriptEvents.length,0,'player-owned script needs approval');
 approved=true;const scriptHit=payload(scriptActor);await hit(scriptHit);await new Promise(setImmediate);
 assert.equal(scriptEvents.length,1);assert.equal(scriptEvents[0].type,'massiveDamage:saved');assert.equal(scriptEvents[0].targetActorUuid,scriptActor.uuid);
 assert.equal(row(scriptActor).scriptDispatch.state,'claimed');await hit(scriptHit);await new Promise(setImmediate);assert.equal(scriptEvents.length,1);
 scriptActor.total=1;await hit(payload(scriptActor));await new Promise(setImmediate);assert.equal(scriptEvents.length,2);assert.equal(scriptEvents[1].type,'massiveDamage:death');
 assert.ok(api.subscriptionNames.includes('PF1AE:massiveDamage:death'));
 const manual=actor('Actor.manual',200,100);settings.set('massiveDamageMinimum',20);settings.set('massiveDamagePercent',25);settings.set('massiveDamageDC',18);
 assert.equal(api.threshold(200).threshold,50);
 assert.equal((await api.check({actor:manual,id:'m1',damage:50,adjudicated:true})).receipt.state,'dead');assert.equal(manual.lastDC,18);
 assert.equal((await api.check({actor:manual,id:'m1',damage:50,adjudicated:true})).duplicate,true);
 assert.ok(events.some(x=>x.k==='pf1aeMassiveDamage'&&x.e.type==='massiveDamage:required'));
 assert.ok(events.some(x=>x.e.type==='massiveDamage:saved'));assert.ok(events.some(x=>x.e.type==='massiveDamage:death'));assert.ok(events.some(x=>x.e.type==='massiveDamage:review'));
 leader=false;assert.equal((await api.check({actor:a,id:'x',damage:50,adjudicated:true})).supported,false);leader=true;other=true;assert.equal(api.isEnabled(),false);
 console.log('PASS massive damage: threshold, single attack identity, native Fortitude, immunity/regeneration, review, no replay, variants and custom settings');
})().catch(e=>{console.error(e);process.exitCode=1;});
