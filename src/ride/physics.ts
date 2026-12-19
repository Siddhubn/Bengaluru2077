import RAPIER from '@dimforge/rapier3d-compat';

export type BikePreset = 'arcade' | 'balanced' | 'simulation' | 'assisted';
export type BikeInput = { throttle: number; brake: number; steer: number };
export type BikeSpawn = { x: number; z: number; heading: number };
export type BikeObstacle = { x: number; z: number; width: number; depth: number; height: number; heading?: number };
export type BikePose = BikeSpawn & {
  y: number; speed: number; lean: number; steer: number; wheelAngle: number;
  frontCompression: number; rearCompression: number; grounded: boolean;
  rpm: number; gear: number; atBoundary: boolean;
};
export type BikeOptions = {
  spawn: BikeSpawn;
  heightAt?: (x: number, z: number) => number;
  /** Must return false if collision/geo data are absent or the gameplay boundary was reached. */
  isDrivable?: (x: number, z: number) => boolean;
  obstacles?: BikeObstacle[];
  preset?: BikePreset;
};

const presets = {
  arcade: { motor: 8.0, limit: 24, maxSteer: 0.63, grip: 15, stop: 10, lean: 0.62, response: 10 },
  balanced: { motor: 7.0, limit: 24, maxSteer: 0.56, grip: 12, stop: 9, lean: 0.68, response: 8 },
  simulation: { motor: 6.5, limit: 26, maxSteer: 0.53, grip: 8, stop: 7.8, lean: 0.77, response: 6 },
  assisted: { motor: 6.4, limit: 17, maxSteer: 0.62, grip: 18, stop: 9, lean: 0.48, response: 9 },
} satisfies Record<BikePreset, Record<string, number>>;

