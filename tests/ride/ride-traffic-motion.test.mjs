import assert from 'node:assert/strict';
import test from 'node:test';
import {trafficProfile,driverAcceleration,stopSpeed,angleDiff,trafficLean,trafficTurn} from '../../src/ride/traffic-motion.ts';

test('heavy buses accelerate more gently; headway accounts for closing speed and road speed',()=>{
 const bus=trafficProfile('bus'),car=trafficProfile('hatchback');
 assert.ok(driverAcceleration(2,12,bus)<driverAcceleration(2,12,car));
 assert.ok(driverAcceleration(10,12,bus,{gap:27,speed:2})<driverAcceleration(10,12,bus,{gap:27,speed:10}));
 assert.ok(driverAcceleration(10,12,bus,{gap:27,speed:2})>=-bus.brake);
 assert.equal(stopSpeed(-1,bus.brake),0);
 assert.ok(stopSpeed(18,bus.comfortable)>stopSpeed(8,bus.comfortable));
});
test('junction Bezier stays continuous in metres and tangent to both mapped lanes',()=>{
 const a={a:[0,0],b:[0,14],n:14,dx:0,dz:1,offset:0};
 const b={a:[0,14],b:[14,14],n:14,dx:1,dz:0,offset:0};
 const c=trafficTurn(a,b);
 assert.ok(c.length>4&&c.radius>1);
 assert.deepEqual([c.sample(0).x,c.sample(0).z],[0,c.end]);
 assert.deepEqual([c.sample(c.length).x,c.sample(c.length).z],[c.enter,14]);
 assert.ok(Math.abs(c.sample(0).yaw)<1e-6);
 assert.ok(Math.abs(angleDiff(c.sample(c.length).yaw,Math.PI/2))<1e-6);
 for(let step=1;step<=35;step++){
  const left=c.sample(c.length*(step-1)/35),right=c.sample(c.length*step/35);
  assert.ok(Math.hypot(right.x-left.x,right.z-left.z)<c.length/31);
  assert.ok(Math.abs(angleDiff(right.yaw,left.yaw))<.1);
 }
 assert.ok(trafficTurn(a,b,5,.85).end>=a.n-.85);
 const u={...b,b:[0,0],dx:0,dz:-1};
 assert.equal(trafficTurn(a,u),undefined);
});
test('two-wheelers bank inward with curvature and remain upright when stationary',()=>{
 assert.equal(Math.abs(trafficLean(0,1.5)),0);
 assert.ok(trafficLean(10,.17)<0&&trafficLean(10,-.17)>0);
 assert.ok(Math.abs(trafficLean(10,.2))>Math.abs(trafficLean(4,.2)));
 assert.ok(Math.abs(trafficLean(50,3))<=.42);
});

test('a rolling bus approaches a stationary leader without occupying it',()=>{
 const p=trafficProfile('bus');
 let center=0,v=11;
 for(let i=0;i<18*60;i++){
  const gap=44-center;
  v=Math.max(0,v+driverAcceleration(v,12,p,{gap,speed:0})/60);
  center+=v/60;
  assert.ok(center<44);
 }
 assert.ok(v<.12,'a stopped leader brings the bus to rest');
 assert.ok(44-center>=p.gap-.2,'leaves its standing spacing');
});
