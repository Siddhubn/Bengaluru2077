import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {stMarksCathedralId,stMarksCathedralPlan,cathedralShellMatches,cathedralPartMatches,cathedralGeometry} from '../../src/ride/st-marks-cathedral.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
import {buildingRoof} from '../../src/ride/building-volumes.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('cathedral render requires exact existing parent and linked dome, apse and nave source rings',()=>{
 const w=JSON.parse(read('public/ride/world.json')),parent=w.buildings.find(b=>b.id===stMarksCathedralId),parts=w.buildingParts.filter(b=>b.parentId===stMarksCathedralId);
 assert.equal(parent.height,10);assert.equal(parent.heightBasis,'Estimated');assert.equal(parent.rings[0].length,34);
 assert.equal(parts.length,3);assert.ok(parts.every(cathedralPartMatches));
 const plan=stMarksCathedralPlan(w.buildings,w.buildingParts);assert.ok(plan);
 assert.equal(plan.church.height,6.2);assert.equal(plan.dome.height,9.3);assert.equal(plan.dome.minHeight,6.2);assert.equal(plan.apse.height,3.1);
 assert.equal(plan.porch.length,4);
 assert.ok(buildingRoof(plan.dome.rings,plan.dome).faces.length>0);
 assert.ok(buildingRoof(plan.apse.rings,plan.apse).faces.length>0);
 const reversed={...parent,rings:[[...parent.rings[0]].reverse()]};
 assert.ok(cathedralShellMatches(reversed));
 assert.equal(stMarksCathedralPlan([{...parent,height:11}],parts),undefined);
 assert.equal(stMarksCathedralPlan([{...parent,sourceType:'relation'}],parts),undefined);
 assert.equal(stMarksCathedralPlan([{...parent,id:38773816}],parts),undefined);
 assert.equal(stMarksCathedralPlan([parent],parts.filter(b=>b.id!==1463385880)),undefined);
 assert.equal(stMarksCathedralPlan([parent],parts.map(b=>b.id===1463385883?{...b,height:8}:b)),undefined);
 assert.equal(stMarksCathedralPlan([{...parent,rings:[parent.rings[0].map(([x,z])=>[x+.3,z])]}],parts),undefined);
 const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='0_-1'),bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const packed=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
 const convert=b=>({id:b.id,sourceType:b.type,height:b.h,minHeight:b.base,heightBasis:b.basis==='levels'?'Derived':b.basis==='tag'?'Sourced':'Estimated',part:b.part,roofShape:b.roof,rings:b.rings});
 assert.ok(cathedralShellMatches(convert(packed.find(b=>b.id===stMarksCathedralId))));
 for(const id of [1463385880,1463385882,1463385883,1463385884])assert.ok(cathedralPartMatches(convert(packed.find(b=>b.id===id))),id);
 assert.ok(!cathedralPartMatches(convert(packed.find(b=>b.id===1463385878))));
 const frozen=JSON.stringify({parent,parts}),m=cathedralGeometry(plan,0);
 assert.equal(JSON.stringify({parent,parts}),frozen);
 assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length>15000&&m.positions.length<100000,m.positions.length);
 assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const ring=parent.rings[0],palette=new Set();let max=-Infinity;
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3);max=Math.max(max,y);
  assert.ok(Number.isFinite(y)&&y>=0&&y<=10);
  if(!inFootprint([x,z],parent.rings)){
   const nearest=Math.min(...ring.map((a,j)=>{
    const b=ring[(j+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
   }));
   assert.ok(nearest<.26,JSON.stringify({x,y,z,nearest}));
  }
  palette.add(m.colors.slice(i,i+3).join(','));
 }
 assert.equal(max,9.85);assert.ok(palette.size>=8);
 const raised=cathedralGeometry(plan,2);
 assert.equal(raised.positions.length,m.positions.length);
 for(let i=0;i<m.positions.length;i++)assert.ok(Math.abs(raised.positions[i]-m.positions[i]-(i%3===1?2:0))<1e-8);
 assert.equal(cathedralGeometry(plan,NaN).positions.length,0);
});

test('cathedral visibility is a render-only change; public MG Road and original collision stay intact',async()=>{
 const id='shanthala-nagar-st-marks-cathedral',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),"St. Mark's Cathedral").some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,161416663);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(620,-493),'loaded');
  assert.ok(city.buildingAt(620,-493,1));assert.ok(city.buildingAt(620,-493,9));assert.equal(city.buildingAt(620,-493,11),undefined);
  assert.ok(city.buildingAt(600,-496,1),'open visual porch must not change original collision');
  const w=JSON.parse(read('public/ride/world.json')),mesh=cathedralGeometry(stMarksCathedralPlan(w.buildings,w.buildingParts),0);
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,,z]=mesh.positions.slice(i,i+3);
   assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'road');
  }
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x<spot.x-25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
