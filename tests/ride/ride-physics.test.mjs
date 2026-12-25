import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotorcycle } from '../../src/ride/physics.ts';

const spawn = {x: 0, z: 0, heading: 0};
const idle = {throttle: 0, brake: 0, steer: 0};
const accelerate = {...idle, throttle: 1};
const stop = {...idle, brake: 1};
const run = (bike, seconds, input, hz = 60) => {
  for (let i = 0; i < Math.round(seconds * hz); i++) bike.update(1 / hz, input);
  return bike.getState();
};

async function verifying(options, scenario) {
  const bike = await createMotorcycle({spawn, ...options});
  try { await scenario(bike); } finally { bike.dispose(); }
}

test('bike accelerates north, changes gear, rotates wheels and brakes to a stable standstill', () =>
  verifying({}, (bike) => {
    const riding = run(bike, 3, accelerate);
    assert.ok(riding.speed > 12 && riding.speed < 17);
    assert.ok(riding.z < -20 && Math.abs(riding.x) < 0.001);
    assert.ok(riding.gear > 1 && riding.rpm > 3000 && riding.wheelAngle > 0);
    const stopped = run(bike, 2, stop);
    assert.ok(stopped.speed < 0.10);
    assert.ok(stopped.z < riding.z && stopped.z > riding.z - 16);
    assert.ok(stopped.frontCompression > stopped.rearCompression);
    assert.ok(stopped.grounded && Math.abs(stopped.y - 0.82) < 0.03);
  }));

test('fixed timestep yields the same state at 30 and 120 Hz', async () => {
  const runRide = async (hz) => {
    let state;
    await verifying({}, bike => {
      run(bike, 1, accelerate, hz);
      run(bike, 2, {...accelerate, steer: .29}, hz);
      state = run(bike, 1, stop, hz);
    });
    return state;
  };
  const a = await runRide(30), b = await runRide(120);
  for (const key of ['x', 'y', 'z', 'heading', 'speed', 'rpm', 'wheelAngle'])
    assert.ok(Math.abs(a[key] - b[key]) < 0.0001, key + ' differs: ' + a[key] + ' vs ' + b[key]);
  assert.ok(a.x > 1 && a.heading > .1);
});

test('Rapier chassis collides with a fixed obstacle and can recover to another spawn', () =>
  verifying({obstacles: [{x: 0, z: -12, width: 10, depth: 2, height: 2}]}, bike => {
    const hit = run(bike, 6, accelerate);
    assert.ok(hit.z > -11 && hit.z < -9 && hit.speed < 0.5);
    const reset = bike.recover({x: 12, z: 2, heading: Math.PI / 2});
    assert.ok(Math.abs(reset.x - 12) < .001 && Math.abs(reset.z - 2) < .001 && reset.speed === 0);
    const resumed = run(bike, 2, accelerate);
    assert.ok(resumed.x > 18);
  }));

test('coverage guard refuses unprepared regions and reports boundary', () =>
  verifying({isDrivable: (x,z) => z > -20 && Math.abs(x) < 30}, bike => {
    const edge = run(bike, 6, accelerate);
    assert.ok(edge.atBoundary && edge.z > -20 && edge.z < -19.9 && edge.speed < .1);
    const safe = bike.recover({x:0,z:-200,heading:0});
    assert.ok(!safe.atBoundary && safe.z === 0);
  }));

test('contact sampling climbs a measured grade and reduces uphill acceleration', async () => {
  let level, hill;
  await verifying({}, bike => { level = run(bike, 4, accelerate); });
  await verifying({heightAt:(_x,z) => -z * 0.075}, bike => { hill = run(bike, 4, accelerate); });
  assert.ok(hill.y > 2 && hill.grounded);
  assert.ok(Math.abs(hill.y - (-hill.z * .075 + .82)) < .2);
  assert.ok(hill.speed < level.speed - .5);
});

test('assisted preset reduces top speed and a wet grip setting increases stopping distance', async () => {
  let assist, sim, dry, wet;
  await verifying({preset:'assisted'}, bike => { assist = run(bike, 17, accelerate); });
  await verifying({preset:'simulation'}, bike => { sim = run(bike, 17, accelerate); });
  const stoppingDistance = (bike, grip) => {
    const before = run(bike, 3, accelerate);
    bike.setSurfaceGrip(grip);
    const after = run(bike, 4, stop);
    return before.z - after.z;
  };
  await verifying({}, bike => { dry = stoppingDistance(bike, 1); });
  await verifying({}, bike => { wet = stoppingDistance(bike, 0.55); });
  assert.ok(assist.speed < sim.speed - 1);
  assert.ok(wet > dry + 3);
});

