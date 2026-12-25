import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {roadsterSpec} from '../../src/ride/roadster-dynamics.ts';
import {createVehicleFleet,createTrafficVehicleGeometry,vehicleFootprint,createPlayerMotorcycle,xtreme200rExterior} from '../../src/ride/vehicle-models.ts';

const kinds=['bus','bus-ac','hatchback','suv','auto','scooter','motorcycle'];
const triangleCount=g=>(g.index?.count??g.attributes.position.count)/3;
test('both traffic models have finite coloured geometry at street level',()=>{
 for(const kind of kinds){
  const compact=createTrafficVehicleGeometry(kind,false), detailed=createTrafficVehicleGeometry(kind,true);
  assert.deepEqual(Object.keys(compact),Object.keys(detailed),kind);
  assert.ok(triangleCount(detailed.body)>triangleCount(compact.body),kind);
  assert.ok(triangleCount(compact.body)<1600,kind);
  const bodyBudget=kind==='scooter'||kind==='motorcycle'?4600:kind.startsWith('bus')?4000:3000;
  assert.ok(triangleCount(detailed.body)<bodyBudget,kind);
  for(const models of [compact,detailed]){
   const length=models.body.boundingBox.max.z-models.body.boundingBox.min.z;
   assert.ok(Math.abs(length-vehicleFootprint(kind).length)<.16,kind);
   assert.ok(Math.abs(models.body.boundingBox.min.y)<.005,kind);
   if(kind.startsWith('bus')){
    assert.equal(vehicleFootprint(kind).length,12);
    assert.equal(vehicleFootprint(kind).width,2.55);
    assert.ok(models.body.boundingBox.max.y>3.1);
   }else assert.ok(models.body.boundingBox.max.y<2.1,kind);
   for(const g of Object.values(models).filter(Boolean)){
    assert.equal(g.attributes.color.count,g.attributes.position.count);
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.attributes.normal.array.every(Number.isFinite));
    g.dispose();
   }
  }
 }
});
test('bus variants carry distinct liveries, and door meshes are on the left only',()=>{
 const standard=createTrafficVehicleGeometry('bus'),ac=createTrafficVehicleGeometry('bus-ac');
 assert.notDeepEqual(standard.body.attributes.color.array,ac.body.attributes.color.array);
 assert.notEqual(standard.body.attributes.position.count,ac.body.attributes.position.count);

 for(const a of [standard,ac]){
  assert.ok(a.doors.boundingBox.min.x>1.25);
  assert.ok(a.openDoors.boundingBox.min.x>1.15);
  assert.notDeepEqual(a.doors.attributes.position.array,a.openDoors.attributes.position.array);
  for(const g of Object.values(a).filter(Boolean))g.dispose();
 }
});
test('BMTC families retain real axle spacing, tyres meet the street, and separated wheels are optional',()=>{
 for(const kind of ['bus','bus-ac']){
  const all=createTrafficVehicleGeometry(kind,true), animated=createTrafficVehicleGeometry(kind,true,true);
  const wheels=animated.wheels;
  assert.equal(wheels.length,4);
  assert.equal(wheels.filter(w=>w.front).length,2);
  assert.ok(Math.abs(wheels.find(w=>w.front).z-wheels.find(w=>!w.front).z-6.2)<1e-8);
  assert.ok(wheels.every(w=>Math.abs(w.geometry.boundingBox.min.y+w.y)<.005));
  assert.ok(wheels.every(w=>Math.abs(w.x-1.083)<.001||Math.abs(w.x+1.083)<.001));
  assert.ok(triangleCount(animated.body)<triangleCount(all.body));
  assert.deepEqual(animated.doors.attributes.position.array,all.doors.attributes.position.array);
  assert.ok(all.body.boundingBox.max.x-all.body.boundingBox.min.x<3.1, 'mirror envelope only; body within its lane');
  for(const o of [all,animated])
   for(const [key,part] of Object.entries(o)) {
    if(key==='wheels')part?.forEach(w=>w.geometry.dispose());
    else part?.dispose();
   }
 }
});
test('instancing scales by model, caps each batch and supports braking, doors and reset',()=>{
 const g=new T.Group(),f=createVehicleFleet(g,2);
 f.add('bus',1,0,3,0,true,true);
 f.add('bus',2,0,3,Math.PI/2,false,false);
 f.add('bus',3,0,3,Math.PI,false,false);
 f.add('hatchback',12,0,5,Math.PI);
 f.flush();
 const mesh=name=>g.children.find(c=>c.name===name);
 assert.equal(g.children.length,8);
 assert.equal(mesh('bus body').count,2);
 assert.equal(mesh('bus brake').count,1);
 assert.equal(mesh('bus doors').count,1);
 assert.equal(mesh('bus open doors').count,1);
 assert.equal(mesh('hatchback body').count,1);
 const m=new T.Matrix4();
 mesh('bus body').getMatrixAt(1,m);
 assert.ok(m.elements[8]>.999);
 f.reset();f.flush();
 assert.equal(g.children.filter(c=>c.visible).length,0);
 f.dispose();
 assert.equal(g.children.length,0);
});
test('ride model keeps steering, rotating wheels, paint, braking and moving legs local',()=>{
 const b=createPlayerMotorcycle();
 assert.ok(b.root.children.includes(b.front)&&b.root.children.includes(b.rear));
 assert.equal(b.wheels[0].parent,b.front);
 assert.equal(b.wheels[1].parent,b.rear);
 assert.equal(b.legs.length,2);
 assert.ok(b.legs.every(leg=>leg.parent===b.root));
 b.paint.color.set('#112233');b.tail.emissiveIntensity=2;
 assert.equal(b.paint.color.getHexString(),'112233');
 assert.equal(b.tail.emissiveIntensity,2);
 let draws=0,tris=0;
 b.root.traverse(o=>{if(o.isMesh){draws++;tris+=triangleCount(o.geometry);}});
 assert.ok(draws<=12);
 assert.ok(tris<15000);
});

