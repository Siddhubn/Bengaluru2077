import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';
import {buildingRoof} from './building-volumes';

type V=[number,number,number];
export const stMarksCathedralId=208745480;
const domeId=1463385880,apseId=1463385882,churchId=1463385883,porchId=1463385884;
const refs:Record<number,{packed:P[];bundled:P[]|null}>={"208745480":{"packed":[[597.3,-490.6],[602.8,-490.2],[602.6,-487.3],[604.4,-487.1],[606.1,-487],[606,-486.3],[630.4,-484.5],[630.1,-480.8],[639.2,-480.1],[639.4,-483.8],[643.1,-483.5],[643.4,-487.3],[646.7,-487],[647.9,-487.6],[648.9,-488.2],[649.4,-488.9],[649.8,-489.6],[650.2,-491.1],[650.1,-492.6],[649.5,-493.8],[648.3,-494.9],[647.3,-495.4],[644,-495.7],[644.3,-499.7],[640.6,-500],[640.8,-503.1],[631.8,-503.8],[631.5,-500.6],[607.1,-502.4],[607.1,-501.7],[605.6,-501.8],[603.7,-502],[603.6,-499.8],[598,-500.2]],"bundled":[[640.61,-499.93],[644.29,-499.71],[643.97,-495.71],[647.33,-495.49],[648.3,-494.93],[649.5,-493.82],[650.04,-492.59],[650.15,-491.15],[649.82,-489.59],[649.5,-488.92],[648.84,-488.26],[647.98,-487.59],[646.68,-487.03],[643.43,-487.26],[643.1,-483.48],[639.42,-483.81],[639.2,-480.14],[630.1,-480.81],[630.32,-484.48],[606.04,-486.26],[606.04,-487.03],[604.42,-487.15],[602.58,-487.26],[602.79,-490.15],[597.27,-490.59],[597.92,-500.16],[603.55,-499.82],[603.77,-501.93],[605.61,-501.82],[607.02,-501.71],[607.13,-502.49],[631.51,-500.6],[631.83,-503.82],[640.83,-503.16]]},"1463385880":{"packed":[[632.4,-492.3],[632.6,-491],[633.3,-489.9],[634.4,-489.2],[635.7,-489],[637,-489.3],[638,-490.2],[638.6,-491.3],[638.7,-492.7],[638.2,-493.9],[637.3,-494.8],[636,-495.3],[634.7,-495.3],[633.5,-494.7],[632.7,-493.6]],"bundled":[[632.36,-492.35],[632.56,-491.04],[633.28,-489.93],[634.39,-489.2],[635.7,-488.99],[636.98,-489.34],[638.01,-490.17],[638.62,-491.35],[638.68,-492.66],[638.22,-493.91],[637.28,-494.84],[636.05,-495.32],[634.73,-495.25],[633.54,-494.65],[632.7,-493.63]]},"1463385882":{"packed":[[643.4,-487.3],[646.7,-487],[647.9,-487.6],[648.9,-488.2],[649.4,-488.9],[649.8,-489.6],[650.2,-491.1],[650.1,-492.6],[649.5,-493.8],[648.3,-494.9],[647.3,-495.4],[644,-495.7]],"bundled":[[643.39,-487.27],[646.73,-487.03],[647.93,-487.63],[648.86,-488.25],[649.44,-488.92],[649.82,-489.6],[650.2,-491.1],[650.07,-492.56],[649.47,-493.81],[648.35,-494.91],[647.33,-495.44],[644.01,-495.67]]},"1463385883":{"packed":[[602.6,-487.3],[604.4,-487.1],[606.1,-487],[606,-486.3],[630.4,-484.5],[630.1,-480.8],[639.2,-480.1],[639.4,-483.8],[643.1,-483.5],[643.4,-487.3],[644,-495.7],[644.3,-499.7],[640.6,-500],[640.8,-503.1],[631.8,-503.8],[631.5,-500.6],[607.1,-502.4],[607.1,-501.7],[605.6,-501.8],[603.7,-502],[603.6,-499.8],[602.8,-490.2]],"bundled":[[602.63,-487.28],[604.39,-487.15],[606.05,-487.02],[606,-486.28],[630.36,-484.48],[630.09,-480.8],[639.16,-480.13],[639.43,-483.81],[643.11,-483.53],[643.39,-487.27],[644.01,-495.67],[644.3,-499.69],[640.57,-499.97],[640.8,-503.15],[631.78,-503.81],[631.54,-500.63],[607.12,-502.43],[607.06,-501.71],[605.61,-501.82],[603.71,-501.97],[603.55,-499.81],[602.84,-490.19]]},"1463385884":{"packed":[[597.3,-490.6],[602.8,-490.2],[603.6,-499.8],[598,-500.2]],"bundled":null}};
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
const match=(ring:readonly P[],ref:readonly P[])=>ring.length===ref.length&&ring.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>
 ref.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));
