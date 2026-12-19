import * as T from 'three';
import type {RideBuilding,WorldPoint} from './world';

export const stateLibraryId=52032473;
export const stateLibraryFront={yaw:-.267,distance:47,target:8,name:'State Central Library'} as const;
const facadeCenter:WorldPoint=[-437.21,-299.07];
const brick=0xc4563d, warmBrick=0xd76246, shadeBrick=0x9b3e2b, cream=0xdebea0, plinth=0x8f8074, wood=0x4b3423, glass=0x282d28;
// The very thin mapped face and its finial report unusually steep 10–20 m
// vertical bounds. Keep source geometry/data, but use the shallower pediment
// pitch inferred from the dated frontal photographs in the ride renderer.
export function libraryExteriorDimensions(b:Pick<RideBuilding,'id'|'part'|'parentId'|'parentType'|'height'|'minHeight'>){
 if(b.part&&b.parentId===stateLibraryId&&(b.parentType??'way')==='way'){
  if(b.id===373005812||b.id===373043388)return {height:b.id===373005812?13.5:13.4,minHeight:b.minHeight};
  if(b.id===373043379)return {height:14.25,minHeight:13.35};
 }
 return {height:b.height,minHeight:b.minHeight};
}
type Point3=[number,number,number];
type Section={center:number;depth:number;span:number};

