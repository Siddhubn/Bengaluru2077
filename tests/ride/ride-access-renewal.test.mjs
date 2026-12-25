import test from 'node:test';
import assert from 'node:assert/strict';
import {AccessExpiredError,checkAccessResponse,rideAccessHref} from '../../src/auth/client-access.ts';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {createSceneryStream} from '../../src/ride/scenery-stream.ts';
const origin='https://ride.local';
const followed=url=>({status:200,redirected:true,url});
const target=(search,start)=>new URL(new URL(rideAccessHref(search,start),origin).searchParams.get('next'),origin);
test('only 401 or followed same-origin access redirect is session expiry',()=>{
 assert.throws(()=>checkAccessResponse({status:401,redirected:false,url:origin+'/api/ride-city'},origin),AccessExpiredError);
 assert.throws(()=>checkAccessResponse(followed(origin+'/access?next=%2Fride%2Fworld.json'),origin),AccessExpiredError);
 for(const response of [{status:503,redirected:false,url:''},{status:404,redirected:false,url:''},followed(origin+'/some-page'),followed('https://other.invalid/access'),{status:200,redirected:false,url:origin+'/access'}])assert.doesNotThrow(()=>checkAccessResponse(response,origin));
});
test('re-entry targets requested start in the same world without arbitrary parameters',()=>{
 const wanted=target('?world=west&scenery=full&benchmark=1&start=old&building=123&secret=no','whitefield');
 assert.equal(wanted.pathname,'/play');assert.equal(wanted.searchParams.get('start'),'whitefield');assert.equal(wanted.searchParams.get('world'),'west');assert.equal(wanted.searchParams.get('scenery'),'full');assert.equal(wanted.searchParams.get('benchmark'),'1');assert.equal(wanted.searchParams.has('building'),false);assert.equal(wanted.searchParams.has('secret'),false);
 assert.equal(target('?start=majestic&building=123').searchParams.get('building'),'123');assert.equal(target('?start=//evil.invalid').searchParams.has('start'),false);
});
const tick=()=>new Promise(r=>setTimeout(r,0));
const version='20261201-v2',sourceOrigin=[12.9716,77.5946];
const spot={id:'far',name:'Far',nameKn:'',x:5100,z:5100,heading:0,nodeId:0,wayId:1,road:'Far',clearRun:40};
const raw=id=>({id,version,roads:id==='8_8'?[[1,'residential',6,0,2,'asphalt',50,'Far','','',0,0,0,[[5040,5100],[5100,5100],[5160,5100]],[1,2,3]]]:[],walk:[],signals:[],structures:[],land:[]});
const fakeFetch=(tileStatus,calls)=>async(input,opt)=>{
 assert.equal(opt?.cache,'no-store');
 const url=new URL(input,origin),tile=url.searchParams.get('tile');calls.push({path:url.pathname,tile,signal:opt?.signal});
 if(url.pathname==='/api/ride-city'){
  if(!tile)return Response.json({origin:sourceOrigin,version,tileSize:600,bounds:[-2000,-2000,12000,12000],tiles:['0_0','8_8']});
  const status=tileStatus(tile);return status===200?Response.json(raw(tile)):new Response(null,{status});
 }
 if(url.pathname==='/api/buildings')return Response.json(tile?{id:tile,buildings:[]}:{origin:sourceOrigin,tileSize:1200,tiles:[]});
 if(url.pathname==='/api/ride-street-detail')return Response.json(tile?{id:tile,version:1,features:[]}:{origin:sourceOrigin,tileSize:600,version:1,tiles:[]});
 return new Response(null,{status:404});
};
test('unauthorized remote jump latches expiry, aborts requests, and never retries before renewal',async()=>{
 const original=globalThis.fetch,abort=new AbortController(),calls=[];let denied=false,expired=0;
 globalThis.fetch=fakeFetch(id=>id==='8_8'&&denied?401:200,calls);
 try{
  const city=await createCityStream(abort.signal,undefined,()=>expired++);await city.prime(300,300);denied=true;
  await assert.rejects(()=>readySpawn(city,spot),AccessExpiredError);assert.equal(city.accessExpired,true);assert.equal(expired,1);assert.ok(calls.filter(x=>x.tile==='8_8').every(x=>x.signal.aborted));
  const n=calls.length;city.update(5100,5100,0,0,true);await tick();await assert.rejects(()=>readySpawn(city,spot),AccessExpiredError);assert.equal(calls.length,n);assert.equal(expired,1);
  denied=false;const renewed=await createCityStream(abort.signal);const spawned=await readySpawn(renewed,spot);assert.equal(spawned.id,spot.id);assert.equal(spawned.x,spot.x);assert.equal(renewed.accessExpired,false);
 }finally{abort.abort();globalThis.fetch=original;}
});
test('ordinary tile failure retains retry and does not request renewed session',async()=>{
 const original=globalThis.fetch,abort=new AbortController(),calls=[];let fail=true,expired=0;
 globalThis.fetch=fakeFetch(id=>id==='8_8'&&fail?503:200,calls);
 try{const city=await createCityStream(abort.signal,undefined,()=>expired++);await assert.rejects(()=>readySpawn(city,spot),error=>!(error instanceof AccessExpiredError)&&/503/.test(String(error)));assert.equal(city.accessExpired,false);assert.equal(expired,0);fail=false;assert.equal((await readySpawn(city,spot)).id,spot.id);assert.equal(calls.filter(x=>x.tile==='8_8').length,2);}
 finally{abort.abort();globalThis.fetch=original;}
});
test('startup 401 rejects with same terminal access error',async()=>{
 const original=globalThis.fetch,abort=new AbortController();globalThis.fetch=async()=>new Response(null,{status:401});try{await assert.rejects(()=>createCityStream(abort.signal),AccessExpiredError);}finally{abort.abort();globalThis.fetch=original;}
});
test('legacy West scenery stops unauthorized tile requests',async()=>{
 let expired=0,requests=0;
 const scenery=createSceneryStream({version:1,revision:'aa0011223344',tileMeters:640,coreBounds:[0,0,10,10],tiles:[{id:'0_0',bounds:[0,0,10,10],count:1,bytes:100}]},{ready:()=>assert.fail('Unauthorized tile inserted'),remove:()=>{},read:async()=>{requests++;throw new AccessExpiredError()},onAccessExpired:()=>expired++});
 try{scenery.update(0,0,400);await tick();scenery.update(0,0,400);await tick();assert.equal(requests,1);assert.equal(expired,1);}finally{scenery.dispose();}
});
