import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideWeatherClient,rideWeatherGrip,rideWeatherFreshness,WEATHER_REFRESH_MS,WEATHER_STALE_MS,WEATHER_CELL_SETTLE_MS} from '../../src/ride/ride-weather-client.ts';
const MIN=60_000,base=Date.parse('2026-12-24T10:00:00Z');
const sample=(cell='0_0',wall=base,extra={})=>({cellId:cell,observedAt:new Date(wall).toISOString(),intervalSeconds:900,temperatureC:23,cloudCoverPct:90,
 precipitationMm:1,rainMm:1,weatherCode:61,windKph:6,windDirectionDeg:90,relativeHumidityPct:80,visibilityM:5000,condition:'rain',isWet:true,isFoggy:false,source:'Open-Meteo',stale:false,...extra});
function fixture(fetcher,timeoutMs){
 let mono=0,wall=base,expiry=0;
 const parent=new AbortController(),values=[],calls=[];
 const c=createRideWeatherClient({parent:parent.signal,publish:v=>values.push(v),onAccessExpired:()=>expiry++,now:()=>mono,wallNow:()=>wall,timeoutMs,
  fetcher:(url,options)=>{calls.push({url,signal:options.signal});return fetcher(url,options,wall,calls.length);}});
 return {c,parent,values,calls,advance(ms,wallMs=ms){mono+=ms;wall+=wallMs;},get wall(){return wall;},expiry:()=>expiry};
}
test('same-cell fresh wet sample, coalesced refresh, 503/429 stale estimate, Retry-After and recovery',async()=>{
 const f=fixture(async(_url,_options,wall,n)=>n===1?Response.json(sample()):n===2?new Response(null,{status:503}):
  n===3?new Response(null,{status:429,headers:{'Retry-After':'120'}}):Response.json(sample('0_0',wall,{isWet:false,condition:'clear',precipitationMm:0,rainMm:0,weatherCode:0})));
 const first=f.c.update(0,0);assert.equal(f.c.update(10,10),first);await first;
 assert.equal(f.calls[0].url,'/api/ride-weather?cell=0_0');
 assert.equal(rideWeatherFreshness('Live',f.c.sample),'fresh');assert.equal(rideWeatherGrip('Live',f.c.sample),.71);
 f.advance(WEATHER_REFRESH_MS-1);assert.equal(f.c.update(0,0),undefined);
 f.advance(1);await f.c.update(0,0);
 assert.equal(rideWeatherFreshness('Live',f.c.sample),'stale');assert.equal(rideWeatherGrip('Live',f.c.sample),.71);
 f.advance(MIN);await f.c.update(0,0);assert.equal(f.calls.length,3);
 f.advance(2*MIN-1);assert.equal(f.c.update(0,0),undefined);
 f.advance(1);await f.c.update(0,0);assert.equal(f.calls.length,4);
 assert.equal(rideWeatherFreshness('Live',f.c.sample),'fresh');assert.equal(rideWeatherGrip('Live',f.c.sample),1);f.c.dispose();
});
test('observed age expires stale wet grip even with a stuck refresh and a backwards wall clock',async()=>{
 let finish;
 const f=fixture(async(_url,_options,_wall,n)=>n===1?Response.json(sample('0_0',base-29*MIN)):new Promise(r=>{finish=r;}));
 await f.c.update(0,0);assert.equal(f.c.sample.stale,false);
 f.advance(MIN,0);f.c.update(0,0);assert.equal(f.c.sample.stale,true);
 f.advance(9*MIN,-MIN);const pending=f.c.update(0,0);
 f.advance(6*MIN,-MIN);f.c.update(0,0);assert.equal(f.c.sample,undefined);
 assert.equal(rideWeatherFreshness('Live',f.c.sample),'unavailable');assert.equal(rideWeatherGrip('Live',f.c.sample),1);
 f.parent.abort();finish(Response.json(sample()));await pending;
 assert.equal(f.c.sample,undefined);
});
test('never accepts already-expired or malformed model data, server stale is retained until bounded expiry',async()=>{
 const f=fixture(async(_url,_options,wall,n)=>Response.json(n===1?sample('0_0',wall-WEATHER_STALE_MS):n===2?sample('0_0',wall,{rainMm:'invalid'}):sample('0_0',wall-44*MIN,{stale:true})));
 await f.c.update(0,0);assert.equal(f.c.sample,undefined);
 f.advance(MIN);await f.c.update(0,0);assert.equal(f.c.sample,undefined);
 f.advance(MIN);await f.c.update(0,0);assert.equal(f.c.sample.stale,true);
 f.advance(MIN);const pending=f.c.update(0,0);assert.equal(f.c.sample,undefined);
 await pending;assert.ok(f.c.sample?.stale);f.c.dispose();
});
test('bounded hung body timeout releases ownership and marks previously fresh weather stale',async()=>{
 const f=fixture(async(_url,_options,wall,n)=>n===1?Response.json(sample()):n===2?{status:200,ok:true,json:()=>new Promise(()=>{})}:Response.json(sample('0_0',wall)),8);
 await f.c.update(0,0);
 f.advance(WEATHER_REFRESH_MS);await f.c.update(0,0);
 assert.equal(f.calls[1].signal.aborted,true);assert.equal(f.c.sample.stale,true);
 f.advance(MIN);await f.c.update(0,0);assert.equal(f.c.sample.stale,false);f.c.dispose();
});
test('cell settling cancels an obsolete request; new cell publishes atomically and invalid cell clears data',async()=>{
 let resolveOld;
 const f=fixture(async(url,_options,wall,n)=>n===1?new Promise(r=>{resolveOld=r;}):Response.json(sample(new URL(url,'http://fixture').searchParams.get('cell'),wall)));
 const old=f.c.update(0,0);
 f.advance(15);f.c.update(4000,4000);assert.equal(f.calls[0].signal.aborted,true);
 resolveOld(Response.json(sample()));await old;assert.equal(f.c.sample,undefined);
 f.advance(WEATHER_CELL_SETTLE_MS-1);f.c.update(4000,4000);assert.equal(f.calls.length,1);
 f.advance(1);await f.c.update(4000,4000);assert.equal(f.c.sample.cellId,'1_1');
 f.c.update(Infinity,0);assert.equal(f.c.sample,undefined);assert.equal(f.calls.length,2);f.c.dispose();
});
test('manual modes clear/abort live weather immediately, preserve explicit wet grip, and restart on Live',async()=>{
 let resolve;
 const f=fixture(async(_url,_options,wall,n)=>n===1?Response.json(sample()):n===2?new Promise(r=>{resolve=r;}):Response.json(sample('0_0',wall,{isWet:false})));
 await f.c.update(0,0);f.advance(WEATHER_REFRESH_MS);const old=f.c.update(0,0);
 f.c.setMode('Wet');assert.equal(f.calls[1].signal.aborted,true);assert.equal(f.c.sample,undefined);
 assert.equal(rideWeatherFreshness('Wet',f.c.sample),'manual');assert.equal(rideWeatherGrip('Wet',f.c.sample),.71);
 assert.equal(rideWeatherGrip('Night',f.c.sample),1);assert.equal(rideWeatherGrip('Day',f.c.sample),1);
 f.advance(20*MIN);f.c.update(0,0);assert.equal(f.calls.length,2);
 resolve(Response.json(sample()));await old;assert.equal(f.c.sample,undefined);
 f.c.setMode('Live');await f.c.update(0,0);assert.equal(f.calls.length,3);assert.equal(rideWeatherGrip('Live',f.c.sample),1);f.c.dispose();
});
test('401 ends the client exactly once; parent teardown aborts work and blocks stale publication',async()=>{
 const f=fixture(async()=>new Response(null,{status:401}));
 await f.c.update(0,0);assert.equal(f.expiry(),1);f.advance(WEATHER_REFRESH_MS);f.c.update(0,0);assert.equal(f.calls.length,1);
 let resolve;const g=fixture(async()=>new Promise(r=>{resolve=r;}));const pending=g.c.update(0,0);g.parent.abort();assert.ok(g.calls[0].signal.aborted);
 resolve(Response.json(sample()));await pending;assert.deepEqual(g.values,[]);g.c.update(0,0);assert.equal(g.calls.length,1);
});
