import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {fatimaBlockId,fatimaBlockRing,fatimaBlockMatches,fatimaBlockRenderHeight,fatimaBlockFacade,fatimaBlockInspection} from '../../src/ride/fatima-block-facade.ts';
import {resolveLinkedBuilding} from '../../src/ride/deep-link.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='-1_-3');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===fatimaBlockId);
const b={id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part};
function dist(p,a,d){
 const dx=d[0]-a[0],dz=d[1]-a[1],u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
 return Math.hypot(p[0]-a[0]-u*dx,p[1]-a[1]-u*dz);
}
test('Fatima Block model is constrained to the exact packed source and documented exterior',()=>{
 assert.equal(raw.n,'Fatima Block');assert.deepEqual(raw.rings,[fatimaBlockRing]);assert.equal(raw.h,10);assert.equal(raw.basis,'estimated');
 assert.ok(fatimaBlockMatches(b));assert.ok(fatimaBlockMatches(fatimaBlockInspection));
 assert.equal(fatimaBlockRenderHeight(b),15.5);assert.equal(b.height,10);
 const frozen=JSON.stringify(b),m=fatimaBlockFacade(b,0);assert.equal(JSON.stringify(b),frozen);
 assert.equal(m.positions.length,m.colors.length);assert.deepEqual([...m.edges],[8]);
 assert.ok(m.positions.length/9>500&&m.positions.length/9<3000,m.positions.length/9);
 const r=b.rings[0],pal=new Set();for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3);assert.ok(Number.isFinite(y)&&y>=0&&y<=15.5+1e-8);
  const distance=dist([x,z],r[8],r[9]);assert.ok(distance<=1.2,[x,y,z,distance].join(','));
  if(y<3.2)assert.ok(distance<.03,[x,y,z,distance].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>8);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const dx=r[9][0]-r[8][0],dz=r[9][1]-r[8][1];
 for(let i=0;i<m.positions.length;i+=9){
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=m.positions.slice(i,i+9);
  const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  assert.ok(nx*-dz+nz*dx>=-1e-8,'outward-facing facade winding');
 }

 const reverse={...b,rings:[[...r].reverse()]};
 assert.deepEqual(fatimaBlockFacade(reverse,0).positions,m.positions);
 for(const variant of [{...b,part:true},{...b,height:11},{...b,heightBasis:'Sourced'},{...b,id:17279306},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}]){
  assert.equal(fatimaBlockRenderHeight(variant),undefined);assert.equal(fatimaBlockFacade(variant,0).positions.length,0);
 }
 assert.equal(fatimaBlockFacade(b,NaN).positions.length,0);
 const world=JSON.parse(read('public/ride/world.json'));assert.ok(!world.buildings.some(b=>b.id===fatimaBlockId));
 assert.equal(resolveLinkedBuilding(String(fatimaBlockId),[],world.buildings),undefined);
 assert.equal(resolveLinkedBuilding(String(fatimaBlockId),[fatimaBlockId],[fatimaBlockInspection]),fatimaBlockInspection);
 assert.equal(resolveLinkedBuilding('17279306',[fatimaBlockId],[fatimaBlockInspection]),undefined);
 console.log('Fatima Block relief triangles:',m.positions.length/9);
});
test('Fatima Block maintains original 10m collision, and Palace Road public approach remains drivable',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='vasanth-nagar-mount-carmel-pu-college');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,257625428);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-653,-2470);
  assert.equal(city.buildingCoverage(-653,-2470),'loaded');assert.ok(city.buildingAt(-653,-2470,8));assert.equal(city.buildingAt(-653,-2470,12),undefined);
  const m=fatimaBlockFacade(b,0);for(let i=0;i<m.positions.length;i+=3){
   const [x,y,z]=m.positions.slice(i,i+3);
   if(city.citySurfaceAt(x,z,0,.75)?.kind==='road')assert.ok(y>=3.2,[x,y,z].join(','));
  }
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&p.z>spot.z-25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(p.z<=spot.z-25&&p.x>spot.x&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
