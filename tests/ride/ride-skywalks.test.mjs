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

test('Bellary Road reference canopy preserves every baseline span, stair and support instance',()=>{
 const b=span(1337990820);
 assert.equal(b.cover,'open');
 assert.equal(b.deck,5.75);assert.equal(b.width,3);
 assert.deepEqual(b.points,[[-1184.58,-4432.87],[-1142.63,-4429.99]]);
 assert.deepEqual(b.stairs.map(s=>[s.id,s.covered]),[[1337990823,false],[1337990821,false]]);
 // Same catalog geometry with an unrelated ID must use the original open
 // renderer. The special appearance adds only visual instances.
 const baseline=createSkywalkScenery(()=>0,[{...b,id:-1337990820}]);
 const modeled=createSkywalkScenery(()=>0,[b]);
 try{
  assert.equal(baseline.update(...b.points[0],160),1);
  assert.equal(modeled.update(...b.points[0],160),1);
  const a=baseline.group.children[0],c=modeled.group.children[0];
  assert.equal(a.userData.visualProfile,undefined);
  assert.equal(c.userData.visualProfile,'cream-barrel-canopy');
  assert.equal(modeled.hasBellaryRoadCanopy(),true);
  assert.equal(baseline.hasBellaryRoadCanopy(),false);
  assert.match(c.userData.reference,/Bellary_Road_flyover/);
  assert.ok(c.count>a.count && c.count-a.count<350);
  function instances(mesh){
   const result=new Map(),m=new T.Matrix4(),col=new T.Color();
   for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,m);mesh.getColorAt(i,col);
    assert.ok(m.elements.every(Number.isFinite));
    const key=[...m.elements,...col.toArray()].map(v=>v.toFixed(5)).join(',');
    result.set(key,(result.get(key)??0)+1);
   }
   return result;
  }
  const originals=instances(a),additions=instances(c);
  for(const [key,n] of originals)assert.ok((additions.get(key)??0)>=n,'existing rendering instance changed');
  const bounds=new T.Box3().setFromObject(modeled.group);
  assert.ok(bounds.min.y<1 && bounds.max.y>b.deck+2.5 && bounds.max.y<b.deck+3.0);
  assert.equal(modeled.update(1e6,1e6,160),0);
  assert.equal(modeled.group.children.length,0);
  assert.equal(modeled.hasBellaryRoadCanopy(),false);
  assert.equal(modeled.update(...b.points[0],160),1);
  assert.equal(modeled.group.children[0].userData.visualProfile,'cream-barrel-canopy');
 }finally{baseline.dispose();modeled.dispose();}
});
