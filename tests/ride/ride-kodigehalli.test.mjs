import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {kodigehalliTile,kodigehalliTiles} from '../../src/ride/kodigehalli-scenery.ts';
import {cityLandmarks,decodeStreetTile,tileKey} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
const load=path=>readFileSync(new URL(path,repositoryFixtureUrl));
const manifest=JSON.parse(load('./data/ride-city/manifest.json'));
function tile(id){
 const q=manifest.tiles.find(t=>t.id===id);
 const bin=load('./data/ride-city/streets-'+String(q.shard).padStart(2,'0')+'.bin');
 return decodeStreetTile(JSON.parse(gunzipSync(bin.subarray(q.offset,q.offset+q.bytes))),id,manifest);
}
const keys=['-1_-16','-1_-17','-4_-17','-4_-18'];
test('only the four owning districts have Kodigehalli detail, and its render batches are bounded',()=>{
 assert.deepEqual(Object.keys(kodigehalliTiles).sort(),keys);
 const empty=kodigehalliTile('-2_-18',()=>0,()=>true,()=>true);
 assert.equal(empty.positions.length,0);
 for(const id of keys){
  const o=kodigehalliTile(id,()=>0,()=>true,()=>true);
  assert.equal(o.positions.length,o.colors.length);
  assert.ok(o.positions.every(Number.isFinite));
  assert.ok(o.positions.length<26_000);
  for(const [x,z] of o.trees)assert.equal(tileKey(x,z,600),id);
 }
});
test('rail platforms are clipped to mapped source ways, with trilingual boards outside traffic',()=>{
 const rows=keys.flatMap(id=>kodigehalliTiles[id].platforms);
 assert.deepEqual([...new Set(rows.map(r=>r.id))].sort(),[674699436,674699437]);
 const t=tile('-4_-17');
 const render=kodigehalliTile(t.id,()=>0,(x,z)=>!t.index.isDrivable(x,z,-.3),()=>false);
 assert.equal(render.signs.length,4);
 for(const b of render.signs){
  assert.equal(b.name,'KODIGEHALLI');
  assert.ok(b.hi&&b.kn&&b.center[1]>2.0);
  assert.ok(!t.index.isDrivable(b.center[0],b.center[2]));
 }
 assert.equal(kodigehalliTile(t.id,()=>0,()=>false,()=>false).signs.length,0);
});
test('gate crossing paint follows mapped pavement and raised refuge avoids vehicle lanes',()=>{
 const t=tile('-1_-16'),data=kodigehalliTiles[t.id];
 assert.ok(data.islands.length>=2);
 assert.deepEqual(data.crossings.map(c=>c.road),[1233786389,556976550]);
 for(const island of data.islands){
  assert.equal(island.id,1273000956);
  for(const [x,z] of island.rings[0])assert.ok(!t.index.isDrivable(x,z,-.3));
 }
 for(const c of data.crossings){
  assert.equal(c.id,11449185283);
  assert.ok(t.index.isDrivable(...c.center));
  assert.ok(data.islands.every(a=>!inFootprint(c.center,a.rings)));
 }
 const mark=kodigehalliTile(t.id,()=>0,(x,z)=>!t.index.isDrivable(x,z,-.3),(x,z)=>t.index.isDrivable(x,z));
 assert.equal(mark.crossings,2);
 assert.equal(kodigehalliTile(t.id,()=>0,()=>true,()=>false).crossings,0);
});
test('search opens separate mapped road starts for locality, airport junction, rail halt and underpass',()=>{
 const index=buildRideLocationIndex(cityLandmarks);
 for(const [query,id] of [['Kodigehalli','kodigehalli'],['Kodigehalli Gate','kodigehalli-gate'],
   ['KDGH','kodigehalli-halt'],['Thindlu road underpass','kodigehalli-underpass']]){
  assert.equal(findRideLocations(index,query)[0].id,id);
  const s=cityLandmarks.find(a=>a.id===id);
  const t=tile(tileKey(s.x,s.z,600));
  assert.equal(t.index.nearestRoad(s.x,s.z).road.id,s.wayId);
  assert.ok(t.index.isDrivable(s.x,s.z));
 }
});
