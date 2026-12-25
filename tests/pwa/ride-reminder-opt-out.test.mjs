import test from 'node:test';
import assert from 'node:assert/strict';
import {postPush,readPendingReminders,turnOffReminders} from '../../src/pwa/reminder-opt-out.ts';
const data={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-fixture',keys:{p256dh:'fixture',auth:'fixture'}};
function fixture(mode='ok'){
 let current,attempts=0;
 const sub={toJSON:()=>data,unsubscribe:async()=>{attempts++;if(mode==='reject')throw Error('unsubscribe denied');if(mode==='false')return false;current=null;return mode!=='absentFalse';}};
 current=sub;
 return {manager:{getSubscription:async()=>current},attempts:()=>attempts,active:()=>current!==null};
}
test('stalled server cleanup never delays local unsubscribe; captured credentials remain for retry',async()=>{
 const f=fixture(),saved=[],previous=globalThis.fetch;let signal;
 globalThis.fetch=async(_u,o)=>{signal=o.signal;await new Promise(()=>{});};
 try{
  const pending=turnOffReminders(f.manager,[],s=>saved.push(s),{timeoutMs:25});
  await new Promise(r=>setTimeout(r,2));
  assert.equal(f.attempts(),1);assert.equal(f.active(),false);
  const result=await pending;
  assert.equal(signal.aborted,true);assert.equal(result.localOff,true);assert.deepEqual(result.cleanup,[data]);
  assert.deepEqual(saved[0],[data]);assert.deepEqual(saved.at(-1),[data]);
  const retry=await turnOffReminders(f.manager,result.cleanup,s=>saved.push(s),{post:async sub=>{assert.deepEqual(sub,data);return {active:false};}});
  assert.deepEqual(retry,{localOff:true,cleanup:[]});assert.equal(f.attempts(),1);
 }finally{globalThis.fetch=previous;}
});
test('offline, 401 and 503 preserve pending cleanup while local subscription is removed',async()=>{
 const original=globalThis.fetch;
 try{for(const failure of ['offline',401,503]){
  const f=fixture();
  globalThis.fetch=async()=>{if(failure==='offline')throw Error('offline');return new Response(null,{status:failure});};
  const result=await turnOffReminders(f.manager,[],()=>{});
  assert.equal(f.attempts(),1);assert.equal(result.localOff,true);assert.deepEqual(result.cleanup,[data]);
 }}finally{globalThis.fetch=original;}
});
test('false or rejected unsubscribe is not success while local subscription remains',async()=>{
 for(const mode of ['false','reject']){
  const f=fixture(mode);
  const result=await turnOffReminders(f.manager,[],()=>{},{post:async()=>({active:false})});
  assert.equal(result.localOff,false);assert.equal(f.active(),true);assert.equal(f.attempts(),1);
 }
});
test('healthy opt-out and already-absent subscription confirm browser state',async()=>{
 for(const mode of ['ok','absentFalse']){
  const f=fixture(mode),pending=[];
  const result=await turnOffReminders(f.manager,[],s=>pending.push(s),{post:async()=>({active:false})});
  assert.deepEqual(result,{localOff:true,cleanup:[]});assert.equal(f.active(),false);assert.deepEqual(pending.at(-1),[]);
 }
 const result=await turnOffReminders({getSubscription:async()=>null},[],()=>{},{post:async()=>{throw Error('unexpected request');}});
 assert.deepEqual(result,{localOff:true,cleanup:[]});
});
test('response body deadline and invalid server confirmation are not reported as successful cleanup',async()=>{
 const prior=globalThis.fetch;
 try{
  globalThis.fetch=async()=>({ok:true,json:()=>new Promise(()=>{})});
  await assert.rejects(postPush('disable',data,15),/timed out/);
  globalThis.fetch=async()=>Response.json({active:'false'});
  await assert.rejects(postPush('disable',data),/Invalid notification status/);
  const f=fixture();const result=await turnOffReminders(f.manager,[],()=>{},{post:async()=>({active:true})});
  assert.deepEqual(result,{localOff:true,cleanup:[data]});
 }finally{globalThis.fetch=prior;}
});
test('pending cleanup persists only validated subscription data, not unrelated properties',()=>{
 assert.deepEqual(readPendingReminders(JSON.stringify([{...data,secret:'not retained'},{endpoint:'bad'},null])),[data]);
 assert.deepEqual(readPendingReminders('malformed'),[]);
});
