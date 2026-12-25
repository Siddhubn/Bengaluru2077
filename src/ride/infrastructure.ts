import * as T from 'three';
import type { RideWorld, WorldPoint } from './world';
import {createRoadIndex} from './world';
import { corridorStrip, simpleRoof } from '../../atlas/geo-geometry.js';

type Corridor=NonNullable<RideWorld['structures']>[number];
type Signal=NonNullable<RideWorld['signals']>[number];
type Point3=[number,number,number];

/** Retain the original outline; never infer a new ridge for an untagged,
 * holed, poorly fitted, or explicitly oriented roof. */
export function mappedRoof(rings:WorldPoint[][],b:{height:number;minHeight?:number;roofShape?:string;roofHeight?:number;roofOrientation?:string;roofDirection?:string}){
 if(!b.roofShape||rings.length!==1||b.roofOrientation||b.roofDirection)return null;
 const res=simpleRoof(rings[0],[],{roofShape:b.roofShape,roofHeight:b.roofHeight??0,height:b.height},{minHeight:b.minHeight??0});
 if(!res||!Number.isFinite(res.eaves)||res.eaves<Math.max(0,b.minHeight??0)+.35)return null;
 return res as {eaves:number;roofHeightBasis:string;faces:Point3[][];gables:Point3[][]};
}

export function layerStyle(feature:Pick<Corridor,'kind'|'grade'|'height'>){
 return feature.height<0?{below:true,tone:'#7fc3ff'}:
   feature.kind==='rail'?{below:false,tone:'#d6a3e0'}:{below:false,tone:'#edba7a'};
}

const rgb=(hex:number)=>new T.Color(hex);
const sections={
 deck:rgb(0x565a58), rail:rgb(0xa6a7a1), wall:rgb(0xb5afa1), guard:rgb(0xc1b4a4),
 steel:rgb(0x424b49), lights:rgb(0x252d2c), stopLens:rgb(0x914c48), amberLens:rgb(0xa78046), goLens:rgb(0x4d8767), caution:rgb(0xcf9540)
};

/** One material plus batched meshes, uses no traffic API, additional
 * colliders, or geography requests. Relative grade is visualization only. */
