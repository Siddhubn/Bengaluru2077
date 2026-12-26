import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {shantinagarBmtcHqId,shantinagarBmtcHqRing,shantinagarBmtcHqMatches} from '../../src/ride/shantinagar-bmtc-hq-source.ts';
import {shantinagarBmtcHqFacade} from '../../src/ride/shantinagar-bmtc-hq-facade.ts';
import {shantinagarBmtcEastFacade,shantinagarBmtcEastSpan} from '../../src/ride/shantinagar-bmtc-hq-east-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='-1_1');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===shantinagarBmtcHqId);
const model=raw=>({id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof});
const b=model(raw);
test('C Block east relief stays on the evidence-backed northern portion of the actual terminal-facing wall',()=>{
 assert.ok(shantinagarBmtcHqMatches(b));assert.deepEqual(raw.rings,[shantinagarBmtcHqRing]);assert.equal(raw.h,21.7);
 const frozen=JSON.stringify(b),north=shantinagarBmtcHqFacade(b,0),m=shantinagarBmtcEastFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual(shantinagarBmtcHqFacade(b,0),north);assert.deepEqual([...north.edges],[2,3]);assert.deepEqual([...m.edges],[1]);
 assert.equal(m.positions.length,m.colors.length);assert.ok(m.positions.length/9>350&&m.positions.length/9<1500,m.positions.length/9);
 const r=b.rings[0],a=r[1],d=r[2],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set();
 assert.ok(l-shantinagarBmtcEastSpan>35);
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,depth=((x-a[0])*-dz+(z-a[1])*dx)/l;
  assert.ok(Number.isFinite(y)&&y>=0&&y<=21.7+1e-8);
  assert.ok(u>=l-shantinagarBmtcEastSpan-1e-7&&u<=l+1e-7,[x,y,z,u].join(','));
  assert.ok(depth>=0&&depth<=.145,[x,y,z,depth].join(','));
  if(y<3.25)assert.ok(depth<=.025,[x,y,z,depth].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 for(let i=0;i<m.positions.length;i+=9){
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=m.positions.slice(i,i+9),nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  assert.ok(nx*-dz+nz*dx>=-1e-8,'outward-facing winding');
 }
 assert.deepEqual(shantinagarBmtcEastFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [...features.filter(b=>[1455412266,393699912,347234063].includes(b.id)).map(model),{...b,part:true},{...b,height:22},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}])assert.equal(shantinagarBmtcEastFacade(variant,0).positions.length,0);
 assert.equal(shantinagarBmtcEastFacade(b,NaN).positions.length,0);
 console.log('C Block east relief triangles:',m.positions.length/9);
});
test('C Block terminal-facing architecture leaves both C collision and B Block public road approach unchanged',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='shanti-nagar-ttmc-b-block');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,638928395);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-262,1884);assert.equal(city.buildingCoverage(-262,1884),'loaded');
  assert.ok(city.buildingAt(-262,1884,20));assert.equal(city.buildingAt(-262,1884,23),undefined);
  await city.primeCollision(-207,1905);assert.ok(city.buildingAt(-207,1905,17));assert.equal(city.buildingAt(-207,1905,20),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.x>spot.x&&p.z>spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
