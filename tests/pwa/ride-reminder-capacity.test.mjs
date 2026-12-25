import test from 'node:test';
import assert from 'node:assert/strict';
import {changeSubscription,claimDue,subscriptionId,DAY,MAX_SUBSCRIPTIONS,MAX_CLAIMS_PER_RUN} from '../../src/pwa/push/policy.ts';
import {updateRegistry} from '../../src/pwa/push/registry-cas.ts';
import {subscriptionReply} from '../../src/pwa/push/reply.ts';
import {postPush,discardCapacitySubscription} from '../../src/pwa/reminder-opt-out.ts';
import {isReminderCapacity,REMINDER_CAPACITY_CODE} from '../../src/pwa/reminder-capacity.ts';

const at=1000*DAY;
const sub=i=>({endpoint:'https://fcm.googleapis.com/fcm/send/local-capacity-'+i,keys:{p256dh:Buffer.alloc(65,4).toString('base64url'),auth:Buffer.alloc(16,3).toString('base64url')}});
function full(n=MAX_SUBSCRIPTIONS,now=at){
 const state={};
 for(let i=0;i<n;i++)assert.equal(changeSubscription(state,'enable',sub(i),now).active,true);
 return state;
}
test('249, 250, 251 synthetic registrations: explicit capacity result, no count or credentials in response',()=>{
 const state=full(249);
 assert.equal(Object.keys(state).length,249);
 assert.deepEqual(subscriptionReply(changeSubscription(state,'enable',sub(249),at)),{status:200,body:{active:true}});
 assert.equal(Object.keys(state).length,250);
 const result=changeSubscription(state,'enable',sub(250),at);
 assert.deepEqual(result,{active:false,changed:false,capacity:true});
 assert.deepEqual(subscriptionReply(result),{status:409,body:{active:false,error:'Ride reminder capacity reached',code:REMINDER_CAPACITY_CODE}});
 assert.equal(Object.keys(state).length,250);
 assert.equal(changeSubscription(state,'enable',sub(0),at+DAY).active,true);
 assert.equal(changeSubscription(state,'disable',sub(0),at+DAY).active,false);
 assert.equal(changeSubscription(state,'enable',sub(250),at+DAY).active,true);
 assert.equal(Object.keys(state).length,250);
});
test('expiry frees a slot at 90 days; visits never resurrect expired consent',()=>{
 const state=full(249,at+DAY);
 changeSubscription(state,'enable',sub(249),at);
 const stale=subscriptionId(sub(249));
 assert.equal(changeSubscription(state,'enable',sub(250),at+90*DAY-1).capacity,true);
 assert.equal(changeSubscription(state,'enable',sub(250),at+90*DAY).active,true);
 assert.equal(state[stale],undefined);
 assert.equal(Object.keys(state).length,250);
 assert.equal(changeSubscription(state,'visit',sub(249),at+90*DAY).active,false);
 const other=full(1);
 const newTime=at+90*DAY;
 assert.deepEqual(changeSubscription(other,'visit',sub(0),newTime),{active:false,changed:true});
 assert.equal(Object.keys(other).length,0);
 assert.deepEqual(changeSubscription(other,'enable',sub(0),newTime),{active:true,changed:true});
 assert.equal(other[subscriptionId(sub(0))].consentAt,newTime);
});
test('rotated subscription keys retain the weekly reservation; outdated credentials cannot opt out or refresh',()=>{
 const state=full(1),id=subscriptionId(sub(0));
 claimDue(state,at+3*DAY);
 const rotated={...sub(0),keys:{...sub(0).keys,auth:Buffer.alloc(16,7).toString('base64url')}};
 assert.equal(changeSubscription(state,'enable',rotated,at+4*DAY).active,true);
 assert.equal(state[id].lastSent,at+3*DAY);
 assert.equal(changeSubscription(state,'disable',sub(0),at+5*DAY).changed,false);
 assert.equal(changeSubscription(state,'visit',sub(0),at+5*DAY).changed,false);
 assert.equal(claimDue(state,at+7*DAY).claimed.length,0);
 assert.equal(claimDue(state,at+10*DAY).claimed.length,1);
});
test('fair bounded batches give all 250 eligible first reminders priority over repeats',()=>{
 const state=full(),first=new Set();
 for(let d=3;d<13;d++){
  const result=claimDue(state,at+d*DAY,999);
  assert.equal(result.claimed.length,MAX_CLAIMS_PER_RUN);
  for(const {id,entry} of result.claimed){assert.ok(!first.has(id));first.add(id);assert.equal(entry.reminders,1);}
 }
 assert.equal(first.size,250);
 const counts=new Map();
 for(let d=13;d<30;d++){
  for(const {id,entry} of claimDue(state,at+d*DAY).claimed){
   assert.equal(entry.reminders,2);assert.ok(!counts.has(id));counts.set(id,entry.lastSent);
  }
 }
 assert.equal(counts.size,250);
 assert.equal(claimDue(state,at+30*DAY).claimed.length,0);
 assert.equal(claimDue(state,at+90*DAY).changed,true);
 assert.equal(Object.keys(state).length,0);
});
function simulatedStore(initial){
 let saved=structuredClone(initial),rev=0,conflicts=0;
 const conflict=Error('synthetic ETag conflict');
 const read=async()=>({state:structuredClone(saved),etag:String(rev)});
 const write=async(state,etag)=>{if(etag!==String(rev)){conflicts++;throw conflict;}saved=structuredClone(state);rev++;};
 return {update:fn=>updateRegistry(read,write,e=>e===conflict,fn),snapshot:()=>structuredClone(saved),conflicts:()=>conflicts};
}
const mutation=(action,s,now)=>state=>{const value=changeSubscription(state,action,s,now);return {changed:value.changed,value};};
test('concurrent attempts at final slot recompute on the winning ETag and never exceed cap',async()=>{
 const store=simulatedStore(full(249));
 const outcomes=await Promise.all([store.update(mutation('enable',sub(249),at)),store.update(mutation('enable',sub(250),at))]);
 assert.equal(outcomes.filter(o=>o.active).length,1);
 assert.equal(outcomes.filter(o=>o.capacity).length,1);
 assert.equal(store.conflicts(),1);
 assert.equal(Object.keys(store.snapshot()).length,250);
 const winner=outcomes[0].active?249:250,loser=winner===249?250:249;
 // An opt-out and retry eventually use the newly free slot, not a stale snapshot.
 assert.equal((await store.update(mutation('disable',sub(winner),at))).active,false);
 assert.equal((await store.update(mutation('enable',sub(loser),at))).active,true);
 assert.equal(Object.keys(store.snapshot()).length,250);
});
test('concurrent cron claims recompute against current state and never repeat a reservation',async()=>{
 const store=simulatedStore(full(30));
 const claim=state=>{const value=claimDue(state,at+3*DAY);return {changed:value.changed,value};};
 const [a,b]=await Promise.all([store.update(claim),store.update(claim)]);
 assert.ok(store.conflicts()>0);
 assert.equal(a.claimed.length+b.claimed.length,30);
 assert.equal(new Set([...a.claimed,...b.claimed].map(c=>c.id)).size,30);
 assert.equal((await store.update(claim)).claimed.length,0);
});
test('client distinguishes explicitly coded capacity from generic and unrelated errors',async()=>{
 const prior=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({active:false,code:REMINDER_CAPACITY_CODE},{status:409});
  await assert.rejects(postPush('enable',sub(0)),isReminderCapacity);
  await assert.rejects(postPush('disable',sub(0)),/Notification service unavailable/);
  for(const status of [409,503]){
   globalThis.fetch=async()=>Response.json({error:'generic'},{status});
   await assert.rejects(postPush('enable',sub(0)),e=>!isReminderCapacity(e)&&/unavailable/.test(e.message));
  }
  globalThis.fetch=async()=>Response.json({active:true});
  assert.deepEqual(await postPush('enable',sub(0)),{active:true});
 }finally{globalThis.fetch=prior;}
});
test('capacity local cleanup confirms absence, including false, rejection and hanging unsubscribe',async()=>{
 for(const mode of ['ok','false','reject','hang']){
  let current;
  const subscription={unsubscribe:async()=>{if(mode==='hang')return new Promise(()=>{});if(mode==='reject')throw Error('synthetic');if(mode==='false')return false;current=null;return true;}};
  current=subscription;
  assert.equal(await discardCapacitySubscription({getSubscription:async()=>current},subscription,15),mode==='ok');
 }
 assert.equal(await discardCapacitySubscription({getSubscription:()=>new Promise(()=>{})},{unsubscribe:async()=>true},15),false);
});