test('digital brake pressure ramps instead of snapping and transfers load to the front', () =>
  verifying({}, bike => {
    const before = run(bike, 3, accelerate);
    const initial = run(bike, .05, stop);
    const settled = run(bike, .35, stop);
    assert.ok(initial.brakePressure > .2 && initial.brakePressure < .65);
    assert.ok(settled.brakePressure > .93 && settled.frontLoad > .63);
    assert.ok(settled.frontLoad - before.frontLoad > .24);
    assert.ok(settled.pitch < -.02 && settled.frontCompression > settled.rearCompression);
    const released = run(bike, .3, idle);
    assert.ok(released.brakePressure < .02);
  }));

test('simultaneously cornering and braking takes more road than upright braking', async () => {
  const sampleStop = async (steer) => {
    let distance = 0, slip = 0;
    await verifying({}, bike => {
      let state = run(bike, 3, accelerate);
      for (let i = 0; i < 240 && state.speed > .07; i++) {
        bike.update(1 / 60, {...stop, steer});
        const next = bike.getState();
        distance += Math.hypot(next.x - state.x, next.z - state.z);
        slip = Math.max(slip, next.tireSlip);
        state = next;
      }
      assert.ok(state.speed <= .07);
    });
    return {distance, slip};
  };
  const straight = await sampleStop(0), turning = await sampleStop(.9);
  assert.ok(turning.distance - straight.distance > 1.5);
  assert.ok(turning.slip > straight.slip + .15);
});

test('local surface grip affects stopping; samples are bounded and combine with weather', async () => {
  let queries = 0, wetLoose, wetRoad;
  const speedAfterOneSecond = bike => {
    run(bike, 3, accelerate);
    bike.setSurfaceGrip(.70);
    return run(bike, 1, stop).speed;
  };
  await verifying({surfaceGripAt: (_x, z) => {
    queries++;
    return z < -18 ? .66 : 1;
  }}, bike => { wetLoose = speedAfterOneSecond(bike); });
  await verifying({}, bike => { wetRoad = speedAfterOneSecond(bike); });
  assert.ok(queries >= 154 && queries <= 162, 'two wheel samples at about 20 Hz for 4 seconds');
  assert.ok(wetLoose > wetRoad + 1.5);
});

test('recovering on a grade preserves geometric pitch and clears the brake and slip state', () =>
  verifying({heightAt: (_x,z) => -.075 * z}, bike => {
    run(bike, 3, accelerate);
    const braking = run(bike, .5, {...stop, steer:.5});
    assert.ok(braking.brakePressure > .9);
    const reset = bike.recover();
    assert.ok(Math.abs(reset.pitch - Math.atan(.075)) < .00001);
    assert.equal(reset.tireSlip, 0);
    assert.equal(reset.brakePressure, 0);
  }));

test('sideways scrub does not add to wheel roll', () =>
  verifying({preset:'simulation'}, bike => {
    run(bike,3,accelerate);
    bike.setSurfaceGrip(.35);
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    let before=bike.getState(),total=0,forward=0,roll=0;
    for(let i=0;i<360;i++){
      bike.update(1/120,{...accelerate,steer:1});
      const after=bike.getState();
      const h=before.heading+wrap(after.heading-before.heading)*.5, dx=after.x-before.x, dz=after.z-before.z;
      total+=Math.hypot(dx,dz);forward+=dx*Math.sin(h)-dz*Math.cos(h);
      roll+=wrap(after.wheelAngle-before.wheelAngle)*.325;
      before=after;
    }
    assert.ok(total-forward>.04);
    assert.ok(Math.abs(roll-forward)<1e-5,[roll,forward]);
  }));

