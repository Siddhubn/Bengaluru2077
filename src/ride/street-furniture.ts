import * as T from 'three';
import type {WorldPoint as P} from './world';
import type {MetroSupport} from './metro-supports';
import {metroDeckUnderside} from './metro-viaduct';
import {distanceToEdge} from './road-detail';
import {inFootprint} from './streetscape';

export type StreetFurniture={positions:number[];colors:number[]};
type P3=[number,number,number];
const point=(batch:StreetFurniture,a:P3,c:T.Color)=>{
 batch.positions.push(...a);batch.colors.push(c.r,c.g,c.b);
};
const face=(batch:StreetFurniture,a:P3,b:P3,c:P3,d:P3,color:T.Color)=>{
 for(const p of [a,b,c,a,c,d])point(batch,p,color);
};
function collar(batch:StreetFurniture,p:P,low:number,high:number,r1:number,r2:number,color:T.Color,n=8){
 const a=(i:number,y:number,r:number):P3=>[p[0]+r*Math.cos(i*Math.PI*2/n),y,p[1]+r*Math.sin(i*Math.PI*2/n)];
 for(let k=0;k<n;k++){
  face(batch,a(k,low,r1),a(k+1,low,r1),a(k+1,high,r2),a(k,high,r2),color);
  if(r2>0){for(const q of [[p[0],high,p[1]] as P3,a(k,high,r2),a(k+1,high,r2)])point(batch,q,color);}
 }
}
function beam(batch:StreetFurniture,a:P,b:P,lo:number,hi:number,lower:number,upper:number,color:T.Color){
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.05)return;
 const x=(b[1]-a[1])/len,z=(a[0]-b[0])/len;
 const at=(p:P,n:number,y:number):P3=>[p[0]+n*x,y,p[1]+n*z];
 const A=at(a,-lower,lo),B=at(b,-lower,lo),C=at(b,lower,lo),D=at(a,lower,lo),
       E=at(a,-upper,hi),F=at(b,-upper,hi),G=at(b,upper,hi),H=at(a,upper,hi);
 for(const [u,v,w,q] of [[A,B,F,E],[C,D,H,G],[A,E,H,D],[B,C,G,F],[E,F,G,H],[A,D,C,B]])face(batch,u,v,w,q,color);
}

const pier=new T.Color(0xb2aca1),formline=new T.Color(0xa6a097),base=new T.Color(0x807d70),damp=new T.Color(0x898579),
 cap=new T.Color(0xb4b0a4),padSeat=new T.Color(0xa8a598),pads=new T.Color(0x353934),plaque=new T.Color(0x626b69);
const ringPoint=(p:P,y:number,r:number,i:number,n:number,rectangular:boolean,h:number):P3=>{
 const angle=i*Math.PI*2/n+h,c=Math.cos(angle),s=Math.sin(angle);
 if(!rectangular)return [p[0]+r*c,y,p[1]+r*s];
 // Chamfered portal columns rather than an oversized circular post.
 const f=1/Math.max(.77,Math.abs(c),Math.abs(s));
 return [p[0]+r*c*f,y,p[1]+r*s*f];
};
function pierLift(batch:StreetFurniture,p:P,h:number,rectangular:boolean,y0:number,y1:number,r0:number,r1:number,c:T.Color){
 if(y1-y0<.007)return;
 const n=rectangular?8:12;
 for(let i=0;i<n;i++){
  face(batch,ringPoint(p,y0,r0,i,n,rectangular,h),ringPoint(p,y0,r0,i+1,n,rectangular,h),
   ringPoint(p,y1,r1,i+1,n,rectangular,h),ringPoint(p,y1,r1,i,n,rectangular,h),c);
 }
}
export function metroFurniture(batch:StreetFurniture,s:MetroSupport&{bearings?:readonly P[];baseY?:readonly number[]}){
 const soffit=metroDeckUnderside(s.height);
 const top=soffit-.24,lower=top-(s.columns.length>1?.68:.50);
 const ax=Math.cos(s.heading),az=Math.sin(s.heading),ux=-az,uz=ax;
 const rectangular=s.columns.length>1;
 for(const [index,p] of s.columns.entries()){
  const datum=s.baseY?.[index]??0;
  const r=rectangular?.76:.71;
  pierLift(batch,p,s.heading,rectangular,datum-.29,datum+.07,r+.29,r+.29,base);
  pierLift(batch,p,s.heading,rectangular,datum+.07,datum+.21,r+.29,r+.08,base);
  pierLift(batch,p,s.heading,rectangular,datum+.21,datum+.71,r+.08,r,damp);
  const bottom=datum+.71,upper=lower-.30;
  let from=bottom;
  const pours=Math.max(1,Math.min(5,Math.floor((upper-bottom)/2.5)));
  for(let i=1;i<=pours;i++){
   const y=bottom+(upper-bottom)*i/pours;
   pierLift(batch,p,s.heading,rectangular,from,y-.022,r,r,pier);
   pierLift(batch,p,s.heading,rectangular,y-.022,y,r,r,formline);
   from=y;
  }
  pierLift(batch,p,s.heading,rectangular,upper,lower+.012,r,r+.41,cap);
  if(lower-datum>2.5){
   const side=r+.01;
   const a:P=[p[0]+side*ax-.16*ux,p[1]+side*az-.16*uz],b:P=[p[0]+side*ax+.16*ux,p[1]+side*az+.16*uz];
   beam(batch,a,b,datum+1.35,datum+1.52,.019,.019,plaque);
  }
 }
 // Cap ends taper to the seats, while its thick centre stays over the
 // shaft(s). Connect the exact same physical contact to both modeled tiers.
 const [a,b]=s.cap,len=Math.hypot(b[0]-a[0],b[1]-a[1]);
 const taper=Math.min(.85,len*.18);
 const point=(d:number,k:number,y:number):P3=>[
  a[0]+(b[0]-a[0])*d/len+k*(a[1]-b[1])/len,y,
  a[1]+(b[1]-a[1])*d/len+k*(b[0]-a[0])/len];
 if(len>.05){
  beam(batch,a,b,top-.155,top,.58,.68,cap);
  beam(batch,[point(taper,0,0)[0],point(taper,0,0)[2]],[point(len-taper,0,0)[0],point(len-taper,0,0)[2]],
   lower,top-.151,.54,.58,cap);
  for(const [e,inner] of [[0,taper],[len,len-taper]]){
   face(batch,point(e,-.58,top-.155),point(inner,-.54,lower),point(inner,.54,lower),point(e,.58,top-.155),cap);
   for(const k of [-1,1])face(batch,point(e,k*.58,top-.155),point(inner,k*.58,top-.155),
    point(inner,k*.54,lower),point(e,k*.58,top-.155),cap);
  }
 }
 for(const [x,z] of s.bearings?.length?s.bearings:[s.center])for(const offset of [-.47,.47]){
  const c:P=[x+ax*offset-.26*ux,z+az*offset-.26*uz],d:P=[x+ax*offset+.26*ux,z+az*offset+.26*uz];
  beam(batch,c,d,top-.003,top+.105,.25,.25,padSeat);
  beam(batch,c,d,top+.105,soffit+.012,.203,.204,pads);
 }
}

