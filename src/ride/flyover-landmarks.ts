import type {RideStructure,WorldPoint} from './world';
import type {MetroSupport} from './metro-supports';
import type {RoadSolid} from './road-bents';
import kr from './kr-puram-decks.json';

type P3=[number,number,number];
type Quad=(a:P3,b:P3,c:P3,d:P3,color:number)=>void;
export const KR_PURAM_WAYS=[172886625,172886626] as const;
const krRoad=new Set<number>(KR_PURAM_WAYS);
export const KR_PURAM_OWNER='14_-6';
const axis:[number,number]=[.867,-.498], cross:[number,number]=[-axis[1],axis[0]];
const zero:WorldPoint=[8868.34,-3183.70];
const at=(d:number,side:number,y:number):P3=>[zero[0]+axis[0]*d+cross[0]*side,y,zero[1]+axis[1]*d+cross[1]*side];
const station=(x:number,z:number)=>(x-zero[0])*axis[0]+(z-zero[1])*axis[1];
const table=kr as [number,number,number][][];
const pylon=175, main=106,back=45;
function edgeAt(d:number,side:-1|1){
 const r=table[side<0?0:1];
 for(let i=1;i<r.length;i++){
  const a=r[i-1],b=r[i], start=station(a[0],a[1]),end=station(b[0],b[1]);
  if(d<start||d>end)continue;
  const u=(d-start)/(end-start);
  return a[2]+(b[2]-a[2])*u;
 }
 return 0;
}

export function preserveKrPuramRailClearance(id:number,x:number,z:number){
 if(!krRoad.has(id))return true;
 const d=station(x,z);
 // The cabled main span crosses an active railway yard. Do not attach
 // repeating concrete bents to these ways inside the cable-stayed span.
 return d<pylon-main||d>pylon+back;
}
export function krPuramCableSpan(id:number,x:number,z:number){
 return krRoad.has(id)&&!preserveKrPuramRailClearance(id,x,z);
}

function band(f:Quad,ringA:P3[],ringB:P3[],color:number,caps=true){
 for(let i=0;i<ringA.length;i++){const j=(i+1)%ringA.length;f(ringA[i],ringA[j],ringB[j],ringB[i],color);}
 if(!caps)return;
 f(ringA[3],ringA[2],ringA[1],ringA[0],color);
 f(ringB[0],ringB[1],ringB[2],ringB[3],color);
}
function rod(f:Quad,a:P3,b:P3,w:number,color:number,caps=true){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=Math.hypot(dx,dz);
 if(l<.001)return;
 const m=Math.hypot(l,dy),u=[-dz/l,0,dx/l],v=[-dx/l*dy/m,l/m,-dz/l*dy/m];
 const ring=(p:P3)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>p.map((value,k)=>value+w*(i*u[k]+j*v[k])) as P3);
 band(f,ring(a),ring(b),color,caps);
}

export function drawKrPuramLandmark(tile:string,emit:Quad){
 if(tile!==KR_PURAM_OWNER)return {pylons:0,stays:0};
 let stays=0;
 const concrete=0xaaa8a2, skirt=0x8a8983, brace=0x959593;
 const leg=(side:number,y:number,width:number,length:number,lateral:number)=>[
  at(pylon-length,lateral*side-width,y),at(pylon+length,lateral*side-width,y),
  at(pylon+length,lateral*side+width,y),at(pylon-length,lateral*side+width,y)
 ];
 // One H-shaped pylon with two legs. The base is outside the paved lanes;
 // the visible height follows the published 58m structure, but is modeled.
 for(const side of [-1,1] as const){
  const sections=[leg(side,-.28,1.40,2.15,10.08),leg(side,5.2,1.25,1.86,10.12),
   leg(side,31,1.03,1.43,9.42),leg(side,55, .81,1.06,8.80),leg(side,57.7,.73,.95,8.72)];
  for(let i=1;i<sections.length;i++)band(emit,sections[i-1],sections[i],i===1?skirt:concrete);
  [[-1,main,12],[1,back,8]].forEach(([sign,span,n])=>{
   for(let i=0;i<n;i++){
    const q=(i+1)/n,d=pylon+sign*(7+(span-9)*q);
    const anchor=at(d,side*11.15,edgeAt(d,side)+.34);
    const top=at(pylon+sign*.87,side*(9.41-.61*q),40+14.3*q);
    const foot=anchor.map((a,k)=>a+(top[k]-a)*(.024+.025*q)) as P3;
    rod(emit,anchor,top,.045,0x515755);
    rod(emit,anchor,foot,.106,0xa7a891);
    stays++;
   }
  });
 }
 for(const y of [Math.min(edgeAt(pylon,-1),edgeAt(pylon,1))-.87,33.6]){
  const section=(side:number)=>[at(pylon-1.25,side,y-.61),at(pylon+1.25,side,y-.61),at(pylon+1.25,side,y+.61),at(pylon-1.25,side,y+.61)];
  band(emit,section(-10),section(10),brace);
 }
 // The footprint covers two carriageways. Add only the outer visible shelf
 // and fascia, leaving the existing drivable mesh and its height alone.
 for(const side of [-1,1] as const)for(let a=pylon-main;a<pylon+back;a+=5.2){
  const b=Math.min(pylon+back,a+5.2),A=edgeAt(a,side),B=edgeAt(b,side);
  if(Math.min(A,B)<.28)continue;
  const point=(d:number,w:number,y:number)=>at(d,side*w,y);
  emit(point(a,8.45,A+.013),point(b,8.45,B+.013),point(b,11.7,B+.013),point(a,11.7,A+.013),concrete);
  emit(point(a,11.7,A+.013),point(b,11.7,B+.013),point(b,11.55,B-.92),point(a,11.55,A-.92),skirt);
  emit(point(a,11.55,A-.92),point(b,11.55,B-.92),point(b,8.05,B-.92),point(a,8.05,A-.92),0x777874);
  for(const y of [.32,.72])rod(emit,point(a,11.65,A+y),point(b,11.65,B+y),.038,0x434647,false);
  rod(emit,point(a,11.65,A),point(a+.015,11.65,A+.73),.043,0x484b4a,false);
 }
 return {pylons:1,stays};
}

