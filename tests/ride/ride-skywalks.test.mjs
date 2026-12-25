import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {citySkywalks,createSkywalkScenery} from '../../src/ride/skywalks.ts';
import {insideCityLimit} from '../../src/ride/city-limit.ts';
import catalog from '../../src/ride/skywalks.json' with {type:'json'};
const span=id=>citySkywalks.find(x=>x.id===id);

test('skywalk dataset is source-linked and uses unique city-only spans',()=>{
 assert.equal(catalog.boundaryId,7902476);
 assert.equal(catalog.license,'ODbL 1.0');
 assert.equal(citySkywalks.length,169);
 assert.equal(new Set(citySkywalks.map(x=>x.id)).size,citySkywalks.length);
 for(const b of citySkywalks){
  assert.ok(b.crossings.length>0);
  assert.ok(b.deck>=5.65 && b.deck<=6.2);
  for(const [x,z] of b.points)assert.ok(insideCityLimit(x,z));
  const platforms=[b.points[0],b.points.at(-1)];
  for(const stair of b.stairs)assert.ok(platforms.some(([x,z])=>x===stair.points[0][0]&&z===stair.points[0][1]));
 }
});

test('references distinguish two trusses and preserve Orion access types',()=>{
 assert.equal(span(323729567).cover,'triangular');
 assert.equal(span(609460156).cover,'lattice');
 assert.match(span(323729567).reference,/mayapraxis/);
 assert.equal(span(737089213).cover,'roof');
 assert.equal(span(548797724).stairs.filter(x=>x.escalator).length,2);
 assert.equal(span(548797724).stairs.filter(x=>!x.escalator).length,2);
});

test('skywalk blocks create nearby meshes only, with finite world matrices and clean eviction',()=>{
 const b=span(323729567),f=span(609460156), layer=createSkywalkScenery(()=>0,[b,f]);
 assert.equal(layer.update(...b.points[0],160),1);
 const draw=layer.group.children[0];
 assert.ok(draw instanceof T.InstancedMesh && draw.count>35);
 let low=Infinity, high=-Infinity;
 for(let i=0;i<draw.count;i++){
  const box=new T.Matrix4();
  draw.getMatrixAt(i,box);
  assert.ok(box.elements.every(Number.isFinite));
  low=Math.min(low,box.elements[13]);high=Math.max(high,box.elements[13]);
 }
 assert.ok(low<1 && high>8);
 assert.equal(layer.update(1e6,1e6,160),0);
 assert.equal(layer.group.children.length,0);
 assert.equal(layer.update(...f.points[0],160),1);
 layer.dispose();
 assert.equal(layer.group.children.length,0);
});
