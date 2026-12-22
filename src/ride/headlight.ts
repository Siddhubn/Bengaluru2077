/** Single shaped spotlight budget; the existing street materials receive real
 * lighting rather than a camera-space overlay. Game photometry, not lamp certification. */
export const HEADLIGHT={range:100,angle:Math.PI*.075,penumbra:.72,decay:1.55,aimDistance:42} as const;
const unit=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;
export function headlightIntensity(daylight:number,tunnelMix:number,wet:boolean){
 const dark=1-unit(daylight),tunnel=unit(tunnelMix);
 // Bright night reach; stronger in tunnels, negligible daytime spill.
 return (8+1900*dark**1.6+1100*tunnel)*(wet?.79:1);
}
export function headlightAim(heading:number,steering:number,pitch:number){
 const yaw=heading+Math.max(-.24,Math.min(.24,steering*.72));
 // Damped vertical aim retains useful sight distance on slopes without
 // pointing the lamp wildly into the sky on every small suspension movement.
 const tilt=Math.max(-.12,Math.min(.12,pitch*.52))-.035;
 return {x:Math.sin(yaw)*HEADLIGHT.aimDistance,y:Math.tan(tilt)*HEADLIGHT.aimDistance,z:-Math.cos(yaw)*HEADLIGHT.aimDistance};
}
