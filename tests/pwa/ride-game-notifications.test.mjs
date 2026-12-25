import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseSubscription,subscriptionId,changeSubscription,claimDue,due,authorizedCron,DAY,MAX_SUBSCRIPTIONS} from '../../src/pwa/push/policy.ts';

const fixture=endpoint=>({endpoint,keys:{p256dh:Buffer.alloc(65,4).toString('base64url'),auth:Buffer.alloc(16,3).toString('base64url')}});
const sub=fixture('https://fcm.googleapis.com/fcm/send/example-test-id');
const now=1000*DAY;
test('only standard HTTPS push endpoints and correctly sized keys are accepted',()=>{
 for(const endpoint of ['https://fcm.googleapis.com/fcm/send/test','https://updates.push.services.mozilla.com/wpush/v2/test','https://web.push.apple.com/test','https://wns2-par02p.notify.windows.com/test'])assert.ok(parseSubscription(fixture(endpoint)));
 for(const endpoint of ['http://fcm.googleapis.com/test','https://127.0.0.1/test','https://169.254.169.254/test','https://fcm.googleapis.com.evil.test/test','https://evil.test@fcm.googleapis.com/test','https://fcm.googleapis.com:8080/test','https://fcm.googleapis.com/#evil'])assert.equal(parseSubscription(fixture(endpoint)),null,endpoint);
 assert.equal(parseSubscription({...sub,keys:{...sub.keys,auth:'bad'}}),null);
});
test('explicit consent, heartbeat and opt-out: visits never create or silently enable subscriptions',()=>{
 const state={};
 assert.deepEqual(changeSubscription(state,'visit',sub,now),{active:false,changed:false});
 assert.deepEqual(changeSubscription(state,'enable',sub,now),{active:true,changed:true});
 assert.equal(changeSubscription(state,'enable',sub,now).changed,false);
 assert.equal(changeSubscription(state,'visit',sub,now+1000).changed,false);
 assert.equal(changeSubscription(state,'visit',sub,now+DAY).changed,true);
 const mismatched={...sub,keys:{...sub.keys,auth:Buffer.alloc(16,5).toString('base64url')}};
 assert.equal(changeSubscription(state,'disable',mismatched,now+DAY).changed,false);
 assert.equal(changeSubscription(state,'disable',sub,now+DAY).changed,true);
 assert.equal(Object.keys(state).length,0);
 assert.equal(changeSubscription(state,'visit',sub,now+DAY).active,false);
});
test('explicit re-enable records even a recent return, is idempotent at the same time and never rewinds visit',()=>{
 const state={},id=subscriptionId(sub);
 changeSubscription(state,'enable',sub,now);
 const visit=now+4*DAY;
 assert.equal(due(state[id],visit),true);
 assert.deepEqual(changeSubscription(state,'enable',sub,visit),{active:true,changed:true});
 assert.deepEqual(state[id],{subscription:sub,consentAt:now,lastVisit:visit,lastSent:0,reminders:0});
 assert.equal(due(state[id],visit),false);
 assert.deepEqual(changeSubscription(state,'enable',sub,visit),{active:true,changed:false});
 assert.deepEqual(changeSubscription(state,'enable',sub,visit-1000),{active:true,changed:false});
 assert.equal(changeSubscription(state,'visit',sub,visit+1000).changed,false);
 assert.equal(changeSubscription(state,'enable',sub,visit+1000).changed,true);
 assert.equal(state[id].lastVisit,visit+1000);
 assert.equal(claimDue(state,visit+3*DAY).claimed.length,0);
 assert.equal(claimDue(state,visit+3*DAY+1000).claimed.length,1);
});
test('heartbeat, explicit re-enable and cron claim preserve atomic ordering and weekly claim guard',()=>{
 const original={},id=subscriptionId(sub),returnAt=now+4*DAY;
 changeSubscription(original,'enable',sub,now);
 // Two snapshots of the same stored state: only one conditional write can
 // commit. Model the two possible winners and recompute stale operations
 // against the committed snapshot, just as updateStore does after ETag conflict.
 const enableFirst=structuredClone(original),staleCron=structuredClone(original);
 assert.equal(changeSubscription(enableFirst,'enable',sub,returnAt).changed,true);
 assert.equal(claimDue(staleCron,returnAt).claimed.length,1);
 // Cron loses its CAS: the stale claim must never be sent.
 assert.equal(claimDue(enableFirst,returnAt).claimed.length,0);
 assert.equal(changeSubscription(enableFirst,'visit',sub,returnAt).changed,false);
 assert.equal(claimDue(enableFirst,returnAt+3*DAY).claimed.length,1);
 assert.equal(claimDue(enableFirst,returnAt+3*DAY).claimed.length,0);

 const cronFirst=structuredClone(original);
 const reserved=claimDue(cronFirst,returnAt);
 assert.equal(reserved.claimed.length,1);
 assert.equal(changeSubscription(cronFirst,'visit',sub,returnAt).changed,true);
 assert.equal(changeSubscription(cronFirst,'enable',sub,returnAt).changed,false);
 // A later explicit click still advances the return timestamp and preserves
 // the already reserved weekly send, even with the count reset.
 assert.equal(changeSubscription(cronFirst,'enable',sub,returnAt+1000).changed,true);
 assert.deepEqual(cronFirst[id],{subscription:sub,consentAt:now,lastVisit:returnAt+1000,lastSent:returnAt,reminders:0});
 assert.equal(claimDue(cronFirst,returnAt+3*DAY+1000).claimed.length,0);
 assert.equal(claimDue(cronFirst,returnAt+7*DAY-1).claimed.length,0);
 assert.equal(claimDue(cronFirst,returnAt+7*DAY).claimed.length,1);
 assert.equal(claimDue(cronFirst,returnAt+7*DAY).claimed.length,0);
});
test('re-enabling a subscription after two inactivity reminders starts a new absence without resetting weekly protection',()=>{
 const state={},id=subscriptionId(sub);
 changeSubscription(state,'enable',sub,now);
 assert.equal(claimDue(state,now+3*DAY).claimed.length,1);
 assert.equal(claimDue(state,now+10*DAY).claimed.length,1);
 assert.equal(state[id].reminders,2);
 const returned=now+11*DAY;
 changeSubscription(state,'enable',sub,returned);
 assert.equal(state[id].consentAt,now);assert.equal(state[id].reminders,0);
 assert.equal(state[id].lastSent,now+10*DAY);
 assert.equal(claimDue(state,returned+3*DAY).claimed.length,0);
 assert.equal(claimDue(state,now+17*DAY).claimed.length,1);
 assert.equal(claimDue(state,now+17*DAY).claimed.length,0);
 assert.equal(claimDue(state,now+24*DAY).claimed.length,1);
 assert.equal(claimDue(state,now+31*DAY).claimed.length,0);
});
test('not before three idle days, no more than weekly, no more than two while away, no duplicate claims',()=>{
 const state={};changeSubscription(state,'enable',sub,now);
 assert.equal(claimDue(state,now+2*DAY).claimed.length,0);
 const first=claimDue(state,now+3*DAY);
 assert.equal(first.claimed.length,1);assert.match(first.claimed[0].payload.url,/^\/play\?start=/);
 assert.equal(claimDue(state,now+3*DAY).claimed.length,0);
 assert.equal(claimDue(state,now+9*DAY).claimed.length,0);
 assert.equal(claimDue(state,now+10*DAY).claimed.length,1);
 assert.equal(claimDue(state,now+20*DAY).claimed.length,0);
 changeSubscription(state,'visit',sub,now+20*DAY);
 assert.equal(claimDue(state,now+23*DAY).claimed.length,1);
 assert.equal(due(state[subscriptionId(sub)],now+24*DAY),false);
 assert.equal(claimDue(state,now+110*DAY).changed,true);
 assert.equal(Object.keys(state).length,0);
});
test('subscription capacity, bounded cron batches and separate strong scheduler secret',()=>{
 const state={};
 for(let i=0;i<MAX_SUBSCRIPTIONS;i++)changeSubscription(state,'enable',fixture('https://fcm.googleapis.com/fcm/send/test'+i),now);
 assert.deepEqual(changeSubscription(state,'enable',fixture('https://fcm.googleapis.com/fcm/send/over'),now),{active:false,changed:false,capacity:true});
 const existing=fixture('https://fcm.googleapis.com/fcm/send/test0');
 assert.equal(changeSubscription(state,'enable',existing,now+DAY).changed,true);
 assert.equal(Object.keys(state).length,MAX_SUBSCRIPTIONS);
 assert.equal(state[subscriptionId(existing)].lastVisit,now+DAY);
 assert.equal(claimDue(state,now+3*DAY,25).claimed.length,25);
 const secret='x'.repeat(48);
 assert.ok(authorizedCron('Bearer '+secret,secret));
 assert.ok(!authorizedCron('Bearer '+secret+'x',secret));
 assert.ok(!authorizedCron(null,secret));assert.ok(!authorizedCron('Bearer short','short'));
});
test('worker delivers safe notification and opens only the gated same-origin game',async()=>{
 const handlers={};let shown,opened,wait,focused=0;
 const origin='https://namooru-rcb.example';
 const self={location:{origin},addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(title,options)=>{shown={title,options}}},clients:{matchAll:async()=>[],openWindow:async url=>{opened=url}}};
 vm.runInNewContext(readFileSync(new URL('./public/pwa-sw.js',repositoryFixtureUrl),'utf8'),{self,URL,Response});
 const send=async data=>{handlers.push({data:{json:()=>data},waitUntil:p=>wait=p});await wait};
 await send({title:'Ride',body:'Explore the city',url:'https://evil.invalid/play'});
 assert.equal(shown.options.data.url,'/play');
 await send({title:'Ride',body:'Explore Hebbal',url:'/play?start=hebbal-lake'});
 assert.equal(shown.options.data.url,'/play?start=hebbal-lake');
 handlers.notificationclick({notification:{data:shown.options.data,close(){}},waitUntil:p=>wait=p});await wait;
 assert.equal(opened,origin+'/play?start=hebbal-lake');
 self.clients.matchAll=async()=>[{url:origin+'/play',focus:async()=>{focused++}}];
 handlers.notificationclick({notification:{data:shown.options.data,close(){}},waitUntil:p=>wait=p});await wait;assert.equal(focused,1);
});
test('game-only installation metadata and explicit notification consent remain separated from atlas',()=>{
 const get=p=>readFileSync(new URL(p,repositoryFixtureUrl),'utf8');
 assert.match(get('./src/app/play/page.tsx'),/manifest:'\/manifest.webmanifest'/);
 assert.doesNotMatch(get('./src/app/layout.tsx'),/manifest:/);
 assert.match(get('./src/pwa/install.tsx'),/usePathname\(\)==='\/play'/);
 assert.match(get('./src/pwa/install.tsx'),/Notification.requestPermission\(\)/);
 assert.match(get('./src/pwa/install.tsx'),/beforeinstallprompt/);
 assert.match(get('./src/pwa/install.tsx'),/appinstalled/);
 assert.match(get('./src/pwa/install.tsx'),/standalone/);
});
