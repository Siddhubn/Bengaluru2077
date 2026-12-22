import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {NextRequest} from 'next/server.js';
import {getAccessKeys,mintAccessSession,safeAccessNext,verifyAccessCode,verifyAccessSession,writeSessionCookie,SESSION_TTL} from './src/auth/site-access.ts';
import {proxy} from './src/proxy.ts';

const salt=Buffer.alloc(24,5), signer=Buffer.alloc(32,9), pass='test fixture only';
const hash=scryptSync(pass,salt,32,{N:32768,r:8,p:1,maxmem:96*1024*1024});
const env={RIDE_ACCESS_VERIFIER:salt.toString('base64url')+'.'+hash.toString('base64url'),RIDE_ACCESS_SIGNING_KEY:signer.toString('base64url')};
const keys=getAccessKeys(env);
test('server-side verifier accepts the configured passcode, not a guess',async()=>{
 assert.ok(keys);
 assert.equal(await verifyAccessCode(pass,keys),true);
 assert.equal(await verifyAccessCode('wrong fixture',keys),false);
 assert.equal(getAccessKeys({}),null);
 assert.equal(await verifyAccessCode('a'.repeat(129),keys),false);
});
test('private session expires, rejects tampering, and uses a host-only secure cookie',()=>{
 const now=Date.parse('2026-12-20T00:00:00Z'),token=mintAccessSession(keys,now);
 assert.ok(verifyAccessSession(token,keys,now+1000));
 assert.ok(!verifyAccessSession(token+'x',keys,now));
 assert.ok(!verifyAccessSession(token,keys,now+SESSION_TTL*1000));
 assert.ok(!verifyAccessSession(token,{...keys,signatureKey:Buffer.alloc(32)},now));
 assert.match(writeSessionCookie(token,true),/^__Host-namooru_access=.*; Path=\/; Max-Age=28800; HttpOnly; SameSite=Lax; Secure$/);
});
test('post-login return stays on the same app',()=>{
 assert.equal(safeAccessNext('/play?start=grade-52032737'),'/play?start=grade-52032737');
 for(const url of ['https://outside.invalid/','//outside.invalid','/\\outside.invalid','/access','/access/next','/abc\nabc'])assert.equal(safeAccessNext(url),'/');
});
test('the server gate covers Ride, legacy atlas, public files and APIs',()=>{
 const snapshot=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 try{
  const base='https://namooru-rcb.vercel.app';
  for(const p of ['/','/play?start=curb-practice','/atlas/index.html','/buildings']){
   const r=proxy(new NextRequest(base+p));
   assert.equal(r.status,307,p);
   assert.equal(new URL(r.headers.get('Location')).pathname,'/access',p);
   assert.match(r.headers.get('Cache-Control'),/no-store/);
  }
  for(const p of ['/api/world','/api/ride-city','/api/game-notifications','/api/game-notifications/cron','/_next/static/chunks/sample.js']){
   assert.equal(proxy(new NextRequest(base+p)).status,401,p);
  }
  assert.equal(proxy(new NextRequest(base+'/access')).headers.get('x-middleware-next'),'1');
  for(const p of ['/manifest.webmanifest','/pwa/icon-192.png','/pwa-sw.js']){
   assert.equal(proxy(new NextRequest(base+p)).headers.get('x-middleware-next'),'1',p);
   assert.notEqual(proxy(new NextRequest(base+p,{method:'POST'})).headers.get('x-middleware-next'),'1',p);
  }
  assert.equal(proxy(new NextRequest(base+'/pwa/not-public',{headers:{'sec-fetch-mode':'same-origin',accept:'image/png'}})).status,401);
  const cookie='__Host-namooru_access='+mintAccessSession(keys);
  const previousCron=process.env.CRON_SECRET;try{process.env.CRON_SECRET='c'.repeat(48);const bearer={authorization:'Bearer '+process.env.CRON_SECRET};assert.equal(proxy(new NextRequest(base+'/api/game-notifications/cron',{headers:bearer})).headers.get('x-middleware-next'),'1');assert.equal(proxy(new NextRequest(base+'/api/ride-city',{headers:bearer})).status,401);assert.equal(proxy(new NextRequest(base+'/api/game-notifications/cron',{method:'POST',headers:bearer})).status,401);}finally{if(previousCron===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=previousCron;}
  assert.equal(proxy(new NextRequest(base+'/play',{headers:{cookie}})).headers.get('x-middleware-next'),'1');
  assert.notEqual(proxy(new NextRequest(base+'/play',{headers:{cookie:cookie+'x'}})).headers.get('x-middleware-next'),'1');
 }finally{for(const [k,v] of Object.entries(snapshot)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
