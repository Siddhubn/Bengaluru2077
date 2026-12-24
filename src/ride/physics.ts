import RAPIER from '@dimforge/rapier3d-compat';
import {roadsterSpec,roadsterDrivetrain,targetRoadsterGear,roadsterResistance,ROADSTER_MAX_SPEED} from './roadster-dynamics';

export type RideBlockReason='city-limit'|'road-edge'|'loading'|'unavailable'|'divider'|'metro-support'|'road-support'|'traffic'|'rail-guard'|'building'|'water';
export type BikeSurfaceKind='road'|'footpath'|'divider'|'ground';
export type BikeMovementContact={blockedBy:RideBlockReason|null;normal?:readonly[number,number];obstacleVelocity?:readonly[number,number];recoveryLayer?:number;surface?:{kind:BikeSurfaceKind;curbHeight?:number;normal?:readonly[number,number]}};
export type BikePreset = 'arcade' | 'balanced' | 'simulation' | 'assisted';
export type BikeInput = { throttle: number; brake: number; steer: number; reverse?: number; brakeThenReverse?:boolean };
export type BikeSpawn = { x: number; z: number; heading: number };
export type RideRelocation = {ok:true;pose:BikePose}|{ok:false;pose:BikePose;reason:RideBlockReason|'invalid-spawn'|'disposed'};
export type BikeObstacle = { x: number; z: number; width: number; depth: number; height: number; heading?: number };
export type BikePose = BikeSpawn & {
  y: number; speed: number; lean: number; steer: number; wheelAngle: number; frontWheelAngle: number;
  frontCompression: number; rearCompression: number; grounded: boolean;
  rpm: number; gear: number; atBoundary: boolean; reversing: boolean; blockedBy:RideBlockReason|null;
  crashed:boolean;impactSpeed:number;rideSurface:BikeSurfaceKind;
  /** Radians, positive nose-up. Other values are normalized estimates (0–1). */
  pitch: number; frontLoad: number; brakePressure: number; tireSlip: number;
};
export type BikeOptions = {
  spawn: BikeSpawn;
  heightAt?: (x: number, z: number, referenceY?:number) => number;
  /** Relative dry grip by world position; a value of 1 is ordinary paved road. */
  surfaceGripAt?: (x: number, z: number, referenceY?:number) => number;
  /** Must return false if collision/geo data are absent or the gameplay boundary was reached. */
  isDrivable?: (x: number, z: number, referenceY?:number) => boolean;
  movementBlockAt?: (x:number,z:number,referenceY?:number)=>RideBlockReason|null;
  movementContactAt?:(x:number,z:number,referenceY?:number)=>BikeMovementContact;
  obstacles?: BikeObstacle[];
  preset?: BikePreset;
  crashes?: boolean;
  roadster?: boolean;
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
const COM_HEIGHT = 0.58;
const BACKING_LIMIT=1.65, BACKING_START_SPEED=.16, BACKING_ACCELERATION=1.35, BACKING_DECELERATION=3.4;
const BRAKE_REVERSE_DWELL=.22;
const SOLID_STRIKE_SPEED=5.7;
const solidBarrier=(r:RideBlockReason|null)=>r==='divider'||r==='metro-support'||r==='road-support'||r==='traffic'||r==='rail-guard'||r==='building';
const surfaceTune={road:{grip:1,limit:Infinity,drag:0},footpath:{grip:.82,limit:5.5,drag:.25},divider:{grip:.64,limit:3.8,drag:.53},ground:{grip:.69,limit:8.4,drag:.46}} as const;
// Open ground is below the road datum. A legal .237 m median can be a
// .357 m change wheel-to-wheel, and must not be treated as a steep hill.
const MAX_RIDEABLE_SURFACE_STEP=.39;
const GRIP_SAMPLE_STEPS = 6;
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
  const height = (x: number, z: number, referenceY?:number) => {
    const y = options.heightAt?.(x, z, referenceY) ?? 0;
    return Number.isFinite(y) ? y : 0;
  };
  const blockAt=options.movementBlockAt??((x:number,z:number,y?:number):RideBlockReason|null=>options.isDrivable?.(x,z,y)===false?'road-edge':null);
  const contactAt=(x:number,z:number,y?:number):BikeMovementContact=>options.movementContactAt?.(x,z,y)??{blockedBy:blockAt(x,z,y)};
  const allowed=(x:number,z:number,y?:number)=>contactAt(x,z,y).blockedBy===null;
  function normalSpeed(x:number,z:number,y:number,vx:number,vz:number,hit:BikeMovementContact,curb=false){
    if(Math.hypot(vx,vz)<.03)return 0;
    let n=curb?hit.surface?.normal:hit.normal;
    if(!n&&options.movementContactAt){
      let nx=0,nz=0;
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a),p=contactAt(x+.36*c,z+.36*s,y);
        if(curb?!p.blockedBy&&p.surface?.kind===hit.surface?.kind:p.blockedBy===hit.blockedBy){nx+=c;nz+=s;}
      }
      n=[nx,nz];
    }
    const norm=n?Math.hypot(...n):0;
    return norm>1e-5&&n?Math.abs((vx*n[0]+vz*n[1])/norm):Math.hypot(vx,vz);
  }
  const wheelbase=options.roadster?roadsterSpec.wheelbase:HALF_WHEELBASE*2,halfWheelbase=wheelbase/2;
  const idle=options.roadster?roadsterSpec.idleRpm:1150;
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
  let lean = 0, steer = 0, wheelAngle = 0, frontWheelAngle = 0, frontCompression = 0, rearCompression = 0;
  let throttle = 0, rpm = idle, gear = 1, backing = false;
  let brakeReverseHold=0,shiftRemaining=0;
  let pitch = 0, frontLoad = 0.49, brakePressure = 0, tireSlip = 0;
  let frontRoadGrip = 1, rearRoadGrip = 1, gripSteps = 0;
  let crashed=false,impactSpeed=0,rideSurface:BikeSurfaceKind='road';
  let blockedBy:RideBlockReason|null=null,blockHold=0;
  let grounded = true, atBoundary = false, pending = 0, surfaceGrip = 1, disposed = false;

  function sample(): BikePose {
    const {x, y, z} = body.translation();
    const v = body.linvel();
    return { x, y, z, heading, speed: Math.hypot(v.x, v.z), lean, steer,
      wheelAngle, frontWheelAngle, frontCompression, rearCompression, grounded, rpm, gear, atBoundary,blockedBy,crashed,impactSpeed,rideSurface,reversing:backing && v.x*Math.sin(heading)-v.z*Math.cos(heading)<-.025,
      pitch, frontLoad, brakePressure, tireSlip };
  }

  let prev = sample();
  let next = prev;

  /** A user-selected start is a transaction: reject without altering either
   * the current pose or the stored recovery origin. Regular recovery keeps
   * its legacy reset semantics. */
  function tryRelocate(newSpawn:BikeSpawn):RideRelocation {
    if(disposed)return {ok:false,pose:next,reason:'disposed'};
    if(![newSpawn.x,newSpawn.z,newSpawn.heading].every(Number.isFinite))return {ok:false,pose:next,reason:'invalid-spawn'};
    const {blockedBy}=contactAt(newSpawn.x,newSpawn.z);
    if(blockedBy)return {ok:false,pose:next,reason:blockedBy};
    spawn={...newSpawn};
    return {ok:true,pose:settle(spawn)};
  }

  function recover(newSpawn?: BikeSpawn): BikePose {
    if (disposed) return next;
    if (newSpawn && [newSpawn.x, newSpawn.z, newSpawn.heading].every(Number.isFinite) && allowed(newSpawn.x, newSpawn.z)) {
      spawn = { ...newSpawn };
    }
    return settle(spawn);
  }

  function recoverHere():BikePose {
    if(disposed)return next;
    const p=body.translation(), y=p.y-RIDE_HEIGHT;
    const stuck=contactAt(p.x,p.z,y);
    // Stay put on a valid surface, including a flyover. If streamed-in
    // scenery now overlaps the rider, find the nearest clear position on
    // this level. Do not jump through missing data, traffic or city limits.
    if(stuck.blockedBy==='building'||stuck.blockedBy==='metro-support'||stuck.blockedBy==='road-support'||stuck.blockedBy==='divider'||stuck.blockedBy==='rail-guard'){
      for(const r of [.40,.75,1.2,1.8,2.5,3.4,4.5,5.5])for(let i=0;i<16;i++){
        const offset=heading+i*TAU/16, x=p.x+r*Math.sin(offset), z=p.z-r*Math.cos(offset);
        const candidate=contactAt(x,z,y);
        if(candidate.blockedBy||candidate.recoveryLayer!==stuck.recoveryLayer||Math.abs(height(x,z,y)-y)>.55)continue;
        for(const face of [heading,offset,wrap(heading+Math.PI)]){
          const next=contactAt(x+.65*Math.sin(face),z-.65*Math.cos(face),y);
          if(!next.blockedBy&&next.recoveryLayer===candidate.recoveryLayer)return settle({x,z,heading:face},y);
        }
      }
    }
    return settle({x:p.x,z:p.z,heading},y);
  }

  function settle(at:BikeSpawn,referenceY?:number):BikePose {
    const floor=height(at.x,at.z,referenceY);
    body.setTranslation({x:at.x,y:floor+RIDE_HEIGHT,z:at.z},true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    heading = wrap(at.heading);
    lean = steer = wheelAngle = frontWheelAngle = frontCompression = rearCompression = throttle = pending = 0;
    rpm = idle; gear = 1; shiftRemaining=0; grounded = true; atBoundary = backing = false; brakeReverseHold=0; blockedBy=null; blockHold=0; crashed=false; impactSpeed=0; rideSurface=contactAt(at.x,at.z,referenceY??floor).surface?.kind??'road';
    pitch = Math.atan2(
      height(at.x + Math.sin(heading) * halfWheelbase, at.z - Math.cos(heading) * halfWheelbase,referenceY) -
      height(at.x - Math.sin(heading) * halfWheelbase, at.z + Math.cos(heading) * halfWheelbase,referenceY), wheelbase);
    frontLoad = 0.49; brakePressure = 0; tireSlip = 0; gripSteps = 0;
    frontRoadGrip = 1; rearRoadGrip = 1;
    return prev = next = sample();
  }

  function step(input: BikeInput) {
    if(crashed)return;
    const tune=presets[preset],material=surfaceTune[rideSurface];
    const priorPosition = body.translation();
    const priorVelocity = body.linvel();
    const oldHeading = heading;
    const hx = Math.sin(heading), hz = -Math.cos(heading);
    const rx = -hz, rz = hx;
    const signedSpeed=priorVelocity.x*hx+priorVelocity.z*hz;
    const speed=Math.max(0,signedSpeed);
    const lateral = priorVelocity.x * rx + priorVelocity.z * rz;
    const accelerator=control(input.throttle,0,1),serviceBrake=control(input.brake,0,1);
    const combined=input.brakeThenReverse===true;
    const canArm=combined&&accelerator<.01&&serviceBrake<.01&&grounded;
    if(!canArm)brakeReverseHold=0;
    else if(brakeReverseHold<BRAKE_REVERSE_DWELL){
      brakeReverseHold=Math.hypot(priorVelocity.x,priorVelocity.z)<=.035?brakeReverseHold+BIKE_STEP:0;
    }
    const autoBacking=canArm&&brakeReverseHold>=BRAKE_REVERSE_DWELL;
    const brake=Math.max(serviceBrake,combined&&!autoBacking?1:0);
    const reverse=combined?(autoBacking?1:0):control(input.reverse??0,0,1);
    throttle=smooth(throttle,backing?0:accelerator,8);
    brakePressure = smooth(brakePressure, brake, brake > brakePressure ? 11 : 16);
    let mechanical:ReturnType<typeof roadsterDrivetrain>|undefined;
    let gearFraction=0;
    if(options.roadster){
      shiftRemaining=Math.max(0,shiftRemaining-BIKE_STEP);
      if(!backing&&shiftRemaining===0){
        const destinationGear=targetRoadsterGear(speed,throttle,gear);
        if(destinationGear!==gear){gear=destinationGear;shiftRemaining=.20;}
      }
      mechanical=roadsterDrivetrain(speed,throttle,gear,rpm,shiftRemaining,backing);
      rpm=smooth(rpm,mechanical.rpmTarget,shiftRemaining>0?14:10);
    }else{
      if (gear < GEAR_CEILINGS.length && speed > GEAR_CEILINGS[gear - 1]) gear++;
      if (gear > 1 && speed < GEAR_CEILINGS[gear - 2] - 2.0) gear--;
      gearFraction=clamp(speed / GEAR_CEILINGS[gear - 1], 0, 1.06);
      rpm=smooth(rpm,1150+6700*Math.pow(gearFraction,.68)+800*throttle*(1-clamp(gearFraction,0,1)),12);
    }

    const referenceY=priorPosition.y-RIDE_HEIGHT;
    const frontX = priorPosition.x + hx * halfWheelbase, frontZ = priorPosition.z + hz * halfWheelbase;
    const rearX = priorPosition.x - hx * halfWheelbase, rearZ = priorPosition.z - hz * halfWheelbase;
    if (options.surfaceGripAt && gripSteps-- <= 0) {
      const readGrip = (x: number, z: number) => {
        const value = options.surfaceGripAt!(x, z, referenceY);
        return Number.isFinite(value) ? clamp(value, 0.35, 1) : 1;
      };
      frontRoadGrip = readGrip(frontX, frontZ);
      rearRoadGrip = readGrip(rearX, rearZ);
      gripSteps = GRIP_SAMPLE_STEPS - 1;
    }
    const frontGrip = frontRoadGrip * surfaceGrip * material.grip, rearGrip = rearRoadGrip * surfaceGrip * material.grip;
    const roadGrip = (frontGrip + rearGrip) * 0.5;
    const frontGround = height(frontX, frontZ, referenceY), rearGround = height(rearX, rearZ, referenceY);
    const roadHeight = (frontGround + rearGround) * 0.5;
    const slope = clamp((frontGround - rearGround) / wheelbase, -0.35, 0.35);
    const frontGap = priorPosition.y - frontGround - RIDE_HEIGHT + Math.sin(pitch) * halfWheelbase;
    const rearGap = priorPosition.y - rearGround - RIDE_HEIGHT - Math.sin(pitch) * halfWheelbase;
    const frontContact = frontGap < 0.19;
    const rearContact = rearGap < 0.19;
    grounded = frontContact || rearContact;
    const canPaddle=reverse>0&&accelerator<.01&&brake<.01&&frontContact&&rearContact;
    if(!backing&&canPaddle&&Math.hypot(priorVelocity.x,priorVelocity.z)<=BACKING_START_SPEED){
      backing=true;throttle=0;gear=1;
    }else if(backing&&!canPaddle&&signedSpeed>=-.015)backing=false;
    const spring = (gap: number, contact: boolean) =>
      contact ? clamp(GRAVITY + (-gap * 125) - priorVelocity.y * 16, 0, 46) : 0;
    const support = (spring(frontGap, frontContact) + spring(rearGap, rearContact)) * 0.5;

    const requestedSteer = control(input.steer, -1, 1) * tune.maxSteer / (1 + speed * 0.10);
    steer = smooth(steer, requestedSteer, tune.response);
    const yawRequest = clamp(speed * Math.tan(steer) / wheelbase, -1.35, 1.35)
      / (1 + Math.pow(speed / 20, 2));
    // One tyre grip budget, split between turning and driving/braking. Lean is the
    // supported cornering acceleration, not just a visual mapping from keyboard input.
    const lateralCapacity = Math.max(0.2, roadGrip * GRAVITY * 1.05);
    const lateralUse = Math.min(0.86, Math.abs(yawRequest * speed) / lateralCapacity);
    const longitudinalShare = Math.sqrt(1 - lateralUse * lateralUse);
    const torque = 0.67 + 0.33 * Math.sin(Math.PI * clamp(gearFraction, 0.08, 1) * 0.83);
    const requestedMotor = (mechanical?mechanical.acceleration*tune.motor/7:tune.motor*torque*Math.max(.43,1.08-.11*gear))*throttle*(1-brakePressure*.94);
    const requestedBrake = tune.stop * brakePressure;
    const frontBudget = frontContact ? frontLoad * 1.20 * frontGrip * GRAVITY * longitudinalShare : 0;
    const rearBudget = rearContact ? (1 - frontLoad) * 1.20 * rearGrip * GRAVITY * longitudinalShare : 0;
    const frontBrake = Math.min(requestedBrake * 0.74, frontBudget);
    const rearBrake = Math.min(requestedBrake * 0.26, rearBudget);
    const motor = Math.min(requestedMotor, Math.max(0, (rearBudget - rearBrake) * 1.13));
    // Use the force that the road could actually support, not the requested lever
    // pressure; a slide on a weak surface does not transfer full dry-road load.
    const desiredLoad = clamp(0.49 + (frontBrake + rearBrake - motor) * COM_HEIGHT / (wheelbase * GRAVITY)
      - slope * COM_HEIGHT / wheelbase, 0.29, 0.78);
    frontLoad = smooth(frontLoad, grounded ? desiredLoad : 0.49, 9);
    const aggregateDemand = requestedMotor + requestedBrake;
    const unmetDemand = aggregateDemand > 0.01 ? Math.max(0, aggregateDemand - motor - frontBrake - rearBrake) / aggregateDemand : 0;
    tireSlip = smooth(tireSlip, grounded && speed > 1.1 ? clamp(Math.max(unmetDemand,
      Math.abs(lateral) / Math.max(1, speed) * 2), 0, 1) : 0, 11);
    const weightShift = frontLoad - 0.49;
    pitch = smooth(pitch, clamp((grounded ? Math.atan(slope) : 0) - weightShift * 0.17, -0.34, 0.34), 10);
    frontCompression = smooth(frontCompression, frontContact ? clamp(0.045 - frontGap + 0.29 * weightShift, 0, mechanical?roadsterSpec.frontTravel:.16) : 0, 15);
    rearCompression = smooth(rearCompression, rearContact ? clamp(0.045 - rearGap - 0.29 * weightShift, 0, mechanical?roadsterSpec.rearTravel:.16) : 0, 15);

    const aero = speed > .015 ? (mechanical ? roadsterResistance(speed)+mechanical.engineBrake : .25+(1-throttle)*.65+.006*speed*speed) : 0;
    // Two wheels on opposite sides of a short curb are not a long hill.
    // Keep the suspension/weight transfer, but don't stack hill drag on top
    // of the discrete impact when the rider crawls onto the new surface.
    const stepHeight=Math.abs(frontGround-rearGround);
    const spansCurb=options.movementContactAt&&grounded&&stepHeight>.045&&stepHeight<=MAX_RIDEABLE_SURFACE_STEP&&(()=>{
      const front=contactAt(frontX,frontZ,referenceY).surface?.kind??'road';
      const rear=contactAt(rearX,rearZ,referenceY).surface?.kind??'road';
      return front!==rear&&(front==='road'||rear==='road'||front==='ground'||rear==='ground');
    })();
    const grade = grounded ? slope * GRAVITY * (spansCurb?.24:1) : 0;
    const reverseSpeed=Math.max(0,-signedSpeed);
    const reverseTarget=canPaddle?BACKING_LIMIT*reverse:0;
    const nextSpeed=backing
      ? -clamp(reverseSpeed+clamp(reverseTarget-reverseSpeed,
          -(BACKING_DECELERATION+brakePressure*6)*BIKE_STEP,BACKING_ACCELERATION*BIKE_STEP),0,BACKING_LIMIT)
      : (speed<.14&&throttle<.015)?0:
        clamp(speed+(motor-aero-material.drag-frontBrake-rearBrake-grade)*BIKE_STEP,0,Math.min(mechanical?ROADSTER_MAX_SPEED:tune.limit,Math.max(material.limit,speed-3.2*BIKE_STEP)));
    const lowSpeedYaw = clamp(nextSpeed * Math.tan(steer) / wheelbase, -1.35, 1.35)
      / (1 + Math.pow(speed / 20, 2));
    const yawLimit = lateralCapacity * 0.88 / Math.max(1.3, speed);
    const yaw = grounded ? clamp(lowSpeedYaw, -yawLimit, yawLimit) : 0;
    const deltaHeading = yaw * BIKE_STEP;
    const nextHeading = wrap(heading + deltaHeading);
    lean = smooth(lean, clamp(Math.atan2(yaw * speed, GRAVITY), -tune.lean, tune.lean), 7);
    const damping = grounded ? tune.grip * roadGrip : 0.8;
    // Keep a little of the old travel direction as the chassis turns. With weaker
    // grip, that slip angle dissipates more slowly instead of snapping to heading.
    const drift = (lateral * Math.cos(deltaHeading) - (backing?signedSpeed:speed) * Math.sin(deltaHeading))
      * Math.exp(-BIKE_STEP * damping);
    const fx = Math.sin(nextHeading), fz = -Math.cos(nextHeading);
    const vx = fx * nextSpeed - fz * drift, vz = fz * nextSpeed + fx * drift;
    const px = priorPosition.x + vx * BIKE_STEP, pz = priorPosition.z + vz * BIKE_STEP;
    const moving = Math.hypot(vx, vz) > 0.015;
    // At the new asphalt ceiling each tick can cover ~28 cm. Sweep the
    // midpoint too, so crossing a thin solid obstacle cannot skip it.
    const sweep=!!mechanical&&Math.hypot(vx,vz)*BIKE_STEP>.20;
    const mx=(priorPosition.x+px)*.5,mz=(priorPosition.z+pz)*.5;
    const mid=sweep?contactAt(mx,mz,referenceY):null;
    const hitMid=!!mid?.blockedBy;
    const attempt=hitMid?mid:moving?contactAt(px,pz,referenceY):null;
    let attemptedBlock=attempt?.blockedBy??null;
    atBoundary=attemptedBlock!==null;
    const curb=attempt?.surface&&!attemptedBlock&&attempt.surface.kind!==rideSurface&&attempt.surface.kind!=='road'&&attempt.surface.kind!=='ground'&&contactAt(priorPosition.x,priorPosition.z,referenceY).surface?.kind!==attempt.surface.kind
      ? clamp((attempt.surface.curbHeight??(attempt.surface.kind==='divider'?.16:.11))-(rideSurface==='road'?0:contactAt(priorPosition.x,priorPosition.z,referenceY).surface?.curbHeight??0),0,.3):0;
    const strike=attempt&&options.movementContactAt&&((options.crashes!==false&&solidBarrier(attemptedBlock))||curb>=.045)
      ? normalSpeed(hitMid?mx:px,hitMid?mz:pz,referenceY,priorVelocity.x-(attempt.obstacleVelocity?.[0]??0),priorVelocity.z-(attempt.obstacleVelocity?.[1]??0),attempt,!attemptedBlock):0;
    if(options.crashes!==false&&strike>=(attemptedBlock?SOLID_STRIKE_SPEED:Math.max(5.15,9.15-14*curb))){
      crashed=true;impactSpeed=strike;blockedBy=attemptedBlock;blockHold=.65;
      throttle=0;rpm=0;backing=false;brakeReverseHold=0;lean=(Math.sign(lateral||steer)||1)*1.18;pitch=-.15;brakePressure=1;
      body.setLinvel({x:0,y:0,z:0},true);
      return;
    }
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
    let after = body.translation();
    // Collision resolution can shift the chassis a few centimetres. Recheck coverage afterwards.
    const actualContact=contactAt(after.x,after.z,referenceY), actualBlock=actualContact.blockedBy;
    if(actualBlock&&allowed(priorPosition.x,priorPosition.z,referenceY)){
      attemptedBlock??=actualBlock;
      const corrected = body.linvel();
      body.setTranslation({x: priorPosition.x, y: after.y, z: priorPosition.z}, true);
      body.setLinvel({x: 0, y: corrected.y, z: 0}, true);
      atBoundary = true;
      after = body.translation();
    }
    if(attemptedBlock){blockedBy=attemptedBlock;blockHold=.65;}
    else if(Math.hypot(after.x-priorPosition.x,after.z-priorPosition.z)>.00015||(blockHold=Math.max(0,blockHold-BIKE_STEP))===0){blockedBy=null;blockHold=0;}
    if(!actualBlock){
      if(curb>=.045&&attempt?.surface&&actualContact.surface?.kind===attempt.surface.kind&&actualContact.surface.kind!==rideSurface){
        const velocity=body.linvel();
        const normalFraction=Math.min(1,strike/Math.max(.15,Math.hypot(vx,vz)));
        const factor=1-clamp((.12+1.8*curb)*normalFraction,0,.58);
        body.setLinvel({x:velocity.x*factor,y:velocity.y+Math.min(.42,curb*strike*.52),z:velocity.z*factor},true);
      }
      rideSurface=actualContact.surface?.kind??'road';
    }
    // Sideways scrub does not roll the wheels around their axles. Use accepted chassis travel.
    const travelHeading = oldHeading + wrap(heading - oldHeading) * .5;
    const rolling = (after.x - priorPosition.x)*Math.sin(travelHeading) - (after.z - priorPosition.z)*Math.cos(travelHeading);
    wheelAngle = ((wheelAngle + rolling / (mechanical?roadsterSpec.rearRadius:WHEEL_RADIUS)) % TAU + TAU) % TAU;
    frontWheelAngle = ((frontWheelAngle + rolling / (mechanical?roadsterSpec.frontRadius:WHEEL_RADIUS)) % TAU + TAU) % TAU;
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
      frontWheelAngle: prev.frontWheelAngle + wrap(next.frontWheelAngle - prev.frontWheelAngle) * t,
      lean: mix(prev.lean, next.lean, t), steer: mix(prev.steer, next.steer, t),
      frontCompression: mix(prev.frontCompression, next.frontCompression, t),
      rearCompression: mix(prev.rearCompression, next.rearCompression, t),
      pitch: mix(prev.pitch, next.pitch, t), frontLoad: mix(prev.frontLoad, next.frontLoad, t),
      brakePressure: mix(prev.brakePressure, next.brakePressure, t), tireSlip: mix(prev.tireSlip, next.tireSlip, t) };
  }

  return {
    update, recover, tryRelocate, recoverHere, clearBrakeReverseHold:()=>{brakeReverseHold=0;},
    // A suspended ride keeps its momentum and pose, but a smoothed gas
    // lever must not continue applying motor force on the first resumed step.
    releaseDriveInput:()=>{throttle=0;brakeReverseHold=0;},
    getState: () => next,
    setPreset: (name: BikePreset) => { if (Object.prototype.hasOwnProperty.call(presets, name)) preset = name; },
    setSurfaceGrip: (coefficient: number) => { if (Number.isFinite(coefficient)) surfaceGrip = clamp(coefficient, 0.35, 1); },
    dispose: () => { if (!disposed) { disposed = true; world.free(); } },
  };
}

export type Motorcycle = Awaited<ReturnType<typeof createMotorcycle>>;