function exact(b:RideBuilding){
 const ref=refs[b.id],r=b.rings[0];
 return (b.sourceType??'way')==='way'&&b.rings.length===1&&!!r&&!!ref&&(match(r,ref.packed)||!!ref.bundled&&match(r,ref.bundled));
}
export const cathedralShellMatches=(b:RideBuilding)=>b.id===stMarksCathedralId&&!b.part&&b.height===10&&b.heightBasis==='Estimated'&&exact(b);
export function cathedralPartMatches(b:RideBuilding){
 if(!b.part||!exact(b))return false;
 if(b.id===domeId)return b.height===9.3&&b.minHeight===6.2&&b.heightBasis==='Derived'&&b.roofShape==='dome';
 if(b.id===apseId)return b.height===3.1&&b.heightBasis==='Derived'&&b.roofShape==='dome'&&(b.minHeight??0)===0;
 if(b.id===churchId)return b.height===6.2&&b.heightBasis==='Derived'&&(b.minHeight??0)===0&&!b.roofShape;
 return b.id===porchId&&b.height===7&&b.heightBasis==='Estimated'&&(b.minHeight??0)===0;
}
export function stMarksCathedralPlan(buildings:readonly RideBuilding[],parts:readonly RideBuilding[]){
 const parent=buildings.find(b=>cathedralShellMatches(b));
 const linked=(id:number)=>parts.find(b=>b.id===id&&b.parentId===stMarksCathedralId&&b.parentType==='way'&&cathedralPartMatches(b));
 const church=linked(churchId),dome=linked(domeId),apse=linked(apseId);
 if(!parent||!church||!dome||!apse)return undefined;
 // The porch shares these four matched map vertices with the parent.
 const porch=refs[porchId].packed.map(p=>parent.rings[0].find(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<.12));
 if(porch.some(p=>!p))return undefined;
 return {parent,church,dome,apse,porch:porch as P[]};
}
export type CathedralPlan=NonNullable<ReturnType<typeof stMarksCathedralPlan>>;

