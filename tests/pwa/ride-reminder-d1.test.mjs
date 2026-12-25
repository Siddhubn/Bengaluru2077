import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DAY,changeSubscription,subscriptionId,claimDue} from '../../src/pwa/push/policy.ts';
import {changeD1,claimD1,expireD1,D1_MAX_SUBSCRIPTIONS,D1_BATCH,D1_SLOT_CAP,D1_SLOTS,D1_SCHEDULES,d1Slot} from '../../src/pwa/push/d1-policy.ts';
import {handle} from '../../cloudflare/reminders/worker.ts';
import {d1Config,d1Request,d1Change,d1Claim,d1Expire} from '../../src/pwa/push/d1-client.ts';
import {pushConfig} from '../../src/pwa/push/store.ts';

const NOW=1000*DAY;
const schema=readFileSync(new URL('./cloudflare/reminders/schema.sql',repositoryFixtureUrl),'utf8');
const sub=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/local-d1-fixture-'+n,keys:{p256dh:Buffer.alloc(65,4).toString('base64url'),auth:Buffer.alloc(16,3).toString('base64url')}});
function sqliteD1(){
 const sql=new DatabaseSync(':memory:');sql.exec(schema);sql.exec(schema); // setup idempotent
 class Bound{
  constructor(query,params=[]){this.query=query;this.params=params;}
  bind(...params){return new Bound(this.query,params);}
 }
 return {sql,db:{prepare(query){return new Bound(query);},async batch(statements){
  sql.exec('BEGIN IMMEDIATE');try{
   const result=statements.map(s=>{const rows=sql.prepare(s.query).all(...s.params);return {success:true,results:rows,meta:{changes:sql.prepare('SELECT changes() AS n').get().n}};});
   sql.exec('COMMIT');return result;
  }catch(e){sql.exec('ROLLBACK');throw e;}
 }}};
}
const get=(db,s)=>db.sql.prepare('SELECT * FROM reminder_subscriptions WHERE id=?').get(subscriptionId(s));
test('D1 row mutations preserve Blob policy semantics, consent, visit, key rotation and opt-out',async()=>{
 const f=sqliteD1(),state={},s=sub(1),rotated={...s,keys:{...s.keys,auth:Buffer.alloc(16,7).toString('base64url')}};
 try{
  for(const [action,now,subscription] of [['visit',NOW,s],['enable',NOW,s],['enable',NOW,s],['visit',NOW+1,s],['visit',NOW+DAY,s],['enable',NOW+DAY-1,s],['enable',NOW+2*DAY,s]]){
   assert.deepEqual(await changeD1(f.db,action,subscription,now),changeSubscription(state,action,subscription,now));
  }
  const first=await claimD1(f.db,0,NOW+5*DAY,randomUUID());assert.equal(first.length,1);
  assert.deepEqual(first.map(c=>c.entry),claimDue(state,NOW+5*DAY).claimed.map(c=>c.entry));
  assert.deepEqual(await changeD1(f.db,'enable',rotated,NOW+6*DAY),changeSubscription(state,'enable',rotated,NOW+6*DAY));
  assert.equal(get(f,rotated).last_sent,NOW+5*DAY);
  assert.deepEqual(await changeD1(f.db,'disable',s,NOW+6*DAY),changeSubscription(state,'disable',s,NOW+6*DAY));
  assert.deepEqual(await changeD1(f.db,'visit',s,NOW+7*DAY),changeSubscription(state,'visit',s,NOW+7*DAY));
  await expireD1(f.db,first);assert.ok(get(f,rotated),'late provider failure cannot delete rotated consent');
  assert.deepEqual(await changeD1(f.db,'disable',rotated,NOW+8*DAY),changeSubscription(state,'disable',rotated,NOW+8*DAY));
  assert.equal(get(f,rotated),undefined);
 }finally{f.sql.close();}
});
test('D1 999/1000/1001 concurrent enables and expired reclamation never exceed capacity',async()=>{
 const f=sqliteD1();
 try{
  for(let i=0;i<999;i++)assert.equal((await changeD1(f.db,'enable',sub(i),NOW)).active,true);
  const [a,b]=await Promise.all([changeD1(f.db,'enable',sub(999),NOW),changeD1(f.db,'enable',sub(1000),NOW)]);
  assert.equal([a,b].filter(r=>r.active).length,1);assert.equal([a,b].filter(r=>r.capacity).length,1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM reminder_subscriptions').get().n,D1_MAX_SUBSCRIPTIONS);
  assert.equal((await changeD1(f.db,'enable',sub(0),NOW+DAY)).active,true);
  assert.equal((await changeD1(f.db,'visit',sub(1),NOW+90*DAY)).active,false);
  assert.equal((await changeD1(f.db,'enable',sub(1001),NOW+90*DAY)).active,true);
  assert.ok(get(f,sub(0)));assert.equal(f.sql.prepare('SELECT count(*) AS n FROM reminder_subscriptions').get().n,2);
 }finally{f.sql.close();}
});
test('five daily bounded slots claim 1,000 distinct eligible subscribers once, with fair weekly and two-delivery limits',async()=>{
 const f=sqliteD1();
 try{
  for(let i=0;i<1000;i++)await changeD1(f.db,'enable',sub(i),NOW);
  for(const time of [NOW+3*DAY,NOW+10*DAY]){
   const all=[];
   for(let slot=0;slot<D1_SLOTS;slot++){
    // More competing claim calls than capacity; atomic daily-slot counter
    // allows exactly 200, never a duplicate even when cron retried.
    const batches=await Promise.all(Array.from({length:10},()=>claimD1(f.db,slot,time,randomUUID())));
    assert.ok(batches.every(b=>b.length<=D1_BATCH));
    const rows=batches.flat();assert.equal(rows.length,D1_SLOT_CAP);all.push(...rows);
    assert.equal(f.sql.prepare('SELECT claimed FROM reminder_slots WHERE day=? AND slot=?').get(Math.floor(time/DAY),slot).claimed,200);
   }
   assert.equal(all.length,1000);assert.equal(new Set(all.map(c=>c.id)).size,1000);
   assert.deepEqual(await claimD1(f.db,0,time,randomUUID()),[]);
   assert.deepEqual(await claimD1(f.db,0,time+DAY,randomUUID()),[]);
  }
  assert.deepEqual(await claimD1(f.db,0,NOW+17*DAY,randomUUID()),[]);
  await changeD1(f.db,'visit',sub(0),NOW+18*DAY);
  assert.equal((await claimD1(f.db,0,NOW+21*DAY,randomUUID())).length,1);
 }finally{f.sql.close();}
});
test('D1 fair claim ordering respects earlier eligibility and removes exact dead endpoint only',async()=>{
 const f=sqliteD1();
 try{
  await changeD1(f.db,'enable',sub(1),NOW+DAY);
  await changeD1(f.db,'enable',sub(2),NOW);
  await changeD1(f.db,'enable',sub(3),NOW);
  for(let i=4;i<35;i++)await changeD1(f.db,'enable',sub(i),NOW+DAY);
  const batch=await claimD1(f.db,0,NOW+4*DAY,randomUUID());
  assert.equal(batch.length,25);assert.ok(batch.some(c=>c.id===subscriptionId(sub(2))));assert.ok(batch.some(c=>c.id===subscriptionId(sub(3))));
  const dead=batch[0];await expireD1(f.db,[dead]);assert.equal(get(f,dead.entry.subscription),undefined);
  await changeD1(f.db,'disable',sub(1),NOW+4*DAY);
  assert.equal(get(f,sub(1)),undefined);
 }finally{f.sql.close();}
});
test('Worker rejects unauthenticated, arbitrary SQL and oversized requests; actual row path works with synthetic data',async()=>{
 const f=sqliteD1(),secret='fixture-secret-for-d1-test-1234567890',env={REMINDERS_DB:f.db,REMINDERS_SECRET:secret};
 const fetchOp=(data,token=secret)=>handle(new Request('https://fixture.workers.dev/v1/reminders',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)}),env,NOW);
 try{
  assert.equal((await fetchOp({op:'health'},'bad')).status,401);
  assert.equal((await fetchOp({op:'ping'},'bad')).status,401);
  assert.deepEqual(await (await fetchOp({op:'ping'})).json(),{ok:true});
  const health=await fetchOp({op:'health'});assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true,version:1});
  assert.equal((await fetchOp({op:'query',query:'DROP TABLE reminder_subscriptions'})).status,400);
  assert.equal((await fetchOp({op:'change',action:'enable',subscription:{...sub(1),endpoint:'https://elsewhere.example'}})).status,400);
  assert.equal((await fetchOp({op:'claim',slot:5})).status,400);
  assert.equal((await fetchOp({op:'health',junk:'x'.repeat(130_000)})).status,400);
  const enabled=await fetchOp({op:'change',action:'enable',subscription:sub(1)});
  assert.deepEqual(await enabled.json(),{active:true,changed:true});
  assert.equal(enabled.headers.get('Cache-Control'),'private, no-store, max-age=0');
  const disabled=await fetchOp({op:'change',action:'disable',subscription:sub(1)});assert.equal((await disabled.json()).active,false);
 }finally{f.sql.close();}
});
test('D1 client is explicitly configured, bounded, validates reply and does not redirect or fallback',async()=>{
 assert.equal(d1Config({GAME_PUSH_D1_URL:'https://untrusted.example/',GAME_PUSH_D1_SECRET:'s'.repeat(32)}),null);
 const config=d1Config({GAME_PUSH_D1_URL:'https://test.account.workers.dev/',GAME_PUSH_D1_SECRET:'s'.repeat(32)});
 assert.ok(config);
 let called=0;
 const response=await d1Request(config,{op:'health'},async(url,options)=>{
  assert.equal(url,'https://test.account.workers.dev/v1/reminders');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,'Bearer '+'s'.repeat(32));called++;
  return Response.json({ok:true});
 });
 assert.deepEqual(response,{ok:true});assert.equal(called,1);
 const old=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({active:false,changed:false,capacity:true});
  assert.deepEqual(await d1Change(config,'enable',sub(0)),{active:false,changed:false,capacity:true});
  await assert.rejects(d1Change(config,'visit',sub(0)),/Invalid D1/);
  globalThis.fetch=async()=>Response.json({claims:[{id:'bad',entry:{subscription:sub(0)}}]});
  await assert.rejects(d1Claim(config,0),/Invalid D1/);
  globalThis.fetch=async()=>new Response(null,{status:503});
  await assert.rejects(d1Change(config,'enable',sub(0)),/unavailable/);
  await assert.rejects(d1Expire(config,[{id:subscriptionId(sub(0)),entry:{subscription:sub(0),consentAt:NOW,lastVisit:NOW,lastSent:NOW,reminders:1}}]),/unavailable/);
 }finally{globalThis.fetch=old;}
});
test('five Hobby-compatible daily schedules and exact slot mapping',()=>{
 const vercel=JSON.parse(readFileSync(new URL('./vercel.json',repositoryFixtureUrl),'utf8'));
 assert.deepEqual(vercel.crons.map(c=>c.schedule),D1_SCHEDULES);
 assert.ok(vercel.crons.every(c=>c.path==='/api/game-notifications/cron'&&/^0 (12|13|14|15|16) \* \* \*$/.test(c.schedule)));
 assert.equal(d1Slot(null),-1);assert.equal(d1Slot('0 12 * * *'),0);assert.equal(d1Slot('0 16 * * *'),4);
});
test('Blob remains default and D1 requires explicit verified activation with no fallback',()=>{
 const keys=['GAME_PUSH_PUBLIC_KEY','GAME_PUSH_PRIVATE_KEY','GAME_PUSH_SUBJECT','CRON_SECRET','BLOB_STORE_ID','BLOB_READ_WRITE_TOKEN','GAME_PUSH_STORAGE','GAME_PUSH_D1_URL','GAME_PUSH_D1_SECRET','GAME_PUSH_D1_READY'];
 const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 try{
  for(const k of keys)delete process.env[k];
  Object.assign(process.env,{GAME_PUSH_PUBLIC_KEY:'pub',GAME_PUSH_PRIVATE_KEY:'priv',GAME_PUSH_SUBJECT:'mailto:fixture@example.test',CRON_SECRET:'c'.repeat(32),BLOB_STORE_ID:'fixture'});
  assert.equal(pushConfig().storage,'blob');
  process.env.GAME_PUSH_STORAGE='unknown';assert.equal(pushConfig(),null);
  process.env.GAME_PUSH_STORAGE='d1';assert.equal(pushConfig(),null);
  Object.assign(process.env,{GAME_PUSH_D1_URL:'https://fixture.account.workers.dev/',GAME_PUSH_D1_SECRET:'s'.repeat(64)});
  assert.equal(pushConfig(),null);
  process.env.GAME_PUSH_D1_READY='verified-v1';assert.equal(pushConfig().storage,'d1');
  delete process.env.GAME_PUSH_D1_SECRET;assert.equal(pushConfig(),null);
 }finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});
