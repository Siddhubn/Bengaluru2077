import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server.js';
import {proxy} from '../../src/proxy.ts';
import {getAccessKeys,mintAccessSession,SESSION_TTL} from '../../src/auth/site-access.ts';
import {GET as streets} from '../../src/app/api/ride-city/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as world} from '../../src/app/api/world/route.ts';
import {GET as weather} from '../../src/app/api/ride-weather/route.ts';
const base='https://ride.local';
const tileRoutes=[['ride-city',streets],['buildings',buildings],['ride-street-detail',detail]];
function privatePolicy(response,status){
 assert.equal(response.status,status);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store, max-age=0');
 assert.equal(response.headers.get('CDN-Cache-Control'),'no-store');
 assert.equal(response.headers.get('Vercel-CDN-Cache-Control'),'no-store');
 assert.equal(response.headers.get('Pragma'),'no-cache');
 assert.match(response.headers.get('X-Robots-Tag'),/noindex/);
}
const fixture={RIDE_ACCESS_VERIFIER:Buffer.alloc(24,1).toString('base64url')+'.'+Buffer.alloc(32,2).toString('base64url'),RIDE_ACCESS_SIGNING_KEY:Buffer.alloc(32,3).toString('base64url')};
const keys=getAccessKeys(fixture);
const cookieAt=now=>'__Host-namooru_access='+mintAccessSession(keys,now);
const authReq=(path,cookie,etag)=>new NextRequest(base+path,{headers:{...(cookie?{cookie}:{}),...(etag?{'If-None-Match':etag}:{})}});
const direct=(name,query='')=>new Request(base+'/api/'+name+query);

test('all map indexes, tiles, 304s, repeats and validation errors are privately no-store',async()=>{
 const snapshot=Object.fromEntries(Object.keys(fixture).map(k=>[k,process.env[k]]));Object.assign(process.env,fixture);
 try{
  const valid=cookieAt(Date.now()),expired=cookieAt(Date.now()-SESSION_TTL*1000-1000);
  for(const [name,GET] of tileRoutes){
   const path='/api/'+name,indexReq=authReq(path,valid);assert.equal(proxy(indexReq).headers.get('x-middleware-next'),'1');
   const index=await GET(indexReq);privatePolicy(index,200);assert.ok((await index.json()).tiles.length);
   const url=path+'?tile=0_0',tileReq=authReq(url,valid);assert.equal(proxy(tileReq).headers.get('x-middleware-next'),'1');
   const first=await GET(tileReq);privatePolicy(first,200);const etag=first.headers.get('ETag'),bytes=await first.text();assert.ok(etag&&bytes.length);
   const cached=await GET(authReq(url,valid,etag));privatePolicy(cached,304);assert.equal(cached.headers.get('ETag'),etag);assert.equal(await cached.text(),'');
   const repeat=await GET(authReq(url,valid,'"different"'));privatePolicy(repeat,200);assert.equal(repeat.headers.get('ETag'),etag);assert.equal(await repeat.text(),bytes);
   for(const invalid of ['','9999_9999','../../secret'])privatePolicy(await GET(direct(name,'?tile='+encodeURIComponent(invalid))),invalid==='9999_9999'?404:400);
   for(const denied of [authReq(url,undefined,etag),authReq(url,expired,etag)]){
    const resp=proxy(denied);assert.equal(resp.status,401);assert.match(resp.headers.get('Cache-Control'),/private, no-store/);assert.equal(resp.headers.has('ETag'),false);
   }
   const renewed=authReq(url,cookieAt(Date.now()));assert.equal(proxy(renewed).headers.get('x-middleware-next'),'1');const loaded=await GET(renewed);privatePolicy(loaded,200);assert.equal(await loaded.text(),bytes);
  }
  for(const [name,GET,query] of [['world',world,''],['ride-weather',weather,'?cell=invalid']]){
   const path='/api/'+name+query,req=authReq(path,valid);assert.equal(proxy(req).headers.get('x-middleware-next'),'1');privatePolicy(await GET(req),name==='world'?200:400);
   for(const token of [undefined,expired]){const r=proxy(authReq(path,token));assert.equal(r.status,401);assert.match(r.headers.get('Cache-Control'),/private, no-store/);}
  }
 }finally{for(const [k,v] of Object.entries(snapshot)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
test('missing data manifests return privately no-store 503s without modifying the immutable source',async()=>{
 const cwd=process.cwd();try{
  process.chdir('src');
  for(const [name] of tileRoutes){const {GET}=await import(new URL('./src/app/api/'+name+'/route.ts?missing-data=1',repositoryFixtureUrl));privatePolicy(await GET(direct(name)),503);}
 }finally{process.chdir(cwd);}
});
test('world metadata and weather successes, cached results and failure use same policy',async()=>{
 for(const query of ['', '?world=west','?world=west&scenery=full'])privatePolicy(world(direct('world',query)),200);
 const original=globalThis.fetch;let calls=0,fail=false;
 globalThis.fetch=async(url,opts)=>{calls++;assert.equal(opts.cache,'no-store');return fail?new Response(null,{status:502}):Response.json({current:{time:Math.floor(Date.now()/1000),interval:900,temperature_2m:19,cloud_cover:100,precipitation:0,rain:0,weather_code:3,wind_speed_10m:7,wind_direction_10m:90,relative_humidity_2m:77,visibility:11000}});};
 try{privatePolicy(await weather(direct('ride-weather','?cell=0_0')),200);privatePolicy(await weather(direct('ride-weather','?cell=0_0')),200);assert.equal(calls,1);fail=true;const unavailable=await weather(direct('ride-weather','?cell=1_0'));privatePolicy(unavailable,503);assert.equal(unavailable.headers.get('Retry-After'),'60');privatePolicy(await weather(direct('ride-weather','?cell=bad')),400);assert.equal(calls,2);}
 finally{globalThis.fetch=original;}
});