const back={...idle,reverse:1};
const unwrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
test('dedicated foot-paddling reverses steering and wheel roll; tightly capped, independent of brake',()=>verifying({},bike=>{
  const brakeOnly=run(bike,2,stop);
  assert.ok(!brakeOnly.reversing&&brakeOnly.z===0);
  let prev=bike.getState(),roll=0;
  for(let i=0;i<240;i++){
   bike.update(1/120,back);
   const next=bike.getState();roll+=unwrap(next.wheelAngle-prev.wheelAngle)*.325;prev=next;
  }
  assert.ok(prev.reversing&&prev.z>2&&prev.speed>1.55&&prev.speed<1.652);
  assert.ok(Math.abs(roll+prev.z)<1e-4);
  const turn=run(bike,1,{...back,steer:.8});assert.ok(turn.reversing&&turn.heading<-.12);
  assert.ok(!run(bike,1,idle).reversing);
}));
test('reverse does not override acceleration or braking; the street boundary and recover remain intact',()=>verifying({isDrivable:(_x,z)=>z<2},bike=>{
  const forward=run(bike,1,{...accelerate,reverse:1});assert.ok(forward.z<0&&!forward.reversing);
  const coasting=run(bike,.15,back);assert.ok(coasting.z<forward.z&&!coasting.reversing);
  bike.recover();
  const moving=run(bike,.75,back);const brake=run(bike,.75,{...back,brake:1});
  assert.ok(brake.z>moving.z&&brake.z-moving.z<.45&&!brake.reversing&&brake.speed<.025);
  const edge=run(bike,3,back);assert.ok(edge.atBoundary&&edge.z<2&&edge.z>1.97&&edge.speed<.03);
  assert.equal(run(bike,1,back).wheelAngle,edge.wheelAngle);
  const reset=bike.recover();assert.ok(!reset.reversing&&reset.speed===0&&reset.wheelAngle===0);
}));

const combo={...idle,brakeThenReverse:true};
test('held S brakes a rolling bike first and waits at a standstill',()=>verifying({},bike=>{
 let prior=run(bike,3,accelerate),still=0,sawReverse=false;
 assert.ok(prior.speed>10);
 for(let i=0;i<720;i++){
   bike.update(1/120,combo);
   const next=bike.getState();
   if(next.reversing){assert.ok(still>=25 && next.z>prior.z);sawReverse=true;break;}
   if(next.speed<=.035)still++;
   else {still=0;assert.ok(next.z<=prior.z+1e-5);}
   prior=next;
 }
 assert.ok(sawReverse);
 const back=run(bike,1,combo);
 assert.ok(back.reversing&&back.speed<1.65&&back.z>prior.z);
 const released=run(bike,1,idle);
 assert.ok(!released.reversing&&released.speed<.03);
}));
test('taps, recovery, input reset and hard brakes cannot inherit a reverse hold',()=>verifying({},bike=>{
 assert.ok(!run(bike,.1,combo).reversing);
 run(bike,.01,idle);
 assert.ok(!run(bike,.14,combo).reversing);
 bike.clearBrakeReverseHold();
 assert.ok(!run(bike,.16,combo).reversing);
 bike.recover();
 assert.ok(!run(bike,.16,combo).reversing);
 assert.ok(!run(bike,1,{...combo,brake:1}).reversing);
 assert.ok(!run(bike,.14,combo).reversing);
 assert.ok(!run(bike,1,{...combo,throttle:1}).reversing);
 bike.recover();
 assert.ok(!run(bike,2,stop).reversing&&bike.getState().z===0);
 assert.ok(run(bike,.75,{...idle,reverse:1}).reversing);
}));

test('reports attempted divider contact briefly, then clears while backing away',()=>verifying({
    movementBlockAt:(_x,z)=>z < -5?'divider':null,
  },bike=>{
    const hit=run(bike,3,accelerate);
    assert.ok(hit.atBoundary&&hit.blockedBy==='divider'&&hit.z> -5);
    assert.equal(run(bike,.18,stop).blockedBy,'divider');
    const retreat=run(bike,.8,{...idle,reverse:1});
    assert.ok(retreat.reversing&&retreat.z>hit.z+.15&&!retreat.blockedBy);
    assert.equal(bike.recover().blockedBy,null);
  }));
test('keeps road edge, true limit, missing tiles, metro and traffic separate',async()=>{
  for(const reason of ['road-edge','city-limit','loading','unavailable','metro-support','traffic']){
    let loaded=false;
    await verifying({movementBlockAt:(_x,z)=>z < -4&&!loaded?reason:null},bike=>{
      const hit=run(bike,2,accelerate);
      assert.equal(hit.blockedBy,reason);assert.ok(hit.z> -4);
      loaded=true;
      const pass=run(bike,.8,accelerate);
      assert.ok(pass.z< -4 && pass.blockedBy===null);
    });
  }
});

