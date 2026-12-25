import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const data=JSON.parse(fs.readFileSync(new URL('./public/ride/open-water.json',repositoryFixtureUrl),'utf8'));
const city=JSON.parse(fs.readFileSync(new URL('./src/ride/city-boundary.json',repositoryFixtureUrl),'utf8'));
test('open water comes from the pinned OSM city snapshot',()=>{
 assert.equal(data.version,1);
 assert.equal(data.source.sha256,city.sourceSha256);
 assert.equal(data.source.boundaryRelation,city.relation);
 assert.equal(data.source.boundaryVersion,city.version);
 assert.equal(data.source.license,'ODbL-1.0');
 assert.deepEqual(data.origin,[12.9716,77.5946]);
});
test('mapped lakes retain their actual relation IDs and inner rings are represented',()=>{
 const ids=new Set(data.polygons.map(v=>v.id));
 for(const id of ['r1857615','r19751547']) assert.ok(ids.has(id),id);
 assert.ok(data.polygons.some(v=>v.rings.length>1));
 assert.ok(data.polygons.length>=100);
 const b=city.bounds;
 for(const {id,bbox,rings} of data.polygons){
  assert.match(id,/^[wr][1-9][0-9]*$/);
  assert.ok(bbox[0]<bbox[2] && bbox[1]<bbox[3]);
  assert.ok(!b || bbox.every((v,i)=>Math.abs(v-b[i])<.1 || (i<2 ? v>b[i]:v<b[i])));
  for(const r of rings){
   assert.ok(r.length>=4);
   assert.deepEqual(r[0],r.at(-1));
   assert.ok(r.every(([x,z])=>Number.isFinite(x)&&Number.isFinite(z)&&x>=bbox[0]-.001&&x<=bbox[2]+.001&&z>=bbox[1]-.001&&z<=bbox[3]+.001));
  }
 }
});