test('player roadster has mounted brake hardware, tire profile, and a distinct machined finish within its budget',()=>{
 const b=createPlayerMotorcycle();
 assert.equal(b.root.userData.detail,'xtreme-200r-close');
 assert.equal(b.paint.color.getHexString(),roadsterSpec.paint.slice(1));
 assert.equal(b.rear.position.z-b.front.position.z,roadsterSpec.wheelbase);
 assert.equal(b.headlightMount.parent,b.front);
 const metal=b.root.getObjectByName('Brushed powertrain, fuel cap and tail bezel');
 assert.ok(metal.isMesh&&metal.material.metalness>.3);
 assert.ok(metal.geometry.attributes.normal.array.every(Number.isFinite));
 const rims=b.wheels.map(w=>w.children[0].geometry);
 for(const [i,g] of rims.entries()){
  const front=triangleCount(g);
  assert.ok(front>1500&&front<2300);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(Math.abs(g.boundingBox.max.y-(i?roadsterSpec.rearRadius:roadsterSpec.frontRadius))<.004);
  assert.ok(Math.abs(g.boundingBox.min.y+(i?roadsterSpec.rearRadius:roadsterSpec.frontRadius))<.004);
 }
 assert.notEqual(rims[0].attributes.position.count,rims[1].attributes.position.count,'rear wheel contains distinctive sprocket detail');
 assert.ok(rims[1].boundingBox.max.x-rims[1].boundingBox.min.x>rims[0].boundingBox.max.x-rims[0].boundingBox.min.x);
});


test('Xtreme 200R modeled exterior follows the 2018 nominal dimensions without rider or mirrors',()=>{
 const b=createPlayerMotorcycle();b.root.updateMatrixWorld(true);
 const envelope=new T.Box3(),chassis=b.root.getObjectByName('Motorcycle chassis and bodywork');
 b.root.traverse(o=>{
  if(!o.isMesh||o.name==='Rider body'||b.legs.includes(o))return;
  const bounds=o.userData.nominalBounds??o.geometry.boundingBox;
  assert.ok(bounds);envelope.union(bounds.clone().applyMatrix4(o.matrixWorld));
 });
 const dims=envelope.getSize(new T.Vector3());
 assert.ok(Math.abs(dims.z-xtreme200rExterior.length)<.004,`overall length ${dims.z}`);
 assert.ok(Math.abs(dims.x-xtreme200rExterior.width)<.004,`overall width ${dims.x}`);
 assert.ok(Math.abs(envelope.max.y+.82-xtreme200rExterior.height)<.004,`nominal height ${envelope.max.y+.82}`);
 assert.ok(Math.abs(chassis.geometry.boundingBox.min.y+.82-xtreme200rExterior.groundClearance)<.004,`clearance ${chassis.geometry.boundingBox.min.y+.82}`);
 const positions=chassis.geometry.attributes.position;let lowSaddle=-Infinity;
 for(let i=0;i<positions.count;i++)if(Math.abs(positions.getX(i))<.01&&Math.abs(positions.getZ(i)-.240)<.0001)lowSaddle=Math.max(lowSaddle,positions.getY(i));
 assert.ok(Math.abs(lowSaddle+.82-xtreme200rExterior.seatHeight)<.004,`saddle height ${lowSaddle+.82}`);
 const headlamp=b.root.getObjectByName('Halogen reflector and pilot lamps');
 assert.ok(headlamp.geometry.boundingBox.containsPoint(b.headlightMount.position),'light mount remains inside actual lens');
 assert.ok(Math.abs(b.rear.position.z-b.front.position.z-xtreme200rExterior.wheelbase)<1e-9);
 for(const o of [b.front,b.rear])assert.ok(o.children[0].isGroup);
 let draws=0,tris=0;b.root.traverse(o=>{if(o.isMesh){draws++;tris+=triangleCount(o.geometry);assert.ok(o.geometry.attributes.normal.array.every(Number.isFinite));}});
 assert.ok(draws<=12);assert.ok(tris<15000,`triangle budget ${tris}`);
});