test('slow mounts climb footpaths and dividers and cap speed',async()=>{
 for(const kind of ['footpath','divider']){
  const edge=-1,h=kind==='divider'?.17:.12,max=kind==='divider'?3.8:5.5;
  await verifying({movementContactAt:(_x,z)=>({blockedBy:null,surface:z<edge?{kind,curbHeight:h}:{kind:'road'}}),heightAt:(_x,z)=>z<edge?h:0},bike=>{
   const p=run(bike,5,accelerate);assert.ok(p.z<edge-6&&p.rideSurface===kind&&!p.crashed&&p.speed<max+.01);
   assert.ok(Math.abs(p.y-(.82+h))<.08);
  });
 }
});
test('fast direct curb impact crashes; a shallow approach mounts and slows',async()=>{
 const edge=-17;
 async function runOne(normal){
  const crosses=(x,z)=>x*normal[0]+(z-edge)*normal[1]<0;let state;
  await verifying({movementContactAt:(x,z)=>({blockedBy:null,surface:crosses(x,z)?{kind:'footpath',curbHeight:.18}:{kind:'road'}}),heightAt:(x,z)=>crosses(x,z)?.18:0},bike=>{state=run(bike,5,accelerate);});return state;
 }
 const direct=await runOne([0,1]),shallow=await runOne([.96,.28]);
 assert.ok(direct.crashed&&direct.impactSpeed>7&&direct.z>edge&&direct.speed===0);
 assert.ok(!shallow.crashed&&shallow.z<edge-5&&shallow.rideSurface==='footpath'&&shallow.speed<5.6);
});
test('solids crash with explicit recovery only; map limits never crash',async()=>{
 for(const reason of ['divider','metro-support','traffic','rail-guard','city-limit','unavailable','road-edge','loading']){
  const solid=['divider','metro-support','traffic','rail-guard'].includes(reason);
  await verifying({movementContactAt:(_x,z)=>({blockedBy:z<-17?reason:null,normal:[0,1]})},bike=>{
   const hit=run(bike,4,accelerate);assert.ok(hit.z>-17&&hit.speed===0);assert.equal(hit.crashed,solid,reason);assert.equal(hit.blockedBy,reason);
   if(solid){assert.ok(hit.impactSpeed>=5.7);assert.deepEqual(run(bike,1,{...idle,reverse:1,steer:1}),hit);
    const reset=bike.recover();assert.ok(!reset.crashed&&reset.impactSpeed===0&&reset.z===0);assert.ok(run(bike,.8,accelerate).z<-.6);}
  });
 }
});

test('traffic crash uses relative approach speed, not road speed alone',async()=>{
 for(const speed of [0,9.5]){
  await verifying({movementContactAt:(_x,z)=>({blockedBy:z<-17?'traffic':null,normal:[0,1],obstacleVelocity:[0,-speed]})},bike=>{
   // Stop at first impact; a full stop next to a moving car is not a second impact.
   let hit;
   for(let i=0;i<480;i++){bike.update(1/120,accelerate);const s=bike.getState();if(s.atBoundary){hit=s;break;}}
   assert.ok(hit); assert.equal(hit.crashed,speed===0);
  });
 }
});

test('no-crash mode prevents wipeouts at a curb or solid obstacle',async()=>{
 await verifying({crashes:false,movementContactAt:(_x,z)=>z<-50?{blockedBy:'divider',normal:[0,1]}:
   {blockedBy:null,surface:z<-16?{kind:'divider',curbHeight:.20,normal:[0,1]}:{kind:'road'}},
   heightAt:(_x,z)=>z<-16?.20:0},bike=>{
  const p=run(bike,11,accelerate);
  assert.equal(p.crashed,false);
  assert.ok(p.z< -35,'direct impact does not leave the rider stuck or in a crash state');
  assert.ok(p.z> -50,'solid obstacles still stop the bike');
 });
});

test('recovery keeps world position, heading and lower/upper deck reference',async()=>{
 for(const direction of [-1,1]){
  await verifying({
    heightAt:(_x,z,referenceY)=>referenceY===undefined&&z<-2?0:direction*Math.min(4,Math.max(0,-z/6)),
    movementContactAt:()=>({blockedBy:null,surface:{kind:'road'}}),
  },bike=>{
   run(bike,4,accelerate);
   const before=bike.getState(),after=bike.recoverHere();
   assert.ok(before.z< -9);
   assert.equal(after.x,before.x);assert.equal(after.z,before.z);
   assert.ok(Math.abs(after.heading-before.heading)<1e-8);assert.equal(after.speed,0);
   assert.ok(Math.abs(after.y-before.y)<.43,'selected surface level survived recovery');
   assert.equal(bike.recover().z,0,'selecting a start can still reset to the saved spawn');
  });
 }
});

