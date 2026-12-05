'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',hooks=new Map(),actors=new Map(),settings=new Map([['genericEnabled',true]]);
let leader=true,variant=false,other=false;
const mod={active:true,api:{generic:{isLeader:()=>leader}}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true,id:'gm'},modules:{get:id=>id===ns?mod:{active:other}},
 settings:{register(_n,k,d){settings.set(k,d.default);},get(n,k){if(n==='pf1'&&k==='healthConfig')return {getActorConfig:()=>({rules:{useWoundsAndVigor:variant}})};return settings.get(k);},
 async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
const ctx={game,Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v)},fromUuid:async id=>actors.get(id),console:{warn:()=>{}}};
const load=()=>{vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/periodic-healing.js'),'utf8'),{...ctx});};
load();hooks.get('init')();hooks.get('ready')();
let api=mod.api.periodicHealing;
function actor(uuid,hp=10,nl=0,mode='fastHealing'){
 const a={uuid,documentName:'Actor',type:'npc',statuses:new Set(),calls:[],system:{attributes:{hp:{value:hp,max:20,nonlethal:nl,temp:3}},
 traits:{living:true,regen:mode==='regeneration'?'5 (fire, acid)':'',fastHealing:mode==='fastHealing'?'5':''},abilities:{con:{total:12,damage:0}}},
 async applyDamage(n,o){
  this.calls.push({n,asNonlethal:o.asNonlethal,dualHeal:o.dualHeal});
  if(n<0){assert.equal(o.dualHeal,false);assert.equal(o.asWounds,false);}
  if(this.fail==='before')throw Error('interrupted');
  const hp=this.system.attributes.hp;
  if(n<0){if(o.asNonlethal)hp.nonlethal=Math.max(0,hp.nonlethal+n);else hp.value=Math.min(hp.max,hp.value-n);}
  else{const nl=o.asNonlethal?Math.min(hp.max-hp.nonlethal,n):0;hp.nonlethal+=nl;n-=nl;const temp=Math.min(hp.temp,n);hp.temp-=temp;hp.value-=n-temp;}
  hooks.get('updateActor')?.(this,{'system.attributes.hp.value':hp.value},{},'gm');
  if(this.fail==='after')throw Error('uncertain');
  return this;
 }};
 actors.set(uuid,a);return a;
}
const a=actor('Actor.a',10,3),b=actor('Scene.s.Token.t.Actor.a',-15,0,'regeneration');
const combat={id:'combat',started:true,round:1,combatant:{id:'a',actor:a}};
const configure=(actor,mode,extra={})=>api.configure({actor,mode,rate:5,adjudicated:true,...extra});
const reason=async(p,x)=>assert.equal((await p).reason,x);
const turn=(actor,id,round)=>{combat.combatant={id,actor};combat.round=round;};
(async()=>{
 assert.equal(api.isEnabled(),false);
 await configure(a,'fastHealing',{nonlethalPolicy:'nonlethal-first'});
 assert.equal((await api.process(combat)).skip,'disabled');
 settings.set('automaticPeriodicHealing',true);
 const r=await api.process(combat);assert.equal(r.supported,true);assert.equal(a.system.attributes.hp.value,12);assert.equal(a.system.attributes.hp.nonlethal,0);
 assert.equal(a.calls.length,2);assert.equal(a.system.attributes.hp.temp,3);
 assert.equal((await api.process(combat)).duplicate,true);assert.equal(a.calls.length,2);
 await configure(b,'regeneration');turn(b,'b',1);
 assert.equal((await api.process(combat)).after.hp,-10);assert.equal(a.system.attributes.hp.value,12);
 await api.suppress({actor:b,value:true,adjudicated:true});turn(b,'b',2);
 assert.equal((await api.process(combat)).skip,'suppressed');assert.equal(b.calls.length,1);
 await api.suppress({actor:b,value:false,adjudicated:true});turn(b,'b',3);
 assert.equal((await api.process(combat)).after.hp,-5);
 b.statuses.add('dead');turn(b,'b',4);assert.equal((await api.process(combat)).skip,'dead');assert.equal(b.calls.length,2);
 const c=actor('Actor.c',5,4);await configure(c,'fastHealing');
 turn(c,'c',1);await reason(api.process(combat),'periodic-healing-nonlethal-review');
 assert.equal(c.calls.length,0);
 await configure(c,'fastHealing',{nonlethalPolicy:'lethal-first'});turn(c,'c',2);
 assert.equal((await api.process(combat)).after.hp,10);assert.equal(c.system.attributes.hp.nonlethal,4);
 c.system.traits.fastHealing='10';turn(c,'c',3);await reason(api.process(combat),'periodic-healing-traits-changed');
 await configure(c,'fastHealing',{nonlethalPolicy:'lethal-first'});
 await api.pause({actor:c,value:true,adjudicated:true});turn(c,'c',4);assert.equal((await api.process(combat)).skip,'paused');
 await api.pause({actor:c,value:false,adjudicated:true});
 c.fail='after';turn(c,'c',5);await reason(api.process(combat),'periodic-healing-pending-review');
 c.fail=null;const n=c.calls.length;await reason(api.process(combat),'periodic-healing-pending-review');assert.equal(c.calls.length,n);
 // Repeated hooks and reload do not replay the pending turn.
 load();hooks.get('ready')();api=mod.api.periodicHealing;await reason(mod.api.periodicHealing.process(combat),'periodic-healing-pending-review');
 turn(c,'c',6);await reason(api.process(combat),'periodic-healing-pending-review');
 const pending=api.receipts().find(r=>r.actorUuid===c.uuid&&r.state==='pending');
 assert.equal((await api.review({actor:c,key:pending.key,adjudicated:true})).supported,true);
 assert.equal((await api.process(combat)).supported,true);
 turn(c,'linked-copy',6);assert.equal((await api.process(combat)).skip,'actor-already-healed-this-round');
 const d=actor('Actor.d',-12);await configure(d,'fastHealing');turn(d,'d',1);
 assert.equal((await api.process(combat)).skip,'death-threshold');
 const e=actor('Actor.e',8);await configure(e,'fastHealing');turn(e,'e',1);
 let bleedCalls=0;mod.api.bleed={list:()=>[{}],process:async()=>{bleedCalls++;e.system.attributes.hp.value-=2;},receipts:()=>[{combatId:combat.id,combatantId:'e',round:1,actorUuid:e.uuid,status:'applied'}]};
 assert.equal((await api.process(combat)).after.hp,11);assert.equal(bleedCalls,1);
 assert.equal((await api.process(combat)).duplicate,true);assert.equal(bleedCalls,1);
 mod.api.bleed=null;
 variant=true;turn(e,'e',2);await reason(api.process(combat),'periodic-healing-variant-health');variant=false;
 leader=false;await reason(api.configure({actor:e,mode:'fastHealing',rate:5,adjudicated:true}),'periodic-healing-unavailable');leader=true;
 other=true;await reason(api.process(combat),'periodic-healing-unavailable');other=false;
 // Typed damage card: one native application, final damage not raw.
 const g=actor('Actor.typed',10,0,'regeneration');
 const attacker={id:'attacker',actor:a},target={id:'g',actor:g};
 const cb={id:'typed-combat',started:true,round:1,turn:0,turns:[attacker,target],combatant:attacker};
 const select=(round,turn)=>{cb.round=round;cb.turn=turn;cb.combatant=cb.turns[turn];};
 await configure(g,'regeneration',{suppressTypes:['fire','acid'],integrateHealth:true});
 let rows=[{types:['fire'],final:0},{types:['slashing'],final:5}];
 mod.api.damageResolution={previewCard:()=>({supported:true,targetKind:'creature',total:rows.reduce((n,r)=>n+r.final,0),components:rows,asNonlethal:false})};
 const hit=()=>api.applyDamageCard({actor:g,combat:cb,message:{id:'m'},index:0,adjudicated:true});
 let reported=[];
 mod.api.attackOutcomes={_reportControlledDamage:async x=>{reported.push(x);return {processed:true};}};
 assert.equal(api.regenerationState(g),'active');
 assert.equal((await hit()).suppressed,false);assert.equal(g.system.attributes.hp.value,8);
 rows=[{types:['fire'],final:4}];
 assert.equal((await hit()).suppressed,true);
 assert.equal(g.system.attributes.hp.value,4);
 assert.equal(reported.length,2);assert.equal(reported[1].before.hp,8);assert.equal(reported[1].after.hp,4);
 assert.equal(api.regenerationState(g),'suppressed');
 select(1,1);assert.equal((await api.process(cb)).skip,'suppressed');
 select(2,0);await api.process(cb);
 assert.equal(api.regenerationState(g),'active');
 select(2,1);assert.equal((await api.process(cb)).after.hp,9);
 // Temporary HP absorption and unverifiable manual edits require review.
 g.system.attributes.hp.temp=3;rows=[{types:['acid'],final:2}];
 const amb=await hit();assert.equal(amb.supported,true);assert.equal(amb.review,true);
 assert.equal(api.regenerationState(g),'review');
 await reason(hit(),'periodic-healing-damage-review');
 await api.suppress({actor:g,value:false,adjudicated:true});
 assert.equal(api.regenerationState(g),'active');
 hooks.get('updateActor')(g,{'system.attributes.hp.value':8},{},'player');
 assert.equal(mod.api.periodicHealing.regenerationState(g),'review');
 // Await queue before the next manual adjudication.
 await mod.api.periodicHealing.suppress({actor:g,value:false,adjudicated:true});
 assert.equal(mod.api.periodicHealing.regenerationState(g),'active');
 // Unknown shared allocation cannot manufacture a verified neutralizing hit.
 rows=[{types:['fire'],final:1,hardnessReduction:0},{types:['slashing'],final:3,hardnessReduction:2}];
 g.system.attributes.hp.temp=0;
 const shared=await mod.api.periodicHealing.applyDamageCard({actor:g,combat:cb,message:{id:'m'},index:0,adjudicated:true});
 assert.equal(shared.review,true);
 await api.suppress({actor:g,value:false,adjudicated:true});
 // A local pure healing update with correlated before/after is safe.
 const healOptions={},healthChange={'system.attributes.hp.value':8};
 hooks.get('preUpdateActor')(g,healthChange,healOptions,'gm');
 g.system.attributes.hp.value=8;
 hooks.get('updateActor')(g,healthChange,healOptions,'gm');
 assert.equal(api.regenerationState(g),'active');
 // A loss with identical local provenance is still an untyped hit.
 const lossOptions={},lossChange={'system.attributes.hp.value':7};
 hooks.get('preUpdateActor')(g,lossChange,lossOptions,'gm');
 g.system.attributes.hp.value=7;
 hooks.get('updateActor')(g,lossChange,lossOptions,'gm');
 assert.equal(api.regenerationState(g),'review');
 await api.suppress({actor:g,value:false,adjudicated:true});
 // Explicitly adjudicated bleed policy uses the original pending receipt.
 await configure(g,'regeneration',{bleedDoesNotSuppress:true});
 select(3,1);
 let bleedReceipt={key:'bleed-3',actorUuid:g.uuid,combatId:cb.id,combatantId:'g',round:3,status:'pending'};
 mod.api.bleed={list:()=>[{}],receipts:()=>[bleedReceipt],process:async()=>{
  const result=await api._applyBleedDamage({actor:g,amount:2,key:'bleed-3'});
  assert.equal(result.handled,true);bleedReceipt.status='applied';
 }};
 assert.equal(api.regenerationState(g),'review','pending bleed holds health classification');
 const healed=await api.process(cb);
 assert.equal(healed.supported,true);assert.equal(healed.after.hp,10);
 assert.equal(api.regenerationState(g),'active');
 mod.api.bleed=null;
 // Deleted combat cannot silently resume a suppressed profile.
 rows=[{types:['fire'],final:1}];
 assert.equal((await hit()).suppressed,true);
 hooks.get('deleteCombat')(cb);
 assert.equal(api.regenerationState(g),'review');
 await api.suppress({actor:g,value:false,adjudicated:true});
 assert.equal(api.regenerationState(g),'active');
 console.log('PASS periodic healing: native calls, typed suppression, proof, review, linked actor, bleed, pending and permission guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