export function addStreetInfrastructure(world:RideWorld, heightAt:(x:number,z:number)=>number){
 const group=new T.Group();group.name='Mapped road structures and traffic signals';
 const chunkSize=210;
 const chunks=new Map<string,{x:number,z:number,verts:number[],colors:number[],mesh?:T.Mesh}>();
 const chunk=(x:number,z:number)=>{
   const a=Math.floor(x/chunkSize),b=Math.floor(z/chunkSize),key=a+':'+b;
   let data=chunks.get(key);
   if(!data){data={x:(a+.5)*chunkSize,z:(b+.5)*chunkSize,verts:[],colors:[]};chunks.set(key,data);}
   return data;
 };
 const tri=(a:Point3,b:Point3,c:Point3,t:T.Color)=>{
  const out=chunk((a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3);
  out.verts.push(...a,...b,...c);
  for(let i=0;i<3;i++)out.colors.push(t.r,t.g,t.b);
 };
 const quad=(a:Point3,b:Point3,c:Point3,d:Point3,t:T.Color)=>{
  tri(a,b,c,t);tri(a,c,d,t);
 };
 function box(x:number,y:number,z:number,w:number,h:number,d:number,color:T.Color,yaw=0){
  const sn=Math.sin(yaw),cs=Math.cos(yaw);
  const g=(a:number,b:number,c:number):Point3=>[x+a*cs+c*sn,y+b,z-a*sn+c*cs];
  const A=g(-w/2,0,-d/2),B=g(w/2,0,-d/2),C=g(w/2,0,d/2),D=g(-w/2,0,d/2);
  const E=g(-w/2,h,-d/2),F=g(w/2,h,-d/2),G=g(w/2,h,d/2),H=g(-w/2,h,d/2);
  quad(E,F,G,H,color);quad(A,B,F,E,color);quad(B,C,G,F,color);quad(C,D,H,G,color);quad(D,A,E,H,color);
 }
 let underground=0;
 const structures=world.structures??[];
 const roadIndex=(world.signals?.length??0)>0?createRoadIndex(world):undefined;
 for(const feature of structures){
  if(feature.points.length<2 || feature.grade==='building-passage' || feature.height===0)continue;
  if(feature.height<0){
   underground++;
   // Do not excavate a fake tunnel or alter the bike's road surface.
   // At a verified surface-connecting endpoint, indicate the transition.
   for(const [at,inside,visible] of [[0,1,feature.startPortal],[feature.points.length-1,feature.points.length-2,feature.endPortal]] as const){
    if(!visible)continue;
    const [x,z]=feature.points[at], [i,j]=feature.points[inside];
    const theta=Math.atan2(i-x,j-z);
    const n=[Math.cos(theta),-Math.sin(theta)] as const;
    const width=Math.min(12,feature.width+1.1), y=heightAt(x,z);
    for(const side of [-1,1])box(x+n[0]*width*.55*side,y,z+n[1]*width*.55*side,.22,1.7,.27,sections.caution,theta);
   }
   continue;
  }
  const wide=Math.max(2,Math.min(feature.width,22)), elevated=Math.min(15,feature.height);
  const pieces=corridorStrip(feature.points,wide);
  let carry=12;
  for(const q of pieces){
   const {l0,r0,l1,r1,d0,d1}=q as {l0:WorldPoint;r0:WorldPoint;l1:WorldPoint;r1:WorldPoint;d0:number;d1:number};
   const at=(p:WorldPoint,offset=0):Point3=>[p[0],heightAt(p[0],p[1])+elevated+offset,p[1]];
   const up=feature.kind==='rail'?.60:.48, underside=feature.kind==='rail'?-.67:-.42;
   quad(at(l0),at(l1),at(r1),at(r0),sections.deck);
   quad(at(l0,underside),at(r0,underside),at(r1,underside),at(l1,underside),sections.wall);
   for(const [a,b] of [[l0,l1],[r0,r1]]){
    quad(at(a,underside),at(b,underside),at(b),at(a),sections.wall);
    quad(at(a),at(b),at(b,up),at(a,up),sections.guard);
   }
   if(feature.kind==='rail'){
    for(const k of [.33,.65]){
     const mix=(a:WorldPoint,b:WorldPoint,k:number):WorldPoint=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
     quad(at(mix(l0,r0,k),.055),at(mix(l1,r1,k),.055),at(mix(l1,r1,k+.03),.055),at(mix(l0,r0,k+.03),.055),sections.rail);
    }
   }
   // No invented pier footprints on public roads. The uniform edge is
   // highlighted only at reasonable spacings (not a live lamp or signal).
   for(;carry<d1;carry+=27){
    if(carry<d0)continue;
    const t=(carry-d0)/Math.max(.001,d1-d0),x=l0[0]+(l1[0]-l0[0])*t,z=l0[1]+(l1[1]-l0[1])*t;
    box(x,heightAt(x,z)+elevated+.32,z,.20,.15,.20,sections.caution);
   }
  }
 }
 function signal(s:Signal){
  const match=roadIndex?.nearestRoad(s.x,s.z,15);if(!match||!roadIndex)return;
  const [a,z0]=match.a,[b,z1]=match.b, dx=b-a,dz=z1-z0,len=Math.hypot(dx,dz);
  if(len<.1)return;
  const hx=dx/len,hz=dz/len,nx=hz,nz=-hx;
  const side=match.road.oneway===-1?-1:1;
  // Keep the source node exactly on the 2D map. In 3D, move the
  // illustrative pole to a safe kerb instead of planting it in a lane.
  let at:WorldPoint|undefined;
  for(const drift of [0,-2,2,-4,4,-6,6]){
   for(const candidate of [side,-side]){
    const pad=candidate*(match.road.width*.5+.65);
    const p:WorldPoint=[match.x+nx*pad+hx*drift,match.z+nz*pad+hz*drift];
    if(!roadIndex.isDrivable(...p,-.15)){at=p;break;}
   }
   if(at)break;
  }
  if(!at)return;
  const [x,z]=at,y=heightAt(x,z),yaw=Math.atan2(dx,dz);
  box(x,y,z,.115,4.0,.115,sections.steel,yaw);
  box(x,y+2.82,z,.28,1.03,.31,sections.lights,yaw);
  for(const dy of [2.99,3.32,3.65]){
   const color=dy>3.5?sections.stopLens:dy>3.1?sections.amberLens:sections.goLens;
   box(x+Math.sin(yaw)*.166,y+dy,z+Math.cos(yaw)*.166,.119,.115,.023,color,yaw);
   box(x-Math.sin(yaw)*.166,y+dy,z-Math.cos(yaw)*.166,.119,.115,.023,color,yaw);
  }
 }
 // Data remains visible on the minimap even when a pole cannot be placed
 // safely beside a matched surface centreline.
 for(const s of world.signals??[])signal(s);
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide});
 for(const c of chunks.values()){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(c.verts,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c.colors,3));
  g.computeVertexNormals();
  c.mesh=new T.Mesh(g,mat);group.add(c.mesh);
 }
 return {group,underground,updateNear(x:number,z:number,dist:number){
  for(const c of chunks.values())if(c.mesh)c.mesh.visible=Math.hypot(c.x-x,c.z-z)<dist+2*chunkSize;
 },dispose(){
  for(const c of chunks.values())c.mesh?.geometry.dispose();mat.dispose();
 }};
}