export const BIKE_STEP = 1 / 120;
const MAX_STEPS = 12;
const GRAVITY = 9.81;
const RIDE_HEIGHT = 0.82;
const WHEEL_RADIUS = 0.325;
const HALF_WHEELBASE = 0.7;
const GEAR_CEILINGS = [8.4, 13.4, 18.4, 23.1, 28, 35];
const TAU = Math.PI * 2;
let wasm: Promise<void> | undefined;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const control = (value: number, min: number, max: number) => Number.isFinite(value) ? clamp(value, min, max) : 0;
const smooth = (value: number, to: number, rate: number) => value + (to - value) * (1 - Math.exp(-rate * BIKE_STEP));
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export async function createMotorcycle(options: BikeOptions) {
  wasm ??= RAPIER.init().catch((error: unknown) => { wasm = undefined; throw error; });
  await wasm;
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = BIKE_STEP;
  const height = (x: number, z: number) => {
    const y = options.heightAt?.(x, z) ?? 0;
    return Number.isFinite(y) ? y : 0;
  };
  const allowed = options.isDrivable ?? (() => true);
  let spawn = { ...options.spawn };
  let preset: BikePreset = options.preset ?? 'balanced';
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, height(spawn.x, spawn.z) + RIDE_HEIGHT, spawn.z)
      .setCanSleep(false).setCcdEnabled(true).lockRotations()
  );
  world.createCollider(RAPIER.ColliderDesc.capsule(0.15, 0.33).setMass(185).setFriction(0.35), body);
  for (const obstacle of options.obstacles ?? []) {
    const {x, z, width, depth, height: h, heading = 0} = obstacle;
    if (![x, z, width, depth, h, heading].every(Number.isFinite) || Math.min(width, depth, h) <= 0) continue;
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, h / 2, depth / 2)
      .setTranslation(x, height(x, z) + h / 2, z)
      .setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) })
      .setFriction(0.35));
  }

  let heading = wrap(spawn.heading);
  let lean = 0, steer = 0, wheelAngle = 0, frontCompression = 0, rearCompression = 0;
  let throttle = 0, rpm = 1150, gear = 1;
  let grounded = true, atBoundary = false, pending = 0, surfaceGrip = 1, disposed = false;

  function sample(): BikePose {
    const {x, y, z} = body.translation();
    const v = body.linvel();
    return { x, y, z, heading, speed: Math.hypot(v.x, v.z), lean, steer,
      wheelAngle, frontCompression, rearCompression, grounded, rpm, gear, atBoundary };
  }

  let prev = sample();
  let next = prev;

  function recover(newSpawn?: BikeSpawn): BikePose {
    if (disposed) return next;
    if (newSpawn && [newSpawn.x, newSpawn.z, newSpawn.heading].every(Number.isFinite) && allowed(newSpawn.x, newSpawn.z)) {
      spawn = { ...newSpawn };
    }
    body.setTranslation({ x: spawn.x, y: height(spawn.x, spawn.z) + RIDE_HEIGHT, z: spawn.z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    heading = wrap(spawn.heading);
    lean = steer = wheelAngle = frontCompression = rearCompression = throttle = pending = 0;
    rpm = 1150; gear = 1; grounded = true; atBoundary = false;
    return prev = next = sample();
  }

  function step(input: BikeInput) {
    const tune = presets[preset];
    const priorPosition = body.translation();
    const priorVelocity = body.linvel();
    const hx = Math.sin(heading), hz = -Math.cos(heading);
    const rx = -hz, rz = hx;
    const speed = Math.max(0, priorVelocity.x * hx + priorVelocity.z * hz);
    const lateral = priorVelocity.x * rx + priorVelocity.z * rz;
    throttle = smooth(throttle, control(input.throttle, 0, 1), 8);
    const brake = control(input.brake, 0, 1);
    if (gear < GEAR_CEILINGS.length && speed > GEAR_CEILINGS[gear - 1]) gear++;
    if (gear > 1 && speed < GEAR_CEILINGS[gear - 2] - 2.0) gear--;
    const gearFraction = clamp(speed / GEAR_CEILINGS[gear - 1], 0, 1.06);
    rpm = smooth(rpm, 1150 + 6700 * Math.pow(gearFraction, 0.68) + 800 * throttle * (1 - clamp(gearFraction, 0, 1)), 12);

    const frontGround = height(priorPosition.x + hx * HALF_WHEELBASE, priorPosition.z + hz * HALF_WHEELBASE);
    const rearGround = height(priorPosition.x - hx * HALF_WHEELBASE, priorPosition.z - hz * HALF_WHEELBASE);
    const roadHeight = (frontGround + rearGround) * 0.5;
    const frontGap = priorPosition.y - frontGround - RIDE_HEIGHT;
    const rearGap = priorPosition.y - rearGround - RIDE_HEIGHT;
    const frontContact = frontGap < 0.19;
    const rearContact = rearGap < 0.19;
    grounded = frontContact || rearContact;
    const spring = (gap: number, contact: boolean) =>
      contact ? clamp(GRAVITY + (-gap * 125) - priorVelocity.y * 16, 0, 46) : 0;
    const support = (spring(frontGap, frontContact) + spring(rearGap, rearContact)) * 0.5;
    frontCompression = smooth(frontCompression, frontContact ? clamp(0.035 - frontGap + 0.06 * brake, 0, 0.16) : 0, 15);
    rearCompression = smooth(rearCompression, rearContact ? clamp(0.035 - rearGap + 0.045 * throttle, 0, 0.16) : 0, 15);

    const torque = 0.67 + 0.33 * Math.sin(Math.PI * clamp(gearFraction, 0.08, 1) * 0.83);
    const motor = rearContact ? tune.motor * torque * throttle * Math.max(0.43, 1.08 - 0.11 * gear) * (1 - brake * 0.9) : 0;
    const aero = speed > 0.015 ? (0.25 + (1 - throttle) * 0.65 + 0.006 * speed * speed) : 0;
    const stopForce = grounded ? tune.stop * brake * surfaceGrip : 0;
    const grade = clamp((frontGround - rearGround) / (HALF_WHEELBASE * 2), -0.35, 0.35) * GRAVITY;
    const nextSpeed = (speed < 0.14 && throttle < 0.015) ? 0 :
      clamp(speed + (motor - aero - stopForce - (grounded ? grade : 0)) * BIKE_STEP, 0, tune.limit);

    const requestedSteer = control(input.steer, -1, 1) * tune.maxSteer / (1 + speed * 0.10);
    steer = smooth(steer, requestedSteer, tune.response);
    const yaw = grounded ? clamp(nextSpeed * Math.tan(steer) / (2 * HALF_WHEELBASE), -1.35, 1.35)
      / (1 + Math.pow(speed / 20, 2)) : 0;
    const tireGrip = grounded ? tune.grip * surfaceGrip : 0.8;
    const forceCut = 0.88 + 0.12 * surfaceGrip;
    const nextHeading = wrap(heading + yaw * BIKE_STEP * forceCut);
    lean = smooth(lean, clamp(Math.atan2(yaw * speed, GRAVITY), -tune.lean, tune.lean), 7);
    const drift = lateral * Math.exp(-BIKE_STEP * tireGrip);
    const fx = Math.sin(nextHeading), fz = -Math.cos(nextHeading);
    const vx = fx * nextSpeed - fz * drift, vz = fz * nextSpeed + fx * drift;
    const px = priorPosition.x + vx * BIKE_STEP, pz = priorPosition.z + vz * BIKE_STEP;
    const moving = Math.hypot(vx, vz) > 0.015;
    atBoundary = moving && !allowed(px, pz);
    if (!atBoundary) heading = nextHeading;
    else if (speed < 0.7 && Math.abs(steer) > 0.04 && throttle > 0.10)
      heading = wrap(heading + steer * 1.65 * BIKE_STEP); // low-speed pivot assist at a blocked edge

    // Correct only extreme penetration after an abrupt height-data seam. The ordinary road
    // support is a pair of spring/damper contacts; Rapier integrates gravity every fixed step.
    if (priorPosition.y < roadHeight + 0.32) {
      body.setTranslation({ x: priorPosition.x, y: roadHeight + 0.55, z: priorPosition.z }, true);
    }
    body.setLinvel({ x: atBoundary ? 0 : vx, y: priorVelocity.y + support * BIKE_STEP, z: atBoundary ? 0 : vz }, true);
    world.step();
    const after = body.translation();
    // Collision resolution can shift the chassis a few centimetres. Recheck coverage afterwards.
    if (!allowed(after.x, after.z) && allowed(priorPosition.x, priorPosition.z)) {
      const corrected = body.linvel();
      body.setTranslation({x: priorPosition.x, y: after.y, z: priorPosition.z}, true);
      body.setLinvel({x: 0, y: corrected.y, z: 0}, true);
      atBoundary = true;
    }
    wheelAngle = (wheelAngle + Math.hypot(after.x - priorPosition.x, after.z - priorPosition.z) / WHEEL_RADIUS) % TAU;
  }

  function update(seconds: number, input: BikeInput): BikePose {
    if (disposed) return next;
    pending += Number.isFinite(seconds) ? clamp(seconds, 0, BIKE_STEP * MAX_STEPS) : 0;
    let iterations = 0;
    while (pending + 1e-10 >= BIKE_STEP && iterations++ < MAX_STEPS) {
      prev = next;
      step(input);
      next = sample();
      pending = Math.max(0, pending - BIKE_STEP);
    }
    const t = clamp(pending / BIKE_STEP, 0, 1);
    return { ...next, x: mix(prev.x, next.x, t), y: mix(prev.y, next.y, t), z: mix(prev.z, next.z, t),
      speed: mix(prev.speed, next.speed, t), heading: wrap(prev.heading + wrap(next.heading - prev.heading) * t),
      wheelAngle: prev.wheelAngle + wrap(next.wheelAngle - prev.wheelAngle) * t,
      lean: mix(prev.lean, next.lean, t), steer: mix(prev.steer, next.steer, t),
      frontCompression: mix(prev.frontCompression, next.frontCompression, t),
      rearCompression: mix(prev.rearCompression, next.rearCompression, t) };
  }

  return {
    update, recover,
    getState: () => next,
    setPreset: (name: BikePreset) => { if (Object.prototype.hasOwnProperty.call(presets, name)) preset = name; },
    setSurfaceGrip: (coefficient: number) => { if (Number.isFinite(coefficient)) surfaceGrip = clamp(coefficient, 0.35, 1); },
    dispose: () => { if (!disposed) { disposed = true; world.free(); } },
  };
}

export type Motorcycle = Awaited<ReturnType<typeof createMotorcycle>>;
