import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBmtcStopLoader,parseBmtcStops} from '../../src/ride/bmtc-stop-loader.ts';

const stop={id:'n1',name:'Mapped stop',kind:'platform',bmtc:true,x:3,z:42};
const position={...stop,id:'n2',kind:'stop_position'};
const payload={version:1,stops:[stop,position]};
const ok=()=>Response.json(payload);
const fixture=({fetcher,timeoutMs,hasExpired}={})=>{
 let now=0,expired=0;
 const published=[],loader=createBmtcStopLoader({now:()=>now,fetcher,timeoutMs,hasExpired,
  publish:stops=>published.push(stops),onAccessExpired:()=>expired++});
 return {loader,published,advance:ms=>{now+=ms;},expired:()=>expired};
};
test('validated asset preserves the existing boarding-stop filter and rejects malformed or duplicate rows atomically',()=>{
 assert.deepEqual(parseBmtcStops(payload),[stop]);
 const data=JSON.parse(readFileSync(new URL('./public/ride/bmtc.json',repositoryFixtureUrl),'utf8'));
 assert.deepEqual(parseBmtcStops(data),data.stops.filter(r=>r.kind==='platform'||r.kind==='bus_stop'));
 for(const bad of [null,{}, {version:2,stops:[stop]}, {version:1,stops:[]}, {version:1,stops:[position]},
  ...[null,{...stop,id:'bad'},{...stop,x:Infinity},{...stop,bmtc:'yes'},{...stop,name:null},{...stop,nameKn:4},{...stop,kind:'other'},stop].map(row=>({version:1,stops:[stop,row]}))]){
  assert.throws(()=>parseBmtcStops(bad),/BMTC|boarding/);
 }
});
test('one 503 deduplicates pending requests, backs off and publishes exactly once after recovery',async()=>{
 let calls=0,finish;
 const f=fixture({fetcher:async()=>{calls++;return calls===1?new Promise(r=>{finish=r;}):ok();}});
 const first=f.loader.poll();assert.equal(f.loader.poll(),first);assert.equal(calls,1);
 finish(new Response(null,{status:503}));await first;
 assert.equal(f.loader.status,'retrying');assert.deepEqual(f.published,[]);
 f.advance(1999);assert.equal(f.loader.poll(),undefined);assert.equal(calls,1);
 f.advance(1);const second=f.loader.poll();assert.equal(f.loader.poll(),second);await second;
 assert.equal(f.loader.status,'ready');assert.deepEqual(f.published,[[stop]]);
 f.advance(60_000);f.loader.poll();assert.equal(calls,2);
 f.loader.dispose();
});
test('bad JSON and malformed rows retry with capped backoff rather than publishing partial stops',async()=>{
 let calls=0;
 const f=fixture({fetcher:async()=>{calls++;return calls===1?new Response('{broken'):calls<=7?Response.json({version:1,stops:[stop,null]}):ok();}});
 const delays=[2000,4000,8000,16000,30000,30000,30000];
 for(const delay of delays){
  await f.loader.poll();assert.equal(f.loader.status,'retrying');assert.deepEqual(f.published,[]);
  const before=calls;f.advance(delay-1);assert.equal(f.loader.poll(),undefined);assert.equal(calls,before);f.advance(1);
 }
 await f.loader.poll();assert.equal(calls,8);assert.deepEqual(f.published,[[stop]]);f.loader.dispose();
});
test('deadline aborts a hung body, releases in-flight ownership and retries healthy data',async()=>{
 let calls=0,signal;
 const f=fixture({timeoutMs:8,fetcher:async(_url,options)=>{
  calls++;signal=options.signal;
  return calls===1?{ok:true,status:200,json:()=>new Promise(()=>{})}:ok();
 }});
 await f.loader.poll();assert.equal(f.loader.status,'retrying');assert.equal(signal.aborted,true);
 f.advance(2000);await f.loader.poll();assert.equal(f.loader.status,'ready');assert.deepEqual(f.published,[[stop]]);f.loader.dispose();
});
test('401 expiry latches immediately and never retries or publishes after expiration',async()=>{
 let calls=0;
 const f=fixture({fetcher:async()=>{calls++;return new Response(null,{status:401});}});
 await f.loader.poll();assert.equal(f.expired(),1);assert.equal(f.loader.status,'expired');
 f.advance(60_000);f.loader.poll();assert.equal(calls,1);assert.deepEqual(f.published,[]);f.loader.dispose();
});
test('disposal and externally expired access abort in-flight work, reject late data and block future fetches',async()=>{
 for(const external of [false,true]){
  let finish,signal,calls=0,accessExpired=false;
  const f=fixture({hasExpired:()=>accessExpired,fetcher:async(_url,options)=>{
   calls++;signal=options.signal;return new Promise(r=>{finish=r;});
  }});
  const pending=f.loader.poll();
  if(external){accessExpired=true;f.loader.poll();}else f.loader.dispose();
  assert.equal(signal.aborted,true);
  finish(ok());await pending;
  assert.equal(f.loader.status,external?'expired':'disposed');
  f.advance(60_000);f.loader.poll();assert.equal(calls,1);assert.deepEqual(f.published,[]);
  assert.equal(f.expired(),0);f.loader.dispose();
 }
});
