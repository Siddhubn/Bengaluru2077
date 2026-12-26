import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withRideDeadline,RideRequestTimeout} from '../../src/ride/request-deadline.ts';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';

// Flush queued promise continuations without advancing the controlled timer.
const turn=()=>new Promise(r=>setImmediate(r));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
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
test('deadline covers pending response body, aborts child only and retains the timeout error',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const parent=new AbortController();let child;
 const pending=withRideDeadline(parent.signal,async signal=>{child=signal;await never();},15);
 const rejected=assert.rejects(pending,RideRequestTimeout);
 t.mock.timers.tick(14);assert.equal(child.aborted,false);
 t.mock.timers.tick(1);await rejected;
 assert.equal(child.aborted,true);assert.equal(parent.signal.aborted,false);
 assert.equal(await withRideDeadline(parent.signal,async()=>42,20),42);
});
test('deadline is cancelled by parent even for a fetch ignoring its signal',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const parent=new AbortController();const pending=withRideDeadline(parent.signal,never,1000);
 parent.abort(new Error('cancelled by user'));await assert.rejects(pending,/cancelled by user/);
});
test('city startup index timeout including response body is recoverable',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const prior=globalThis.fetch,parent=new AbortController(),bodyStarted=deferred();
 try{
  globalThis.fetch=async()=>({ok:true,status:200,json:()=>{bodyStarted.resolve();return never();}});
  const pending=createCityStream(parent.signal,undefined,undefined,20),rejected=assert.rejects(pending,RideRequestTimeout);
  await bodyStarted.promise; t.mock.timers.tick(19);await turn();
  t.mock.timers.tick(1);await rejected;
  globalThis.fetch=async input=>defaultResponse(new URL(input,'http://fixture'));
  const city=await createCityStream(parent.signal);
  assert.equal(city.roads.size,0);city.dispose();
 }finally{parent.abort();globalThis.fetch=prior;}
});
test('location timeout and cancellation preserve current tiles, reject stale responses and allow retry',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const prior=globalThis.fetch,parent=new AbortController();
 const requests=[deferred(),deferred()];let delayed=[],stall=true;
 globalThis.fetch=async (input,opt)=>{
  const url=new URL(input,'http://fixture'),tile=url.searchParams.get('tile');
  if(url.pathname==='/api/ride-city'&&tile==='8_8'&&stall)return new Promise(resolve=>{delayed.push({resolve,signal:opt.signal});requests[delayed.length-1]?.resolve();});
  return defaultResponse(url);
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,30);
  await city.prime(300,300);const original=city.roads.get('0_0');
  const first=readySpawn(city,spot),timedOut=assert.rejects(first,RideRequestTimeout);
  await requests[0].promise;await turn();
  t.mock.timers.tick(29);await turn();assert.equal(delayed[0].signal.aborted,false);assert.equal(city.roads.has('8_8'),false);
  t.mock.timers.tick(1);await timedOut;
  assert.equal(city.roads.get('0_0'),original);assert.equal(city.roads.has('8_8'),false);assert.ok(delayed[0].signal.aborted);
  const cancelled=new AbortController(),pending=readySpawn(city,spot,cancelled.signal),aborted=assert.rejects(pending);
  await requests[1].promise;cancelled.abort();await aborted;
  assert.ok(delayed[1].signal.aborted);delayed.forEach(d=>d.resolve(Response.json(raw('8_8'))));await turn();
  assert.equal(city.roads.has('8_8'),false);
  stall=false;const result=await readySpawn(city,spot);assert.equal(result.x,spot.x);assert.ok(city.roads.has('8_8'));assert.equal(city.accessExpired,false);
 }finally{parent.abort();globalThis.fetch=prior;}
});
test('optional index requests are coalesced while pending and retry only after a bounded cooldown',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const prior=globalThis.fetch,clock=globalThis.performance,parent=new AbortController(),calls=new Map(),signals=new Map();let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 globalThis.fetch=async (input,opt)=>{
  const url=new URL(input,'http://fixture');calls.set(url.pathname,(calls.get(url.pathname)??0)+1);
  if(url.pathname==='/api/ride-city')return defaultResponse(url);
  signals.set(url.pathname,opt.signal);return never();
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,20);
  now=10000;city.update(0,0,0,0,true);city.update(0,0,0,0,true);
  for(const path of ['/api/buildings','/api/ride-street-detail','/ride/open-water.json'])assert.equal(calls.get(path),1,path);
  const paths=['/api/buildings','/api/ride-street-detail','/ride/open-water.json'];
  await turn();t.mock.timers.tick(19);await turn();
  for(const path of paths)assert.equal(signals.get(path).aborted,false,path);
  t.mock.timers.tick(1);await turn();
  for(const path of paths)assert.equal(signals.get(path).aborted,true,path);
  city.update(0,0,0,0,true);for(const path of paths)assert.equal(calls.get(path),1,path);
  now=17499;city.update(0,0,0,0,true);for(const path of paths)assert.equal(calls.get(path),1,path);
  now=17500;city.update(0,0,0,0,true);assert.equal(calls.get('/ride/open-water.json'),2);
  for(const path of paths.slice(0,2))assert.equal(calls.get(path),1,path);
  now=17999;city.update(0,0,0,0,true);for(const path of paths.slice(0,2))assert.equal(calls.get(path),1,path);
  now=18000;city.update(0,0,0,0,true);
  for(const path of ['/api/buildings','/api/ride-street-detail','/ride/open-water.json'])assert.equal(calls.get(path),2,path);
 }finally{parent.abort();globalThis.fetch=prior;Object.defineProperty(globalThis,'performance',{configurable:true,value:clock});}
});
test('a destination spanning two tiles is published together, not evicted by the old view',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const prior=globalThis.fetch,parent=new AbortController(),started=deferred();let finish;
 globalThis.fetch=async input=>{
  const url=new URL(input,'http://fixture');
  if(url.pathname==='/api/ride-city'&&url.searchParams.get('tile')==='8_9')return new Promise(resolve=>{finish=resolve;started.resolve();});
  return defaultResponse(url);
 };
 try{
  const city=await createCityStream(parent.signal,undefined,undefined,1000);
  await city.prime(300,300);const pending=city.prime(5100,5350);
  await started.promise;await turn();assert.equal(city.roads.has('8_8'),false);
  city.update(300,300,0,0,true);assert.equal(city.roads.has('8_8'),false);
  finish(Response.json(raw('8_9')));await pending;
  assert.ok(city.roads.has('8_8'));assert.ok(city.roads.has('8_9'));
 }finally{parent.abort();globalThis.fetch=prior;}
});