// This is an exterior relief on the OSM shell based on the reference façade,
// not a replacement building footprint or a traversable building interior.
export function buildLibraryFacade(ring:WorldPoint[],x:number,y:number,z:number){
 const yaw=stateLibraryFront.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
 const group=new T.Group();group.name='Seshadri Iyer Memorial Hall / reference-led exterior';
 group.position.set(facadeCenter[0],y,facadeCenter[1]);group.rotation.y=yaw;
 const empty=()=>{group.position.set(x,y,z);return group;};
 if(ring.length<8)return empty();
 const points=ring.map(([px,pz])=>[c*(px-facadeCenter[0])-s*(pz-facadeCenter[1]),s*(px-facadeCenter[0])+c*(pz-facadeCenter[1])] as WorldPoint);
 // Compare to the pinned street-facing footprint so stale interpretations
 // fail closed instead of drifting when the source polygon is revised.
 const length=Math.max(...points.map(([u])=>u))-Math.min(...points.map(([u])=>u));
 const frontDepth=Math.max(...points.map(([,v])=>v)),rearDepth=Math.min(...points.map(([,v])=>v));
 if(length<27||length>42||frontDepth<10||frontDepth>17||rearDepth> -24)return empty();
 const p:number[]=[],rgba:number[]=[];
 const colorCache=new Map<number,T.Color>();
 function append(a:Point3,b:Point3,d:Point3,hex:number){
  p.push(...a,...b,...d);
  let color=colorCache.get(hex);
  if(!color){color=new T.Color(hex);colorCache.set(hex,color);}
  for(let i=0;i<3;i++)rgba.push(color.r,color.g,color.b);
 }
 function geometry(g:T.BufferGeometry,dx:number,dy:number,dz:number,hex:number,angle=0){
  const raw=g.index?g.toNonIndexed():g, position=raw.getAttribute('position'),co=Math.cos(angle),si=Math.sin(angle);
  const at=(i:number):Point3=>[position.getX(i)*co+position.getZ(i)*si+dx,position.getY(i)+dy,position.getZ(i)*co-position.getX(i)*si+dz];
  for(let i=0;i<position.count;i+=3)append(at(i),at(i+1),at(i+2),hex);
  if(raw!==g)raw.dispose();g.dispose();
 }
 const box=(w:number,h:number,d:number,u:number,v:number,t:number,hex=warmBrick,rotate=0)=>{
  if(w>0&&h>0&&d>0)geometry(new T.BoxGeometry(w,h,d),u,v,t,hex,rotate);
 };
 const shaft=(base:number,tip:number,h:number,u:number,v:number,t:number,hex=warmBrick)=>
  geometry(new T.CylinderGeometry(tip,base,h,12),u,v,t,hex);
 function band(u:number,y0:number,t:number,w:number,angle=0){
  box(w,.33,.44,u,y0,t,shadeBrick,angle);
  box(w+.12,.10,.48,u,y0+.14,t,warmBrick,angle);
 }
 function window(x0:number,y0:number,z0:number,w:number,h:number,angle=0){
  const c0=Math.cos(angle),s0=Math.sin(angle);
  function b(a:number,d:number,e:number,u:number,v:number,t:number,color:number){box(a,d,e,x0+u*c0+t*s0,y0+v,z0+t*c0-u*s0,color,angle);}
  // Exterior reveals and glazing are still on a sealed shell; no interior.
  b(w,h,.09,0,h*.5,.055,glass);
  b(w+.15,.18,.27,0,-.075,.1,cream);
  b(w+.12,.31,.22,0,h+.125,.065,cream);
  for(const side of [-1,1])b(.15,h,.20,side*w*.5,h*.5,.07,warmBrick);
  b(.07,h,.10,0,h*.5,.13,wood);b(w,.07,.13,0,h*.62,.13,wood);
  for(const side of [-1,1])b(.036,h*.38,.10,side*w*.25,h*.81,.13,cream);
 }
 const frontWings:Section[]=[];
 for(let i=0;i<points.length;i++){
  const [ax,az]=points[i],[bx,bz]=points[(i+1)%points.length],center=(ax+bx)/2,depth=(az+bz)/2,span=Math.abs(ax-bx);
  if(Math.abs(az-bz)<.28&&Math.abs(center)>9&&depth>frontDepth-1.1&&span>2.8&&span<8){
   if(frontWings.some(w=>Math.abs(w.center-center)<3.7))continue;
   frontWings.push({center,depth,span});
  }
 }
 if(frontWings.length!==2)return empty();
 // Raised stair, small forecourt, tapered paired columns and door.
 const floor=1.18,entryZ=7.3;
 for(let i=0;i<7;i++){
  const front=entryZ+3.9-i*.39;
  box(7.9-i*.16,.17,front-entryZ,0,(i+.5)*.17,entryZ+(front-entryZ)*.5,i%2?0x9d8b7a:plinth);
 }
 box(7.8,.65,.72,0,.62,entryZ,shadeBrick);
 window(0,1.24,entryZ-.11,2.6,5.26);
 for(const u of [-3.5,-2.1,2.1,3.5]){
  box(.73,.38,.75,u,floor+.19,entryZ+.35,shadeBrick);
  shaft(.27,.23,4.9,u,4.02,entryZ+.35);
  shaft(.28,.33,.42,u,6.68,entryZ+.35,shadeBrick);
  box(.74,.27,.74,u,7.01,entryZ+.35);
 }
 box(8.35,.65,1.44,0,7.44,entryZ+.03,brick);
 box(8.65,.18,1.67,0,7.85,entryZ+.03,shadeBrick);
 box(8.47,.16,1.53,0,8.06,entryZ+.03,warmBrick);
 const front=entryZ+.91,back=entryZ-.85;
 const left:Point3=[-4.36,8.07,front],right:Point3=[4.36,8.07,front],apex:Point3=[0,10.66,front];
 append(left,right,apex,warmBrick);
 append([-3.7,8.31,front+.015],[3.7,8.31,front+.015],[0,10.27,front+.015],brick);
 for(const [a,d] of [[left,apex],[apex,right]]){
  append(a,d,[a[0],a[1],back],shadeBrick);
  append(d,[d[0],d[1],back],[a[0],a[1],back],shadeBrick);
 }
 box(2.82,.48,.11,0,8.73,front+.09,0x8a663f);
 for(const {center:u,depth:d,span:w} of frontWings){
  band(u,.92,d,w);band(u,7.68,d,w);band(u,8.9,d,w);
  for(const dx of [-w*.34,w*.34])box(.50,7.52,.46,u+dx,4.64,d+.14);
  window(u,2.05,d+.12,Math.min(w*.38,1.61),4.54);
 }
 // Real wings are not a repeating apartment grid. The side walls carry
 // one tall row of individually framed windows; the curved rear has
 // a shallow arc of similar vertical windows.
 for(const side of [-1,1]){
  for(const t of [-12.4,-7.75,-3.1]){
   const candidates=points.flatMap(([ax,az],i)=>{
    const [bx,bz]=points[(i+1)%points.length];if(Math.abs(az-bz)<.25||t<Math.min(az,bz)||t>Math.max(az,bz))return [];
    return [ax+(bx-ax)*(t-az)/(bz-az)];
   });
   if(!candidates.length)continue;
   const sideX=side>0?Math.max(...candidates):Math.min(...candidates);
   window(sideX+side*.11,2.04,t,1.7,4.55,side*Math.PI/2);
  }
 }
 const round=points.filter(([,v])=>v< -16);
 const centerZ=-18.3;
 for(const [u,v] of round.filter((_,i)=>i%3===1)){
  const angle=Math.atan2(u,v-centerZ);
  window(u+.15*Math.sin(angle),2.25,v+.15*Math.cos(angle),1.57,4.72,angle);
 }
 const mesh=new T.BufferGeometry();
 mesh.setAttribute('position',new T.Float32BufferAttribute(p,3));mesh.setAttribute('color',new T.Float32BufferAttribute(rgba,3));
 mesh.computeVertexNormals();
 group.add(new T.Mesh(mesh,new T.MeshStandardMaterial({vertexColors:true,roughness:.85,side:T.DoubleSide})));
 return group;
}
