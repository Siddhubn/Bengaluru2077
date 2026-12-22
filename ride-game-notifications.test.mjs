import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseSubscription,subscriptionId,changeSubscription,claimDue,due,authorizedCron,DAY,MAX_SUBSCRIPTIONS} from './src/pwa/push/policy.ts';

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
 assert.equal(changeSubscription(state,'enable',sub,now+DAY).changed,false);
 assert.equal(changeSubscription(state,'visit',sub,now+1000).changed,false);
 assert.equal(changeSubscription(state,'visit',sub,now+DAY).changed,true);
 const mismatched={...sub,keys:{...sub.keys,auth:Buffer.alloc(16,5).toString('base64url')}};
 assert.equal(changeSubscription(state,'disable',mismatched,now+DAY).changed,false);
 assert.equal(changeSubscription(state,'disable',sub,now+DAY).changed,true);
 assert.equal(Object.keys(state).length,0);
 assert.equal(changeSubscription(state,'visit',sub,now+DAY).active,false);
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
 assert.throws(()=>changeSubscription(state,'enable',fixture('https://fcm.googleapis.com/fcm/send/over'),now));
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
 vm.runInNewContext(readFileSync(new URL('./public/pwa-sw.js',import.meta.url),'utf8'),{self,URL,Response});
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
 const get=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 assert.match(get('./src/app/play/page.tsx'),/manifest:'\/manifest.webmanifest'/);
 assert.doesNotMatch(get('./src/app/layout.tsx'),/manifest:/);
 assert.match(get('./src/pwa/install.tsx'),/usePathname\(\)==='\/play'/);
 assert.match(get('./src/pwa/install.tsx'),/Notification.requestPermission\(\)/);
 assert.match(get('./src/pwa/install.tsx'),/beforeinstallprompt/);
 assert.match(get('./src/pwa/install.tsx'),/appinstalled/);
 assert.match(get('./src/pwa/install.tsx'),/standalone/);
});
