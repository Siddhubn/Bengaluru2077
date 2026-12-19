import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {decodeStreetTile, tileBox, boxDistance, cityLandmarks} from './src/ride/city-stream.ts';
import {signalPhase,lanesFor,motorOffset} from './src/ride/street-life.ts';
const m=JSON.parse(readFileSync('data/ride-city/manifest.json','utf8'));
const buildings=JSON.parse(readFileSync('data/city-buildings/manifest.json','utf8'));
const shards=new Map(), index=new Map(m.tiles.map(t=>[t.id,t]));
const read=t=>{
 if(!shards.has(t.shard))shards.set(t.shard,readFileSync('data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin'));
 const data=shards.get(t.shard).subarray(t.offset,t.offset+t.bytes);
 return {data,json:()=>JSON.parse(gunzipSync(data).toString())};
};
test('every city street tile is decodable, bounded, and uses the building snapshot boundary',()=>{
 assert.equal(index.size,2099);assert.equal(m.boundaryVersion,buildings.boundaryVersion);assert.deepEqual(m.origin,buildings.origin);
 assert.deepEqual(m.bounds,buildings.bounds);assert.equal(m.sourceSha256,buildings.sourceSha256);
 const counts={roads:0,walk:0,signals:0,structures:0};
 for(const tile of m.tiles){
  const {data,json}=read(tile),raw=json();
  assert.equal(data.length,tile.bytes);assert.equal(gunzipSync(data).length,tile.expandedBytes);assert.ok(tile.expandedBytes<900000);
  assert.equal(createHash('sha256').update(data).digest('hex'),tile.sha256);
  assert.equal(raw.id,tile.id);assert.equal(raw.version,m.version);
  for(const k of Object.keys(counts))counts[k]+=raw[k].length;
  for(const r of raw.roads){
   assert.equal(r[10],0);assert.ok(r[2]>=1.5&&r[2]<=35);assert.equal(r[13].length,r[14].length);
   const b=tileBox(tile.id,m.tileSize);
   for(let i=1;i<r[13].length;i++){
    const [x,z]=r[13][i-1],[u,v]=r[13][i];
    assert.ok(Math.hypot(x-u,z-v)<=74.03);
    assert.ok(boxDistance((x+u)/2,(z+v)/2,b)<.02);
   }
  }
 }
 assert.equal(counts.roads,m.stats.roadsRuns);assert.equal(counts.walk,m.stats.walkRuns);
 assert.equal(counts.signals,m.stats.signals);assert.equal(counts.structures,m.stats.structuresRuns);
});
test('all neighborhood starts can snap to a mapped city road',()=>{
 for(const spot of cityLandmarks){
  const tiles=m.tiles.filter(t=>boxDistance(spot.x,spot.z,tileBox(t.id,m.tileSize))<210);
  const hits=tiles.flatMap(t=>{
   const d=decodeStreetTile(read(t).json(),t.id,m),r=d.index.nearestRoad(spot.x,spot.z,160);
   return r&&d.index.isDrivable(r.x,r.z)?[r]:[];
  });
  assert.ok(hits.length,spot.name);
 }
});
test('traffic uses left side of its own travel direction and respects one-way flags',()=>{
 const r={id:5,kind:'primary',points:[[0,90],[0,0]],width:9,oneway:0,sidewalk:'left',nodeIds:[778,779]};
 assert.equal(lanesFor(r).length,2);assert.equal(lanesFor(r)[0].dz,-1);
 assert.ok(lanesFor(r)[0].dz*motorOffset(r)<0);
 assert.equal(lanesFor({...r,oneway:-1})[0].dz,1);assert.equal(lanesFor({...r,oneway:1}).length,1);
 assert.equal(lanesFor(r,true).length,2);
 assert.equal(signalPhase(3,43),'green');assert.equal(signalPhase(20,43),'amber');assert.equal(signalPhase(25,43),'red');
});
