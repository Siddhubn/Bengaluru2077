import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotorcycle } from './src/ride/physics.ts';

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
