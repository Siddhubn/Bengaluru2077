import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {umiyaLandmarkFacade,umiyaLandmarkId} from '../../src/ride/umiya-landmark-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Umiya Landmark facade matches both actual mapped shells, not the adjoining towers',()=>{
 const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
 const tile=manifest.tiles.find(t=>t.id==='0_-1');
 const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
 const feature=features.find(b=>b.id===umiyaLandmarkId);
 const bundle=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===umiyaLandmarkId);
 assert.equal(feature.type,'way');assert.equal(feature.h,28);assert.equal(feature.basis,'levels');assert.equal(feature.n,'Umiya Landmark');
 assert.equal(bundle.height,28);assert.equal(bundle.heightBasis,'Derived');assert.equal(bundle.levels,8);
 assert.ok(features.some(b=>b.id===1344542340));
 for(const [f,expected] of [[feature,[2]],[bundle,[1]]]){
  const ring=f.rings[0],original=JSON.stringify(f),mesh=umiyaLandmarkFacade(f.id,'way',ring,0,28,'Derived');
  assert.equal(JSON.stringify(f),original);
  assert.deepEqual([...mesh.edges].sort(),expected);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.positions.length>1800&&mesh.positions.length<15000,mesh.positions.length);
  assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  let max=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [a,y,b]=mesh.positions.slice(i,i+3);max=Math.max(y,max);
   assert.ok(Number.isFinite(y)&&y>=0&&y<=12);
   const close=[...mesh.edges].some(e=>{
    const p=ring[e],q=ring[(e+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],t=Math.max(0,Math.min(1,((a-p[0])*dx+(b-p[1])*dz)/(dx*dx+dz*dz)));
    return Math.hypot(a-p[0]-t*dx,b-p[1]-t*dz)<.206;
   });
   assert.ok(close,JSON.stringify([a,y,b]));
  }
  assert.equal(max,12);
  const unique=new Set();for(let i=0;i<mesh.colors.length;i+=3)unique.add(mesh.colors.slice(i,i+3).join(','));
  assert.ok(unique.size>=9);
  assert.deepEqual(umiyaLandmarkFacade(f.id,'way',[...ring.slice(1),ring[0]],0,28,'Derived').positions,mesh.positions);
  for(const id of [0,1344542340,325773318,325773306])assert.equal(umiyaLandmarkFacade(id,'way',ring,0,28,'Derived').positions.length,0);
  assert.equal(umiyaLandmarkFacade(f.id,'relation',ring,0,28,'Derived').positions.length,0);
  assert.equal(umiyaLandmarkFacade(f.id,'way',ring,0,28,'Sourced').positions.length,0);
  assert.equal(umiyaLandmarkFacade(f.id,'way',ring,0,29,'Derived').positions.length,0);
  assert.equal(umiyaLandmarkFacade(f.id,'way',ring,NaN,28,'Derived').positions.length,0);
  assert.equal(umiyaLandmarkFacade(f.id,'way',ring.map(([x,z])=>[x+.2,z]),0,28,'Derived').positions.length,0);
  assert.deepEqual(umiyaLandmarkFacade(f.id,'way',[...ring].reverse(),0,28,'Derived').positions,mesh.positions);
 }
});

test('Umiya Landmark approach remains on public Lavelle Road during real motorcycle travel',async()=>{
 const id='shanthala-nagar-umiya-landmark',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Umiya Landmark').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,46728567);assert.equal(match.road.level,0);assert.equal(match.road.oneway,1);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(514,-501),'loaded');
  assert.ok(city.buildingAt(514,-501,1));assert.equal(city.buildingAt(514,-501,31),undefined);
  const shell=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===umiyaLandmarkId);
  const mesh=umiyaLandmarkFacade(shell.id,'way',shell.rings[0],0,28,'Derived');
  assert.ok(mesh.positions.length>1800);
  // Check the actual road-facing relief does not impinge on the mapped
  // road; original building collision still comes from the same shell.
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,,z]=mesh.positions.slice(i,i+3);
   assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'road',JSON.stringify([x,z]));
  }
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.z>spot.z+25&&p.x>spot.x&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
