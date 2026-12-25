import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrafficVehicleGeometry, vehicleFootprint } from '../../src/ride/vehicle-models.ts';

const triangleCount=g=>(g.index?.count??g.attributes.position.count)/3;
test('detailed commuter traffic retains both independently animated axles and street contact',()=>{
 for(const [kind,length,width,r,z] of [
  ['scooter',1.86,.69,.221,.689], ['motorcycle',2.12,.79,.284,.746],
 ]){
  const close=createTrafficVehicleGeometry(kind,true,true);
  const far=createTrafficVehicleGeometry(kind,false,true);
  assert.deepEqual(vehicleFootprint(kind),{width,length});
  assert.equal(far.wheels,undefined);
  assert.equal(close.wheels.length,2);
  assert.ok(triangleCount(close.body)<3200);
  assert.ok(triangleCount(far.body)<1600);
  for(const wheel of close.wheels){
   assert.equal(wheel.x,0);
   assert.equal(wheel.y,r);
   assert.ok(Math.abs(wheel.z-(wheel.front?z:-z))<1e-8);
   assert.ok(Math.abs(wheel.geometry.boundingBox.min.y+r)<.001);
   assert.ok(wheel.geometry.boundingBox.max.x-wheel.geometry.boundingBox.min.x<.155);
   assert.ok(triangleCount(wheel.geometry)<800);
  }
  const [rear,front]=close.wheels;
  if(kind==='motorcycle') assert.ok(triangleCount(front.geometry)>triangleCount(rear.geometry),'front brake rotor adds separate detail');
  assert.equal(rear.key===front.key,kind==='scooter');
  assert.deepEqual(close.brake.attributes.position.array,far.brake.attributes.position.array);
  assert.ok(close.lamps.attributes.position.count>far.lamps.attributes.position.count);
  for(const w of close.wheels)w.geometry.dispose();
  for(const o of [far,close])for(const [k,g] of Object.entries(o))if(k!=='wheels')g?.dispose();
 }
});
