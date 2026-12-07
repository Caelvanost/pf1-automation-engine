'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',hooks=new Map(),docs=new Map();
let leader=true,enabled=true,choice='apply',previewTotal=12,changeOnDialog=null,updates=0,seq=0,approved=false,playerOwned=false;
let choices=[],materialRules=[],dialogButtons=[];
const settings=new Map(),events=[],scripts=[];
const source={actorUuid:'Actor.attacker',itemUuid:'Actor.attacker.Item.weapon',actionId:'attack'};
const warnings=[],notices=[];
const mod={api:{generic:{isLeader:()=>leader},damageResolution:{
 isAvailable:()=>enabled,previewObjectCard:({hardness,hp,maxHp,message,index,objectMultipliers})=>{
  const total=Math.max(0,Math.floor(previewTotal*(objectMultipliers?.[0]?.multiplier??1))-hardness),remaining=Math.max(0,hp-total);
  return {supported:true,total,components:[{raw:previewTotal,types:['slashing']}],source,card:{messageId:message.id,index},objectHealth:{before:hp,max:maxHp,remaining,destroyed:remaining===0,broken:remaining>0&&remaining*2<=maxHp}};
 }}}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},users:[{isGM:true},{isGM:false}],messages:new Map(),i18n:{lang:'fr'},modules:{get:id=>id===ns?mod:null},settings:{register:(_n,k,d)=>settings.set(k,d.default),get:(_n,k)=>settings.get(k),set:async(_n,k,v)=>{settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
mod.api.scriptApprovals={check:()=>({approved})};
const canvas={tokens:{controlled:[]}};
const foundry={utils:{randomID:()=>String(++seq)},applications:{api:{DialogV2:{wait:async d=>{dialogButtons=d.buttons.map(b=>b.action);if(changeOnDialog)changeOnDialog();return choices.length?choices.shift():choice;},prompt:async()=>materialRules}}}};
const ctx={game,canvas,foundry,ui:{notifications:{warn:x=>warnings.push(x),info:x=>notices.push(x)}},fromUuid:async id=>docs.get(id),
 Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v),callAll:(name,event)=>events.push({name,event})},console};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/equipped-objects.js'),'utf8'),ctx);
