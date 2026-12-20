type Point=readonly [number,number];
type End={a:Point;b:Point;n:number;dx:number;dz:number;offset:number};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export const angleDiff=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export type MotionClass='bus'|'bus-ac'|'hatchback'|'suv'|'auto'|'scooter'|'motorcycle';
// SI units: simulation calibrations inspired by IDM, not measured vehicle specs.
export function trafficProfile(kind:MotionClass){
 if(kind==='bus'||kind==='bus-ac')return {accel:.95,comfortable:1.55,brake:4.4,time:1.75,gap:2.6,lateral:1.42,radius:.50,two:false};
 if(kind==='motorcycle'||kind==='scooter')return {accel:kind==='motorcycle'?2.25:1.65,comfortable:2.15,brake:5.7,time:1.35,gap:1.45,lateral:2.35,radius:kind==='motorcycle'?.284:.221,two:true};
 if(kind==='auto')return {accel:1.18,comfortable:1.75,brake:4.7,time:1.42,gap:1.65,lateral:1.55,radius:.242,two:false};
 return {accel:kind==='suv'?1.52:1.62,comfortable:2.05,brake:5.6,time:1.53,gap:2.15,lateral:2.15,radius:kind==='suv'?.339:.31,two:false};
}
export type TrafficProfile=ReturnType<typeof trafficProfile>;
export function driverAcceleration(v:number,target:number,p:TrafficProfile,lead?:{gap:number;speed:number}){
 const free=target>.08?p.accel*(1-(v/target)**4):v>.04?-p.comfortable:0;
 const desired=lead?p.gap+Math.max(0,v*p.time+v*(v-lead.speed)/(2*Math.sqrt(p.accel*p.comfortable))):0;
 const follow=lead?-p.accel*(desired/Math.max(.35,lead.gap))**2:0;
 return clamp(free+follow,-p.brake,p.accel);
}
export const stopSpeed=(distance:number,deceleration:number)=>Math.sqrt(Math.max(0,2*distance*deceleration));
export const trafficLean=(v:number,yawRate:number)=>clamp(-Math.atan(v*yawRate/9.81),-.42,.42);
export type Turn={end:number;enter:number;length:number;radius:number;sample(s:number):{x:number;z:number;yaw:number}};
export function trafficTurn(before:End,after:End,maximum=5,available=before.n):Turn|undefined{
 const angle=Math.acos(clamp(before.dx*after.dx+before.dz*after.dz,-1,1));
 if(angle>1.92)return;
 const trim=Math.min(maximum,Math.max(1.6,angle*3.2),before.n*.41,after.n*.41);
 const cut=Math.min(trim,Math.max(.025,available)),end=before.n-cut,enter=trim;
 const ax=before.a[0]+before.dx*end+before.dz*before.offset,az=before.a[1]+before.dz*end-before.dx*before.offset;
 const bx=after.a[0]+after.dx*enter+after.dz*after.offset,bz=after.a[1]+after.dz*enter-after.dx*after.offset;
 const chord=Math.hypot(bx-ax,bz-az);
 if(chord<.25)return;
 // Tangent to both directions; arc-length table keeps distance/speed smooth.
 const tangent=Math.min(chord*.33,trim*.80),first=Math.min(tangent,cut*.90);
 const qx=ax+before.dx*first,qz=az+before.dz*first,rx=bx-after.dx*tangent,rz=bz-after.dz*tangent;
 function at(t:number){
  const u=1-t,dx=3*(u*u*(qx-ax)+2*u*t*(rx-qx)+t*t*(bx-rx)),dz=3*(u*u*(qz-az)+2*u*t*(rz-qz)+t*t*(bz-rz));
  const d2x=6*(u*(rx-2*qx+ax)+t*(bx-2*rx+qx)),d2z=6*(u*(rz-2*qz+az)+t*(bz-2*rz+qz));
  const radius=Math.hypot(dx,dz)**3/Math.max(1e-8,Math.abs(dx*d2z-dz*d2x));
  return {x:u*u*u*ax+3*u*u*t*qx+3*u*t*t*rx+t*t*t*bx,z:u*u*u*az+3*u*u*t*qz+3*u*t*t*rz+t*t*t*bz,yaw:Math.atan2(dx,dz),radius};
 }
 let last=at(0),radius=last.radius;
 const distances=[0],segments=12;
 for(let i=1;i<=segments;i++){
  const p=at(i/segments);distances.push(distances[i-1]+Math.hypot(p.x-last.x,p.z-last.z));radius=Math.min(radius,p.radius);last=p;
 }
 const length=distances[segments];
 return {length,end,enter,radius,sample(s:number){
  const d=clamp(s,0,length);let i=1;
  while(i<segments&&distances[i]<d)i++;
  return at((i-1+(d-distances[i-1])/Math.max(1e-9,distances[i]-distances[i-1]))/segments);
 }};
}
