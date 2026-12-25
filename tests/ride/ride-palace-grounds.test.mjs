import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {palaceGroundTile,palaceGroundTiles,palaceShell,bangalorePalaceId} from '../../src/ride/palace-grounds-scenery.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
const raw=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const m=JSON.parse(raw('./data/ride-city/manifest.json'));
const data=JSON.parse(raw('./src/ride/palace-grounds-data.json'));
const owner=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
const cache=new Map();
function cell(id){
 if(!cache.has(id)){
  const t=m.tiles.find(v=>v.id===id);
  const bytes=raw('./data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin');
  cache.set(id,decodeStreetTile(JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))),id,m));
 }
 return cache.get(id);
}
test('Palace exterior preserves mapped shell and limits the detail to one owning tile',()=>{
 assert.equal(bangalorePalaceId,143384387);
 assert.ok(palaceShell(bangalorePalaceId));
 assert.equal(palaceShell(400449960),null);
 const a=palaceGroundTile('-1_-5',()=>0,()=>true);
 assert.equal(a.palace,1);
 assert.ok(a.positions.some((v,i)=>i%3===1&&v>=14&&v<=14.2));
 assert.equal(a.positions.length,a.colors.length);
 assert.ok(a.positions.every(Number.isFinite));
 assert.ok(a.positions.length<100000);
 assert.equal(palaceGroundTile('10_14',()=>0,()=>true).positions.length,0);
});
test('Gate designs preserve openings; runtime clearance excludes blocked gate artwork',()=>{
 const t=palaceGroundTiles['-2_-7'];assert.equal(t.gates.length,2);
 assert.deepEqual(t.gates.map(g=>g.style),['double-arch','beam']);
 const open=palaceGroundTile('-2_-7',()=>0,()=>true);
 const blocked=palaceGroundTile('-2_-7',()=>0,()=>false);
 assert.equal(open.gates,2);
 assert.equal(open.signs.length,4);
 assert.equal(blocked.gates,0);
 assert.equal(blocked.walls,0);
 assert.ok(open.positions.length>0);
 assert.equal(open.positions.length,open.colors.length);
 assert.deepEqual(open.trees,blocked.trees);
 for(const g of t.gates)assert.ok(!cell('-2_-7').index.isDrivable(...g.center));
});
test('Mapped canopy stays in its Owning tile and away from drivable surfaces',()=>{
 let total=0;
 for(const [id,t] of Object.entries(palaceGroundTiles)){
  assert.ok(t.trees.length<=85);
  for(const [x,z,h,c] of t.trees){
   assert.equal(owner(x,z),id);
   assert.ok(h>=5.2&&h<=10.8&&c>=0&&c<5);
   assert.equal(cell(id).index.isDrivable(x,z,-2),false);
   total++;
  }
  const geometry=palaceGroundTile(id,()=>0,()=>true);
  assert.equal(geometry.positions.length,geometry.colors.length);
  assert.ok(geometry.positions.every(Number.isFinite));
 }
 assert.ok(total>600&&total<1000);
 assert.equal(data.sourceSha256,'0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544');
});
test('Palace location search selects actual existing road approaches',()=>{
 const idx=buildRideLocationIndex(cityLandmarks);
 const cases=[['palace grounds','palace-grounds'],['gayatri vihar','palace-grounds-gate4'],['palace cross road','palace-cross'],['bangalore palace','palace-exterior'],['jayamahal','palace-jayamahal']];
 for(const [q,id] of cases){
  assert.equal(findRideLocations(idx,q)[0].id,id);
  const s=cityLandmarks.find(x=>x.id===id), t=cell(owner(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),id);
  assert.ok(t.index.isDrivable(s.x,s.z),id);
 }
});