hooks.get('init')();hooks.get('ready')();
const api=mod.api.equippedObjects;
function fixture(tokenId,actorId){
 const actor={uuid:actorId,items:new Map(),system:{attributes:{hp:{value:40}}}};
 const token={documentName:'Token',uuid:tokenId,actor};
 docs.set(tokenId,token);
 return {actor,token};
}
function item(actor,id,extra={}){
 const x={documentName:'Item',id,uuid:actor.uuid+'.Item.'+id,name:id,actor,isPhysical:true,inContainer:false,
 system:{equipped:true,quantity:1,hp:{base:20,value:20,max:20,offset:0},hardness:{total:5}},
 get isBroken(){return this.system.hp.value*2<=this.system.hp.max;},
 toObject(){const h=this.system.hp;return {system:{hp:h.offset===0?{base:h.base}:{base:h.base,offset:h.offset},hardness:this.system.hardness.total}};},
 async update(d){
  assert.deepEqual(Object.keys(d),['system.hp.offset']);updates++;
  this.system.hp.offset=d['system.hp.offset'];this.system.hp.value=this.system.hp.max+this.system.hp.offset;
  if(this.fail)throw Error('uncertain');return this;
 },...extra};
 actor.items.set(id,x);return x;
}
const a=fixture('Scene.s.Token.a','Actor.a'),b=fixture('Scene.s.Token.b','Scene.s.Token.b.Actor.b');
const sword=item(a.actor,'sword'),shield=item(a.actor,'shield'),other=item(b.actor,'sword');
item(a.actor,'stack',{system:{equipped:true,quantity:2,hp:{value:10,max:10,offset:0},hardness:{total:5}}});
item(a.actor,'unequipped',{system:{equipped:false,quantity:1,hp:{value:10,max:10,offset:0},hardness:{total:5}}});
item(a.actor,'bad',{system:{equipped:true,quantity:1,hp:{value:10,max:10,offset:1},hardness:{total:5}}});
const invalid=fixture('Scene.s.Token.invalid','Actor.invalid');
item(invalid.actor,'missing-negative',{system:{equipped:true,quantity:1,hp:{base:20,max:20,value:19,offset:-1},hardness:{total:5}},toObject(){return {system:{hp:{base:20}}};}});
item(invalid.actor,'null-offset',{toObject(){return {system:{hp:{base:20,offset:null}}};}});
item(invalid.actor,'missing-source',{toObject(){return {system:{}};}});
item(invalid.actor,'base-mismatch',{toObject(){return {system:{hp:{base:35}}};}});
item(invalid.actor,'explicit-zero',{toObject(){return {system:{hp:{offset:0}}};}});
const observed=fixture('Scene.s.Token.observed','Actor.observed');
const armor=item(observed.actor,'armor',{system:{equipped:true,quantity:1,hp:{base:35,max:35,value:35,offset:0},hardness:{base:10,total:10}}});
const attackActor={uuid:source.actorUuid,documentName:'Actor',items:new Map(),testUserPermission:()=>playerOwned};
const attackItem={uuid:source.itemUuid,documentName:'Item',actor:attackActor,actions:new Map([['attack',{id:'attack'}]]),testUserPermission:()=>playerOwned,scriptCalls:[]};
for(const name of ['applied','broken','destroyed'])attackItem.scriptCalls.push({id:name,name:'PF1AE:objectDamage:'+name,category:'postUse',execute:async(_s,{event})=>scripts.push(event)});
attackActor.items.set('weapon',attackItem);docs.set(attackActor.uuid,attackActor);docs.set(attackItem.uuid,attackItem);
const button={disabled:false},args={message:{id:'card'},index:0,ratio:1,critical:false};
game.messages.set('card',args.message);
const route=(extra={})=>api.routeCard({args,button,...extra});
const select=(token,id)=>api.select({token,itemId:id,adjudicated:true});
const control=token=>canvas.tokens.controlled=[{document:token}];
(async()=>{
 assert.equal(api.isAvailable(),true);
 assert.equal(JSON.stringify(api.list(invalid.actor).map(s=>s.itemId)),JSON.stringify(['explicit-zero']));
 assert.equal(api.inspect(invalid.actor).filter(e=>e.reason==='object-native-durability-unverified').length,4);
 assert.equal(api.inspect(a.actor).find(e=>e.itemId==='stack').reason,'object-not-single-equipped-item');
 assert.equal(api.list(observed.actor)[0].hp,35);assert.equal(api.list(observed.actor)[0].hardness,10);
 assert.equal(armor.toObject().system.hp.offset,undefined);
 // Exercise the real HUD chooser callback, not just the select API. In a
 // native HTMLFormControlsCollection, .item is a method; namedItem resolves
 // the select even when its name collides with that method.
 const originalPrompt=foundry.applications.api.DialogV2.prompt;
 let hudValue='armor',hudMode='select';
 const hudWarnings=warnings.length,hudUpdates=updates;
 foundry.applications.api.DialogV2.prompt=async d=>{
  if(hudMode==='close')return null;
  if(hudMode==='unexpected')return true;
  const elements={item(){return null;},namedItem:name=>name==='item'&&hudMode!=='missing'?{value:hudValue}:null};
  const result=d.ok.callback(null,{form:{elements}});
  return result===undefined?true:result;
 };
 try{
  control(observed.token);
  await ctx.eoChoose(null,observed.token);
  assert.equal(api.target()?.itemId,'armor');assert.equal(api.target()?.tokenUuid,observed.token.uuid);
  assert.equal(warnings.length,hudWarnings);
  hudMode='close';await ctx.eoChoose(null,observed.token);
  assert.equal(api.target()?.itemId,'armor');assert.equal(warnings.length,hudWarnings);
  hudMode='missing';await ctx.eoChoose(null,observed.token);
  assert.equal(api.target()?.itemId,'armor');assert.match(warnings.at(-1),/object-invalid-selection/);
  assert.equal(warnings.length,hudWarnings+1);
  hudMode='unexpected';await ctx.eoChoose(null,observed.token);
  assert.equal(api.target()?.itemId,'armor');assert.match(warnings.at(-1),/object-invalid-selection/);
  assert.equal(warnings.length,hudWarnings+2);
  hudMode='select';hudValue='nonexistent';await ctx.eoChoose(null,observed.token);
  assert.equal(api.target()?.itemId,'armor');assert.match(warnings.at(-1),/object-not-single-equipped-item/);
  hudValue='';await ctx.eoChoose(null,observed.token);
  assert.equal(api.hasTarget(),false);assert.equal(updates,hudUpdates);
 }finally{foundry.applications.api.DialogV2.prompt=originalPrompt;api.clear();}
 assert.equal(JSON.stringify(api.list(a.actor).map(s=>s.itemId)),JSON.stringify(['sword','shield']));
 assert.equal(select(a.token,'stack').supported,false);
 control(a.token);assert.equal(select(a.token,'sword').supported,true);
 assert.equal(api.hasTarget(),true);
 const r=await route();assert.equal(r.remaining,13);assert.equal(sword.system.hp.offset,-7);assert.equal(updates,1);
 assert.equal(a.actor.system.attributes.hp.value,40);assert.equal(shield.system.hp.value,20);
 assert.equal(r.event.damageApplied,7);assert.equal(r.event.targetItemUuid,sword.uuid);assert.equal(events.length,1);assert.equal(scripts.length,1);
 assert.equal(api.receipts()[0].state,'applied');
 assert.equal((await route({objectMultipliers:[]})).reason,'object-material-adjudication-required');
 playerOwned=true;
 const broken=await route();assert.equal(broken.remaining,6);assert.equal(sword.isBroken,true);
 assert.equal(broken.event.newlyBroken,true);assert.equal(broken.notifications.refused,2);assert.equal(scripts.length,1);assert.equal(events.length,3);
 approved=true;
 control(b.token);assert.equal((await route()).reason,'object-select-original-token-or-clear-target');assert.equal(other.system.hp.value,20);
 control(a.token);
 choice='cancel';assert.equal((await route()).cancelled,true);assert.equal(sword.system.hp.value,6);
 choice='spare';const spared=await route();assert.equal(spared.remaining,1);assert.equal(sword.system.hp.value,1);assert.equal(spared.event.excessDamage,0);assert.equal(spared.event.spared,true);assert.equal(spared.event.newlyBroken,false);
 choice='destroy';const destroyed=await route();assert.equal(destroyed.destroyed,true);assert.equal(sword.system.hp.value,0);assert.equal(destroyed.event.excessDamage,6);assert.equal(events.at(-1).event.type,'objectDamage:destroyed');assert.equal(scripts.at(-1).type,'objectDamage:destroyed');
 assert.equal((await route()).reason,'object-destroyed-clear-target');assert.equal(api.hasTarget(),true);
 api.clear();assert.equal(api.hasTarget(),false);
 control(b.token);select(b.token,'sword');choice='apply';
 assert.equal((await route()).remaining,13);assert.equal(other.system.hp.value,13);
 assert.equal(a.actor.system.attributes.hp.value,40);
 changeOnDialog=()=>{other.system.hp.offset--;other.system.hp.value--;};
 assert.equal((await route()).reason,'object-plan-changed');changeOnDialog=null;
 assert.equal((await route({event:{shiftKey:true}})).reason,'object-card-review');
 assert.equal((await route({args:null})).reason,'object-card-review');
 other.system.equipped=false;assert.equal((await route()).reason,'object-not-single-equipped-item');
 other.system.equipped=true;other.fail=true;choice='apply';
 assert.equal((await route()).reason,'uncertain');assert.equal(api.target().review,true);
 const n=updates;assert.equal((await route()).reason,'object-pending-review-clear-target');assert.equal(updates,n);
 api.clear();const pending=api.receipts().find(x=>x.state==='pending');assert.equal(select(b.token,'sword').reason,'object-pending-review');
 assert.equal((await api.reviewPending({id:pending.id,itemUuid:'wrong',adjudicated:true})).supported,false);
 assert.equal((await api.reviewPending({id:pending.id,itemUuid:pending.itemUuid,adjudicated:true})).reviewed,true);
 assert.equal(select(b.token,'sword').supported,true);api.clear();
 control(a.token);select(a.token,'shield');
 const count=updates;previewTotal=12;choices=['material','apply'];materialRules=[{types:['slashing'],multiplier:0}];
 assert.equal((await route()).remaining,20);assert.equal(updates,count,'immune material produces no write');
 previewTotal=25;choice='spare';assert.equal((await route()).cancelled,true);assert.ok(!dialogButtons.includes('spare'),'exact zero cannot be spared');
 choice='destroy';assert.equal((await route()).event.excessDamage,0);api.clear();
 control(observed.token);assert.equal(select(observed.token,'armor').supported,true);
 previewTotal=15;choice='apply';const armorHit=await route();assert.equal(armorHit.remaining,30);
 assert.equal(armor.toObject().system.hp.offset,-5);assert.equal(observed.actor.system.attributes.hp.value,40);
 assert.equal(api.list(observed.actor)[0].hp,30);api.clear();
 leader=false;assert.equal(select(a.token,'shield').supported,false);leader=true;
 enabled=false;assert.equal(select(a.token,'shield').supported,false);
 assert.equal(button.disabled,false);assert.ok(warnings.length);assert.ok(notices.length);
 console.log('PASS equipped object targeting: native offset, exact token, repeated application, destruction choice, stale/uncertain guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
