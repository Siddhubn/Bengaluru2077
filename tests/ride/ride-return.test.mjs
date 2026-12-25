import assert from 'node:assert/strict';
import test from 'node:test';
import {createRideReturnGate,riderDataStatus} from '../../src/ride/ride-return.ts';
import {createCityStream} from '../../src/ride/city-stream.ts';

test('return gates driving until the local rendered frame is ready; error and timeout require explicit retry',()=>{
 const gate=createRideReturnGate(100);
 gate.start(0);
 assert.equal(gate.check(10,'loading'),'loading');
 assert.equal(gate.check(20,'retry'),'failed');
 assert.equal(gate.check(25,'loaded'),'failed','background recovery alone cannot restart the bike');
 gate.start(30);
 assert.equal(gate.check(130,'loading'),'failed');
 gate.start(140);
 assert.equal(gate.check(150,'loading'),'loading');
 assert.equal(gate.check(160,'loaded'),'idle');
 gate.start(170);gate.cancel();assert.equal(gate.check(180,'retry'),'idle');
});

test('return data readiness is level aware and checks water only for open ground',()=>{
 let road='loading',detail='retry',buildings='loaded',water='retry',grade;
 const city={groundStatus:()=>road,detailCoverage:()=>detail,buildingCoverage:()=>buildings,waterCoverage:()=>water,
  citySurfaceAt:(_x,_z,y)=>({height:y,grade})};
 const bike={x:0,z:0,y:.82,rideSurface:'road'};
 assert.equal(riderDataStatus(city,bike),'retry');
 road='loaded';grade={};assert.equal(riderDataStatus(city,{...bike,y:5.82}),'loaded');
 buildings='retry';assert.equal(riderDataStatus(city,{...bike,y:-4.18}),'loaded');
 grade=undefined;detail='loaded';buildings='loaded';
 assert.equal(riderDataStatus(city,bike),'loaded');
 assert.equal(riderDataStatus(city,{...bike,rideSurface:'ground'}),'retry');
});

test('bounded city stream restores warm and cold rider neighborhoods without relocating the bike',async()=>{
 const native=globalThis.fetch,abort=new AbortController(),origin=[12.9716,77.5946],version='20261201-v2';
 // Disjoint neighborhoods exercise the existing small bounded warm cache.
 const centers=Array.from({length:18},(_,i)=>[(i%6)*2400+300,Math.floor(i/6)*2400+300]);
 const rids=centers.map(([x,z])=>Math.floor(x/600)+'_'+Math.floor(z/600));
 const bids=centers.map(([x,z])=>Math.floor(x/1200)+'_'+Math.floor(z/1200));
 const requests=new Map();let fail=false;
 globalThis.fetch=async input=>{
  const u=new URL(input,'https://fixture'),tile=u.searchParams.get('tile');
  if(tile){const key=u.pathname+' '+tile;requests.set(key,(requests.get(key)??0)+1);}
  if(u.pathname==='/api/ride-city')return Response.json(tile?{id:tile,version,roads:[],walk:[],structures:[],signals:[],land:[]}:
   {origin,version,tileSize:600,bounds:[-3000,-3000,30000,30000],tiles:rids});
  if(u.pathname==='/api/buildings'){
   if(tile===bids[0]&&fail)return new Response(null,{status:503});
   return Response.json(tile?{id:tile,buildings:[]}:{origin,tileSize:1200,tiles:bids.map(id=>({id}))});
  }
  if(u.pathname==='/api/ride-street-detail')return Response.json(tile?{id:tile,version:1,features:[]}:{origin,version:1,tileSize:600,tiles:rids});
  return new Response(null,{status:404});
 };
 const tick=()=>new Promise(r=>setTimeout(r,0));
 const bike={x:300,z:300,y:.82,heading:1.2,rideSurface:'road'},gate=createRideReturnGate(100);
 try{
  const city=await createCityStream(abort.signal);
  const focus=async ([x,z])=>{for(let i=0;i<8;i++){city.update(x,z,0,0,true);await tick();}};
  await focus(centers[0]);assert.equal(riderDataStatus(city,bike),'loaded');
  const warm=city.buildings.get(bids[0]);
  await focus(centers[1]);assert.equal(city.buildings.has(bids[0]),false);
  gate.start(0);assert.equal(gate.check(1,riderDataStatus(city,bike)),'loading');
  await focus(centers[0]);assert.equal(city.buildings.get(bids[0]),warm);
  assert.equal(requests.get('/api/buildings '+bids[0]),1);
  assert.equal(gate.check(2,riderDataStatus(city,bike)),'idle');
  for(const center of centers.slice(1))await focus(center);
  assert.equal(city.buildings.has(bids[0]),false);
  fail=true;gate.start(10);await focus(centers[0]);
  assert.equal(requests.get('/api/buildings '+bids[0]),2,'old rider tile was evicted from warm cache');
  assert.equal(gate.check(20,riderDataStatus(city,bike)),'failed');
  assert.deepEqual(bike,{x:300,z:300,y:.82,heading:1.2,rideSurface:'road'});
  // A retry can use the same bounded streamer once its ordinary cooldown passes.
  fail=false;city.retryLocal(bike.x,bike.z);gate.start(30);
  await focus(centers[0]);assert.equal(gate.check(40,riderDataStatus(city,bike)),'idle');
  assert.equal(requests.get('/api/buildings '+bids[0]),3);
  assert.ok(city.buildings.size<=4,'only local active tiles retained');
 }finally{abort.abort();globalThis.fetch=native;}
});
