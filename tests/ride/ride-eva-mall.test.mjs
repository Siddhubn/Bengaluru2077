import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {evaMallId,evaMallRenderHeight,evaMallFacade} from '../../src/ride/eva-mall-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('EVA Mall overrides only the exact inadequate estimated render height and observed mapped frontage',()=>{
 const m=JSON.parse(read('data/city-buildings/manifest.json')),t=m.tiles.find(t=>t.id==='1_0');
 const bytes=read('data/city-buildings/footprints-'+String(t.shard).padStart(2,'0')+'.bin');
 const f=JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))).buildings.find(b=>b.id===evaMallId);
 assert.equal(f.type,'way');assert.equal(f.h,7);assert.equal(f.basis,'estimated');
 const ring=f.rings[0],before=JSON.stringify(f);
 const h=evaMallRenderHeight(f.id,f.type,ring,f.h,'Estimated');
 assert.equal(h,20);assert.equal(evaMallRenderHeight(f.id,f.type,ring,14,'Sourced'),undefined);
 assert.equal(evaMallRenderHeight(f.id,f.type,ring,7,'Derived'),undefined);
 assert.equal(evaMallRenderHeight(f.id,'relation',ring,7,'Estimated'),undefined);
 assert.equal(evaMallRenderHeight(0,f.type,ring,7,'Estimated'),undefined);
 assert.equal(evaMallRenderHeight(f.id,f.type,ring.map(([x,z])=>[x+.2,z]),7,'Estimated'),undefined);
 const mesh=evaMallFacade(ring,0,h);assert.equal(mesh.edge,6);
 assert.equal(JSON.stringify(f),before);assert.equal(mesh.positions.length,mesh.colors.length);
 assert.ok(mesh.positions.length>500&&mesh.positions.length<5000);
 assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const a=ring[6],b=ring[0],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 for(let i=0;i<mesh.positions.length;i+=3){
  const [x,y,z]=mesh.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/(len*len),out=(-(x-a[0])*dz+(z-a[1])*dx)/len;
  assert.ok(Number.isFinite(y)&&y>=0&&y<20);
  assert.ok(u>=0&&u<=1&&out>0&&out<.15,JSON.stringify({x,y,z,u,out}));
 }
 assert.equal(evaMallFacade(ring,0,7).positions.length,0);
 assert.deepEqual(evaMallFacade(ring,0,h),mesh);
});

test('City Free Ride bundled shell matches the same source frontage despite rotated and more precise ring',()=>{
 const world=JSON.parse(read('public/ride/world.json'));
 const f=world.buildings.find(b=>b.id===evaMallId),ring=f.rings[0],before=JSON.stringify(f);
 assert.equal(f.height,6);assert.equal(f.heightBasis,'Estimated');
 assert.equal(evaMallRenderHeight(f.id,f.sourceType,ring,f.height,f.heightBasis),20);
 assert.equal(evaMallRenderHeight(f.id,f.sourceType,ring,7,'Estimated'),undefined);
 const mesh=evaMallFacade(ring,0,20);
 assert.equal(mesh.edge,2);assert.ok(mesh.positions.length>500);
 const reverse=[...ring].reverse();assert.equal(evaMallRenderHeight(f.id,f.sourceType,reverse,6,'Estimated'),20);
 const flipped=evaMallFacade(reverse,0,20);assert.ok(flipped.positions.length===mesh.positions.length);
 // Both ring windings put relief on the street-facing side of the wall.
 const a=ring[2],b=ring[3],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 for(const m of [mesh,flipped])for(let i=0;i<m.positions.length;i+=3){
  const x=m.positions[i],z=m.positions[i+2],out=(-(x-a[0])*dz+(z-a[1])*dx)/len;
  assert.ok(out>0&&out<.15,JSON.stringify({x,z,out}));
 }
 assert.equal(JSON.stringify(f),before);
});

test('EVA Mall public Brigade Road ride remains safe; packed building collision height is unmodified',async()=>{
 const id='ashok-nagar-eva-mall',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'EVA Mall').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,764406991);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(1370,80),'loaded');
  assert.ok(city.buildingAt(1370,80,1));assert.equal(city.buildingAt(1370,80,15),undefined);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();assert.ok(p.z>spot.z+25&&p.x<spot.x&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
