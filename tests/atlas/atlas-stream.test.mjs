import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {buildGeometry} from '../../atlas/geometry-worker.js';
import {loadTileData} from '../../atlas/tile-data.js';
const json=name=>JSON.parse(readFileSync(new URL(name,new URL('./atlas/',repositoryFixtureUrl))));
const geometry=name=>JSON.parse(gunzipSync(readFileSync(new URL(name,new URL('./atlas/',repositoryFixtureUrl)))));
test('small startup index retains identical tiles, featured places and metro places',()=>{
  const full=json('./atlas-data.json'), start=json('./atlas-layout.json');
  assert.equal(start.version,full.version);
  assert.deepEqual(start.tiles,full.tiles);
  assert.deepEqual(start.places,full.places.filter(p=>p.featured||p.category==='metro'));
  assert.ok(JSON.stringify(start).length*25<JSON.stringify(full).length);
});
test('indexed detail preserves all triangles, with a lighter far representation and shared vertex data',()=>{
  const source=geometry('./tile-central.json.gz');
  const wayTags=geometry('./osm-way-tags.json.gz').ways;
  const original=buildGeometry(source,wayTags);
  const fast=buildGeometry(source,wayTags,{indexed:true,far:true});
  assert.deepEqual(fast.counts,original.counts);
  assert.deepEqual(fast.features,original.features);
  for(const [name,old] of Object.entries(original.geom)){
    const near=fast.geom[name];
    assert.equal(near.i?.length??near.p.length/3,old.p.length/3);
    assert.equal(near.i?.length??near.a.length/4,old.a.length/4);
    for(let j=0;j<(near.i?.length??old.p.length/3);j+=53){
      const k=near.i?.[j]??j;
      assert.deepEqual(Array.from(near.p.subarray(k*3,k*3+3)),Array.from(old.p.subarray(j*3,j*3+3)));
      assert.deepEqual(Array.from(near.a.subarray(k*4,k*4+4)),Array.from(old.a.subarray(j*4,j*4+4)));
    }
  }
  const far=fast.geomFar.buildings;
  assert.equal(far.p,fast.geom.buildings.p);
  assert.equal(far.a,fast.geom.buildings.a);
  assert.ok(far.i.length<fast.geom.buildings.i.length*.3);
  assert.ok(fast.transfer.reduce((x,b)=>x+b.byteLength,0)<original.transfer.reduce((x,b)=>x+b.byteLength,0)*.73);
});
test('streaming reader handles gzip and correctly reports an aborted request',async()=>{
  const a=readFileSync(new URL('./atlas/tile-central.json.gz',repositoryFixtureUrl));
  const url='data:application/gzip;base64,'+a.toString('base64');
  const result=await loadTileData({url},'test','http://localhost',new AbortController().signal);
  assert.equal(result.cached,false);
  assert.equal(result.bytes,a.length);
  assert.equal(result.payload.elements.length,8594);
  await assert.rejects(loadTileData({url},'test','http://localhost',AbortSignal.abort()),{name:'AbortError'});
});
