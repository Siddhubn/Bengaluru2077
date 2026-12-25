import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {detailedTraffic} from '../../src/ride/vehicle-lod.ts';
import {createVehicleFleet,createVehicleShadow} from '../../src/ride/vehicle-models.ts';

const distance=x=>x*x;
test('caps detailed traffic independently from total cars on Low, Auto and High',()=>{
 const values=[120,NaN,18,16,15,14,13,12,11,10,9,8,7,6,5,4];
 for(const [tier,budget] of [['Low',3],['Auto',6],['High',10]]){
  const near=detailedTraffic(values,distance,tier);
  assert.equal(near.size,budget);
  assert.ok(near.has(4));
  assert.ok(!near.has(120)&&!near.has(NaN));
 }
 assert.ok(!detailedTraffic([29],distance,'Low').has(29));
 assert.ok(detailedTraffic([29],distance,'Low',new Set([29])).has(29));
 assert.ok(!detailedTraffic([32],distance,'Low',new Set([32])).has(32));
});

test('fleet keeps one drawn model per vehicle, total cap and original transforms across both tiers',()=>{
 const group=new T.Group(),fleet=createVehicleFleet(group,2,true);
 fleet.add('bus',1,2,3,.8,true,true,true,true);
 fleet.add('bus',9,2,3,.2,false,false,false,false);
 fleet.add('bus',13,2,3,.1,false,false,false,true);
 fleet.flush();
 const mesh=name=>group.children.find(o=>o.name===name);
 assert.equal(mesh('bus close body').count,1);
 assert.equal(mesh('bus body').count,1);
 assert.equal(mesh('bus close brake').count,1);
 assert.equal(mesh('bus close open doors').count,1);
 assert.equal(mesh('bus doors').count,1);
 assert.equal(mesh('Traffic contact shadows').count,1);
 const mat=new T.Matrix4();mesh('bus close body').getMatrixAt(0,mat);
 assert.deepEqual(mat.elements.slice(12,15),[1,2,3]);
 fleet.reset();fleet.add('bus',1,2,3,.8,false,false,false);fleet.flush();
 assert.equal(mesh('bus close body').visible,false);
 assert.equal(mesh('bus body').count,1);
 fleet.dispose();assert.equal(group.children.length,0);
});

test('shared contact shade fades to fully transparent with no depth write',()=>{
 const shadow=createVehicleShadow(),rgba=shadow.texture.image.data;
 const size=shadow.texture.image.width;
 assert.equal(rgba[3],0);
 assert.ok(rgba[(16*size+16)*4+3]>100);
 assert.equal(shadow.material.depthWrite,false);
 assert.equal(shadow.material.transparent,true);
 shadow.geometry.dispose();shadow.material.dispose();shadow.texture.dispose();
});

test('close vehicle wheels rotate and steer in the rendered instance transforms',()=>{
 const group=new T.Group(),fleet=createVehicleFleet(group,2,false);
 const matrix=new T.Matrix4();
 const collect=()=>group.children.filter(x=>x.name.includes('rolling wheel')).map(x=>{
  const state=[];
  for(let slot=0;slot<x.count;slot++){x.getMatrixAt(slot,matrix);state.push(matrix.elements.slice());}
  return state;
 }).flat();
 fleet.add('hatchback',0,0,0,.2,false,false,true,true,{wheelAngle:0,steer:0});
 fleet.flush();const parked=collect();assert.equal(parked.length,4);
 fleet.reset();fleet.add('hatchback',0,0,0,.2,false,false,true,true,{wheelAngle:1.02,steer:.24});
 fleet.flush();const rolling=collect();assert.equal(rolling.length,4);
 for(let i=0;i<4;i++){
  assert.deepEqual(rolling[i].slice(12,15),parked[i].slice(12,15),'axle centre remains attached');
  assert.notDeepEqual(rolling[i].slice(0,12),parked[i].slice(0,12),'wheel rotates');
 }
 fleet.dispose();
});
