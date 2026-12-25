import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {NextRequest} from 'next/server.js';
import {entryCookie,getAccessKeys,mintAccessEntry,mintAccessSession,safeAccessNext,verifyAccessCode,verifyAccessEntry,verifyAccessSession,writeSessionCookie,SESSION_TTL} from '../../src/auth/site-access.ts';
import {proxy} from '../../src/proxy.ts';
import {GET,POST} from '../../src/app/access/route.ts';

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
test('passcode verifier accepts numeric, mixed case, symbols and spaces without format coercion',async()=>{
 for(const code of ['0123456789','MixedCase +&!# 42']){
  const fixtureKeys={...keys,verifier:scryptSync(code,salt,32,{N:32768,r:8,p:1,maxmem:96*1024*1024})};
  assert.equal(await verifyAccessCode(code,fixtureKeys),true);
  assert.equal(await verifyAccessCode(code.toLowerCase()===code?code.slice(1):code.toLowerCase(),fixtureKeys),false);
  assert.equal(await verifyAccessCode('',fixtureKeys),false);
 }
});
test('private session expires, rejects tampering, and uses a host-only secure cookie',()=>{
 const now=Date.parse('2026-12-20T00:00:00Z'),token=mintAccessSession(keys,now);
 assert.ok(verifyAccessSession(token,keys,now+1000));
 assert.ok(!verifyAccessSession(token+'x',keys,now));
 assert.ok(!verifyAccessSession(token,keys,now+SESSION_TTL*1000));
 assert.ok(!verifyAccessSession(token,{...keys,signatureKey:Buffer.alloc(32)},now));
 assert.match(writeSessionCookie(token,true),/^__Host-namooru_access=.*; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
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
  assert.equal(proxy(new NextRequest(base+'/play',{headers:{cookie}})).status,307);
  assert.notEqual(proxy(new NextRequest(base+'/play',{headers:{cookie:cookie+'x'}})).headers.get('x-middleware-next'),'1');
 }finally{for(const [k,v] of Object.entries(snapshot)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});

test('entry handoff is short-lived, target-bound, signed and separate from the API session',()=>{
 const now=Date.parse('2026-12-20T00:00:00Z'),session=mintAccessSession(keys,now);
 const target='/play?start=majestic',entry=mintAccessEntry(session,target,keys,now);
 assert.ok(verifyAccessEntry(entry,session,target,keys,now+1000));
 assert.equal(verifyAccessEntry(entry,session,'/play',keys,now),false);
 assert.equal(verifyAccessEntry(entry,mintAccessSession(keys,now),target,keys,now),false);
 assert.equal(verifyAccessEntry(entry+'x',session,target,keys,now),false);
 assert.equal(verifyAccessEntry(entry,session,target,keys,now+60000),false);
 assert.equal(verifyAccessEntry(session,session,target,keys,now),false);
});

test('fresh visits and reloads require passcode; login redirect, client routes, iframe and API work',async()=>{
 const snapshot=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 const base='https://namooru-rcb.vercel.app',target='/play?start=majestic';
 const nav={'sec-fetch-dest':'document','sec-fetch-mode':'navigate','accept':'text/html'};
 try{
  const oldSession=mintAccessSession(keys),oldCookie='__Host-namooru_access='+oldSession;
  for(const path of ['/',target,'/explore','/buildings','/cinematic','/atlas/index.html']){
   const r=proxy(new NextRequest(base+path,{headers:{...nav,cookie:oldCookie}}));
   assert.equal(r.status,307,path);assert.equal(new URL(r.headers.get('location')).searchParams.get('next'),path);
  }
  const form=GET(new NextRequest(base+'/access?next='+encodeURIComponent(target),{headers:{cookie:oldCookie}}));
  assert.equal(form.status,200);
  const html=await form.text(),field=html.match(/<input id="code"[^>]*>/)?.[0];
  assert.ok(field,'accessible passcode field exists');
  assert.match(field,/type="password"/);assert.match(field,/name="code"/);
  assert.match(field,/autocomplete="current-password"/);assert.match(field,/inputmode="text"/);
  assert.match(field,/autocapitalize="none"/);assert.match(field,/spellcheck="false"/);
  assert.match(field,/maxlength="128"/);assert.match(field,/ required/);
  assert.doesNotMatch(field,/inputmode="(?:numeric|decimal)"|pattern=/);
  assert.match(html,/<label for="code">Passcode<\/label>/);
  const submit=code=>POST(new NextRequest(base+'/access',{method:'POST',headers:{origin:base,host:new URL(base).host,'content-type':'application/x-www-form-urlencoded','sec-fetch-site':'same-origin','x-vercel-forwarded-for':'test-visit-fixture'},body:new URLSearchParams({code,next:target}).toString()}));
  const wrong=await submit('incorrect fixture');assert.equal(wrong.status,401);assert.equal(wrong.headers.has('set-cookie'),false);
  const login=await submit(pass);assert.equal(login.status,303);assert.equal(login.headers.get('location'),target);
  const cookies=login.headers.getSetCookie();assert.equal(cookies.length,2);
  const session=cookies.find(c=>c.startsWith('__Host-namooru_access=')).split(';')[0];
  const handoff=cookies.find(c=>c.startsWith(entryCookie(true)+'=')).split(';')[0];
  assert.ok(cookies.every(c=>c.includes('HttpOnly')&&c.includes('Secure')));
  assert.equal(proxy(new NextRequest(base+'/play',{headers:{...nav,cookie:session+'; '+handoff}})).status,307);
  const redirect=proxy(new NextRequest(base+target,{headers:{...nav,cookie:session+'; '+handoff}}));
  assert.equal(redirect.headers.get('x-middleware-next'),'1');
  assert.match(redirect.headers.get('set-cookie'),/__Host-namooru_entry=; Path=\/; Max-Age=0/);
  assert.equal(proxy(new NextRequest(base+target,{headers:{...nav,cookie:session}})).status,307);
  assert.equal(proxy(new NextRequest(base+target,{headers:{'sec-fetch-dest':'empty','sec-fetch-mode':'same-origin',accept:'*/*',cookie:session}})).status,307);
  assert.equal(proxy(new NextRequest(base+target,{headers:{...nav,'rsc':'1',cookie:session}})).status,307);
  assert.equal(proxy(new NextRequest(base+target,{headers:{...nav,cookie:handoff}})).status,307);
  for(const [path,headers] of [
   ['/api/ride-city',{'sec-fetch-mode':'cors','sec-fetch-dest':'empty'}],
   ['/_next/static/chunks/test.js',{'sec-fetch-dest':'script'}],
   ['/buildings',{'rsc':'1','sec-fetch-mode':'cors','sec-fetch-dest':'empty'}],
   ['/atlas/index.html?view=explore',{'sec-fetch-dest':'iframe','sec-fetch-mode':'navigate'}],
   ['/atlas/main.js',{'sec-fetch-dest':'script'}],
  ]){
   assert.equal(proxy(new NextRequest(base+path,{headers:{...headers,cookie:session}})).headers.get('x-middleware-next'),'1',path);
  }
 }finally{for(const [k,v] of Object.entries(snapshot)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
