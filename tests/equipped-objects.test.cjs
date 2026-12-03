'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ns='pf1-automation-engine',hooks=new Map(),docs=new Map();
let leader=true,enabled=true,choice='apply',previewTotal=12,changeOnDialog=null,updates=0;
const warnings=[],notices=[];
const mod={api:{generic:{isLeader:()=>leader},damageResolution:{
 isAvailable:()=>enabled,previewObjectCard:({hardness,hp,maxHp})=>{
  const total=Math.max(0,previewTotal-hardness),remaining=Math.max(0,hp-total);
  return {supported:true,total,objectHealth:{before:hp,max:maxHp,remaining,destroyed:remaining===0,broken:remaining>0&&remaining*2<=maxHp}};
 }}}};
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},i18n:{lang:'fr'},modules:{get:id=>id===ns?mod:null}};
const canvas={tokens:{controlled:[]}};
const foundry={applications:{api:{DialogV2:{wait:async()=>{if(changeOnDialog)changeOnDialog();return choice;}}}}};
const ctx={game,canvas,foundry,ui:{notifications:{warn:x=>warnings.push(x),info:x=>notices.push(x)}},fromUuid:async id=>docs.get(id),
 Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v)}};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/equipped-objects.js'),'utf8'),ctx);
hooks.get('ready')();
const api=mod.api.equippedObjects;
function fixture(tokenId,actorId){
 const actor={uuid:actorId,items:new Map(),system:{attributes:{hp:{value:40}}}};
 const token={documentName:'Token',uuid:tokenId,actor};
 docs.set(tokenId,token);
 return {actor,token};
}
function item(actor,id,extra={}){
 const x={documentName:'Item',id,uuid:actor.uuid+'.Item.'+id,name:id,actor,isPhysical:true,inContainer:false,
 system:{equipped:true,quantity:1,hp:{value:20,max:20,offset:0},hardness:{total:5}},
 get isBroken(){return this.system.hp.value*2<=this.system.hp.max;},
 toObject(){return {system:{hp:{offset:this.system.hp.offset}}};},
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
const button={disabled:false},args={message:{id:'card'},index:0,ratio:1,critical:false};
const route=(extra={})=>api.routeCard({args,button,...extra});
const select=(token,id)=>api.select({token,itemId:id,adjudicated:true});
const control=token=>canvas.tokens.controlled=[{document:token}];
(async()=>{
 assert.equal(api.isAvailable(),true);
 assert.equal(JSON.stringify(api.list(a.actor).map(s=>s.itemId)),JSON.stringify(['sword','shield']));
 assert.equal(select(a.token,'stack').supported,false);
 control(a.token);assert.equal(select(a.token,'sword').supported,true);
 assert.equal(api.hasTarget(),true);
 const r=await route();assert.equal(r.remaining,13);assert.equal(sword.system.hp.offset,-7);assert.equal(updates,1);
 assert.equal(a.actor.system.attributes.hp.value,40);assert.equal(shield.system.hp.value,20);
 assert.equal((await route()).remaining,6);assert.equal(sword.isBroken,true);
 control(b.token);assert.equal((await route()).reason,'object-select-original-token-or-clear-target');assert.equal(other.system.hp.value,20);
 control(a.token);
 choice='cancel';assert.equal((await route()).cancelled,true);assert.equal(sword.system.hp.value,6);
 choice='spare';assert.equal((await route()).remaining,1);assert.equal(sword.system.hp.value,1);
 choice='destroy';assert.equal((await route()).destroyed,true);assert.equal(sword.system.hp.value,0);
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
 api.clear();leader=false;assert.equal(select(a.token,'shield').supported,false);leader=true;
 enabled=false;assert.equal(select(a.token,'shield').supported,false);
 assert.equal(button.disabled,false);assert.ok(warnings.length);assert.ok(notices.length);
 console.log('PASS equipped object targeting: native offset, exact token, repeated application, destruction choice, stale/uncertain guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
