import data from './metro-routes.json';
import {metroDeckHeight,METRO_RAIL_TOP} from './metro-deck-profile';

export type MetroLine='purple'|'green'|'yellow';
type Point=readonly [node:number,x:number,z:number];
type Way=readonly [id:number,start:number,end:number,layer:number];
export type MetroRouteSource={id:number;line:MetroLine;origin:string;destination:string;points:readonly Point[];ways:readonly Way[];stops:readonly (readonly [node:number,name:string])[]};
export type MetroCarPose={x:number;y:number;z:number;yaw:number;pitch:number;visible:boolean;track:number};
export type MetroTrainPose={key:string;line:MetroLine;cars:MetroCarPose[];speed:number;doorsOpen:boolean;lights:boolean};
export const metroRoutes=(data as unknown as {routes:readonly MetroRouteSource[]}).routes;
export const METRO_PITCH=20.85;
const CARS=6,END=(CARS-1)*METRO_PITCH/2+10.525;
const TOP_SPEED=19.5,ACCEL=.87,BRAKE=1.0,DWELL=14,TERMINAL_DWELL=20;
const modulo=(p:number,n:number)=>((p%n)+n)%n;
const range=(p:number,min:number,max:number)=>Math.max(min,Math.min(max,p));
function segmentIndex(values:readonly number[],value:number){
 let left=0,right=values.length-1;
 while(left+1<right){const m=Math.floor((left+right)/2);if(values[m]<=value)left=m;else right=m;}
 return left;
}
function journeyRun(length:number){
 const braking=(1/ACCEL+1/BRAKE)*.5;
 const peak=Math.min(TOP_SPEED,Math.sqrt(length/braking));
 const accel=peak/ACCEL,decel=peak/BRAKE,cruise=Math.max(0,(length-peak*peak*braking)/peak);
 return {peak,accel,decel,cruise,time:accel+cruise+decel};
}
export function prepareMetroRoute(route:MetroRouteSource){
 const lengths=[0],positions=new Map<number,number>();
 const tracks:Way[]=[];let way=0;
 let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity;
 route.points.forEach(([id,x,z],i)=>{
  if(i){const a=route.points[i-1];lengths.push(lengths[i-1]+Math.hypot(x-a[1],z-a[2]));}
  positions.set(id,lengths[i]);
  west=Math.min(west,x);east=Math.max(east,x);north=Math.min(north,z);south=Math.max(south,z);
  if(i<route.points.length-1){while(route.ways[way][2]<=i&&way<route.ways.length-1)way++;tracks[i]=route.ways[way];}
 });
 const length=lengths[lengths.length-1];
 let clock=0,prior=-Infinity;
 const stops=route.stops.flatMap(([id,name])=>{
  const d=positions.get(id);if(d===undefined)return [];
  const distance=range(d,END,length-END);
  if(distance-prior<1)return [];
  prior=distance;return [{id,name,distance}];
 });
 const legs=stops.slice(1).map((stop,i)=>{
  const start=stops[i],profile=journeyRun(stop.distance-start.distance),depart=clock+(i===0?TERMINAL_DWELL:DWELL);
  const entry={start,stop,begin:clock,depart,arrive:depart+profile.time,profile};
  clock=entry.arrive;return entry;
 });
 const times=[...legs.map(l=>l.begin),clock],duration=clock+TERMINAL_DWELL;
 function sample(distance:number){
  const d=range(distance,0,length),i=segmentIndex(lengths,d),a=route.points[i],b=route.points[i+1];
  const u=(d-lengths[i])/Math.max(1e-9,lengths[i+1]-lengths[i]),x=a[1]+u*(b[1]-a[1]),z=a[2]+u*(b[2]-a[2]),track=tracks[i];
  return {x,y:metroDeckHeight(track[0],x,z,track[3]*5.6)+METRO_RAIL_TOP,z,track:track[0]};
 }
 function phase(seconds:number){
  const t=range(seconds,0,duration);
  if(t>=clock)return {distance:stops[stops.length-1].distance,speed:0,doorsOpen:true};
  const l=legs[segmentIndex(times,t)],dt=t-l.depart;
  if(dt<=0)return {distance:l.start.distance,speed:0,doorsOpen:true};
  const p=l.profile;
  if(dt<p.accel)return {distance:l.start.distance+.5*ACCEL*dt*dt,speed:ACCEL*dt,doorsOpen:false};
  if(dt<p.accel+p.cruise)return {distance:l.start.distance+.5*p.peak*p.accel+p.peak*(dt-p.accel),speed:p.peak,doorsOpen:false};
  const until=l.arrive-t;
  return {distance:l.stop.distance-.5*BRAKE*until*until,speed:BRAKE*until,doorsOpen:false};
 }
 function cars(distance:number){
  return Array.from({length:CARS},(_,i)=>{
   const center=distance+((CARS-1)/2-i)*METRO_PITCH,a=sample(center-8),b=sample(center+8),p=sample(center);
   // Pose chord smooths short mapped segments without altering track topology.
   const run=Math.hypot(b.x-a.x,b.z-a.z);
   return {x:p.x,y:p.y,z:p.z,yaw:Math.atan2(b.x-a.x,b.z-a.z),pitch:-Math.atan2(b.y-a.y,run),track:p.track,visible:p.y>.08&&Math.min(a.y,b.y)>-.7};
  });
 }
 return {route,length,duration,stops,sample,phase,cars,box:[west,north,east,south]};
}

const journeys=metroRoutes.map(prepareMetroRoute);
export function createMetroTraffic(){
 const live: {journey:typeof journeys[number];distance:number;key:string;speed:number;doorsOpen:boolean;delta:number}[]=[];
 return {visit(x:number,z:number,seconds:number,quality:string,consumer:(train:MetroTrainPose)=>void){
  live.length=0;
  const limit=quality==='Low'?2:quality==='High'?5:4,r=quality==='Low'?530:quality==='High'?920:710;
  for(const journey of journeys){
   const [x0,z0,x1,z1]=journey.box;
   if(x<x0-r||x>x1+r||z<z0-r||z>z1+r)continue;
   const slots=Math.max(1,Math.floor(journey.duration/150)),step=journey.duration/slots;
   for(let i=0;i<slots;i++){
    const raw=seconds+i*step+(journey.route.id%211),phase=journey.phase(modulo(raw,journey.duration));
    const p=journey.sample(phase.distance),delta=(p.x-x)**2+(p.z-z)**2;
    if(delta>(r+END)**2||p.y<-5.5)continue;
    live.push({journey,key:journey.route.id+':'+i+':'+Math.floor(raw/journey.duration),delta,...phase});
   }
  }
  live.sort((a,b)=>a.delta-b.delta);
  let count=0;
  for(const l of live){
   if(count>=limit)break;
   const cars=l.journey.cars(l.distance);
   if(!cars.some(c=>c.visible))continue;
   consumer({key:l.key,line:l.journey.route.line,cars,speed:l.speed,doorsOpen:l.doorsOpen,lights:true});count++;
  }
  return count;
 }};
}