const silkMain=new Set([1458899349,1458899351,1458899348,1458899350,886153772,886153773]);
const silkRamp=new Set([1299917514,1254771465,1351994264,1299932382,519734960,1299917512,1299917517,1301808818,1422778330]);
export const silkBoardRoad=(f:RideStructure)=>f.kind==='road'&&f.motor===true&&(silkMain.has(f.id)||silkRamp.has(f.id));
const silkRail=new Set([1299917515,1299917516]);

// Fit the road-deck crosshead to the existing Yellow Line shaft and the
// two real opposing carriageways. Do not synthesize a duplicate footing,
// tie in a higher ramp, or put columns in the lower travel lanes.
export function silkBoardCrosshead(s:MetroSupport,roads:readonly RideStructure[]):RoadSolid|undefined{
 if(!silkRail.has(s.track)||s.columns.length!==1)return;
 const [x,z]=s.columns[0], ax=Math.cos(s.heading),az=Math.sin(s.heading);
 const hits:{l:number;h:number;w:number;id:number}[]=[];
 for(const r of roads){
  if(!silkMain.has(r.id)||!silkBoardRoad(r))continue;
  let best:{l:number;h:number;w:number;id:number}|undefined;
  for(let i=1;i<r.points.length;i++){
   const a=r.points[i-1],b=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
   if(len<.05||Math.abs((dx*ax+dz*az)/len)>.32)continue;
   const a1=(a[0]-x)*az-(a[1]-z)*ax,d1=dx*az-dz*ax;
   const u=-a1/d1;if(u<0||u>1)continue;
   const l=(a[0]+u*dx-x)*ax+(a[1]+u*dz-z)*az;
   const h=r.profile?r.profile[i-1]+(r.profile[i]-r.profile[i-1])*u:r.height;
   if(Math.abs(l)>10.8||Math.abs(l)<r.width/2+.66||h<3||h>s.height-2.1)continue;
   if(!best||Math.abs(l)<Math.abs(best.l))best={l,h,w:r.width,id:r.id};
  }
  if(best)hits.push(best);
 }
 const other=(sign:number)=>hits.filter(p=>Math.sign(p.l)===sign).sort((a,b)=>Math.abs(a.l)-Math.abs(b.l))[0];
 const a=other(-1),b=other(1);if(!a||!b||Math.abs(a.h-b.h)>.16)return;
 const l=a.l-a.w*.37,r=b.l+b.w*.37,w=r-l,o=(r+l)/2;
 if(w>19)return;
 // Match the lower fascia depth at the inside carrier spine.
 return {type:'cap',center:[x+ax*o,(a.h+b.h)/2-1.02,z+az*o],
  dimensions:[w,.52,2.1],yaw:-s.heading,color:0xa09e98,chamfer:.24};
}

// Afcons identifies the northbound HSR-to-Ragigudda D connector as the
// fifth level and reports a 28m maximum. These station elevations are a
// display-only reconstruction; they never become a route or a collider.
const silkD=new Set([1254771465,1351994264]);
const dProfile:readonly [number,number][]=[[2629.85,5.6],[2820,12],[2940,23.2],[3019,28],[3090,28],
 [3160,26.8],[3320,17.2],[3505.04,11.2]];
export const silkBoardHighRamp=(f:RideStructure)=>!f.profile&&silkD.has(f.id)&&silkBoardRoad(f);
export function silkBoardDisplayHeight(f:RideStructure,x:number,fallback:number){
 if(!silkBoardHighRamp(f))return fallback;
 if(x<=dProfile[0][0])return dProfile[0][1];
 for(let i=1;i<dProfile.length;i++){
  const [a,y]=dProfile[i-1],[b,z]=dProfile[i];
  if(x>b)continue;
  const t=(x-a)/(b-a),u=t*t*(3-2*t);
  return y+(z-y)*u;
 }
 return dProfile.at(-1)![1];
}