// The source whole-building height is estimated; its solid generic roof
// previously obscured the mapped roof part. Use the existing derived part
// envelopes for rendering only, not a new height or collision dataset.
// Cream Baroque features are corroborated by the current church exterior
// and dated 10 Apr 2025 photos, plus the 2026 Republic Day entrance image.
export function cathedralGeometry(plan:CathedralPlan,base:number){
 const positions:number[]=[],colors:number[]=[],result={positions,colors};
 if(!Number.isFinite(base))return result;
 const palette=new Map<number,T.Color>();
 const cream=0xd8c9a5,light=0xe2d4b4,shadow=0xb0a287,trim=0xc7b794,door=0x633d35,recess=0x3f302c,roof=0xc2b795,stone=0x645552;
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 const at=([x,z]:P,y:number):V=>[x,base+y,z];
 const flat=(r:P[],y:number,col:number)=>{
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(r.map(p=>new T.Vector2(...p)),[])){
   const A=at(r[a],y),B=at(r[b],y),C=at(r[c],y);
   if((B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0])>0)tri(A,C,B,col);else tri(A,B,C,col);
  }
 };
 function prism(r:P[],floor:number,top:number,col:number,cap=col){
  for(let j=0;j<r.length;j++){const a=r[j],b=r[(j+1)%r.length];quad(at(a,floor),at(b,floor),at(b,top),at(a,top),col);}
  flat(r,top,cap);
 }
 const main=plan.church.rings[0];
 prism(main,.02,plan.church.height,cream,roof);
 // Use the existing mapped dome and apse profiles within source bounds.
 for(const part of [plan.apse,plan.dome]){
  const r=part.rings[0],shaped=buildingRoof(part.rings,part),floor=part.minHeight??0,eaves=shaped?.eaves??part.height;
  if(eaves>floor+.02)prism(r,floor,eaves,cream,roof);
  if(shaped)for(const face of shaped.faces)tri(...face.map(([x,y,z])=>[x,base+y,z] as V) as [V,V,V],cream);
  else flat(r,part.height,roof);
 }
 // Dated opposing facade image shows arched shutter apertures around
 // the rounded apse. Small original relief stays within its derived
 // low wall envelope; no new openings or interior access.
 const ar=plan.apse.rings[0],area=ar.reduce((sum,a,i)=>{const b=ar[(i+1)%ar.length];return sum+a[0]*b[1]-b[0]*a[1];},0);
 const apsePoint=(x:number,z:number)=>ar.reduce((best,p)=>Math.hypot(p[0]-x,p[1]-z)<Math.hypot(best[0]-x,best[1]-z)?p:best);
 for(const [a,b] of [[apsePoint(646.73,-487.03),apsePoint(643.39,-487.27)],[apsePoint(649.82,-489.60),apsePoint(650.2,-491.1)],[apsePoint(647.33,-495.44),apsePoint(644.01,-495.67)]]){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const i=ar.indexOf(a),forward=ar[(i+1)%ar.length]===b,sign=(area>0?1:-1)*(forward?1:-1);
  const p=(u:number,y:number,d:number):V=>[a[0]+dx*(len/2+u)+dz*d*sign,base+y,a[1]+dz*(len/2+u)-dx*d*sign];
  const r=Math.min(.34,len*.24),spring=1.16;
  quad(p(-r,.40,.08),p(r,.40,.08),p(r,spring,.08),p(-r,spring,.08),door);
  for(let j=0;j<12;j++){
   const a=Math.PI*j/12,b=Math.PI*(j+1)/12;
   const top=(R:number,t:number,d:number)=>p(R*Math.cos(t),spring+R*Math.sin(t),d);
   tri(p(0,spring,.08),top(r,a,.08),top(r,b,.08),recess);
   quad(top(r,a,.095),top(r,b,.095),top(r+.10,b,.095),top(r+.10,a,.095),light);
  }
  for(let y=.47;y<spring-.04;y+=.12)quad(p(-r+.025,y,.10),p(r-.025,y,.10),p(r-.025,y+.022,.10),p(-r+.025,y+.022,.10),recess);
 }
 const domering=plan.dome.rings[0],center=domering.reduce<P>((p,q)=>[p[0]+q[0]/domering.length,p[1]+q[1]/domering.length],[0,0]);
 const cross=(w:number,l:number,z:number,y:number,h:number)=>prism([[center[0]-w,center[1]+z-l],[center[0]+w,center[1]+z-l],[center[0]+w,center[1]+z+l],[center[0]-w,center[1]+z+l]],y,h,0x44423e);
 cross(.045,.045,0,9.3,9.85);cross(.22,.045,0,9.61,9.7);
 // Locate the known long north/south nave edges and transept edges on the
 // actual church part. No inferred openings on the otherwise unseen ends.
 const edge=(x:number,z:number)=>main.reduce((best,p)=>Math.hypot(p[0]-x,p[1]-z)<Math.hypot(best[0]-x,best[1]-z)?p:best);
 function elevation(a:P,b:P,north:boolean,transept:boolean){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length,sign=north?1:-1;
  const p=(u:number,y:number,d:number):V=>[a[0]+dx*u+dz*d*sign,base+y,a[1]+dz*u-dx*d*sign];
  const panel=(l:number,r:number,y:number,h:number,d:number,col:number)=>{l=Math.max(0,l);r=Math.min(length,r);if(r>l&&h>y)quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),col);};
  function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number){
   l=Math.max(0,l);r=Math.min(length,r);if(r<=l||h<=y)return;
   panel(l,r,y,h,e,col);quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
   quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
  }
  function arch(mid:number,r:number,y:number,spring:number,entry:boolean){
   const top=(radius:number,a:number,d:number)=>p(mid+radius*Math.cos(a),spring+radius*Math.sin(a),d);
   panel(mid-r,mid+r,y,spring,.076,door);
   for(let i=0;i<20;i++){
    const a=Math.PI*i/20,b=Math.PI*(i+1)/20;
    tri(p(mid,spring,.077),top(r,a,.077),top(r,b,.077),recess);
    quad(top(r,a,.095),top(r,b,.095),top(r+.17,b,.095),top(r+.17,a,.095),light);
    quad(top(r+.17,a,.098),top(r+.17,a+.016,.098),top(r+.015,a+.016,.098),top(r+.015,a,.098),shadow);
   }
   box(mid-r-.15,mid-r,y,spring,.04,.12,light);box(mid+r,mid+r+.15,y,spring,.04,.12,light);
   panel(mid-.023,mid+.023,y,spring,.10,recess);
   if(!entry)for(let h=y+.10;h<spring-.09;h+=.13)panel(mid-r+.055,mid+r-.055,h,h+.025,.105,recess);
   else for(const h of [y+.2,(y+spring)/2,spring-.2])panel(mid-r+.045,mid+r-.045,h,h+.04,.105,recess);
   box(mid-r-.17,mid+r+.17,y-.075,y,.04,.14,trim);
  }
  panel(0,length,.05,5.64,.04,cream);box(0,length,.02,.36,.045,.17,stone);
  box(0,length,.37,.55,.045,.19,trim);
  const bays=transept?3:7,w=length/bays;
  for(let i=0;i<bays;i++){
   const mid=(i+.5)*w,entry=transept?i===1:i===0||i===bays-1;
   arch(mid,transept&&i!==1?.38:Math.min(.82,w*.25),entry?.52:1.02,3.30,entry);
  }
  for(let i=0;i<=bays;i++){
   const u=i*w;
   box(u-.14,u+.14,.52,4.48,.045,.19,cream);
   box(u-.20,u+.20,.54,.72,.06,.22,light);box(u-.22,u+.22,4.32,4.53,.06,.24,trim);
  }
  for(const [lo,hi] of [[4.48,4.66],[4.67,4.78],[4.96,5.08],[5.43,5.57]])box(0,length,lo,hi,.045,.20,light);
  if(transept){
   tri(p(0,4.96,.15),p(length,4.96,.15),p(length/2,5.90,.15),trim);
   tri(p(.24,5.04,.17),p(length-.24,5.04,.17),p(length/2,5.73,.17),cream);
  }
  // Shallow cream balustrade relief on the top band, not extra floors.
  panel(0,length,5.60,6.05,.07,shadow);
  for(let u=.20;u<length-.12;u+=.39){
   box(u-.045,u+.045,5.64,6.04,.09,.16,light);
   box(u-.075,u+.075,5.75,5.93,.09,.17,cream);
  }
  box(0,length,5.55,5.68,.06,.20,light);box(0,length,6.05,6.20,.06,.20,light);
 }
 elevation(edge(607.12,-502.43),edge(631.54,-500.63),true,false);
 elevation(edge(606,-486.28),edge(630.36,-484.48),false,false);
 elevation(edge(631.78,-503.81),edge(640.8,-503.15),true,true);
 elevation(edge(630.09,-480.80),edge(639.16,-480.13),false,true);
 // Open-column west porch derived solely from its actual mapped outline;
 // collision remains the original whole-building geometry, no access.
 const porch=plan.porch;
 prism(porch,.02,.27,stone,trim);prism(porch,4.86,5.26,cream,roof);
 const west=porch.filter(p=>p[0]<600).sort((a,b)=>a[1]-b[1]);
 const east=porch.filter(p=>p[0]>600).sort((a,b)=>a[1]-b[1]);
 const mix=(a:P,b:P,t:number):P=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 function column(center:P){
  const profile:[[number,number],...[number,number][]]=[[.33,.27],[.33,.42],[.25,.50],[.19,.62],[.17,4.38],[.23,4.5],[.32,4.60],[.32,4.86]];
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<16;i++){
   const pt=([r,y]:[number,number],k:number):V=>[center[0]+r*Math.cos(2*Math.PI*k/16),base+y,center[1]+r*Math.sin(2*Math.PI*k/16)];
   quad(pt(profile[j],i),pt(profile[j],i+1),pt(profile[j+1],i+1),pt(profile[j+1],i),j%3===0?light:cream);
  }
 }
 for(const u of [.10,.36,.64,.90])column(mix(mix(west[0],west[1],u),mix(east[0],east[1],u),.12));
 for(const u of [.10,.90])column(mix(mix(west[0],west[1],u),mix(east[0],east[1],u),.82));
 for(let i=0;i<porch.length;i++){
  const a=porch[i],b=porch[(i+1)%porch.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.floor(len/.42);
  const inset=(t:number,d:number):P=>{
   const mid=porch.reduce<P>((p,q)=>[p[0]+q[0]/4,p[1]+q[1]/4],[0,0]);return mix(mix(a,b,t),mid,d);
  };
  const edgeBand=(t:number,u:number,y:number,h:number)=>prism([inset(t,.025),inset(u,.025),inset(u,.065),inset(t,.065)],y,h,light);
  edgeBand(0,1,5.26,5.40);edgeBand(0,1,5.91,6.07);
  for(let j=0;j<n;j++)edgeBand((j+.38)/n,(j+.62)/n,5.40,5.91);
 }
 return result;
}
