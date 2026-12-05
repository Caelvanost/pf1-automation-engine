'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const hooks=new Map(),settings=new Map(),docs=new Map(),ns='pf1-automation-engine';
let leader=true,enabled=true,other=false,seq=0,choice=true,change=null,reports=0,objectCalls=0,objectTarget=null,regenCalls=0;
class ApplyDamage{
 constructor(actor,card,button){this.value=12;this.extraOptions={message:card,element:button,attackIndex:0,reference:card.uuid};this.targets=new Map([['a',{actor}]]);this.rendered=true;}
 async close(){if(this.failClose)throw Error('close failed');if(!this.keepRendered)this.rendered=false;}
 static _onApply(){}
}
ApplyDamage._onApply.pf1aeAttackDialogWrapped=true;
const game={release:{generation:13},system:{id:'pf1',version:'11.11'},user:{isGM:true},i18n:{lang:'fr'},messages:new Map(),
 modules:{get:id=>id===ns?mod:{active:other}},settings:{register:(_n,k,d)=>{if(!settings.has(k))settings.set(k,d.default);},
 get:(n,k)=>n==='pf1'?{getActorConfig:()=>({rules:{useWoundsAndVigor:false}})}:settings.get(k),
 async set(_n,k,v){settings.set(k,JSON.parse(JSON.stringify(v)));return v;}}};
const card={id:'card',uuid:'ChatMessage.card'},button={dataset:{action:'applyDamage'}};
game.messages.set(card.id,card);
const mod={active:true,api:{generic:{isLeader:()=>leader},damageResolution:{
 isAvailable:()=>enabled,cardButtonArgs:(m,b)=>m===card&&b===button?{message:m,index:0,critical:false,ratio:1}:null,
 previewCard:({actor})=>({supported:true,targetKind:'creature',total:actor.damage??12,asNonlethal:false,components:[]}),
 previewObjectCard:()=>({supported:true,total:7,objectHealth:{remaining:13,max:20}})},
 attackOutcomes:{_reportControlledDamage:async x=>{reports++;assert.equal(x.before.hp-x.after.hp,9);return {processed:true};}},
 periodicHealing:{handlesDamage:a=>a.regen===true,applyDamageCard:async d=>{regenCalls++;return {supported:true};}},
 equippedObjects:{hasTarget:()=>!!objectTarget,target:()=>objectTarget,list:a=>[{itemUuid:a.uuid+'.Item.sword',itemId:'sword',name:'Sword',hardness:5,hp:20,maxHp:20}],routeCard:async()=>{objectCalls++;return {supported:true};}}}};
const canvas={tokens:{controlled:[]}};
const ctx={game,canvas,pf1:{applications:{ApplyDamage}},foundry:{utils:{randomID:()=>String(++seq)},applications:{api:{DialogV2:{confirm:async()=>{if(change)change();return choice;}}}}},
 fromUuid:async id=>docs.get(id),ui:{notifications:{warn(){}}},Hooks:{once:(k,v)=>hooks.set(k,v),on:(k,v)=>hooks.set(k,v)}};
function load(){vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/native-damage-dialog.js'),'utf8'),{...ctx});hooks.get('init')();hooks.get('ready')();return mod.api.nativeDamageDialog;}
let api=load();
function actor(uuid){
 const a={uuid,documentName:'Actor',type:'npc',name:uuid,statuses:new Set(),system:{traits:{living:true,regen:''},attributes:{hp:{value:40,max:40,temp:3,nonlethal:0}}},writes:0,
 async applyDamage(n,o){assert.equal(o.interactive,false);assert.equal(o.reduction,0);assert.equal(o.ratio,1);this.writes++;
 const hp=this.system.attributes.hp,t=Math.min(hp.temp,n);hp.temp-=t;hp.value-=n-t;if(this.fail)throw Error('uncertain');return this;}};
 docs.set(uuid,a);return a;
}
const a=actor('Actor.a'),b=actor('Actor.b');
const app=x=>new ApplyDamage(x,card,button);
const apply=x=>api.apply(x,{adjudicated:true});
(async()=>{
 assert.equal(api.isEnabled(),false);assert.equal((await apply(app(a))).supported,false);
 settings.set('nativeDamagePreview',true);
 const first=app(a);assert.equal(api.preview(first).rows[0].plan.total,12);
 assert.equal(a.writes,0);assert.equal(api.guardNativeApply(first),true);
 choice=false;assert.equal((await apply(first)).cancelled,true);assert.equal(first.rendered,true);assert.equal(a.writes,0);
 choice=true;const r=await apply(first);assert.equal(r.supported,true);assert.equal(first.rendered,false);assert.equal(a.system.attributes.hp.value,31);assert.equal(a.writes,1);assert.equal(reports,1);
 assert.equal((await apply(first)).supported,false);assert.equal(api.guardNativeApply(first),false);
 const multiple=app(a);multiple.targets.set('b',{actor:b});
 assert.equal(api.preview(multiple).rows.length,2);assert.equal((await apply(multiple)).reason,'native-preview-single-target-required');
 const stale=app(b);change=()=>{b.damage=13;};assert.equal((await apply(stale)).reason,'native-preview-plan-changed');assert.equal(b.writes,0);change=null;delete b.damage;
 const noClose=app(b);noClose.keepRendered=true;assert.equal((await apply(noClose)).reason,'native-preview-close-unconfirmed');assert.equal(b.writes,0);
 const noSource=app(b);noSource.extraOptions.element={};assert.equal(api.preview(noSource).supported,false);
 const g=actor('Actor.regen');g.regen=true;g.system.traits.regen='5';assert.equal((await apply(app(g))).supported,true);assert.equal(regenCalls,1);assert.equal(g.writes,0);
 g.regen=false;assert.equal((await apply(app(g))).reason,'native-preview-regeneration-manual');
 const tok={actor:b,document:{uuid:'Scene.s.Token.b'}};canvas.tokens.controlled=[tok];
 objectTarget={actorUuid:b.uuid,tokenUuid:tok.document.uuid,itemUuid:b.uuid+'.Item.sword',review:false};
 const object=app(b);assert.equal(api.guardNativeApply(object),false);assert.equal(api.preview(object).rows[0].mode,'object');
 assert.equal((await apply(object)).supported,true);assert.equal(objectCalls,1);assert.equal(b.writes,0);
 const heal=app(b);heal.isHealing=true;assert.equal(api.guardNativeApply(heal),true);
 assert.equal(api.preview(app(a)).rows[0].plan.supported,false);objectTarget=null;
 b.fail=true;const bad=await apply(app(b));assert.equal(bad.reason,'uncertain');assert.equal(b.writes,1);
 api=load();assert.equal((await apply(app(b))).reason,'native-preview-pending-review');assert.equal(b.writes,1);
 const pending=api.receipts().find(x=>x.actorUuid===b.uuid&&x.state==='pending');
 assert.equal((await api.reviewPending({id:pending.id,actorUuid:b.uuid,adjudicated:true})).reviewed,true);
 assert.equal(api.receipts().find(x=>x.id===pending.id).state,'reviewed');
 ApplyDamage._onApply.pf1aeAttackDialogWrapped=false;assert.equal((await apply(app(a))).supported,false);
 leader=false;assert.equal(api.isEnabled(),false);leader=true;other=true;assert.equal(api.isEnabled(),false);
 console.log('PASS native damage dialog: exact card, preview, exclusive close, native guard, regeneration, object routing and durable review');
})().catch(e=>{console.error(e);process.exitCode=1;});
