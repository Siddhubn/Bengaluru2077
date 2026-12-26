import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {shantinagarTtmcId,shantinagarTtmcRing,shantinagarTtmcMatches,shantinagarTtmcInspection} from '../../src/ride/shantinagar-ttmc-source.ts';
import {shantinagarTtmcFacade} from '../../src/ride/shantinagar-ttmc-facade.ts';
import {resolveLinkedBuilding} from '../../src/ride/deep-link.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='-1_1');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===shantinagarTtmcId);
const model=raw=>({id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof});
const b=model(raw);
function closest(p,a,d){
 const dx=d[0]-a[0],dz=d[1]-a[1],u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
 return [a[0]+u*dx,a[1]+u*dz];
}
function distance(p,q){return Math.hypot(p[0]-q[0],p[1]-q[1]);}
test('Shantinagara B Block relief matches the exact six-level source, not other terminal blocks or stops',()=>{
 assert.equal(raw.n,'Shantinagara Bus Station');assert.deepEqual(raw.rings,[shantinagarTtmcRing]);assert.equal(raw.h,18.6);assert.equal(raw.basis,'levels');
 assert.ok(shantinagarTtmcMatches(b));assert.ok(shantinagarTtmcMatches(shantinagarTtmcInspection));
 const frozen=JSON.stringify(b),m=shantinagarTtmcFacade(b,0);assert.equal(JSON.stringify(b),frozen);
 assert.equal(m.positions.length,m.colors.length);assert.deepEqual([...m.edges],[14,15,16,17,18]);
 assert.ok(m.positions.length/9>500&&m.positions.length/9<1800,m.positions.length/9);
 const r=b.rings[0],pal=new Set();for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),p=[x,z];
  assert.ok(Number.isFinite(y)&&y>=0&&y<=18.6+1e-8);
  const d=Math.min(...[...m.edges].map(j=>distance(p,closest(p,r[j],r[j+1]))));
  assert.ok(d<.14,[x,y,z,d].join(','));
  if(y<3.25)assert.ok(d<.025,[x,y,z,d].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(pal.size>=8);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 for(let i=0;i<m.positions.length;i+=9){
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=m.positions.slice(i,i+9),p=[(ax+bx+cx)/3,(az+bz+cz)/3];
  const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  const a=[...m.edges].map(j=>closest(p,r[j],r[j+1])).sort((a,b)=>distance(a,p)-distance(b,p))[0];
  assert.ok(nx*(p[0]-a[0])+nz*(p[1]-a[1])>=-1e-8,'outward-facing facade winding');
 }
 assert.deepEqual(shantinagarTtmcFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [...features.filter(b=>[1455412267,393699912,347234063].includes(b.id)).map(model),{...b,part:true},{...b,height:19},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}])assert.equal(shantinagarTtmcFacade(variant,0).positions.length,0);
 assert.equal(shantinagarTtmcFacade(b,NaN).positions.length,0);
 const world=JSON.parse(read('public/ride/world.json'));assert.ok(!world.buildings.some(b=>b.id===shantinagarTtmcId));
 assert.equal(resolveLinkedBuilding(String(shantinagarTtmcId),[],world.buildings),undefined);
 assert.equal(resolveLinkedBuilding(String(shantinagarTtmcId),[shantinagarTtmcId],[shantinagarTtmcInspection]),shantinagarTtmcInspection);
 assert.equal(resolveLinkedBuilding('1455412267',[shantinagarTtmcId],[shantinagarTtmcInspection]),undefined);
 // Existing stop labels remain from the real pinned BMTC data, not this facade.
 const stops=JSON.parse(read('public/ride/bmtc.json'));
 assert.ok(JSON.stringify(stops).includes('Shanthinagara Bus Stop KH Road'));
 console.log('Shantinagara B Block relief triangles:',m.positions.length/9);
});
test('Shantinagara TTMC physical heights and original public BTS Main Road approach remain unchanged',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='shanti-nagar-ttmc-b-block');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,638928395);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(-207,1905);
  assert.equal(city.buildingCoverage(-207,1905),'loaded');assert.ok(city.buildingAt(-207,1905,17));assert.equal(city.buildingAt(-207,1905,20),undefined);
  const m=shantinagarTtmcFacade(b,0);for(let i=0;i<m.positions.length;i+=3){
   const [x,y,z]=m.positions.slice(i,i+3);
   if(city.citySurfaceAt(x,z,0,.75)?.kind==='road'&&y>=3.25)assert.ok(y<=18.6);
   // Any low source-plane color remains within 2.5cm of the actual solid.
   if(y<3.25)assert.ok(Math.min(...[...m.edges].map(j=>distance([x,z],closest([x,z],b.rings[0][j],b.rings[0][j+1]))))<.025);
  }
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.x>spot.x&&p.z>spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