const earth=new T.Color(0x75644f), leaves=[0x425838,0x5b6b3a,0x3a5b41,0x626c3e,0x4b6843].map(n=>new T.Color(n));
const flower=[0xcc7f41,0x9e476b,0x785280,0xd0a557].map(n=>new T.Color(n));
const deterministic=(x:number,z:number)=>{
 const a=Math.sin(x*.014312+z*.025184)*10839.213;
 return a-Math.floor(a);
};

function shrubs(batch:StreetFurniture,p:P,w:number,ground:number,seed:number){
 const r=Math.max(.13,Math.min(.55,w*.34)),h=.13+Math.min(.34,w*.23)+seed*.12;
 const tone=leaves[Math.floor(seed*leaves.length)%leaves.length];
 collar(batch,p,ground-.009,ground+.07,r*.67,r*.78,earth,5);
 for(const k of [-1,0,1]){
  const center:P=[p[0]+k*r*.32,p[1]+(k%2)*r*.22];
  const c=leaves[(Math.floor(seed*leaves.length)+Math.abs(k))%leaves.length];
  collar(batch,center,ground+.035,ground+h*.62,r*.28,r*.63,c,5);
  collar(batch,center,ground+h*.62,ground+h,r*.63,0,tone,5);
 }
 if(seed>.68){
  const off=r*.18;
  for(const k of [-1,1])collar(batch,[p[0]+k*off,p[1]-off],ground+h*.59,ground+h*.83,.052,.039,flower[Math.floor(seed*44)%flower.length],4);
 }
}

export function medianFurniture(batch:StreetFurniture,ring:P[],mode:'inferred'|'mapped'){
 if(mode==='inferred'&&ring.length===4){
  const a:P=[(ring[0][0]+ring[3][0])/2,(ring[0][1]+ring[3][1])/2], b:P=[(ring[1][0]+ring[2][0])/2,(ring[1][1]+ring[2][1])/2];
  const dx=b[0]-a[0],dz=b[1]-a[1],axis=Math.abs(dx)>=Math.abs(dz)?0:1;
  const min=Math.min(a[axis],b[axis]),max=Math.max(a[axis],b[axis]);
  for(let t=Math.ceil(min/4.2)*4.2;t<max;t+=4.2){
   const u=(t-a[axis])/(b[axis]-a[axis]),p:P=[a[0]+dx*u,a[1]+dz*u];
   const wA=Math.hypot(ring[0][0]-ring[3][0],ring[0][1]-ring[3][1]),wB=Math.hypot(ring[1][0]-ring[2][0],ring[1][1]-ring[2][1]);
   const width=wA+(wB-wA)*u;
   if(width<1.26)continue; // keep narrow dividers as plain concrete.
   const seed=deterministic(...p);if(seed>.08)shrubs(batch,p,width,.239,seed);
  }
 }else if(mode==='mapped'&&ring.length>=3){
  const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
  let n=0;
  for(let x=Math.ceil(Math.min(...xs)/4.2)*4.2;x<Math.max(...xs)&&n<30;x+=4.2)
   for(let z=Math.ceil(Math.min(...zs)/4.2)*4.2;z<Math.max(...zs)&&n<30;z+=4.2){
    if(!inFootprint([x,z],[ring])||distanceToEdge(ring,x,z,true)<.82)continue;
    shrubs(batch,[x,z],1.5,.202,deterministic(x,z));n++;
   }
 }
}
