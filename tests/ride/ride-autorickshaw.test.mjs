import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { AUTO_AXLES } from '../../src/ride/bengaluru-auto-art.ts';
import { createTrafficVehicleGeometry, createVehicleFleet, vehicleFootprint } from '../../src/ride/vehicle-models.ts';
import { trafficProfile } from '../../src/ride/traffic-motion.ts';

const near=(a,b,tolerance=1e-5)=>Math.abs(a-b)<tolerance;
const tris=g=>g.attributes.position.count/3;
function dispose(model){
 for(const [key,g] of Object.entries(model))
  if(key==='wheels')g.forEach(w=>w.geometry.dispose());else g?.dispose();
}
test('Bengaluru RE-inspired auto has genuinely open passenger entrance and recognisable twin headlamps in each LOD',()=>{
 for(const detail of [false,true]){
  const a=createTrafficVehicleGeometry('auto',detail);
  assert.ok(near(a.body.boundingBox.min.y,0,.005));
  assert.ok(a.body.boundingBox.max.y>=1.69&&a.body.boundingBox.max.y<=1.71);
  assert.ok(near(a.body.boundingBox.max.z-a.body.boundingBox.min.z,2.658,.16));
  const mesh=new T.Mesh(a.body,new T.MeshBasicMaterial({side:T.DoubleSide}));
  mesh.updateMatrixWorld();
  const ray=new T.Raycaster(new T.Vector3(2,1.18,-.26),new T.Vector3(-1,0,0));
  assert.equal(ray.intersectObject(mesh).length,0,'solid slab must not close the passenger opening');
  const {position,color}=a.lamps.attributes,ivory=new T.Color(0xf6e9ce);
  const points=[];
  for(let i=0;i<position.count;i++){
   if(near(color.getX(i),ivory.r)&&near(color.getY(i),ivory.g)&&near(color.getZ(i),ivory.b))points.push(position.getX(i));
  }
  assert.ok(points.some(x=>near(x,-.37,.005))&&points.some(x=>near(x,.37,.005)));
  assert.ok(points.every(x=>Math.abs(x)>.29),'two lamps, not single central one');
  assert.ok(a.brake.boundingBox.max.z<-1.33);
  assert.ok(tris(a.body)<(detail?3000:1600),'existing traffic triangle budget');
  mesh.material.dispose();dispose(a);
 }
});
test('close auto has three independent tyre pivots aligned with visual rolling radius',()=>{
 const a=createTrafficVehicleGeometry('auto',true,true);
 const front=a.wheels.filter(w=>w.front),rear=a.wheels.filter(w=>!w.front);
 assert.equal(front.length,1);assert.equal(rear.length,2);
 assert.equal(front[0].x,0);
 assert.ok(near(front[0].z-rear[0].z,2));
 assert.ok(near(Math.abs(rear[1].x-rear[0].x),1.08));
 assert.ok(a.wheels.every(w=>near(w.geometry.boundingBox.min.y+w.y,0,.005)));
 assert.equal(trafficProfile('auto').radius,AUTO_AXLES.radius);
 assert.deepEqual(vehicleFootprint('auto'),{width:1.31,length:2.64});
 dispose(a);
});
test('distant and near autos use the same fleet transforms, only near wheels become articulated',()=>{
 const group=new T.Group(),fleet=createVehicleFleet(group,2,true);
 fleet.add('auto',2,0,3,.2,true,false,true,true,{wheelAngle:.3,steer:.15,pitch:.02});
 fleet.add('auto',4,0,5,.2,true,false,false);
 fleet.flush();
 const mesh=name=>group.getObjectByName(name);
 assert.equal(mesh('auto body').count,1);
 assert.equal(mesh('auto close body').count,1);
 assert.equal(mesh('auto brake').count,1);
 assert.equal(mesh('auto close brake').count,1);
 const wheels=group.children.filter(m=>m.name.startsWith('auto close rolling wheel'));
 assert.equal(wheels.reduce((count,m)=>count+m.count,0),3);
 fleet.dispose();
 assert.equal(group.children.length,0);
});
