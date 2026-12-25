import test from 'node:test';
import assert from 'node:assert/strict';
import {roadsterSpec,roadsterDrivetrain,roadsterRatio,roadsterTorque,roadsterWheelRpm,targetRoadsterGear} from '../../src/ride/roadster-dynamics.ts';
import {createMotorcycle,BIKE_STEP} from '../../src/ride/physics.ts';
const throttle={throttle:1,brake:0,steer:0};
const coast={throttle:0,brake:0,steer:0};
const run=(b,seconds,input)=>{
 for(let n=0;n<Math.round(seconds/BIKE_STEP);n++)b.update(BIKE_STEP,input);
 return b.getState();
};
test('reference five-speed factors, torque peak and closed-throttle drag',()=>{
 assert.ok(roadsterRatio(1)>roadsterRatio(2)&&roadsterRatio(4)>roadsterRatio(5));
 assert.ok(roadsterWheelRpm(9,1)>roadsterWheelRpm(9,2));
 assert.equal(roadsterTorque(6500),17.1);
 assert.ok(Math.abs(roadsterTorque(8000)*8000*2*Math.PI/60-13500)<.01);
 assert.equal(roadsterSpec.wheelbase,1.338);
 assert.equal(roadsterSpec.bikeMass,149);
 assert.equal(targetRoadsterGear(14,1,1),2);
 assert.equal(targetRoadsterGear(0,0,2),1);
 const coast=roadsterDrivetrain(14,0,2,3500,0,false);
 assert.ok(coast.engineBrake>.2);
 assert.ok(roadsterDrivetrain(14,1,2,3500,.18,false).acceleration<roadsterDrivetrain(14,1,2,3500,0,false).acceleration*.4);
});
test('real ride setup launches, upshifts, coasts and brakes before reverse',async()=>{
 const b=await createMotorcycle({spawn:{x:0,z:0,heading:0},roadster:true,crashes:false});
 try{
  assert.ok(run(b,2,throttle).speed>4.4);
  const fast=run(b,7,throttle);
  assert.ok(fast.gear>=2&&fast.gear<=5&&fast.rpm<=roadsterSpec.revLimit&&fast.z<-55);
  const off=run(b,1.2,coast);
  assert.ok(off.speed<fast.speed&&!off.reversing);
  const stalled=run(b,1.2,{...coast,brakeThenReverse:true});
  assert.ok(stalled.speed<off.speed&&!stalled.reversing);
  const back=run(b,6,{...coast,brakeThenReverse:true});
  assert.ok(back.reversing&&back.speed<1.66&&!back.crashed);
 }finally{b.dispose();}
});
test('real ride setup can still climb a wet map seam from rest',async()=>{
 const surface=z=>z<-.2?{height:.237,kind:'divider',curbHeight:.237}:{height:-.12,kind:'ground'};
 const b=await createMotorcycle({spawn:{x:0,z:0,heading:0},roadster:true,crashes:false,
  movementContactAt:(_x,z)=>({blockedBy:null,surface:surface(z)}),heightAt:(_x,z)=>surface(z).height,surfaceGripAt:()=>.72});
 try{
  b.setSurfaceGrip(.71);
  const p=run(b,7,throttle);
  assert.ok(p.z<-12&&!p.crashed&&p.rideSurface==='divider',JSON.stringify(p));
 }finally{b.dispose();}
});

test('playable roadster reaches and holds 120 km/h without overshooting',async()=>{
 for(const preset of ['balanced','assisted','simulation','arcade']){
  const b=await createMotorcycle({spawn:{x:0,z:0,heading:0},preset,roadster:true,crashes:false});
  try{
   const fast=run(b,80,throttle);
   assert.ok(Math.abs(fast.speed*3.6-120)<.03,Math.abs(fast.speed*3.6-120)+' km/h off in '+preset);
   assert.equal(fast.gear,5);
   assert.equal(fast.crashed,false);
  }finally{b.dispose();}
 }
});

test('at the higher speed, a narrow solid blocker cannot be skipped and does not crash the rider',async()=>{
 let barrier=Infinity;
 const b=await createMotorcycle({spawn:{x:0,z:0,heading:0},roadster:true,crashes:false,
  movementContactAt:(_x,z)=>({blockedBy:Math.abs(z-barrier)<.055?'rail-guard':null})});
 try{
  const fast=run(b,80,throttle);
  assert.ok(fast.speed>33);
  barrier=fast.z-fast.speed*BIKE_STEP/2;
  const blocked=run(b,BIKE_STEP,throttle);
  assert.equal(blocked.blockedBy,'rail-guard');
  assert.ok(blocked.z>barrier&&blocked.speed<.01);
  assert.equal(blocked.crashed,false);
 }finally{b.dispose();}
});

test('front and rear wheels roll from actual accepted travel at distinct 17-inch tyre radii',async()=>{
 const b=await createMotorcycle({spawn:{x:0,z:0,heading:0},roadster:true,crashes:false});
 const unwrap=x=>Math.atan2(Math.sin(x),Math.cos(x));let prev=b.getState(),front=0,rear=0;
 try{
  for(let n=0;n<480;n++){b.update(BIKE_STEP,throttle);const p=b.getState();front+=unwrap(p.frontWheelAngle-prev.frontWheelAngle)*roadsterSpec.frontRadius;rear+=unwrap(p.wheelAngle-prev.wheelAngle)*roadsterSpec.rearRadius;prev=p;}
  assert.ok(front>10&&Math.abs(front-rear)<1e-7&&Math.abs(front+prev.z)<.0001);
  const reset=b.recoverHere();assert.equal(reset.frontWheelAngle,0);assert.equal(reset.wheelAngle,0);assert.equal(reset.rpm,roadsterSpec.idleRpm);
 }finally{b.dispose();}
});
