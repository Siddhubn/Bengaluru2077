import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {parsecJayanagarId,parsecJayanagarRing,parsecJayanagarMatches} from '../../src/ride/parsec-jayanagar-source.ts';
import {parsecJayanagarFacade} from '../../src/ride/parsec-jayanagar-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='-2_4');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===parsecJayanagarId);
const b={id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof,name:raw.n};
test('PARSEC facade matches only the actual packed building containing the documented museum POI',()=>{
 assert.ok(parsecJayanagarMatches(b));assert.deepEqual(raw.rings,[parsecJayanagarRing]);assert.equal(raw.h,7);
 const frozen=JSON.stringify(b),m=parsecJayanagarFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...m.edges],[0]);assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length/9>100&&m.positions.length/9<1200,m.positions.length/9);
 const r=b.rings[0],a=r[0],d=r[1],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set(),boxes=[];
 for(let i=0;i<m.positions.length;i+=18){
  const us=[],ys=[];
  for(let j=i;j<i+18;j+=3){const [x,y,z]=m.positions.slice(j,j+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,dep=((x-a[0])*-dz+(z-a[1])*dx)/l;
   assert.ok(Number.isFinite(y)&&y>=0&&y<=7+1e-8);assert.ok(u>=-1e-7&&u<=l+1e-7);assert.ok(Math.abs(dep)<1e-7);
   us.push(u);ys.push(y);pal.add(m.colors.slice(j,j+3).join(','));}
  const box=[Math.min(...us),Math.max(...us),Math.min(...ys),Math.max(...ys)];assert.ok(box[1]>box[0]&&box[3]>box[2]);
  for(const other of boxes)assert.ok(Math.min(box[1],other[1])-Math.max(box[0],other[0])<1e-7||Math.min(box[3],other[3])-Math.max(box[2],other[2])<1e-7,'projected rectangles overlap');
  boxes.push(box);
 }
 const covered=boxes.reduce((sum,[u,v,y,h])=>sum+(v-u)*(h-y),0);assert.ok(Math.abs(covered-l*7)<1e-6,'full wall must be covered exactly once');
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(parsecJayanagarFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:11680849403},{...b,id:347489073},{...b,part:true},{...b,height:8},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}])assert.equal(parsecJayanagarFacade(variant,0).positions.length,0);
 assert.equal(parsecJayanagarFacade(b,NaN).positions.length,0);
 console.log('PARSEC original facade triangles:',m.positions.length/9);
});
test('PARSEC facade preserves the 7m collision shell and public 32nd Cross Road ride',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='jayanagar-7th-block-parsec');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,27554023);assert.equal(match.road.oneway,0);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);assert.ok(Math.abs(spot.heading+1.55257)<.02,spot.heading);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-1666.42,4911.73);assert.equal(city.buildingCoverage(-1666.42,4911.73),'loaded');
  assert.ok(city.buildingAt(-1666.42,4911.73,6));assert.equal(city.buildingAt(-1666.42,4911.73,8),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.x<spot.x&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
