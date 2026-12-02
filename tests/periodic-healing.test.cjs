'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',hooks=new Map(),actors=new Map(),settings=new Map([['genericEnabled',true]]);
let leader=true,variant=false,other=false;
const mod={active:true,api:{generic:{isLeader:()=>leader}}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},modules:{get:id=>id===ns?mod:{active:other}},
 settings:{register(_n,k,d){settings.set(k,d.default);},get(n,k){if(n==='pf1'&&k==='healthConfig')return {getActorConfig:()=>({rules:{useWoundsAndVigor:variant}})};return settings.get(k);},
 async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
const ctx={game,Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v)},fromUuid:async id=>actors.get(id),console:{warn:()=>{}}};
const load=()=>{vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/periodic-healing.js'),'utf8'),{...ctx});};
load();hooks.get('init')();hooks.get('ready')();
const api=mod.api.periodicHealing;
function actor(uuid,hp=10,nl=0,mode='fastHealing'){
 const a={uuid,documentName:'Actor',type:'npc',statuses:new Set(),calls:[],system:{attributes:{hp:{value:hp,max:20,nonlethal:nl,temp:3}},
 traits:{living:true,regen:mode==='regeneration'?'5 (fire, acid)':'',fastHealing:mode==='fastHealing'?'5':''},abilities:{con:{total:12,damage:0}}},
 async applyDamage(n,o){
  this.calls.push({n,asNonlethal:o.asNonlethal,dualHeal:o.dualHeal});
  assert.equal(o.dualHeal,false);assert.equal(o.asWounds,false);
  if(this.fail==='before')throw Error('interrupted');
  const hp=this.system.attributes.hp;
  if(o.asNonlethal)hp.nonlethal=Math.max(0,hp.nonlethal+n);else hp.value=Math.min(hp.max,hp.value-n);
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
 load();hooks.get('ready')();await reason(mod.api.periodicHealing.process(combat),'periodic-healing-pending-review');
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
 console.log('PASS periodic healing: native calls, shared budget, exact actor, suppression, dead, trait drift, bleed, pending and permission guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
