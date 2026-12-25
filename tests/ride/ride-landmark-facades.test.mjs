import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tsImport} from 'tsx/esm/api';

const {buildLandmarkFacade,hasLandmarkFacade,landmarkFronts,landmarkMaterial,openAssemblyPortico}=await tsImport('./src/ride/landmark-facades.ts',repositoryFixtureUrl);
const world=JSON.parse(readFileSync(new URL('./public/ride/world.json',repositoryFixtureUrl)));
const polygon=id=>world.buildings.find(b=>b.id===id).rings[0].slice(0,-1);
test('curated façade batches have valid mapped anchors and one draw mesh per landmark',()=>{
 for(const id of [5284317,446900]){
  const b=world.buildings.find(b=>b.id===id),ring=polygon(id);
  const [x,z]=ring.reduce((a,b)=>a.map((n,i)=>n+b[i]/ring.length),[0,0]);
  const group=buildLandmarkFacade(id,ring,x,2,z,b.height);
  assert.deepEqual(group.position.toArray(),[x,2,z]);
  assert.equal(group.children.length,1);
  const mesh=group.children[0],g=mesh.geometry;
  const p=g.getAttribute('position');
  assert.ok(p.count>3600&&p.count<64000,p.count);
  assert.equal(g.getAttribute('color').count,p.count);
  assert.ok(p.array.every(Number.isFinite));
  g.computeBoundingBox();
  assert.ok(g.boundingBox.min.y>=0);
  assert.ok(g.boundingBox.max.y<= (id===5284317?47.3:b.height));
  g.dispose();mesh.material.dispose();
 }
});
test('the assembly portico opens only on the rendered outline, facing the court across the avenue',()=>{
 const ring=polygon(5284317),copy=structuredClone(ring);
 const r=openAssemblyPortico(ring),s=Math.sin(landmarkFronts[5284317].yaw),c=Math.cos(landmarkFronts[5284317].yaw);
 const height=([x,z])=>s*(x+422)+c*(z+902);
 assert.deepEqual(ring,copy);
 assert.ok(r.length>=60&&r.length<ring.length);
 assert.equal(r.filter(p=>Math.abs(height(p)-51.5)<.001).length,2);
 assert.ok(r.every(p=>height(p)<51.501));
 for(const pt of ring.filter(p=>height(p)<51.5))assert.ok(r.includes(pt));
 assert.ok(Math.cos(landmarkFronts[5284317].yaw-landmarkFronts[446900].yaw)<-.99);
 assert.ok(!hasLandmarkFacade(3366845));
 assert.equal(landmarkMaterial(1,446900).roof,landmarkMaterial(446900).roof);
});
