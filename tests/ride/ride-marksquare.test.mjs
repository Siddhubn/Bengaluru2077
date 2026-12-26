import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {marksquareSouthFacade,marksquareSouthId} from '../../src/ride/marksquare-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Marksquare south facade matches both actual sourced shells, not the landuse or adjoining building',()=>{
 const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
 const tile=manifest.tiles.find(t=>t.id==='0_-1');
 const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
 const feature=features.find(b=>b.id===marksquareSouthId);
 const bundle=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===marksquareSouthId);
 assert.equal(feature.type,'way');assert.equal(feature.h,40);assert.equal(feature.basis,'tag');
 assert.equal(bundle.height,40);assert.equal(bundle.heightBasis,'Sourced');
 assert.equal(features.some(b=>b.id===796463149),false);
 for(const [f,expected] of [[feature,[0,3]],[bundle,[1,2]]]){
  const ring=f.rings[0],original=JSON.stringify(f),mesh=marksquareSouthFacade(f.id,'way',ring,0,40,'Sourced');
  assert.equal(JSON.stringify(f),original);
  assert.deepEqual([...mesh.edges].sort(),expected);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.positions.length>5000&&mesh.positions.length<45000,mesh.positions.length);
  assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  let max=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [a,y,b]=mesh.positions.slice(i,i+3);max=Math.max(y,max);
   assert.ok(Number.isFinite(y)&&y>=0&&y<=11.45);
   const close=[...mesh.edges].some(e=>{
    const p=ring[e],q=ring[(e+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],t=Math.max(0,Math.min(1,((a-p[0])*dx+(b-p[1])*dz)/(dx*dx+dz*dz)));
    return Math.hypot(a-p[0]-t*dx,b-p[1]-t*dz)<.221;
   });
   assert.ok(close,JSON.stringify([a,y,b]));
  }
  assert.equal(max,11.45);
  for(const id of [0,796463149,1119414333])assert.equal(marksquareSouthFacade(id,'way',ring,0,40,'Sourced').positions.length,0);
  assert.equal(marksquareSouthFacade(f.id,'relation',ring,0,40,'Sourced').positions.length,0);
  assert.equal(marksquareSouthFacade(f.id,'way',ring,0,40,'Derived').positions.length,0);
  assert.equal(marksquareSouthFacade(f.id,'way',ring,0,41,'Sourced').positions.length,0);
  assert.equal(marksquareSouthFacade(f.id,'way',ring,NaN,40,'Sourced').positions.length,0);
  assert.equal(marksquareSouthFacade(f.id,'way',ring.map(([x,z])=>[x+.2,z]),0,40,'Sourced').positions.length,0);
  assert.deepEqual(marksquareSouthFacade(f.id,'way',[...ring].reverse(),0,40,'Sourced').positions,mesh.positions);
 }
});

test('Marksquare approach remains on existing public State Bank Road during real motorcycle travel',async()=>{
 const id='shanthala-nagar-marksquare',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Marksquare').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1102326203);assert.equal(match.road.level,0);assert.equal(match.road.oneway,1);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(775,-190),'loaded');
  assert.ok(city.buildingAt(775,-190,1));assert.equal(city.buildingAt(775,-190,43),undefined);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x<spot.x-25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
