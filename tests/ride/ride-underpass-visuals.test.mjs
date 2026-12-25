import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from 'three';
import {addUnderpassVisuals,planUnderpass,underpassFinish} from '../../src/ride/underpass-visuals.ts';

const points=[{x:0,y:-.44,z:0},{x:0,y:-5,z:20},{x:0,y:-4,z:50}];
const run={name:'K.R. Circle Underpass',width:7,points};
const vertices=mesh=>{
  const a=mesh.geometry.getAttribute('position');
  return Array.from({length:a.count},(_,i)=>[a.getX(i),a.getY(i),a.getZ(i)]);
};

test('recognizes named visual families without treating generic roads as surveyed editions',()=>{
  for(const [name,style] of [['K.R. Circle Underpass','kr'],['Mekhri Circle','mekhri'],['Dairy Circle Underpass','dairy'],['Millers Road Underpass','rail'],['CNR Rao Circle','cnr'],['unknown','generic']])
    assert.equal(underpassFinish(name).family,style);
});
test('open cuts make edge retaining details without any geometry inside the clear lane or portal canopy',()=>{
  const g=addUnderpassVisuals(new THREE.Group(),[{...run,startPortal:true,endPortal:true}]);
  assert.equal(g.children.length,1);
  const v=vertices(g.children[0]);
  assert.ok(v.length>300);
  assert.ok(v.every(([x])=>Math.abs(x)>=run.width/2+.015));
  assert.ok(v.some(([,y])=>y>.24));
  assert.ok(v.some(([,y])=>y< -4.5));
  assert.ok(v.every(p=>p.every(Number.isFinite)));
});
test('only supplied portal ends receive fascia; covered fixtures obey flat validated roof grade across changing road elevation',()=>{
  const g=addUnderpassVisuals(new THREE.Group(),[{...run,points:points.slice(1),covered:true,roofY:-.17,startPortal:true}]);
  assert.equal(g.children.length,2);
  const lit=vertices(g.children[1]);
  assert.ok(lit.length>=24);
  assert.ok(lit.every(([,y])=>Math.abs(y+.34)<.0001));
  assert.ok(vertices(g.children[0]).some(([x,y,z])=>Math.abs(x)<4&&y>.15&&z<20.3));
  assert.ok(vertices(g.children[0]).every(([,y,z])=>y<=0||z<20.3));
});
test('duplicate survey points, invalid widths and tile seam portals do not create floating or NaN geometry',()=>{
  const normalized=planUnderpass({...run,covered:true,points:[points[0],points[0],...points.slice(1)]});
  assert.equal(normalized.length,50);
  assert.equal(normalized.startPortal,false);
  assert.equal(normalized.endPortal,false);
  assert.ok(normalized.samples.every(p=>Object.values(p).every(Number.isFinite)));
  assert.equal(planUnderpass({...run,width:Infinity}),null);
  assert.equal(planUnderpass({...run,points:[points[0],points[0]]}),null);
});
