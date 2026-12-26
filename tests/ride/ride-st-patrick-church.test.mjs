import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {stPatrickChurchId,stPatrickChurchFacade} from '../../src/ride/st-patrick-church-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('St Patrick church heritage facade matches the real packed and bundled north front only',()=>{
 const m=JSON.parse(read('data/city-buildings/manifest.json')),t=m.tiles.find(t=>t.id==='1_0');
 const bytes=read('data/city-buildings/footprints-'+String(t.shard).padStart(2,'0')+'.bin');
 const feature=JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))).buildings.find(b=>b.id===stPatrickChurchId);
 const bundle=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===stPatrickChurchId);
 assert.equal(feature.type,'way');assert.equal(feature.h,10);assert.equal(feature.basis,'estimated');
 assert.equal(bundle.height,10);assert.equal(bundle.heightBasis,'Estimated');
 for(const [f,expected,west,east] of [[feature,[11,12],feature.rings[0][13],feature.rings[0][11]],[bundle,[9,10],bundle.rings[0][11],bundle.rings[0][9]]]){
  const saved=JSON.stringify(f),ring=f.rings[0],mesh=stPatrickChurchFacade(f.id,'way',ring,0,10,'Estimated');
  assert.equal(mesh.towers,2);
  assert.deepEqual([...mesh.edges],expected);
  assert.equal(JSON.stringify(f),saved);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.positions.length>10000&&mesh.positions.length<40000,mesh.positions.length);
  assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  const dx=east[0]-west[0],dz=east[1]-west[1],len=Math.hypot(dx,dz);
  let max=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,y,z]=mesh.positions.slice(i,i+3),u=((x-west[0])*dx+(z-west[1])*dz)/len,d=((x-west[0])*dz-(z-west[1])*dx)/len;
   assert.ok(Number.isFinite(y)&&y>=0&&y<=20.02);
   assert.ok(u>=-.11&&u<=len+.11&&d>=-3.5&&d<=.5,JSON.stringify({x,y,z,u,d}));
   max=Math.max(y,max);
  }
  assert.ok(max>19);
  assert.equal(stPatrickChurchFacade(f.id,'relation',ring,0,10,'Estimated').positions.length,0);
  assert.equal(stPatrickChurchFacade(0,'way',ring,0,10,'Estimated').positions.length,0);
  assert.equal(stPatrickChurchFacade(f.id,'way',ring,0,10,'Sourced').positions.length,0);
  assert.equal(stPatrickChurchFacade(f.id,'way',ring,NaN,10,'Estimated').positions.length,0);
  assert.equal(stPatrickChurchFacade(f.id,'way',ring.map(([x,z])=>[x+.2,z]),0,10,'Estimated').positions.length,0);
  const reversed=stPatrickChurchFacade(f.id,'way',[...ring].reverse(),0,10,'Estimated');
  assert.deepEqual(reversed.positions,mesh.positions);
 }
});

test('Permissive church court starts on the real one-way driveway and ride collision remains original',async()=>{
 const id='ashok-nagar-st-patricks-church',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),"St Patrick's Church").some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,403474595);assert.equal(match.road.oneway,1);assert.equal(match.road.width,4);
  assert.equal(match.road.level,0);assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(1226,169),'loaded');
  assert.ok(city.buildingAt(1226,169,1));assert.equal(city.buildingAt(1226,169,15),undefined);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<320;i++)sim.update(1/120,{throttle:.4,brake:0,steer:0});
  const p=sim.getState();assert.ok(p.z>spot.z+3&&p.x<spot.x&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
