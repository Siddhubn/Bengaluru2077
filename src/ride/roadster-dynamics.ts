/** Mechanical dimensions and ratios follow the Hero Xtreme 200R June 2018 owner manual.
 * The clutch/torque interpolation and shift thresholds are a game model,
 * not a measured dyno trace. */
export const roadsterSpec={
 primary:67/20,final:37/13,ratios:[40/13,34/19,1.5,22/20,23/24],
 bikeMass:149,riderMass:74,wheelbase:1.338,frontRadius:.2959,rearRadius:.3069,
 frontTravel:.13,rearTravel:.10,paint:"#c51d2b",idleRpm:1400,revLimit:9700
} as const;
/** The asphalt ceiling is a game setting, not a statement of local speed limits. */
export const ROADSTER_MAX_SPEED=120/3.6;
const AIR_DENSITY=1.10; // Representative Bengaluru elevation; not real-time density.
const RIDER_DRAG_AREA=.32; // Model assumption for an upright roadster and rider, in m².
export function roadsterResistance(speed:number){
 return .22+.5*AIR_DENSITY*RIDER_DRAG_AREA*speed*speed/(roadsterSpec.bikeMass+roadsterSpec.riderMass);
}
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
const torqueCurve=[[1400,6.8],[2200,11.5],[3300,14.0],[4800,16.0],[6500,17.1],[8000,13.5e3/(8000*2*Math.PI/60)],[8900,14.2],[9500,12.5],[9700,10.8]] as const;
export function roadsterRatio(gear:number){
 return roadsterSpec.primary*roadsterSpec.final*roadsterSpec.ratios[clamp(Math.trunc(gear||1)-1,0,4)];
}
export function roadsterWheelRpm(speed:number,gear:number){
 return Math.max(0,speed)/(Math.PI*2*roadsterSpec.rearRadius)*60*roadsterRatio(gear);
}
export function roadsterTorque(rpm:number){
 for(let i=1;i<torqueCurve.length;i++){
  const [a,t]=torqueCurve[i-1],[b,v]=torqueCurve[i];
  if(rpm<=b)return t+(v-t)*clamp((rpm-a)/(b-a),0,1);
 }
 return torqueCurve.at(-1)![1];
}
export function targetRoadsterGear(speed:number,throttle:number,inGear:number){
 const gear=clamp(inGear,1,roadsterSpec.ratios.length),coupled=roadsterWheelRpm(speed,gear);
 const up=5250+2630*throttle;
 if(gear<roadsterSpec.ratios.length&&throttle>.09&&coupled>up)return gear+1;
 if(gear>1&&coupled<(throttle>.62?3900:2600)&&roadsterWheelRpm(speed,gear-1)<up-420)return gear-1;
 return gear;
}
export function roadsterDrivetrain(speed:number,throttle:number,gear:number,rpm:number,shiftTime:number,backing:boolean){
 if(backing)return {rpmTarget:roadsterSpec.idleRpm,acceleration:0,engineBrake:0};
 const coupling=roadsterWheelRpm(speed,gear);
 const clutchRpm=roadsterSpec.idleRpm+throttle*(gear===1?2100:460);
 const rpmTarget=clamp(Math.max(clutchRpm,coupling),roadsterSpec.idleRpm,roadsterSpec.revLimit);
 // Clutch slips away from rest; shifts momentarily unload the driving wheel.
 const clutch=Math.max(.76,clamp(coupling/2650,0,1));
 const reengage=shiftTime>0?clamp(1-shiftTime/.21,.10,1):1;
 const effectiveRPM=Math.max(rpm,clutchRpm*.88);
 const atWheel=roadsterTorque(effectiveRPM)*roadsterRatio(gear)*.87*clutch*reengage;
 const acceleration=atWheel/roadsterSpec.rearRadius/(roadsterSpec.bikeMass+roadsterSpec.riderMass);
 // Closed-throttle braking increases with mechanical leverage and fades out
 // at walking speed, where the simulated clutch releases.
 const engineBrake=clamp((coupling-1450)/4400,0,1)*roadsterRatio(gear)*.090*(1-throttle)**2;
 return {rpmTarget,acceleration,engineBrake};
}
