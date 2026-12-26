import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {narayanaNethralayaId,narayanaNethralayaRing,narayanaNethralayaMatches,narayanaNethralayaRenderHeight} from '../../src/ride/narayana-nethralaya-source.ts';
import {narayanaNethralayaFacade} from '../../src/ride/narayana-nethralaya-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json')),tile=manifest.tiles.find(t=>t.id==='0_8');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const raw=features.find(b=>b.id===narayanaNethralayaId);
const model=raw=>({id:raw.id,sourceType:raw.type,height:raw.h,minHeight:raw.base,heightBasis:raw.basis==='tag'?'Sourced':raw.basis==='levels'?'Derived':'Estimated',rings:raw.rings,wallMaterial:raw.material,part:raw.part,roofShape:raw.roof,name:raw.n});
const b=model(raw);
test('Narayana Nethralaya public frontage relief matches only its exact named hospital shell',()=>{
 assert.ok(narayanaNethralayaMatches(b));assert.deepEqual(raw.rings,[narayanaNethralayaRing]);assert.equal(raw.h,10);assert.equal(narayanaNethralayaRenderHeight(b),14.45);
 const frozen=JSON.stringify(b),m=narayanaNethralayaFacade(b,0);
 assert.equal(JSON.stringify(b),frozen);assert.deepEqual([...m.edges],[5]);assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length/9>800&&m.positions.length/9<3200,m.positions.length/9);
 const r=b.rings[0],a=r[5],d=r[0],dx=d[0]-a[0],dz=d[1]-a[1],l=Math.hypot(dx,dz),pal=new Set();
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3),u=((x-a[0])*dx+(z-a[1])*dz)/l,dep=((x-a[0])*-dz+(z-a[1])*dx)/l;
  assert.ok(Number.isFinite(y)&&y>=0&&y<=16.45+1e-8);
  assert.ok(u>=-1e-7&&u<=l+1e-7,[x,y,z,u].join(','));
  assert.ok(dep>=-1e-7&&dep<=.28,[x,y,z,dep].join(','));
  if(y<3.2)assert.ok(dep<=.025,[x,y,z,dep].join(','));
  pal.add(m.colors.slice(i,i+3).join(','));
 }
 // Every pair of triangles represents one planar rectangle. Visible
 // areas must partition the elevation, without the hidden overlapping
 // layers that flickered in the hosted oblique street-view screenshot.
 const boxes=[];
 for(let i=0;i<m.positions.length;i+=18){
  const us=[],ys=[];
  for(let j=i;j<i+18;j+=3){const [x,y,z]=m.positions.slice(j,j+3);us.push(((x-a[0])*dx+(z-a[1])*dz)/l);ys.push(y);assert.ok(Math.abs(((x-a[0])*-dz+(z-a[1])*dx)/l)<1e-7);}
  const box=[Math.min(...us),Math.max(...us),Math.min(...ys),Math.max(...ys)];
  assert.ok(box[1]>box[0]&&box[3]>box[2]);
  for(const other of boxes)assert.ok(Math.min(box[1],other[1])-Math.max(box[0],other[0])<1e-7||Math.min(box[3],other[3])-Math.max(box[2],other[2])<1e-7,'projected rectangles overlap');
  boxes.push(box);
 }
 const covered=boxes.reduce((sum,[u,v,y,h])=>sum+Math.max(0,v-u)*Math.max(0,Math.min(14.45,h)-y),0);
 assert.ok(Math.abs(covered-l*14.45)<1e-6,'complete facade wall has gaps');
 assert.ok(pal.size>=7);assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(narayanaNethralayaFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [{...b,id:4440987271},{...b,id:668612930},{...b,part:true},{...b,height:11},{...b,roofShape:'gabled'},{...b,heightBasis:'Sourced'},{...b,sourceType:'relation'},{...b,rings:[r.map(([x,z])=>[x+.25,z])]}]){
  assert.equal(narayanaNethralayaFacade(variant,0).positions.length,0);assert.equal(narayanaNethralayaRenderHeight(variant),undefined);
 }
 assert.equal(narayanaNethralayaFacade(b,NaN).positions.length,0);
 console.log('Narayana Nethralaya original relief triangles:',m.positions.length/9);
});
test('Narayana Nethralaya visual relief preserves collision and public Bannerghatta Road approach',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='hulimavu-narayana-nethralaya');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1156863866);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);assert.ok(Math.abs(spot.heading-.2755)<.02,spot.heading);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(60,10782);assert.equal(city.buildingCoverage(60,10782),'loaded');
  assert.ok(city.buildingAt(60,10782,9));assert.equal(city.buildingAt(60,10782,11),undefined);
  await readySpawn(city,seed);sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&Math.hypot(p.x-spot.x,p.z-spot.z)<25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>=25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
