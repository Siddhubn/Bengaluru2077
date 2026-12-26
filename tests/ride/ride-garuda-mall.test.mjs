import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {garudaMallFacade,garudaMallId} from '../../src/ride/garuda-mall-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Garuda Mall corner elevation matches only the pinned derived shell and bounded street-facing arms',()=>{
 const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
 const tile=manifest.tiles.find(t=>t.id==='1_0');
 const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const feature=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings.find(b=>b.id===garudaMallId);
 assert.equal(feature.type,'way');assert.equal(feature.h,21);assert.equal(feature.basis,'levels');
 assert.equal(JSON.parse(read('public/ride/world.json')).buildings.some(b=>b.id===garudaMallId||b.parentId===garudaMallId),false);
 const ring=feature.rings[0],original=JSON.stringify(feature);
 const mesh=garudaMallFacade(feature.id,feature.type,ring,0,21,'Derived');
 assert.equal(JSON.stringify(feature),original);
 assert.deepEqual([...mesh.edges].sort(),[4,5,6]);
 assert.equal(mesh.positions.length,mesh.colors.length);
 assert.ok(mesh.positions.length>5000&&mesh.positions.length<40000,mesh.positions.length);
 assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 let top=0;
 for(let i=0;i<mesh.positions.length;i+=3){
  const [a,y,b]=mesh.positions.slice(i,i+3);top=Math.max(y,top);
  assert.ok(Number.isFinite(y)&&y>=0&&y<=21);
  assert.ok(Math.hypot(a-ring[6][0],b-ring[6][1])<47);
  const close=[...mesh.edges].some(e=>{
   const p=ring[e],q=ring[(e+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],t=Math.max(0,Math.min(1,((a-p[0])*dx+(b-p[1])*dz)/(dx*dx+dz*dz)));
   return Math.hypot(a-p[0]-t*dx,b-p[1]-t*dz)<.901;
  });
  assert.ok(close,JSON.stringify([a,y,b]));
 }
 assert.equal(top,21);
 assert.equal(garudaMallFacade(0,'way',ring,0,21,'Derived').positions.length,0);
 assert.equal(garudaMallFacade(garudaMallId,'relation',ring,0,21,'Derived').positions.length,0);
 assert.equal(garudaMallFacade(garudaMallId,'way',ring,0,21,'Sourced').positions.length,0);
 assert.equal(garudaMallFacade(garudaMallId,'way',ring,0,22,'Derived').positions.length,0);
 assert.equal(garudaMallFacade(garudaMallId,'way',ring,NaN,21,'Derived').positions.length,0);
 assert.equal(garudaMallFacade(garudaMallId,'way',ring.map(([x,z])=>[x+.2,z]),0,21,'Derived').positions.length,0);
 assert.deepEqual(garudaMallFacade(garudaMallId,'way',[...ring].reverse(),0,21,'Derived').positions,mesh.positions);
});

test('Garuda Mall approach remains on existing public Commissariat Road during real motorcycle travel',async()=>{
 const id='ashok-nagar-garuda-mall',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Garuda Mall').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,325833350);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(1650,166),'loaded');
  assert.ok(city.buildingAt(1650,166,1));assert.equal(city.buildingAt(1650,166,23),undefined);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x<spot.x&&p.z>spot.z+25&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
