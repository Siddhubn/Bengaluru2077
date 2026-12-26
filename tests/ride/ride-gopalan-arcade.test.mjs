import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {gopalanArcadeId,gopalanArcadeRing,gopalanArcadeMatches,gopalanArcadeRenderHeight} from '../../src/ride/gopalan-arcade-source.ts';
import {gopalanArcadeFacade} from '../../src/ride/gopalan-arcade-facade.ts';
import {gopalanArcadeEastFacade} from '../../src/ride/gopalan-arcade-east-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='-7_3');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===gopalanArcadeId);
const model=raw=>({id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof});
const b=model(raw);
test('Gopalan Arcade original facade uses only the exact packed Mysore Road outline',()=>{
 assert.ok(gopalanArcadeMatches(b));assert.deepEqual(raw.rings,[gopalanArcadeRing]);assert.equal(raw.h,10);assert.equal(gopalanArcadeRenderHeight(b),15.5);
 const frozen=JSON.stringify(b),m=gopalanArcadeFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...m.edges],[6]);assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length/9>1400&&m.positions.length/9<2900,m.positions.length/9);
 const r=b.rings[0],a=r[6],d=r[7],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set();
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,dep=((x-a[0])*-dz+(z-a[1])*dx)/l;
  assert.ok(Number.isFinite(y)&&y>=0&&y<=18.1+1e-8);
  assert.ok(u>=-1e-7&&u<=l+1e-7,[x,y,z,u].join(','));
  assert.ok(dep>=-1e-7&&dep<=.99,[x,y,z,dep].join(','));
  if(y<3.2)assert.ok(dep<=.025,[x,y,z,dep].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(gopalanArcadeFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:134100146},{...b,part:true},{...b,height:11},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}]){
  assert.equal(gopalanArcadeFacade(variant,0).positions.length,0);assert.equal(gopalanArcadeRenderHeight(variant),undefined);
 }
 assert.equal(gopalanArcadeFacade(b,NaN).positions.length,0);
 console.log('Gopalan Arcade original relief triangles:',m.positions.length/9);
});
test('Gopalan Arcade facade preserves packed collision and the public westbound Mysore Road ride',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='rajarajeshwari-nagar-gopalan-arcade');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1148717632);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-8323,3970);assert.equal(city.buildingCoverage(-8323,3970),'loaded');
  assert.ok(city.buildingAt(-8323,3970,9));assert.equal(city.buildingAt(-8323,3970,11),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.x<spot.x&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});

test('Gopalan Arcade east facade remains on the separate 47m inset edge and leaves north unchanged',()=>{
 const frozen=JSON.stringify(b),north=gopalanArcadeFacade(b,0),m=gopalanArcadeEastFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...north.edges],[6]);assert.deepEqual([...m.edges],[3]);assert.deepEqual(gopalanArcadeFacade(b,0),north);
 assert.equal(m.positions.length,m.colors.length);assert.ok(m.positions.length/9>1000&&m.positions.length/9<2700,m.positions.length/9);
 const r=b.rings[0],a=r[3],d=r[4],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set();
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,dep=((x-a[0])*-dz+(z-a[1])*dx)/l;
  assert.ok(Number.isFinite(y)&&y>=0&&y<=18.1+1e-8);
  assert.ok(u>=-1e-7&&u<=l+1e-7,[x,y,z,u].join(','));
  assert.ok(dep>=-1e-7&&dep<=.99,[x,y,z,dep].join(','));
  if(y<3.2)assert.ok(dep<=.025,[x,y,z,dep].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(gopalanArcadeEastFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:134100146},{...b,part:true},{...b,height:11},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}])assert.equal(gopalanArcadeEastFacade(variant,0).positions.length,0);
 assert.equal(gopalanArcadeEastFacade(b,NaN).positions.length,0);
 console.log('Gopalan Arcade east original relief triangles:',m.positions.length/9);
});
test('Gopalan Arcade east facade preserves packed collision and the public northbound Kenchenahalli Main Road ride',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='rajarajeshwari-nagar-gopalan-arcade-east');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,737176633);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-8323,3970);assert.equal(city.buildingCoverage(-8323,3970),'loaded');
  assert.ok(city.buildingAt(-8323,3970,9));assert.equal(city.buildingAt(-8323,3970,11),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.x>spot.x&&p.z<spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