test('full throttle climbs a clear wet ground-to-median seam from walking pace',async()=>{
 for(const preset of ['balanced','simulation','assisted','arcade']){
  const edge=-.2,step=z=>z<edge?{height:.237,kind:'divider',curbHeight:.237}:{height:-.12,kind:'ground'};
  await verifying({crashes:false,preset,
   movementContactAt:(_x,z)=>({blockedBy:null,surface:step(z)}),
   heightAt:(_x,z)=>step(z).height,surfaceGripAt:()=>.72},bike=>{
   bike.setSurfaceGrip(.71);
   const reached=run(bike,7,accelerate);
   assert.ok(reached.z<-12,'bike must ride past the climb rather than creeping at near-zero speed');
   assert.equal(reached.rideSurface,'divider');
   assert.ok(!reached.crashed);
  });
 }
});

test('no-crash contacts with actual solids skip the expensive impact probes',async()=>{
 let reads=0;
 await verifying({crashes:false,movementContactAt:(_x,z)=>{
  reads++;return {blockedBy:z<-4?'building':null};
 }},bike=>{
  const p=run(bike,4,accelerate);
  assert.ok(p.z>-4&&p.speed<.03&&!p.crashed);
  assert.ok(reads<1500,'blocked contact does not scan for crash normals each fixed step');
 });
});

test('a rejected location change preserves the current moving pose and stored recovery origin',async()=>{
 const bike=await createMotorcycle({spawn,movementContactAt:(x)=>({blockedBy:x>50?'building':null})});
 try{
  const before=run(bike,2,accelerate);
  assert.ok(before.z < -1 && before.speed>0);
  const rejected=bike.tryRelocate({x:100,z:10,heading:1});
  assert.equal(rejected.ok,false);assert.equal(rejected.reason,'building');
  assert.deepEqual(rejected.pose,before);assert.deepEqual(bike.getState(),before);
  const invalid=bike.tryRelocate({x:NaN,z:1,heading:0});
  assert.equal(invalid.ok,false);assert.equal(invalid.reason,'invalid-spawn');assert.deepEqual(bike.getState(),before);
  const allowed=bike.tryRelocate({x:12,z:8,heading:Math.PI/2});
  assert.equal(allowed.ok,true);assert.equal(allowed.pose.x,12);assert.equal(allowed.pose.z,8);assert.equal(allowed.pose.speed,0);
  run(bike,1,accelerate);
  assert.equal(bike.tryRelocate({x:100,z:10,heading:0}).ok,false);
  const previous=bike.recover();assert.equal(previous.x,12);assert.equal(previous.z,8);
 }finally{bike.dispose();}
});
test('relocation rejection exposes each dynamic contact reason without modifying the pose',async()=>{
 let reason=null;const bike=await createMotorcycle({spawn,movementContactAt:(x)=>({blockedBy:x>10?reason:null})});
 try{
  for(const block of ['loading','unavailable','traffic','divider','rail-guard','city-limit']){
   reason=block;const before=bike.getState();const result=bike.tryRelocate({x:20,z:0,heading:0});
   assert.equal(result.ok,false);assert.equal(result.reason,block);assert.deepEqual(bike.getState(),before);
  }
  reason=null;assert.equal(bike.tryRelocate({x:20,z:0,heading:0}).ok,true);
 }finally{bike.dispose();}
});

test('releasing drive ownership keeps pose and momentum but removes residual motor force on resume',async()=>{
 for(const roadster of [false,true])await verifying({roadster},bike=>{
  const moving=run(bike,1,accelerate);
  assert.ok(moving.speed>1);
  bike.releaseDriveInput();
  assert.deepEqual(bike.getState(),moving);
  const coasting=run(bike,.25,idle);
  assert.ok(coasting.speed<moving.speed,'old smoothed gas must not accelerate after resume');
  assert.ok(coasting.z<moving.z,'normal momentum remains');
  assert.ok(run(bike,.5,accelerate).speed>coasting.speed);
 });
});
