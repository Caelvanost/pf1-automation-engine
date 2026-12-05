'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ns='pf1-automation-engine',hooks=new Map(),settings=new Map(),docs=new Map();
let leader=true,enabled=true,calls=[],writes=0,menu=null;
const a={uuid:'Actor.a',documentName:'Actor',name:'A',system:{attributes:{hp:{value:12,max:30,temp:0,nonlethal:0},energyDrain:2}},statuses:new Set()};
const b={uuid:'Scene.s.Token.t.Actor.b',documentName:'Actor',name:'B',system:{attributes:{hp:{value:7,max:15,temp:0,nonlethal:0},energyDrain:0}},statuses:new Set()};
const item={uuid:b.uuid+'.Item.sword',documentName:'Item',actor:b,name:'Sword',system:{hp:{value:4,max:10},hardness:{total:5}},isBroken:true};
for(const x of [a,b,item])docs.set(x.uuid,x);
const pairs=[
 ['bleedTurnReceipts',[{key:'bleed',actorUuid:a.uuid,status:'pending'},{key:'old',status:'skipped'}]],
 ['periodicHealingReceipts',[{key:'ph',actorUuid:a.uuid,state:'pending'},{key:'manual',actorUuid:b.uuid,state:'review'}]],
 ['equippedObjectDamageReceipts',[{id:'eo',actorUuid:b.uuid,itemUuid:item.uuid,state:'pending'}]],
 ['massiveDamageReceipts',[{id:'md',actorUuid:a.uuid,state:'rolling'}]],
 ['nativeDamagePreviewReceipts',[{id:'nd',actorUuid:a.uuid,state:'pending'}]],
 ['actionResultReceipts',[{id:'ar',actorUuid:a.uuid,state:'pending'}]],
 ['negativeLevelLedger',[{actorUuid:a.uuid,pending:{before:1,after:2}},{actorUuid:b.uuid,autoSave:{rolls:[]}}]],
 ['periodicHealingProfiles',[{actorUuid:b.uuid,damageReview:true}]]
];
for(const [k,v] of pairs)settings.set(k,v);
settings.set('genericEnabled',true);
const before=JSON.stringify([...settings]);
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},i18n:{lang:'fr'},
 modules:{get:id=>id===ns?mod:null},settings:{get:(_n,k)=>settings.get(k),set:async()=>{writes++;throw Error('direct setting write');},registerMenu:(_n,_k,m)=>menu=m}};
const mod={active:true,api:{generic:{isLeader:()=>leader},migration:{status:()=>({complete:true,running:false})}}};
const mock=(service,method)=>async d=>{calls.push({service,method,d});return {supported:true};};
for(const [service,method] of [['bleed','reviewPending'],['periodicHealing','review'],['equippedObjects','reviewPending'],['massiveDamage','reviewPending'],['nativeDamageDialog','reviewPending'],['actionResults','reviewPending'],['negativeLevels','review']])
 mod.api[service]={isAvailable:()=>enabled,isEnabled:()=>enabled,[method]:mock(service,method)};
class FormApplication{static get defaultOptions(){return {};}}
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/review-centre.js'),'utf8'),{game,FormApplication,Hooks:{once:(k,v)=>hooks.set(k,v)},fromUuid:async id=>docs.get(id),foundry:{utils:{mergeObject:(a,b)=>({...a,...b})}}});
hooks.get('init')();hooks.get('ready')();
const api=mod.api.reviewCentre;
async function review(service,recordId,decision='acknowledge',override={}){
 const x=await api.inspect({service,recordId});
 return api.review({service,recordId,decision,expectedRecord:x.row.record,expectedLive:x.live,adjudicated:true,...override});
}
(async()=>{
 assert.equal(menu.restricted,true);assert.equal(menu.type.defaultOptions.template,'modules/pf1-automation-engine/templates/review-centre.hbs');
 const data=await new menu.type().getData();assert.equal(data.rows.length,10);assert.equal(data.services.length,8);
 assert.equal(JSON.stringify([...settings]),before,'opening the menu does not migrate or change old records');
 assert.equal(api.snapshot().migration.complete,true);
 const detail=await api.inspect({service:'equippedObjects',recordId:'eo'});assert.equal(detail.live.itemHp,4);assert.equal(detail.live.hardness,5);
 assert.equal((await review('equippedObjects','eo')).supported,true);assert.equal(calls.at(-1).d.itemUuid,item.uuid);
 assert.equal((await review('bleed','bleed')).supported,true);assert.equal(calls.at(-1).d.key,'bleed');
 assert.equal((await review('periodicHealing','ph')).supported,true);assert.equal(calls.at(-1).d.actor,a.uuid);
 assert.equal((await review('negativeLevels',a.uuid,'commit')).supported,true);assert.equal(calls.at(-1).d.decision,'commit');
 assert.equal((await review('massiveDamage','md')).supported,true);assert.equal(calls.at(-1).d.id,'md');
 assert.equal((await review('nativeDamageDialog','nd')).supported,true);assert.equal(calls.at(-1).d.id,'nd');
 assert.equal((await review('actionResults','ar')).supported,true);assert.equal(calls.at(-1).d.id,'ar');
 assert.equal((await review('periodicHealing','manual')).supported,false);
 assert.equal((await review('negativeLevels',b.uuid,'abort')).supported,false);
 assert.equal((await review('regeneration',b.uuid)).supported,false);
 assert.equal((await review('bleed','bleed','acknowledge',{expectedRecord:{}})).reason,'review-record-changed');
 assert.equal((await review('bleed','bleed','acknowledge',{expectedLive:{}})).reason,'review-native-state-changed');
 assert.equal((await review('bleed','bleed','acknowledge',{adjudicated:false})).supported,false);
 docs.delete(item.uuid);assert.equal((await review('equippedObjects','eo')).reason,'review-native-state-changed');docs.set(item.uuid,item);
 enabled=false;assert.equal(api.snapshot().rows.find(x=>x.service==='massiveDamage').available,false);
 assert.equal((await review('massiveDamage','md')).supported,false);enabled=true;
 leader=false;assert.equal(api.snapshot().leader,false);assert.equal((await review('bleed','bleed')).supported,false);leader=true;
 settings.set('massiveDamageReceipts',[{id:'x',state:'review',actorUuid:a.uuid},{id:'x',state:'review',actorUuid:b.uuid}]);
 assert.equal(api.snapshot().services.find(s=>s.id==='massiveDamage').valid,false);
 assert.ok(api.snapshot().rows.some(x=>x.service==='bleed'),'one corrupt ledger does not hide other services');
 game.user.isGM=false;assert.equal(api.snapshot().supported,false);assert.equal((await api.inspect({service:'bleed',recordId:'bleed'})).supported,false);
 assert.equal(writes,0,'centre delegates all writes');
 assert.ok(api.eventCatalog().some(x=>x.subscription==='PF1AE:objectDamage:destroyed'));
 assert.ok(api.eventCatalog().some(x=>x.subscription==='PF1AE:massiveDamage:death'));assert.equal(api.eventCatalog().find(x=>x.type==='massiveDamage:required').subscription,null);
 console.log('PASS review centre: read-only legacy data, seven ledgers, exact delegates, stale/missing/disabled/authority guards and event catalogue');
})().catch(e=>{console.error(e);process.exitCode=1;});
