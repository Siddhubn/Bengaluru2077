import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {royalMeenakshiId,royalMeenakshiRing,royalMeenakshiMatches,royalMeenakshiRenderHeight} from '../../src/ride/royal-meenakshi-source.ts';
import {royalMeenakshiFacade} from '../../src/ride/royal-meenakshi-facade.ts';
import {royalMeenakshiWestFacade} from '../../src/ride/royal-meenakshi-west-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='0_8');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===royalMeenakshiId);
const model=raw=>({id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof,name:raw.n});
const b=model(raw);
test('Royal Meenakshi original glazed relief follows only the pinned north-west curved frontage',()=>{
 assert.ok(royalMeenakshiMatches(b));assert.deepEqual(raw.rings,[royalMeenakshiRing]);assert.equal(raw.h,7);assert.equal(royalMeenakshiRenderHeight(b),18.6);
 const frozen=JSON.stringify(b),m=royalMeenakshiFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...m.edges],[4,5,6,7,8,9,10]);assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length/9>700&&m.positions.length/9<4000,m.positions.length/9);
 const r=b.rings[0],pal=new Set();
 function distance(x,z,a,d){const dx=d[0]-a[0],dz=d[1]-a[1],u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz);}
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3);
  const dep=Math.min(...r.slice(4,11).map((a,j)=>distance(x,z,a,r[j+5])));
  assert.ok(Number.isFinite(y)&&y>=0&&y<=20.18+1e-8);
  assert.ok(dep<=2.29,[x,y,z,dep].join(','));
  if(y<3.2)assert.ok(dep<=.025,[x,y,z,dep].join(','));
  if(y>7||y<6.2){const nearTower=distance(x,z,r[10],r[11])<=.96;assert.ok(dep<=.45||(nearTower&&dep<=.96),[x,y,z,dep].join(','));}
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(royalMeenakshiFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:121000806},{...b,part:true},{...b,height:8},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}]){
  assert.equal(royalMeenakshiFacade(variant,0).positions.length,0);assert.equal(royalMeenakshiRenderHeight(variant),undefined);
 }
 assert.equal(royalMeenakshiFacade(b,NaN).positions.length,0);
 console.log('Royal Meenakshi original relief triangles:',m.positions.length/9);
});
test('Royal Meenakshi visual height preserves collision and public northbound Bannerghatta Road',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='hulimavu-royal-meenakshi-mall');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1156863866);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);assert.ok(Math.abs(spot.heading-.1326)<.02,spot.heading);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(120,10638);assert.equal(city.buildingCoverage(120,10638),'loaded');
  assert.ok(city.buildingAt(120,10638,6));assert.equal(city.buildingAt(120,10638,8),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});

test('Royal Meenakshi west wing matches only the mapped straight edge and preserves the curved frontage',()=>{
 const frozen=JSON.stringify(b),curve=royalMeenakshiFacade(b,0),m=royalMeenakshiWestFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...curve.edges],[4,5,6,7,8,9,10]);assert.deepEqual([...m.edges],[11]);assert.deepEqual(royalMeenakshiFacade(b,0),curve);
 assert.equal(m.positions.length,m.colors.length);assert.ok(m.positions.length/9>200&&m.positions.length/9<1300,m.positions.length/9);
 const r=b.rings[0],a=r[11],d=r[0],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set();
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,dep=((x-a[0])*-dz+(z-a[1])*dx)/l;
  assert.ok(Number.isFinite(y)&&y>=0&&y<=18.6+1e-8);
  assert.ok(u>=-1e-7&&u<=l+1e-7,[x,y,z,u].join(','));
  assert.ok(dep>=-1e-7&&dep<=.43,[x,y,z,dep].join(','));
  if(y<3.2)assert.ok(dep<=.025,[x,y,z,dep].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(royalMeenakshiWestFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:121000806},{...b,part:true},{...b,height:8},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}])assert.equal(royalMeenakshiWestFacade(variant,0).positions.length,0);
 assert.equal(royalMeenakshiWestFacade(b,NaN).positions.length,0);
 console.log('Royal Meenakshi west original relief triangles:',m.positions.length/9);
});
test('Royal Meenakshi west wing preserves collision and the separate public northbound approach',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='hulimavu-royal-meenakshi-mall-west');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1156863866);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);assert.ok(Math.abs(spot.heading-.1326)<.02,spot.heading);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(120,10638);assert.equal(city.buildingCoverage(120,10638),'loaded');
  assert.ok(city.buildingAt(120,10638,6));assert.equal(city.buildingAt(120,10638,8),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
