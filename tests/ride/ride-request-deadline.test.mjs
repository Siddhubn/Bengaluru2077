import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withRideDeadline,RideRequestTimeout} from '../../src/ride/request-deadline.ts';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';

const tick=()=>new Promise(r=>setTimeout(r,0));
const never=()=>new Promise(()=>{});
const origin=[12.9716,77.5946],version='20261201-v2';
const spot={id:'far',name:'Far',nameKn:'',x:5100,z:5100,heading:0,nodeId:0,wayId:1,road:'Far',clearRun:40};
const idx={origin,version,tileSize:600,bounds:[-2000,-2000,12000,12000],tiles:['0_0','8_8','8_9']};
const raw=id=>({id,version,roads:id==='8_8'?[[1,'residential',6,0,2,'asphalt',50,'Far','','',0,0,0,[[5040,5100],[5100,5100],[5160,5100]],[1,2,3]]]:[],walk:[],signals:[],structures:[],land:[]});
function defaultResponse(url){
 const tile=url.searchParams.get('tile');
 if(url.pathname==='/api/ride-city')return Response.json(tile?raw(tile):idx);
 if(url.pathname==='/api/buildings')return Response.json({origin,tileSize:1200,tiles:[]});
 if(url.pathname==='/api/ride-street-detail')return Response.json({origin,tileSize:600,version:1,tiles:[]});
 return new Response(null,{status:404});
}
test('deadline covers pending response body, aborts child only and retains the timeout error',async()=>{
 const parent=new AbortController();let child;
 await assert.rejects(withRideDeadline(parent.signal,async signal=>{child=signal;await never();},15),RideRequestTimeout);
 assert.equal(child.aborted,true);assert.equal(parent.signal.aborted,false);
 assert.equal(await withRideDeadline(parent.signal,async()=>42,20),42);
});
test('deadline is cancelled by parent even for a fetch ignoring its signal',async()=>{
 const parent=new AbortController();const pending=withRideDeadline(parent.signal,never,1000);
 parent.abort(new Error('cancelled by user'));await assert.rejects(pending,/cancelled by user/);
});
test('city startup index timeout including response body is recoverable',async()=>{
 const prior=globalThis.fetch,parent=new AbortController();
 try{
  globalThis.fetch=async()=>({ok:true,status:200,json:never});
  await assert.rejects(createCityStream(parent.signal,undefined,undefined,20),RideRequestTimeout);
  globalThis.fetch=async input=>defaultResponse(new URL(input,'http://fixture'));
  const city=await createCityStream(parent.signal);
  assert.equal(city.roads.size,0);city.dispose();
 }finally{parent.abort();globalThis.fetch=prior;}
});
test('location timeout and cancellation preserve current tiles, reject stale responses and allow retry',async()=>{
 const prior=globalThis.fetch,parent=new AbortController();
 let delayed=[],stall=true;
 globalThis.fetch=async (input,opt)=>{
  const url=new URL(input,'http://fixture'),tile=url.searchParams.get('tile');
  if(url.pathname==='/api/ride-city'&&tile==='8_8'&&stall)return new Promise(resolve=>delayed.push({resolve,signal:opt.signal}));
  return defaultResponse(url);
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,30);
  await city.prime(300,300);const original=city.roads.get('0_0');
  await assert.rejects(readySpawn(city,spot),RideRequestTimeout);
  assert.equal(city.roads.get('0_0'),original);assert.equal(city.roads.has('8_8'),false);assert.ok(delayed[0].signal.aborted);
  const cancelled=new AbortController(),pending=readySpawn(city,spot,cancelled.signal);await tick();
  cancelled.abort();await assert.rejects(pending);
  assert.ok(delayed[1].signal.aborted);delayed.forEach(d=>d.resolve(Response.json(raw('8_8'))));await tick();
  assert.equal(city.roads.has('8_8'),false);
  stall=false;const result=await readySpawn(city,spot);assert.equal(result.x,spot.x);assert.ok(city.roads.has('8_8'));assert.equal(city.accessExpired,false);
 }finally{parent.abort();globalThis.fetch=prior;}
});
test('optional index requests are coalesced while pending and retry only after a bounded cooldown',async()=>{
 const prior=globalThis.fetch,clock=globalThis.performance,parent=new AbortController(),calls=new Map();let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 globalThis.fetch=async input=>{
  const url=new URL(input,'http://fixture');calls.set(url.pathname,(calls.get(url.pathname)??0)+1);
  if(url.pathname==='/api/ride-city')return defaultResponse(url);
  return never();
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,20);
  now=10000;city.update(0,0,0,0,true);city.update(0,0,0,0,true);
  for(const path of ['/api/buildings','/api/ride-street-detail','/ride/open-water.json'])assert.equal(calls.get(path),1,path);
  await new Promise(r=>setTimeout(r,35));city.update(0,0,0,0,true);
  for(const path of ['/api/buildings','/api/ride-street-detail','/ride/open-water.json'])assert.equal(calls.get(path),1,path);
  now+=9000;city.update(0,0,0,0,true);
  for(const path of ['/api/buildings','/api/ride-street-detail','/ride/open-water.json'])assert.equal(calls.get(path),2,path);
 }finally{parent.abort();globalThis.fetch=prior;Object.defineProperty(globalThis,'performance',{configurable:true,value:clock});}
});
test('a destination spanning two tiles is published together, not evicted by the old view',async()=>{
 const prior=globalThis.fetch,parent=new AbortController();let finish;
 globalThis.fetch=async input=>{
  const url=new URL(input,'http://fixture');
  if(url.pathname==='/api/ride-city'&&url.searchParams.get('tile')==='8_9')return new Promise(resolve=>{finish=resolve;});
  return defaultResponse(url);
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,1000);
  await city.prime(300,300);const pending=city.prime(5100,5350);
  await tick();assert.equal(city.roads.has('8_8'),false);
  city.update(300,300,0,0,true);assert.equal(city.roads.has('8_8'),false);
  finish(Response.json(raw('8_9')));await pending;
  assert.ok(city.roads.has('8_8'));assert.ok(city.roads.has('8_9'));
 }finally{parent.abort();globalThis.fetch=prior;}
});
