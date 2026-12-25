import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {GET} from '../../src/app/api/buildings/route.ts';

const dir=new URL('./data/city-buildings/',repositoryFixtureUrl);
const m=JSON.parse(fs.readFileSync(new URL('manifest.json',dir)));
const bin=n=>new URL('footprints-'+String(n).padStart(2,'0')+'.bin',dir);

test('every city tile decodes, matches its batch digest and reconciles to the city totals',()=>{
 assert.equal(m.boundaryId,7902476);assert.equal(m.boundaryVersion,42);
 assert.equal(m.license,'ODbL-1.0');assert.ok(m.areaKm2>700&&m.areaKm2<750);
 const ids=new Set(),last=new Map(),shards=new Map();let sum=0,parts=0,courtyards=0,tagged=0,relations=0,inferred=0;
 for(const t of m.tiles){
  assert.ok(!ids.has(t.id));ids.add(t.id);
  assert.equal(t.offset,last.get(t.shard)??0);
  if(!shards.has(t.shard))shards.set(t.shard,fs.readFileSync(bin(t.shard)));
  const data=shards.get(t.shard);
  assert.ok(t.offset+t.bytes<=data.length);
  last.set(t.shard,t.offset+t.bytes);
  const plain=gunzipSync(data.subarray(t.offset,t.offset+t.bytes));
  assert.equal(plain.length,t.expandedBytes);assert.equal(createHash('sha256').update(plain).digest('hex'),t.sha256);
  const batch=JSON.parse(plain);assert.equal(batch.id,t.id);assert.equal(batch.buildings.length,t.count);
  let n=0;
  for(const b of batch.buildings){
   assert.ok(Number.isSafeInteger(b.id)&&b.id>0);
   assert.ok(b.type==='way'||b.type==='relation');
   assert.ok(b.h>0&&b.h<=350&&(b.base??0)<b.h);
   assert.ok(['tag','levels','estimated'].includes(b.basis));
   assert.ok(b.rings.every(r=>r.length>=3&&r.every(([x,z])=>x>=m.bounds[0]-.2&&z>=m.bounds[1]-.2&&x<=m.bounds[2]+.2&&z<=m.bounds[3]+.2)));
   n+=b.part?1:0;
   courtyards+=b.rings.length>1?1:0;tagged+=b.basis==='tag'?1:0;inferred+=b.basis==='levels'?1:0;relations+=b.type==='relation'?1:0;
  }
  assert.equal(n,t.parts);parts+=n;sum+=t.count;
 }
 for(const [shard,bytes] of last)assert.equal(bytes,shards.get(shard).length);
 assert.deepEqual({tiles:ids.size,sum,parts,relations,courtyards,tagged,inferred},{tiles:547,sum:742895,parts:404,relations:1141,courtyards:694,tagged:689,inferred:12610});
 assert.equal(sum,m.count);assert.equal(parts,m.buildingParts);assert.equal(sum-parts,m.outlineCount);
 const need=[[12.977,77.572],[12.949,77.587],[12.978,77.640],[13.100,77.595],[12.970,77.750]];
 for(const [lat,lon] of need){
  const x=(lon-m.origin[1])*111195*Math.cos(m.origin[0]*Math.PI/180),z=(m.origin[0]-lat)*111195;
  assert.ok(ids.has(Math.floor(x/m.tileSize)+'_'+Math.floor(z/m.tileSize)),'Missing landmark area '+lat+','+lon);
 }
});
test('manifest and tile API return bounded indexed data, validate requests and support cache revalidation',async()=>{
 const api='http://local/api/buildings';
 const meta=await GET(new Request(api));
 assert.equal(meta.status,200);
 const j=await meta.json();assert.equal(j.count,m.count);
 assert.equal(j.tiles.length,m.tiles.length);assert.equal(j.tiles[0].shard,undefined);
 const t=j.tiles.find(t=>t.id==='0_0');assert.ok(t?.count>0);
 const response=await GET(new Request(api+'?tile=0_0'));
 assert.equal(response.status,200);
 const b=await response.json();assert.equal(b.id,'0_0');assert.equal(b.buildings.length,t.count);
 assert.equal((await GET(new Request(api+'?tile=0_0',{headers:{'If-None-Match':response.headers.get('etag')}}))).status,304);
 assert.equal((await GET(new Request(api+'?tile=1234_1234'))).status,404);
 assert.equal((await GET(new Request(api+'?tile=..%2fsecret'))).status,400);
});
