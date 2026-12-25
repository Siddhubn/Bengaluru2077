import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {sahaShell,sahakaranagarTemple,sahakaranagarTile,sahakaranagarTiles} from '../../src/ride/sahakaranagar-scenery.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const m=JSON.parse(read('./data/ride-city/manifest.json'));
const windowIds=['-2_-17','-2_-18','-3_-17','-3_-18'];
const key=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
function tile(id){
 const q=m.tiles.find(t=>t.id===id);
 const p=read('./data/ride-city/streets-'+String(q.shard).padStart(2,'0')+'.bin');
 return decodeStreetTile(JSON.parse(gunzipSync(p.subarray(q.offset,q.offset+q.bytes))),id,m);
}
test('Sahakaranagar artwork only affects four owning districts and the actual temple building',()=>{
 assert.deepEqual(Object.keys(sahakaranagarTiles).sort(),windowIds.slice().sort());
 assert.equal(sahakaranagarTemple,1278156592);
 assert.equal(sahaShell(781846361),null); // compound is not a building
 assert.equal(sahaShell(148852231),null);
 assert.ok(sahaShell(sahakaranagarTemple));
 const ex=sahakaranagarTile('-2_-18',()=>0,()=>true);
 assert.equal(ex.temple,1);
 assert.equal(ex.signs[0].name,'BALAMURI SIDDHI VINAYAKA');
 assert.ok(ex.positions.some((v,i)=>i%3===1&&v>11&&v<12.1));
 assert.deepEqual(sahakaranagarTile('-1_-15',()=>0,()=>true).positions,[]);
});
test('park meshes and bounded canopy retain real areas without encroaching on streets',()=>{
 const context=windowIds.map(tile);
 const src=Object.values(sahakaranagarTiles);
 const areaIds=new Set(src.flatMap(t=>t.areas.map(a=>a.id)));
 for(const a of [249189384,310909648,552430276,594570786,1288366074,200864657,689305698])assert.ok(areaIds.has(a),String(a));
 for(const [id,t] of Object.entries(sahakaranagarTiles)){
  const a=sahakaranagarTile(id,(x,z)=>.02,()=>true);
  assert.equal(a.positions.length,a.colors.length);
  assert.ok(a.positions.length>0&&a.positions.length<43000);
  assert.ok(a.positions.every(Number.isFinite));
  assert.ok(t.trees.length>0&&t.trees.length<=150);
  for(const [x,z,h,c] of t.trees){
   assert.equal(key(x,z),id);
   assert.ok(h>=3.8&&h<=8.1&&c>=0&&c<5);
   assert.ok(t.areas.some(zone=>zone.surface==='lawn'&&inFootprint([x,z],zone.rings)));
   assert.equal(t.areas.some(zone=>zone.surface!=='lawn'&&inFootprint([x,z],zone.rings)),false);
   assert.ok(context.every(q=>!q.index.isDrivable(x,z,-2)));
  }
 }
});
test('playground fixtures are omitted if clearance checks fail',()=>{
 const open=sahakaranagarTile('-2_-17',()=>0,()=>true),blocked=sahakaranagarTile('-2_-17',()=>0,()=>false);
 assert.equal(open.playgrounds,blocked.playgrounds);
 assert.ok(open.positions.length>blocked.positions.length);
 assert.deepEqual(open.trees,blocked.trees);
});
test('Sahakaranagar aliases find each new start on an existing public ride road',()=>{
 const index=buildRideLocationIndex(cityLandmarks);
 const cases=[['sahakara nagar','sahakaranagar'],['sahakarnagar walking park','sahakaranagar-main-park'],['cqal layout park','sahakaranagar-cqal']];
 for(const [query,id] of cases){
  assert.equal(findRideLocations(index,query)[0].id,id);
  const s=cityLandmarks.find(x=>x.id===id), t=tile(key(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),id);
  assert.ok(t.index.isDrivable(s.x,s.z),id);
 }
});
