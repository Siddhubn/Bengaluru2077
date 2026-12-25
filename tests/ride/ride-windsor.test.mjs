import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {windsorScenery,windsorDetailTile,windsorTrees,windsorShell,windsorHotelId,windsorBridgeId,windsorBridgeOutlineId,windsorLionId} from '../../src/ride/windsor-scenery.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const manifest=JSON.parse(read('./data/ride-city/manifest.json'));
const source=JSON.parse(read('./src/ride/windsor-data.json'));
const owner=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
const cache=new Map();
function tile(id){
 if(!cache.has(id)){
  const t=manifest.tiles.find(v=>v.id===id);assert.ok(t);
  const bytes=read('./data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin');
  cache.set(id,decodeStreetTile(JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))),id,manifest));
 }
 return cache.get(id);
}
const clear=(t,x,z)=>!t.index.isDrivable(x,z,-.45)&&!t.form.isJunction(x,z);
test('Windsor source geometry follows the pinned mapped hotel and independent bridge; raw packed source remains immutable',()=>{
 assert.equal(source.sourceSha256,'0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544');
 assert.equal(windsorHotelId,192032070);assert.equal(windsorBridgeId,188340332);assert.equal(windsorBridgeOutlineId,1306479995);assert.equal(windsorLionId,11391167242);
 const t=tile(windsorDetailTile),bridge=t.structures.find(f=>f.id===windsorBridgeId);
 assert.equal(bridge.name,'ITC Windsor Bridge');assert.equal(bridge.height,5.6);
 assert.equal(bridge.profile,undefined);
 assert.deepEqual([bridge.points[0],bridge.points.at(-1)],source.bridge.line);
 assert.ok(windsorShell(windsorHotelId));assert.equal(windsorShell(353992450),null);
 const art=windsorScenery(windsorDetailTile,()=>0,(x,z)=>clear(t,x,z));
 assert.equal(art.hotel,1);assert.equal(art.bridge,1);assert.equal(art.lion,1);assert.equal(art.signs.length,2);
 assert.equal(art.positions.length,art.colors.length);
 assert.ok(art.positions.every(Number.isFinite));assert.ok(art.positions.length>10000&&art.positions.length<200000);
 assert.equal(windsorScenery(windsorDetailTile,()=>0,()=>false).abutments,0);
 assert.equal(windsorScenery(windsorDetailTile,()=>0,()=>false).lion,0);
 assert.equal(windsorScenery('99_99',()=>0,()=>true).positions.length,0);
});
test('Windsor landscaping is bounded, avoids mapped roads and preserves other neighborhoods',()=>{
 let count=0;
 for(const [id,trees] of Object.entries(windsorTrees)){
  assert.ok(trees.length<=65);
  for(const [x,z,h,kind] of trees){
   assert.equal(owner(x,z),id);assert.ok(h>=5&&h<=10.2&&kind>=0&&kind<5);
   assert.equal(tile(id).index.isDrivable(x,z,-1.4),false,id);
   count++;
  }
 }
 assert.ok(count>60);
});
test('Windsor named approaches are searchable and on existing mapped road lanes',()=>{
 const idx=buildRideLocationIndex(cityLandmarks);
 for(const [q,id] of [['itc windsor brg','windsor-bridge'],['windsor manor underpass','windsor-underpass'],['windsor manor hotel','windsor-hotel'],['make in india circle','windsor-kumara-krupa']]){
  assert.equal(findRideLocations(idx,q)[0].id,id);
  const s=cityLandmarks.find(x=>x.id===id),t=tile(owner(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),id);assert.ok(t.index.isDrivable(s.x,s.z),id);
  assert.ok(t.index.nearestRoad(s.x,s.z)?.road.id===s.wayId,id);
 }
});
