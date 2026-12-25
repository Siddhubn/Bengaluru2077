import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {guttahalliTile,guttahalliTiles,guttahalliLandmarks} from '../../src/ride/guttahalli-scenery.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
const raw=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const m=JSON.parse(raw('./data/ride-city/manifest.json'));
const data=JSON.parse(raw('./src/ride/guttahalli-data.json'));
const owner=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
const cache=new Map();
function cell(id){
 if(!cache.has(id)){
  const t=m.tiles.find(v=>v.id===id);
  assert.ok(t,id);
  const bytes=raw('./data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin');
  cache.set(id,decodeStreetTile(JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))),id,m));
 }
 return cache.get(id);
}
const clearance=(c,x,z)=>!c.index.isDrivable(x,z,-.3)&&!c.form.isJunction(x,z);
test('Guttahalli art uses pinned source and mapped park, temple and circle IDs',()=>{
 assert.equal(data.sourceSha256,'0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544');
 assert.deepEqual(guttahalliLandmarks,{circle:1461979689,temple:1340207896});
 const ids=new Set(Object.values(guttahalliTiles).flatMap(t=>t.areas.map(a=>a.id)));
 for(const id of [1164638921,1176949708,402011848,113782048,38858245,1441634659,221353983])assert.ok(ids.has(id),String(id));
 assert.equal(guttahalliTile('99_99',()=>0,()=>true).positions.length,0);
});
test('Park canopies and frontage meshes are bounded, finite and avoid existing roads',()=>{
 let trees=0,frontages=0,art=0;
 for(const [id,t] of Object.entries(guttahalliTiles)){
  assert.ok(t.trees.length<=66);
  assert.ok(t.frontages.length<=38);
  for(const [x,z,h,c] of t.trees){
   assert.equal(owner(x,z),id);
   assert.ok(h>=4.4&&h<=9.1&&c>=0&&c<5);
   assert.equal(cell(id).index.isDrivable(x,z,-1.4),false,id);
   trees++;
  }
  const tile=cell(id),geometry=guttahalliTile(id,()=>0,(x,z)=>clearance(tile,x,z));
  assert.equal(geometry.positions.length,geometry.colors.length);
  assert.ok(geometry.positions.every(Number.isFinite));
  assert.ok(geometry.positions.length<180000,id);
  frontages+=geometry.frontages;art+=geometry.parks;
  assert.equal(guttahalliTile(id,()=>0,()=>false).frontages,0);
  assert.equal(guttahalliTile(id,()=>0,()=>false).railSections,0);
 }
 assert.ok(trees>20,trees);
 assert.ok(frontages>=30,frontages);
 assert.ok(art>=5,art);
});
test('Guttahalli exterior starts use real rideable roads and are searchable',()=>{
 const idx=buildRideLocationIndex(cityLandmarks);
 for(const [q,id] of [['pg halli','guttahalli'],['vinayaka circle','guttahalli-vinayaka'],['dattatreya temple','guttahalli-dattatreya'],['lower palace orchard','guttahalli-orchards'],['vyalikaval','guttahalli-vyalikaval']]){
  assert.equal(findRideLocations(idx,q)[0].id,id);
  const s=cityLandmarks.find(x=>x.id===id),t=cell(owner(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),id);
  assert.ok(t.index.isDrivable(s.x,s.z),id);
 }
});
