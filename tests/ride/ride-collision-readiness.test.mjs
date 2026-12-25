import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

const mask=read('public/ride/open-water.json');
const delay=()=>new Promise(r=>setTimeout(r,10));
async function until(check){for(let i=0;i<200;i++){if(check())return;await delay();}assert.ok(check(),'fixture did not reach expected state');}
const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
const x=530.51,z=-552.24;
test('actual Jersey barrier remains non-traversable before delayed collision tile arrives',async()=>{
 const prev=globalThis.fetch,abort=new AbortController();let release,held=false;
 globalThis.fetch=async input=>{
  const u=new URL(input,'http://fixture');
  if(u.pathname==='/api/ride-street-detail'&&u.searchParams.get('tile')==='0_-1'){
   held=true;await new Promise(r=>{release=r;});
  }
  return routes[u.pathname](new Request(u));
 };
 try{
  const city=await createCityStream(abort.signal);
  await city.prime(x,z);
  await until(()=>{city.update(x,z,0,0,true);return held&&city.buildingCoverage(x,z)==='loaded';});
  assert.ok(city.citySurfaceAt(x,z,0),'road already loaded');
  assert.equal(cityRideContact(city,x,z,0).blockedBy,'loading');
  assert.ok(!city.contactDetail(x,z,0,true),'barrier not yet loaded');
  release();
  await until(()=>city.detailCoverage(x,z)==='loaded');
  assert.equal(cityRideContact(city,x,z,0).blockedBy,'divider');
  assert.ok(city.details.get('0_-1').features.some(f=>f.id===1312434982));
 }finally{abort.abort();release?.();globalThis.fetch=prev;}
});
test('failed building/detail requests block mapped roads, then recover on successful retry',async()=>{
 const prev=globalThis.fetch,abort=new AbortController(),clock=globalThis.performance;
 let now=0,fail=true;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 globalThis.fetch=async input=>{
  const u=new URL(input,'http://fixture'),tile=u.searchParams.get('tile');
  if(fail&&tile&&['/api/ride-street-detail','/api/buildings'].includes(u.pathname))return new Response(null,{status:503});
  return routes[u.pathname](new Request(u));
 };
 try{
  const city=await createCityStream(abort.signal);
  await city.prime(x,z);
  await until(()=>{city.update(x,z,0,0,true);return city.buildingCoverage(x,z)==='retry'&&city.detailCoverage(x,z)==='retry';});
  assert.equal(cityRideContact(city,x,z,0).blockedBy,'unavailable');
  fail=false;now=5000;
  await until(()=>{city.update(x,z,0,0,true);return city.detailCoverage(x,z)==='loaded'&&city.buildingCoverage(x,z)==='loaded';});
  assert.equal(cityRideContact(city,x,z,0).blockedBy,'divider');
 }finally{abort.abort();globalThis.fetch=prev;Object.defineProperty(globalThis,'performance',{configurable:true,value:clock});}
});
test('a valid empty index is complete and does not request nonexistent tiles',async()=>{
 const prev=globalThis.fetch,abort=new AbortController(),origin=[12.9716,77.5946];let requests=0;
 globalThis.fetch=async input=>{
  const u=new URL(input,'http://fixture');
  if(['/api/ride-street-detail','/api/buildings'].includes(u.pathname)){
   requests++;assert.equal(u.searchParams.get('tile'),null);
   return Response.json({origin,tileSize:u.pathname==='/api/buildings'?1200:600,version:1,tiles:[]});
  }
  return routes[u.pathname](new Request(u));
 };
 try{
  const city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,{id:'fixture',name:'Fixture',nameKn:'',x,z,heading:0,wayId:0,nodeId:0,road:'',clearRun:0});
  assert.equal(city.buildingCoverage(spot.x,spot.z),'loaded');
  assert.equal(city.detailCoverage(spot.x,spot.z),'loaded');
  city.update(spot.x,spot.z,0,0,true);assert.equal(requests,2);
 }finally{abort.abort();globalThis.fetch=prev;}
});
test('level-aware readiness skips ground barriers on a deck and buildings in a deep underpass',()=>{
 const stub={insideCity:()=>true,citySurfaceAt:(_x,_z,y)=>({height:y,kind:'road',grade:y?{road:{level:Math.sign(y)}}:undefined}),
  detailCoverage:()=> 'retry',buildingCoverage:()=> 'loaded',contactDetail:()=>false,contactMetro:()=>false,buildingAt:()=>undefined};
 assert.equal(cityRideContact(stub,0,0,0).blockedBy,'unavailable');
 assert.equal(cityRideContact(stub,0,0,5).blockedBy,null);
 stub.buildingCoverage=()=> 'retry';
 assert.equal(cityRideContact(stub,0,0,5).blockedBy,'unavailable');
 assert.equal(cityRideContact(stub,0,0,-5).blockedBy,null);
});
test('pending destination collision data is cancellable and cannot evict or replace the current ride',async()=>{
 const prev=globalThis.fetch,abort=new AbortController(),origin=[12.9716,77.5946],version='20261201-v2';
 const destination={id:'far',name:'Far',nameKn:'',x:5100,z:5100,heading:0,wayId:1,nodeId:0,road:'Far',clearRun:40};
 const index={origin,version,tileSize:600,bounds:[-2000,-2000,12000,12000],tiles:['0_0','8_8']};
 const pending=[];let hold=true;
 globalThis.fetch=async(input,opts)=>{
  const u=new URL(input,'http://fixture'),tile=u.searchParams.get('tile');
  if(u.pathname==='/api/ride-city')return Response.json(tile?{id:tile,version,roads:tile==='8_8'?[[1,'residential',6,0,2,'asphalt',50,'Far','','',0,0,0,[[5040,5100],[5160,5100]],[1,2]]]:[],walk:[],signals:[],structures:[],land:[]}:index);
  if(u.pathname==='/api/buildings')return Response.json(tile?{id:tile,buildings:[]}:{origin,tileSize:1200,tiles:[{id:'0_0'},{id:'4_4'}]});
  if(u.pathname==='/api/ride-street-detail'){
   if(tile==='8_8'&&hold)await new Promise(resolve=>pending.push({resolve,signal:opts.signal}));
   return Response.json(tile?{id:tile,version:1,features:[]}:{origin,tileSize:600,version:1,tiles:['0_0','8_8']});
  }
  return new Response(null,{status:404});
 };
 try{
  const city=await createCityStream(abort.signal);
  await city.prime(300,300);await city.primeCollision(300,300);
  const original=city.roads.get('0_0'),cancel=new AbortController();
  const jump=readySpawn(city,destination,cancel.signal);
  await until(()=>pending.length===1);
  city.update(300,300,0,0,true);
  assert.equal(city.roads.get('0_0'),original);
  assert.equal(city.details.has('8_8'),false);
  cancel.abort();await assert.rejects(jump);
  assert.equal(pending[0].signal.aborted,true);pending[0].resolve();await delay();
  assert.equal(city.details.has('8_8'),false);
  hold=false;
  const start=await readySpawn(city,destination);
  assert.equal(start.x,5100);assert.equal(city.detailCoverage(start.x,start.z),'loaded');
  assert.equal(city.buildingCoverage(start.x,start.z),'loaded');assert.ok(city.roads.has('8_8'));
 }finally{abort.abort();pending.forEach(p=>p.resolve());globalThis.fetch=prev;}
});
