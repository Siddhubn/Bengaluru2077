import test from 'node:test';
import assert from 'node:assert/strict';
import {matchBusStops,busApproachSpeed,passengerAt,BUS_DWELL_SECONDS} from '../../src/ride/bus-service.ts';
const lane={a:[0,0],n:80,dx:0,dz:1,offset:1.8,kind:'primary',width:8,layered:false};
const stop={id:'n1',name:'Mapped curb',x:5,z:42};
test('serves the mapped left-hand curb at the front door, not the center of the bus',()=>{
 const [b]=matchBusStops([stop],[lane],()=>true);
 assert.equal(b.stop.id,'n1');assert.equal(b.s,37.59);assert.equal(b.offset,2.5);assert.ok(Math.abs(b.door[0]-3.81)<1e-8);assert.equal(b.door[1],42);
 const reverse={...lane,a:[0,80],dz:-1};
 assert.deepEqual(matchBusStops([stop],[reverse],()=>true),[]);
});
test('rejects unsafe curb proximity, grade, narrow lanes and segment endpoints',()=>{
 for(const l of [{...lane,layered:true},{...lane,width:6},{...lane,kind:'service'},{...lane,n:43}])
  assert.deepEqual(matchBusStops([stop],[l],()=>true),[]);
 assert.deepEqual(matchBusStops([stop],[lane],()=>false),[]);
 assert.deepEqual(matchBusStops([{...stop,x:2}],[lane],()=>true),[]);
});
test('speed cap approaches zero, and one exit precedes two boarding motions',()=>{
 assert.equal(busApproachSpeed(100,12),12);
 assert.ok(busApproachSpeed(8,12)>busApproachSpeed(1,12));
 assert.equal(busApproachSpeed(0,12),0);
 assert.equal(passengerAt(BUS_DWELL_SECONDS,0),null);
 assert.equal(passengerAt(BUS_DWELL_SECONDS,1),0);
 assert.ok(passengerAt(BUS_DWELL_SECONDS-.8,0)<1);
 assert.ok(passengerAt(BUS_DWELL_SECONDS-2.1,1)>0);
 assert.equal(passengerAt(BUS_DWELL_SECONDS-2.1,2),0);
 assert.equal(passengerAt(0,1),null);assert.equal(passengerAt(0,2),null);
});
