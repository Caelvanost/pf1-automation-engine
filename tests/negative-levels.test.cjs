'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',mod={active:true,api:{generic:{isLeader:()=>leader}}},ad={active:false};
let leader=true,failSet=false,failFinal=false;
const hooks=new Map(),settings=new Map([['genericEnabled',true],['automaticDamageDefenses',true]]);
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},time:{worldTime:100},
 modules:new Map([[ns,mod],['pf1-automate-damage',ad]]),
 settings:{register(_n,k,d){if(!settings.has(k))settings.set(k,d.default)},get(_n,k){return settings.get(k)},
 async set(_n,k,v){if(failSet||(failFinal&&v.some(x=>x.actorUuid===a.uuid&&x.pending===null))){throw Error('setting unavailable');}
 settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
const actors=new Map(),warnings=[];
const ctx={game,Hooks:{once:(k,v)=>hooks.set(k,v)},console:{warn:()=>{}},
 ui:{notifications:{warn:m=>warnings.push(m)}},fromUuid:async id=>actors.get(id)};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/negative-levels.js'),'utf8'),ctx);
hooks.get('init')();hooks.get('ready')();
const api=mod.api.negativeLevels;
const prepared=(standard=[],custom=[])=>({standard:new Set(standard),custom:new Set(custom),total:new Set([...standard,...custom])});
function actor(uuid,total=0,hd=12){
 const a={uuid,documentName:'Actor',type:'npc',native:total,writes:[],statuses:new Set(),
 system:{attributes:{energyDrain:total,hd:{total:hd},hp:{value:40-total*5,max:50-total*5}},
 traits:{ci:prepared(),creatureTypes:prepared(['humanoid'])}},
 toObject(){return {system:{attributes:{energyDrain:this.native}}};},
 async update(d){
  assert.deepEqual(Object.keys(d),['system.attributes.energyDrain']);
  this.writes.push(d['system.attributes.energyDrain']);
  if(this.fail==='before')throw Error('native failed');
  this.setNative(d['system.attributes.energyDrain']);
  if(this.fail==='after')throw Error('native result uncertain');
 },
 setNative(n){this.native=n;this.system.attributes.energyDrain=n;this.system.attributes.hp={value:40-n*5,max:50-n*5};}
 };
 actors.set(uuid,a);return a;
}
const a=actor('Actor.a',2),synthetic=actor('Scene.s.Token.t.Actor.a');
const apply=(id,amount,mode,extra={})=>api.apply({actor:a,id,source:'Item.source',amount,mode,adjudicated:true,...extra});
const change=(op,id,operationId,extra={})=>api[op]({actor:a,id,operationId,adjudicated:true,...extra});
const result=async(p,reason)=>assert.equal((await p).reason,reason);
(async()=>{
 assert.equal(api.isAvailable(),true);
 assert.equal(api.inspect(a).baseline,2);
 assert.equal(api.inspect(a).tracked,0);
 assert.equal((await apply('p',1,'permanent')).total,3);
 assert.equal(a.system.attributes.hp.value,25,'native current HP follows max, no extra HP writes');
 assert.deepEqual(a.writes,[3]);
 assert.equal((await apply('p',1,'permanent')).duplicate,true);
 await result(apply('p',2,'permanent'),'negative-levels-operation-id-conflict');
 assert.equal(a.writes.length,1);
 assert.equal((await apply('t',2,'expire',{durationSeconds:600})).total,5);
 assert.equal(api.inspect(a).entries.find(e=>e.id==='t').dueAt,700);
 await result(change('expire','t','expire-t',{dueAt:700}),'negative-levels-not-due-or-stale');
 game.time.worldTime=700;
 assert.equal(api.inspect(a).due.length,1);
 assert.equal((await change('expire','t','expire-t',{dueAt:700})).total,3);
 assert.equal((await change('expire','t','expire-t',{dueAt:700})).duplicate,true);
 assert.equal((await apply('save',3,'save-permanent',{dc:17})).total,6);
 const due=87100;game.time.worldTime=due;
 await result(change('resolveSave','save','short',{dueAt:due,results:[true]}),'negative-levels-one-save-per-level-required');
 const saved=await change('resolveSave','save','save1',{dueAt:due,results:[true,false,true]});
 assert.equal(saved.total,4);assert.equal(saved.entries.find(e=>e.id==='save').permanent,1);
 assert.equal(saved.entries.find(e=>e.id==='save').temporary,0);
 assert.equal((await change('resolveSave','save','save1',{dueAt:due,results:[true,false,true]})).duplicate,true);
 assert.equal((await change('restore','save','rest1',{permanent:1})).total,3);
 assert.equal((await change('restore','save','rest1',{permanent:1})).duplicate,true);
 await result(change('restore','save','rest2',{permanent:1}),'negative-levels-invalid-restoration');
 assert.equal((await apply('repeat',2,'save-repeat',{dc:15})).total,5);
 const due2=due+86400;game.time.worldTime=due2;
 const repeat=await change('resolveSave','repeat','repeat1',{dueAt:due2,results:[true,false]});
 assert.equal(repeat.total,4);assert.equal(repeat.entries.find(e=>e.id==='repeat').dueAt,due2+86400);
 await result(change('resolveSave','repeat','repeat2',{dueAt:due2,results:[true]}),'negative-levels-not-due-or-stale');
 assert.equal((await change('restore','repeat','rest3',{temporary:1})).total,3);
 // One shared native aggregate; unknown existing levels are never classified.
 a.setNative(5);assert.equal(api.inspect(a).synchronized,false);
 await result(apply('mismatch',1,'permanent'),'negative-levels-native-mismatch');
 assert.equal((await api.review({actor:a,decision:'rebase',adjudicated:true})).baseline,4);
 assert.equal(api.inspect(a).synchronized,true);
 // Native explicit immunities and custom defenses require adjudication.
 a.system.traits.ci=prepared(['energyDrain']);
 await result(apply('im',1,'permanent'),'negative-levels-immune');
 a.system.traits.ci=prepared([],['custom']);
 await result(apply('im',1,'permanent'),'negative-levels-immunity-review');
 a.system.traits.ci=prepared();a.system.traits.creatureTypes=prepared(['undead']);
 await result(apply('im',1,'permanent'),'negative-levels-immune');
 a.system.traits.creatureTypes=prepared(['humanoid']);
 assert.equal((await api.apply({actor:synthetic,id:'p',source:'Item.source',amount:2,mode:'permanent',adjudicated:true})).total,2);
 assert.equal(a.native,5);assert.equal(synthetic.native,2);
 // Permissions and disabled/conflicting environments never write.
 for(const toggle of [()=>{game.user.isGM=false},()=>{leader=false},()=>{ad.active=true},()=>{game.system.version='11.12'}]){
  toggle();await result(apply('disabled',1,'permanent'),'negative-levels-gm-or-engine-unavailable');
  game.user.isGM=true;leader=true;ad.active=false;game.system.version='11.11';
 }
 assert.equal(a.native,5);
 // Receipt write failure never reaches Actor; failed or uncertain Actor
 // writes require explicit reconciliation, with no automatic replay.
 failSet=true;await result(apply('before',1,'permanent'),'setting unavailable');failSet=false;
 assert.equal(a.native,5);
 a.fail='before';await result(apply('before',1,'permanent'),'negative-levels-pending-review');a.fail=null;
 await result(apply('before',1,'permanent'),'negative-levels-pending-review');
 await result(api.review({actor:a,decision:'commit',adjudicated:true}),'negative-levels-native-mismatch');
 assert.equal((await api.review({actor:a,decision:'abort',adjudicated:true})).total,5);
 a.fail='after';await result(apply('after',1,'permanent'),'negative-levels-pending-review');a.fail=null;
 assert.equal(a.native,6);
 await result(api.review({actor:a,decision:'abort',adjudicated:true}),'negative-levels-native-mismatch');
 assert.equal((await api.review({actor:a,decision:'commit',adjudicated:true})).total,6);
 assert.equal((await apply('after',1,'permanent')).duplicate,true);
 failFinal=true;await result(apply('final',1,'permanent'),'negative-levels-pending-review');failFinal=false;
 assert.equal((await api.review({actor:a,decision:'commit',adjudicated:true})).total,7);
 // Permanent conversion without a native count change is not an Actor write.
 assert.equal((await apply('allfail',1,'save-permanent',{dc:10})).total,8);
 const allDue=game.time.worldTime+86400;game.time.worldTime=allDue;const writes=a.writes.length;
 assert.equal((await change('resolveSave','allfail','allfail-result',{dueAt:allDue,results:[false]})).total,8);
 assert.equal(a.writes.length,writes);
 const lethal=await apply('lethal',4,'permanent');assert.equal(lethal.deathReview,true);
 assert.equal(warnings.length,1);assert.equal(a.statuses.has('dead'),false);
 // No implicit resurrection; no native HP or condition writes.
 a.statuses.add('dead');
 assert.equal((await change('restore','lethal','rest-lethal',{permanent:4})).dead,true);
 assert.equal(a.statuses.has('dead'),true);
 // Reload uses the world setting, not a local flag or memory.
 const before=api.inspect(a);
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/negative-levels.js'),'utf8'),{...ctx});
 hooks.get('ready')();
 assert.equal(mod.api.negativeLevels.inspect(a).total,before.total);
 assert.equal((await mod.api.negativeLevels.apply({actor:a,id:'p',source:'Item.source',amount:1,mode:'permanent',adjudicated:true})).duplicate,true);
 console.log('PASS negative levels: native aggregate, explicit recovery, immunity, receipts, pending review, synthetic isolation, permissions and death review');
})().catch(e=>{console.error(e);process.exitCode=1;});
