import data from './metro-deck-transitions.json';

// OSM layers are relative ordering, not surveys. Use the city's existing 5.6m
// per-layer convention with continuous model ramps at actual connected nodes.
type Event=readonly [distance:number,delta:number];
type Segment=readonly [x0:number,z0:number,x1:number,z1:number,d0:number];
type Profile=readonly [base:number,events:readonly Event[],segments:readonly Segment[]];
const profiles=data as unknown as Record<number,Profile>;
export const METRO_RAIL_TOP=.16;
const RANGE=430;
function modelHeight(base:number,events:readonly Event[],distance:number){
 for(const [s,dy] of events){
  const t=Math.max(0,Math.min(1,(distance-s+RANGE)/(2*RANGE)));
  base+=dy*t*t*(3-2*t);
 }
 return base;
}
export function metroDeckHeight(wayId:number,x:number,z:number,fallback:number){
 const profile=profiles[wayId];if(!profile)return fallback;
 const [base,events,segments]=profile;
 let distance=0,best=.25;
 for(const [ax,az,bx,bz,s] of segments){
  const dx=bx-ax,dz=bz-az,n=dx*dx+dz*dz;if(n<1e-7)continue;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/n)),gap=(x-ax-dx*t)**2+(z-az-dz*t)**2;
  if(gap<best){best=gap;distance=s+t*Math.sqrt(n);}
 }
 return best<.25?modelHeight(base,events,distance):fallback;
}
