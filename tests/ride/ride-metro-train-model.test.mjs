import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildMetroCarArt,createMetroTrainModel,METRO_CAR_COUNT,METRO_CAR_PITCH,METRO_CONSIST_LENGTH} from '../../src/ride/metro-train-model.ts';

const tris=g=>g.hasAttribute('position')?g.attributes.position.count/3:0;
const car=(i=0)=>({x:7,y:3,z:-i*METRO_CAR_PITCH,yaw:0,pitch:-.10});
const sample=(line='purple')=>({line,cars:Array.from({length:METRO_CAR_COUNT},(_,i)=>car(i))});

test('both train families fit the shared carriage envelope without imported artwork',()=>{
 assert.equal(METRO_CAR_COUNT,6);
 assert.equal(METRO_CAR_PITCH,20.85);
 assert.ok(Math.abs(METRO_CONSIST_LENGTH-125.3)<.001);
 for(const family of ['beml','yellow']) for(const cab of [false,true]){
  const art=buildMetroCarArt(family,cab),size=art.body.boundingBox.getSize(new T.Vector3());
  assert.ok(tris(art.body)<(cab?3100:2200),family);
  assert.ok(tris(art.paint)>0);
  assert.ok(tris(art.head)>0===cab);
  assert.ok(tris(art.tail)>0===cab);
  assert.ok(Math.abs(art.body.boundingBox.min.y)<.001);
  assert.ok(Math.abs(size.y-3.848)<.01);
  assert.ok(size.x>=2.88&&size.x<2.98);
  assert.ok(Math.abs(size.z-(cab?21.05:20.8))<.18);
  assert.ok(art.body.attributes.normal.array.every(Number.isFinite));
  for(const g of Object.values(art))g.dispose();
 }
});

test('instancing preserves head and tail orientation and directional lights on ramps',()=>{
 const host=new T.Group(), art=createMetroTrainModel(host,{maxTrains:2});
 assert.deepEqual(art.update([sample()]),{trains:1,cars:6,batches:6});
 const find=n=>art.group.children.find(b=>b.name===n);
 const cab=find('beml cab steel'), head=find('beml cab headlights'), tail=find('beml cab markers');
 assert.equal(cab.count,2);
 assert.equal(head.count,1);
 assert.equal(tail.count,1);
 assert.equal(find('beml carriage steel').count,4);
 const a=new T.Matrix4(),b=new T.Matrix4();
 cab.getMatrixAt(0,a);cab.getMatrixAt(1,b);
 assert.ok(a.elements[9]>.09&&b.elements[9]<-.09);
 assert.ok(a.elements[10]>.99&&b.elements[10]<-.99);
 assert.ok(Math.abs(a.elements[12]-7)<.001);
 assert.ok(Math.abs(b.elements[14]+5*METRO_CAR_PITCH)<.001);
 art.dispose();
 assert.equal(host.children.length,0);
});

test('partial visibility keeps true cab indices; same-family consist uses distinct tint',()=>{
 const root=new T.Group(),art=createMetroTrainModel(root,{maxTrains:2});
 const purple=sample(),green=sample('green');
 purple.cars[0]=null;
 purple.cars[2]={...purple.cars[2],visible:false};
 purple.cars[4]={...purple.cars[4],x:Infinity};
 green.lights=false;
 const stats=art.update([purple,green,sample('yellow')]);
 assert.equal(stats.trains,2);
 assert.equal(stats.cars,9);
 const lookup=n=>art.group.children.find(o=>o.name===n);
 assert.equal(lookup('beml cab headlights').count,0);
 assert.equal(lookup('beml cab markers').count,1);
 assert.equal(lookup('beml cab steel').count,3);
 const paint=lookup('beml cab livery'),a=new T.Color(),b=new T.Color();
 paint.getColorAt(0,a);paint.getColorAt(1,b);
 assert.notEqual(a.getHex(),b.getHex());
 assert.equal(art.update([sample('yellow')]).cars,6);
 assert.equal(lookup('yellow cab steel').count,2);
 assert.equal(lookup('beml cab steel').visible,false);
 assert.deepEqual(art.update([]),{cars:0,trains:0,batches:0});
 art.dispose();
});

test('a non-six-car payload is not silently represented as a full consist',()=>{
 const root=new T.Group(),art=createMetroTrainModel(root);
 assert.equal(art.update([{line:'purple',cars:[car()]}]).trains,0);
 assert.equal(art.group.children.length,0);
 art.dispose();art.dispose();
});
