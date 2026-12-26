import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {mayoHallFacade,mayoHallId} from '../../src/ride/mayo-hall-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Mayo Hall visual detail follows the existing source ring and only evidenced street-facing edges',()=>{
 const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
 const tile=manifest.tiles.find(t=>t.id==='1_-1');
 const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const feature=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings.find(b=>b.id===mayoHallId);
 assert.equal(feature.type,'way');assert.equal(feature.h,14);assert.equal(feature.basis,'estimated');assert.equal(feature.rings[0].length,50);
 const ring=feature.rings[0],original=JSON.stringify(feature);
 const mesh=mayoHallFacade(feature.id,feature.type,ring,0,feature.h);
 assert.equal(JSON.stringify(feature),original);
 assert.equal(mesh.edges.size,26);
 assert.ok(mesh.edges.has(17));assert.ok(mesh.edges.has(21));assert.ok(!mesh.edges.has(36));
 assert.equal(mesh.positions.length,mesh.colors.length);
 assert.ok(mesh.positions.length>1000&&mesh.positions.length<36000,mesh.positions.length);
 assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]);
 for(let i=0;i<mesh.positions.length;i+=3){
  const [a,y,b]=mesh.positions.slice(i,i+3);
  assert.ok(a>=Math.min(...x)-.2&&a<=Math.max(...x)+.2&&b>=Math.min(...z)-.2&&b<=Math.max(...z)+.2&&y>=0&&y<feature.h);
  // Every trim vertex is on or within 0.18 m of a source-facing edge.
  const close=[...mesh.edges].some(e=>{
   const p=ring[e],q=ring[(e+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],t=Math.max(0,Math.min(1,((a-p[0])*dx+(b-p[1])*dz)/(dx*dx+dz*dz)));
   return Math.hypot(a-p[0]-t*dx,b-p[1]-t*dz)<.19;
  });
  assert.ok(close,JSON.stringify([a,y,b]));
 }
 assert.equal(mayoHallFacade(0,'way',ring,0,14).positions.length,0);
 assert.equal(mayoHallFacade(mayoHallId,'relation',ring,0,14).positions.length,0);
 assert.equal(mayoHallFacade(mayoHallId,'way',ring,0,NaN).positions.length,0);
 assert.equal(mayoHallFacade(mayoHallId,'way',ring.map(([x,z])=>[x+200,z]),0,14).positions.length,0);
 assert.deepEqual(mayoHallFacade(mayoHallId,'way',ring,0,14),mesh);
});

test('Mayo Hall approach remains on existing public Residency Road during real motorcycle travel',async()=>{
 const id='ashok-nagar-mayo-hall',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Mayo Hall').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,124316745);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x>spot.x+25&&p.z<spot.z-8&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
